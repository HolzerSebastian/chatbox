using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Mxc.Sdk.V1;

if (!OperatingSystem.IsWindows()) throw new PlatformNotSupportedException();

var temp = new DirectoryInfo(Path.GetFullPath(Path.GetTempPath()));
var drive = new DriveInfo(Path.GetPathRoot(temp.FullName)!);
if (drive.DriveType != DriveType.Fixed || !drive.DriveFormat.Equals("NTFS", StringComparison.OrdinalIgnoreCase))
    throw new InvalidOperationException("This probe requires a local fixed NTFS temporary directory.");
for (DirectoryInfo? current = temp; current is not null; current = current.Parent)
    if ((current.Attributes & FileAttributes.ReparsePoint) != 0)
        throw new InvalidOperationException("The probe temporary directory has a reparse-point ancestor.");

const string prefix = "KidChatSandbox-projected-workspace-";
if (args is ["--workspace-client"])
{
    var workspace = new DirectoryInfo(Environment.CurrentDirectory);
    var fixtureDirectory = workspace.Parent;
    if (fixtureDirectory is null || fixtureDirectory.Parent?.FullName != temp.FullName.TrimEnd(Path.DirectorySeparatorChar) ||
        !fixtureDirectory.Name.StartsWith(prefix, StringComparison.Ordinal) || workspace.Name != "workspace" ||
        (fixtureDirectory.Attributes & FileAttributes.ReparsePoint) != 0)
        throw new InvalidOperationException("The workspace client requires its owned temporary directory.");

    var file = Path.Combine(workspace.FullName, "work.txt");
    File.WriteAllText(file, "initial");
    var edit = Path.Combine(workspace.FullName, "edit.tmp");
    File.WriteAllText(edit, "edited");
    File.Move(edit, file, overwrite: true);
    if (File.ReadAllText(file) != "edited" || Directory.GetFiles(workspace.FullName).Length != 1)
        throw new InvalidOperationException("Projected workspace edit or enumeration failed.");

    var alias = Path.Combine(workspace.FullName, "alternate.txt");
    if (ProjectedWorkspace.CreateHardLink(alias, file, IntPtr.Zero))
        throw new InvalidOperationException("ProjFS permitted another name for a file in the owned workspace.");
    var error = Marshal.GetLastPInvokeError();
    if (error != 5 || File.Exists(alias))
        throw new InvalidOperationException($"Expected the provider to refuse the link, got Win32 {error}.");

    var incoming = Path.Combine(fixtureDirectory.FullName, "incoming.txt");
    var destination = Path.Combine(workspace.FullName, "incoming.txt");
    File.WriteAllText(incoming, "separate fixture");
    try
    {
        File.Move(incoming, destination);
        throw new InvalidOperationException("ProjFS permitted a rename into the owned workspace.");
    }
    catch (UnauthorizedAccessException) when (File.Exists(incoming) && !File.Exists(destination)) { }

    File.Delete(file);
    if (Directory.GetFiles(workspace.FullName).Length != 0)
        throw new InvalidOperationException("Projected workspace deletion failed.");
    return;
}

var fixture = Directory.CreateTempSubdirectory(prefix);
try
{
    var root = fixture.CreateSubdirectory("workspace");
    using var projection = new ProjectedWorkspace(root.FullName);
    var executable = Environment.ProcessPath ?? throw new InvalidOperationException("Missing probe executable.");
    var start = new ProcessStartInfo(executable) { UseShellExecute = false, WorkingDirectory = root.FullName };
    if (Path.GetFileNameWithoutExtension(executable).Equals("dotnet", StringComparison.OrdinalIgnoreCase))
        start.ArgumentList.Add(Environment.GetCommandLineArgs()[0]);
    start.ArgumentList.Add("--workspace-client");
    using var child = Process.Start(start) ?? throw new InvalidOperationException("Could not start the workspace client.");
    if (!child.WaitForExit(10000))
    {
        child.Kill(entireProcessTree: true);
        child.WaitForExit();
        throw new TimeoutException("The workspace client did not complete.");
    }
    if (child.ExitCode != 0 || projection.DeniedLinks == 0 || projection.DeniedRenames == 0)
        throw new InvalidOperationException($"Workspace probe failed (client exit {child.ExitCode}, {projection.DeniedLinks} denied links, {projection.DeniedRenames} denied renames).");
    Console.WriteLine("Projected NTFS workspace supports normal file operations and blocks in-workspace links and inbound renames.");

    var command = Path.Combine(Environment.SystemDirectory, "cmd.exe");
    var result = await MxcContainer.RunAsync(new ContainerRequest($"\"{command}\" /d /c echo projected>mxc.txt")
    {
        Containment = new Containment.ProcessContainer(),
        Filesystem = new FilesystemPolicy { ReadwritePaths = [root.FullName] },
        WorkingDirectory = root.FullName,
        InheritDefaultEnvironment = false,
        Network = new NetworkPolicy
        {
            Egress = new NetworkEgressPolicy { Default = NetworkAction.Deny },
            Ingress = new NetworkIngressPolicy { Default = NetworkAction.Deny, HostLoopback = NetworkAction.Deny },
        },
        TimeoutMs = 10000,
    });
    if (result.ExitCode != 0 || File.ReadAllText(Path.Combine(root.FullName, "mxc.txt")).Trim() != "projected")
        throw new InvalidOperationException($"MXC could not write a relative file in the projected workspace (exit {result.ExitCode}).");
    Console.WriteLine("MXC ProcessContainer can use the projected workspace as its working directory.");
}
finally
{
    fixture.Delete(recursive: true);
}

// The provider projects an empty store. Files added through normal Windows I/O
// are full files. Synchronous notifications block links and boundary-crossing
// renames while allowing renames and atomic saves within the workspace.
sealed class ProjectedWorkspace : IDisposable
{
    private const uint PreRename = 0x20;
    private const uint PreSetHardLink = 0x40;
    private const int FileNotFound = unchecked((int)0x80070002);
    private const int AccessDenied = unchecked((int)0x80070005);
    private readonly NotificationCallback onNotification;
    private IntPtr notificationRoot;
    private IntPtr mappings;
    private IntPtr context;
    private int deniedLinks;
    private int deniedRenames;

    public int DeniedLinks => Volatile.Read(ref deniedLinks);
    public int DeniedRenames => Volatile.Read(ref deniedRenames);

    public ProjectedWorkspace(string root)
    {
        onNotification = Notify;
        try
        {
            notificationRoot = Marshal.StringToHGlobalUni(string.Empty);
            mappings = Marshal.AllocHGlobal(Marshal.SizeOf<NotificationMapping>());
            Marshal.StructureToPtr(new NotificationMapping(PreRename | PreSetHardLink, notificationRoot), mappings, false);
            var id = Guid.NewGuid();
            Check(PrjMarkDirectoryAsPlaceholder(root, IntPtr.Zero, IntPtr.Zero, in id), "mark workspace root");
            var callbacks = new Callbacks
            {
                StartEnumeration = Marshal.GetFunctionPointerForDelegate(StartEnumeration),
                EndEnumeration = Marshal.GetFunctionPointerForDelegate(EndEnumeration),
                GetEnumeration = Marshal.GetFunctionPointerForDelegate(GetEnumeration),
                GetPlaceholder = Marshal.GetFunctionPointerForDelegate(GetPlaceholder),
                GetFileData = Marshal.GetFunctionPointerForDelegate(GetFileData),
                Notification = Marshal.GetFunctionPointerForDelegate(onNotification),
            };
            var options = new StartOptions { Mappings = mappings, MappingCount = 1 };
            Check(PrjStartVirtualizing(root, in callbacks, IntPtr.Zero, in options, out context), "start workspace provider");
        }
        catch
        {
            Dispose();
            throw;
        }
    }

    private int Notify(IntPtr data, byte isDirectory, uint notification, IntPtr destination, IntPtr parameters)
    {
        if (notification == PreSetHardLink)
        {
            Interlocked.Increment(ref deniedLinks);
            return AccessDenied;
        }

        if (notification == PreRename)
        {
            var source = Marshal.PtrToStructure<CallbackData>(data).FilePathName;
            if (IsEmptyPath(source) || IsEmptyPath(destination))
            {
                Interlocked.Increment(ref deniedRenames);
                return AccessDenied;
            }
        }

        return 0;
    }

    private static bool IsEmptyPath(IntPtr path) => path == IntPtr.Zero || Marshal.ReadInt16(path) == 0;

    public void Dispose()
    {
        if (context != IntPtr.Zero)
        {
            PrjStopVirtualizing(context);
            context = IntPtr.Zero;
        }
        Marshal.FreeHGlobal(mappings);
        Marshal.FreeHGlobal(notificationRoot);
        mappings = notificationRoot = IntPtr.Zero;
        GC.KeepAlive(onNotification);
    }

    private static void Check(int result, string operation)
    {
        if (result < 0) throw new Win32Exception(result, $"Could not {operation} (HRESULT 0x{result:X8}).");
    }

    private static readonly EnumerationCallback StartEnumeration = (_, _) => 0;
    private static readonly EnumerationCallback EndEnumeration = (_, _) => 0;
    private static readonly GetEnumerationCallback GetEnumeration = (_, _, _, _) => 0;
    private static readonly PlaceholderCallback GetPlaceholder = _ => FileNotFound;
    private static readonly FileDataCallback GetFileData = (_, _, _) => FileNotFound;

    [UnmanagedFunctionPointer(CallingConvention.Winapi)] private delegate int EnumerationCallback(IntPtr data, IntPtr enumerationId);
    [UnmanagedFunctionPointer(CallingConvention.Winapi)] private delegate int GetEnumerationCallback(IntPtr data, IntPtr enumerationId, IntPtr search, IntPtr buffer);
    [UnmanagedFunctionPointer(CallingConvention.Winapi)] private delegate int PlaceholderCallback(IntPtr data);
    [UnmanagedFunctionPointer(CallingConvention.Winapi)] private delegate int FileDataCallback(IntPtr data, ulong offset, uint length);
    [UnmanagedFunctionPointer(CallingConvention.Winapi)] private delegate int NotificationCallback(IntPtr data, byte isDirectory, uint notification, IntPtr destination, IntPtr parameters);

    [StructLayout(LayoutKind.Sequential)]
    private struct Callbacks
    {
        public IntPtr StartEnumeration, EndEnumeration, GetEnumeration, GetPlaceholder, GetFileData, QueryFileName, Notification, CancelCommand;
    }

    [StructLayout(LayoutKind.Sequential)]
    private readonly record struct NotificationMapping(uint Mask, IntPtr Root);

    [StructLayout(LayoutKind.Sequential)]
    private struct CallbackData
    {
        public uint Size, Flags;
        public IntPtr NamespaceContext;
        public int CommandId;
        public Guid FileId, DataStreamId;
        public IntPtr FilePathName;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct StartOptions
    {
        public uint Flags, PoolThreadCount, ConcurrentThreadCount;
        public IntPtr Mappings;
        public uint MappingCount;
    }

    [DllImport("ProjectedFSLib.dll", ExactSpelling = true, CharSet = CharSet.Unicode)]
    private static extern int PrjMarkDirectoryAsPlaceholder(string root, IntPtr target, IntPtr version, in Guid id);

    [DllImport("ProjectedFSLib.dll", ExactSpelling = true, CharSet = CharSet.Unicode)]
    private static extern int PrjStartVirtualizing(string root, in Callbacks callbacks, IntPtr instanceContext,
        in StartOptions options, out IntPtr namespaceContext);

    [DllImport("ProjectedFSLib.dll", ExactSpelling = true)]
    private static extern void PrjStopVirtualizing(IntPtr namespaceContext);

    [DllImport("kernel32.dll", EntryPoint = "CreateHardLinkW", ExactSpelling = true, CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    internal static extern bool CreateHardLink(string newName, string existingName, IntPtr reserved);
}
