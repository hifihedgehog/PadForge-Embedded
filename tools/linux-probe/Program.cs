// Loads PadForge.Engine on Linux and drives SDL through the Engine's wrappers.
// Usage: LinuxProbe [--watch SECONDS] [--hint NAME=VALUE]...
// Every line starts with a fixed tag so the output can be read by script.

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using PadForge.Engine;
using SDL3;

internal static class Program
{
    private static readonly Stopwatch Clock = Stopwatch.StartNew();

    private static void Say(string tag, string text) =>
        Console.WriteLine($"{tag} [{Clock.Elapsed.TotalMilliseconds,9:F1} ms] {text}");

    // Wall-clock time in Unix nanoseconds, comparable with CLOCK_REALTIME in uinput-pad.c.
    private static long UnixNs() => (DateTime.UtcNow.Ticks - DateTime.UnixEpoch.Ticks) * 100;

    private static int Main(string[] args)
    {
        int watchSeconds = 0;
        var extraHints = new List<(string, string)>();
        for (int i = 0; i < args.Length; i++)
        {
            if (args[i] == "--watch" && i + 1 < args.Length) watchSeconds = int.Parse(args[++i]);
            else if (args[i] == "--hint" && i + 1 < args.Length && args[i + 1].Contains('='))
            {
                string[] kv = args[++i].Split('=', 2);
                extraHints.Add((kv[0], kv[1]));
            }
        }

        var self = Process.GetCurrentProcess();
        Say("RUNTIME", $"{RuntimeInformation.FrameworkDescription}, {RuntimeInformation.RuntimeIdentifier}, " +
                       $"{RuntimeInformation.OSDescription}, {RuntimeInformation.ProcessArchitecture}");
        Say("STARTUP", $"process start to Main: {(DateTime.Now - self.StartTime).TotalMilliseconds:F0} ms");

        Assembly engine = typeof(SDL).Assembly;
        var fileVersion = engine.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion;
        Say("ENGINE", $"{engine.GetName().Name} {engine.GetName().Version} ({fileVersion}) from {engine.Location}");
        try
        {
            Type[] types = engine.GetTypes();
            Say("TYPES", $"all {types.Length} types loaded");
        }
        catch (ReflectionTypeLoadException e)
        {
            Say("TYPES", $"{e.Types.Count(t => t != null)} loaded, {e.Types.Count(t => t == null)} failed");
            foreach (var le in e.LoaderExceptions.Where(x => x != null).Take(10))
                Say("TYPES", "  " + le.GetType().Name + ": " + le.Message);
        }

        try
        {
            Type info = typeof(SdlHidEnumeration).GetNestedType("DeviceInfo", BindingFlags.NonPublic);
            Say("LAYOUT", $"managed SDL_hid_device_info mirror: size {Marshal.SizeOf(info)}, " +
                          $"usage_page at {Marshal.OffsetOf(info, "usage_page")}, next at {Marshal.OffsetOf(info, "next")}");
        }
        catch (Exception e)
        {
            Say("LAYOUT", "not readable by reflection here: " + e.GetType().Name + ": " + e.Message);
        }

        try
        {
            return Run(watchSeconds, extraHints);
        }
        catch (Exception e)
        {
            Say("FAIL", e.GetType().Name + ": " + e.Message);
            return 2;
        }
    }

    private static int Run(int watchSeconds, List<(string, string)> extraHints)
    {
        // Five of the hints PadForge's InputManager.InitializeSdl sets.
        var hints = new (string, string)[]
        {
            (SDL.SDL_HINT_JOYSTICK_ALLOW_BACKGROUND_EVENTS, "1"),
            (SDL.SDL_HINT_JOYSTICK_HIDAPI_SWITCH2, "1"),
            (SDL.SDL_HINT_JOYSTICK_HIDAPI_WII, "1"),
            (SDL.SDL_HINT_JOYSTICK_HIDAPI_PS3_SIXAXIS_DRIVER, "1"),
            (SDL.SDL_HINT_VIDEO_ALLOW_SCREENSAVER, "1"),
        };
        foreach (var (name, value) in hints.Concat(extraHints))
            Say("HINT", $"{name}={value}: {SDL.SDL_SetHint(name, value)}");

        // PadForge's own call asks for video in the same SDL_Init. A box has no
        // display, so try that call first, then the same call without video.
        bool ok = SDL.SDL_Init(SDL.SDL_INIT_JOYSTICK | SDL.SDL_INIT_GAMEPAD | SDL.SDL_INIT_VIDEO | SDL.SDL_INIT_HAPTIC);
        Say("INIT", $"joystick, gamepad, video, haptic (PadForge's call): {ok} {Quote(SDL.SDL_GetError())}");
        if (!ok)
        {
            ok = SDL.SDL_Init(SDL.SDL_INIT_JOYSTICK | SDL.SDL_INIT_GAMEPAD | SDL.SDL_INIT_HAPTIC);
            Say("INIT", $"joystick, gamepad, haptic: {ok} {Quote(SDL.SDL_GetError())}");
            if (!ok) return 1;
        }

        List<string> paths = SdlHidEnumeration.Paths(0, 0);
        Say("HID", paths == null ? "enumeration failed (null)" : $"{paths.Count} interfaces");
        foreach (string p in paths ?? new List<string>())
            Say("HID", "  " + p);
        Say("HID", $"device change count: {SdlHidEnumeration.DeviceChangeCount()?.ToString() ?? "null"}");

        SDL.SDL_UpdateJoysticks();
        uint[] ids = SDL.SDL_GetJoysticks();
        Say("JOY", $"{ids.Length} joysticks");
        foreach (uint id in ids)
            Say("JOY", "  " + Describe(id));

        if (watchSeconds > 0)
            Watch(watchSeconds);

        SDL.SDL_Quit();
        var self = Process.GetCurrentProcess();
        self.Refresh();
        Say("DONE", $"peak working set {self.PeakWorkingSet64 / 1024 / 1024} MB");
        return 0;
    }

    private static string Describe(uint id) =>
        $"id {id}: {Quote(SDL.SDL_GetJoystickNameForID(id))} " +
        $"{SDL.SDL_GetJoystickVendorForID(id):x4}:{SDL.SDL_GetJoystickProductForID(id):x4} " +
        $"type {SDL.SDL_GetJoystickTypeForID(id)} gamepad {SDL.SDL_IsGamepad(id)} " +
        $"path {Quote(SDL.SDL_GetJoystickPathForID(id))}";

    // Opens every joystick, follows hotplug, and prints each button, hat and
    // large axis change, so a controller plugged in by hand shows up.
    private static void Watch(int seconds)
    {
        var open = new Dictionary<uint, (IntPtr handle, short[] axes, bool[] buttons, byte[] hats)>();
        long loops = 0, changes = 0;
        var end = Clock.Elapsed + TimeSpan.FromSeconds(seconds);
        var nextScan = TimeSpan.Zero;
        Say("WATCH", $"{seconds} s");
        while (Clock.Elapsed < end)
        {
            SDL.SDL_PumpEvents();
            SDL.SDL_UpdateJoysticks();
            if (Clock.Elapsed >= nextScan)
            {
                nextScan = Clock.Elapsed + TimeSpan.FromMilliseconds(500);
                uint[] ids = SDL.SDL_GetJoysticks();
                foreach (uint id in ids.Where(x => !open.ContainsKey(x)))
                {
                    IntPtr h = SDL.SDL_OpenJoystick(id);
                    if (h == IntPtr.Zero) { Say("WATCH", $"open {id} failed {Quote(SDL.SDL_GetError())}"); continue; }
                    open[id] = (h, new short[SDL.SDL_GetNumJoystickAxes(h)], new bool[SDL.SDL_GetNumJoystickButtons(h)],
                                new byte[SDL.SDL_GetNumJoystickHats(h)]);
                    Say("WATCH", $"opened {Describe(id)}, {open[id].axes.Length} axes, {open[id].buttons.Length} buttons, {open[id].hats.Length} hats");
                }
                foreach (uint id in open.Keys.Where(x => !ids.Contains(x)).ToList())
                {
                    SDL.SDL_CloseJoystick(open[id].handle);
                    open.Remove(id);
                    Say("WATCH", $"removed {id}");
                }
            }
            foreach (var (id, s) in open)
            {
                for (int a = 0; a < s.axes.Length; a++)
                {
                    short v = SDL.SDL_GetJoystickAxis(s.handle, a);
                    if (Math.Abs(v - s.axes[a]) > 8192) { s.axes[a] = v; changes++; Say("AXIS", $"{id} axis {a} = {v} seen {UnixNs()}"); }
                }
                for (int b = 0; b < s.buttons.Length; b++)
                {
                    bool v = SDL.SDL_GetJoystickButton(s.handle, b);
                    if (v != s.buttons[b]) { s.buttons[b] = v; changes++; Say("BUTTON", $"{id} button {b} {(v ? "down" : "up")} seen {UnixNs()}"); }
                }
                for (int h = 0; h < s.hats.Length; h++)
                {
                    byte v = SDL.SDL_GetJoystickHat(s.handle, h);
                    if (v != s.hats[h]) { s.hats[h] = v; changes++; Say("HAT", $"{id} hat {h} = {v} seen {UnixNs()}"); }
                }
            }
            loops++;
            System.Threading.Thread.Sleep(1);
        }
        foreach (var s in open.Values) SDL.SDL_CloseJoystick(s.handle);
        Say("WATCH", $"done: {loops} polls in {seconds} s, {changes} changes");
    }

    private static string Quote(string s) => "\"" + (s ?? "") + "\"";
}
