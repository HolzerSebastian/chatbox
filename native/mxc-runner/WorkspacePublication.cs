using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Win32.SafeHandles;

internal enum PublicationOutcome { Unchanged, Published, Refused }

internal sealed class WorkspacePublication : IDisposable
{
    private sealed record Journal(string Destination, string ParentIdentity, string? OriginalIdentity, WorkspaceFileData? Original,
        string PreparedIdentity, WorkspaceFileData Prepared);

    private readonly string target;
    private readonly string parent;
    private readonly string parentIdentity;
    private readonly string journals;
    private readonly string journalPrefix;
    private readonly ConfinementScopeLease journalDirectory;
    private const int MaximumJournalBytes = 256 * 1024;

    internal WorkspacePublication(string destination, string approvedParent, string? recoveryDirectory)
    {
        target = destination;
        parent = Path.GetDirectoryName(target)!;
        parentIdentity = approvedParent;
        journalPrefix = JournalPrefix(target);
        journals = OpenRecoveryDirectory(recoveryDirectory);
        journalDirectory = ConfinementScopeLease.OpenBoundDirectory(journals, out _);
    }

    private static string JournalPrefix(string destination) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(destination.ToUpperInvariant()))) + "-";

    private static string OpenRecoveryDirectory(string? recoveryDirectory)
    {
        if (recoveryDirectory is null)
        {
            var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            using var localLease = ConfinementScopeLease.OpenBoundDirectory(local, out _);
            var app = Directory.CreateDirectory(Path.Combine(local, "KID-Chat-Desktop")).FullName;
            recoveryDirectory = Path.Combine(app, "workspace-write-back");
        }
        var fullPath = Path.GetFullPath(recoveryDirectory);
        using var profile = ConfinementScopeLease.OpenBoundDirectory(Path.GetDirectoryName(fullPath)!, out _);
        return Directory.CreateDirectory(fullPath).FullName;
    }

    private (string Prepared, string Backup) PayloadPaths(string id) =>
        (Path.Combine(parent, $".kidchat-{id}.pending"), Path.Combine(parent, $".kidchat-{id}.original"));

    private static ConfinementScopeLease? Open(string path, out SafeFileHandle? file, out string? identity)
    {
        try
        {
            var lease = ConfinementScopeLease.OpenBoundFile(path, writeData: false, out var opened,
                out var actual, publication: true);
            file = opened;
            identity = actual;
            return lease;
        }
        catch (FileNotFoundException)
        {
            file = null;
            identity = null;
            return null;
        }
    }

    internal void Recover(Task cancellation)
    {
        using var directory = ConfinementScopeLease.OpenBoundDirectory(parent, out _, out var actualParent);
        if (parentIdentity != actualParent)
            throw new ConfinementScopeRefusedException("reviewed_identity_changed");
        foreach (var path in Directory.EnumerateFiles(journals, journalPrefix + "*.json"))
        {
            var stem = Path.GetFileNameWithoutExtension(path);
            if (!stem.StartsWith(journalPrefix, StringComparison.Ordinal) ||
                !Guid.TryParseExact(stem[journalPrefix.Length..], "N", out var id))
                continue;
            using var record = Open(path, out var recordHandle, out _);
            if (recordHandle is null) continue;
            var (preparedPath, backupPath) = PayloadPaths(id.ToString("N"));
            try
            {
                var journal = ReadJournal(recordHandle);
                if (!StringComparer.OrdinalIgnoreCase.Equals(journal.Destination, target) ||
                    journal.ParentIdentity != parentIdentity || !RecoverFile(journal, preparedPath, backupPath, cancellation))
                    throw new WorkspaceRecoveryException();
                ConfinementScopeLease.DeletePublicationFile(recordHandle);
            }
            catch (Exception error) when (error is IOException or JsonException or ConfinementScopeRefusedException)
            {
                throw new WorkspaceRecoveryException(error);
            }
        }
    }

    internal static void RecoverDirectory(string parent, string identity, string? recoveryDirectory, Task cancellation)
    {
        var root = OpenRecoveryDirectory(recoveryDirectory);
        using var bound = ConfinementScopeLease.OpenBoundDirectory(root, out _);
        foreach (var path in Directory.EnumerateFiles(root, "*.json"))
        {
            if (cancellation.IsCompleted) throw new OperationCanceledException();
            string destination;
            try
            {
                using var lease = ConfinementScopeLease.OpenBoundFile(path, writeData: false, out var record, out _);
                destination = ReadJournal(record).Destination;
                if (!Path.IsPathFullyQualified(destination) || destination != Path.GetFullPath(destination) ||
                    !StringComparer.OrdinalIgnoreCase.Equals(Path.GetDirectoryName(destination), parent) ||
                    !Path.GetFileName(path).StartsWith(JournalPrefix(destination), StringComparison.Ordinal)) continue;
            }
            catch (Exception error) when (error is IOException or JsonException or ConfinementScopeRefusedException or ArgumentException)
            {
                // A damaged journal without a readable destination cannot be attributed to this directory.
                continue;
            }
            using var publication = new WorkspacePublication(destination, identity, root);
            publication.Recover(cancellation);
        }
    }

    private static Journal ReadJournal(SafeFileHandle file)
    {
        if (RandomAccess.GetLength(file) > MaximumJournalBytes)
            throw new IOException("Invalid workspace recovery metadata.");
        using var stream = new FileStream(new SafeFileHandle(file.DangerousGetHandle(), ownsHandle: false), FileAccess.Read);
        return JsonSerializer.Deserialize<Journal>(stream) ?? throw new IOException("Missing workspace recovery metadata.");
    }

    private bool RecoverFile(Journal journal, string preparedPath, string backupPath, Task cancellation)
    {
        using var targetLease = Open(target, out var current, out var currentIdentity);
        using var preparedLease = Open(preparedPath, out var prepared, out var pendingIdentity);
        using var backupLease = Open(backupPath, out var backup, out var backupIdentity);
        if (prepared is not null && pendingIdentity != journal.PreparedIdentity) return false;
        if (backup is not null && (backupIdentity != journal.OriginalIdentity ||
            WorkspaceFileData.Read(backup, cancellation) != journal.Original)) return false;

        if (currentIdentity == journal.PreparedIdentity && current is not null)
        {
            if (WorkspaceFileData.Read(current, cancellation) != journal.Prepared) return false;
            if (backup is not null) ConfinementScopeLease.DeletePublicationFile(backup);
        }
        else if (current is null && backup is not null && prepared is not null)
        {
            // The original was moved aside and publication did not happen.
            if (!ConfinementScopeLease.TryRenameWithoutReplacement(backup, target)) return false;
        }
        else if (currentIdentity != journal.OriginalIdentity || backup is not null ||
            (current is not null && WorkspaceFileData.Read(current, cancellation) != journal.Original)) return false;
        if (prepared is not null) ConfinementScopeLease.DeletePublicationFile(prepared);
        return true;
    }

    internal PublicationOutcome Publish(string? reviewedIdentity, WorkspaceFileData? original, SafeFileHandle staged, Task cancellation)
    {
        using var directory = ConfinementScopeLease.OpenBoundDirectory(parent, out _, out var actualParent);
        if (parentIdentity != actualParent) return PublicationOutcome.Refused;
        using var targetLease = Open(target, out var current, out var identity);
        if (identity != reviewedIdentity || (current is not null && WorkspaceFileData.Read(current, cancellation) != original))
            return PublicationOutcome.Refused;
        var intended = WorkspaceFileData.Read(staged, cancellation);
        if (intended == original) return PublicationOutcome.Unchanged;
        WorkspaceCapacityException.Check(parent, intended.Length);
        var id = Guid.NewGuid().ToString("N");
        var (preparedPath, backupPath) = PayloadPaths(id);
        var recordPath = Path.Combine(journals, journalPrefix + id + ".json");
        var pendingRecord = recordPath + ".writing";
        using var prepared = ConfinementScopeLease.CreatePublicationFile(preparedPath, out var preparedIdentity);
        bool retain = false;
        string operation = "write_recovery_metadata";
        try
        {
            using (var record = new FileStream(pendingRecord, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                JsonSerializer.Serialize(record, new Journal(target, parentIdentity, identity, original, preparedIdentity, intended));
                record.Flush(flushToDisk: true);
            }
            File.Move(pendingRecord, recordPath);
            operation = "copy_replacement";
            if (WorkspaceFileData.Read(staged, cancellation, prepared) != intended)
                throw new IOException("The staged file changed during write-back.");
            if (current is not null)
            {
                operation = "preserve_file_permissions";
                using var stream = new FileStream(new SafeFileHandle(prepared.DangerousGetHandle(), ownsHandle: false), FileAccess.Write);
                stream.SetAccessControl(new FileInfo(target).GetAccessControl(System.Security.AccessControl.AccessControlSections.Access));
                RandomAccess.FlushToDisk(prepared);
            }
            if (cancellation.IsCompleted) throw new OperationCanceledException();

            // Windows refuses a rename-over while the reviewed object has
            // delete sharing disabled. Move that exact object aside first and
            // publish complete, flushed bytes with a no-replace rename.
            if (current is not null)
            {
                operation = "move_reviewed_original";
                if (!ConfinementScopeLease.TryRenameWithoutReplacement(current, backupPath)) return PublicationOutcome.Refused;
                retain = true;
            }
            try
            {
                operation = "publish_prepared_file";
                if (!ConfinementScopeLease.TryRenameWithoutReplacement(prepared, target))
                {
                    if (retain) throw new WorkspaceRecoveryException();
                    return PublicationOutcome.Refused;
                }
            }
            catch (IOException error) when (retain) { throw new WorkspaceRecoveryException(error); }
            retain = true;
            try
            {
                if (current is not null) ConfinementScopeLease.DeletePublicationFile(current);
                File.Delete(recordPath);
            }
            catch (IOException error) { throw new WorkspaceCleanupException(applied: true, error); }
            return PublicationOutcome.Published;
        }
        catch (IOException error)
        {
            error.Data["workspaceOperation"] = operation;
            throw;
        }
        finally
        {
            if (!retain)
            {
                ConfinementScopeLease.DeletePublicationFile(prepared);
                File.Delete(pendingRecord);
                File.Delete(recordPath);
            }
        }
    }

    public void Dispose() => journalDirectory.Dispose();
}

internal sealed class WorkspaceRecoveryException(Exception? cause = null)
    : IOException("An interrupted workspace publication requires review.", cause);

internal sealed class WorkspaceCleanupException(bool applied, Exception failure)
    : IOException("The workspace cleanup did not complete.", failure)
{
    public bool Applied { get; } = applied;
}
