// The keyboard and the mouse a Keyboard + Mouse slot presents while nothing
// is picked. PadForge's empty pick is Windows input (KbmSlotConfig.cs
// 174-177), which types through SendInput on the PC PadForge runs on
// (KeyboardMouseVirtualController.cs 10-14). Nothing typed on the box itself
// reaches a computer, so on the box the empty pick is a plain keyboard and a
// plain mouse, which it presents over USB as it presents a picked model, and
// the slot works as soon as it is added. The saved pick stays empty, so a
// profile goes back to a PC unchanged, where it is Windows input again.
//
// PadForge asks what a half's device is in five places, and each asks here
// (lines.json): the devices Step 5 builds the slot with (DesiredKbmBuild,
// InputManager.Step5.VirtualDevices.cs 544-550), the rows a device can send
// (KbmSlotConfig.DeviceCanSend, 272-299), whether any half is on a device
// (UsesDevices, 262), and the two chip lists under the pickers
// (PadViewModel.cs 1183-1220).
//
// The two are models of HIDMaestro's catalog. Each is one HID interface with
// no report ID and no vendor collection, so a computer's own keyboard and
// mouse drivers take it. The HP keyboard sends every usage of the keyboard
// page, six keys at once, and has the lock lights. The ZOWIE mouse has the
// five buttons PadForge's rows name, 16-bit movement and a wheel. The two
// take 2 IN and 1 OUT endpoints of the port's 7 and 7. No model of the
// catalog that carries both halves over USB is plain: the DREVO BladeMaster
// TE and the two Corsairs have vendor collections, and one device for both
// would leave a mouse on a slot that drives the keyboard alone.
namespace BoxModel;

internal static class KbmDefaults
{
    /// <summary>HP USB Keyboard, 03F0:354A.</summary>
    internal const string KeyboardId = "hp-usb-keyboard";

    /// <summary>ZOWIE Gaming Mouse, 1AF3:0001.</summary>
    internal const string MouseId = "zowie-gaming-mouse";

    /// <summary>The keyboard a half on <paramref name="pick"/> types
    /// through.</summary>
    internal static string Keyboard(string pick) => string.IsNullOrEmpty(pick) ? KeyboardId : pick;

    /// <summary>The mouse a half on <paramref name="pick"/> points
    /// through.</summary>
    internal static string Mouse(string pick) => string.IsNullOrEmpty(pick) ? MouseId : pick;
}
