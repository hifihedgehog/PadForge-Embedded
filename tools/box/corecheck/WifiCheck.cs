// CoreCheck --wifi: when a box restarts for a Wi-Fi chip that has stopped
// answering (model/BoxWifi.cs), on a made-up clock. What a new box needs on its
// own display goes along (SetUpCheck.cs).
using BoxModel;

static class WifiCheck
{
    internal static int Run()
    {
        int failed = 0;
        void Is(string what, bool got, bool wanted)
        {
            if (got != wanted) failed++;
            Console.WriteLine((got == wanted ? "ok   " : "FAIL ") + what);
        }

        const long Minute = 60_000, Quiet = BoxWifi.QuietMs;
        long now = 5 * Minute, asks = 0, orders = 0;
        bool needed = false, used = false, takes = true;
        var wifi = new BoxWifi(() => { asks++; return Task.FromResult(needed); }, _ => used, () => { orders++; return Task.FromResult(takes); });
        // Looks at the box for so long, each time after the pause the program
        // makes, and says after how many milliseconds the restart came, or -1.
        long After(long time)
        {
            long from = now;
            while (now - from < time)
            {
                now += needed ? BoxWifi.LookMs : BoxWifi.AskMs;
                if (wifi.Step(now).GetAwaiter().GetResult()) return now - from;
            }
            return -1;
        }

        Is("a chip that answers", After(24 * 60 * Minute) == -1 && asks == 24 * 60 && orders == 0, true);
        needed = true;
        asks = 0;
        long at = After(60 * Minute);
        Is($"a chip that hangs on a box nobody uses: a restart after {at / 1000.0} s", at == Quiet + BoxWifi.LookMs && orders == 1, true);
        Is($"the helper is asked once a minute: {asks} times", asks is 15 or 16, true);
        used = true;
        Is("a game that goes on", After(120 * Minute) == -1 && orders == 1, true);
        used = false;
        at = After(60 * Minute);
        Is($"the game ends: a restart after {at / 1000.0} s", at == Quiet && orders == 2, true);
        for (int i = 0; i < 6; i++)
        {
            used = true;
            After(BoxWifi.LookMs);
            used = false;
            if (After(14 * Minute) != -1) failed++;
        }
        Is("one press every 14 minutes", orders == 2, true);
        takes = false;
        Is("a helper that refuses", After(60 * Minute) == -1 && orders is 5 or 6, true);
        needed = false;
        After(3 * Minute);
        takes = needed = true;
        at = After(60 * Minute);
        Is($"a chip that answered and hangs again: a restart after {at / 1000.0} s", at == Quiet + BoxWifi.LookMs, true);
        Console.WriteLine(failed == 0 ? "all hold" : failed + " failed");
        return SetUpCheck.Run() | (failed == 0 ? 0 : 1);
    }
}
