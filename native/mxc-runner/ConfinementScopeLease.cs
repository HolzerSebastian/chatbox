using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Win32.SafeHandles;

// PSEC path grants reproduced outside-object access through hard links. A scan
// cannot prevent insertion after admission. Until an enforceable filesystem view
// is available, refuse directory grants rather than launch an unsafe workload.
// Exact files are bound to native identity and no-delete handles through use.
internal sealed class ConfinementScopeLease : IDisposable
{
    private readonly Dictionary<string, (SafeFileHandle Handle, FileInformation Information)> pinned = new(StringComparer.OrdinalIgnoreCase);

    public static ConfinementScopeLease Acquire(IEnumerable<string> readPaths, IEnumerable<string> writePaths,
        IReadOnlyDictionary<string, string> reviewedIdentities)
    {
        var lease = new ConfinementScopeLease();
        try
        {
            var writes = new HashSet<string>(writePaths.Select(Path.GetFullPath), StringComparer.OrdinalIgnoreCase);
            foreach (var path in readPaths.Concat(writes).Select(Path.GetFullPath).Distinct(StringComparer.OrdinalIgnoreCase))
            {
                var (_, information) = lease.PinPath(path, writes.Contains(path));
                if ((information.Attributes & (uint)FileAttributes.Directory) != 0)
                    throw new ConfinementScopeRefusedException("directory_scope_unenforceable");
                if (writes.Contains(path))
                    throw new ConfinementScopeRefusedException("exact_write_alias_scope_unenforceable");
                if (information.NumberOfLinks != 1)
                    throw new ConfinementScopeRefusedException("hard_link_scope_unenforceable");
                if (!reviewedIdentities.TryGetValue(path.Replace('\\', '/').ToLowerInvariant(), out var identity) ||
                    !StringComparer.OrdinalIgnoreCase.Equals(identity, Identity(information)))
                    throw new ConfinementScopeRefusedException("reviewed_identity_changed");
            }
            // Compare all supplied ancestor identities after pinning. Their
            // handles remain alive, so a later rename cannot redirect the name.
            foreach (var (path, expected) in reviewedIdentities)
            {
                var (_, information) = lease.PinPath(Path.GetFullPath(path), writable: false);
                if (!StringComparer.OrdinalIgnoreCase.Equals(expected, Identity(information)))
                    throw new ConfinementScopeRefusedException("reviewed_identity_changed");
            }
            return lease;
        }
        catch { lease.Dispose(); throw; }
    }

    // The caller borrows the handle for reads or writes until the lease is disposed.
    internal static ConfinementScopeLease OpenBoundFile(string path, bool writeData, out SafeFileHandle file, out string identity)
    {
        var lease = new ConfinementScopeLease();
        try
        {
            var (handle, information) = lease.PinPath(Path.GetFullPath(path), writable: false, writeData);
            if ((information.Attributes & (uint)FileAttributes.Directory) != 0 || information.NumberOfLinks != 1)
                throw new ConfinementScopeRefusedException("exact_file_identity_refused");
            file = handle;
            identity = Identity(information);
            return lease;
        }
        catch { lease.Dispose(); throw; }
    }

    internal static ConfinementScopeLease OpenBoundDirectory(string path, out uint volumeSerial)
        => OpenBoundDirectory(path, out volumeSerial, out _);

    internal static ConfinementScopeLease OpenBoundDirectory(string path, out uint volumeSerial, out string identity)
    {
        var lease = new ConfinementScopeLease();
        try
        {
            var (_, information) = lease.PinPath(Path.GetFullPath(path), writable: true);
            if ((information.Attributes & (uint)FileAttributes.Directory) == 0)
                throw new ConfinementScopeRefusedException("directory_identity_refused");
            volumeSerial = information.VolumeSerialNumber;
            identity = Identity(information);
            return lease;
        }
        catch { lease.Dispose(); throw; }
    }

    // Publish a flushed file without replacing an entry that appeared after review.
    internal static bool PublishNewFile(string path, string parentIdentity, ReadOnlySpan<byte> bytes)
    {
        var destination = Path.GetFullPath(path);
        var parent = Path.GetDirectoryName(destination) ?? throw new IOException("Missing destination parent.");
        using var directory = OpenBoundDirectory(parent, out _, out var actualParent);
        if (!StringComparer.Ordinal.Equals(parentIdentity, actualParent)) return false;
        if (File.Exists(destination) || Directory.Exists(destination)) return false;
        var temporary = Path.Combine(parent, $".kidchat-write-{Guid.NewGuid():N}.tmp");
        const uint writeAccess = 0x40000000, deleteAccess = 0x10000, createNew = 1;
        using var file = CreateFile(temporary, writeAccess | deleteAccess, 0, IntPtr.Zero, createNew, 0, IntPtr.Zero);
        if (file.IsInvalid) throw new IOException("Could not open an exclusive write-back file.");
        bool published = false;
        try
        {
            RandomAccess.Write(file, bytes, 0);
            RandomAccess.FlushToDisk(file);
            var name = Encoding.Unicode.GetBytes(destination);
            int lengthOffset = IntPtr.Size * 2;
            int nameOffset = lengthOffset + sizeof(uint);
            var buffer = new byte[nameOffset + name.Length + sizeof(char)];
            BitConverter.TryWriteBytes(buffer.AsSpan(lengthOffset), name.Length);
            name.CopyTo(buffer, nameOffset);
            const int fileRenameInfo = 3, fileExists = 80, alreadyExists = 183;
            if (!SetFileInformationByHandle(file, fileRenameInfo, buffer, (uint)buffer.Length))
            {
                int error = Marshal.GetLastPInvokeError();
                if (error is fileExists or alreadyExists) return false;
                throw new IOException($"Could not publish the prepared file (Windows error {error}).");
            }
            published = true;
            return true;
        }
        finally
        {
            if (!published)
            {
                const int fileDispositionInfo = 4;
                var delete = new byte[] { 1, 0, 0, 0 };
                if (!SetFileInformationByHandle(file, fileDispositionInfo, delete, (uint)delete.Length))
                    throw new IOException("The exclusive write-back file could not be cleaned up.");
            }
        }
    }

    private (SafeFileHandle Handle, FileInformation Information) PinPath(string path, bool writable, bool writeData = false)
    {
        var root = Path.GetPathRoot(path);
        if (root is null || root.StartsWith("\\\\") || new DriveInfo(root).DriveType != DriveType.Fixed)
            throw new ConfinementScopeRefusedException("nonlocal_scope_refused");
        var current = root;
        Pin(current, directory: true, writable: true);
        var components = path[root.Length..].Split(Path.DirectorySeparatorChar, StringSplitOptions.RemoveEmptyEntries);
        for (var index = 0; index < components.Length; index++)
        {
            current = Path.Combine(current, components[index]);
            // Ancestors may contain mutable siblings. Deny delete/rename only;
            // this does NOT prevent hard-link insertion and is not claimed to.
            var ancestor = index < components.Length - 1;
            Pin(current, directory: ancestor, writable: ancestor || writable, writeData: !ancestor && writeData);
        }
        return pinned[path];
    }

    private void Pin(string path, bool directory, bool writable, bool writeData = false)
    {
        if (pinned.ContainsKey(path)) return;
        // Attribute-only handles do not participate in Windows data-access
        // sharing checks and did not prevent rename in the active guest test.
        // FILE_READ_DATA / FILE_LIST_DIRECTORY makes no-delete sharing real.
        const uint readAttributesAndData = 0x81, writeFileData = 2, shareRead = 1, shareWrite = 2, openExisting = 3;
        const uint backupSemantics = 0x02000000, openReparsePoint = 0x00200000;
        var handle = CreateFile(path, readAttributesAndData | (writeData ? writeFileData : 0), shareRead | (writable ? shareWrite : 0), IntPtr.Zero,
            openExisting, backupSemantics | openReparsePoint, IntPtr.Zero);
        if (handle.IsInvalid) { handle.Dispose(); throw new ConfinementScopeRefusedException("identity_handle_unavailable"); }
        if (!GetFileInformationByHandle(handle, out var information) ||
            (information.Attributes & (uint)FileAttributes.ReparsePoint) != 0 ||
            (directory && (information.Attributes & (uint)FileAttributes.Directory) == 0))
        {
            handle.Dispose();
            throw new ConfinementScopeRefusedException("reparse_or_identity_refused");
        }
        pinned.Add(path, (handle, information));
    }

    // Node's Windows st_dev is not the native volume serial. Review and use
    // both obtain this native identity instead of translating a Node hash.
    private static string Identity(FileInformation information)
        => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(IdentityText(information)))).ToLowerInvariant();

    internal static string ReadIdentityText(string path)
    {
        using var lease = new ConfinementScopeLease();
        return IdentityText(lease.PinPath(Path.GetFullPath(path), writable: false).Information);
    }

    internal static string ReadIdentity(string path)
        => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(ReadIdentityText(path)))).ToLowerInvariant();

    private static string IdentityText(FileInformation information)
    {
        var index = ((ulong)information.FileIndexHigh << 32) | information.FileIndexLow;
        var created = ((ulong)information.CreationTime.High << 32) | information.CreationTime.Low;
        var birthNanoseconds = ((decimal)created - 116444736000000000m) * 100;
        return FormattableString.Invariant($"{information.VolumeSerialNumber}:{index}:{birthNanoseconds}");
    }

    public void Dispose()
    {
        foreach (var (handle, _) in pinned.Values.Reverse()) handle.Dispose();
        pinned.Clear();
    }

    [StructLayout(LayoutKind.Sequential)] private struct FileTime { public uint Low; public uint High; }
    [StructLayout(LayoutKind.Sequential)] private struct FileInformation
    {
        public uint Attributes; public FileTime CreationTime; public FileTime LastAccessTime; public FileTime LastWriteTime;
        public uint VolumeSerialNumber; public uint FileSizeHigh; public uint FileSizeLow; public uint NumberOfLinks;
        public uint FileIndexHigh; public uint FileIndexLow;
    }
    [DllImport("kernel32.dll", EntryPoint = "CreateFileW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern SafeFileHandle CreateFile(string path, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template);
    [DllImport("kernel32.dll", SetLastError = true)] [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetFileInformationByHandle(SafeFileHandle handle, out FileInformation information);
    [DllImport("kernel32.dll", SetLastError = true)] [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetFileInformationByHandle(SafeFileHandle handle, int infoClass, byte[] buffer, uint length);
}

internal sealed class ConfinementScopeRefusedException(string reason) : Exception("MXC filesystem scope refused before execution")
{
    public string Reason { get; } = reason;
}
