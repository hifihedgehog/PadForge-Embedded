// The macro editor's Show Dreamcast Screen and Show Keyboard Screen steps
// (PadPage.xaml 14901-14940 and 15036-15076 at b09a9a31c). Add Picture... runs PadForge's
// handlers (lines.json PadPage.PictureSteps.cs), whose file dialog answers
// with the files the page posted (Transfers.cs, ArmOpen). A picture's button
// removes it: PadForge's handler finds the picture's index in its list
// (2887-2899 and 2928-2941), which the page knows, and runs the action's
// remove with it, which this file runs. The page draws the pictures from
// the action's DreamcastFrames and ScreenFrames.
using System.Windows;
using PadForge.ViewModels;

namespace PadForge.ViewModels
{
    public partial class PadViewModel
    {
        /// <summary>The pad page whose lines run the picture steps' buttons
        /// for this pad, made when the pad is first listed
        /// (SelectedDeviceCaps.cs).</summary>
        internal Views.PadPage PictureStepsPage => _deviceFactsPage;
    }
}

namespace PadForge.Views
{
    public partial class PadPage
    {
        /// <summary>Show Dreamcast Screen's Add Picture... (14905-14907),
        /// whose DataContext is the step, as the step's card is its
        /// DataTemplate's.</summary>
        internal void AddDreamcastFrame(MacroAction step)
            => AddDreamcastFrame_Click(new FrameworkElement { DataContext = step }, new RoutedEventArgs());

        /// <summary>Show Keyboard Screen's Add Picture... (15040-15042).</summary>
        internal void AddKeyboardScreenFrame(MacroAction step)
            => AddKeyboardScreenFrame_Click(new FrameworkElement { DataContext = step }, new RoutedEventArgs());

        /// <summary>A Show Dreamcast Screen picture's button (14918-14922):
        /// RemoveDreamcastFrame_Click's last line (2898) with the index of
        /// the picture the page's list holds.</summary>
        internal static void RemoveDreamcastFrame(MacroAction step, int index) => step.RemoveDreamcastFrame(index);

        /// <summary>A Show Keyboard Screen picture's button (15053-15057):
        /// RemoveKeyboardScreenFrame_Click's last line (2940).</summary>
        internal static void RemoveKeyboardScreenFrame(MacroAction step, int index) => step.RemoveScreenFrame(index);
    }
}
