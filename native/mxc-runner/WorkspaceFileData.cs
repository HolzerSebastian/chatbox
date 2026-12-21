using System.Security.Cryptography;
using Microsoft.Win32.SafeHandles;

internal sealed record WorkspaceFileData(long Length, string Digest)
{
    internal static WorkspaceFileData Read(SafeFileHandle source, Task cancellation, SafeFileHandle? destination = null)
    {
        long length = RandomAccess.GetLength(source);
        if (destination is not null)
            RandomAccess.SetLength(destination, 0);
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        var buffer = new byte[128 * 1024];
        for (long offset = 0; offset < length;)
        {
            if (cancellation.IsCompleted) throw new OperationCanceledException();
            var count = RandomAccess.Read(source, buffer.AsSpan(0, (int)Math.Min(buffer.Length, length - offset)), offset);
            if (count == 0) throw new EndOfStreamException("The source file changed during the transfer.");
            var bytes = buffer.AsSpan(0, count);
            hash.AppendData(bytes);
            if (destination is not null) RandomAccess.Write(destination, bytes, offset);
            offset += count;
        }
        if (destination is not null) RandomAccess.FlushToDisk(destination);
        return new(length, Convert.ToHexStringLower(hash.GetHashAndReset()));
    }
}

internal sealed class WorkspaceCapacityException : IOException
{
    internal WorkspaceCapacityException(Exception? cause = null)
        : base("Insufficient local disk space for the MXC workspace operation.", cause) { }

    internal static void Check(string path, long bytes)
    {
        if (new DriveInfo(Path.GetPathRoot(path)!).AvailableFreeSpace < bytes)
            throw new WorkspaceCapacityException();
    }

    internal static bool IsDiskFull(IOException error)
        => error is WorkspaceCapacityException || (uint)error.HResult is 0x80070027 or 0x80070070 or 0x8007050F;
}
