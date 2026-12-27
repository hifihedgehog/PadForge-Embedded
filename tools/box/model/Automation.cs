// Automation on the box: what MainWindow's own lines (lines.json
// MainWindow.AutomationHost.cs, MainWindow.Assistant.cs, MainWindow.Web.cs and
// MainWindow.Answer.cs) reach for that MainWindow keeps elsewhere, and the
// title bar's mark of the programs connected, which the page draws.
#nullable disable
using System.ComponentModel;
using System.Globalization;
using PadForge.Engine;
using PadForge.Services.Automation;
using PadForge.ViewModels;

namespace BoxModel
{
    /// <summary>The title bar's mark while programs are connected
    /// (MainWindow.xaml 141-168 at bb59658c8), as MainWindow's ShowConnectedMark sets it
    /// (MainWindow.Automation.cs 240-253).</summary>
    public sealed class ConnectedMarkView : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>Whether the mark shows (245).</summary>
        public bool Visible { get; private set; }

        /// <summary>The mark's glyph (249): the globe with a program from the
        /// web, the network's PCs with one from this network, else the mark
        /// for programs on this box.</summary>
        public string GlyphText { get; private set; } = Glyph(false, false);

        /// <summary>How many programs are connected (250).</summary>
        public string CountText { get; private set; } = string.Empty;

        /// <summary>The words for hover and a screen reader, which name them
        /// (251-252).</summary>
        public string ToolTip { get; private set; } = string.Empty;

        private static string Glyph(bool web, bool network) => ((char)(web ? 0xE774 : network ? 0xEC27 : 0xE839)).ToString();

        internal void Show(bool shows, int count, bool web, bool network, string words)
        {
            Set(nameof(Visible), Visible, shows, v => Visible = v);
            // 246: the last program's words stay under a mark that is gone.
            if (count == 0) return;
            Set(nameof(GlyphText), GlyphText, Glyph(web, network), v => GlyphText = v);
            Set(nameof(CountText), CountText, count.ToString(CultureInfo.CurrentCulture), v => CountText = v);
            Set(nameof(ToolTip), ToolTip, words, v => ToolTip = v);
        }

        private void Set<T>(string name, T was, T now, Action<T> take)
        {
            if (EqualityComparer<T>.Default.Equals(was, now)) return;
            take(now);
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(name));
        }
    }
}

namespace PadForge
{
    internal sealed partial class MainWindowServices
    {
        /// <summary>The box's core that made these services (BoxCore.cs), for
        /// the parts of MainWindow the box keeps in classes of their
        /// own.</summary>
        internal BoxModel.BoxCore Core;

        /// <summary>MainWindow's title bar mark, x:Name ConnectedMark.</summary>
        internal BoxModel.ConnectedMarkView ConnectedMark { get; } = new();

        /// <summary>ExtrasPage.ExtraShown and CurrentExtra (ExtrasPage.xaml.cs
        /// 74-92): the extra whose page shows, or null.</summary>
        internal event EventHandler ExtraShown;
        internal string CurrentExtra { get; private set; }

        internal void ShowExtra(string key)
        {
            CurrentExtra = key;
            ExtraShown?.Invoke(this, EventArgs.Empty);
        }

        // Home's engine button, the sidebar's Delete and type bar and the
        // Profiles page's list, each in the class that carries MainWindow's
        // lines for it. None of the three keeps anything of its own that a
        // second one would miss, but Home's, whose stop the engine's state
        // reads: the page's calls and these share the one (BoxCore.Home).
        private MainWindowShell _shellForPrograms;
        private MainWindowProfiles _profilesForPrograms;

        private MainWindowShell Shell => _shellForPrograms ??= new MainWindowShell(Core);
        private MainWindowProfiles Profiles => _profilesForPrograms ??= new MainWindowProfiles(Core);

        private AutomationEngineState ReadEngineState() => Core.Home.EngineState();
        private void StartEngine() => Core.Home.StartTheEngine();
        private void StopEngine() => Core.Home.StopTheEngine();
        private bool _startAfterStop { set => Core.Home.StartsAfterStop = value; }
        private void RebuildControllerSection() => Core.Home.RebuildTheControllers();

        /// <summary>EnsureDriverStatusCurrent (MainWindow.xaml.cs 3435-3448)
        /// reads the Windows drivers a hidden window owes. The box reads none
        /// (MainWindow.Shell.cs).</summary>
        private void EnsureDriverStatusCurrent() { }

        /// <summary>DeleteSlotNow (MainWindow.xaml.cs 4958-4981 at bb59658c8), with the
        /// box's Xbox 360 layout picks moved as the slots after it move down,
        /// as the page's Delete does (PageRoot.Shell.cs).</summary>
        private void DeleteSlotNow(int slotIndex)
        {
            BoxModel.Xbox360Layouts.BeforeDelete(slotIndex);
            Shell.DeleteNow(slotIndex);
            BoxModel.Xbox360Layouts.AfterDelete();
        }

        private void ChangeSlotType(int padIndex, VirtualControllerType type) => Shell.ChangeSlotType(padIndex, type);

        private void DeleteListedProfile(ProfileListItem selected) => Profiles.DeleteListed(selected);

        private string AddWorkshopProfile(Services.ProfileData profile, bool applyAfter) => Profiles.Add(profile, applyAfter);

        private static bool DestinationDeclaresLayer(PadViewModel padVm, string mask) => MainWindowPads.DestinationDeclaresLayer(padVm, mask);

        /// <summary>The box takes no tunnel, so the web switch of a settings
        /// file from a PC goes off as it loads (MainWindow.Web.cs). So does
        /// the network's, while the box offers no outside programs
        /// (OutsidePrograms.cs).</summary>
        private static void KeepTheWebSwitchOff()
        {
            var store = Services.Automation.Web.WebAccessStore.Shared;
            if (store.On) store.SetOn(false);
            if (!BoxModel.OutsidePrograms.Offered && store.NetworkOn) store.SetNetwork(false);
        }
    }

    internal sealed partial class MainWindowShell
    {
        internal void DeleteNow(int slotIndex) => DeleteSlotNow(slotIndex);

        /// <summary>LeavePageOfMissingController, which MainWindow runs once
        /// its sidebar's controllers changed (MainWindow.xaml.cs
        /// 3917-3921).</summary>
        internal void LeaveGonePage() => LeavePageOfMissingController();
    }

    internal sealed partial class MainWindowProfiles
    {
        internal void DeleteListed(ProfileListItem selected) => DeleteListedProfile(selected);

        internal string Add(Services.ProfileData profile, bool applyAfter) => AddWorkshopProfile(profile, applyAfter);
    }
}
