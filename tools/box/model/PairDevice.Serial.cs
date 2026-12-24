// The Pair dialog's Serial Controller family, as the page reads and runs it
// (PairDevice.cs). PadForge's lines list the ports, add a controller and
// take it off (PairDeviceDialog.xaml.cs 288-346), the settings hand the list
// to SDL's hint (MainWindow.xaml.cs 817-821 at bb59658c8 and InputManager.cs 1721-1733),
// and the box's reader opens each port in it (sdlbox/serial.c), since the
// SDL fork builds its own for Windows alone (CMakeLists.txt 2776-2789 at
// a322fcfced). The ports are winshim.c's.
using System;
using System.Linq;
using System.Windows;
using PadForge.Common.Input;

namespace PadForge.Views
{
    public partial class PairDeviceDialog
    {
        /// <summary>The rows that name a port and a controller
        /// (100-117).</summary>
        public bool SerialPickersShown => SerialPickers.Visibility == Visibility.Visible;

        /// <summary>The ports the list holds, a name to a line, as its rows
        /// read (ComPort.ToString, SerialControllers.cs 43), and the one
        /// picked, -1 with none.</summary>
        public string SerialPorts => string.Join("\n", PortCombo.Items.Cast<object>().Select(p => p?.ToString() ?? ""));
        public int SerialPort => PortCombo.SelectedIndex;

        /// <summary>The controllers (PairDeviceDialog.xaml.cs 42-43), a name
        /// to a line, and the one picked.</summary>
        public string SerialNames => string.Join("\n", ControllerCombo.Items.Cast<object>().Select(p => p as string ?? ""));
        public int SerialController => ControllerCombo.SelectedIndex;

        /// <summary>The controllers added so far (168-192), a line to
        /// each.</summary>
        public bool SerialAddedShown => SerialAddedPanel.Visibility == Visibility.Visible;
        public string SerialAddedNames => _settings == null ? "" : string.Join("\n", _settings.SerialControllers.Select(s => s.Display));

        /// <summary>The port list opened: PortCombo_DropDownOpened (305),
        /// which lists the ports again.</summary>
        internal void OpenPorts()
        {
            if (Shut || !SerialPickersShown) return;
            PortCombo_DropDownOpened(PortCombo, EventArgs.Empty);
            Changed();
        }

        /// <summary>A pick in the port list, by the name the page shows, since
        /// a port that came or went moves the others, and in the controller
        /// list, by its index.</summary>
        internal void PickPort(string name)
        {
            if (Shut || !SerialPickersShown) return;
            var port = PortCombo.Items.Cast<object>().FirstOrDefault(p => p?.ToString() == name);
            if (port != null) PortCombo.SelectedItem = port;
            Changed();
        }

        internal void PickController(int index)
        {
            if (Shut || !SerialPickersShown || index < 0 || index >= ControllerCombo.Items.Count) return;
            ControllerCombo.SelectedIndex = index;
            Changed();
        }

        /// <summary>A controller's Remove (184-186), whose Tag is its entry:
        /// SerialRemove_Click (334-341), which closes its port. The page names
        /// the entry by the line it shows, which holds the port.</summary>
        internal void PressSerialRemove(string display)
        {
            if (Shut || !SerialAddedShown) return;
            SerialControllerEntry entry = _settings.SerialControllers.FirstOrDefault(s => s.Display == display);
            if (entry == null) return;
            SerialRemove_Click(new FrameworkElement { Tag = entry }, new RoutedEventArgs());
            Changed();
        }

        /// <summary>The port's reset and the controller's (107 and 115), whose
        /// Tags name them: ResetSetting_Click (DialogSettingResets.cs
        /// 129-130), which picks the first.</summary>
        internal void PressSerialReset(string field)
        {
            if (Shut || !SerialPickersShown) return;
            ResetSetting_Click(new FrameworkElement { Tag = field }, new RoutedEventArgs());
            Changed();
        }
    }
}
