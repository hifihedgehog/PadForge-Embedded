// The words PadForge gives the SDL mapping dialog that name Windows as the
// platform a row is for, and the web controller's HTTPS warnings that name
// Windows as what bound or refused its certificate. The box's rows are Linux
// rows, the platform its SDL runs on (lines.json ControllerDatabaseRow.Platform.cs
// and ControllerDatabaseMapping.Platform.cs), and the box's system is Linux,
// so the box reads those words with Linux in Windows' place, in whatever
// language is picked, through PadForge's own seam for a key's value
// (Strings.Designer.cs 118-122).
using System.Globalization;
using PadForge.Resources.Strings;

namespace BoxModel;

internal static class PlatformWords
{
    /// <summary>The keys whose words name Windows: the check's line for a
    /// row it takes, Add Rows' count and the refusal of rows for another
    /// system (Strings.resx, SdlMappingDialog_), and the web controller's
    /// two HTTPS warnings.</summary>
    static readonly HashSet<string> s_keys = new(StringComparer.Ordinal)
    {
        "SdlMappingDialog_Detail_ItsId_Format", "SdlMappingDialog_Detail_ItsId_One_Format",
        "SdlMappingDialog_Detail_SameProduct_Format", "SdlMappingDialog_Detail_SameProduct_One_Format",
        "SdlMappingDialog_Detail_Other_Format", "SdlMappingDialog_Detail_Other_One_Format",
        "SdlMappingDialog_AddWindows_Format", "SdlMappingDialog_AddWindows_One_Format",
        "SdlMappingDialog_Refused_OtherPlatform",
        // The web controller's HTTPS warnings, which name Windows as what
        // bound or refused the certificate (Strings.resx 96-97,
        // WebControllerServer.cs 326-334): on the box it is Linux that has
        // neither netsh nor a machine store a program may write.
        "Server_HttpsBindFailed", "Server_HttpsListenerRejected_Format",
    };

    /// <summary>Sets the seam, as the box readies PadForge's services
    /// (BoxCore). Strings.Get asks it first and reads the resource itself for
    /// any key it answers null for.</summary>
    internal static void Apply() => Strings.ValueSeam = Of;

    /// <summary>A key's words in the picked language with Linux in Windows'
    /// place, or null for any other key.</summary>
    internal static string Of(string key) => s_keys.Contains(key)
        ? Strings.ResourceManager.GetString(key, CultureInfo.CurrentUICulture)?.Replace("Windows", "Linux", StringComparison.Ordinal)
        : null;
}
