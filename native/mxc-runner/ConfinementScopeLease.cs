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
                var (handle, information) = lease.PinPath(path, writes.Contains(path));
                if ((information.Attributes & (uint)FileAttributes.Directory) != 0)
                    throw new ConfinementScopeRefusedException("directory_scope_unenforceable");
                if (writes.Contains(path))
                    throw new ConfinementScopeRefusedException("exact_write_alias_scope_unenforceable");
                if (information.NumberOfLinks != 1)
                    throw new ConfinementScopeRefusedException("hard_link_scope_unenforceable");
                if (!reviewedIdentities.TryGetValue(path.Replace('\\', '/').ToLowerInvariant(), out var identity) ||
                    !StringComparer.OrdinalIgnoreCase.Equals(identity, Identity(handle)))
                    throw new ConfinementScopeRefusedException("reviewed_identity_changed");
            }
            lease.VerifyIdentities(reviewedIdentities, directoriesOnly: false);
            return lease;
        }
        catch { lease.Dispose(); throw; }
    }

    internal static ConfinementScopeLease AcquireDirectories(IReadOnlyDictionary<string, string> identities)
    {
        var lease = new ConfinementScopeLease();
        try
        {
            lease.VerifyIdentities(identities, directoriesOnly: true);
            return lease;
        }
        catch { lease.Dispose(); throw; }
    }

    private void VerifyIdentities(IReadOnlyDictionary<string, string> identities, bool directoriesOnly)
    {
        // Directory leases block replacement while allowing creation and
        // handle-bound renames of entries inside the pinned directory.
        foreach (var (path, expected) in identities)
        {
            var (handle, information) = PinPath(Path.GetFullPath(path), writable: directoriesOnly);
            if ((directoriesOnly && (information.Attributes & (uint)FileAttributes.Directory) == 0) ||
                !StringComparer.OrdinalIgnoreCase.Equals(expected, Identity(handle)))
                throw new ConfinementScopeRefusedException("reviewed_identity_changed");
        }
    }

    // The caller borrows the handle for reads or writes until the lease is disposed.
    internal static ConfinementScopeLease OpenBoundFile(string path, bool writeData, out SafeFileHandle file, out string identity,
        bool publication = false)
        => OpenBoundFile(path, writeData, out file, out identity, publication, requireSingleLink: true);

    // The caller copies a known application runtime file into a fresh volume. The source name
    // is never part of the workload's policy. Package stores can share the pinned source bytes.
    internal static ConfinementScopeLease OpenRuntimeSnapshotSource(string path, out SafeFileHandle file)
        => OpenBoundFile(path, writeData: false, out file, out _, publication: false, requireSingleLink: false);

    private static ConfinementScopeLease OpenBoundFile(string path, bool writeData, out SafeFileHandle file, out string identity,
        bool publication, bool requireSingleLink)
    {
        var lease = new ConfinementScopeLease();
        try
        {
            var (handle, information) = lease.PinPath(Path.GetFullPath(path), writable: false, writeData, publication);
            if ((information.Attributes & (uint)FileAttributes.Directory) != 0 || (requireSingleLink && information.NumberOfLinks != 1))
                throw new ConfinementScopeRefusedException("exact_file_identity_refused");
            file = handle;
            identity = Identity(handle);
            return lease;
        }
        catch { lease.Dispose(); throw; }
    }

    internal static ConfinementScopeLease OpenBoundDirectory(string path, out uint volumeSerial)
        => OpenBoundDirectory(path, out volumeSerial, out _);

    internal static ConfinementScopeLease OpenBoundDirectory(string path, out uint volumeSerial, out string identity)
        => OpenBoundDirectory(path, out volumeSerial, out identity, out _);

    internal static ConfinementScopeLease OpenBoundDirectory(string path, out uint volumeSerial, out string identity,
        out SafeFileHandle directory, bool publication = false)
    {
        var lease = new ConfinementScopeLease();
        try
        {
            var (handle, information) = lease.PinPath(Path.GetFullPath(path), writable: true, publication: publication);
            if ((information.Attributes & (uint)FileAttributes.Directory) == 0)
                throw new ConfinementScopeRefusedException("directory_identity_refused");
            volumeSerial = information.VolumeSerialNumber;
            identity = Identity(handle);
            directory = handle;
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
        using var file = CreatePublicationFile(temporary, out _);
        bool published = false;
        try
        {
            RandomAccess.Write(file, bytes, 0);
            RandomAccess.FlushToDisk(file);
            return published = TryRenameWithoutReplacement(file, destination);
        }
        finally
        {
            if (!published) DeletePublicationFile(file);
        }
    }

    internal static SafeFileHandle CreatePublicationFile(string path, out string identity)
    {
        const uint readWriteDeleteAndAcl = 0xC0050000, createNew = 1;
        var file = CreateFile(path, readWriteDeleteAndAcl, 0, IntPtr.Zero, createNew, 0, IntPtr.Zero);
        try
        {
            if (file.IsInvalid) throw WindowsIoError();
            identity = Identity(file);
            return file;
        }
        catch { file.Dispose(); throw; }
    }

    internal static bool TryRenameWithoutReplacement(SafeFileHandle file, string destination)
    {
        var name = Encoding.Unicode.GetBytes(destination);
        int lengthOffset = IntPtr.Size * 2;
        int nameOffset = lengthOffset + sizeof(uint);
        var buffer = new byte[nameOffset + name.Length + sizeof(char)];
        BitConverter.TryWriteBytes(buffer.AsSpan(lengthOffset), name.Length);
        name.CopyTo(buffer, nameOffset);
        const int fileRenameInfo = 3;
        if (SetFileInformationByHandle(file, fileRenameInfo, buffer, (uint)buffer.Length)) return true;
        int error = Marshal.GetLastPInvokeError();
        if (error is 80 or 183) return false;
        throw WindowsIoError(error);
    }

    internal static void DeletePublicationFile(SafeFileHandle file)
    {
        const int fileDispositionInfo = 4;
        var delete = new byte[] { 1, 0, 0, 0 };
        if (!SetFileInformationByHandle(file, fileDispositionInfo, delete, (uint)delete.Length))
            throw WindowsIoError();
    }

    private static IOException WindowsIoError(int error = 0)
        => new("Windows refused a bound workspace file operation.",
            unchecked((int)0x80070000) | (error == 0 ? Marshal.GetLastPInvokeError() : error));

    private (SafeFileHandle Handle, FileInformation Information) PinPath(string path, bool writable, bool writeData = false,
        bool publication = false)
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
            Pin(current, directory: ancestor, writable: ancestor || writable, writeData: !ancestor && writeData,
                publication: !ancestor && publication);
        }
        return pinned[path];
    }

    private void Pin(string path, bool directory, bool writable, bool writeData = false, bool publication = false)
    {
        if (pinned.ContainsKey(path)) return;
        // Attribute-only handles do not participate in Windows data-access
        // sharing checks and did not prevent rename in the active guest test.
        // FILE_READ_DATA / FILE_LIST_DIRECTORY makes no-delete sharing real.
        const uint readAttributesAndData = 0x81, writeFileData = 2, deleteAccess = 0x10000, shareRead = 1, shareWrite = 2, openExisting = 3;
        const uint backupSemantics = 0x02000000, openReparsePoint = 0x00200000;
        var handle = CreateFile(path, readAttributesAndData | (writeData ? writeFileData : 0) | (publication ? deleteAccess : 0),
            shareRead | (writable ? shareWrite : 0), IntPtr.Zero,
            openExisting, backupSemantics | openReparsePoint, IntPtr.Zero);
        if (handle.IsInvalid)
        {
            int error = Marshal.GetLastPInvokeError();
            handle.Dispose();
            if (publication && error == 2) throw new FileNotFoundException();
            throw new ConfinementScopeRefusedException("identity_handle_unavailable");
        }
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
    private static string Identity(SafeFileHandle handle)
    {
        // ReFS file identifiers are 128-bit. The legacy file index can lose
        // identity information even when both the path and size are stable.
        const int fileIdInfo = 18;
        if (!GetFileInformationByHandleEx(handle, fileIdInfo, out var id, Marshal.SizeOf<FileId>()))
            throw new ConfinementScopeRefusedException("file_id_unavailable");
        // NTFS filename tunneling can reuse a previous entry's creation time.
        var stamp = FormattableString.Invariant($"{id.Volume}:{id.High}:{id.Low}");
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(stamp)));
    }

    internal static string ReadIdentityText(string path)
    {
        using var lease = new ConfinementScopeLease();
        return IdentityText(lease.PinPath(Path.GetFullPath(path), writable: false).Information);
    }

    internal static string ReadIdentity(string path)
    {
        using var lease = new ConfinementScopeLease();
        var (handle, _) = lease.PinPath(Path.GetFullPath(path), writable: false);
        return Identity(handle);
    }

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
    [StructLayout(LayoutKind.Sequential)] private struct FileId { public ulong Volume; public ulong Low; public ulong High; }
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
    private static extern bool GetFileInformationByHandleEx(SafeFileHandle handle, int infoClass, out FileId info, int length);
    [DllImport("kernel32.dll", SetLastError = true)] [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetFileInformationByHandle(SafeFileHandle handle, int infoClass, byte[] buffer, uint length);
}

internal sealed class ConfinementScopeRefusedException(string reason) : Exception("MXC filesystem scope refused before execution")
{
    public string Reason { get; } = reason;
}
