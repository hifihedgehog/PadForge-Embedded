// Custom Formats on the box: the custom telemetry formats, which Game
// Telemetry's Games PadForge Does Not Know opens (lines.json
// ExtrasPage.GameTelemetryFormats.cs) and which runs by its own lines
// (lines.json CustomTelemetryFormatsDialog.Values.cs). The page shows the
// dialog. This file holds the dialog the Extras page has open, which the
// page reads, what the dialog's controls hold as the page reads and sets
// them, the page's ways into its handlers, and the step that opens it. The
// formats and their fields are PadForge's TelemetryFormatEdit and
// TelemetryFieldEdit (CustomTelemetryFormatEditor.cs), whose members the
// page sets as the XAML binds them.
using System;
using System.Collections;
using System.Collections.Generic;
using System.ComponentModel;
using System.Linq;
using System.Windows;
using PadForge.ViewModels;

namespace PadForge.ViewModels
{
    public partial class DashboardViewModel
    {
        Views.CustomTelemetryFormatsDialog _customTelemetryFormatsDialog;

        /// <summary>The custom telemetry formats dialog the Extras page has
        /// open, which the page shows, or null while none is open. PadForge's
        /// Extras page shows it with ShowDialog (ExtrasPage.xaml.cs
        /// 210).</summary>
        public Views.CustomTelemetryFormatsDialog CustomTelemetryFormatsDialog
        {
            get => _customTelemetryFormatsDialog;
            internal set => SetProperty(ref _customTelemetryFormatsDialog, value);
        }
    }
}

namespace PadForge.Views
{
    public partial class ExtrasPage
    {
        /// <summary>ShowDialog for the custom telemetry formats (186), and the
        /// line after it (187), which keeps the list the user saved when the
        /// dialog closes with true. The page shows the dialog. Its Closed runs
        /// as in WPF, where the close raises Closed before ShowDialog returns
        /// (Window.cs 4391-4395 and 4560). WPF's ShowDialog turns off the
        /// program's other windows, so a second cannot open while one is
        /// up.</summary>
        void ShowTelemetryFormatsDialog(CustomTelemetryFormatsDialog dialog, Action saved)
        {
            var vm = (ViewModels.DashboardViewModel)DataContext;
            if (vm.CustomTelemetryFormatsDialog != null) return;
            dialog.Closed += (_, _) =>
            {
                dialog.Shut = true;
                if (ReferenceEquals(vm.CustomTelemetryFormatsDialog, dialog)) vm.CustomTelemetryFormatsDialog = null;
                if (dialog.DialogResult == true) saved();
            };
            dialog.ShowAsDialog();
            dialog.Heard();
            vm.CustomTelemetryFormatsDialog = dialog;
        }

        /// <summary>Game Telemetry's custom formats button (ExtrasPage.xaml
        /// 1575-1577), a page call.</summary>
        internal void GameTelemetryFormats() => GameTelemetryFormatsButton_Click(this, new RoutedEventArgs());
    }

    public partial class CustomTelemetryFormatsDialog : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The members the page reads, which
        /// PageRoot.TelemetryFormats.cs gives the channel as the dialog's only
        /// members.</summary>
        internal static readonly string[] PageMembers =
        {
            "FormatListItems", "FormatListSelectedIndex", "EditorPanelDataContext", "EditorScrollVisible",
            "DuplicateFormatButtonIsEnabled", "DeleteFormatButtonIsEnabled", "FormatMoreIsExpanded", "ProblemTextText",
        };

        static readonly System.Reflection.PropertyInfo[] PageProps =
            PageMembers.Select(n => typeof(CustomTelemetryFormatsDialog).GetProperty(n)).ToArray();

        // What each member read when the page last heard it, a list as a copy
        // of its items. Null until the dialog is published.
        object[] _heard;

        static object Copy(object v) => v is IEnumerable e && v is not string ? e.Cast<object>().ToList() : v;

        static bool Same(object was, object now) =>
            was is List<object> items && now is IEnumerable e && now is not string
                ? items.SequenceEqual(e.Cast<object>())
                : Equals(was, now);

        /// <summary>Takes what each member reads as the page is about to read
        /// the dialog whole.</summary>
        internal void Heard() => _heard = PageProps.Select(p => Copy(p.GetValue(this))).ToArray();

        /// <summary>Tells the page which of what the dialog's controls hold
        /// changed. It runs after each of the page's calls and sets on the
        /// dialog. It raises each member whose value differs from what the
        /// page last heard, as WPF sets a binding's target only when the
        /// value differs (DependencyObject.cs 1512, 3375-3387). A list counts
        /// as changed when its items do. Before the dialog is published it
        /// raises every member.</summary>
        internal void Changed()
        {
            if (_heard == null)
            {
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(null));
                return;
            }
            for (int i = 0; i < PageProps.Length; i++)
            {
                var now = PageProps[i].GetValue(this);
                if (Same(_heard[i], now)) continue;
                _heard[i] = Copy(now);
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(PageMembers[i]));
            }
        }

        /// <summary>The formats, FormatList's rows (31), each read by its
        /// Name (84-86).</summary>
        public IEnumerable FormatListItems => FormatList.ItemsSource;

        /// <summary>The picked format's place in the list. The page sets it
        /// when a row is picked, which runs FormatList_SelectionChanged
        /// (57-58).</summary>
        public int FormatListSelectedIndex
        {
            get => FormatList.SelectedIndex;
            set
            {
                if (Shut) return;
                FormatList.SelectedIndex = value;
                Changed();
            }
        }

        /// <summary>The format the editor shows (UpdateEditor, 41), whose
        /// members the page sets as the XAML binds them (108-328).</summary>
        public TelemetryFormatEdit EditorPanelDataContext => EditorPanel.DataContext as TelemetryFormatEdit;

        /// <summary>Whether the editor shows: not while no format is picked
        /// (42).</summary>
        public bool EditorScrollVisible => EditorScroll.Visibility == Visibility.Visible;

        /// <summary>Whether Duplicate and Delete take a click: while a format
        /// is picked (43-44).</summary>
        public bool DuplicateFormatButtonIsEnabled => DuplicateFormatButton.IsEnabled;
        public bool DeleteFormatButtonIsEnabled => DeleteFormatButton.IsEnabled;

        /// <summary>Whether More is open. It opens by itself for a format that
        /// uses what it holds (47), and the page sets it as the user opens and
        /// closes it.</summary>
        public bool FormatMoreIsExpanded
        {
            get => FormatMore.IsExpanded;
            set
            {
                if (Shut) return;
                FormatMore.IsExpanded = value;
                Changed();
            }
        }

        /// <summary>The first problem that stops a save, at the foot's start
        /// (54-55).</summary>
        public string ProblemTextText => ProblemText.Text;

        /// <summary>Whether the dialog has closed. A call that reaches it
        /// after does nothing, as a closed window takes no click.</summary>
        internal bool Shut;

        /// <summary>Whether a field is one of the picked format's rows, as
        /// only those take a click.</summary>
        internal bool Lists(TelemetryFieldEdit field) => field != null && Selected?.Fields.Contains(field) == true;

        /// <summary>Whether an object is one the dialog edits: one of its
        /// formats or one of their fields. The page sets their members while
        /// the dialog is open (PageRoot.Profiles.cs, Refuses).</summary>
        internal bool Edits(object target) =>
            target is TelemetryFormatEdit f ? _formats.Contains(f)
            : target is TelemetryFieldEdit field && _formats.Any(x => x.Fields.Contains(field));

        /// <summary>Add (92-95).</summary>
        internal void PressAddFormat()
        {
            if (Shut) return;
            AddFormatButton_Click(null, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Duplicate (96-98), which takes no click while no format
        /// is picked (43).</summary>
        internal void PressDuplicateFormat()
        {
            if (Shut || !DuplicateFormatButton.IsEnabled) return;
            DuplicateFormatButton_Click(null, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Delete (99-101), which takes no click while no format is
        /// picked (44).</summary>
        internal void PressDeleteFormat()
        {
            if (Shut || !DeleteFormatButton.IsEnabled) return;
            DeleteFormatButton_Click(null, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Add Field (269-280).</summary>
        internal void PressAddField()
        {
            if (Shut) return;
            AddFieldButton_Click(null, new RoutedEventArgs());
            Changed();
        }

        /// <summary>A field row's remove (253-260), whose DataContext is its
        /// field.</summary>
        internal void PressRemoveField(TelemetryFieldEdit field)
        {
            if (Shut || !Lists(field)) return;
            RemoveFieldButton_Click(new FrameworkElement { DataContext = field }, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Save, and Enter, since Save is IsDefault (58-59).</summary>
        internal void PressSave()
        {
            if (Shut) return;
            SaveButton_Click(SaveButton, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Cancel, and Escape, since Cancel is IsCancel (56-57). Its
        /// handler closes the dialog with false, and the cancel WPF runs after
        /// the click finds it closed already (Button.cs 247-276, Window.cs
        /// 3577-3583).</summary>
        internal void PressCancel()
        {
            if (Shut) return;
            CancelButton_Click(null, new RoutedEventArgs());
        }
    }
}
