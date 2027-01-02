// CoreCheck --search [--list]: PadForge's Search as the box runs it
// (model/Search.cs and PageRoot.Search.cs), on made-up controllers of every
// type with a device that has everything, so each card and section shows. It
// checks that each name in the lists of what the box leaves out is in
// PadForge's index, that nothing left out is found, that words find a setting, a
// card, a section, a dialog, an extra, a page, a profile and a macro with their
// place and value, in English and in German, that a word nothing has finds the
// documentation alone, and that two open pages have a search each. It prints how
// long the index, a read of what shows and each letter take. With --list it
// prints every entry that shows. It draws no page: whether the page lands on
// each place is for the click script search-settings.js.
#nullable disable
using System.Buffers;
using System.Diagnostics;
using System.Globalization;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text.Json;
using BoxModel;
using BoxModel.Channel;
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.Resources.Strings;
using PadForge.Search;
using PadForge.ViewModels;

static class SearchCheck
{
    static int s_failed;
    static readonly ObjectIds s_ids = new();
    static readonly RemotePlayRoot s_play = new();

    static void Is(string what, bool holds, string got = null)
    {
        Console.WriteLine((holds ? "ok   " : "FAIL ") + what + (holds || got == null ? "" : ": " + got));
        if (!holds) s_failed++;
    }

    /// <summary>A page that keeps the last answer it was told.</summary>
    sealed class Page
    {
        internal readonly PageSearch Search;
        internal JsonElement Last;
        internal int Answers;
        int _seq;

        internal Page(MainViewModel main)
            => Search = new PageSearch(System.Windows.Threading.Dispatcher.CurrentDispatcher, main, s_ids, (_, write) =>
            {
                var buffer = new ArrayBufferWriter<byte>();
                using (var w = new Utf8JsonWriter(buffer)) { w.WriteStartObject(); write(w); w.WriteEndObject(); }
                Last = JsonDocument.Parse(buffer.WrittenMemory).RootElement;
                Answers++;
            }, s_play);

        internal Page Open(string words, int slot)
        {
            Search.Open(words, ++_seq, slot);
            Search.Service.ReadOtherControllers();
            Search.View.Run(keepSelection: true);
            return this;
        }

        internal List<JsonElement> For(string words)
        {
            Search.Words(words, ++_seq);
            Is("the answer to \"" + words + "\" is for these words", Last.GetProperty("seq").GetInt32() == _seq);
            return Last.GetProperty("rows").EnumerateArray().ToList();
        }
    }

    static string Text(JsonElement e, string name) => e.TryGetProperty(name, out var v) ? v.ToString() : "";

    static string Line(JsonElement r) => Text(r, "group") + " | " + Text(r, "title") + " | " + Text(r, "qualifier") + " | " + Text(r, "where") + " | " + Text(r, "value") + " | " + r.GetProperty("go").GetRawText();

    /// <summary>Whether a query finds a line, with what its place says.</summary>
    static void Finds(Page page, string words, string title, params (string Name, string Value)[] place)
    {
        var rows = page.For(words);
        bool At(JsonElement r) => Text(r, "title") == title && place.All(p => (p.Name is "where" or "value" or "group" ? Text(r, p.Name) : Text(r.GetProperty("go"), p.Name)) == p.Value);
        Is("\"" + words + "\" finds " + title, rows.Any(At), string.Join("\n       ", rows.Select(Line).Prepend("")));
    }

    static void FindsNothing(Page page, string words)
    {
        var rows = page.For(words);
        Is("\"" + words + "\" finds the documentation alone", rows.Count == 1 && Text(rows[0].GetProperty("go"), "to") == "Docs" && Text(page.Last, "none").Length > 0,
            string.Join("\n       ", rows.Select(Line).Prepend("")));
    }

    /// <summary>A device with everything the controller page has a card
    /// for.</summary>
    static SelectedDeviceCaps Everything()
    {
        var caps = (SelectedDeviceCaps)RuntimeHelpers.GetUninitializedObject(typeof(SelectedDeviceCaps));
        foreach (var p in typeof(SelectedDeviceCaps).GetProperties())
            if (p.PropertyType == typeof(bool) && p.SetMethod != null && p.Name is not ("outputOnlyRow" or "falconRow" or "vendorLightingRow")) p.SetValue(caps, true);
        return caps;
    }

    internal static int Run(string[] args)
    {
        PlatformWords.Apply();
        CultureInfo.CurrentUICulture = CultureInfo.CurrentCulture = new CultureInfo("en-US");
        var clock = Stopwatch.StartNew();
        var whole = SearchIndexBuilder.Build(SearchSources.Load());
        Console.WriteLine($"time the pages' index: {whole.Count} entries in {clock.ElapsedMilliseconds} ms");
        clock.Restart();
        var (kept, dialogs) = BoxSearch.Start().Result;
        Console.WriteLine($"time both indexes as the box makes them: {kept.Count} and {dialogs.Count} entries in {clock.ElapsedMilliseconds} ms");

        var ids = SearchIds.Assign(whole);
        var names = whole.SelectMany(e => e.At.AncestorsAndSelf()).Distinct().Select(BoxMarkupView.NameOf).Where(n => n != null).ToHashSet();
        var known = ids.Values.ToHashSet();
        Is("each ID left out is in the index", BoxSearch.LeftOutIds.Concat(BoxSearch.UpdateIds).All(known.Contains),
            string.Join(", ", BoxSearch.LeftOutIds.Concat(BoxSearch.UpdateIds).Where(i => !known.Contains(i))));
        Is("each part left out is in the index", BoxSearch.LeftOutScopes.All(names.Contains), string.Join(", ", BoxSearch.LeftOutScopes.Where(n => !names.Contains(n))));
        Is("each extra left out is in the index", BoxSearch.LeftOutExtras.Concat(BoxSearch.TileAlone).All(k => whole.Any(e => e.ExtraKey == k)));

        var main = new MainViewModel();
        SettingsManager.SlotCreated = new bool[InputManager.MaxPads];
        SettingsManager.SlotEnabled = new bool[InputManager.MaxPads];
        var types = new[]
        {
            VirtualControllerType.PlayStation, VirtualControllerType.Xbox, VirtualControllerType.KeyboardMouse, VirtualControllerType.Midi,
            VirtualControllerType.Vr, VirtualControllerType.Extended, VirtualControllerType.Nintendo,
        };
        for (int i = 0; i < types.Length; i++)
        {
            SettingsManager.SlotCreated[i] = SettingsManager.SlotEnabled[i] = true;
            main.Pads[i].OutputType = types[i];
            main.Pads[i].TakeSelectedDeviceCaps(Everything());
        }
        var macro = new MacroItem { Name = "Combo Starter" };
        main.Pads[0].Macros.Add(macro);
        main.Settings.ProfileItems.Add(new ProfileListItem { Name = "Night Racing" });
        var row = new DeviceRowViewModel { DeviceName = "Test Pad Nine" };
        main.Devices.Devices.Add(row);
        main.Devices.SelectedDevice = row;

        var page = new Page(main);
        clock.Restart();
        page.Search.Open("", 1, 0);
        Console.WriteLine($"time a read as Search opens: {clock.Elapsed.TotalMilliseconds:F0} ms");
        clock.Restart();
        page.Search.Service.ReadOtherControllers();
        Console.WriteLine($"time a read of the {types.Length - 1} other controllers: {clock.Elapsed.TotalMilliseconds:F0} ms");
        var shown = page.Search.Service.AvailableNow();
        foreach (var g in shown.GroupBy(s => s.Entry.Page)) Console.WriteLine($"     {g.Key}: {g.Count()} entries show");
        if (args.Contains("--list"))
            foreach (var s in shown)
                Console.WriteLine($"E {page.Search.Service.IdOf(s.Entry)} | {s.Pad?.PadIndex} | {SearchLocator.LabelText(s.Entry.Label, s.Item ?? (object)s.Pad ?? (s.Label as BoxPlace)?.Data)} | {page.Search.Service.WhereFor(s)} | {page.Search.Service.ValueFor(s)}");

        // The letters of a few words, one by one, as they are typed.
        double most = 0, all = 0;
        int letters = 0;
        string slowest = "";
        foreach (string word in new[] { "dead", "polling rate", "trigger rumble", "e", "language", "le", "t", "o" })
            for (int n = 1; n <= word.Length; n++)
            {
                clock.Restart();
                page.Search.Words(word[..n], 1000 + letters);
                double ms = clock.Elapsed.TotalMilliseconds;
                if (letters++ == 0) { Console.WriteLine($"time the first letter: {ms:F1} ms"); continue; }
                if (ms > 20) Console.WriteLine($"     \"{word[..n]}\" took {ms:F0} ms: " + string.Join(", ", page.Last.GetProperty("rows").EnumerateArray().Select(r => Text(r, "title") + " = " + Text(r, "value"))));
                all += ms;
                if (ms > most) (most, slowest) = (ms, word[..n]);
            }
        Console.WriteLine($"time a letter: {all / (letters - 1):F1} ms on average, {most:F1} ms at most (\"{slowest}\")");

        page.Open("", 0);
        string sep = Strings.Instance.Search_WhereSeparator;
        Finds(page, "polling rate", "Polling Rate (Unless a Profile Overrides It)", ("group", "Settings"), ("page", "Settings"), ("kind", "Setting"), ("card", "Input Engine"));
        Is("its place is the Input group's", page.Last.GetProperty("rows").EnumerateArray().Any(r => Text(r, "where") == "Settings" + sep + "Input" + sep + "Input Engine"));
        Finds(page, "battery vibrate", "Also Vibrate the Controller", ("page", "Settings"));
        Finds(page, "auto-start engine", "Auto-Start Engine on Launch", ("value", main.Settings.AutoStartEngine ? "On" : "Off"));
        Finds(page, "adaptive triggers", "Adaptive Triggers", ("page", "Pad"), ("kind", "Card"), ("tab", "6"), ("pad", "0"));
        Finds(page, "list", "List", ("to", "Entry"), ("kind", "Part"), ("tab", "2"));
        Finds(page, "rumble haptics", "Rumble & Haptics", ("kind", "Section"), ("section", "2"));
        Finds(page, "head tracking", "Head Tracking", ("kind", "Extra"), ("extra", "HeadTracking"));
        Finds(page, "remote play", "Remote Play", ("kind", "Extra"), ("extra", "RemotePlay"));
        Finds(page, "about", "About", ("to", "Page"), ("tag", "About"));
        Finds(page, "add controller", "Add Controller", ("to", "AddController"));
        Finds(page, "night racing", "Night Racing", ("to", "Profile"), ("id", s_ids.Of(main.Settings.ProfileItems.First(p => p.Name == "Night Racing")).ToString()));
        Finds(page, "combo starter", "Combo Starter", ("to", "Macro"), ("pad", "0"), ("id", s_ids.Of(macro).ToString()));
        Finds(page, "test pad nine", "Test Pad Nine", ("to", "Device"), ("id", s_ids.Of(row).ToString()));
        Finds(page, "pair a controller", "Pair a Controller", ("kind", "Action"));
        Finds(page, "get profiles", "Get Profiles", ("group", Strings.Instance.Search_Group_Dialogs), ("page", "Profiles"), ("label", "Get Profiles"));
        Finds(page, "copy from", Strings.Instance.CopyFrom_Title, ("group", Strings.Instance.Search_Group_Dialogs), ("page", "Pad"));
        // The box's own words are searched, and PadForge's in their place are not.
        Finds(page, "serve plain http", "Also Serve Plain HTTP", ("extra", "WebController"));
        FindsNothing(page, "this pc only");
        // The settings only the box has are found as PadForge's are.
        var keyboard = main.Settings.ComputerKeyboard;
        Finds(page, "keyboard layout", "Keyboard Layout", ("page", "Settings"), ("kind", "Setting"), ("where", "Settings" + sep + "Input" + sep + "Keyboard Layout"),
            ("value", keyboard.Choices.First(c => c.Id == keyboard.Layout).Name));
        Finds(page, "access code", "Access Code", ("page", "Settings"), ("kind", "Card"), ("group", "Settings"));
        Finds(page, "new code", "New Code", ("page", "Settings"), ("kind", "Action"), ("qualifier", "Access Code"), ("where", "Settings" + sep + "General"));
        Finds(page, "use a display", "Use a Display", ("page", "Extras"), ("extra", "RemotePlay"), ("card", "Display"), ("value", "Off"));
        // Nor does it have a display, so the page's object is told of one.
        void Told(string field, object value) => typeof(RemotePlayRoot).GetField(field, BindingFlags.Instance | BindingFlags.NonPublic).SetValue(s_play, value);
        FindsNothing(page, "resolution");
        Told("_modes", new[] { "Automatic, 3840 x 2160, 60 Hz", "1920 x 1080, 120 Hz" });
        Told("_mode", 1);
        Told("_hasModes", true);
        page.Open("", 0);
        Finds(page, "resolution", "Resolution", ("page", "Extras"), ("extra", "RemotePlay"), ("card", "Display"), ("value", "1920 x 1080, 120 Hz"));
        // This program loads no list of controllers, so the pick is told to show.
        var wired = main.Pads[1];
        typeof(Xbox360LayoutBar).GetField("_shown", BindingFlags.Instance | BindingFlags.NonPublic).SetValue(wired.Xbox360LayoutBar, true);
        page.Open("", 0);
        Finds(page, "layout", "Layout", ("page", "Pad"), ("pad", wired.PadIndex.ToString()),
            ("value", wired.Xbox360LayoutBar.Choices.First(c => c.Id == wired.Xbox360LayoutBar.Layout).Name));
        foreach (string gone in new[] { "hidhide", "system tray", "automation", "game mods", "freetrack", "g-keys", "openxr", "zzqqxx" }) FindsNothing(page, gone);

        // Another page searches at the same time, and each keeps its own words.
        var second = new Page(main).Open("night", 1);
        page.For("polling rate");
        Is("the second page keeps its own search", Text(second.Last.GetProperty("rows")[0], "title") == "Night Racing" && second.Search.View.Query == "night");
        page.Search.Close();
        int answered = page.Answers;
        page.Search.Words("again", 5000);
        Is("a closed search answers nothing", page.Answers == answered);

        // A page that has gone hands its Search on, and its answers go to the
        // page that has it now.
        var searches = new PageSearches(tell => new PageSearch(System.Windows.Threading.Dispatcher.CurrentDispatcher, main, s_ids, tell, new RemotePlayRoot()));
        var sent = new List<string>();
        Connection Connect(string name) => new(s_ids, new GraphWriter(s_ids), text => sent.Add(name + " " + text), null);
        var first = Connect("first");
        var other = Connect("other");
        var had = searches.For(first);
        Is("two open pages have a Search each", !ReferenceEquals(had, searches.For(other)) && ReferenceEquals(had, searches.For(first)) && searches.Count == 2);
        first.Dispose();
        var next = Connect("next");
        Is("a page that has gone hands its Search to the next", ReferenceEquals(had, searches.For(next)) && searches.Of(first) == null && searches.Count == 2);
        sent.Clear();
        // A Search holds its page by a weak reference, as the page's socket
        // holds the page. Here this method does.
        GC.Collect();
        had.Open("night", 1, 0);
        Is("the Search answers the page that has it", sent.Count > 0 && sent.All(s => s.StartsWith("next ", StringComparison.Ordinal)));
        GC.KeepAlive(next);
        GC.KeepAlive(other);

        CultureInfo.CurrentUICulture = CultureInfo.CurrentCulture = new CultureInfo("de-DE");
        page.Open("", 0);
        string language = Strings.Instance.Settings_Language, polling = Strings.Instance.Settings_PollingRate;
        Is("the language is German", language != "Language", language);
        Finds(page, language, language, ("page", "Settings"));
        Finds(page, "polling rate", polling, ("page", "Settings"));
        FindsNothing(page, "this pc only");
        FindsNothing(page, "zzqqxx");
        CultureInfo.CurrentUICulture = CultureInfo.CurrentCulture = new CultureInfo("en-US");

        Console.WriteLine(s_failed == 0 ? "RESULT all of it holds" : $"RESULT {s_failed} failed");
        return s_failed == 0 ? 0 : 1;
    }
}
