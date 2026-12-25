// The Settings page's Record a Problem, Save a Snapshot and Keep the Last 60
// Seconds on the box, and Read Your Recording, the review a finished
// recording opens in. PadForge's own lines run them (lines.json
// MainWindow.ProblemRecording.cs, MainWindow.RecorderAsk.cs,
// SettingsPage.ProblemRecording.cs and RecordingWaitingCard.Clicks.cs). This
// file holds what the box has in place of PadForge's views: the review the
// page shows, Home with its waiting recording card, the window's IsActive,
// and the page's ways into the handlers (PageRoot.Settings.cs).
using System.Windows;
using PadForge.Common.Recording;

namespace PadForge.ViewModels
{
    public partial class MainViewModel
    {
        RecordingReviewModel _recordingReview;

        /// <summary>Read Your Recording as the page shows it: the review
        /// MainWindow puts in its RecordingReviewView over the page area
        /// (MainWindow.ProblemRecording.cs 348), or null while none is
        /// open (342).</summary>
        public RecordingReviewModel RecordingReview
        {
            get => _recordingReview;
            internal set => SetProperty(ref _recordingReview, value);
        }
    }
}

namespace PadForge.Views
{
    public partial class SettingsPage
    {
        /// <summary>Start or Stop Recording (SettingsPage.xaml 1948-1957).</summary>
        internal void RecordProblem() => RecordProblem_Click(this, new RoutedEventArgs());

        /// <summary>Save a Snapshot (SettingsPage.xaml 1961-1973).</summary>
        internal void SaveDiagSnapshot() => SaveDiagSnapshot_Click(this, new RoutedEventArgs());

        /// <summary>Save the Last 60 Seconds (SettingsPage.xaml 2076-2093),
        /// shown while Keep the Last 60 Seconds is on.</summary>
        internal void SaveLastMinute() => SaveLastMinute_Click(this, new RoutedEventArgs());
    }

    /// <summary>HomePage.xaml, Home, a view. The box makes one with no view,
    /// for its waiting recording card (835), whose Review and Delete
    /// MainWindow takes (MainWindow.ProblemRecording.cs 104-109). The page
    /// draws Home.</summary>
    public partial class HomePage
    {
        internal readonly RecordingWaitingCard RecordingWaitingCard = new();
    }

    public partial class RecordingWaitingCard
    {
        /// <summary>The card's Review (RecordingWaitingCard.xaml.cs 21-24).</summary>
        internal void Review() => RecordingReview_Click(this, new RoutedEventArgs());

        /// <summary>The card's Delete (RecordingWaitingCard.xaml.cs 26-29).</summary>
        internal void Delete() => RecordingDelete_Click(this, new RoutedEventArgs());
    }
}

namespace PadForge
{
    internal sealed partial class MainWindowServices
    {
        /// <summary>MainWindow's Home page, x:Name HomePageView (MainWindow.xaml
        /// 453). The box has no view: its Home carries the waiting recording
        /// card, whose clicks the page's calls run, with the Dashboard view
        /// model as its DataContext, as MainWindow.xaml.cs 346 sets Home's
        /// (MainWindow.Services.cs).</summary>
        internal readonly PadForge.Views.HomePage HomePageView = new();

        /// <summary>MainWindow's IsActive, which the recorder's buttons read
        /// (MainWindow.ProblemRecording.cs 142-146): the user is at the page
        /// while the window is in front, so a stop is the user's and its
        /// review opens. A press while the window is behind is a program's,
        /// through Automation's catalog. The box's catalog presses no button of
        /// a page (BoxAssistantCatalog.cs), and every press comes from a page
        /// the user has open, so the user is there.</summary>
        private bool IsActive => true;

        /// <summary>The review's X and its frame's close, which MainWindow
        /// takes (MainWindow.ProblemRecording.cs 102-103): the review closes
        /// and the recording keeps waiting on Home.</summary>
        internal void CloseReview() => CloseRecordingReview();
    }
}
