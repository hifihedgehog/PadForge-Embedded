// WPF's selectors, file dialogs, keyboard state, container visual and render
// tier, as far as PadForge's code on the box names them. The box shows no
// control and opens no dialog.
namespace System.Windows.Controls.Primitives
{
    [BoxModel.WpfShim]
    public class Selector : ItemsControl { }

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
}

namespace Microsoft.Win32
{
    /// <summary>A file dialog. The box has no desktop to show one on, so
    /// ShowDialog answers as a dialog the user canceled. The defaults are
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
        public bool? ShowDialog() => false;
        public bool? ShowDialog(System.Windows.Window owner) => false;
    }

    [BoxModel.WpfShim]
    public sealed class OpenFileDialog : FileDialog
    {
        public OpenFileDialog() => CheckFileExists = true;
    }

    [BoxModel.WpfShim]
    public sealed class SaveFileDialog : FileDialog { }
}
