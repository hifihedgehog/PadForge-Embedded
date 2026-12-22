// CoreCheck --cards SDL_LIBRARY SECONDS: the box's sound cards as PadForge's own
// code reads them, in a process readied as the box readies its own
// (BoxCore.Prepare), with the stand-in library beside SDL_LIBRARY. It prints
// each endpoint of the Follow Audio Device list (AudioMuteService.cs 67-96) with
// its mute as PadForge answers it: muted, unmuted, or unknown for an endpoint it
// cannot read (229-261). Then it waits SECONDS and prints each change PadForge's
// own poll finds, as the mute LED hears of it (366-413).
using System.Diagnostics;
using PadForge.Common.Input;

static class CardsCheck
{
    static readonly Stopwatch s_clock = Stopwatch.StartNew();

    internal static int Run(string[] args)
    {
        if (args.Length != 3 || !int.TryParse(args[2], out int seconds))
        {
            Console.WriteLine("usage: CoreCheck --cards SDL_LIBRARY SECONDS");
            return 2;
        }
        string sdl = Path.GetFullPath(args[1]);
        string winshim = Path.Combine(Path.GetDirectoryName(sdl), "libwinshim.so");
        BoxModel.BoxCore.Prepare(sdl, File.Exists(winshim) ? winshim : null, Console.WriteLine);
        // A slot's config that follows an endpoint keeps it polled
        // (UserEffectsDispatcher.cs 2652-2659). Here the check does.
        AudioMuteService.StillFollowed = _ => true;
        AudioMuteService.MuteChanged = id => Say("CHANGED " + id + " " + Mute(id));
        foreach (var e in AudioMuteService.EnumerateEndpoints())
        {
            var read = Stopwatch.StartNew();
            string mute = Mute(e.Id);
            Say("ENDPOINT " + e.Id + " \"" + e.FriendlyName + "\" " + mute + ", read in " + read.Elapsed.TotalMilliseconds.ToString("F1") + " ms");
        }
        Thread.Sleep(seconds * 1000);
        Say("RESULT done");
        return 0;
    }

    static string Mute(string id) => AudioMuteService.GetMuteState(id) switch
    {
        true => "muted",
        false => "unmuted",
        null => "unknown",
    };

    static void Say(string line) => Console.WriteLine(s_clock.Elapsed.TotalSeconds.ToString("F2") + " " + line);
}
