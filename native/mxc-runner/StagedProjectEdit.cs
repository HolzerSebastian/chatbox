using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using Microsoft.Win32.SafeHandles;

internal sealed record ProjectEditRequest(string RelativePath, string FileIdentity, Dictionary<string, string> DirectoryIdentities);

internal sealed class StagedProjectEdit : IDisposable
{
    private const int MaximumFileBytes = 64 * 1024;
    private readonly NamedPipeClientStream pipe;
    private readonly ProjectEditRequest approved;
    private readonly string original;
    private readonly string staged;
    private readonly byte[] originalBytes;
    private readonly string volumeRoot;
    private readonly string volumeName;
    private readonly ConfinementScopeLease stagedParent;
    private readonly ConfinementScopeLease temporaryDirectory;
    private bool workloadMayBeAlive;
    private bool writeBackCommitted;

    public string WorkingDirectory { get; }
    public string TemporaryDirectory { get; }

    private StagedProjectEdit(NamedPipeClientStream pipe, ProjectEditRequest approved, string original,
        byte[] bytes, string root, string volumeName, uint originalVolume)
    {
        this.pipe = pipe;
        this.approved = approved;
        this.original = original;
        originalBytes = bytes;
        volumeRoot = root;
        this.volumeName = volumeName;
        WorkingDirectory = Path.Combine(root, "project");
        TemporaryDirectory = Path.Combine(root, "temp");
        staged = Path.Combine(WorkingDirectory, approved.RelativePath);
        using var project = ConfinementScopeLease.OpenBoundDirectory(WorkingDirectory, out var workspaceVolume);
        temporaryDirectory = ConfinementScopeLease.OpenBoundDirectory(TemporaryDirectory, out var tempVolume);
        try
        {
            if (workspaceVolume == originalVolume || tempVolume != workspaceVolume)
                throw new ConfinementScopeRefusedException("workspace_volume_identity_refused");
            var parent = Path.GetDirectoryName(staged)!;
            Directory.CreateDirectory(parent);
            stagedParent = ConfinementScopeLease.OpenBoundDirectory(parent, out var stagedVolume);
            try
            {
                if (stagedVolume != workspaceVolume)
                    throw new ConfinementScopeRefusedException("workspace_volume_identity_refused");
                using var destination = new FileStream(staged, FileMode.CreateNew, FileAccess.Write, FileShare.None);
                destination.Write(bytes);
            }
            catch { stagedParent.Dispose(); throw; }
        }
        catch { temporaryDirectory.Dispose(); throw; }
    }

    public static async Task<StagedProjectEdit> Open(string project, ProjectEditRequest approved)
    {
        if (!IsRelativeRegularPath(approved.RelativePath))
            throw new ConfinementScopeRefusedException("invalid_project_relative_path");
        project = Path.TrimEndingDirectorySeparator(Path.GetFullPath(project));
        var original = Path.GetFullPath(Path.Combine(project, approved.RelativePath));
        byte[] bytes;
        uint originalVolume;
        using (var projectLease = ConfinementScopeLease.OpenBoundDirectory(project, out originalVolume))
        using (var source = ConfinementScopeLease.OpenBoundFile(original, writeData: false, out var handle, out var identity))
        using (ConfinementScopeLease.Acquire([], [], approved.DirectoryIdentities))
        {
            RequireReviewedProject(project, original, approved);
            if (identity != approved.FileIdentity)
                throw new ConfinementScopeRefusedException("reviewed_identity_changed");
            bytes = ReadFile(handle);
        }
        NamedPipeClientStream? pipe = null;
        bool allocated = false, transferred = false;
        try
        {
            pipe = WorkspaceVolumeService.Connect();
            await pipe.WriteAsync(new byte[] { WorkspaceVolumeService.Allocate });
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(65));
            var reply = new byte[52]; // drive root and the corresponding volume GUID path
            await pipe.ReadExactlyAsync(reply, timeout.Token);
            allocated = true;
            var root = Encoding.ASCII.GetString(reply, 0, 3);
            var volumeName = Encoding.ASCII.GetString(reply.AsSpan(3));
            if (root.Length != 3 || !"EFGHXYZ".Contains(root[0]) || root[1..] != ":\\" ||
                GetVolumeName(root) != volumeName ||
                new DriveInfo(root).DriveType != DriveType.Fixed || new DriveInfo(root).DriveFormat != "NTFS")
                throw new ConfinementScopeRefusedException("workspace_volume_identity_refused");
            var edit = new StagedProjectEdit(pipe, approved, original, bytes, root, volumeName, originalVolume);
            transferred = true;
            return edit;
        }
        catch (Exception failure) when (failure is IOException or UnauthorizedAccessException or TimeoutException or OperationCanceledException)
        {
            throw new ConfinementScopeRefusedException("workspace_provisioning_unavailable");
        }
        finally
        {
            // Ownership of a successfully opened connection passes to the staged edit.
            if (pipe is not null && !transferred)
            {
                using (pipe)
                    if (allocated) await ReleaseVolume(pipe);
            }
        }
    }

    public void WorkloadStarting()
    {
        VerifyVolume();
        workloadMayBeAlive = true;
    }
    public void WorkloadStopped() => workloadMayBeAlive = false;

    public bool TryWriteBack(Task cancellation)
    {
        VerifyVolume();
        using var stagedLease = ConfinementScopeLease.OpenBoundFile(staged, writeData: false, out var stagedHandle, out _);
        var updated = ReadFile(stagedHandle);
        using var targetLease = ConfinementScopeLease.OpenBoundFile(original, writeData: true, out var target, out var identity);
        using var approvedDirectories = ConfinementScopeLease.Acquire([], [], approved.DirectoryIdentities);
        if (identity != approved.FileIdentity || !ReadFile(target).AsSpan().SequenceEqual(originalBytes)) return false;
        if (updated.AsSpan().SequenceEqual(originalBytes)) return true;

        // Retain both versions if this process is interrupted during the bounded in-place write.
        var recoveryRoot = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "KID-Chat-Desktop", "workspace-write-back");
        Directory.CreateDirectory(recoveryRoot);
        using var recoveryDirectory = ConfinementScopeLease.OpenBoundDirectory(recoveryRoot, out _);
        var recovery = Path.Combine(recoveryRoot, $"{Guid.NewGuid():N}.json");
        using (var record = new FileStream(recovery, FileMode.CreateNew, FileAccess.Write, FileShare.None))
        {
            JsonSerializer.Serialize(record, new { path = original, identity, originalBytes, intendedBytes = updated });
            record.Flush(flushToDisk: true);
        }
        if (cancellation.IsCompleted)
        {
            File.Delete(recovery);
            return false;
        }
        try
        {
            WriteFile(target, updated);
            writeBackCommitted = true;
        }
        catch (IOException failure)
        {
            try { WriteFile(target, originalBytes); }
            catch (IOException rollbackFailure)
            {
                throw new AggregateException("Write-back and restoration failed. The recovery record was retained.",
                    failure, rollbackFailure);
            }
            File.Delete(recovery);
            throw;
        }
        DeleteRecoveryRecord(recovery);
        return true;
    }

    private static void DeleteRecoveryRecord(string recovery)
    {
        try { File.Delete(recovery); }
        catch (Exception failure) when (failure is IOException or UnauthorizedAccessException)
        {
            throw new WorkspaceCleanupException(applied: true, failure);
        }
    }

    private void VerifyVolume()
    {
        if (GetVolumeName(volumeRoot) != volumeName)
            throw new ConfinementScopeRefusedException("workspace_volume_identity_refused");
    }

    public void Dispose()
    {
        stagedParent.Dispose();
        temporaryDirectory.Dispose();
        using (pipe)
        {
            if (workloadMayBeAlive) return;
            try { ReleaseVolume(pipe).GetAwaiter().GetResult(); }
            catch (Exception failure) when (failure is IOException or OperationCanceledException)
            {
                throw new WorkspaceCleanupException(writeBackCommitted, failure);
            }
        }
    }

    private static async Task ReleaseVolume(NamedPipeClientStream pipe)
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(60));
        await pipe.WriteAsync(new byte[] { WorkspaceVolumeService.Release }, timeout.Token);
        var reply = new byte[1];
        await pipe.ReadExactlyAsync(reply, timeout.Token);
        if (reply[0] != WorkspaceVolumeService.Released) throw new IOException("The workspace release was not confirmed.");
    }

    private static void RequireReviewedProject(string project, string file, ProjectEditRequest review)
    {
        for (var directory = Path.GetDirectoryName(file); directory is not null; directory = Path.GetDirectoryName(directory))
        {
            if (!review.DirectoryIdentities.ContainsKey(directory.Replace('\\', '/').ToLowerInvariant()))
                throw new ConfinementScopeRefusedException("missing_reviewed_project_identity");
            if (StringComparer.OrdinalIgnoreCase.Equals(directory, project)) return;
        }
        throw new ConfinementScopeRefusedException("invalid_project_relative_path");
    }

    private static bool IsRelativeRegularPath(string relative)
        => !Path.IsPathRooted(relative) && relative.Split('\\').All(component =>
            component.Length > 0 && !component.EndsWith('.') && !component.EndsWith(' ') &&
            component.IndexOfAny(Path.GetInvalidFileNameChars()) < 0 &&
            !System.Text.RegularExpressions.Regex.IsMatch(component,
                @"^(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(\.|$)", System.Text.RegularExpressions.RegexOptions.IgnoreCase));

    private static byte[] ReadFile(SafeFileHandle handle)
    {
        long length = RandomAccess.GetLength(handle);
        if (length > MaximumFileBytes) throw new ConfinementScopeRefusedException("workspace_file_too_large");
        var bytes = new byte[length];
        int offset = 0;
        while (offset < bytes.Length)
        {
            int read = RandomAccess.Read(handle, bytes.AsSpan(offset), offset);
            if (read == 0) throw new EndOfStreamException("The opened file changed during staging.");
            offset += read;
        }
        return bytes;
    }

    private static void WriteFile(SafeFileHandle handle, byte[] bytes)
    {
        RandomAccess.Write(handle, bytes, 0);
        RandomAccess.SetLength(handle, bytes.Length);
        RandomAccess.FlushToDisk(handle);
    }

    internal static string GetVolumeName(string root)
    {
        var name = new StringBuilder(50);
        if (!GetVolumeNameForVolumeMountPoint(root, name, name.Capacity) || name.Length != 49)
            throw new IOException("Could not query the local volume GUID.");
        return name.ToString();
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetVolumeNameForVolumeMountPoint(string root, StringBuilder volume, int length);
}

internal sealed class WorkspaceCleanupException(bool applied, Exception failure) : IOException(
    "The workspace cleanup did not complete.", failure)
{
    public bool Applied { get; } = applied;
}
