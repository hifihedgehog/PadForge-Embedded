// A Novint Falcon's calls (#521): the Settings page's choice of Force
// Dimension's library, and a Falcon row's Calibrate Reach on the Devices
// page.
using System.Formats.Tar;
using System.IO;
using System.IO.Compression;
using System.Text.Json;
using System.Threading.Tasks;
using BoxModel.Channel;
using PadForge.Common.Input.Falcon;
using PadForge.Resources.Strings;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    /// <summary>Where the box keeps each library the user chose, a folder of
    /// its own beside the program: an update leaves it
    /// (tools/box-install/install.sh removes the old program's own files
    /// alone), and no library in it stands where .NET looks for the
    /// program's.</summary>
    static string LibraryFolder => BoxForceDimension.KeptFolder;

    /// <summary>The most a library in the SDK may hold, the box's own
    /// number. dhd64.dll of SDK 3.17.7 is 650,120 bytes.</summary>
    const long MaxLibrary = 64L * 1024 * 1024;

    partial void ConfigureFalcon(GraphWriter gw)
    {
        // Choose dhd64.dll... (SettingsPage.xaml 1295-1297), whose command
        // opens a file dialog and keeps the path of the file picked
        // (MainWindow.Falcon.cs 36-44). On the box the dialog answers with a
        // copy of the file the page posted, and Cancel without one. The page
        // posts Force Dimension's SDK for Linux as it is downloaded, or the
        // library out of it. PadForge loads the copy on its next sweep and
        // says on the card what came of it, for a file that is no library
        // too. arg: { "token" }, the file the page posted.
        Add(gw, typeof(SettingsViewModel), "PickFalconLibrary_Click", async (o, a, _) =>
        {
            var settings = (SettingsViewModel)o;
            string upload = null, kept = null;
            try
            {
                if (Transfers.TakeUpload(StringOf(a, "token"), out upload))
                {
                    kept = await Task.Run(() => KeepLibrary(LibraryIn(upload)));
                    // A full disk, say. The setting stays as it was, and the
                    // status line reads PadForge's own words for a file it
                    // could not save.
                    if (kept == null) _main.SetStatus(Strings.Instance.Extras_Automation_NotSaved);
                }
                using var open = kept == null ? null : Transfers.ArmOpen(kept);
                settings.PickFalconLibraryCommand.Execute(null);
            }
            finally
            {
                if (upload != null) Transfers.Remove(upload);
            }
        });
        // Calibrate Reach (DevicesPage.xaml 2817-2820): FalconCalibrate_Click
        // (DevicesPage.xaml.cs 1057-1058, lines.json DevicesPage.Falcon.cs),
        // which starts the sweep of the selected row's Falcon
        // (MainWindow.Falcon.cs 58-81). It shows while the page shows the
        // device tools (2751) and the row is an open Falcon (2820), and a
        // button out of sight takes no click. No arg.
        _devicesPage ??= new DevicesPage { DataContext = _main.Devices };
        Add(gw, typeof(DevicesViewModel), "FalconCalibrate_Click", (_, _, _) =>
        {
            if (_main.Devices is { ShowDeviceTools: true, SelectedDevice.ShowFalconCalibrate: true }) _devicesPage.FalconCalibrate();
        });
    }

    /// <summary>The library in a posted file. The SDK for Linux comes as a
    /// .tar.gz, whose library is unpacked beside the post. Any other file, and
    /// an archive with no library in it, is answered as it came, for
    /// PadForge's card to refuse.</summary>
    static string LibraryIn(string upload)
    {
        try
        {
            using var file = File.OpenRead(upload);
            if (file.ReadByte() != 0x1F || file.ReadByte() != 0x8B) return upload;
            file.Position = 0;
            using var unpacked = new GZipStream(file, CompressionMode.Decompress);
            using var archive = new TarReader(unpacked);
            while (archive.GetNextEntry() is { } entry)
            {
                // The SDK names the file by its version and gives it shorter
                // names through links, which hold nothing.
                if (entry.EntryType is not (TarEntryType.RegularFile or TarEntryType.V7RegularFile)) continue;
                string name = Path.GetFileName(entry.Name);
                if (!name.StartsWith(BoxForceDimension.FileNameStart, StringComparison.Ordinal) || entry.Length > MaxLibrary) continue;
                string library = Path.Combine(Path.GetDirectoryName(upload), name);
                entry.ExtractToFile(library, overwrite: false);
                return library;
            }
        }
        catch (Exception e) when (e is IOException or InvalidDataException or UnauthorizedAccessException) { }
        return upload;
    }

    /// <summary>A copy of the library in the box's folder for it: the copy
    /// there already when one holds the same bytes, else a new one at a free
    /// path. PadForge tells a new choice by its path (FalconRuntime.cs
    /// 118-133), and the program has the old copy mapped, so a copy is never
    /// written over. It gets its name once it is whole, so a disk that fills
    /// leaves no part of one for Candidates to find. Null when it could not
    /// be made.</summary>
    static string KeepLibrary(string library)
    {
        string part = Path.Combine(LibraryFolder, ".part");
        try
        {
            Directory.CreateDirectory(LibraryFolder);
            foreach (string copy in Directory.EnumerateFiles(LibraryFolder))
                if (copy != part && SameBytes(library, copy)) return copy;
            string target = Transfers.FreePath(LibraryFolder, Path.GetFileName(library));
            File.Copy(library, part, overwrite: true);
            File.Move(part, target);
            return target;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            TryDelete(part);
            return null;
        }
    }
}
