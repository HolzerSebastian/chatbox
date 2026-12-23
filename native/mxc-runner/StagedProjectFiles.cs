using Microsoft.Win32.SafeHandles;

internal sealed record ProjectScope(string RelativePath, string? FileIdentity, bool Directory, bool Writable);
internal sealed record WorkspaceWriteBack(int Published, int Unchanged, int Refused);

internal sealed class StagedProjectFiles
{
    private sealed record InputFile(string? Identity, bool Writable)
    {
        internal WorkspaceFileData? Data { get; set; }
    }

    private readonly string project;
    private readonly string? recoveryDirectory;
    private readonly string[] deniedPaths;
    private readonly IReadOnlyDictionary<string, string> reviewedDirectories;
    private readonly ProjectScope[] scopes;
    private readonly Dictionary<string, string> directories = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, InputFile> files = new(StringComparer.OrdinalIgnoreCase);
    private readonly HashSet<string> copiedDirectories = new(StringComparer.OrdinalIgnoreCase);
    internal long InputBytes { get; private set; }
    internal WorkspaceWriteBack Outcome { get; private set; } = new(0, 0, 0);

    internal StagedProjectFiles(string project, ProjectEditRequest request, IReadOnlyList<string> deniedPaths, Task cancellation)
    {
        this.project = project;
        recoveryDirectory = request.RecoveryDirectory;
        this.deniedPaths = deniedPaths.Select(path => Path.TrimEndingDirectorySeparator(Path.GetFullPath(path))).ToArray();
        reviewedDirectories = request.DirectoryIdentities;
        scopes = request.Scopes ?? [new(request.RelativePath ?? "", request.FileIdentity, Directory: false, Writable: true)];
        foreach (var (absolute, identity) in request.DirectoryIdentities)
        {
            var relative = Path.GetRelativePath(project, absolute);
            if (relative == ".") relative = "";
            if (ValidRelativePath(relative)) directories.Add(relative, identity);
        }
        if (!directories.ContainsKey("")) throw new ConfinementScopeRefusedException("missing_reviewed_project_identity");
        using var approved = ConfinementScopeLease.AcquireDirectories(request.DirectoryIdentities);
        foreach (var scope in scopes)
        {
            var relative = scope.RelativePath;
            if (!ValidRelativePath(relative) || (!scope.Directory && relative.Length == 0) || ProtectedPath(relative))
                throw new ConfinementScopeRefusedException("invalid_project_relative_path");
            if (!directories.ContainsKey(scope.Directory ? relative : Parent(relative)))
                throw new ConfinementScopeRefusedException("missing_reviewed_project_identity");
            if (scope.Directory) CaptureDirectory(relative, scope.Writable, cancellation);
            else
            {
                if (scope.Writable)
                {
                    using var recovery = OpenPublication(relative);
                    recovery.Recover(cancellation);
                }
                CaptureFile(relative, scope.Writable, scope.FileIdentity, exact: true);
            }
        }
    }

    internal void Stage(string workspace, Task cancellation)
    {
        using var approved = ConfinementScopeLease.AcquireDirectories(reviewedDirectories);
        foreach (var relative in copiedDirectories)
            Directory.CreateDirectory(Path.Combine(workspace, relative));
        foreach (var (relative, file) in files)
        {
            if (cancellation.IsCompleted) throw new OperationCanceledException();
            using var parent = OpenParent(relative);
            var original = Path.Combine(project, relative);
            var staged = Path.Combine(workspace, relative);
            Directory.CreateDirectory(Path.GetDirectoryName(staged)!);
            if (file.Identity is null)
            {
                if (Exists(original)) throw new ConfinementScopeRefusedException("reviewed_identity_changed");
                continue;
            }
            using var source = ConfinementScopeLease.OpenBoundFile(original, writeData: false, out var input, out var identity);
            if (identity != file.Identity) throw new ConfinementScopeRefusedException("reviewed_identity_changed");
            WorkspaceCapacityException.Check(workspace, RandomAccess.GetLength(input));
            using var output = File.OpenHandle(staged, FileMode.CreateNew, FileAccess.Write, FileShare.None);
            file.Data = WorkspaceFileData.Read(input, cancellation, output);
        }
    }

    internal bool Publish(string workspace, Task cancellation)
    {
        using var approved = ConfinementScopeLease.AcquireDirectories(reviewedDirectories);
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var scope in scopes.Where(scope => scope.Writable))
        {
            if (scope.Directory) PublishDirectory(workspace, scope.RelativePath, seen, cancellation);
            else if (seen.Add(scope.RelativePath)) PublishFile(workspace, scope.RelativePath, cancellation);
        }
        foreach (var (relative, file) in files)
            if (file.Writable && file.Identity is not null && !seen.Contains(relative)) Refused();
        return Outcome.Refused == 0;
    }

    private void CaptureDirectory(string relative, bool writable, Task cancellation)
    {
        if (cancellation.IsCompleted) throw new OperationCanceledException();
        var absolute = Path.Combine(project, relative);
        using var lease = ConfinementScopeLease.OpenBoundDirectory(absolute, out _, out var identity);
        if (directories.TryGetValue(relative, out var earlier) && identity != earlier)
            throw new ConfinementScopeRefusedException("reviewed_identity_changed");
        directories[relative] = identity;
        copiedDirectories.Add(relative);
        if (writable) WorkspacePublication.RecoverDirectory(absolute, identity, recoveryDirectory, cancellation);
        foreach (var child in Directory.EnumerateFileSystemEntries(absolute))
        {
            var childPath = Path.Combine(relative, Path.GetFileName(child));
            if (ProtectedPath(childPath)) continue;
            if (!ValidRelativePath(childPath)) throw new ConfinementScopeRefusedException("invalid_project_relative_path");
            var attributes = File.GetAttributes(child);
            if ((attributes & FileAttributes.ReparsePoint) != 0)
                throw new ConfinementScopeRefusedException("reparse_or_identity_refused");
            if ((attributes & FileAttributes.Directory) != 0) CaptureDirectory(childPath, writable, cancellation);
            else CaptureFile(childPath, writable, approvedIdentity: null, exact: false);
        }
    }

    private void CaptureFile(string relative, bool writable, string? approvedIdentity, bool exact)
    {
        var original = Path.Combine(project, relative);
        using var parent = OpenParent(relative);
        string? identity = null;
        long length = 0;
        if (!exact || approvedIdentity is not null || Exists(original))
        {
            using var source = ConfinementScopeLease.OpenBoundFile(original, writeData: false, out var handle, out identity);
            length = RandomAccess.GetLength(handle);
        }
        if (exact && (identity != approvedIdentity || (identity is null && !writable)))
            throw new ConfinementScopeRefusedException("reviewed_identity_changed");
        if (files.TryGetValue(relative, out var earlier))
        {
            if (earlier.Identity != identity) throw new ConfinementScopeRefusedException("reviewed_identity_changed");
            files[relative] = earlier with { Writable = earlier.Writable || writable };
        }
        else
        {
            InputBytes = checked(InputBytes + length);
            files.Add(relative, new(identity, writable));
        }
    }

    private void PublishDirectory(string workspace, string relative, HashSet<string> seen, Task cancellation)
    {
        if (cancellation.IsCompleted) throw new OperationCanceledException();
        var directory = Path.Combine(workspace, relative);
        if (!Exists(directory)) { Refused(); return; }
        using var staged = ConfinementScopeLease.OpenBoundDirectory(directory, out _);
        foreach (var child in Directory.EnumerateFileSystemEntries(directory).Order(StringComparer.OrdinalIgnoreCase))
        {
            var childPath = Path.Combine(relative, Path.GetFileName(child));
            if (!ValidRelativePath(childPath) || ProtectedPath(childPath)) { Refused(); continue; }
            var attributes = File.GetAttributes(child);
            if ((attributes & FileAttributes.ReparsePoint) != 0) { Refused(); continue; }
            if ((attributes & FileAttributes.Directory) != 0)
            {
                if (!directories.ContainsKey(childPath) && !PublishNewDirectory(childPath))
                {
                    Refused(); continue;
                }
                PublishDirectory(workspace, childPath, seen, cancellation);
            }
            else if (seen.Add(childPath)) PublishFile(workspace, childPath, cancellation);
        }
    }

    private void PublishFile(string workspace, string relative, Task cancellation)
    {
        var staged = Path.Combine(workspace, relative);
        files.TryGetValue(relative, out var file);
        if (!Exists(staged))
        {
            if (file?.Identity is not null) Refused();
            return;
        }
        try
        {
            using var stagedLease = ConfinementScopeLease.OpenBoundFile(staged, writeData: false, out var handle, out _);
            using var parent = OpenParent(relative);
            using var publication = OpenPublication(relative);
            publication.Recover(cancellation);
            switch (publication.Publish(file?.Identity, file?.Data, handle, cancellation))
            {
                case PublicationOutcome.Published: Outcome = Outcome with { Published = Outcome.Published + 1 }; break;
                case PublicationOutcome.Unchanged: Outcome = Outcome with { Unchanged = Outcome.Unchanged + 1 }; break;
                default: Refused(); break;
            }
        }
        catch (ConfinementScopeRefusedException) { Refused(); }
        catch (WorkspaceCleanupException cleanup) when (cleanup.Applied)
        {
            Outcome = Outcome with { Published = Outcome.Published + 1 };
            throw;
        }
    }

    private void Refused() => Outcome = Outcome with { Refused = Outcome.Refused + 1 };

    private bool PublishNewDirectory(string relative)
    {
        using var parent = OpenParent(relative);
        var destination = Path.Combine(project, relative);
        if (Exists(destination)) return false;
        var temporary = Path.Combine(Path.GetDirectoryName(destination)!, $".kidchat-{Guid.NewGuid():N}.directory");
        Directory.CreateDirectory(temporary);
        using var prepared = ConfinementScopeLease.OpenBoundDirectory(temporary, out _, out var identity,
            out var directory, publication: true);
        if (!ConfinementScopeLease.TryRenameWithoutReplacement(directory, destination))
        {
            ConfinementScopeLease.DeletePublicationFile(directory);
            return false;
        }
        directories.Add(relative, identity);
        return true;
    }

    private WorkspacePublication OpenPublication(string relative) =>
        new(Path.Combine(project, relative), directories[Parent(relative)], recoveryDirectory);

    private ConfinementScopeLease OpenParent(string relative)
    {
        var parent = Parent(relative);
        var lease = ConfinementScopeLease.OpenBoundDirectory(Path.Combine(project, parent), out _, out var identity);
        if (directories.TryGetValue(parent, out var expected) && expected == identity) return lease;
        lease.Dispose();
        throw new ConfinementScopeRefusedException("reviewed_identity_changed");
    }

    private static string Parent(string relative) => Path.GetDirectoryName(relative) ?? "";

    private static bool Exists(string path)
    {
        try { File.GetAttributes(path); return true; }
        catch (FileNotFoundException) { return false; }
        catch (DirectoryNotFoundException) { return false; }
    }

    internal static bool ValidRelativePath(string relative)
        => relative.Length == 0 || (!Path.IsPathRooted(relative) && relative.Split('\\').All(component =>
            component.Length > 0 && !component.EndsWith('.') && !component.EndsWith(' ') &&
            component.IndexOfAny(Path.GetInvalidFileNameChars()) < 0 &&
            !System.Text.RegularExpressions.Regex.IsMatch(component,
                @"^(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(\.|$)", System.Text.RegularExpressions.RegexOptions.IgnoreCase)));

    private bool ProtectedPath(string relative)
    {
        var absolute = Path.Combine(project, relative);
        if (deniedPaths.Any(denied => absolute.Equals(denied, StringComparison.OrdinalIgnoreCase) ||
            absolute.StartsWith(Path.EndsInDirectorySeparator(denied) ? denied : denied + '\\', StringComparison.OrdinalIgnoreCase)))
            return true;
        var components = relative.Split('\\');
        for (int index = 0; index < components.Length; index++)
        {
            var component = components[index].ToLowerInvariant();
            if (component is ".ssh" or ".aws" or ".gnupg" or ".kube" or ".docker" or ".npmrc" or ".netrc" or ".env" or ".kid-chat" or ".chatbox-attachment-seeds.json" ||
                component.StartsWith(".env.", StringComparison.Ordinal) || component.StartsWith(".kidchat-", StringComparison.Ordinal))
                return true;
            if (component == ".git" && index + 1 < components.Length &&
                components[index + 1].ToLowerInvariant() is "config" or "hooks") return true;
        }
        return false;
    }
}
