using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

internal static class ManagedPublicationChecks
{
    internal static void Run(string root)
    {
        root = Path.TrimEndingDirectorySeparator(Path.GetFullPath(root));
        var locality = Path.GetPathRoot(root)!;
        if (locality.Length != 3 || !"ABCDEFGHXYZ".Contains(locality[0]) ||
            new DriveInfo(locality).DriveType != DriveType.Fixed)
            throw new IOException("The publication check requires a local fixed volume.");
        using var rootLease = ConfinementScopeLease.OpenBoundDirectory(root, out _);
        var directory = Directory.CreateDirectory(Path.Combine(root, $"KidChatSandbox-publication-{Guid.NewGuid():N}")).FullName;
        try { RunChecks(directory); }
        finally { Directory.Delete(directory, recursive: true); }
        Console.WriteLine($"Streamed publication and recovery passed on {new DriveInfo(locality).DriveFormat}.");
    }

    private static void RunChecks(string root)
    {
        var path = Path.Combine(root, "target");
        var source = Path.Combine(root, "staged");
        var records = Path.Combine(root, "records");
        File.WriteAllText(source, "prepared replacement");
        using var staged = File.OpenHandle(source, FileMode.Open, FileAccess.Read, FileShare.Read);
        Task cancellation = new TaskCompletionSource().Task;
        using var parent = ConfinementScopeLease.OpenBoundDirectory(root, out _, out var parentIdentity);
        using var reviewedDirectory = ConfinementScopeLease.AcquireDirectories(new Dictionary<string, string>
        {
            [root] = parentIdentity,
        });
        using var publication = new WorkspacePublication(path, parentIdentity, records);

        File.WriteAllText(path, "original contents");
        var original = Inspect(path, cancellation);
        Require(publication.Publish(original.Identity, original.Data, staged, cancellation) == PublicationOutcome.Published,
            "A reviewed existing file was not published.");
        Require(File.ReadAllText(path) == "prepared replacement", "Replacement bytes did not match.");

        File.WriteAllText(path, "concurrent");
        Require(publication.Publish(null, null, staged, cancellation) == PublicationOutcome.Refused,
            "A concurrent creation was not refused.");
        Require(File.ReadAllText(path) == "concurrent", "A concurrent creation was overwritten.");
        File.Delete(path);
        Require(publication.Publish(null, null, staged, cancellation) == PublicationOutcome.Published,
            "A reviewed new file was not published.");
        Require(File.ReadAllText(path) == "prepared replacement", "New-file bytes did not match.");

        foreach (var checkpoint in new[] { "before-copy-complete", "original-moved", "published", "later-edit" })
        {
            File.WriteAllText(path, "before interruption");
            var reviewed = Inspect(path, cancellation);
            var id = Guid.NewGuid().ToString("N");
            var prepared = Path.Combine(root, $".kidchat-{id}.pending");
            var backup = Path.Combine(root, $".kidchat-{id}.original");
            File.WriteAllText(prepared, checkpoint == "before-copy-complete" ? "partial" : "prepared replacement");
            var preparedIdentity = ConfinementScopeLease.ReadIdentity(prepared);
            var key = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(path.ToUpperInvariant())));
            var record = Path.Combine(records, $"{key}-{id}.json");
            File.WriteAllText(record, JsonSerializer.Serialize(new {
                Destination = path, ParentIdentity = parentIdentity, OriginalIdentity = reviewed.Identity,
                Original = reviewed.Data, PreparedIdentity = preparedIdentity, Prepared = WorkspaceFileData.Read(staged, cancellation)
            }));
            if (checkpoint != "before-copy-complete") File.Move(path, backup);
            if (checkpoint is "published" or "later-edit") File.Move(prepared, path);
            if (checkpoint == "later-edit")
            {
                File.WriteAllText(path, "later edit");
                try
                {
                    publication.Recover(cancellation);
                    throw new IOException("Later edits must produce a recovery conflict.");
                }
                catch (WorkspaceRecoveryException) { }
                Require(File.ReadAllText(path) == "later edit" && File.Exists(record) && File.Exists(backup),
                    "A conflicting recovery lost data or deleted its evidence.");
                File.Delete(backup);
                File.Delete(record);
                continue;
            }
            try
            {
                publication.Recover(cancellation);
                publication.Recover(cancellation);
            }
            catch (WorkspaceRecoveryException error)
            {
                throw new IOException($"Recovery refused checkpoint {checkpoint}.", error);
            }
            var expected = checkpoint == "published" ? "prepared replacement" : "before interruption";
            Require(File.ReadAllText(path) == expected && !File.Exists(prepared) && !File.Exists(backup) && !File.Exists(record),
                $"Recovery did not converge at checkpoint {checkpoint}.");
        }
    }

    private static (string Identity, WorkspaceFileData Data) Inspect(string path, Task cancellation)
    {
        using var lease = ConfinementScopeLease.OpenBoundFile(path, writeData: false, out var handle, out var identity);
        return (identity, WorkspaceFileData.Read(handle, cancellation));
    }

    private static void Require(bool condition, string message)
    {
        if (!condition) throw new IOException(message);
    }
}
