using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using Microsoft.Mxc.Sdk.V1;

if (!OperatingSystem.IsWindows()) throw new PlatformNotSupportedException();

if (args is ["--managed-publication-check", var testRoot])
{
    ManagedPublicationChecks.Run(testRoot);
    return;
}

var temp = new DirectoryInfo(Path.GetFullPath(Path.GetTempPath()));
var drive = new DriveInfo(Path.GetPathRoot(temp.FullName)!);
if (drive.DriveType != DriveType.Fixed || !drive.DriveFormat.Equals("NTFS", StringComparison.OrdinalIgnoreCase))
    throw new InvalidOperationException("This probe requires a local fixed NTFS temporary directory.");
for (DirectoryInfo? current = temp; current is not null; current = current.Parent)
    if ((current.Attributes & FileAttributes.ReparsePoint) != 0)
        throw new InvalidOperationException("The probe temporary directory has a reparse-point ancestor.");

const string prefix = "KidChatSandbox-projected-workspace-";
bool IsOwnedFixture(DirectoryInfo? candidate) => candidate is not null &&
    candidate.Parent?.FullName == temp.FullName.TrimEnd(Path.DirectorySeparatorChar) &&
    candidate.Name.StartsWith(prefix, StringComparison.Ordinal) &&
    (candidate.Attributes & FileAttributes.ReparsePoint) == 0;

if (args is ["--journal-before-write" or "--journal-after-write"])
{
    var directory = new DirectoryInfo(Environment.CurrentDirectory);
    if (!IsOwnedFixture(directory)) throw new InvalidOperationException("The journal client requires its owned fixture.");
    var destination = Path.Combine(directory.FullName, "interrupted.txt");
    var stagedEdit = Path.Combine(directory.FullName, "interrupted-staged.txt");
    using var edit = ProjectFileEdit.Stage(destination, stagedEdit);
    File.WriteAllText(stagedEdit, "interrupted update");
    var record = Path.Combine(directory.FullName, "interrupted.json");
    if (args[0] == "--journal-before-write")
        edit.TryWriteBack(record, recordFlushed: () => Environment.Exit(42));
    else
        edit.TryWriteBack(record, dataFlushed: () => Environment.Exit(43));
    throw new InvalidOperationException("The journal interruption checkpoint was not reached.");
}

if (args is ["--workspace-client"])
{
    var workspace = new DirectoryInfo(Environment.CurrentDirectory);
    var fixtureDirectory = workspace.Parent;
    if (fixtureDirectory is null || !IsOwnedFixture(fixtureDirectory) || workspace.Name != "workspace")
        throw new InvalidOperationException("The workspace client requires its owned temporary directory.");

    var file = Path.Combine(workspace.FullName, "work.txt");
    File.WriteAllText(file, "initial");
    var edit = Path.Combine(workspace.FullName, "edit.tmp");
    File.WriteAllText(edit, "edited");
    File.Move(edit, file, overwrite: true);
    if (File.ReadAllText(file) != "edited" || Directory.GetFiles(workspace.FullName).Length != 1)
        throw new InvalidOperationException("Projected workspace edit or enumeration failed.");

    var alias = Path.Combine(workspace.FullName, "alternate.txt");
    if (ProjectedWorkspace.CreateHardLink(alias, file, IntPtr.Zero))
        throw new InvalidOperationException("ProjFS permitted another name for a file in the owned workspace.");
    var error = Marshal.GetLastPInvokeError();
    if (error != 5 || File.Exists(alias))
        throw new InvalidOperationException($"Expected the provider to refuse the link, got Win32 {error}.");

    var incoming = Path.Combine(fixtureDirectory.FullName, "incoming.txt");
    var destination = Path.Combine(workspace.FullName, "incoming.txt");
    File.WriteAllText(incoming, "separate fixture");
    try
    {
        File.Move(incoming, destination);
        throw new InvalidOperationException("ProjFS permitted a rename into the owned workspace.");
    }
    catch (UnauthorizedAccessException) when (File.Exists(incoming) && !File.Exists(destination)) { }

    File.Delete(file);
    if (Directory.GetFiles(workspace.FullName).Length != 0)
        throw new InvalidOperationException("Projected workspace deletion failed.");
    return;
}

int RunProbeClient(string operation, string workingDirectory)
{
    var executable = Environment.ProcessPath ?? throw new InvalidOperationException("Missing probe executable.");
    var start = new ProcessStartInfo(executable) { UseShellExecute = false, WorkingDirectory = workingDirectory };
    if (Path.GetFileNameWithoutExtension(executable).Equals("dotnet", StringComparison.OrdinalIgnoreCase))
        start.ArgumentList.Add(Environment.GetCommandLineArgs()[0]);
    start.ArgumentList.Add(operation);
    using var child = Process.Start(start) ?? throw new InvalidOperationException("Could not start the probe client.");
    if (!child.WaitForExit(10000))
    {
        child.Kill(entireProcessTree: true);
        child.WaitForExit();
        throw new TimeoutException("The probe client did not complete.");
    }
    return child.ExitCode;
}

void VerifyJournalRecovery(string fixturePath)
{
    void VerifyInterruptedWriteBack(string operation, int expectedExit, string expectedContents,
        ProjectFileRecoveryState expectedRecovery)
    {
        var interrupted = Path.Combine(fixturePath, "interrupted.txt");
        var interruptionRecord = Path.Combine(fixturePath, "interrupted.json");
        File.WriteAllText(interrupted, "before interruption");
        if (RunProbeClient(operation, fixturePath) != expectedExit)
            throw new InvalidOperationException("The journal client did not exit at the interruption checkpoint.");
        var pending = JsonSerializer.Deserialize<ProjectFileRecovery>(File.ReadAllBytes(interruptionRecord));
        if (pending is null || pending.Path != interrupted || pending.Identity != ConfinementScopeLease.ReadIdentity(interrupted) ||
            Encoding.UTF8.GetString(pending.Original) != "before interruption" || Encoding.UTF8.GetString(pending.Intended) != "interrupted update" ||
            File.ReadAllText(interrupted) != expectedContents)
            throw new InvalidOperationException("The interrupted write-back did not retain both versions and the original identity.");
        if (ProjectFileEdit.InspectRecovery(interrupted, interruptionRecord) != expectedRecovery)
            throw new InvalidOperationException("Recovery did not classify the interrupted write-back.");
        File.WriteAllText(interrupted, "user changed the file after interruption");
        if (ProjectFileEdit.InspectRecovery(interrupted, interruptionRecord) != ProjectFileRecoveryState.NeedsReview)
            throw new InvalidOperationException("Recovery did not flag the concurrent user change.");
        File.Delete(interruptionRecord);
        File.Delete(Path.Combine(fixturePath, "interrupted-staged.txt"));
    }

    VerifyInterruptedWriteBack("--journal-before-write", 42, "before interruption", ProjectFileRecoveryState.Unchanged);
    VerifyInterruptedWriteBack("--journal-after-write", 43, "interrupted update", ProjectFileRecoveryState.Applied);
    Console.WriteLine("Write-back retained both versions and the file identity after process exit before and after the destination write.");
}

ContainerRequest InWorkspace(string workingDirectory, string command, uint timeout = 10000, string? runtimeRoot = null)
{
    var windows = Directory.GetParent(Environment.SystemDirectory)!.FullName;
    List<string> readPaths = runtimeRoot is null ? [windows] : [windows, runtimeRoot];
    return new ContainerRequest(command)
    {
        Containment = new Containment.ProcessContainer
        {
            Capabilities = ["registryRead"],
            Ui = new ProcessContainerUiPolicy { Isolation = ProcessContainerUiIsolation.Desktop },
            Filesystem = new ProcessContainerFilesystemPolicy
            {
                EnumeratePaths = readPaths.Append(workingDirectory).Select(path => Path.GetPathRoot(path)!)
                    .Distinct(StringComparer.OrdinalIgnoreCase).ToList(),
            },
        },
        Filesystem = new FilesystemPolicy { ReadwritePaths = [workingDirectory], ReadonlyPaths = readPaths },
        WorkingDirectory = workingDirectory,
        Environment = new Dictionary<string, string>
        {
            ["SystemRoot"] = windows,
            ["WINDIR"] = windows,
            ["SystemDrive"] = Path.GetPathRoot(windows)!.TrimEnd(Path.DirectorySeparatorChar),
            ["LOCALAPPDATA"] = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        },
        InheritDefaultEnvironment = false,
        Network = new NetworkPolicy
        {
            Egress = new NetworkEgressPolicy { Default = NetworkAction.Deny },
            Ingress = new NetworkIngressPolicy { Default = NetworkAction.Deny, HostLoopback = NetworkAction.Deny },
        },
        Ui = new UiPolicy { Disable = false, Clipboard = ClipboardPolicy.None, AllowInputInjection = false },
        TimeoutMs = timeout,
    };
}

var powershellPath = Path.Combine(Environment.SystemDirectory, "WindowsPowerShell", "v1.0", "powershell.exe");
string PowerShellCommand(string script) => $"\"{powershellPath}\" -NoProfile -NonInteractive -EncodedCommand {Convert.ToBase64String(Encoding.Unicode.GetBytes(script))}";

if (args is ["--separate-volume-check", _, ..])
{
    if (args.Length is not (2 or 4)) throw new ArgumentException("Provide a separate volume and optionally both Node and Python runtime paths.");
    var storage = new DirectoryInfo(Path.GetFullPath(args[1]));
    var storageDrive = new DriveInfo(Path.GetPathRoot(storage.FullName)!);
    if (storageDrive.DriveType != DriveType.Fixed || storageDrive.Name.Equals(drive.Name, StringComparison.OrdinalIgnoreCase))
        throw new InvalidOperationException("This check requires a second local fixed volume.");
    for (DirectoryInfo? current = storage; current is not null; current = current.Parent)
        if ((current.Attributes & FileAttributes.ReparsePoint) != 0)
            throw new InvalidOperationException("The second volume directory has a reparse-point ancestor.");

    var files = Directory.CreateTempSubdirectory(prefix);
    DirectoryInfo? workspace = null;
    try
    {
        workspace = Directory.CreateDirectory(Path.Combine(storage.FullName, prefix + Guid.NewGuid().ToString("N")));
        var original = Path.Combine(files.FullName, "approved.txt");
        var staged = Path.Combine(workspace.FullName, "approved.txt");
        File.WriteAllText(original, "owned sample");
        using var sourceLease = ConfinementScopeLease.OpenBoundDirectory(files.FullName, out var originalVolume);
        using var workspaceLease = ConfinementScopeLease.OpenBoundDirectory(workspace.FullName, out var workspaceVolume);
        if (originalVolume == workspaceVolume) throw new InvalidOperationException("Both directories report the same native volume.");
        try
        {
            workspace.MoveTo(workspace.FullName + "-moved");
            throw new InvalidOperationException("The leased workspace directory was renamed.");
        }
        catch (IOException) { }

        using var edit = ProjectFileEdit.Stage(original, staged);
        if (ProjectedWorkspace.CreateHardLink(Path.Combine(workspace.FullName, "alternate.txt"), original, IntPtr.Zero))
            throw new InvalidOperationException("The operating system permitted an alias across the test volumes.");
        if (Marshal.GetLastPInvokeError() != 17) throw new InvalidOperationException("The link check did not report distinct volumes.");

        var shell = Path.Combine(Environment.SystemDirectory, "cmd.exe");
        var absolute = await MxcContainer.RunAsync(InWorkspace(workspace.FullName,
            $"\"{shell}\" /d /c \"type \"{original}\"\""));
        if (absolute.ExitCode == 0 || absolute.Stdout.Contains("owned sample", StringComparison.Ordinal))
            throw new InvalidOperationException("The original absolute project path was accessible from the isolated workspace.");
        var result = await MxcContainer.RunAsync(InWorkspace(workspace.FullName, $"\"{shell}\" /d /c \"type approved.txt && echo edited>approved.txt\""));
        if (result.ExitCode != 0 || result.Stdout.Trim() != "owned sample" || File.ReadAllText(original) != "owned sample" ||
            !edit.TryWriteBack(Path.Combine(files.FullName, "recovery.json")) || File.ReadAllText(original) != "edited\r\n")
            throw new InvalidOperationException($"The separate-volume MXC edit failed (exit {result.ExitCode}).");
        Console.WriteLine("Windows blocked the workspace rename and the cross-volume alias. MXC could read and edit the relative staged file, and it could not read the original absolute path. Host write-back persisted the edit.");

        var newOriginal = Path.Combine(files.FullName, "created.txt");
        var newStaged = Path.Combine(workspace.FullName, "created.txt");
        using var creation = ProjectFileEdit.Stage(newOriginal, newStaged, allowCreation: true);
        var create = await MxcContainer.RunAsync(InWorkspace(workspace.FullName,
            $"\"{shell}\" /d /c \"echo new file>created.txt\""));
        if (create.ExitCode != 0 || File.Exists(newOriginal) ||
            !creation.TryWriteBack(Path.Combine(files.FullName, "new-recovery.json")) ||
            File.ReadAllText(newOriginal) != "new file\r\n")
            throw new InvalidOperationException("MXC could not publish the approved new file.");

        var concurrentOriginal = Path.Combine(files.FullName, "concurrent.txt");
        var concurrentStaged = Path.Combine(workspace.FullName, "concurrent.txt");
        using var collision = ProjectFileEdit.Stage(concurrentOriginal, concurrentStaged, allowCreation: true);
        File.WriteAllText(concurrentStaged, "staged contents");
        File.WriteAllText(concurrentOriginal, "created by the user");
        if (collision.TryWriteBack(Path.Combine(files.FullName, "collision-recovery.json")) ||
            File.ReadAllText(concurrentOriginal) != "created by the user")
            throw new InvalidOperationException("Write-back replaced a new file created by the user.");
        Console.WriteLine("MXC created an approved file, and write-back preserved a concurrently created destination.");

        var replacementOriginal = Path.Combine(files.FullName, "replace.txt");
        var replacementStaged = Path.Combine(workspace.FullName, "replace.txt");
        File.WriteAllText(replacementOriginal, "replace me");
        using var replace = ProjectFileEdit.Stage(replacementOriginal, replacementStaged);
        var replacement = await MxcContainer.RunAsync(InWorkspace(workspace.FullName,
            $"\"{shell}\" /d /c \"(echo replacement)>replacement.tmp && move /y replacement.tmp replace.txt\""));
        if (replacement.ExitCode != 0)
            throw new InvalidOperationException($"MXC staged replacement failed (exit {replacement.ExitCode}). {replacement.Stdout} {replacement.Stderr}");
        var replacementContents = File.ReadAllText(replacementStaged);
        if (replacementContents != "replacement\r\n")
            throw new InvalidOperationException($"The staged replacement has unexpected bytes: {Convert.ToHexString(Encoding.UTF8.GetBytes(replacementContents))}.");
        if (!replace.TryWriteBack(Path.Combine(files.FullName, "replacement-recovery.json")) ||
            File.ReadAllText(replacementOriginal) != "replacement\r\n")
            throw new InvalidOperationException("The host could not persist the approved staged replacement.");
        Console.WriteLine("Write-back published the replacement from the staged file.");
        VerifyJournalRecovery(files.FullName);

        if (args.Length == 4)
        {
            var scratch = Directory.CreateDirectory(Path.Combine(workspace.FullName, ".kid-chat", "tmp")).FullName;
            var escapedScratch = scratch.Replace("'", "''");
            var writeScratch = $"$env:TEMP='{escapedScratch}'; [IO.File]::WriteAllText((Join-Path $env:TEMP 'shared.txt'), 'private session file'); [Console]::WriteLine('powershell-ready')";
            var ps = await MxcContainer.RunAsync(InWorkspace(workspace.FullName, PowerShellCommand(writeScratch)));
            if (ps.ExitCode != 0 || ps.Stdout.Trim() != "powershell-ready")
                throw new InvalidOperationException($"PowerShell could not write private TEMP on the dedicated volume (exit {ps.ExitCode}). {ps.Stderr}");

            async Task VerifyRuntime(string runtime, string arguments, string name)
            {
                if (!Path.IsPathFullyQualified(runtime)) throw new ArgumentException($"{name} requires an absolute runtime path.");
                using var runtimeLease = ConfinementScopeLease.OpenBoundFile(runtime, writeData: false, out _, out _);
                var verification = await MxcContainer.RunAsync(InWorkspace(workspace.FullName,
                    $"\"{runtime}\" {arguments} \"{scratch}\"", runtimeRoot: Path.GetDirectoryName(runtime)));
                if (verification.ExitCode != 0 || verification.Stdout.Trim() != "private session file:42")
                    throw new InvalidOperationException($"{name} could not use the private TEMP or run its child (exit {verification.ExitCode}). {verification.Stderr}");
            }

            const string node = "const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'); process.env.TEMP=process.argv[1]; const text=fs.readFileSync(path.join(process.env.TEMP,'shared.txt'),'utf8'); console.log(text+':'+cp.execFileSync(process.execPath,['-p','String(21*2)'],{encoding:'utf8'}).trim());";
            const string python = "import os,pathlib,subprocess,sys; os.environ['TEMP']=sys.argv[1]; content=pathlib.Path(os.environ['TEMP'],'shared.txt').read_text(encoding='utf-8'); value=subprocess.check_output([sys.executable,'-I','-B','-c','print(42)'],text=True).strip(); print(content+':'+value)";
            await VerifyRuntime(args[2], $"-e \"{node}\"", "Node");
            await VerifyRuntime(args[3], $"-I -B -c \"{python}\"", "Python");
            Console.WriteLine("PowerShell, Node, and Python shared private session TEMP on the dedicated volume. Both interpreter children completed.");
        }
    }
    finally
    {
        try { workspace?.Delete(recursive: true); }
        finally { files.Delete(recursive: true); }
    }
    return;
}

var fixture = Directory.CreateTempSubdirectory(prefix);
try
{
    var root = fixture.CreateSubdirectory("workspace");
    using var projection = new ProjectedWorkspace(root.FullName);
    var clientExit = RunProbeClient("--workspace-client", root.FullName);
    if (clientExit != 0 || projection.DeniedLinks == 0 || projection.DeniedRenames == 0)
        throw new InvalidOperationException($"Workspace probe failed (client exit {clientExit}, {projection.DeniedLinks} denied links, {projection.DeniedRenames} denied renames).");
    Console.WriteLine("Projected NTFS workspace supports normal file operations and blocks in-workspace links and inbound renames.");

    var originalProject = fixture.CreateSubdirectory("original-project");
    var original = Path.Combine(originalProject.FullName, "approved.txt");
    var sibling = Path.Combine(originalProject.FullName, "sibling.txt");
    var staged = Path.Combine(root.FullName, "approved.txt");
    var recovery = Path.Combine(fixture.FullName, "write-back-recovery.json");
    File.WriteAllText(original, "original contents");
    File.WriteAllText(sibling, "unchanged sibling");

    async Task Edit(string expectedInput)
    {
        var shell = Path.Combine(Environment.SystemDirectory, "cmd.exe");
        var result = await MxcContainer.RunAsync(InWorkspace(root.FullName, $"\"{shell}\" /d /c \"type approved.txt && echo updated>approved.txt\""));
        if (result.ExitCode != 0 || result.Stdout.Trim() != expectedInput || File.ReadAllText(staged) != "updated\r\n")
            throw new InvalidOperationException($"MXC could not read and edit the projected project file (exit {result.ExitCode}).");
        if (File.ReadAllText(original) != expectedInput || File.ReadAllText(sibling) != "unchanged sibling")
            throw new InvalidOperationException("The sandbox edit modified the original project before write-back.");
    }

    using (var edit = ProjectFileEdit.Stage(original, staged))
    {
        await Edit("original contents");
        if (!edit.TryWriteBack(recovery) || File.ReadAllText(original) != "updated\r\n" || File.Exists(recovery))
            throw new InvalidOperationException("Could not persist the approved MXC edit to the original project file.");
    }
    File.Delete(staged);

    File.WriteAllText(original, "input for concurrent edit");
    using (var edit = ProjectFileEdit.Stage(original, staged))
    {
        await Edit("input for concurrent edit");
        File.WriteAllText(original, "concurrent edit");
        if (edit.TryWriteBack(recovery) || File.ReadAllText(original) != "concurrent edit" || File.Exists(recovery))
            throw new InvalidOperationException("Write-back did not preserve a concurrent edit to the original file.");
    }
    File.Delete(staged);

    using (var edit = ProjectFileEdit.Stage(original, staged))
    {
        await Edit("concurrent edit");
        var previous = Path.Combine(originalProject.FullName, "previous.txt");
        File.Move(original, previous);
        File.WriteAllText(original, "concurrent edit");
        if (edit.TryWriteBack(recovery) || File.Exists(recovery) || File.ReadAllText(original) != "concurrent edit" ||
            File.ReadAllText(previous) != "concurrent edit")
            throw new InvalidOperationException("Write-back did not preserve a replacement with the same contents.");
    }
    if (File.ReadAllText(sibling) != "unchanged sibling")
        throw new InvalidOperationException("Write-back modified the unapproved sibling.");

    Console.WriteLine("MXC edited an existing projected file. Bound write-back preserved the sibling and refused stale contents and identity.");

    VerifyJournalRecovery(fixture.FullName);

    ContainerRequest PowerShell(string script, uint timeout) => InWorkspace(root.FullName, PowerShellCommand(script), timeout);

    async Task VerifyChildExit(bool cancel)
    {
        var script = $"$child = Start-Process -FilePath '{powershellPath}' -ArgumentList '-NoProfile -NonInteractive -Command Start-Sleep -Seconds 30' -WindowStyle Hidden -PassThru; [Console]::WriteLine($child.Id); Start-Sleep -Seconds 30";
        using var process = await MxcContainer.SpawnAsync(PowerShell(script, cancel ? 20000u : 7000u));
        using var stdout = new StreamReader(process.StandardOutput!);
        var line = await stdout.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(10));
        if (!int.TryParse(line, out var childId))
        {
            using var stderr = new StreamReader(process.StandardError!);
            var diagnostics = await stderr.ReadToEndAsync().WaitAsync(TimeSpan.FromSeconds(10));
            throw new InvalidOperationException($"The MXC workload did not report its child process. Output: {line}. Error: {diagnostics}");
        }
        using var containedChild = Process.GetProcessById(childId);
        _ = containedChild.Handle;
        if (cancel) process.Kill();
        var result = await process.WaitAsync().WaitAsync(TimeSpan.FromSeconds(10));
        if (!cancel && !result.TimedOut) throw new InvalidOperationException("MXC did not report the workload timeout.");
        if (!containedChild.WaitForExit(5000)) throw new InvalidOperationException("The MXC child outlived the workload.");
    }

    await VerifyChildExit(cancel: true);
    await VerifyChildExit(cancel: false);
    Console.WriteLine("MXC cancellation and timeout terminated the workload and child before releasing the projected workspace.");

    if (args is ["--provider-stop-check"])
    {
        // Diagnostic only. Read a regular owned fixture after stopping its
        // provider to see whether Windows independently closes the view.
        const string readOwnedFile = "[Console]::WriteLine('ready'); [void][Console]::ReadLine(); try { Get-Content -LiteralPath approved.txt -ErrorAction Stop | Out-Null; [Console]::WriteLine('readable') } catch { [Console]::WriteLine('blocked') }";
        using var process = await MxcContainer.SpawnAsync(PowerShell(readOwnedFile, 20000));
        using var stdout = new StreamReader(process.StandardOutput!);
        using var stdin = new StreamWriter(process.StandardInput!, new UTF8Encoding(false)) { AutoFlush = true };
        if (await stdout.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(10)) != "ready")
            throw new InvalidOperationException("The provider-stop workload did not start.");
        projection.Dispose();
        await stdin.WriteLineAsync("continue");
        var response = await stdout.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(10));
        var result = await process.WaitAsync().WaitAsync(TimeSpan.FromSeconds(10));
        if (result.ExitCode != 0 || response is not ("readable" or "blocked"))
            throw new InvalidOperationException("The provider-stop check did not report a verified result.");
        Console.WriteLine($"The owned staged file was {response} in MXC after the projection provider stopped.");
        if (response == "readable") Environment.ExitCode = 1;
    }
}
finally
{
    fixture.Delete(recursive: true);
}

// The provider projects an empty store. Files added through normal Windows I/O
// are full files. Synchronous notifications block links and boundary-crossing
// renames while allowing renames and atomic saves within the workspace.
sealed class ProjectedWorkspace : IDisposable
{
    private const uint PreRename = 0x20;
    private const uint PreSetHardLink = 0x40;
    private const int FileNotFound = unchecked((int)0x80070002);
    private const int AccessDenied = unchecked((int)0x80070005);
    private readonly NotificationCallback onNotification;
    private IntPtr notificationRoot;
    private IntPtr mappings;
    private IntPtr context;
    private int deniedLinks;
    private int deniedRenames;

    public int DeniedLinks => Volatile.Read(ref deniedLinks);
    public int DeniedRenames => Volatile.Read(ref deniedRenames);

    public ProjectedWorkspace(string root)
    {
        onNotification = Notify;
        try
        {
            notificationRoot = Marshal.StringToHGlobalUni(string.Empty);
            mappings = Marshal.AllocHGlobal(Marshal.SizeOf<NotificationMapping>());
            Marshal.StructureToPtr(new NotificationMapping(PreRename | PreSetHardLink, notificationRoot), mappings, false);
            var id = Guid.NewGuid();
            Check(PrjMarkDirectoryAsPlaceholder(root, IntPtr.Zero, IntPtr.Zero, in id), "mark workspace root");
            var callbacks = new Callbacks
            {
                StartEnumeration = Marshal.GetFunctionPointerForDelegate(StartEnumeration),
                EndEnumeration = Marshal.GetFunctionPointerForDelegate(EndEnumeration),
                GetEnumeration = Marshal.GetFunctionPointerForDelegate(GetEnumeration),
                GetPlaceholder = Marshal.GetFunctionPointerForDelegate(GetPlaceholder),
                GetFileData = Marshal.GetFunctionPointerForDelegate(GetFileData),
                Notification = Marshal.GetFunctionPointerForDelegate(onNotification),
            };
            var options = new StartOptions { Mappings = mappings, MappingCount = 1 };
            Check(PrjStartVirtualizing(root, in callbacks, IntPtr.Zero, in options, out context), "start workspace provider");
        }
        catch
        {
            Dispose();
            throw;
        }
    }

    private int Notify(IntPtr data, byte isDirectory, uint notification, IntPtr destination, IntPtr parameters)
    {
        if (notification == PreSetHardLink)
        {
            Interlocked.Increment(ref deniedLinks);
            return AccessDenied;
        }

        if (notification == PreRename)
        {
            var source = Marshal.PtrToStructure<CallbackData>(data).FilePathName;
            if (IsEmptyPath(source) || IsEmptyPath(destination))
            {
                Interlocked.Increment(ref deniedRenames);
                return AccessDenied;
            }
        }

        return 0;
    }

    private static bool IsEmptyPath(IntPtr path) => path == IntPtr.Zero || Marshal.ReadInt16(path) == 0;

    public void Dispose()
    {
        if (context != IntPtr.Zero)
        {
            PrjStopVirtualizing(context);
            context = IntPtr.Zero;
        }
        Marshal.FreeHGlobal(mappings);
        Marshal.FreeHGlobal(notificationRoot);
        mappings = notificationRoot = IntPtr.Zero;
        GC.KeepAlive(onNotification);
    }

    private static void Check(int result, string operation)
    {
        if (result < 0) throw new Win32Exception(result, $"Could not {operation} (HRESULT 0x{result:X8}).");
    }

    private static readonly EnumerationCallback StartEnumeration = (_, _) => 0;
    private static readonly EnumerationCallback EndEnumeration = (_, _) => 0;
    private static readonly GetEnumerationCallback GetEnumeration = (_, _, _, _) => 0;
    private static readonly PlaceholderCallback GetPlaceholder = _ => FileNotFound;
    private static readonly FileDataCallback GetFileData = (_, _, _) => FileNotFound;

    [UnmanagedFunctionPointer(CallingConvention.Winapi)] private delegate int EnumerationCallback(IntPtr data, IntPtr enumerationId);
    [UnmanagedFunctionPointer(CallingConvention.Winapi)] private delegate int GetEnumerationCallback(IntPtr data, IntPtr enumerationId, IntPtr search, IntPtr buffer);
    [UnmanagedFunctionPointer(CallingConvention.Winapi)] private delegate int PlaceholderCallback(IntPtr data);
    [UnmanagedFunctionPointer(CallingConvention.Winapi)] private delegate int FileDataCallback(IntPtr data, ulong offset, uint length);
    [UnmanagedFunctionPointer(CallingConvention.Winapi)] private delegate int NotificationCallback(IntPtr data, byte isDirectory, uint notification, IntPtr destination, IntPtr parameters);

    [StructLayout(LayoutKind.Sequential)]
    private struct Callbacks
    {
        public IntPtr StartEnumeration, EndEnumeration, GetEnumeration, GetPlaceholder, GetFileData, QueryFileName, Notification, CancelCommand;
    }

    [StructLayout(LayoutKind.Sequential)]
    private readonly record struct NotificationMapping(uint Mask, IntPtr Root);

    [StructLayout(LayoutKind.Sequential)]
    private struct CallbackData
    {
        public uint Size, Flags;
        public IntPtr NamespaceContext;
        public int CommandId;
        public Guid FileId, DataStreamId;
        public IntPtr FilePathName;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct StartOptions
    {
        public uint Flags, PoolThreadCount, ConcurrentThreadCount;
        public IntPtr Mappings;
        public uint MappingCount;
    }

    [DllImport("ProjectedFSLib.dll", ExactSpelling = true, CharSet = CharSet.Unicode)]
    private static extern int PrjMarkDirectoryAsPlaceholder(string root, IntPtr target, IntPtr version, in Guid id);

    [DllImport("ProjectedFSLib.dll", ExactSpelling = true, CharSet = CharSet.Unicode)]
    private static extern int PrjStartVirtualizing(string root, in Callbacks callbacks, IntPtr instanceContext,
        in StartOptions options, out IntPtr namespaceContext);

    [DllImport("ProjectedFSLib.dll", ExactSpelling = true)]
    private static extern void PrjStopVirtualizing(IntPtr namespaceContext);

    [DllImport("kernel32.dll", EntryPoint = "CreateHardLinkW", ExactSpelling = true, CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    internal static extern bool CreateHardLink(string newName, string existingName, IntPtr reserved);
}
