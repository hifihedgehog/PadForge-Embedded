// A Flydigi Apex 4's Controller Screen on the box. Its screen takes a
// picture only in Xbox mode over USB, so PadForge's send switches the pad,
// looks for it among Windows' USB nodes, moves it to WinUSB and gives it back
// (FlydigiScreenSender.cs 350-604). The box has none of the steps after the
// switch yet, and a send that started would leave the pad in Xbox mode, so it
// ends before it writes to the pad.
using PadForge.Common.Input.Flydigi;

namespace BoxModel;

internal static class BoxApex4
{
    /// <summary>Sets PadForge's seam for the USB listing, which the send
    /// reads before its first write (FlydigiScreenSender.cs 375 and 395-399),
    /// to end the send with PadForge's words for a pad it could not ready:
    /// nothing was sent.</summary>
    internal static void Wire() => FlydigiScreenSender.UsbNodes = () =>
        throw new FlydigiScreenException(FlydigiScreenFailure.SwitchNotSent, "the box has no USB steps for an Apex 4");
}
