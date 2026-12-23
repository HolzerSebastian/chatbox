using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;

var root = Path.Combine(Path.GetTempPath(), "KidChatSandbox-confinement-" + Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(root);
var file = Path.Combine(root, "approved.txt");
File.WriteAllText(file, "approved original");
var identities = new Dictionary<string, string>();
int passed = 0;
Exception? lateAliasFailure = null;
string Key(string path) => path.Replace('\\', '/').ToLowerInvariant();
string Node(string script, params string[] arguments)
{
    var info = new ProcessStartInfo("node.exe") { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true };
    info.ArgumentList.Add("-e"); info.ArgumentList.Add(script);
    foreach (var argument in arguments) info.ArgumentList.Add(argument);
    using var child = Process.Start(info) ?? throw new Exception("Node prerequisite missing");
    var stdout = child.StandardOutput.ReadToEnd(); var stderr = child.StandardError.ReadToEnd();
    if (!child.WaitForExit(10000)) { child.Kill(entireProcessTree: true); throw new Exception("Owned Node test timed out"); }
    if (child.ExitCode != 0) throw new Exception($"Owned Node test failed (exit {child.ExitCode}): {stderr}; {stdout}");
    return stdout.Trim();
}

string Helper(string? request, params string[] arguments)
{
    var architecture = RuntimeInformation.ProcessArchitecture == Architecture.Arm64 ? "arm64" : "x64";
    var executable = Path.GetFullPath(Path.Combine("native", "mxc-runner", "bin", "Release", "net10.0-windows",
        "win-" + architecture, "publish", "KidChat.MxcRunner.exe"));
    var info = new ProcessStartInfo(executable) {
        RedirectStandardInput = request is not null, RedirectStandardOutput = true, RedirectStandardError = true,
        UseShellExecute = false, CreateNoWindow = true, StandardOutputEncoding = Encoding.UTF8,
    };
    foreach (var argument in arguments) info.ArgumentList.Add(argument);
    using var child = Process.Start(info) ?? throw new Exception("Owned native helper did not start");
    var stdout = child.StandardOutput.ReadToEndAsync();
    var stderr = child.StandardError.ReadToEndAsync();
    if (request is not null)
    {
        child.StandardInput.WriteLine(request);
        child.StandardInput.Flush();
    }
    if (!child.WaitForExit(85_000))
    {
        if (request is not null) child.StandardInput.Close();
        child.WaitForExit(30_000);
        throw new Exception("Owned native helper timed out");
    }
    if (child.ExitCode != 0)
    {
        using var error = JsonDocument.Parse(stdout.GetAwaiter().GetResult());
        throw new Exception("Owned native helper failed at " + error.RootElement.GetProperty("code").GetString());
    }
    _ = stderr.GetAwaiter().GetResult();
    return stdout.GetAwaiter().GetResult();
}

string[] ReadStagedExactFile(Guid session)
{
    var request = JsonSerializer.Serialize(new {
        command = "owned staged exact-file fixture",
        script = "[Console]::WriteLine($env:TEMP); Get-Content -LiteralPath 'approved.txt' -Raw; " +
            "if (Test-Path -LiteralPath (Join-Path $env:TEMP 'late-alias.txt')) { exit 7 }",
        workingDirectory = root, readonlyPaths = Array.Empty<string>(), readwritePaths = Array.Empty<string>(),
        deniedPaths = Array.Empty<string>(), environment = new Dictionary<string, string>(), timeoutMs = 30_000,
        projectEdit = new {
            session, directoryIdentities = new Dictionary<string, string> { [Key(root)] = ConfinementScopeLease.ReadIdentity(root) },
            scopes = new[] { new { relativePath = "approved.txt", fileIdentity = identities[Key(file)], directory = false, writable = false } },
        },
    });
    using var output = new MemoryStream();
    bool started = false, passed = false;
    foreach (var line in Helper(request).Split('\n', StringSplitOptions.RemoveEmptyEntries))
    {
        using var frame = JsonDocument.Parse(line);
        var data = frame.RootElement;
        switch (data.GetProperty("type").GetString())
        {
            case "started": started = true; break;
            case "stdout": output.Write(Convert.FromBase64String(data.GetProperty("data").GetString()!)); break;
            case "result": passed = data.GetProperty("exitCode").GetInt32() == 0 && data.GetProperty("backend").GetString() == "mxc"; break;
        }
    }
    if (!started || !passed) throw new Exception("The native exact-file snapshot did not complete under MXC");
    return Encoding.UTF8.GetString(output.ToArray()).Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries);
}

void Refused(IEnumerable<string> reads, IEnumerable<string> writes, string reason)
{
    try { using var lease = ConfinementScopeLease.Acquire(reads, writes, identities); throw new Exception("Unsafe scope accepted"); }
    catch (ConfinementScopeRefusedException error) when (error.Reason == reason) { passed++; }
}
try
{
    Refused([root], [], "directory_scope_unenforceable");
    Refused([], [root], "directory_scope_unenforceable");
    Refused([], [file], "exact_write_alias_scope_unenforceable");
    Refused([file], [], "reviewed_identity_changed");
    identities[Key(file)] = "unreviewed";
    Refused([file], [], "reviewed_identity_changed");
    identities[Key(file)] = ConfinementScopeLease.ReadIdentity(file);
    var nodeIdentityText = Node("const s=require('fs').statSync(process.argv[1],{bigint:true});console.log(`${s.dev}:${s.ino}:${s.birthtimeNs}`)", file);
    var nativeIdentityText = ConfinementScopeLease.ReadIdentityText(file);
    // Node Windows st_dev can be zero. Independently compare the file index and
    // creation time, while review/use retain the actual native volume identity.
    if (string.Join(':', nodeIdentityText.Split(':').Skip(1)) != string.Join(':', nativeIdentityText.Split(':').Skip(1)))
        throw new Exception($"Owned fixture identity mismatch: Node={nodeIdentityText}; native={nativeIdentityText}");
    using (var lease = ConfinementScopeLease.Acquire([file], [], identities))
    {
        try { File.Move(file, file + "-old"); throw new Exception("Pinned exact file was renamed"); }
        catch (IOException) { passed++; }
        try { Directory.Move(root, root + "-old"); throw new Exception("Pinned ancestor was renamed"); }
        catch (IOException) { passed++; }
        var result = Node("const fs=require('fs');let denied=false;try{fs.writeFileSync(process.argv[1],'unreviewed')}catch{denied=true}if(!denied||fs.readFileSync(process.argv[1],'utf8')!=='approved original')process.exit(7);console.log('original, write denied')", file);
        if (result != "original, write denied") throw new Exception("Pinned child read failed");
        passed++;
        var workspaceSession = Guid.NewGuid();
        try
        {
            var before = ReadStagedExactFile(workspaceSession);
            if (before is not [var stagedTemp, "approved original"] ||
                !System.Text.RegularExpressions.Regex.IsMatch(stagedTemp, @"^[EFGHXYZ]:\\temp$", System.Text.RegularExpressions.RegexOptions.IgnoreCase) ||
                StringComparer.OrdinalIgnoreCase.Equals(Path.GetPathRoot(stagedTemp), Path.GetPathRoot(root)) ||
                new DriveInfo(Path.GetPathRoot(stagedTemp)!).DriveType != DriveType.Fixed)
                throw new Exception("The staged exact-file fixture has no verified separate local volume");
            var linkResult = Node("const fs=require('fs');try{fs.linkSync(process.argv[1],process.argv[2]);process.exit(7)}catch{console.log('link denied')}", file, Path.Combine(stagedTemp, "late-alias.txt"));
            if (linkResult != "link denied" || !ReadStagedExactFile(workspaceSession).SequenceEqual(before))
                throw new Exception("Late exact-file alias insertion changed the isolated workload view");
            passed++;
        }
        catch (Exception error) { lateAliasFailure = error; Console.Error.WriteLine("FAILED late exact-file alias insertion: " + error.Message); }
        finally { Helper(null, "--close-workspace-session", workspaceSession.ToString("D")); }
    }
    File.Move(file, file + "-old"); File.WriteAllText(file, "unreviewed replacement");
    Refused([file], [], "reviewed_identity_changed");
    identities[Key(file)] = ConfinementScopeLease.ReadIdentity(file);
    Node("require('fs').linkSync(process.argv[1],process.argv[2])", file, Path.Combine(root, "alias.txt"));
    Refused([file], [], "hard_link_scope_unenforceable");
    Console.WriteLine($"Confinement identity and staged alias checks: {passed} passed, {(lateAliasFailure is null ? 0 : 1)} failed.");
    if (lateAliasFailure is not null) Environment.ExitCode = 1;
}
finally
{
    var expectedParent = Path.GetFullPath(Path.GetTempPath()).TrimEnd(Path.DirectorySeparatorChar);
    if (!StringComparer.OrdinalIgnoreCase.Equals(Path.GetDirectoryName(Path.GetFullPath(root)), expectedParent) ||
        !Path.GetFileName(root).StartsWith("KidChatSandbox-confinement-", StringComparison.Ordinal))
        throw new Exception("Refusing cleanup outside the explicitly owned QA directory");
    Directory.Delete(root, recursive: true);
}
