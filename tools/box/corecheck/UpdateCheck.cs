// CoreCheck --updates: when the box's update check waits for the network
// (model/BoxUpdate.cs, HasWayOut), with route tables as the kernel writes them.
using BoxModel;

static class UpdateCheck
{
    const string Head = "Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\t\tMTU\tWindow\tIRTT                                                       \n";

    static string Line(string device, string to, string by, string flags, string mask)
        => device + "\t" + to + "\t" + by + "\t" + flags + "\t0\t0\t600\t" + mask + "\t0\t0\t0                                                                             \n";

    internal static int Run()
    {
        int failed = 0;
        void Is(string what, bool got, bool wanted)
        {
            if (got != wanted) failed++;
            Console.WriteLine((got == wanted ? "ok   " : "FAIL ") + what);
        }
        string own = Line("wlan0", "00002A0A", "00000000", "0001", "00FFFFFF");
        Is("no network", BoxUpdates.HasWayOut(Head), false);
        Is("the setup network alone", BoxUpdates.HasWayOut(Head + own), false);
        Is("a home network", BoxUpdates.HasWayOut(Head + Line("wlan0", "00000000", "01002A0A", "0003", "00000000") + own), true);
        Is("a way out that is down", BoxUpdates.HasWayOut(Head + Line("wlan0", "00000000", "01002A0A", "0002", "00000000")), false);
        Is("half of everything", BoxUpdates.HasWayOut(Head + Line("tun0", "00000000", "01002A0A", "0003", "00000080")), false);
        Is("no table to read", BoxUpdates.HasWayOut(null), true);
        Is("a table cut short", BoxUpdates.HasWayOut(Head + "wlan0\t00000000\t01002A0A"), false);
        Console.WriteLine(failed == 0 ? "all hold" : failed + " failed");
        return failed == 0 ? 0 : 1;
    }
}
