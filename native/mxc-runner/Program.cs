using System.Text;
using System.Text.Json;
using Microsoft.Mxc.Sdk.V1;

if (args is ["--workspace-volume-service"]) return WorkspaceVolumeService.Dispatch();

// A separate, short-lived process retains MXC's policy/job until all workload descendants are terminated.
// Workload output is framed so it cannot impersonate launcher diagnostics or launch status.
Console.InputEncoding = new UTF8Encoding(false, true);
Console.OutputEncoding = new UTF8Encoding(false);
var json = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
var camelCase = new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };
var outputLock = new SemaphoreSlim(1);
async Task Emit(object value)
{
    await outputLock.WaitAsync();
    try { await Console.Out.WriteLineAsync(JsonSerializer.Serialize(value, camelCase)); }
    finally { outputLock.Release(); }
}
async Task Forward(Stream? stream, string channel)
{
    if (stream is null) throw new IOException("Missing MXC output stream");
    var buffer = new byte[8192];
    int length;
    while ((length = await stream.ReadAsync(buffer)) > 0)
        await Emit(new { type = channel, data = Convert.ToBase64String(buffer, 0, length) });
}

bool launched = false;
bool stagedLaunch = false;
Task? cancellation = null;
WorkspaceWriteBack? writeBack = null;
WorkspaceCleanupException? additionalCleanupFailure = null;
try
{
    if (args is ["--system-paths"])
    {
        await Emit(new {
            systemRoot = Path.GetDirectoryName(Environment.SystemDirectory),
            programFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            roamingAppData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData, Environment.SpecialFolderOption.DoNotVerify),
            userProfile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile, Environment.SpecialFolderOption.DoNotVerify),
            systemDrive = Path.GetPathRoot(Environment.SystemDirectory)
        }); return 0;
    }
    if (args is ["--classify-powershell"])
    {
        var planInput = JsonSerializer.Deserialize<CommandPlan>(await Console.In.ReadLineAsync() ?? "", json) ?? throw new IOException("Missing command plan");
        await Emit(PowerShellCommandPlanning.Classify(planInput.Command, planInput.WorkingDirectory, planInput.TemporaryDirectory)); return 0;
    }
    if (args is ["--is-local-path", var localPath])
    {
        bool IsLocal(string value, int depth = 0)
        {
            if (depth > 40) return false;
            var fullPath = Path.GetFullPath(value);
            var root = Path.GetPathRoot(fullPath);
            if (root is null || root.StartsWith("\\\\") || new DriveInfo(root).DriveType is not (DriveType.Fixed or DriveType.Removable or DriveType.Ram)) return false;
            var current = root;
            foreach (var component in fullPath[root.Length..].Split(Path.DirectorySeparatorChar, StringSplitOptions.RemoveEmptyEntries))
            {
                current = Path.Combine(current, component);
                FileAttributes attributes;
                try { attributes = File.GetAttributes(current); }
                catch (FileNotFoundException) { return true; }
                catch (DirectoryNotFoundException) { return true; }
                if ((attributes & FileAttributes.ReparsePoint) == 0) continue;
                // Read the reparse metadata itself before any canonical lookup can contact a remote target.
                var target = (attributes & FileAttributes.Directory) != 0 ? new DirectoryInfo(current).LinkTarget : new FileInfo(current).LinkTarget;
                if (target is null || !IsLocal(Path.IsPathFullyQualified(target) ? target : Path.GetFullPath(target, Path.GetDirectoryName(current)!), depth + 1)) return false;
            }
            return true;
        }
        var local = IsLocal(localPath);
        await Emit(new { local }); return 0;
    }
    if (args is ["--resource-identity", var identityPath])
    {
        await Emit(new { identity = ConfinementScopeLease.ReadIdentity(identityPath) }); return 0;
    }
    if (args is ["--close-workspace-session", var sessionId] && Guid.TryParseExact(sessionId, "D", out var session))
    {
        await WorkspaceVolumeService.CloseSession(session); return 0;
    }
    if (args is ["--copy-workspace-temp-file", var copySessionId, var artifact] &&
        Guid.TryParseExact(copySessionId, "D", out var copySession) && copySession != Guid.Empty)
    {
        await StagedProjectEdit.CopySessionTempFile(copySession, artifact, Console.OpenStandardOutput()); return 0;
    }
    if (args is [("--review-deletion" or "--commit-deletion")])
    {
        var deletion = JsonSerializer.Deserialize<BoundDeletion.Request>(await Console.In.ReadLineAsync() ?? "", json)
            ?? throw new IOException("Missing deletion request");
        var committing = args[0] == "--commit-deletion";
        using var bound = new BoundDeletion(deletion.Paths, committing);
        await Emit(committing ? bound.Commit(deletion.Version) : bound.Review());
        return 0;
    }
    if (args is ["--read-policy"])
    {
        var policyPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "KID-Chat-Desktop", "policy.json");
        if (!File.Exists(policyPath)) { await Emit(new { version = 1 }); return 0; }
        // Keep the policy/file container strict while accepting ordinary ancestor creation/metadata rights.
        int policyDepth = 0;
        for (var current = new FileInfo(policyPath) as FileSystemInfo; current is not null;
             current = current is FileInfo file ? file.Directory : ((DirectoryInfo)current).Parent)
        {
            ManagedPolicyValidation.ValidateResource(current, protectedResource: policyDepth++ < 2);
        }
        await Console.Out.WriteLineAsync(await File.ReadAllTextAsync(policyPath));
        return 0;
    }
    if (args is ["--probe"])
    {
        var backend = MxcPlatform.GetAvailableBackends().FirstOrDefault(b => b.Backend == ContainmentBackend.ProcessContainer);
        var version = Environment.OSVersion.Version;
        using var versionKey = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion");
        var revision = versionKey?.GetValue("UBR") as int? ?? version.Revision;
        await Emit(new { available = backend is not null, reason = backend is null
            ? $"Windows MXC ProcessContainer is unavailable on Windows build {version.Build}.{revision}. Supported minimum builds: 24H2 26100.9278, 25H2 26200.9278, 26H2 26300.9550, 26H1 28000.2804. Install a supported Windows update; selecting MXC or enabling host execution does not enable OS support."
            : null });
        return 0;
    }
    if (args.Length != 0) throw new ArgumentException("Unknown helper operation");
    var line = await Console.In.ReadLineAsync() ?? throw new IOException("Missing launch request");
    if (Encoding.UTF8.GetByteCount(line) > 8_000_000) throw new IOException("Launch request too large");
    var input = JsonSerializer.Deserialize<LaunchRequest>(line, json) ?? throw new IOException("Invalid launch request");
    stagedLaunch = input.ProjectEdit is not null;
    if (stagedLaunch) cancellation = Task.Run(() => Console.In.ReadLine());
    var exit = await RunWorkload(input);
    await Emit(new { type = "result", exitCode = exit.ExitCode, timedOut = exit.TimedOut, cancelled = exit.Cancelled,
        writeBackRefused = exit.WriteBackRefused, writeBack, backend = "mxc", stagedWorkspace = stagedLaunch });
    return 0;
}
catch (OperationCanceledException) when (cancellation?.IsCompleted == true)
{
    await Emit(new { type = "result", exitCode = 125, cancelled = true, writeBack, backend = "mxc", stagedWorkspace = true });
    return 0;
}
catch (Exception error)
{
    // Native diagnostics may contain environment values and command text. Keep errors structural.
    if (error is ManagedPolicyValidationException policyError)
        await Emit(new { type = "error", launched, code = "ManagedPolicyValidation", reason = policyError.Reason, path = policyError.ResourcePath });
    else if (error is ConfinementScopeRefusedException scopeError)
        await Emit(new { type = "error", launched, code = "ConfinementScopeRefused", reason = scopeError.Reason, writeBack });
    else if (error is WorkspaceCleanupException cleanup)
        await Emit(new { type = "error", launched, code = "WorkspaceCleanupIncomplete", applied = cleanup.Applied, writeBack,
            failureKind = cleanup.InnerException?.GetType().Name, status = cleanup.InnerException?.HResult });
    else if (error is WorkspaceRecoveryException)
        await Emit(new { type = "error", launched, code = "WorkspaceRecoveryRequired", writeBack });
    else if (error is IOException io && WorkspaceCapacityException.IsDiskFull(io))
        await Emit(new { type = "error", launched, code = "WorkspaceCapacityExceeded", writeBack });
    else
        await Emit(new { type = "error", launched, code = error is MxcException mxc ? mxc.Code.ToString() : error.GetType().Name,
            writeBack, status = error.HResult, operation = error.Data["workspaceOperation"],
            cleanupIncomplete = additionalCleanupFailure is not null });
    return 1;
}

async Task<(int ExitCode, bool TimedOut, bool Cancelled, bool WriteBackRefused)> RunWorkload(LaunchRequest input)
{
    if (cancellation?.IsCompleted == true) return (125, false, true, false);
    using var scopeLease = input.ProjectEdit is null
        ? ConfinementScopeLease.Acquire(input.ReadonlyPaths, input.ReadwritePaths,
            input.ReviewedIdentities ?? new Dictionary<string, string>())
        : null;
    // A native no-delete lease binds the reviewed file identity but cannot
    // prevent new hard links to an original file while the workload is live.
    if (input.ProjectEdit is null && input.ReadonlyPaths.Count > 0)
        throw new ConfinementScopeRefusedException("exact_read_requires_isolated_workspace");
    var staged = input.ProjectEdit is null ? null : await StagedProjectEdit.Open(input.WorkingDirectory, input.ProjectEdit,
        input.DeniedPaths, cancellation!);
    Exception? executionError = null;
    try { return await RunInContainer(input, staged); }
    catch (Exception error) { executionError = error; throw; }
    finally
    {
        try { staged?.Dispose(); }
        catch (WorkspaceCleanupException cleanup) when (executionError is not null)
        {
            additionalCleanupFailure = cleanup;
        }
    }
}

async Task<(int ExitCode, bool TimedOut, bool Cancelled, bool WriteBackRefused)> RunInContainer(LaunchRequest input, StagedProjectEdit? staged)
{
    if (cancellation?.IsCompleted == true) return (125, false, true, false);
    var script = input.Script;
    var command = input.Command;
    var workingDirectory = input.WorkingDirectory;
    var readPaths = input.ReadonlyPaths;
    var writePaths = input.ReadwritePaths;
    var deniedPaths = input.DeniedPaths;
    var environment = input.Environment;
    if (staged is not null)
    {
        // Runtime files and workspace copies are admitted separately. Raw path grants are ignored.
        var system = Environment.SystemDirectory;
        var runtime = Path.Combine(system, "WindowsPowerShell", "v1.0");
        var powershell = Path.Combine(runtime, "powershell.exe");
        var bootstrap = "[Console]::InputEncoding = [Text.UTF8Encoding]::new($false); " +
            "$ErrorActionPreference = 'Stop'; " +
            "$ProgressPreference = 'SilentlyContinue'; " +
            "$env:TEMP = $env:TMP = '" + staged.TemporaryDirectory + "'; " +
            "& ([ScriptBlock]::Create([Console]::In.ReadToEnd()))";
        command = $"\"{powershell}\" -NoProfile -NonInteractive -EncodedCommand " +
            Convert.ToBase64String(Encoding.Unicode.GetBytes(bootstrap));
        workingDirectory = staged.WorkingDirectory;
        readPaths = [runtime];
        writePaths = [staged.WorkingDirectory, staged.TemporaryDirectory];
        deniedPaths = [input.WorkingDirectory, ..input.DeniedPaths];
        var userProfile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile, Environment.SpecialFolderOption.DoNotVerify);
        environment = new(StringComparer.OrdinalIgnoreCase)
        {
            ["SystemRoot"] = Directory.GetParent(system)!.FullName,
            ["WINDIR"] = Directory.GetParent(system)!.FullName,
            ["SystemDrive"] = Path.GetPathRoot(system)!.TrimEnd('\\'),
            ["PATH"] = $"{runtime};{system}",
            ["USERPROFILE"] = userProfile,
            ["HOME"] = userProfile,
            ["APPDATA"] = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData, Environment.SpecialFolderOption.DoNotVerify),
            ["LOCALAPPDATA"] = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            ["TEMP"] = staged.TemporaryDirectory,
            ["TMP"] = staged.TemporaryDirectory,
        };
        if (staged.NodeExecutable is { } bundledNode && input.ProjectEdit!.PowerShellWithNode)
        {
            readPaths.Add(Path.GetDirectoryName(bundledNode)!);
            environment["KID_CHAT_NODE_EXECUTABLE"] = bundledNode;
        }
        else if (staged.NodeExecutable is { } node)
        {
            command = $"\"{node}\" -";
            readPaths = [Path.GetDirectoryName(node)!];
            environment["PATH"] = system;
            if (staged.RipgrepExecutable is { } ripgrep) environment["KID_CHAT_RIPGREP"] = ripgrep;
            environment["ELECTRON_RUN_AS_NODE"] = "1";
            environment["KID_CHAT_WORKSPACE_ORIGINAL"] = input.WorkingDirectory;
            script = "process.env.TMPDIR = process.env.TEMP = process.env.TMP = " +
                JsonSerializer.Serialize(staged.TemporaryDirectory) + ";\n" + script;
        }
        var powerShell = staged.NodeExecutable is null || input.ProjectEdit!.PowerShellWithNode;
        if (staged.ScopedFilePath is { } scopedFile && input.ProjectEdit!.ScopedFile is { } scope)
        {
            var scopeDirectory = Path.GetDirectoryName(scopedFile)!;
            (scope.Writable ? writePaths : readPaths).Add(scopeDirectory);
            deniedPaths.Add(scope.Path);
            if (powerShell)
                script = PowerShellCommandPlanning.MapScopedFileLiteral(script, scope.Path, scopedFile);
            else
            {
                environment["KID_CHAT_SCOPED_FILE_ORIGINAL"] = scope.Path;
                environment["KID_CHAT_SCOPED_FILE"] = scopedFile;
            }
        }
        if (powerShell)
            script = PowerShellCommandPlanning.DispatchNativeStatements(script, input.ProjectEdit!.PowerShellWithNode);
    }
    var request = new ContainerRequest(command)
    {
        Containment = new Containment.ProcessContainer {
            Capabilities = ["registryRead"],
            Ui = new ProcessContainerUiPolicy { Isolation = ProcessContainerUiIsolation.Desktop },
            Filesystem = new ProcessContainerFilesystemPolicy {
                EnumeratePaths = readPaths.Concat(writePaths).Select(Path.GetPathRoot)
                    .Where(root => root is not null && !root.StartsWith("\\\\")).Select(root => root!).Distinct(StringComparer.OrdinalIgnoreCase).ToList()
            }
        },
        WorkingDirectory = workingDirectory,
        Filesystem = new FilesystemPolicy { ReadonlyPaths = readPaths, ReadwritePaths = writePaths, DeniedPaths = deniedPaths },
        Environment = environment,
        InheritDefaultEnvironment = false,
        // Arbitrary processes are offline: a destination filter cannot enforce data-transfer consent.
        Network = new NetworkPolicy { Egress = new NetworkEgressPolicy { Default = NetworkAction.Deny }, Ingress = new NetworkIngressPolicy { Default = NetworkAction.Deny, HostLoopback = NetworkAction.Deny } },
        // Win32k/desktop handles are required during PowerShell and Node DLL startup.
        Ui = new UiPolicy { Disable = false, Clipboard = ClipboardPolicy.None, AllowInputInjection = false },
        TimeoutMs = input.TimeoutMs,
    };
    WaitResult result;
    staged?.WorkloadStarting();
    using (var process = await MxcContainer.SpawnAsync(request))
    {
        launched = true;
        try
        {
            await Emit(new { type = "started" });
            var stdout = Forward(process.StandardOutput, "stdout");
            var stderr = Forward(process.StandardError, "stderr");
            if (process.StandardInput is not { } stdin) throw new IOException("Missing MXC input stream");
            async Task Feed()
            {
                using (stdin) await stdin.WriteAsync(Encoding.UTF8.GetBytes(script));
            }
            var feed = Feed();
            var workload = process.WaitAsync();
            var completion = Task.WhenAll(feed, stdout, stderr, workload);
            if (cancellation is not null && await Task.WhenAny(completion, cancellation) == cancellation)
                process.Kill();
            await completion;
            result = await workload;
        }
        finally
        {
            if (staged is not null)
            {
                // Close out the MXC job before its filesystem lease can be released.
                process.Kill();
                await process.WaitAsync();
            }
        }
    }
    if (staged is not null)
    {
        await staged.WorkloadStopped();
        await Emit(new { type = "workload-stopped" });
    }
    if (cancellation?.IsCompleted == true) return (125, false, true, false);
    bool refused = false;
    if (staged is not null && result.ExitCode == 0 && !result.TimedOut)
    {
        try { refused = !staged.TryWriteBack(cancellation!); }
        finally { writeBack = staged.Outcome; }
    }
    if (refused && cancellation?.IsCompleted == true) return (125, false, true, false);
    return (refused ? 125 : result.ExitCode, result.TimedOut, false, refused);
}

sealed record LaunchRequest(string Command, string Script, string WorkingDirectory, List<string> ReadonlyPaths,
    List<string> ReadwritePaths, List<string> DeniedPaths, Dictionary<string, string> Environment, uint TimeoutMs,
    Dictionary<string, string>? ReviewedIdentities = null, ProjectEditRequest? ProjectEdit = null);
sealed record CommandPlan(string Command, string WorkingDirectory, string? TemporaryDirectory);
