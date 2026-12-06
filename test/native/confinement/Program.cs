using System.Diagnostics;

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
        try
        {
            var linkResult = Node("const fs=require('fs');try{fs.linkSync(process.argv[1],process.argv[2]);process.exit(7)}catch{console.log('link denied')}", file, Path.Combine(root, "late-alias.txt"));
            if (linkResult != "link denied") throw new Exception("Pinned exact-file alias insertion succeeded");
            passed++;
        }
        catch (Exception error) { lateAliasFailure = error; Console.Error.WriteLine("FAILED late exact-file alias insertion: " + error.Message); }
    }
    File.Move(file, file + "-old"); File.WriteAllText(file, "unreviewed replacement");
    Refused([file], [], "reviewed_identity_changed");
    identities[Key(file)] = ConfinementScopeLease.ReadIdentity(file);
    Node("require('fs').linkSync(process.argv[1],process.argv[2])", file, Path.Combine(root, "alias.txt"));
    Refused([file], [], "hard_link_scope_unenforceable");
    Console.WriteLine($"Confinement identity/refusal checks: {passed} passed, {(lateAliasFailure is null ? 0 : 1)} failed. Directory workload qualification remains blocked.");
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
