using System.Text.Json;
using Microsoft.Win32.SafeHandles;

// The probe stages one approved existing file in an owned workspace. Only the
// host opens the original, and the returned edit never takes a path from MXC.
sealed class ProjectFileEdit(string original, SafeFileHandle staged, string identity, byte[] originalBytes) : IDisposable
{
    private const int MaximumFileBytes = 64 * 1024;

    public static ProjectFileEdit Stage(string original, string staged)
    {
        using var lease = ConfinementScopeLease.OpenBoundFile(original, writeData: false, out var handle, out var identity);
        var bytes = ReadFile(handle);
        using (var destination = new FileStream(staged, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            destination.Write(bytes);
        // Keep this probe's in-place staged file open across the command. MXC
        // may write its contents, and write-back reads from the same object.
        var candidate = File.OpenHandle(staged, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
        return new ProjectFileEdit(original, candidate, identity, bytes);
    }

    // Called after the known probe workload has completed. Reopen the original
    // with exclusive write access and bind comparison and mutation to one handle.
    public bool TryWriteBack(string recoveryFile, Action? recordFlushed = null, Action? dataFlushed = null)
    {
        var updated = ReadFile(staged);
        using var lease = ConfinementScopeLease.OpenBoundFile(original, writeData: true, out var handle, out var currentIdentity);
        if (currentIdentity != identity || !ReadFile(handle).AsSpan().SequenceEqual(originalBytes)) return false;
        if (updated.AsSpan().SequenceEqual(originalBytes)) return true;

        // Keep the preimage outside the granted workspace. It remains available
        // for reconciliation if this process exits before completing the write.
        using (var record = new FileStream(recoveryFile, FileMode.CreateNew, FileAccess.Write, FileShare.Read))
        {
            JsonSerializer.Serialize(record, new ProjectFileRecovery(original, identity, originalBytes, updated));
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

    public void Dispose() => staged.Dispose();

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
