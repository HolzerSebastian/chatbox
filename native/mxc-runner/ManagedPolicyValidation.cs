using System.Security.AccessControl;
using System.Security.Principal;

internal sealed class ManagedPolicyValidationException(string reason, string resourcePath) : IOException(reason)
{
    public string Reason { get; } = reason;
    public string ResourcePath { get; } = resourcePath;
}

internal static class ManagedPolicyValidation
{
    private static bool Trusted(string sid) => sid is "S-1-5-18" or "S-1-5-32-544" or
        "S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464";

    public static void ValidateResource(FileSystemInfo resource, bool protectedResource)
    {
        try
        {
            if ((resource.Attributes & FileAttributes.ReparsePoint) != 0)
                throw new ManagedPolicyValidationException("reparse_point", resource.FullName);
            FileSystemSecurity security = resource is FileInfo file ? file.GetAccessControl() : ((DirectoryInfo)resource).GetAccessControl();
            ValidateSecurity(security, protectedResource, resource.FullName);
        }
        catch (ManagedPolicyValidationException) { throw; }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or System.Security.SecurityException)
        {
            throw new ManagedPolicyValidationException("unavailable", resource.FullName);
        }
    }

    public static void ValidateSecurity(FileSystemSecurity security, bool protectedResource, string resourcePath)
    {
        var owner = security.GetOwner(typeof(SecurityIdentifier))?.Value;
        if (owner is null || !Trusted(owner))
            throw new ManagedPolicyValidationException("untrusted_owner", resourcePath);

        foreach (FileSystemAccessRule rule in security.GetAccessRules(true, true, typeof(SecurityIdentifier)))
        {
            if (rule.AccessControlType != AccessControlType.Allow || Trusted(rule.IdentityReference.Value) ||
                (rule.PropagationFlags & PropagationFlags.InheritOnly) != 0) continue;

            // Native ACLs can retain generic access bits. Expand write/all before checking.
            var rights = rule.FileSystemRights;
            var mask = unchecked((uint)rights);
            if ((mask & 0x10000000) != 0) rights |= FileSystemRights.FullControl;
            if ((mask & 0x40000000) != 0) rights |= FileSystemRights.Write;

            var unsafeRights = FileSystemRights.Delete | FileSystemRights.DeleteSubdirectoriesAndFiles |
                FileSystemRights.ChangePermissions | FileSystemRights.TakeOwnership;
            // The policy and its immediate directory must be protected against all writes.
            // Higher ancestors (e.g. ProgramData) may permit creating other children and
            // changing metadata; these do not permit replacing the protected policy subtree.
            if (protectedResource) unsafeRights |= FileSystemRights.Write;
            if ((rights & unsafeRights) != 0)
                throw new ManagedPolicyValidationException("unsafe_permissions", resourcePath);
        }
    }
}
