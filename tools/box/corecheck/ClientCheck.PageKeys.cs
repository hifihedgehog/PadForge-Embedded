// The part of CoreCheck --client for a keyboard on the pages of the box's own
// display (PageKeys.cs): from the start to a PC's picture and back with nothing
// else, what a mapped keyboard may do, and a key that is held while a page comes
// or goes. SetUpCheck types a password.
using System.Reflection;
using BoxModel;
using PadForge.Common.Input.OnScreenKeyboard;
using PadForge.Engine.Menus;

static partial class ClientCheck
{
    const ushort Esc = 0x01, EnterKey = 0x1C, SpaceKey = 0x39, UpKey = 0x148, DownKey = 0x150, LeftKey = 0x14B, RightKey = 0x14D, HomeKey = 0x147, EndKey = 0x14F, PageDown = 0x151;
    /// <summary>Two keyboards.</summary>
    const int Free = 0x10001, Mapped = 0x10009;

    static KeyNews On(int keyboard, KeyNews key) => key with { X = keyboard };

    static void ThePageKeys(Box box, Pc pc)
    {
        var there = pc.Desktop;
        var note = (ScreenNote)typeof(StreamClient).GetField("_note", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(box.Client);
        var light = (Func<bool>)(() => ((ScreenLight)typeof(StreamClient).GetField("_light", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(box.Client)).Lit);
        bool Up() => typeof(KeyDesk).GetField("_stand", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(box.Keys) is TouchStand { Over: true };
        void Do(params KeyNews[] news)
        {
            // The keyboards hear of a new page a moment after it is up.
            Until(() => Up() == (light() && box.Client.Page == null), 1);
            box.Keys.Take(news);
        }
        void TapOn(int keyboard, int scan) => Do(On(keyboard, Key(scan, true)), On(keyboard, Key(scan, false)));
        void Tap(int scan) => TapOn(Free, scan);
        bool Has() => box.Keys.HasPc;
        void Ahead(long ms) => Volatile.Write(ref s_ahead, Volatile.Read(ref s_ahead) + ms);
        // A page that has just come takes no press.
        void Settles()
        {
            Thread.Sleep(150);
            Ahead(600);
        }
        string Hints() => string.Join(", ", (box.Client.Page?.Hints ?? []).Select(h => (h.Key ?? h.Button + (h.With == OskInput.None ? "" : "+" + h.With)) + " " + h.Text));
        string At() => box.Client.Page is { } p ? p.Id + " " + p.Picked : "no page";

        // From the start to a picture and back, with a keyboard alone. The PC may
        // have the controllers.
        Ahead(PadOwner.BackMs);
        box.More.Stands = true;
        Comes("the first page has a PC and another row", () => box.Client.Page?.Rows.Count == 2);
        if (box.Pads.Held) box.Pads.Press(PadKey.Back);
        Comes("others have the controllers", () => !box.Pads.Held);
        Settles();
        Tap(AKey);
        Comes("a keyboard was pressed, and the page names its keys", Hints, "Enter Play");
        Is("and its pick is lit", box.Client.Page.Live);
        Tap(DownKey);
        Comes("Down moves the pick", At, "start shelf");
        Tap(UpKey);
        Comes("Up moves it back", At, "start " + s_pcId.ToLowerInvariant());
        Tap(EndKey);
        Comes("End goes to the last row", At, "start shelf");
        Tap(HomeKey);
        Comes("Home to the first", At, "start " + s_pcId.ToLowerInvariant());
        Tap(PageDown);
        Comes("Page Down goes on as far as there are rows", At, "start shelf");
        Tap(SpaceKey);
        Comes("Space opens a page", At, "shelf ");
        box.More.Keys = new ScreenKeys("", false, 9, () => { });
        Comes("with a line to type into", () => box.Client.Page?.Keys != null);
        Do(Key(Shift, true), Key(AKey, true), Key(AKey, false), Key(Shift, false), Key(0x30, true), Key(0x30, true, again: true), Key(0x30, false));
        Comes("which the keyboard does, with its repeats", () => box.Client.Page?.Keys?.Text, "Abb");
        Tap(Esc);
        Comes("Escape cancels it", () => box.More.Keys.End == ScreenKeysEnd.Canceled);
        box.More.Keys = null;
        Comes("the line is gone", () => box.Client.Page is { Id: "shelf", Keys: null });
        Tap(Esc);
        Comes("and Escape leads back", At, "start shelf");
        Is("no controller was taken for that", !box.Pads.Held);
        Settles();
        Tap(HomeKey);
        Do(Key(EnterKey, true));
        Is("Enter on the PC asks for its screen", pc.Next(), Playing);
        Comes("the page waits", () => box.Client.Page?.Id == "asking");
        Is("and names Escape", Hints(), "Esc Cancel");
        Settles();
        Do(Key(EnterKey, true, again: true), Key(EnterKey, true, again: true));
        Stays("a repeat of Enter accepts nothing, or the row Cancel would end it", () => pc.HeardNothing && box.Client.Page?.Id == "asking");
        pc.Allow(""","input":true""");
        Comes("the picture comes, and the keys go there", () => box.Client.Page == null && Has());
        Do(Key(EnterKey, true, again: true), Key(EnterKey, false));
        Stays("but not the Enter that is still down", () => there.IsUntouched);
        Tap(AKey);
        Is("the next key does", there.Next(2), "d0:1e u0:1e");
        Tap(Esc);
        Is("and so does Escape", there.Next(2), "d0:1 u0:1");
        Ahead(ScreenLight.HeldMs + 1000);
        Stays("a picture never goes black", light);

        Do(Key(Ctrl, true), Key(AltKey, true), Key(Shift, true), Key(ZKey, true), Key(ZKey, false), Key(Shift, false), Key(AltKey, false), Key(Ctrl, false));
        there.Next(8);
        Comes("the shortcut stops it, and the line says how to get to the menu", () => note.Text,
            "Your keyboard and mouse no longer control Desk. Press Ctrl+Alt+Shift+Z to start again. Press Esc for the menu.");
        Tap(DownKey);
        Stays("another key does nothing now", () => there.IsUntouched && box.Client.Page == null);
        Tap(Esc);
        Comes("Escape opens the menu", At, "menu go");
        Is("which names the keys", Hints(), "Enter Select, Esc Close");
        Tap(Esc);
        Comes("and closes it", () => box.Client.Page == null);
        Tap(Esc);
        Until(() => box.Client.Page?.Id == "menu");
        Do(Key(DownKey, true));
        Comes("Down", At, "menu quality");
        Do(Key(DownKey, true, again: true));
        Comes("goes on while it is held", At, "menu sound");
        Do(Key(DownKey, false));
        Tap(UpKey);
        Tap(RightKey);
        Is("Right changes the quality, and the PC is told", pc.Next().Contains("\"quality\":\"best\""));
        Tap(LeftKey);
        Is("Left changes it back", pc.Next().Contains("\"quality\":\"balanced\""));
        Tap(DownKey);
        Do(Key(SpaceKey, true), Key(SpaceKey, true, again: true), Key(SpaceKey, false));
        Is("Space turns the sound off, once", pc.Next().Contains("\"sound\":false") && !Until(() => !pc.HeardNothing, 0.3));
        Tap(SpaceKey);
        Is("and on", pc.Next().Contains("\"sound\":true"));
        box.Pads.Look(PadGlance.Nothing);
        box.Pads.Press(PadKey.Up);
        Comes("a controller is pressed, and its buttons stand there", Hints, "South Select, East Close");
        Tap(HomeKey);
        Tap(UpKey);
        Comes("the keyboard again", () => At() + ", " + Hints(), "menu go, Enter Select, Esc Close");

        // The shortcut works over the picture alone. A key held across the change
        // is nobody's until it comes up.
        Do(Key(EnterKey, true));
        Comes("Enter keeps playing", () => box.Client.Page == null);
        Do(Key(Ctrl, true), Key(AltKey, true), Key(Shift, true), Key(ZKey, true), Key(ZKey, false), Key(Shift, false), Key(AltKey, false), Key(Ctrl, false));
        Comes("the shortcut gives the PC the keys again", Has);
        Do(Key(EnterKey, true, again: true), Key(EnterKey, false));
        Stays("without the Enter that was down on the page", () => there.IsUntouched);
        Tap(EnterKey);
        Is("the next Enter arrives", there.Next(2), "d0:1c u0:1c");

        // The menu comes and goes by a controller. A key that went down on it
        // before is held for the PC now.
        box.Pads.Look(PadGlance.Both);
        Until(() => At() == "menu go");
        Tap(DownKey);
        Until(() => At() == "menu quality");
        box.Pads.Press(PadKey.Back);
        Comes("a controller closes the menu", () => box.Client.Page == null && Has());
        there.Clear();
        Do(Key(DownKey, true));
        there.Next();
        box.Pads.Look(PadGlance.Both);
        Comes("and opens it while Down is held for the PC", At, "menu go");
        Comes("where it comes up", () => there.All[^1].StartsWith('u'));
        Do(Key(DownKey, true, again: true), Key(DownKey, true, again: true));
        Stays("and moves nothing in the menu", () => At() == "menu go");
        Do(Key(DownKey, false));
        box.Pads.Press(PadKey.Back);
        Until(() => box.Client.Page == null);
        there.Clear();

        // The picture drops for a while, or Windows hides it.
        pc.Say("""{"type":"held","on":true}""");
        Comes("a page without rows stands over the picture", () => box.Client.Page?.Id, "away");
        Tap(AKey);
        Comes("and names the key that opens the menu", Hints, "Esc Menu");
        Tap(Esc);
        Comes("which it does", At, "menu go");
        pc.Say("""{"type":"held","on":false}""");
        Tap(UpKey);
        Tap(EndKey);
        Comes("End", At, "menu stop");
        Tap(EnterKey);
        Is("Enter on Stop ends the picture", pc.Next(), Leaves);
        Comes("and the first page is back", () => box.Client.Page?.Id == "start");

        // A PC that does not allow it.
        Settles();
        Tap(HomeKey);
        Tap(EnterKey);
        Is("once more", pc.Next(), Playing);
        pc.Allow();
        Comes("without the right", () => box.Client.Page == null && box.Client.Numbers()?.State == PadForge.Engine.RemotePlay.Link.LinkWatchState.Watching);
        Thread.Sleep(100);
        Do(Key(DownKey, true));
        Comes("a key is in vain, and the line names Escape too", () => note.Text.EndsWith(" on its Remote Play page. Press Esc for the menu."));
        Tap(Esc);
        Comes("which opens the menu", At, "menu go");
        Do(Key(DownKey, true, again: true));
        Stays("a key that was down before moves nothing there", () => At() == "menu go");
        Do(Key(DownKey, false));
        Tap(Esc);
        Until(() => box.Client.Page == null);

        var settings = (ScreenSettings)typeof(StreamClient).GetField("_settings", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(box.Client);
        settings.Keep(settings.Kept with { Keys = false });
        box.Keys.Wake();
        Thread.Sleep(100);
        Tap(Esc);
        Comes("also where the user wants no keyboard on the PC", At, "menu go");
        Tap(Esc);
        Until(() => box.Client.Page == null);
        settings.Keep(settings.Kept with { Keys = null });
        box.Keys.Wake();
        Thread.Sleep(100);

        // A keyboard that plays through a virtual controller.
        box.Mapped = new MappedKeys(true, [Free], true);
        box.Cable = true;
        Thread.Sleep(700);
        TapOn(Mapped, Esc);
        Stays("a mapped keyboard opens nothing while somebody plays at the cable", () => box.Client.Page == null);
        Tap(Esc);
        Comes("another one does", At, "menu go");
        TapOn(Mapped, DownKey);
        Comes("and the mapped one works a page that has the controllers", At, "menu quality");
        Tap(EndKey);
        Tap(EnterKey);
        Is("Stop", pc.Next(), Leaves);
        Until(() => box.Client.Page?.Id == "start");
        Settles();
        Comes("the PC at the cable has the controllers", () => !box.Pads.Held);
        Tap(HomeKey);
        Until(() => At() != "start shelf");
        TapOn(Mapped, DownKey);
        TapOn(Mapped, EnterKey);
        Stays("the mapped keyboard moves nothing", () => pc.HeardNothing && At() == "start " + s_pcId.ToLowerInvariant());
        Tap(DownKey);
        Comes("the other one does", At, "start shelf");
        box.Pads.Look(PadGlance.Both);
        Comes("the screen takes the controllers", () => box.Pads.Held);
        TapOn(Mapped, UpKey);
        Comes("and the mapped keyboard with them", At, "start " + s_pcId.ToLowerInvariant());
        Ahead(ScreenLight.HeldMs - 1000);
        TapOn(Mapped, DownKey);
        Until(() => At() == "start shelf");
        Ahead(2000);
        Stays("which keeps the page lit as a controller does", light);
        Is("nobody has used another page lately", !box.Client.Place().Used);
        TapOn(Mapped, SpaceKey);
        Comes("it opens one", At, "shelf ");
        Is("which counts as a controller that is in use", box.Client.Place().Used);
        TapOn(Mapped, Esc);
        Comes("and goes back", At, "start shelf");
        Settles();
        TapOn(Mapped, UpKey);
        Until(() => At() != "start shelf");
        Is("whose Escape gives them back", Hints(), "Enter Play, Esc Give the controllers back");
        TapOn(Mapped, Esc);
        Comes("so it does", () => !box.Pads.Held);
        Comes("and the page says how a controller takes them", Hints, "View+Menu " + Hold);

        // Two people: one plays with the mapped keyboard, and the other one
        // types.
        Tap(EndKey);
        Tap(SpaceKey);
        box.More.Keys = new ScreenKeys("", false, 9, () => { });
        Comes("a line to type into", () => box.Client.Page?.Keys != null);
        Do(On(Mapped, Key(Ctrl, true)), On(Free, Key(AKey, true)), On(Free, Key(AKey, false)), On(Mapped, Key(Ctrl, false)));
        Do(On(Mapped, Key(Shift, true)), On(Free, Key(AKey, true)), On(Free, Key(AKey, false)), On(Mapped, Key(Shift, false)));
        Do(On(Free, Key(Shift, true)), On(Free, Key(AKey, true)), On(Free, Key(AKey, false)), On(Free, Key(Shift, false)));
        TapOn(Mapped, AKey);
        Comes("gets the letters of one keyboard, whatever the player holds", () => box.Client.Page?.Keys?.Text, "aaA");
        Tap(Esc);
        Until(() => box.More.Keys.End == ScreenKeysEnd.Canceled);
        box.More.Keys = null;
        Until(() => box.Client.Page is { Id: "shelf", Keys: null });
        Tap(Esc);
        Comes("back on the first page", At, "start shelf");
        Is("which names the keys", Hints(), "Enter Select");
        box.Keys.Take([new KeyNews(KeyStep.Devices, 0, 0, 0, 0, 1)]);
        Comes("the keyboard is unplugged, and the page names a controller's buttons", Hints, "View+Menu " + Hold);
        box.Pads.There = 0;
        Thread.Sleep(700);
        box.Keys.Take([new KeyNews(KeyStep.Devices, 0, 0, 0, 1, 1)]);
        Comes("no controller but a keyboard: the page names its keys", Hints, "Enter Select");
        box.Mapped = new MappedKeys(true, [], true);
        Thread.Sleep(700);
        Comes("no key does anything here, so it names none", Hints, "View+Menu " + Hold);
        box.Mapped = new MappedKeys(true, [Free], true);
        box.Pads.There = 2;
        Thread.Sleep(700);

        // Black. The key has to be let go of before the clock moves on.
        Tap(DownKey);
        Until(() => At() == "start shelf");
        Thread.Sleep(300);
        Ahead(ScreenLight.OthersMs + 100);
        Comes("nobody does anything, and the display goes black", () => !light() && box.Client.Page == null);
        Tap(UpKey);
        Comes("a key lights it", () => light() && box.Client.Page != null);
        Stays("and does nothing else", () => At() == "start shelf");
        Tap(UpKey);
        Comes("the next one does", At, "start " + s_pcId.ToLowerInvariant());
        for (int i = 0; i < 4; i++)
        {
            Ahead(ScreenLight.OthersMs / 2);
            Tap(AKey);
            Thread.Sleep(120);
        }
        Is("whoever types keeps it lit", light());
        Ahead(ScreenLight.OthersMs + 100);
        Until(() => !light());
        TapOn(Mapped, AKey);
        Comes("a mapped keyboard lights it after a rest", light);
        Ahead(ScreenLight.OthersMs - 1000);
        TapOn(Mapped, AKey);
        Thread.Sleep(150);
        Ahead(2000);
        Comes("but whoever plays does not keep it lit", () => !light());
        TapOn(Mapped, AKey);
        Stays("nor light it", () => !light());
        box.Mapped = MappedKeys.None;
        Thread.Sleep(700);
        Do(new KeyNews(KeyStep.Motion, 0, 0, 0, 1, 0));
        Comes("a mouse that moves lights it", light);
        Ahead(ScreenLight.OthersMs + 100);
        Until(() => !light());
        Do(new KeyNews(KeyStep.Button, KeyFlags.Down, 1, 0, 0, 0), new KeyNews(KeyStep.Button, 0, 1, 0, 0, 0));
        Comes("and so does a click", light);
        Stays("which works no page", () => pc.HeardNothing && box.Client.Page?.Id == "start");

        box.Cable = false;
        box.More.Stands = false;
        Comes("the row is gone", () => box.Client.Page?.Rows.Count == 1);
        Ahead(PadOwner.BackMs);
        if (!box.Pads.Held) box.Pads.Look(PadGlance.Both);
        Until(() => box.Pads.Held);
    }
}
