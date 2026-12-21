using System.Buffers.Binary;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Text;
internal sealed record ProjectEditRequest(string? RelativePath, string? FileIdentity, Dictionary<string, string> DirectoryIdentities,
    Guid Session = default, ProjectScope[]? Scopes = null, string? RecoveryDirectory = null);

internal sealed class StagedProjectEdit : IDisposable
{
    private readonly NamedPipeClientStream pipe;
    private readonly StagedProjectFiles files;
    private readonly string volumeRoot;
    private readonly string volumeName;
    private readonly ConfinementScopeLease stagedProject;
    private readonly ConfinementScopeLease temporaryDirectory;
    private bool workloadMayBeAlive;
    private bool writeBackCommitted;

    public string WorkingDirectory { get; }
    public string TemporaryDirectory { get; }
    public WorkspaceWriteBack Outcome => files.Outcome;

    private StagedProjectEdit(NamedPipeClientStream pipe, StagedProjectFiles files, string root,
        string volumeName, uint originalVolume, Task cancellation)
    {
        this.pipe = pipe;
        this.files = files;
        volumeRoot = root;
        this.volumeName = volumeName;
        var projectRoot = Path.Combine(root, "project");
        using var projects = ConfinementScopeLease.OpenBoundDirectory(projectRoot, out var projectsVolume);
        if (projectsVolume == originalVolume)
            throw new ConfinementScopeRefusedException("workspace_volume_identity_refused");
        // The provisioner admits only one invocation on this disk and retains
        // it after loss of contact during execution. Stale invocation copies
        // can be deleted here without touching the session's private TEMP.
        foreach (var leftover in Directory.EnumerateDirectories(projectRoot))
            if (Guid.TryParseExact(Path.GetFileName(leftover), "N", out _))
                Directory.Delete(leftover, recursive: true);
        WorkingDirectory = Directory.CreateDirectory(Path.Combine(projectRoot, Guid.NewGuid().ToString("N"))).FullName;
        TemporaryDirectory = Path.Combine(root, "temp");
        try
        {
            stagedProject = ConfinementScopeLease.OpenBoundDirectory(WorkingDirectory, out var workspaceVolume);
            try
            {
                temporaryDirectory = ConfinementScopeLease.OpenBoundDirectory(TemporaryDirectory, out var tempVolume);
                try
                {
                    if (workspaceVolume != projectsVolume || tempVolume != workspaceVolume)
                        throw new ConfinementScopeRefusedException("workspace_volume_identity_refused");
                    files.Stage(WorkingDirectory, cancellation);
                }
                catch { temporaryDirectory.Dispose(); throw; }
            }
            catch { stagedProject.Dispose(); throw; }
        }
        catch { Directory.Delete(WorkingDirectory, recursive: true); throw; }
    }

    public static async Task<StagedProjectEdit> Open(string project, ProjectEditRequest approved,
        IReadOnlyList<string> deniedPaths, Task cancellation)
    {
        project = Path.TrimEndingDirectorySeparator(Path.GetFullPath(project));
        using var projectLease = ConfinementScopeLease.OpenBoundDirectory(project, out var originalVolume);
        var files = new StagedProjectFiles(project, approved, deniedPaths, cancellation);
        NamedPipeClientStream? pipe = null;
        bool allocated = false, transferred = false;
        try
        {
            pipe = WorkspaceVolumeService.Connect();
            var request = new byte[1 + 16 + sizeof(long)];
            request[0] = WorkspaceVolumeService.Allocate;
            var length = files.InputBytes;
            approved.Session.TryWriteBytes(request.AsSpan(1, 16));
            BinaryPrimitives.WriteInt64LittleEndian(request.AsSpan(17), length);
            await pipe.WriteAsync(request);
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(65));
            var status = new byte[1];
            await pipe.ReadExactlyAsync(status, timeout.Token);
            if (status[0] == WorkspaceVolumeService.InsufficientCapacity) throw new WorkspaceCapacityException();
            if (status[0] != WorkspaceVolumeService.Allocated) throw new IOException("Invalid workspace ticket.");
            var reply = new byte[52]; // drive root and the corresponding volume GUID path
            await pipe.ReadExactlyAsync(reply, timeout.Token);
            allocated = true;
            var root = Encoding.ASCII.GetString(reply, 0, 3);
            var volumeName = Encoding.ASCII.GetString(reply.AsSpan(3));
            if (root.Length != 3 || !"EFGHXYZ".Contains(root[0]) || root[1..] != ":\\" ||
                GetVolumeName(root) != volumeName ||
                new DriveInfo(root).DriveType != DriveType.Fixed || new DriveInfo(root).DriveFormat != "NTFS")
                throw new ConfinementScopeRefusedException("workspace_volume_identity_refused");
            WorkspaceCapacityException.Check(root, length);
            var edit = new StagedProjectEdit(pipe, files, root, volumeName, originalVolume, cancellation);
            transferred = true;
            return edit;
        }
        catch (IOException failure) when (WorkspaceCapacityException.IsDiskFull(failure))
        {
            throw new WorkspaceCapacityException(failure);
        }
        catch (Exception failure) when (failure is IOException or UnauthorizedAccessException or TimeoutException ||
            failure is OperationCanceledException && !cancellation.IsCompleted)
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
        pipe.WriteByte(WorkspaceVolumeService.WorkloadStarting);
    }

    public async Task WorkloadStopped()
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        await pipe.WriteAsync(new byte[] { WorkspaceVolumeService.WorkloadStopped }, timeout.Token);
        workloadMayBeAlive = false;
        var status = new byte[1];
        await pipe.ReadExactlyAsync(status, timeout.Token);
        if (status[0] == WorkspaceVolumeService.InsufficientCapacity) throw new WorkspaceCapacityException();
        if (status[0] != WorkspaceVolumeService.WorkloadStoppedConfirmed)
            throw new IOException("The workspace workload termination was not confirmed.");
    }

    public bool TryWriteBack(Task cancellation)
    {
        VerifyVolume();
        try { return files.Publish(WorkingDirectory, cancellation); }
        finally { writeBackCommitted = Outcome.Published > 0; }
    }

    private void VerifyVolume()
    {
        if (GetVolumeName(volumeRoot) != volumeName)
            throw new ConfinementScopeRefusedException("workspace_volume_identity_refused");
    }

    public void Dispose()
    {
        stagedProject.Dispose();
        temporaryDirectory.Dispose();
        using (pipe)
        {
            if (workloadMayBeAlive) return;
            Exception? cleanupError = null;
            try
            {
                VerifyVolume();
                Directory.Delete(WorkingDirectory, recursive: true);
            }
            catch (Exception failure) when (failure is IOException or UnauthorizedAccessException or ConfinementScopeRefusedException)
            {
                cleanupError = failure;
            }
            try { ReleaseVolume(pipe).GetAwaiter().GetResult(); }
            catch (Exception failure) when (failure is IOException or OperationCanceledException)
            {
                throw new WorkspaceCleanupException(writeBackCommitted, failure);
            }
            if (cleanupError is not null) throw new WorkspaceCleanupException(writeBackCommitted, cleanupError);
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
