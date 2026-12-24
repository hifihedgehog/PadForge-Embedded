// CoreCheck --cards SDL_LIBRARY SECONDS [ENDPOINT]: the box's sound cards as PadForge's own
// code reads them, in a process readied as the box readies its own
// (BoxCore.Prepare), with the stand-in library beside SDL_LIBRARY. It prints
// each endpoint of the Follow Audio Device list (AudioMuteService.cs 67-96) with
// its mute as PadForge answers it: muted, unmuted, or unknown for an endpoint it
// cannot read (229-261). Then it runs the box's device watch for SECONDS and
// prints each change of a mute that PadForge's own poll finds, as the mute LED
// hears of it (366-413), and each endpoint notice, with what it did to the two
// lists PadForge keeps by them: the endpoints' names (117-205) and the
// microphone rows (InputManager.Step1.UpdateDevices.cs 2965-3008). With an
// ENDPOINT a slot's Bass Shakers play on it (RumbleAudioService.cs 200-500 at b09a9a31c),
// and each change of the status its page shows is printed, which PadForge reads
// again every 5 s: what a stream does when its card goes and comes back.
using System.Diagnostics;
using NAudio.CoreAudioApi;
using NAudio.CoreAudioApi.Interfaces;
using PadForge.Common.Input;
using PadForge.Engine.Data;

static class CardsCheck
{
    static readonly Stopwatch s_clock = Stopwatch.StartNew();
    static InputManager.MicEndpointWatch s_microphones;

    internal static int Run(string[] args)
    {
        if (args.Length is not (3 or 4) || !int.TryParse(args[2], out int seconds))
        {
            Console.WriteLine("usage: CoreCheck --cards SDL_LIBRARY SECONDS [ENDPOINT]");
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

        Say("REGISTER before the watch " + (InputManager.MicEndpointWatch.TryRegister() == null ? "refused" : "taken"));
        var watch = BoxModel.DeviceWatch.Start(_ => { }, Say);
        var client = new Client();
        int result = -1;
        for (int i = 0; i < 100 && (result = BoxModel.BoxCards.Register(client)) != 0; i++) Thread.Sleep(50);
        // PadForge's own two clients, registered after this one, so each is
        // read once the notice that marks it has gone round.
        s_microphones = InputManager.MicEndpointWatch.TryRegister();
        Keep();
        Say("REGISTER with the watch " + (result == 0 && s_microphones != null ? "taken" : "refused") + ", names kept " + AudioMuteService.EndpointNamesKept);
        if (args.Length > 3)
        {
            SettingsManager.SlotMappingSets = new[]
            {
                new MappingSet { RumbleAudio = new RumbleAudioConfig { Enabled = true, EndpointId = args[3] } },
            };
            RumbleAudioService.EnsureStarted();
        }
        var end = Stopwatch.StartNew();
        string shown = null;
        while (end.Elapsed.TotalSeconds < seconds)
        {
            string status = RumbleAudioService.GetSlotStatus(0);
            if (status != shown)
                Say("SHAKERS " + (string.IsNullOrEmpty(shown = status) ? "not running" : status == "!missing" ? "missing" : "playing to " + status));
            Thread.Sleep(50);
        }
        RumbleAudioService.StopAll();
        watch?.Stop();
        Say("UNREGISTER " + BoxModel.BoxCards.Unregister(client) + " then " + BoxModel.BoxCards.Unregister(client).ToString("X8"));
        s_microphones?.Dispose();
        Say("RESULT done");
        return 0;
    }

    static string Mute(string id) => AudioMuteService.GetMuteState(id) switch
    {
        true => "muted",
        false => "unmuted",
        null => "unknown",
    };

    /// <summary>Both of PadForge's lists as after a read.</summary>
    static void Keep()
    {
        s_microphones?.Take();
        AudioMuteService.EndpointNames();
    }

    static void Say(string line) => Console.WriteLine(s_clock.Elapsed.TotalSeconds.ToString("F2") + " " + line);

    sealed class Client : IMMNotificationClient
    {
        public void OnDeviceStateChanged(string deviceId, DeviceState newState)
        {
            Told("STATE " + deviceId + " " + newState);
            // An endpoint that comes back is polled again on its own. A new one
            // is followed from here.
            if (newState == DeviceState.Active) Say("MUTE " + deviceId + " " + Mute(deviceId));
        }

        public void OnDeviceAdded(string pwstrDeviceId) => Told("ADDED " + pwstrDeviceId);

        public void OnDeviceRemoved(string deviceId) => Told("REMOVED " + deviceId);

        public void OnDefaultDeviceChanged(DataFlow flow, Role role, string defaultDeviceId)
            => Told("DEFAULT " + flow + " " + role + " " + (defaultDeviceId ?? "none"));

        public void OnPropertyValueChanged(string pwstrDeviceId, PropertyKey key) => Told("PROPERTY " + pwstrDeviceId);

        static void Told(string notice)
        {
            Say("NOTICE " + notice);
            System.Threading.Tasks.Task.Delay(100).ContinueWith(_ =>
            {
                lock (s_clock)
                {
                    if (s_microphones == null || (!s_microphones.Stale && AudioMuteService.EndpointNamesKept)) return;
                    Say("LISTS microphones stale " + s_microphones.Stale + ", names kept " + AudioMuteService.EndpointNamesKept);
                    Keep();
                }
            });
        }
    }
}
