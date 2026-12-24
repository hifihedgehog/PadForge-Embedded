// WPF's selectors, text box, file dialogs, keyboard state, container visual and render
// tier, as far as PadForge's code on the box names them. The box shows no
// control and opens no dialog.
namespace System.Windows.Controls.Primitives
{
    /// <summary>WPF's Selector (PresentationFramework/System/Windows/
    /// Controls/Primitives/Selector.cs, dotnet/wpf, MIT) as far as one
    /// selection goes. SelectedIndex, SelectedItem and SelectedValue name the
    /// same item, and setting one sets the others (OnSelectedIndexChanged
    /// 329-339, OnSelectedItemChanged 383-391, UpdatePublicSelectionProperties
    /// 1690-1761). An index past the items, or an item the list does not
    /// hold, is refused and the selection stays (CoerceSelectedIndex 346-355,
    /// CoerceSelectedItem 393-407). An index under -1 throws, as
    /// ValidateSelectedIndex (341-344) makes WPF do. The items are
    /// ItemsSource's when it is set, as ItemsControl's Items then are, and
    /// Items' when it is not. A change of the selected item raises
    /// SelectionChanged once the three properties hold it
    /// (InvokeSelectionChanged 1764-1771).</summary>
    [BoxModel.WpfShim]
    public class Selector : ItemsControl
    {
        int _selectedIndex = -1;
        object _selectedItem;
        object _selectedValue;
        string _selectedValuePath = string.Empty;
        // SelectedValue holds a value set before any item was listed, and
        // selects by it when items come (SelectedValueWaitsForItems,
        // SelectItemWithValue 535-540 and 548-554, OnItemsChanged 1133-1136).
        bool _valueWaitsForItems;
        // A selection made by SelectedValue keeps the value as set
        // (SelectedValueDrivesSelection, 1739-1752).
        bool _valueDrivesSelection;

        public Selector()
        {
            Items.CollectionChanged += (_, _) =>
            {
                if (ItemsSource == null) OnItemsReset();
            };
        }

        /// <summary>WPF's SelectionChanged, raised after the selection's
        /// properties hold the new item.</summary>
        public event SelectionChangedEventHandler SelectionChanged;

        protected virtual void OnSelectionChanged(SelectionChangedEventArgs e) => SelectionChanged?.Invoke(this, e);

        System.Collections.Generic.List<object> Listed()
        {
            var list = new System.Collections.Generic.List<object>();
            if (ItemsSource != null)
                foreach (var item in ItemsSource) list.Add(item);
            else
                list.AddRange(Items);
            return list;
        }

        public int SelectedIndex
        {
            get => _selectedIndex;
            set
            {
                if (value < -1)
                    throw new System.ArgumentException("'" + value + "' is not a valid value for property 'SelectedIndex'.");
                var items = Listed();
                if (value >= items.Count) return;
                Select(value < 0 ? null : items[value], value);
            }
        }

        public object SelectedItem
        {
            get => _selectedItem;
            set
            {
                if (value == null)
                {
                    Select(null, -1);
                    return;
                }
                // An item the selector does not list is refused, and the
                // selection stays (CoerceSelectedItem 393-408).
                int at = Listed().IndexOf(value);
                if (at < 0) return;
                Select(value, at);
            }
        }

        /// <summary>The path read on the selected item for SelectedValue, a
        /// property name. Empty: the item is its own value. A new path reads
        /// the value again (OnSelectedValuePathChanged 695-712).</summary>
        public string SelectedValuePath
        {
            get => _selectedValuePath;
            set
            {
                _selectedValuePath = value ?? string.Empty;
                if (!_valueWaitsForItems) _selectedValue = _selectedItem == null ? null : ValueOf(_selectedItem);
            }
        }

        /// <summary>The selected item's value at SelectedValuePath. Setting
        /// it selects the first item whose value equals it (FindItemWithValue
        /// 559-614, VerifyEqual 616-630). A value no item holds clears the
        /// selection and reads null (CoerceSelectedValue 644-668). With no
        /// items, the value is kept and selects when items come. The box's
        /// paths name string and number properties, so Object.Equals decides
        /// without VerifyEqual's type conversion.</summary>
        public object SelectedValue
        {
            get => _selectedValue;
            set
            {
                var items = Listed();
                if (items.Count == 0)
                {
                    _selectedValue = value;
                    _valueWaitsForItems = true;
                    return;
                }
                int at = -1;
                for (int i = 0; i < items.Count; i++)
                    if (Equals(value, ValueOf(items[i]))) { at = i; break; }
                _valueDrivesSelection = true;
                try
                {
                    _selectedValue = at < 0 ? null : value;
                    Select(at < 0 ? null : items[at], at);
                }
                finally
                {
                    _valueDrivesSelection = false;
                }
            }
        }

        /// <summary>The value of item at SelectedValuePath: the item itself
        /// with no path, else what a binding with that path reads from the
        /// item (PrepareItemValueBinding 720-765, the box's BindingPath).</summary>
        object ValueOf(object item)
        {
            if (item == null || string.IsNullOrEmpty(_selectedValuePath)) return item;
            return System.Windows.Data.BindingPath.TryRead(item, _selectedValuePath, out var value) ? value : null;
        }

        /// <summary>One selection change: the index, the item and the value
        /// take the new item, then SelectionChanged runs when the item or
        /// its index moved (SelectionChange.End and
        /// UpdatePublicSelectionProperties 1690-1761).</summary>
        void Select(object item, int index)
        {
            object old = _selectedItem;
            int oldIndex = _selectedIndex;
            _selectedItem = item;
            _selectedIndex = item == null ? -1 : index;
            if (item != null) _valueWaitsForItems = false;
            if (!_valueDrivesSelection && !_valueWaitsForItems) _selectedValue = item == null ? null : ValueOf(item);
            if (Equals(old, item) && oldIndex == _selectedIndex) return;
            var removed = new System.Collections.Generic.List<object>();
            var added = new System.Collections.Generic.List<object>();
            if (old != null) removed.Add(old);
            if (item != null) added.Add(item);
            OnSelectionChanged(new SelectionChangedEventArgs(null, removed, added) { Source = this });
        }

        /// <summary>For ListBox's SelectedItems: the first selected item
        /// takes the selection's properties, and the list raises one change
        /// for the whole set.</summary>
        internal void TakeFirstSelected(object item)
        {
            int at = item == null ? -1 : Listed().IndexOf(item);
            _selectedItem = at < 0 ? null : item;
            _selectedIndex = at;
            if (_selectedItem != null) _valueWaitsForItems = false;
            if (!_valueWaitsForItems) _selectedValue = _selectedItem == null ? null : ValueOf(_selectedItem);
        }

        protected override void OnItemsSourceChanged(System.Collections.IEnumerable oldValue, System.Collections.IEnumerable newValue)
        {
            base.OnItemsSourceChanged(oldValue, newValue);
            OnItemsReset();
        }

        protected override void OnSourceItemsChanged() => OnItemsReset();

        /// <summary>A new list of items, or a change in the one there is: the
        /// selected item stays when the new items hold it, at its new index,
        /// and is dropped when they do not (OnItemsChanged's Reset,
        /// 1191-1215, LocateSelectedItems with deselectMissingItems). A value
        /// that waits for items selects by it (1133-1136).</summary>
        void OnItemsReset()
        {
            var items = Listed();
            if (_valueWaitsForItems && items.Count > 0)
            {
                SelectedValue = _selectedValue;
                return;
            }
            if (_selectedItem == null) return;
            int at = items.IndexOf(_selectedItem);
            if (at < 0) Select(null, -1);
            else _selectedIndex = at;
        }
    }

    [BoxModel.WpfShim]
    public abstract class MultiSelector : Selector { }
}

namespace System.Windows.Controls
{
    /// <summary>An item a ListBox holds (PresentationFramework/System/
    /// Windows/Controls/ListBoxItem.cs 24, dotnet/wpf, MIT), as far as its
    /// content goes.</summary>
    [BoxModel.WpfShim]
    public class ListBoxItem : ContentControl { }

    /// <summary>An item a ComboBox holds, a ListBoxItem (ComboBoxItem.cs 18).</summary>
    [BoxModel.WpfShim]
    public class ComboBoxItem : ListBoxItem { }

    [BoxModel.WpfShim]
    public class ComboBox : Primitives.Selector
    {
        public string Text { get; set; } = string.Empty;
    }

    /// <summary>WPF's TextBox (PresentationFramework/System/Windows/
    /// Controls/TextBox.cs, dotnet/wpf, MIT) as far as its text goes: Text,
    /// empty until set and never null (TextProperty 653-666, Text 673-677,
    /// CoerceText 1916-1924). A change of Text raises TextChanged before the
    /// set returns, as WPF's does: the property's callback puts the new text
    /// in the box's content (OnTextPropertyChanged 1545-1570 and 1573-1669),
    /// and the content's change raises the event (Primitives/TextBoxBase.cs,
    /// OnTextContainerChanged 1349-1397 and OnTextChanged 1000-1003). A set
    /// to the text the box holds changes nothing and raises nothing. The page
    /// draws the caret and the selection, so SelectAll
    /// (Primitives/TextBoxBase.cs 150) has nothing to select on the
    /// box.</summary>
    [BoxModel.WpfShim]
    public class TextBox : Control
    {
        public static readonly DependencyProperty TextProperty =
            DependencyProperty.Register("Text", typeof(string), typeof(TextBox),
                new FrameworkPropertyMetadata(string.Empty, FrameworkPropertyMetadataOptions.BindsTwoWayByDefault, OnTextPropertyChanged, CoerceText));

        public string Text
        {
            get => (string)GetValue(TextProperty);
            set => SetValue(TextProperty, value);
        }

        /// <summary>WPF's TextChanged (Primitives/TextBoxBase.cs 901-925).</summary>
        public event TextChangedEventHandler TextChanged;

        public void SelectAll() { }

        /// <summary>WPF's Clear (TextBox.cs 184), which empties the text
        /// and so raises TextChanged.</summary>
        public void Clear() => Text = string.Empty;

        /// <summary>WPF's MaxLength (TextBox.cs 720-738): the most
        /// characters the user may type, 0 for no limit, which the page's box
        /// keeps to. A set of Text is not held to it, as in WPF.</summary>
        public int MaxLength { get; set; }

        static object CoerceText(DependencyObject d, object value) => value ?? string.Empty;

        static void OnTextPropertyChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
        {
            var box = (TextBox)d;
            box.TextChanged?.Invoke(box, new TextChangedEventArgs { Source = box });
        }
    }

    /// <summary>WPF's TextChangedEventArgs (PresentationFramework/System/
    /// Windows/Controls/TextChangedEventArgs.cs 60, dotnet/wpf, MIT). The
    /// handlers on the box read none of its undo action or changes.</summary>
    [BoxModel.WpfShim]
    public class TextChangedEventArgs : RoutedEventArgs { }

    [BoxModel.WpfShim]
    public delegate void TextChangedEventHandler(object sender, TextChangedEventArgs e);

    /// <summary>WPF's ListBox, a Selector (PresentationFramework/System/
    /// Windows/Controls/ListBox.cs 24, dotnet/wpf, MIT), as far as its
    /// selection goes. SelectionMode is Single unless set
    /// (SelectionModeProperty 104-110). SelectedItems holds every selected
    /// item, and adding one selects it (SelectedItems 148-156,
    /// OnSelectedItemsCollectionChanged in MultiSelector's pattern):
    /// SelectedItem then names the first, and SelectionChanged runs for
    /// each change of the set.</summary>
    [BoxModel.WpfShim]
    public class ListBox : Primitives.Selector
    {
        bool _syncing;

        public ListBox()
        {
            SelectedItems.CollectionChanged += (_, e) =>
            {
                if (_syncing) return;
                _syncing = true;
                try
                {
                    TakeFirstSelected(SelectedItems.Count > 0 ? SelectedItems[0] : null);
                    OnSelectionChanged(new SelectionChangedEventArgs(null,
                        (System.Collections.IList)e.OldItems ?? new System.Collections.Generic.List<object>(),
                        (System.Collections.IList)e.NewItems ?? new System.Collections.Generic.List<object>()) { Source = this });
                }
                finally
                {
                    _syncing = false;
                }
            };
            // SelectedItem set from outside the set selects that item alone
            // (SelectJustThisItem).
            SelectionChanged += (_, _) =>
            {
                if (_syncing) return;
                _syncing = true;
                try
                {
                    SelectedItems.Clear();
                    if (SelectedItem != null) SelectedItems.Add(SelectedItem);
                }
                finally
                {
                    _syncing = false;
                }
            };
        }

        public SelectionMode SelectionMode { get; set; } = SelectionMode.Single;

        public System.Collections.ObjectModel.ObservableCollection<object> SelectedItems { get; } = new();

        /// <summary>WPF's ScrollIntoView (ListBox.cs 118-129), which scrolls
        /// the list until the item shows. The page draws the list and scrolls
        /// it to its selected row, so the box has nothing to scroll.</summary>
        public void ScrollIntoView(object item) { }
    }

    /// <summary>WPF's SelectionMode (PresentationFramework/System/Windows/
    /// Controls/SelectionMode.cs).</summary>
    [BoxModel.WpfShim]
    public enum SelectionMode { Single, Multiple, Extended }

    /// <summary>WPF's SelectionChangedEventArgs (PresentationFramework/
    /// System/Windows/Controls/SelectionChangedEventArgs.cs): the items
    /// the change took out and the items it put in.</summary>
    [BoxModel.WpfShim]
    public class SelectionChangedEventArgs : RoutedEventArgs
    {
        public SelectionChangedEventArgs(RoutedEvent id, System.Collections.IList removedItems, System.Collections.IList addedItems)
        {
            RemovedItems = removedItems ?? throw new System.ArgumentNullException(nameof(removedItems));
            AddedItems = addedItems ?? throw new System.ArgumentNullException(nameof(addedItems));
        }

        public System.Collections.IList RemovedItems { get; }
        public System.Collections.IList AddedItems { get; }
    }

    [BoxModel.WpfShim]
    public delegate void SelectionChangedEventHandler(object sender, SelectionChangedEventArgs e);

    /// <summary>WPF's CheckBox, a ToggleButton (PresentationFramework/
    /// System/Windows/Controls/CheckBox.cs 27).</summary>
    [BoxModel.WpfShim]
    public class CheckBox : Primitives.ToggleButton { }

    /// <summary>WPF's PasswordBox, a Control whose Password is its text
    /// (PresentationFramework/System/Windows/Controls/PasswordBox.cs 25 and
    /// 146), as far as the lines that read and set it go. The page sends
    /// what was typed with the dialog's call that reads it, so the text
    /// never goes back to the page (RemoteLinkPassword.cs).</summary>
    [BoxModel.WpfShim]
    public sealed class PasswordBox : Control
    {
        public string Password { get; set; } = "";

        /// <summary>Runs when PadForge's lines focus the box, so the dialog
        /// can tell the page which box to focus, since the page holds the
        /// keyboard (RemoteLinkPassword.cs).</summary>
        internal System.Action Focusing;

        /// <summary>WPF's Focus (PresentationCore/System/Windows/UIElement.cs
        /// 2585): the box has no keyboard of its own, so the focus goes to
        /// the page's box and this answers false, as the shim's base
        /// does.</summary>
        public new bool Focus()
        {
            Focusing?.Invoke();
            return false;
        }
    }

    /// <summary>WPF's Slider, a RangeBase (PresentationFramework/System/
    /// Windows/Controls/Slider.cs), with Slider's own default range of 0 to
    /// 10 (Slider.cs 55-57) and tick spacing of 1 (488).</summary>
    [BoxModel.WpfShim]
    public class Slider : Primitives.RangeBase
    {
        public Slider() => Maximum = 10.0;

        public double TickFrequency { get; set; } = 1.0;
        public bool IsSnapToTickEnabled { get; set; }
    }

    /// <summary>WPF's Image (PresentationFramework/System/Windows/Controls/
    /// Image.cs) as far as what it shows goes.</summary>
    [BoxModel.WpfShim]
    public class Image : FrameworkElement
    {
        public System.Windows.Media.ImageSource Source { get; set; }

        /// <summary>WPF's Stretch (Image.cs 80-84 and 127-128), Viewbox's
        /// property, whose default is Uniform (Viewbox.cs 97).</summary>
        public System.Windows.Media.Stretch Stretch { get; set; } = System.Windows.Media.Stretch.Uniform;
    }

    /// <summary>WPF's ProgressBar (PresentationFramework/System/Windows/
    /// Controls/ProgressBar.cs) as far as its range goes: a RangeBase whose
    /// Maximum is 100 unless set (40).</summary>
    [BoxModel.WpfShim]
    public class ProgressBar : Primitives.RangeBase
    {
        public ProgressBar() => Maximum = 100.0;
    }

    [BoxModel.WpfShim]
    public class DataGrid : Primitives.MultiSelector { }

    [BoxModel.WpfShim]
    public class DataGridRow : Control { }
}

namespace System.Windows.Media
{
    [BoxModel.WpfShim]
    public sealed class VisualCollection : System.Collections.ObjectModel.Collection<Visual> { }

    [BoxModel.WpfShim]
    public class ContainerVisual : Visual
    {
        public VisualCollection Children { get; } = new();
    }

    /// <summary>The rendering tier is in the high word of Tier. The box has
    /// no WPF renderer, so it reports tier 0, which WPF gives a computer that
    /// draws in software.</summary>
    [BoxModel.WpfShim]
    public static class RenderCapability
    {
        public static int Tier => 0;
    }
}

namespace System.Windows.Input
{
    /// <summary>WPF reads a key's state from Windows (GetKeyState). The box
    /// has no Windows keyboard, so no key reads as toggled.</summary>
    [BoxModel.WpfShim]
    public static class Keyboard
    {
        public static bool IsKeyToggled(Key key) => false;

        /// <summary>No element on the box takes keyboard focus
        /// (UIElement.Focus gives false), so none holds it (PresentationCore/
        /// System/Windows/Input/Keyboard.cs 269-275).</summary>
        public static IInputElement FocusedElement => null;

        /// <summary>WPF's Focus (Keyboard.cs 291-294), which answers the
        /// element that holds the focus after the move (KeyboardDevice.cs
        /// 110-136, 135). No element on the box takes it, so the answer is
        /// FocusedElement's null.</summary>
        public static IInputElement Focus(IInputElement element) => FocusedElement;
    }

    /// <summary>A key's event (PresentationCore/System/Windows/Input/
    /// KeyEventArgs.cs 10, dotnet/wpf, MIT) as far as its key goes (Key,
    /// 59). The page sends the key it took.</summary>
    [BoxModel.WpfShim]
    public class KeyEventArgs : RoutedEventArgs
    {
        public KeyEventArgs(Key key) => Key = key;

        public Key Key { get; }
    }
}

namespace Microsoft.Win32
{
    /// <summary>A file dialog. The box has no desktop to show one on, so
    /// ShowDialog answers as a dialog the user canceled, except a save
    /// dialog inside a page's call that asks for the file, which answers
    /// Save with a path of the box's own, and an open dialog inside a call
    /// that names a file the page sent, which answers Open with that file
    /// (Transfers.cs). The defaults are WPF's.</summary>
    [BoxModel.WpfShim]
    public abstract class FileDialog
    {
        public string Title { get; set; } = string.Empty;
        public string Filter { get; set; } = string.Empty;
        public string FileName { get; set; } = string.Empty;
        /// <summary>Every file picked: the files an armed open names, else
        /// FileName alone, or none while it is empty (wpf FileDialog.cs,
        /// FileNames).</summary>
        public string[] FileNames => _fileNames ?? (string.IsNullOrEmpty(FileName) ? System.Array.Empty<string>() : new[] { FileName });
        string[] _fileNames;
        internal void SetFileNames(string[] names) => _fileNames = names;
        public string DefaultExt { get; set; } = string.Empty;
        public bool AddExtension { get; set; } = true;
        public bool CheckFileExists { get; set; }
        string _initialDirectory;
        public string InitialDirectory { get => _initialDirectory ?? string.Empty; set => _initialDirectory = value; }
        public bool? ShowDialog() => this is SaveFileDialog ? BoxModel.Transfers.AnswerSave(this) : BoxModel.Transfers.AnswerOpen(this);
        public bool? ShowDialog(System.Windows.Window owner) => ShowDialog();

        /// <summary>WPF's CustomPlaces (CommonItemDialog.cs 250 and 550),
        /// the folders the PC's file picker lists as places. The page's
        /// picker lists none of them.</summary>
        public System.Collections.Generic.IList<FileDialogCustomPlace> CustomPlaces { get; set; } = new System.Collections.Generic.List<FileDialogCustomPlace>();
    }

    /// <summary>WPF's FileDialogCustomPlace (PresentationFramework/Microsoft/
    /// Win32/FileDialogCustomPlace.cs 9, 26-32, dotnet/wpf at 3cff265, MIT)
    /// for a folder given by its path.</summary>
    [BoxModel.WpfShim]
    public sealed class FileDialogCustomPlace
    {
        public FileDialogCustomPlace(string path) => Path = path ?? "";
        public string Path { get; private set; }
    }

    [BoxModel.WpfShim]
    public sealed class OpenFileDialog : FileDialog
    {
        public OpenFileDialog() => CheckFileExists = true;
        public bool Multiselect { get; set; }
    }

    [BoxModel.WpfShim]
    public sealed class SaveFileDialog : FileDialog
    {
        public bool OverwritePrompt { get; set; } = true;
    }
}

namespace System.Windows
{
    /// <summary>WPF's RoutedPropertyChangedEventHandler (PresentationCore/
    /// System/Windows/RoutedPropertyChangedEventArgs.cs, dotnet/wpf, MIT), the
    /// handler of the args WpfShims.cs holds.</summary>
    [BoxModel.WpfShim]
    public delegate void RoutedPropertyChangedEventHandler<T>(object sender, RoutedPropertyChangedEventArgs<T> e);
}

namespace System.Windows.Controls.Primitives
{
    /// <summary>WPF's RangeBase (PresentationFramework/System/Windows/
    /// Controls/Primitives/RangeBase.cs, dotnet/wpf, MIT). Each property keeps
    /// the value set and reads it through RangeBase's coercions, as WPF
    /// coerces the set value again when the range moves: Maximum is never
    /// under Minimum (CoerceMaximum 125-134), and Value stays inside the
    /// range (ConstrainToRange 187-205). A set that changes the value read
    /// raises ValueChanged (219-240), and a move of the range raises nothing
    /// here. Defaults: 0 to 1 (71 and 120), SmallChange 0.1 (300) and
    /// LargeChange 1 (273).</summary>
    [BoxModel.WpfShim]
    public abstract class RangeBase : Control
    {
        double _maximum = 1.0, _value;

        public double Minimum { get; set; }

        public double Maximum
        {
            get => _maximum < Minimum ? Minimum : _maximum;
            set => _maximum = value;
        }

        public double Value
        {
            get => _value < Minimum ? Minimum : _value > Maximum ? Maximum : _value;
            set
            {
                var old = Value;
                _value = value;
                if (Value != old) ValueChanged?.Invoke(this, new RoutedPropertyChangedEventArgs<double>(old, Value));
            }
        }

        /// <summary>WPF's ValueChanged (50-56).</summary>
        public event RoutedPropertyChangedEventHandler<double> ValueChanged;

        public double SmallChange { get; set; } = 0.1;
        public double LargeChange { get; set; } = 1.0;
    }
}

namespace System.ComponentModel
{
    /// <summary>WPF's DependencyPropertyDescriptor (WindowsBase/System/
    /// ComponentModel/DependencyPropertyDescriptor.cs, dotnet/wpf, MIT) as
    /// far as watching goes. FromProperty refuses a null property or type
    /// (185-188). AddValueChanged and RemoveValueChanged add and remove a
    /// handler that runs each time the property changes on that object
    /// (366 and 371, MS/Internal/ComponentModel/
    /// DependencyObjectPropertyDescriptor.cs 186 and
    /// PropertyChangeTracker.cs 22-29).</summary>
    [BoxModel.WpfShim]
    public sealed class DependencyPropertyDescriptor
    {
        DependencyPropertyDescriptor(System.Windows.DependencyProperty property) => DependencyProperty = property;

        public System.Windows.DependencyProperty DependencyProperty { get; }

        public static DependencyPropertyDescriptor FromProperty(System.Windows.DependencyProperty dependencyProperty, Type targetType)
        {
            ArgumentNullException.ThrowIfNull(dependencyProperty);
            ArgumentNullException.ThrowIfNull(targetType);
            return new DependencyPropertyDescriptor(dependencyProperty);
        }

        public void AddValueChanged(object component, EventHandler handler)
        {
            ArgumentNullException.ThrowIfNull(component);
            ArgumentNullException.ThrowIfNull(handler);
            ((System.Windows.DependencyObject)component).AddWatcher(DependencyProperty, handler);
        }

        public void RemoveValueChanged(object component, EventHandler handler)
        {
            ArgumentNullException.ThrowIfNull(component);
            ArgumentNullException.ThrowIfNull(handler);
            ((System.Windows.DependencyObject)component).RemoveWatcher(DependencyProperty, handler);
        }
    }
}
