// The switch for the box's own display on the Settings page in a browser. The
// other settings of the display are on its own pages (ScreenSetup.cs), but one
// that is off shows no page on which it could be turned on again. PadForge has
// no such switch, since it is one program on a desktop among others.
using System.ComponentModel;
using PadForge.Resources.Strings;

namespace BoxModel
{
    /// <summary>Whether the box uses a display, as the page reads and sets it. The
    /// model's thread uses it.</summary>
    public sealed class DisplaySwitch : INotifyPropertyChanged
    {
        readonly StreamClient _display;
        bool? _asked; // what a page set, until the display's thread has done it

        /// <param name="post">Runs something on the model's thread.</param>
        internal DisplaySwitch(StreamClient display, Action<Action> post)
        {
            _display = display;
            // Strings holds this weakly, and the settings hold it.
            Strings.CultureChanged += Reword;
            display.Used += () => post(() =>
            {
                _asked = null;
                Raise(nameof(On));
            });
        }

        public event PropertyChangedEventHandler PropertyChanged;

        public string Label => Strings.Get("Box_UseDisplay");

        public string Description => Strings.Get("Box_UseDisplay_Desc");

        public bool On
        {
            get => _asked ?? _display.Uses;
            set
            {
                _asked = value;
                _display.Use(value);
            }
        }

        /// <summary>The row's reset: the box's own choice.</summary>
        internal void Reset() => _display.Use(null);

        void Reword()
        {
            Raise(nameof(Label));
            Raise(nameof(Description));
        }

        void Raise(string name) => PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(name));
    }
}

namespace PadForge.ViewModels
{
    public partial class SettingsViewModel
    {
        /// <summary>The switch for the box's own display.</summary>
        public BoxModel.DisplaySwitch BoxDisplay { get; internal set; }
    }
}
