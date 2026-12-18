using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Win32.SafeHandles;

// Open every reviewed entry without delete sharing. Revalidate the complete
// tree before mutation, then mark those same handles for deletion bottom-up.
internal sealed class BoundDeletion : IDisposable
{
    private const uint ReadAttributesAndData = 0x81, DeleteAccess = 0x10000;
    private const uint ShareRead = 1, ShareWrite = 2;
    private const uint BackupSemantics = 0x02000000, OpenReparsePoint = 0x00200000;
    private const int MaxEntries = 100_000;
    private readonly Dictionary<string, Entry> ancestors = new(StringComparer.OrdinalIgnoreCase);
    private readonly List<Entry> entries = [];
    private readonly List<Tree> trees = [];

    internal sealed record Request(string[] Paths, string? Version);
    internal sealed record Target(string Path, string Type, int Files, int Folders, long Bytes);
    internal sealed record Preview(Target[] Targets, string Version);
    internal sealed record Failure(string Path, string Error);
    private sealed record Entry(string Path, SafeFileHandle Handle, BasicInfo Basic, FileId Identity, long Length)
    {
        internal bool Reparse => (Basic.Attributes & (uint)FileAttributes.ReparsePoint) != 0;
        internal bool Directory => (Basic.Attributes & (uint)FileAttributes.Directory) != 0;
    }
    private sealed record Tree(Target Target, int First, int Count);

    internal BoundDeletion(string[] paths, bool deleting)
    {
        if (paths.Length is < 1 or > 100) throw new IOException("Invalid deletion path count.");
        try
        {
            foreach (var path in paths)
            {
                var root = ValidatePath(path);
                if (path.Equals(root, StringComparison.OrdinalIgnoreCase))
                    throw new IOException("A volume root cannot be deleted.");
                PinAncestors(root, Path.GetDirectoryName(path)!);
                var first = entries.Count;
                var entry = Capture(path, deleting);
                var type = entry.Reparse ? "symlink" : entry.Directory ? "folder" : "file";
                int folders = 0, files = 0;
                long bytes = 0;
                for (var index = first; index < entries.Count; index++)
                {
                    var item = entries[index];
                    if (item.Directory && !item.Reparse) folders++;
                    else
                    {
                        files++;
                        if (!item.Reparse) bytes = checked(bytes + item.Length);
                    }
                }
                trees.Add(new(new(path, type, files, folders, bytes), first, entries.Count - first));
            }
        }
        catch { Dispose(); throw; }
    }

    private static string ValidatePath(string path)
    {
        var root = Path.GetPathRoot(path);
        if (root is null || root.Length != 3 || root[1] != ':' || root[2] != '\\' ||
            !Path.IsPathFullyQualified(path) || path != Path.GetFullPath(path) ||
            path[root.Length..].Contains(':') || new DriveInfo(root).DriveType != DriveType.Fixed)
            throw new IOException("Deletion requires an ordinary local fixed-volume path.");
        return root;
    }

    private void PinAncestors(string root, string parent)
    {
        var current = root;
        PinAncestor(current);
        foreach (var part in parent[root.Length..].Split('\\', StringSplitOptions.RemoveEmptyEntries))
        {
            current = Path.Combine(current, part);
            PinAncestor(current);
        }
    }

    private void PinAncestor(string path)
    {
        if (ancestors.ContainsKey(path)) return;
        var entry = Open(path, deleting: false, ShareRead | ShareWrite);
        if (!entry.Directory || entry.Reparse)
        {
            entry.Handle.Dispose();
            throw new IOException("A deletion ancestor must be a plain directory.");
        }
        ancestors.Add(path, entry);
    }

    private Entry Capture(string path, bool deleting)
    {
        if (entries.Count == MaxEntries) throw new IOException("Select smaller folders for deletion.");
        var entry = Open(path, deleting, ShareRead);
        entries.Add(entry);
        if (entry.Directory && !entry.Reparse)
            foreach (var child in Directory.EnumerateFileSystemEntries(path).Order(StringComparer.Ordinal))
                Capture(child, deleting);
        return entry;
    }

    private static Entry Open(string path, bool deleting, uint share)
    {
        var handle = CreateFile(@"\\?\" + path, ReadAttributesAndData | (deleting ? DeleteAccess : 0),
            share, IntPtr.Zero, 3, BackupSemantics | OpenReparsePoint, IntPtr.Zero);
        try
        {
            if (handle.IsInvalid ||
                !GetBasic(handle, 0, out var basic, Marshal.SizeOf<BasicInfo>()) ||
                !GetStandard(handle, 1, out var standard, Marshal.SizeOf<StandardInfo>()) ||
                !GetIdentity(handle, 18, out var id, Marshal.SizeOf<FileId>()))
                throw new Win32Exception();
            return new(path, handle, basic, id, standard.EndOfFile);
        }
        catch { handle.Dispose(); throw; }
    }

    internal Preview Review()
    {
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        foreach (var entry in ancestors.Values.Concat(entries))
        {
            var basic = entry.Basic;
            var id = entry.Identity;
            // Changes to unrelated siblings must not invalidate an ancestor's identity.
            var stamp = new object[] { entry.Path, id.Volume, id.Low, id.High, basic.Creation };
            hash.AppendData(JsonSerializer.SerializeToUtf8Bytes(stamp));
            if (!ancestors.ContainsKey(entry.Path))
                hash.AppendData(JsonSerializer.SerializeToUtf8Bytes(new object[] {
                    basic.Attributes, basic.LastWrite, basic.Change, entry.Length
                }));
        }
        return new(trees.Select(tree => tree.Target).ToArray(), Convert.ToHexStringLower(hash.GetHashAndReset()));
    }

    internal object Commit(string? version)
    {
        if (!StringComparer.Ordinal.Equals(version, Review().Version))
            return new { success = false, errorCode = "STALE_APPROVAL", error = "The selected files or folder contents changed. Review and approve the new deletion." };
        var deletedPaths = new List<string>();
        var failedPaths = new List<Failure>();
        foreach (var tree in trees)
        {
            try
            {
                for (var index = tree.First + tree.Count - 1; index >= tree.First; index--)
                {
                    var item = entries[index];
                    // POSIX disposition removes the opened name when this handle closes.
                    // An unreviewed new child keeps its containing directory nonempty.
                    uint flags = 0x01 | 0x02;
                    if (!SetFileInformationByHandle(item.Handle, 21, ref flags, sizeof(uint)))
                        throw new Win32Exception();
                    item.Handle.Dispose();
                }
                deletedPaths.Add(tree.Target.Path);
            }
            catch (Win32Exception error) { failedPaths.Add(new(tree.Target.Path, error.Message)); }
        }
        return failedPaths.Count == 0
            ? new { success = true, deletedPaths }
            : new { success = false, errorCode = "DELETE_FAILED", error = "Some approved targets could not be deleted.", deletedPaths, failedPaths };
    }

    public void Dispose()
    {
        foreach (var entry in entries.AsEnumerable().Reverse()) entry.Handle.Dispose();
        foreach (var entry in ancestors.Values.Reverse()) entry.Handle.Dispose();
    }

    [StructLayout(LayoutKind.Sequential)] private struct FileId { public ulong Volume, Low, High; }
    [StructLayout(LayoutKind.Sequential)] private struct BasicInfo
    {
        public long Creation, LastAccess, LastWrite, Change;
        public uint Attributes;
    }
    [StructLayout(LayoutKind.Sequential)] private struct StandardInfo
    {
        public long AllocationSize, EndOfFile;
        public uint Links;
        public byte DeletePending, Directory;
    }

    [DllImport("kernel32.dll", EntryPoint = "CreateFileW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern SafeFileHandle CreateFile(string path, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template);
    [DllImport("kernel32.dll", EntryPoint = "GetFileInformationByHandleEx", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetBasic(SafeFileHandle handle, int type, out BasicInfo info, int size);
    [DllImport("kernel32.dll", EntryPoint = "GetFileInformationByHandleEx", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetStandard(SafeFileHandle handle, int type, out StandardInfo info, int size);
    [DllImport("kernel32.dll", EntryPoint = "GetFileInformationByHandleEx", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetIdentity(SafeFileHandle handle, int type, out FileId info, int size);
    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetFileInformationByHandle(SafeFileHandle handle, int type, ref uint flags, uint size);
}
