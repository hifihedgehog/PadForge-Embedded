// PadForge's windows and controls drawn on a Windows desktop, at the box's
// edge. The box has no Windows desktop and draws no WPF page, so none of these
// ever shows. Each declares the members the PadForge code on the box calls.
using System;
using System.Windows;

namespace PadForge.Views
{
    /// <summary>PixelOverlay.cs 27: a click-through window over the desktop.
    /// It never shows on the box, so its IsVisible stays false.</summary>
    internal class PixelOverlay : Window
    {
        internal IntPtr Handle => IntPtr.Zero;

        internal void Raise() { }

        internal void KeepOnTop() { }
    }

    /// <summary>PixelOverlay.cs 149-189. InputService reads a crosshair that
    /// does not show as off its display (InputService.Crosshairs.cs 102-105).</summary>
    internal sealed class CrosshairOverlay : PixelOverlay
    {
        public CrosshairOverlay(string title) => Title = title;

        internal event Action ShownOrHiddenByDisplays { add { } remove { } }

        internal void ShowLook(PadForge.Services.CrosshairData look) { }
    }

    /// <summary>RemoteAssignmentsDialog.xaml.cs 18-34, a dialog window. The
    /// box opens no window, so Show shows nothing.</summary>
    public partial class RemoteAssignmentsDialog : Window
    {
        public RemoteAssignmentsDialog(string peerName, PadForge.Engine.RemoteLink.LinkAssignmentChannel channel,
            Func<System.Collections.Generic.IReadOnlyList<PadForge.Engine.RemoteLink.RemotePeerDeviceInfo>> devices) { }
    }

    /// <summary>RemoteLinkPasswordDialog.xaml.cs 12-28. The box opens no
    /// window: ShowDialog answers as a canceled dialog, and the password
    /// stays empty.</summary>
    public partial class RemoteLinkPasswordDialog : Window
    {
        public RemoteLinkPasswordDialog(bool setMode, string prompt) { }

        public string Password { get; private set; } = "";
    }

    /// <summary>SettingsPage.xaml.cs 15, a page. The box makes one, for the
    /// handlers its page's calls run (PageRoot.Settings.cs, lines.json
    /// SettingsPage.ControllerDatabase.cs). These members serve the group
    /// buttons and the search, which the page draws, and are never
    /// reached.</summary>
    public partial class SettingsPage : System.Windows.Controls.UserControl
    {
        internal PadForge.ViewModels.SettingsGroup? GroupOf(DependencyObject part) => throw new NotSupportedException(NoPage);

        internal string GroupName(PadForge.ViewModels.SettingsGroup group) => throw new NotSupportedException(NoPage);

        internal bool ShowsByItsRules(DependencyObject part) => throw new NotSupportedException(NoPage);

        private const string NoPage = "The box makes no Settings page.";
    }

    /// <summary>EmbeddedBitmaps.cs 13-67 reads a picture from WPF's resources
    /// (the assembly's .g table) and decodes it with WPF's codecs. The box's
    /// assembly carries no such table and the box decodes no picture, so
    /// every picture is missing, which PadForge answers with null (line
    /// 51).</summary>
    internal static class EmbeddedBitmaps
    {
        internal static System.Windows.Media.Imaging.BitmapImage Load(string resourcePath) => null;
    }
}

namespace PadForge.Services
{
    /// <summary>MagnifierService.cs 32 drives Windows' Magnification API
    /// through MagnifierNative. The box has none, so Show ends as PadForge's
    /// does when MagInitialize fails (114-124 and Fail).</summary>
    internal sealed class MagnifierService
    {
        private readonly Action<string> _log;

        public MagnifierService(Action<string> log) => _log = log;

        public string Failure { get; private set; }

        public bool IsShowing => false;

        public Func<IntPtr[]> CrosshairWindows { get; set; }

        public Func<(string Display, double OffsetX, double OffsetY)?> FirstCrosshair { get; set; }

        public void Show(MagnifierData look)
        {
            _log?.Invoke("Magnifier: MagInitialize failed, the box has no Windows Magnification API");
            Failure = PadForge.Resources.Strings.Strings.Instance.Extras_Magnifier_Failed;
        }

        public void Hide() { }

        public void Close() { }

        public void Tend() { }

        public void RefreshLeftOut() { }
    }
}

namespace PadForge.Controls
{
    /// <summary>SettingResetButton.cs 10-18, a button on PadForge's pages. The
    /// box makes none. SearchLocator.TextOf tests elements against it.</summary>
    public sealed class SettingResetButton : Wpf.Ui.Controls.Button
    {
        public string SettingLabel { get; set; }
    }

    /// <summary>ExtraTile.cs 31-122, a tile on Home. The box makes none.
    /// SearchLocator.TextOf tests elements against it.</summary>
    public sealed class ExtraTile : System.Windows.Controls.Control
    {
        public string Title { get; set; }
    }

    /// <summary>SettingItem.cs 21, a row of a settings page. The box makes
    /// none.</summary>
    public sealed class SettingItem : System.Windows.Controls.StackPanel { }

    /// <summary>FoldPart.cs 154-157, a fold card of a page. The box makes
    /// none.</summary>
    public sealed class FoldCard : System.Windows.Controls.Expander
    {
        public string Summary { get; set; } = string.Empty;
    }
}

namespace PadForge
{
    /// <summary>App.xaml.cs, the WPF application. The box makes one as
    /// PadForge's Main does (Program.cs 53) and runs its crash net's lines
    /// (App.CrashNet.cs, BoxCore).
    /// App's other startup lines are the window's or Windows', and the box's
    /// host starts PadForge's services. App's startup sweep of orphaned
    /// virtual controllers (479) does not run here, so OrphanSweepTask stays
    /// null (85).</summary>
    public partial class App : System.Windows.Application
    {
        public static System.Threading.Tasks.Task OrphanSweepTask { get; private set; }

        /// <summary>App.xaml.cs 34 and 522-528: the UI culture the process
        /// started under, before the saved language applies. The box's host
        /// takes it at the same point, through
        /// <see cref="CaptureStartupUICulture"/>.</summary>
        public static System.Globalization.CultureInfo StartupUICulture { get; private set; }

        internal static void CaptureStartupUICulture() => StartupUICulture = System.Threading.Thread.CurrentThread.CurrentUICulture;

        /// <summary>The command line's switches (App.xaml.cs 209), which
        /// App reads at its start (359). The box's PadForge starts with
        /// none.</summary>
        internal static PadForge.Common.CommandLineSwitches.Request StartupRequest { get; private set; } =
            PadForge.Common.CommandLineSwitches.Parse(Array.Empty<string>());
    }

    /// <summary>MainWindow.xaml.cs, PadForge's window, a view. The box makes
    /// one with no view, as Application.Current.MainWindow, whose DataContext
    /// is the view model, as MainWindow.xaml.cs 338 sets it
    /// (MainWindow.Services.cs). No tray balloon shows (MainWindow.xaml.cs
    /// 104). JoinNames is PadForge's own, copied from MainWindow.Automation.cs
    /// (lines.json).</summary>
    public partial class MainWindow : Window
    {
        public void ShowTrayBalloon(string title, string text) { }

        /// <summary>The services the box makes and wires in MainWindow's
        /// place, which make this window (MainWindow.Services.cs).</summary>
        internal MainWindowServices Services;

        /// <summary>MainWindow.xaml.cs 57: the app's SettingsService, which
        /// pages and dialogs reach through Application.Current.MainWindow,
        /// the Extended card's Clone Device 1:1 among them (PadPage.xaml.cs
        /// 6016-6019). It reads the services' own field, as PadForge's reads
        /// the window's.</summary>
        public global::PadForge.Services.SettingsService SettingsService => Services?._settingsService;
    }
}

namespace PadForge.SteamWorkshop.Local
{
    /// <summary>LocalWorkshopConfigStore.cs reads Steam's own files through
    /// SteamKit2 (LGPL-2.1), which is not on the box. The box runs no
    /// Steam, so it finds no install (154).</summary>
    public static class LocalWorkshopConfigStore
    {
        public static string GetSteamInstallPath() => null;
    }
}
