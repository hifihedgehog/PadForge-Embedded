// WPF's selectors, text box, file dialogs, keyboard state, container visual and render
// tier, as far as PadForge's code on the box names them. The box shows no
// control and opens no dialog.
namespace System.Windows.Controls.Primitives
{
    /// <summary>WPF's Selector (PresentationFramework/System/Windows/
    /// Controls/Primitives/Selector.cs, dotnet/wpf, MIT) as far as one
    /// selection goes. SelectedIndex and SelectedItem name the same item,
    /// and setting one sets the other (OnSelectedIndexChanged 329-339,
    /// OnSelectedItemChanged 383-391). An index past the items, or an item
    /// the list does not hold, is refused and the selection stays
    /// (CoerceSelectedIndex 346-355, CoerceSelectedItem 393-407). An index
    /// under -1 throws, as ValidateSelectedIndex (341-344) makes WPF do.
    /// The items are ItemsSource's when it is set, as ItemsControl's Items
    /// then are, and Items' when it is not. No SelectionChanged is
    /// raised.</summary>
    [BoxModel.WpfShim]
    public class Selector : ItemsControl
    {
        int _selectedIndex = -1;
        object _selectedItem;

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
                _selectedIndex = value;
                _selectedItem = value < 0 ? null : items[value];
            }
        }

        public object SelectedItem
        {
            get => _selectedItem;
            set
            {
                if (value == null)
                {
                    _selectedItem = null;
                    _selectedIndex = -1;
                    return;
                }
                int at = Listed().IndexOf(value);
                if (at < 0) return;
                _selectedItem = value;
                _selectedIndex = at;
            }
        }
    }

    [BoxModel.WpfShim]
    public abstract class MultiSelector : Selector { }
}

namespace System.Windows.Controls
{
    [BoxModel.WpfShim]
    public class ComboBox : Primitives.Selector
    {
        public string Text { get; set; } = string.Empty;
    }

    /// <summary>WPF's TextBox (PresentationFramework/System/Windows/
    /// Controls/TextBox.cs, dotnet/wpf, MIT) as far as its text goes: Text,
    /// empty until set (TextProperty 653-659, Text 673).</summary>
    [BoxModel.WpfShim]
    public class TextBox : Control
    {
        public string Text { get; set; } = string.Empty;
    }

    /// <summary>WPF's ListBox, a Selector (PresentationFramework/System/
    /// Windows/Controls/ListBox.cs 24, dotnet/wpf, MIT), as far as its
    /// selection goes.</summary>
    [BoxModel.WpfShim]
    public class ListBox : Primitives.Selector { }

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
    }

    /// <summary>A mouse button's event (PresentationCore/System/Windows/
    /// Input/MouseButtonEventArgs.cs 9, dotnet/wpf, MIT). The box has no
    /// mouse, so the event carries nothing of its own.</summary>
    [BoxModel.WpfShim]
    public class MouseButtonEventArgs : RoutedEventArgs { }
}

namespace Microsoft.Win32
{
    /// <summary>A file dialog. The box has no desktop to show one on, so
    /// ShowDialog answers as a dialog the user canceled, except a save
    /// dialog inside a page's call that asks for the file, which answers
    /// Save with a path of the box's own (Transfers.cs). The defaults are
    /// WPF's.</summary>
    [BoxModel.WpfShim]
    public abstract class FileDialog
    {
        public string Title { get; set; } = string.Empty;
        public string Filter { get; set; } = string.Empty;
        public string FileName { get; set; } = string.Empty;
        public string DefaultExt { get; set; } = string.Empty;
        public bool AddExtension { get; set; } = true;
        public bool CheckFileExists { get; set; }
        public bool? ShowDialog() => this is SaveFileDialog && BoxModel.Transfers.AnswerSave(this);
        public bool? ShowDialog(System.Windows.Window owner) => ShowDialog();
    }

    [BoxModel.WpfShim]
    public sealed class OpenFileDialog : FileDialog
    {
        public OpenFileDialog() => CheckFileExists = true;
    }

    [BoxModel.WpfShim]
    public sealed class SaveFileDialog : FileDialog { }
}
