using System.ComponentModel;
using System.Diagnostics;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;

// The service protocol has no path, executable, disk identifier or command fields.
// A connection can lease the single app-owned disk and release that same disk.
internal static class WorkspaceVolumeService
{
    internal const string Name = "KidChatWorkspaceVolume";
    internal const byte Allocate = 1, Release = 2, Released = 3;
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

    internal static NamedPipeClientStream Connect()
    {
        var pipe = new NamedPipeClientStream(".", Name, ClientRights, PipeOptions.Asynchronous,
            TokenImpersonationLevel.Identification, HandleInheritability.None);
        try
        {
            pipe.Connect(2500);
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

    private static async Task Serve(NamedPipeServerStream pipe, string storage, CancellationToken stopping)
    {
        var image = Path.Combine(storage, "workspace.vhdx");
        var request = new byte[1];
        while (!stopping.IsCancellationRequested)
        {
            await pipe.WaitForConnectionAsync(stopping);
            try
            {
                using var handshake = CancellationTokenSource.CreateLinkedTokenSource(stopping);
                handshake.CancelAfter(TimeSpan.FromSeconds(5));
                if (await pipe.ReadAsync(request, handshake.Token) != 1 || request[0] != Allocate) continue;
                SecurityIdentifier? user = null;
                pipe.RunAsClient(() => {
                    using var client = WindowsIdentity.GetCurrent(true);
                    if (client is not null && new WindowsPrincipal(client).IsInRole(Interactive)) user = client.User;
                });
                if (user is null) continue;
                if (Path.Exists(image)) throw new IOException("An earlier workspace disk needs administrator review.");

                string root;
                try
                {
                    root = await RunStorage(image, provision: true);
                    PrepareVolume(root, user);
                }
                catch
                {
                    // Admission has not received the drive. No workload can be using this lease.
                    await Clean(image);
                    throw;
                }

                // Once delivered, retain the disk on lost contact. Only an explicit release
                // after MXC termination can unmount it. The fixed slot bounds crash leftovers.
                await pipe.WriteAsync(Encoding.ASCII.GetBytes(root + StagedProjectEdit.GetVolumeName(root)), stopping);
                if (await pipe.ReadAsync(request, stopping) != 1 || request[0] != Release) continue;
                await Clean(image);
                await pipe.WriteAsync(new byte[] { Released }, stopping);
            }
            catch (OperationCanceledException) when (!stopping.IsCancellationRequested) { }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException or Win32Exception)
            {
                Trace.TraceError("Workspace volume lease failed: {0}", error.GetType().Name);
            }
            finally { pipe.Disconnect(); }
        }
    }

    private static async Task Clean(string image)
    {
        if (!File.Exists(image)) return;
        await RunStorage(image, provision: false);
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

    private static async Task<string> RunStorage(string image, bool provision)
    {
        // The only interpolated value is a single-quoted path under protected Program Files.
        // Storage cmdlets act on the exact disk object associated with that image.
        var script = "$ErrorActionPreference = 'Stop'\n$image = '" + image.Replace("'", "''") + "'\n" +
            (provision ? ProvisionScript : CleanupScript);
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
                ('create vdisk file="{0}" maximum=128 type=expandable' -f $image)
                ('select vdisk file="{0}"' -f $image)
                'attach vdisk'
            ), [Text.Encoding]::Default)
            & $diskpart /s $recipe | Out-Null
            if ($LASTEXITCODE -ne 0) { throw 'DiskPart create or attach failed' }
        } finally { [IO.File]::Delete($recipe) }
        $diskImage = Get-DiskImage -ImagePath $image
        $disks = @($diskImage | Get-Disk)
        if (!$diskImage.Attached -or $disks.Count -ne 1 -or $disks[0].PartitionStyle -ne 'RAW' -or
            $disks[0].Size -ne 128MB -or $disks[0].BusType -ne 'File Backed Virtual') { throw 'Unexpected workspace disk identity' }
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
