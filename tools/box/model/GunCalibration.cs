// A light gun's calibration on the box, the GunCon 2's and a Wii Remote's. The
// Devices page's Calibrate runs PadForge's own handler (lines.json
// DevicesPage.GunCalibration.cs), which runs PadForge's own four-target screen
// (lines.json GunCalibrationScreen.Page.cs): its 15 ms timer reads the gun's
// newest shot, each shot moves it to the next target, and the handler keeps the
// range the four shots fit. PadForge puts a white window on each of the PC's
// monitors. The box has no monitor. The page that asked is shown on one, so it
// draws the one window over that whole screen (web/pages/gun-calibration.js).
// This file holds that window as the page reads it, and the page's ways into it.
using System;
using System.ComponentModel;
using System.Windows;
using System.Windows.Input;
using System.Windows.Threading;
using PadForge.Resources.Strings;

namespace PadForge.ViewModels
{
    public partial class DevicesViewModel
    {
        Views.GunCalibrationSurface _gunCalibrationSurface;

        /// <summary>The calibration screen that is up, which the page that
        /// asked for it draws, or null while none is.</summary>
        public Views.GunCalibrationSurface GunCalibrationSurface
        {
            get => _gunCalibrationSurface;
            internal set => SetProperty(ref _gunCalibrationSurface, value);
        }
    }
}

namespace PadForge.Views
{
    public partial class DevicesPage
    {
        /// <summary>Calibrate (DevicesPage.xaml 2724-2728), a page call.
        /// <paramref name="page"/> is the name the page gave itself. The
        /// screen carries it back, so of the pages that are open only the one
        /// that asked draws it. The handler opens the screen before its first
        /// await, so the screen made while it runs is this page's.</summary>
        internal void GunCalibrate(string page)
        {
            GunCalibrationSurface.Asks = ((ViewModels.DevicesViewModel)DataContext, page);
            try { GunCalibrate_Click(this, new RoutedEventArgs()); }
            finally { GunCalibrationSurface.Asks = default; }
        }
    }

    /// <summary>
    /// GunCalibrationScreen's Surface (GunCalibrationScreen.cs 232-407), its
    /// white window with the target and the text, for the page to draw. It has
    /// what the screen's lines reach: its Window with KeyDown and Closed, and
    /// Show, Update and Close. The page draws the target at U and V of the
    /// screen's width and height, as Draw does (365-398), so it has to fill the
    /// screen, or the shots fit the page's own edges and not the picture's.
    /// </summary>
    public sealed class GunCalibrationSurface : Window, INotifyPropertyChanged
    {
        /// <summary>The members the page reads, which
        /// PageRoot.GunCalibration.cs gives the channel as the window's only
        /// members.</summary>
        internal static readonly string[] PageMembers =
            { "Page", "Title", "Instruction", "Progress", "Message", "CancelText", "U", "V" };

        /// <summary>Whose Calibrate runs now (DevicesPage.GunCalibrate).</summary>
        internal static (ViewModels.DevicesViewModel Devices, string Page) Asks;

        /// <summary>How long the window stays up unseen. PadForge's window and
        /// the program share one PC, and here a network is between them: a page
        /// whose computer sleeps or leaves the network keeps its connection
        /// until TCP gives up, and a gun's pulls would go on being taken for
        /// shots at targets nobody sees. The page says once a second that it
        /// draws the window (Shown), and a window it stops drawing closes as
        /// one the user closed does (145).</summary>
        internal const int UnseenMs = 5000;

        readonly ViewModels.DevicesViewModel _devices;
        readonly DispatcherTimer _seen = new() { Interval = TimeSpan.FromSeconds(1) };
        long _shownAt;

        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The window's keys, of which the screen reads Escape
        /// (140-144).</summary>
        internal event EventHandler<KeyEventArgs> KeyDown;

        internal GunCalibrationSurface(Window owner, string instruction, string cancel)
        {
            (_devices, Page) = Asks;
            Owner = owner;
            Title = Strings.Instance.GunCalibration_Title;
            Instruction = instruction;
            CancelText = cancel;
            _seen.Tick += (_, _) => { if (Environment.TickCount64 - _shownAt >= UnseenMs) Close(); };
        }

        /// <summary>The Surface's window (238), which is this one.</summary>
        internal GunCalibrationSurface Window => this;

        /// <summary>The page that asked for the screen, by the name it gave
        /// itself.</summary>
        public string Page { get; }
        public string Instruction { get; }
        public string CancelText { get; }

        /// <summary>The target's place, as fractions of the screen's width and
        /// height, and the two lines under the instruction, as Update sets
        /// them (339-348).</summary>
        public double U { get; private set; }
        public double V { get; private set; }
        public string Progress { get; private set; } = string.Empty;
        public string Message { get; private set; } = string.Empty;

        /// <summary>Show (321-327). PadForge's window covers the button that
        /// opened it, so no second screen opens over it. Two pages can each ask
        /// for one, and the first closes as the second opens.</summary>
        internal new void Show()
        {
            _devices.GunCalibrationSurface?.Close();
            ShowBeside();
            Shown();
            _seen.Start();
            _devices.GunCalibrationSurface = this;
        }

        internal void Update(double u, double v, string progress, string message)
        {
            (U, V, Progress, Message) = (u, v, progress, message ?? string.Empty);
            foreach (string name in s_updated) PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(name));
        }

        static readonly string[] s_updated = { nameof(U), nameof(V), nameof(Progress), nameof(Message) };

        /// <summary>The page draws the window now.</summary>
        internal void Shown() => _shownAt = Environment.TickCount64;

        /// <summary>Escape on the page, or a full screen the browser left,
        /// which takes the window off the screen.</summary>
        internal void PressEscape() => KeyDown?.Invoke(this, new KeyEventArgs(Key.Escape));

        protected override void OnClosed(EventArgs e)
        {
            _seen.Stop();
            if (ReferenceEquals(_devices.GunCalibrationSurface, this)) _devices.GunCalibrationSurface = null;
            base.OnClosed(e);
        }
    }
}
