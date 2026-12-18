using System.Text.Json;
using Microsoft.Win32.SafeHandles;

// The probe stages one approved existing file in an owned workspace. Only the
// host opens the original, and the returned edit never takes a path from MXC.
sealed class ProjectFileEdit(
    string original, string staged, ConfinementScopeLease workspace, string parentIdentity,
    string? identity, byte[]? originalBytes) : IDisposable
{
    private const int MaximumFileBytes = 64 * 1024;

    public static ProjectFileEdit Stage(string original, string staged, bool allowCreation = false)
    {
        using var source = ConfinementScopeLease.OpenBoundDirectory(Path.GetDirectoryName(original)!, out _, out var parentIdentity);
        var workspace = ConfinementScopeLease.OpenBoundDirectory(Path.GetDirectoryName(staged)!, out _);
        try
        {
            if (allowCreation && !Path.Exists(original))
            {
                if (Path.Exists(staged)) throw new IOException("The staging name already exists.");
                return new(original, staged, workspace, parentIdentity, null, null);
            }
            using var lease = ConfinementScopeLease.OpenBoundFile(original, writeData: false, out var handle, out var identity);
            var bytes = ReadFile(handle);
            using (var destination = new FileStream(staged, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                destination.Write(bytes);
            return new(original, staged, workspace, parentIdentity, identity, bytes);
        }
        catch { workspace.Dispose(); throw; }
    }

    // Called after the known probe workload has completed. Reopen the original
    // with exclusive write access and bind comparison and mutation to one handle.
    public bool TryWriteBack(string recoveryFile, Action? recordFlushed = null, Action? dataFlushed = null)
    {
        if (!Path.Exists(staged)) return originalBytes is null;
        // An atomic editor can replace the staged name. After the job exits,
        // read the resulting entry through a new plain, single-link handle.
        using var stagedLease = ConfinementScopeLease.OpenBoundFile(staged, writeData: false, out var stagedHandle, out _);
        var updated = ReadFile(stagedHandle);
        if (originalBytes is null) return ConfinementScopeLease.PublishNewFile(original, parentIdentity, updated);
        using var parent = ConfinementScopeLease.OpenBoundDirectory(Path.GetDirectoryName(original)!, out _, out var currentParent);
        if (currentParent != parentIdentity) return false;
        using var lease = ConfinementScopeLease.OpenBoundFile(original, writeData: true, out var handle, out var currentIdentity);
        if (currentIdentity != identity || !ReadFile(handle).AsSpan().SequenceEqual(originalBytes)) return false;
        if (updated.AsSpan().SequenceEqual(originalBytes)) return true;

        // Keep the preimage outside the granted workspace. It remains available
        // for reconciliation if this process exits before completing the write.
        using (var record = new FileStream(recoveryFile, FileMode.CreateNew, FileAccess.Write, FileShare.Read))
        {
            JsonSerializer.Serialize(record, new ProjectFileRecovery(original, identity!, originalBytes, updated));
            record.Flush(flushToDisk: true);
        }
        recordFlushed?.Invoke();

        try
        {
            WriteFile(handle, updated);
        }
        catch (IOException failure)
        {
            try { WriteFile(handle, originalBytes); }
            catch (IOException rollbackFailure)
            {
                throw new AggregateException("Write-back and restoration of the original bytes failed.", failure, rollbackFailure);
            }
            File.Delete(recoveryFile);
            throw;
        }
        dataFlushed?.Invoke();
        File.Delete(recoveryFile);
        return true;
    }

    public void Dispose() => workspace.Dispose();

    internal static ProjectFileRecoveryState InspectRecovery(string original, string recordPath)
    {
        if (!File.Exists(recordPath)) return ProjectFileRecoveryState.NoRecord;
        using var record = new FileStream(recordPath, FileMode.Open, FileAccess.Read, FileShare.Read);
        if (record.Length > MaximumFileBytes * 4) throw new IOException("The recovery record exceeds the fixture limit.");
        var pending = JsonSerializer.Deserialize<ProjectFileRecovery>(record)
            ?? throw new IOException("The recovery record is missing.");
        if (!StringComparer.OrdinalIgnoreCase.Equals(pending.Path, original))
            throw new IOException("The recovery record names a different approved file.");
        if (!File.Exists(original)) return ProjectFileRecoveryState.NeedsReview;
        using var lease = ConfinementScopeLease.OpenBoundFile(original, writeData: false, out var file, out var identity);
        if (pending.Identity != identity) return ProjectFileRecoveryState.NeedsReview;
        var current = ReadFile(file);
        if (current.AsSpan().SequenceEqual(pending.Intended)) return ProjectFileRecoveryState.Applied;
        if (current.AsSpan().SequenceEqual(pending.Original)) return ProjectFileRecoveryState.Unchanged;
        return ProjectFileRecoveryState.NeedsReview;
    }

    private static byte[] ReadFile(SafeFileHandle handle)
    {
        var length = RandomAccess.GetLength(handle);
        if (length > MaximumFileBytes) throw new IOException("The project edit probe supports fixtures up to 64 KiB.");
        var bytes = new byte[length];
        var position = 0;
        while (position < bytes.Length)
        {
            var count = RandomAccess.Read(handle, bytes.AsSpan(position), position);
            if (count == 0) throw new EndOfStreamException("The opened file changed during the read.");
            position += count;
        }
        return bytes;
    }

    private static void WriteFile(SafeFileHandle handle, byte[] bytes)
    {
        RandomAccess.Write(handle, bytes, 0);
        RandomAccess.SetLength(handle, bytes.Length);
        RandomAccess.FlushToDisk(handle);
    }
}

sealed record ProjectFileRecovery(string Path, string Identity, byte[] Original, byte[] Intended);
enum ProjectFileRecoveryState { NoRecord, Unchanged, Applied, NeedsReview }
