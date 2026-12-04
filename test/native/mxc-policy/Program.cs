using System.Security.AccessControl;

int passed = 0;
const string resource = @"C:\ProgramData\KID-Chat-Desktop\policy.json";

void Check(string name, string sddl, bool protectedResource, string? rejectedReason = null)
{
    var security = new DirectorySecurity();
    security.SetSecurityDescriptorSddlForm(sddl);
    try
    {
        ManagedPolicyValidation.ValidateSecurity(security, protectedResource, resource);
        if (rejectedReason is not null) throw new Exception($"{name}: unsafe ACL was accepted");
    }
    catch (ManagedPolicyValidationException error)
    {
        if (error.Reason != rejectedReason || error.ResourcePath != resource)
            throw new Exception($"{name}: unexpected validation failure", error);
    }
    passed++;
}

const string trusted = "O:BAG:BAD:P(A;;FA;;;SY)(A;;FA;;;BA)";
Check("protected policy read-only", trusted + "(A;;FR;;;BU)", true);
Check("protected container read/execute", trusted + "(A;OICI;FRFX;;;BU)", true);
Check("ProgramData creation and metadata rights", trusted + "(A;;FRFW;;;BU)(A;OICIIO;GA;;;CO)", false);
Check("volume root creation and inherit-only generic rights", trusted + "(A;;0x4;;;AU)(A;OICIIO;GWGX;;;AU)", false);
Check("container cannot permit child creation", trusted + "(A;;0x2;;;BU)", true, "unsafe_permissions");
Check("policy data cannot be written", trusted + "(A;;FW;;;BU)", true, "unsafe_permissions");
Check("ancestor metadata alone is harmless", trusted + "(A;;0x110;;;BU)", false);
Check("protected metadata writes are forbidden", trusted + "(A;;0x110;;;BU)", true, "unsafe_permissions");
Check("ancestor rename/delete is forbidden", trusted + "(A;;SD;;;BU)", false, "unsafe_permissions");
Check("ancestor delete-child is forbidden", trusted + "(A;;0x40;;;BU)", false, "unsafe_permissions");
Check("ancestor ACL modification is forbidden", trusted + "(A;;WD;;;BU)", false, "unsafe_permissions");
Check("ancestor ownership takeover is forbidden", trusted + "(A;;WO;;;BU)", false, "unsafe_permissions");
Check("effective generic-all is forbidden", trusted + "(A;;GA;;;BU)", false, "unsafe_permissions");
Check("effective generic-write is forbidden on container", trusted + "(A;;GW;;;BU)", true, "unsafe_permissions");
Check("untrusted owner is rejected", "O:BUG:BUD:P(A;;FR;;;BU)", false, "untrusted_owner");
Console.WriteLine($"Managed policy ACL regression checks: {passed} passed.");
