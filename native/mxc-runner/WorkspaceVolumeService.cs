using System.ComponentModel;
using System.Buffers.Binary;
using System.Diagnostics;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;

// The service protocol has no path, executable, disk identifier or command fields.
// A connection can lease an app-owned disk with a minimum input size and
// release that same disk. An opaque session ID keeps private TEMP attached.
internal static class WorkspaceVolumeService
{
    internal const string Name = "KidChatWorkspaceVolume";
    internal const byte Allocate = 4, Release = 2, Released = 3, Allocated = 5, InsufficientCapacity = 6,
        EndSession = 7, WorkloadStarting = 8, WorkloadStopped = 9, WorkloadStoppedConfirmed = 10, ReadSession = 11;
    private const long MiB = 1024 * 1024;
    private const long MaximumVhdxMiB = 64 * 1024 * 1024;
    internal static readonly SecurityIdentifier SystemSid = new(WellKnownSidType.LocalSystemSid, null);
    private static readonly SecurityIdentifier Administrators = new(WellKnownSidType.BuiltinAdministratorsSid, null);
    private static readonly SecurityIdentifier Interactive = new(WellKnownSidType.InteractiveSid, null);
    private static readonly SecurityIdentifier Network = new(WellKnownSidType.NetworkSid, null);
    private const PipeAccessRights ClientRights = PipeAccessRights.ReadWrite | PipeAccessRights.ReadPermissions;

    private static readonly ServiceMain Main = Run;
    private static readonly ServiceHandler HandleControl = Control;
    private static readonly CancellationTokenSource Stop = new();
    private static IntPtr statusHandle;

    internal static int Dispatch()
    {
        if (!StartServiceCtrlDispatcher([new() { Name = Name, Main = Main }, new()]))
            throw new Win32Exception(Marshal.GetLastWin32Error());
        return 0;
    }

    internal static NamedPipeClientStream Connect(int waitMs = 2500)
    {
        var pipe = new NamedPipeClientStream(".", Name, ClientRights, PipeOptions.Asynchronous,
            TokenImpersonationLevel.Identification, HandleInheritability.None);
        try
        {
            pipe.Connect(waitMs);
            if (!SystemSid.Equals(pipe.GetAccessControl().GetOwner(typeof(SecurityIdentifier))))
                throw new IOException("The workspace provisioner pipe has an unexpected owner.");
            return pipe;
        }
        catch { pipe.Dispose(); throw; }
    }

    private static void Run(int argc, IntPtr argv)
    {
        statusHandle = RegisterServiceCtrlHandlerEx(Name, HandleControl, IntPtr.Zero);
        if (statusHandle == IntPtr.Zero) return;
        Report(2, wait: 10_000); // START_PENDING
        uint error = 0;
        try
        {
            using var identity = WindowsIdentity.GetCurrent();
            if (!identity.IsSystem) throw new InvalidOperationException("The provisioner requires LocalSystem.");
            var directory = OpenStorage();
            var security = new PipeSecurity();
            security.SetOwner(SystemSid);
            security.AddAccessRule(new(Network, PipeAccessRights.FullControl, AccessControlType.Deny));
            security.AddAccessRule(new(SystemSid, PipeAccessRights.FullControl, AccessControlType.Allow));
            security.AddAccessRule(new(Interactive, ClientRights, AccessControlType.Allow));
            using var pipe = NamedPipeServerStreamAcl.Create(Name, PipeDirection.InOut, 1, PipeTransmissionMode.Byte,
                PipeOptions.Asynchronous | PipeOptions.FirstPipeInstance, 256, 256, security);
            Report(4, controls: 1); // RUNNING, accepts stop
            Serve(pipe, directory, Stop.Token).GetAwaiter().GetResult();
        }
        catch (OperationCanceledException) when (Stop.IsCancellationRequested) { }
        catch (Exception failure)
        {
            Trace.TraceError("Workspace volume service stopped: {0}", failure.GetType().Name);
            error = 13;
        }
        finally { Report(1, error: error); }
    }

    private static uint Control(uint command, uint eventType, IntPtr eventData, IntPtr context)
    {
        if (command != 1) return 120;
        Report(3, wait: 60_000); // STOP_PENDING
        Stop.Cancel();
        return 0;
    }

    private static void Report(uint state, uint controls = 0, uint error = 0, uint wait = 0)
    {
        var status = new ServiceStatus
        {
            Type = 0x10, State = state, Controls = controls, Error = error, Wait = wait,
            Checkpoint = wait == 0 ? 0u : 1u,
        };
        SetServiceStatus(statusHandle, ref status);
    }

    private static string OpenStorage()
    {
        var executable = new FileInfo(Environment.ProcessPath ?? throw new IOException("Missing service executable path."));
        var programFiles = Path.TrimEndingDirectorySeparator(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles));
        if (!executable.FullName.StartsWith(programFiles + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) ||
            new DriveInfo(executable.Directory!.Root.FullName).DriveType != DriveType.Fixed)
            throw new IOException("The service is outside local Program Files.");
        ManagedPolicyValidation.ValidateResource(executable, protectedResource: true);
        for (var ancestor = executable.Directory; ancestor is not null; ancestor = ancestor.Parent)
            ManagedPolicyValidation.ValidateResource(ancestor, protectedResource: ancestor.Parent is not null);

        var storage = new DirectoryInfo(Path.Combine(executable.Directory.FullName, "workspace-volumes"));
        var security = new DirectorySecurity();
        security.SetOwner(SystemSid);
        security.SetAccessRuleProtection(true, false);
        Grant(security, SystemSid, FileSystemRights.FullControl);
        Grant(security, Administrators, FileSystemRights.FullControl);
        storage.Create(security);
        ManagedPolicyValidation.ValidateResource(storage, protectedResource: true);
        return storage.FullName;
    }

    private static void Grant(DirectorySecurity acl, SecurityIdentifier sid, FileSystemRights rights)
        => acl.AddAccessRule(new(sid, rights, InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit,
            PropagationFlags.None, AccessControlType.Allow));

    private sealed record SessionDisk(SecurityIdentifier Owner, string Image, string Root, string VolumeName)
    {
        internal bool WorkloadMayBeAlive { get; set; }
    }

    private static async Task Serve(NamedPipeServerStream pipe, string storage, CancellationToken stopping)
    {
        var sessions = new Dictionary<Guid, SessionDisk>();
        var request = new byte[1 + 16 + sizeof(long)];
        while (!stopping.IsCancellationRequested)
        {
            await pipe.WaitForConnectionAsync(stopping);
            try
            {
                using var handshake = CancellationTokenSource.CreateLinkedTokenSource(stopping);
                handshake.CancelAfter(TimeSpan.FromSeconds(5));
                if (await pipe.ReadAsync(request.AsMemory(0, 1), handshake.Token) != 1 ||
                    request[0] is not (Allocate or EndSession or ReadSession)) continue;
                var operation = request[0];
                await pipe.ReadExactlyAsync(request.AsMemory(1), handshake.Token);
                var session = new Guid(request.AsSpan(1, 16));
                var inputBytes = BinaryPrimitives.ReadInt64LittleEndian(request.AsSpan(17));
                if (inputBytes < 0 || (operation != Allocate && (session == Guid.Empty || inputBytes != 0))) continue;
                SecurityIdentifier? user = null;
                pipe.RunAsClient(() => {
                    using var client = WindowsIdentity.GetCurrent(true);
                    if (client is not null && new WindowsPrincipal(client).IsInRole(Interactive)) user = client.User;
                });
                if (user is null) continue;
                sessions.TryGetValue(session, out var disk);
                if (disk is not null && (!disk.Owner.Equals(user) || disk.WorkloadMayBeAlive)) continue;
                if (operation == EndSession)
                {
                    if (disk is not null) await RemoveSession(session, disk);
                    else if (Path.Exists(ImagePath(storage, session)))
                        throw new IOException("An earlier workspace disk needs administrator review.");
                    await SendTerminalReply(pipe, Released, stopping);
                    continue;
                }
                if (operation == ReadSession && disk is null) continue;

                try
                {
                    if (operation == Allocate) WorkspaceCapacityException.Check(storage, inputBytes);
                    if (disk is null)
                    {
                        disk = await Provision(storage, session, user, inputBytes);
                        sessions.Add(session, disk);
                    }
                    if (StagedProjectEdit.GetVolumeName(disk.Root) != disk.VolumeName)
                        throw new IOException("The workspace volume changed during its lease.");
                    if (operation == Allocate) WorkspaceCapacityException.Check(disk.Root, inputBytes);
                }
                catch (WorkspaceCapacityException)
                {
                    await SendTerminalReply(pipe, InsufficientCapacity, stopping);
                    continue;
                }
                try
                {
                    await pipe.WriteAsync(Encoding.ASCII.GetBytes((char)Allocated + disk.Root + disk.VolumeName), stopping);
                    while (await pipe.ReadAsync(request.AsMemory(0, 1), stopping) == 1)
                    {
                        if (request[0] == WorkloadStarting && operation == Allocate && !disk.WorkloadMayBeAlive) disk.WorkloadMayBeAlive = true;
                        else if (request[0] == WorkloadStopped && disk.WorkloadMayBeAlive)
                        {
                            disk.WorkloadMayBeAlive = false;
                            if (StagedProjectEdit.GetVolumeName(disk.Root) != disk.VolumeName)
                                throw new IOException("The workspace volume changed during execution.");
                            var exhausted = new DriveInfo(disk.Root).AvailableFreeSpace == 0 ||
                                new DriveInfo(Path.GetPathRoot(storage)!).AvailableFreeSpace == 0;
                            await pipe.WriteAsync(new byte[] { exhausted ? InsufficientCapacity : WorkloadStoppedConfirmed }, stopping);
                        }
                        else if (request[0] == Release && !disk.WorkloadMayBeAlive)
                        {
                            if (session == Guid.Empty) await RemoveSession(session, disk);
                            await SendTerminalReply(pipe, Released, stopping);
                            break;
                        }
                        else break;
                    }
                }
                finally
                {
                    // Loss of contact during MXC execution retains the volume.
                    if (session == Guid.Empty && !disk.WorkloadMayBeAlive && sessions.ContainsKey(session))
                        await RemoveSession(session, disk);
                }
            }
            catch (OperationCanceledException) when (!stopping.IsCancellationRequested) { }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException or Win32Exception)
            {
                Trace.TraceError("Workspace volume lease failed: {0}", error.GetType().Name);
            }
            finally { pipe.Disconnect(); }
        }

        async Task RemoveSession(Guid id, SessionDisk disk)
        {
            await Clean(disk.Image);
            sessions.Remove(id);
        }
    }

    private static string ImagePath(string storage, Guid session) =>
        Path.Combine(storage, session == Guid.Empty ? "workspace.vhdx" : $"workspace-{session:N}.vhdx");

    private static async Task SendTerminalReply(NamedPipeServerStream pipe, byte reply, CancellationToken stopping)
    {
        await pipe.WriteAsync(new byte[] { reply }, stopping);
        // DisconnectNamedPipe can discard a reply before the client posts
        // its read. The client closes the connection after reading the reply.
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(stopping);
        timeout.CancelAfter(TimeSpan.FromSeconds(5));
        try
        {
            if (await pipe.ReadAsync(new byte[1], timeout.Token) != 0)
                throw new IOException("Unexpected request after the workspace reply.");
        }
        catch (OperationCanceledException) when (!stopping.IsCancellationRequested) { }
    }

    private static async Task<SessionDisk> Provision(string storage, Guid session, SecurityIdentifier user, long inputBytes)
    {
        var image = ImagePath(storage, session);
        if (Path.Exists(image)) throw new IOException("An earlier workspace disk needs administrator review.");
        var drive = new DriveInfo(Path.GetPathRoot(storage)!);
        var size = drive.TotalSize;
        // The dynamic image can use space freed while the session is active.
        // Its logical size is bounded by the host volume and the VHDX format.
        var maximumMiB = Math.Min(MaximumVhdxMiB, (size - size / 512) / MiB - 32);
        if (maximumMiB < 64 || inputBytes > maximumMiB * MiB || drive.AvailableFreeSpace < 32 * MiB)
            throw new WorkspaceCapacityException();
        try
        {
            var root = await RunStorage(image, maximumMiB);
            var volumeName = StagedProjectEdit.GetVolumeName(root);
            PrepareVolume(root, user);
            if (StagedProjectEdit.GetVolumeName(root) != volumeName)
                throw new IOException("The workspace volume changed during provisioning.");
            WorkspaceCapacityException.Check(root, inputBytes);
            return new(user, image, root, volumeName);
        }
        catch
        {
            await Clean(image);
            throw;
        }
    }

    internal static async Task CloseSession(Guid session)
    {
        if (session == Guid.Empty) throw new ArgumentException("Missing workspace session.");
        using var pipe = Connect(60_000);
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(65));
        var request = new byte[1 + 16 + sizeof(long)];
        request[0] = EndSession;
        session.TryWriteBytes(request.AsSpan(1, 16));
        await pipe.WriteAsync(request, timeout.Token);
        var status = new byte[1];
        await pipe.ReadExactlyAsync(status, timeout.Token);
        if (status[0] != Released) throw new IOException("The workspace session release was not confirmed.");
    }

    private static async Task Clean(string image)
    {
        if (!File.Exists(image)) return;
        await RunStorage(image);
        File.Delete(image);
    }

    private static void PrepareVolume(string root, SecurityIdentifier user)
    {
        if (root.Length != 3 || !"EFGHXYZ".Contains(root[0]) || root[1..] != ":\\")
            throw new IOException("The provisioner did not receive a dedicated drive letter.");
        var drive = new DriveInfo(root);
        if (drive.DriveType != DriveType.Fixed || drive.DriveFormat != "NTFS")
            throw new IOException("The provisioned workspace is not a fixed NTFS volume.");
        var rootAcl = new DirectorySecurity();
        rootAcl.SetOwner(SystemSid);
        rootAcl.SetAccessRuleProtection(true, false);
        Grant(rootAcl, SystemSid, FileSystemRights.FullControl);
        Grant(rootAcl, Administrators, FileSystemRights.FullControl);
        rootAcl.AddAccessRule(new(user, FileSystemRights.ReadAndExecute, AccessControlType.Allow));
        drive.RootDirectory.SetAccessControl(rootAcl);
        Grant(rootAcl, user, FileSystemRights.Modify);
        new DirectoryInfo(Path.Combine(root, "project")).Create(rootAcl);
        new DirectoryInfo(Path.Combine(root, "temp")).Create(rootAcl);
    }

    private static async Task<string> RunStorage(string image, long? maximumMiB = null)
    {
        // Script inputs are a protected service-owned path and a service-calculated size.
        var script = "$ErrorActionPreference = 'Stop'\n$image = '" + image.Replace("'", "''") + "'\n" +
            (maximumMiB is long size ? FormattableString.Invariant($"$maximumMiB = {size}\n") + ProvisionScript : CleanupScript);
        var system = Environment.SystemDirectory;
        var powershellDirectory = Path.Combine(system, "WindowsPowerShell", "v1.0");
        var start = new ProcessStartInfo(Path.Combine(powershellDirectory, "powershell.exe"))
        {
            WorkingDirectory = Path.GetDirectoryName(image)!,
            UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true,
        };
        start.Environment["PSModulePath"] = Path.Combine(powershellDirectory, "Modules");
        foreach (var argument in new[] { "-NoProfile", "-NonInteractive", "-EncodedCommand",
                     Convert.ToBase64String(Encoding.Unicode.GetBytes(script)) })
            start.ArgumentList.Add(argument);
        using var process = Process.Start(start) ?? throw new IOException("Could not start Windows storage provisioning.");
        var stdout = process.StandardOutput.ReadToEndAsync();
        var stderr = process.StandardError.ReadToEndAsync();
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(55));
        try { await process.WaitForExitAsync(timeout.Token); }
        catch (OperationCanceledException)
        {
            process.Kill(entireProcessTree: true);
            await process.WaitForExitAsync();
            throw new IOException("Windows storage provisioning timed out.");
        }
        if (process.ExitCode != 0)
        {
            Trace.TraceError("Windows volume operation failed: {0}", await stderr);
            throw new IOException("Windows rejected the workspace volume operation.");
        }
        return (await stdout).Trim();
    }

    private const string ProvisionScript = """
        $ErrorActionPreference = 'Stop'
        $ProgressPreference = 'SilentlyContinue'
        if ([IO.File]::Exists($image)) { throw 'Workspace image already exists' }
        if ($image.IndexOfAny([char[]]@('"', "`r", "`n")) -ge 0) { throw 'Invalid protected storage path' }
        $diskpart = Join-Path ([Environment]::SystemDirectory) 'diskpart.exe'
        $recipe = Join-Path ([IO.Path]::GetDirectoryName($image)) 'create-disk.txt'
        try {
            [IO.File]::WriteAllLines($recipe, @(
                ('create vdisk file="{0}" maximum={1} type=expandable' -f $image, $maximumMiB)
                ('select vdisk file="{0}"' -f $image)
                'attach vdisk'
            ), [Text.Encoding]::Default)
            & $diskpart /s $recipe | Out-Null
            if ($LASTEXITCODE -ne 0) { throw 'DiskPart create or attach failed' }
        } finally { [IO.File]::Delete($recipe) }
        $diskImage = Get-DiskImage -ImagePath $image
        $disks = @($diskImage | Get-Disk)
        if (!$diskImage.Attached -or $disks.Count -ne 1 -or $disks[0].PartitionStyle -ne 'RAW' -or
            $disks[0].Size -ne ($maximumMiB * 1MB) -or $disks[0].BusType -ne 'File Backed Virtual') { throw 'Unexpected workspace disk identity' }
        $letter = @('E','F','G','H','X','Y','Z') | Where-Object {
            $candidate = [string]$_
            !([IO.DriveInfo]::GetDrives() | Where-Object Name -eq ($candidate + ':\'))
        } | Select-Object -First 1
        if (!$letter) { throw 'No free drive letter for the workspace' }
        $disk = Initialize-Disk -InputObject $disks[0] -PartitionStyle GPT -PassThru
        $partition = New-Partition -InputObject $disk -UseMaximumSize -DriveLetter $letter
        $partition | Format-Volume -FileSystem NTFS -NewFileSystemLabel 'KidChat Workspace' -Confirm:$false | Out-Null
        $actual = Get-Partition -DriveLetter $letter
        if ($actual.DiskNumber -ne $disk.Number -or $actual.PartitionNumber -ne $partition.PartitionNumber) {
            throw 'Workspace letter does not identify the new partition'
        }
        $letter + ':\'
        """;

    private const string CleanupScript = """
        $owned = Get-DiskImage -ImagePath $image
        if ($owned.Attached) { Dismount-DiskImage -InputObject $owned | Out-Null }
        if ((Get-DiskImage -ImagePath $image).Attached) { throw 'The workspace disk remains attached' }
        """;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct ServiceEntry
    {
        public string? Name;
        public ServiceMain? Main;
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct ServiceStatus
    {
        public uint Type, State, Controls, Error, ServiceError, Checkpoint, Wait;
    }
    private delegate void ServiceMain(int argc, IntPtr argv);
    private delegate uint ServiceHandler(uint control, uint eventType, IntPtr eventData, IntPtr context);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool StartServiceCtrlDispatcher([In] ServiceEntry[] dispatchTable);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr RegisterServiceCtrlHandlerEx(string name, ServiceHandler handler, IntPtr context);
    [DllImport("advapi32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetServiceStatus(IntPtr handle, ref ServiceStatus status);
}
