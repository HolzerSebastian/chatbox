using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Text.Json;
using Microsoft.Mxc.Sdk.V1;
using System.Management.Automation.Language;

// A separate, short-lived process retains MXC's policy/job until all workload descendants are terminated.
// Workload output is framed so it cannot impersonate launcher diagnostics or launch status.
Console.InputEncoding = new UTF8Encoding(false, true);
Console.OutputEncoding = new UTF8Encoding(false);
var json = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
var outputLock = new SemaphoreSlim(1);
async Task Emit(object value)
{
    await outputLock.WaitAsync();
    try { await Console.Out.WriteLineAsync(JsonSerializer.Serialize(value)); }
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
try
{
    if (args is ["--system-paths"])
    {
        await Emit(new {
            systemRoot = Path.GetDirectoryName(Environment.SystemDirectory),
            programFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            systemDrive = Path.GetPathRoot(Environment.SystemDirectory)
        }); return 0;
    }
    if (args is ["--classify-powershell"])
    {
        var planInput = JsonSerializer.Deserialize<CommandPlan>(await Console.In.ReadLineAsync() ?? "", json) ?? throw new IOException("Missing command plan");
        var ast = Parser.ParseInput(planInput.Command, out _, out var errors);
        var operations = new List<object>();
        bool unknown = errors.Length != 0 || ast.FindAll(a => a is AssignmentStatementAst or FunctionDefinitionAst or ScriptBlockExpressionAst or InvokeMemberExpressionAst, true).Any();
        foreach (var command in ast.FindAll(a => a is CommandAst, true).Cast<CommandAst>())
        {
            if (command.InvocationOperator != TokenKind.Unknown || command.Redirections.Count != 0 || command.CommandElements[0] is not StringConstantExpressionAst executable) { unknown = true; break; }
            var name = executable.Value.ToLowerInvariant();
            var operation = name is "set-content" or "add-content" ? "write" : name is "get-content" or "get-childitem" ? "read" : null;
            if (operation is null) { unknown = true; break; }
            var positional = new List<string>(); string? target = null;
            var parameters = new HashSet<string>(operation == "write" ? ["path", "literalpath", "value", "encoding", "nonewline"] : ["path", "literalpath", "raw", "recurse", "force", "totalcount", "tail", "encoding"]);
            for (var i = 1; i < command.CommandElements.Count; i++)
            {
                if (command.CommandElements[i] is CommandParameterAst parameter)
                {
                    var key = parameter.ParameterName.ToLowerInvariant();
                    if (!parameters.Contains(key) || parameter.Argument is not null) { unknown = true; break; }
                    if (key is "nonewline" or "raw" or "recurse" or "force") continue;
                    if (++i >= command.CommandElements.Count || command.CommandElements[i] is not StringConstantExpressionAst argument) { unknown = true; break; }
                    if (key is "path" or "literalpath") { if (target is not null) unknown = true; target = argument.Value; }
                }
                else if (command.CommandElements[i] is StringConstantExpressionAst value) positional.Add(value.Value);
                else { unknown = true; break; }
            }
            target ??= positional.FirstOrDefault() ?? (name == "get-childitem" ? planInput.WorkingDirectory : null);
            if (target is null || target.IndexOfAny(['*', '?', '[', ']']) >= 0 || positional.Count > (operation == "write" ? 2 : 1)) { unknown = true; break; }
            operations.Add(new { operation, path = Path.GetFullPath(target, planInput.WorkingDirectory) });
        }
        if (operations.Count == 0) unknown = true;
        var destructive = ast.FindAll(a => a is CommandAst, true).Cast<CommandAst>()
            .Any(command => command.GetCommandName()?.ToLowerInvariant() is "remove-item" or "rm" or "del" or "erase" or "rd" or "rmdir");
        await Emit(new { unknown, destructive, operations = unknown ? new List<object>() : operations }); return 0;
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
    if (args is ["--read-policy"])
    {
        var policyPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "KID-Chat-Desktop", "policy.json");
        if (!File.Exists(policyPath)) { await Emit(new { version = 1 }); return 0; }
        // Every ancestor must be non-reparse and writable only by SYSTEM / Administrators / TrustedInstaller.
        for (var current = new FileInfo(policyPath) as FileSystemInfo; current is not null;
             current = current is FileInfo file ? file.Directory : ((DirectoryInfo)current).Parent)
        {
            if ((current.Attributes & FileAttributes.ReparsePoint) != 0) throw new IOException("Policy path contains a reparse point");
            FileSystemSecurity security = current is FileInfo f ? f.GetAccessControl() : ((DirectoryInfo)current).GetAccessControl();
            var owner = security.GetOwner(typeof(SecurityIdentifier))?.Value ?? throw new IOException("Policy owner is unavailable");
            bool Trusted(string sid) => sid is "S-1-5-18" or "S-1-5-32-544" or "S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464";
            if (!Trusted(owner)) throw new IOException("Policy path has an untrusted owner");
            foreach (FileSystemAccessRule rule in security.GetAccessRules(true, true, typeof(SecurityIdentifier)))
            {
                // A directory's CreateFiles right does not allow replacing an existing protected child;
                // DeleteSubdirectoriesAndFiles, WriteData and ACL ownership changes do.
                var writes = FileSystemRights.WriteAttributes |
                    FileSystemRights.WriteExtendedAttributes | FileSystemRights.Delete | FileSystemRights.DeleteSubdirectoriesAndFiles |
                    FileSystemRights.ChangePermissions | FileSystemRights.TakeOwnership;
                if (current is FileInfo) writes |= FileSystemRights.WriteData | FileSystemRights.AppendData;
                if (rule.AccessControlType == AccessControlType.Allow && !Trusted(rule.IdentityReference.Value) &&
                    (rule.FileSystemRights & writes) != 0 && (rule.PropagationFlags & PropagationFlags.InheritOnly) == 0)
                    throw new IOException("Policy path is writable by a non-administrator");
            }
        }
        await Console.Out.WriteLineAsync(await File.ReadAllTextAsync(policyPath));
        return 0;
    }
    if (args is ["--probe"])
    {
        var backend = MxcPlatform.GetAvailableBackends().FirstOrDefault(b => b.Backend == ContainmentBackend.ProcessContainer);
        await Emit(new { available = backend is not null, reason = backend is null ? "Windows MXC ProcessContainer is unavailable; install a supported Windows update" : null });
        return 0;
    }
    if (args.Length != 0) throw new ArgumentException("Unknown helper operation");
    var line = await Console.In.ReadLineAsync() ?? throw new IOException("Missing launch request");
    if (Encoding.UTF8.GetByteCount(line) > 8_000_000) throw new IOException("Launch request too large");
    var input = JsonSerializer.Deserialize<LaunchRequest>(line, json) ?? throw new IOException("Invalid launch request");
    var request = new ContainerRequest(input.Command)
    {
        Containment = new Containment.ProcessContainer {
            Capabilities = ["registryRead"],
            Ui = new ProcessContainerUiPolicy { Isolation = ProcessContainerUiIsolation.Desktop },
            Filesystem = new ProcessContainerFilesystemPolicy {
                EnumeratePaths = input.ReadonlyPaths.Concat(input.ReadwritePaths).Select(Path.GetPathRoot)
                    .Where(root => root is not null && !root.StartsWith("\\\\")).Select(root => root!).Distinct(StringComparer.OrdinalIgnoreCase).ToList()
            }
        },
        WorkingDirectory = input.WorkingDirectory,
        Filesystem = new FilesystemPolicy { ReadonlyPaths = input.ReadonlyPaths, ReadwritePaths = input.ReadwritePaths, DeniedPaths = input.DeniedPaths },
        Environment = input.Environment,
        InheritDefaultEnvironment = false,
        // Arbitrary processes are offline: a destination filter cannot enforce data-transfer consent.
        Network = new NetworkPolicy { Egress = new NetworkEgressPolicy { Default = NetworkAction.Deny }, Ingress = new NetworkIngressPolicy { Default = NetworkAction.Deny, HostLoopback = NetworkAction.Deny } },
        // Win32k/desktop handles are required during PowerShell and Node DLL startup.
        Ui = new UiPolicy { Disable = false, Clipboard = ClipboardPolicy.None, AllowInputInjection = false },
        TimeoutMs = input.TimeoutMs,
    };
    using var process = await MxcContainer.SpawnAsync(request);
    launched = true;
    await Emit(new { type = "started" });
    var stdout = Forward(process.StandardOutput, "stdout");
    var stderr = Forward(process.StandardError, "stderr");
    if (process.StandardInput is not { } stdin) throw new IOException("Missing MXC input stream");
    await stdin.WriteAsync(Encoding.UTF8.GetBytes(input.Script));
    stdin.Close();
    var result = await process.WaitAsync();
    await Task.WhenAll(stdout, stderr);
    await Emit(new { type = "result", exitCode = result.ExitCode, timedOut = result.TimedOut });
    return 0;
}
catch (Exception error)
{
    // Native diagnostics may contain environment values and command text. Keep errors structural.
    await Emit(new { type = "error", launched, code = error is MxcException mxc ? mxc.Code.ToString() : error.GetType().Name });
    return 1;
}

sealed record LaunchRequest(string Command, string Script, string WorkingDirectory, List<string> ReadonlyPaths,
    List<string> ReadwritePaths, List<string> DeniedPaths, Dictionary<string, string> Environment, uint TimeoutMs);
sealed record CommandPlan(string Command, string WorkingDirectory);
