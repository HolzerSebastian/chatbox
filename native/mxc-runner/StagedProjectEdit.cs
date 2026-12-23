using System.Buffers.Binary;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Text;
internal sealed record ProjectEditRequest(string? RelativePath, string? FileIdentity, Dictionary<string, string> DirectoryIdentities,
    Guid Session = default, ProjectScope[]? Scopes = null, string? RecoveryDirectory = null, string? NodeExecutable = null,
    ScopedFileRequest? ScopedFile = null, string? RipgrepExecutable = null, bool PowerShellWithNode = false);
internal sealed record ScopedFileRequest(string Path, string? Identity, bool Writable, Dictionary<string, string> DirectoryIdentities);

internal sealed class StagedProjectEdit : IDisposable
{
    private readonly NamedPipeClientStream pipe;
    private readonly StagedProjectFiles files;
    private readonly StagedProjectFiles? scopedFile;
    private readonly string volumeRoot;
    private readonly string volumeName;
    private readonly string invocationDirectory;
    private readonly ConfinementScopeLease stagedProject;
    private readonly ConfinementScopeLease temporaryDirectory;
    private bool workloadMayBeAlive;
    private bool writeBackCommitted;

    public string WorkingDirectory { get; }
    public string TemporaryDirectory { get; }
    public string? NodeExecutable { get; }
    public string? RipgrepExecutable { get; }
    public string? ScopedFilePath { get; }
    public WorkspaceWriteBack Outcome => scopedFile is null ? files.Outcome : new(
        files.Outcome.Published + scopedFile.Outcome.Published,
        files.Outcome.Unchanged + scopedFile.Outcome.Unchanged,
        files.Outcome.Refused + scopedFile.Outcome.Refused);

    private StagedProjectEdit(NamedPipeClientStream pipe, StagedProjectFiles files, string root,
        string volumeName, uint originalVolume, uint? scopedVolume, ProjectEditRequest approved,
        StagedProjectFiles? scopedFile, Task cancellation)
    {
        this.pipe = pipe;
        this.files = files;
        this.scopedFile = scopedFile;
        volumeRoot = root;
        this.volumeName = volumeName;
        var projectRoot = Path.Combine(root, "project");
        using var projects = ConfinementScopeLease.OpenBoundDirectory(projectRoot, out var projectsVolume);
        if (projectsVolume == originalVolume || projectsVolume == scopedVolume)
            throw new ConfinementScopeRefusedException("workspace_volume_identity_refused");
        // The provisioner admits only one invocation on this disk and retains
        // it after loss of contact during execution. Stale invocation copies
        // can be deleted here without touching the session's private TEMP.
        foreach (var leftover in Directory.EnumerateDirectories(projectRoot))
            if (Guid.TryParseExact(Path.GetFileName(leftover), "N", out _))
                Directory.Delete(leftover, recursive: true);
        invocationDirectory = Directory.CreateDirectory(Path.Combine(projectRoot, Guid.NewGuid().ToString("N"))).FullName;
        WorkingDirectory = invocationDirectory;
        TemporaryDirectory = Path.Combine(root, "temp");
        try
        {
            if (approved.NodeExecutable is not null || scopedFile is not null)
                WorkingDirectory = Directory.CreateDirectory(Path.Combine(invocationDirectory, "work")).FullName;
            if (approved.NodeExecutable is { } nodeExecutable)
            {
                var runtime = Directory.CreateDirectory(Path.Combine(invocationDirectory, "runtime")).FullName;
                NodeExecutable = StageNodeRuntime(nodeExecutable, runtime, cancellation);
                if (approved.RipgrepExecutable is { } ripgrep)
                {
                    if (!Path.IsPathFullyQualified(ripgrep) || !Path.GetFileName(ripgrep).Equals("rg.exe", StringComparison.OrdinalIgnoreCase))
                        throw new ConfinementScopeRefusedException("invalid_ripgrep_runtime");
                    RipgrepExecutable = Path.Combine(runtime, "rg.exe");
                    CopyRuntimeFile(ripgrep, RipgrepExecutable, cancellation);
                }
            }
            if (scopedFile is not null)
            {
                var scope = Directory.CreateDirectory(Path.Combine(invocationDirectory, "scoped")).FullName;
                scopedFile.Stage(scope, cancellation);
                ScopedFilePath = Path.Combine(scope, Path.GetFileName(approved.ScopedFile!.Path));
            }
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
        catch { Directory.Delete(invocationDirectory, recursive: true); throw; }
    }

    public static async Task<StagedProjectEdit> Open(string project, ProjectEditRequest approved,
        IReadOnlyList<string> deniedPaths, Task cancellation)
    {
        project = Path.TrimEndingDirectorySeparator(Path.GetFullPath(project));
        using var projectLease = ConfinementScopeLease.OpenBoundDirectory(project, out var originalVolume);
        var files = new StagedProjectFiles(project, approved, deniedPaths, cancellation);
        StagedProjectFiles? scopedFile = null;
        uint? scopedVolume = null;
        if (approved.ScopedFile is { } scope)
        {
            if (((approved.NodeExecutable is null || approved.PowerShellWithNode) && scope.Writable) ||
                !Path.IsPathFullyQualified(scope.Path) || Path.GetFileName(scope.Path).Length == 0)
                throw new ConfinementScopeRefusedException("invalid_scoped_file");
            var parent = Path.GetDirectoryName(scope.Path)!;
            using var lease = ConfinementScopeLease.OpenBoundDirectory(parent, out var volume);
            scopedVolume = volume;
            var exact = new ProjectScope(Path.GetFileName(scope.Path), scope.Identity, Directory: false, scope.Writable);
            var request = new ProjectEditRequest(null, null, scope.DirectoryIdentities, Scopes: [exact], RecoveryDirectory: approved.RecoveryDirectory);
            scopedFile = new StagedProjectFiles(parent, request, deniedPaths, cancellation);
        }
        NamedPipeClientStream? pipe = null;
        bool allocated = false, transferred = false;
        try
        {
            pipe = WorkspaceVolumeService.Connect();
            var request = new byte[1 + 16 + sizeof(long)];
            request[0] = WorkspaceVolumeService.Allocate;
            var length = checked(files.InputBytes + (scopedFile?.InputBytes ?? 0));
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
            var edit = new StagedProjectEdit(pipe, files, root, volumeName, originalVolume, scopedVolume, approved, scopedFile, cancellation);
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

    private static string StageNodeRuntime(string executable, string destination, Task cancellation)
    {
        if (!Path.IsPathFullyQualified(executable) || !Path.GetExtension(executable).Equals(".exe", StringComparison.OrdinalIgnoreCase))
            throw new ConfinementScopeRefusedException("invalid_node_runtime");
        var source = Path.GetDirectoryName(executable)!;
        using var directory = ConfinementScopeLease.OpenBoundDirectory(source, out _);
        var entry = Path.GetFileName(executable);
        var assets = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "chrome_elf.dll", "ffmpeg.dll", "libEGL.dll", "libGLESv2.dll", "icudtl.dat", "resources.pak",
            "chrome_100_percent.pak", "chrome_200_percent.pak", "snapshot_blob.bin", "v8_context_snapshot.bin",
            "d3dcompiler_47.dll", "dxcompiler.dll", "dxil.dll", "vulkan-1.dll", "vk_swiftshader.dll", "vk_swiftshader_icd.json",
        };
        var files = Directory.EnumerateFileSystemEntries(source).Select(Path.GetFileName).Where(name => name is not null && assets.Contains(name));
        foreach (var name in files.Prepend(entry).Distinct(StringComparer.OrdinalIgnoreCase))
            CopyRuntimeFile(Path.Combine(source, name!), Path.Combine(destination, name!), cancellation);
        return Path.Combine(destination, entry);
    }

    private static void CopyRuntimeFile(string source, string destination, Task cancellation)
    {
        using var lease = ConfinementScopeLease.OpenRuntimeSnapshotSource(source, out var input);
        WorkspaceCapacityException.Check(destination, RandomAccess.GetLength(input));
        using var output = File.OpenHandle(destination, FileMode.CreateNew, FileAccess.Write, FileShare.None);
        WorkspaceFileData.Read(input, cancellation, output);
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
        try
        {
            var projectPublished = files.Publish(WorkingDirectory, cancellation);
            var scopePublished = scopedFile is null || scopedFile.Publish(Path.GetDirectoryName(ScopedFilePath!)!, cancellation);
            return projectPublished && scopePublished;
        }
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
                Directory.Delete(invocationDirectory, recursive: true);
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

    internal static async Task CopySessionTempFile(Guid session, string path, Stream output)
    {
        using var pipe = WorkspaceVolumeService.Connect();
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(65));
        var request = new byte[1 + 16 + sizeof(long)];
        request[0] = WorkspaceVolumeService.ReadSession;
        session.TryWriteBytes(request.AsSpan(1, 16));
        await pipe.WriteAsync(request, timeout.Token);
        var status = new byte[1];
        await pipe.ReadExactlyAsync(status, timeout.Token);
        if (status[0] != WorkspaceVolumeService.Allocated) throw new IOException("The workspace session is unavailable.");
        try
        {
            var reply = new byte[52];
            await pipe.ReadExactlyAsync(reply, timeout.Token);
            var root = Encoding.ASCII.GetString(reply, 0, 3);
            var volumeName = Encoding.ASCII.GetString(reply.AsSpan(3));
            if (root.Length != 3 || !"EFGHXYZ".Contains(root[0]) || root[1..] != ":\\" || GetVolumeName(root) != volumeName)
                throw new ConfinementScopeRefusedException("workspace_volume_identity_refused");
            var temp = Path.Combine(root, "temp");
            var relative = Path.GetRelativePath(temp, path);
            if (!Path.IsPathFullyQualified(path) || relative == "." || !StagedProjectFiles.ValidRelativePath(relative))
                throw new ConfinementScopeRefusedException("invalid_workspace_artifact_path");
            using var lease = ConfinementScopeLease.OpenBoundFile(Path.Combine(temp, relative), writeData: false, out var file, out _);
            if (GetVolumeName(root) != volumeName)
                throw new ConfinementScopeRefusedException("workspace_volume_identity_refused");
            using var source = new FileStream(file, FileAccess.Read);
            await source.CopyToAsync(output);
            await output.FlushAsync();
        }
        finally { await ReleaseVolume(pipe); }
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
