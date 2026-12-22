// About's Documentation, GitHub, Release Notes and Check for Updates
// (AboutPage.xaml 104-117) on the box. Documentation and GitHub run the
// page's own handlers (lines.json AboutPage.Links.cs). Release Notes and
// Check for Updates are the Settings view model's commands, which the page
// runs as the Updates card's buttons do, and which PadForge's update
// controller hears (UpdateController.cs 133-143).
using BoxModel.Channel;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel
{
    public sealed partial class PageRoot
    {
        /// <summary>The About page for the Settings view model, its
        /// DataContext (AboutPage.xaml.cs 18-19), made once for the
        /// root.</summary>
        AboutPage _aboutPage;

        partial void ConfigureAbout(GraphWriter gw)
        {
            _aboutPage ??= new AboutPage { DataContext = _main.Settings };
            // Documentation (105-107) and GitHub (108-110), Documentation_Click
            // and GitHub_Click (AboutPage.xaml.cs 82-84), whose address goes
            // to the page that pressed the button (PageOpen). No arg.
            Add(gw, typeof(SettingsViewModel), "Documentation_Click", (_, _, _) => _aboutPage.DocumentationClick());
            Add(gw, typeof(SettingsViewModel), "GitHub_Click", (_, _, _) => _aboutPage.GitHubClick());
        }
    }

    /// <summary>An address PadForge opens in the PC's browser, handed to the
    /// page whose call opened it as { "op": "open", "url" }, and that page
    /// opens it. Outside a page's call, and for no address, nothing goes
    /// out.</summary>
    internal static class PageOpen
    {
        internal static void Open(string url)
        {
            if (string.IsNullOrEmpty(url)) return;
            Connection.Current?.Tell("open", w => w.WriteString("url", url));
        }
    }
}

namespace PadForge.Views
{
    public partial class AboutPage
    {
        /// <summary>Documentation (AboutPage.xaml 105-107).</summary>
        internal void DocumentationClick() => Documentation_Click(this, new System.Windows.RoutedEventArgs());

        /// <summary>GitHub (AboutPage.xaml 108-110).</summary>
        internal void GitHubClick() => GitHub_Click(this, new System.Windows.RoutedEventArgs());
    }
}
