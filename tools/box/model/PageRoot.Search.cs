// Search on the page. PadForge's SearchViewModel and SearchService run here,
// and the page sends the words as they are typed and draws the lines they give
// (Views/SearchPanel.xaml). PadForge has one Search for its one window. The box
// has one for each page that is open, so two people can search at once. The
// index is made once and all of them read it.
//
// A result goes to the page with its place in words: the page of the box, the
// section, the card and the label a visitor reads. The page finds that label
// among what it has drawn, opens the folds over it, scrolls to it and rings it,
// as SearchNavigator does with the drawn elements on Windows.
using System.ComponentModel;
using System.Globalization;
using System.Text.Json;
using System.Windows.Threading;
using BoxModel.Channel;
using PadForge.Common.Input;
using PadForge.Resources.Strings;
using PadForge.Search;
using PadForge.ViewModels;

namespace BoxModel;

public sealed partial class PageRoot
{
    PageSearches _searches;

    /// <summary>Search's calls: SearchOpen as it opens on the words it had,
    /// SearchWords as they change, and SearchClose. arg: { "seq": n,
    /// "words": text, "pad": the slot of the controller page shown last }.
    /// Each answer carries the seq of the words it is for.</summary>
    partial void ConfigureSearch(GraphWriter gw)
    {
        BoxSearch.Start();
        Add(gw, typeof(PageRoot), "SearchOpen", (_, a, ids) =>
        {
            if (Connection.Current is not { } page) return;
            _searches ??= new PageSearches(tell => new PageSearch(_core.Dispatcher, _main, ids, tell, RemotePlay));
            _searches.For(page).Open(StringOf(a, "words"), SeqOf(a), TryInt(a, "pad", out int pad) ? pad : -1);
        });
        Add(gw, typeof(PageRoot), "SearchWords", (_, a, _) =>
        {
            if (Connection.Current is { } page && _searches?.Of(page) is { } search) search.Words(StringOf(a, "words"), SeqOf(a));
        });
        Add(gw, typeof(PageRoot), "SearchClose", (_, _, _) =>
        {
            if (Connection.Current is { } page && _searches?.Of(page) is { } search) search.Close();
        });
    }

    static int SeqOf(JsonElement a) => TryInt(a, "seq", out int seq) ? seq : 0;
}

/// <summary>The Search of each page that is open. PadForge makes one view model
/// for its window's life, and that view model listens for a change of language
/// for as long as the program runs. So a page that has gone hands its Search to
/// the next page, and there are never more than the pages open at once. The model
/// thread's own.</summary>
internal sealed class PageSearches(Func<Action<string, Action<Utf8JsonWriter>>, PageSearch> make)
{
    sealed class Place
    {
        internal WeakReference<Connection> Page;
        internal PageSearch Search;
        internal bool Is(Connection page) => Page.TryGetTarget(out var held) && ReferenceEquals(held, page);
        internal bool Gone => !Page.TryGetTarget(out var held) || held.Closed;
        internal void Tell(string op, Action<Utf8JsonWriter> write)
        {
            if (Page.TryGetTarget(out var held)) held.Tell(op, write);
        }
    }

    readonly List<Place> _places = new();

    internal int Count => _places.Count;

    /// <summary>The page's Search, or null when it has opened none.</summary>
    internal PageSearch Of(Connection page) => _places.Find(p => p.Is(page))?.Search;

    /// <summary>The page's Search, made or taken over from a page that has
    /// gone.</summary>
    internal PageSearch For(Connection page)
    {
        if (Of(page) is { } own) return own;
        var place = _places.Find(p => p.Gone);
        if (place == null)
        {
            _places.Add(place = new Place());
            place.Search = make(place.Tell);
        }
        else place.Search.Close();
        place.Page = new WeakReference<Connection>(page);
        return place.Search;
    }
}

/// <summary>The index every Search on the box reads, made once.</summary>
internal static class BoxSearch
{
    /// <summary>What the box's page does not have, by the extra it stands on,
    /// the part of the page it sits in, or its own ID (SearchIds). Search finds
    /// none of it, and no dialog it opens.</summary>
    internal static readonly HashSet<string> LeftOutExtras = new(StringComparer.Ordinal)
    {
        // They change a game on the PC that runs it, and the box has no game.
        "GameMods",
        // The box lets no other program in.
        "Automation",
    };

    /// <summary>The extras whose tile the box has, with a page of its own
    /// behind it: Remote Play shows a PC's picture on the box, where PadForge's
    /// page serves the PC's.</summary>
    internal static readonly HashSet<string> TileAlone = new(StringComparer.Ordinal) { "RemotePlay" };

    internal static readonly HashSet<string> LeftOutScopes = new(StringComparer.Ordinal)
    {
        // Settings' Drivers group and HidHide's options, which are Windows'.
        "DriversGroup", "HidHideOptions", "WhitelistAdd",
        // Hiding a device from games is HidHide's.
        "HidingRows",
        // Other makers' plugins are programs, and the box starts none.
        "PluginDeviceCard", "PluginsAddCard", "PluginsMore",
        // A pointer on the PC's screen, which the box does not have.
        "TouchpadPointerFoldCard", "TouchControllerDisplayCard",
        // It switches profiles by the game in front on the PC.
        "AutoSwitchCard",
    };

    internal static readonly HashSet<string> LeftOutIds = new(StringComparer.Ordinal)
    {
        // The Window card: the box has no window and no tray.
        "settings.card/GeneralGroup/Settings_Window", "settings/GeneralGroup/Settings_MinimizeToTray", "settings/CloseToTrayReset/Settings_CloseToTray",
        "settings/GeneralGroup/Settings_AlwaysShowTrayIcon", "settings/GeneralGroup/Settings_StartMinimized", "settings/GeneralGroup/Settings_StartAtLogin",
        "settings/InputGroup/Settings_BackgroundPolling",
        // Read through a Windows program or driver.
        "settings/HardwareGroup/Settings_GKeys", "settings/HardwareGroup/Settings_HandheldEnable",
        "settings.action/HardwareGroup/KeyboardScreens_DownloadStrike7", "settings.action/HardwareGroup/KeyboardScreens_PickStrike7",
        "settings.action/HardwareGroup/KeyboardScreens_InstallVc2008", "settings.action/HardwareGroup/Falcon_InstallDriver",
        // Windows' name for a virtual controller, and a port of Windows MIDI
        // Services.
        "pad/ExtendedCustomRows/Pad_ExtendedOemOverride", "pad/MidiConfigBar/Pad_MidiOutputPort",
        // Read the cursor of a PC.
        "pad/Mapping_MouseCursorSensitivity#row", "pad/Mapping_MousePositionAnchor#row",
        // The colors of a PC's screen.
        "pad/LightbarModeCard/Pad_Lighting_ScreenDisplay", "pad/LightbarModeCard/Pad_Lighting_ScreenArea",
        "pad/LightbarModeCard/Pad_Lighting_ScreenLeft", "pad/LightbarModeCard/Pad_Lighting_ScreenTop",
        "pad/LightbarModeCard/Pad_Lighting_ScreenWidth", "pad/LightbarModeCard/Pad_Lighting_ScreenHeight",
        "pad/LightbarModeCard/Pad_Lighting_ScreenMethod", "pad/LightbarModeCard/Pad_Lighting_ScreenSaturation",
        "pad/LightbarModeCard/Pad_Lighting_RainbowBrightness~2", "pad/LightbarModeCard/Pad_Lighting_ScreenSmoothing",
        "pad/LightbarModeCard/Pad_Lighting_ScreenSpread",
        // A folder of the box, which the visitor's computer cannot open.
        "settings.action/DataGroup/Settings_OpenFolder", "settings.action/DataGroup/Settings_DiagnosticsOpenFolder",
        "settings/DataGroup/Settings_DiagnosticsLogging",
        // FreeTrack is memory shared on a PC, and OpenXR reads a PC's headset.
        "extras/HeadTracking/HeadTrackingFreeTrackReset/Dashboard_HeadTrackingFreeTrack",
        "extras/HeadTracking/HeadTrackingOpenXrReset/Dashboard_HeadTrackingOpenXr",
        "extras/HeadTracking/HeadTrackingOpenXrRuntimeReset/Dashboard_HeadTrackingOpenXrRuntime",
        // Sets the headset's own center, which the box does not read.
        "extras.action/HeadTracking/HeadTrackingPage/Dashboard_HeadTrackingRecenter",
        // The overlays and the magnifier show on the box's own display alone.
        "extras/Overlays/OverlaysPage/Extras_Overlays_Output", "extras/Magnifier/MagnifierMainCard/Pad_Lighting_ScreenDisplay",
        "devices.action/IdentityCard/Devices_ClearModEffects",
        "devices.action/DeviceTools/Devices_DriverRestore", "devices.action/DeviceTools/Handheld_ManageButton",
        // The box lets no other program switch a profile.
        "profiles.card/ExternalControlCard/Profiles_ExternalControlTitle", "profiles.action/AutomationStateHost/Profiles_OpenAutomation",
    };

    /// <summary>The update rows of the Updates card, which show while the box
    /// has an address to ask (PageRoot.HasUpdateAddress).</summary>
    internal static readonly HashSet<string> UpdateIds = new(StringComparer.Ordinal)
    {
        "settings.action/UpdateStatusItem/Settings_CheckNow", "settings.action/UpdateStatusItem/Settings_ReleaseNotes",
        "settings.action/UpdateStatusItem/Settings_InstallAndRestart", "settings/GeneralGroup/Settings_CheckForUpdates",
        "settings/GeneralGroup/Settings_InstallUpdatesAutomatically", "settings/GeneralGroup/Settings_IncludePreReleases",
    };

    internal static bool LeftOut(SearchEntry entry, string id)
    {
        if (entry.ExtraKey != null && (LeftOutExtras.Contains(entry.ExtraKey) || (TileAlone.Contains(entry.ExtraKey) && entry.Kind != SearchKind.Extra))) return true;
        if (LeftOutIds.Contains(id) || (!BoxUpdates.HasFeed && UpdateIds.Contains(id))) return true;
        return entry.At != null && entry.At.AncestorsAndSelf().Any(e => BoxMarkupView.NameOf(e) is { } name && LeftOutScopes.Contains(name));
    }

    // The settings only the box has, in markup such as PadForge's pages have, so
    // that PadForge's own index builder reads them: the page's access code
    // (web/pages/settings.js), the computer's keyboard layout
    // (KeyboardLayouts.cs), a wired Xbox 360 controller's layout
    // (Xbox360Layout.cs) and the display at the box's own port
    // (PageRoot.RemotePlay.cs). The tile names the extra, as on PadForge's page.
    const string Sheet = "<UserControl xmlns=\"http://schemas.microsoft.com/winfx/2006/xaml/presentation\" xmlns:x=\"http://schemas.microsoft.com/winfx/2006/xaml\" "
        + "xmlns:strings=\"clr-namespace:PadForge.Resources.Strings\" xmlns:controls=\"clr-namespace:PadForge.Controls\">";

    static string Words(string key) => "{Binding " + key + ", Source={x:Static strings:Strings.Instance}}";

    static string Picker(string label, string path, string more = "") => $$"""
        <StackPanel {{more}}><TextBlock Style="{StaticResource DzLabel}" Text="{{Words(label)}}"/>
            <ComboBox ItemsSource="{Binding {{path}}.Choices}" DisplayMemberPath="Name" SelectedValuePath="Id" SelectedValue="{Binding {{path}}.Layout}"/>
            <SettingResetButton/></StackPanel>
        """;

    static string Card(string title, string rows) => $$"""
        <Border Style="{StaticResource CardBorder}"><StackPanel><TextBlock Style="{StaticResource CardTitle}" Text="{{Words(title)}}"/>{{rows}}</StackPanel></Border>
        """;

    static readonly Dictionary<SearchPage, string> s_own = new()
    {
        [SearchPage.Pad] = Sheet + Picker("Box_Layout", "Xbox360LayoutBar",
            "Visibility=\"{Binding Xbox360LayoutBar.Shown, Converter={StaticResource BoolToVisibilityConverter}}\"") + "</UserControl>",
        [SearchPage.Settings] = Sheet + $"<StackPanel><StackPanel x:Name=\"GeneralGroup\" controls:SettingSearch.Group=\"{Words("Settings_Group_General")}\">"
            + Card("Dashboard_WebAccessCode", $$"""
                <StackPanel><TextBlock Style="{StaticResource DzLabel}" Text="{{Words("Dashboard_WebAccessCode")}}"/>
                    <Button Content="{{Words("Extras_CopyAddress")}}"/><Button Content="{{Words("Dashboard_WebNewAccessCode")}}"/></StackPanel>
                """) + $"</StackPanel><StackPanel x:Name=\"InputGroup\" controls:SettingSearch.Group=\"{Words("Settings_Group_Input")}\">"
            + Card("Box_KeyboardLayout", Picker("Box_KeyboardLayout", "ComputerKeyboard")) + "</StackPanel></StackPanel></UserControl>",
        [SearchPage.Extras] = Sheet + "<StackPanel><controls:ExtraTile Key=\"RemotePlay\"/><StackPanel x:Name=\"RemotePlayPage\">"
            + Card("Extras_TouchController_Card_Display", $$$"""
                <StackPanel><TextBlock Style="{StaticResource DzLabel}" Text="{{{Words("Box_RemotePlay_UseDisplay")}}}"/>
                    <CheckBox IsChecked="{Binding UsesDisplay}"/><SettingResetButton/></StackPanel>
                <StackPanel Visibility="{Binding HasModes, Converter={StaticResource BoolToVisibilityConverter}}"><TextBlock Style="{StaticResource DzLabel}" Text="{{{Words("Watch_Resolution")}}}"/>
                    <ComboBox ItemsSource="{Binding Modes}" SelectedIndex="{Binding Mode}"/><SettingResetButton/></StackPanel>
                <StackPanel Visibility="{Binding HasHdr, Converter={StaticResource BoolToVisibilityConverter}}"><TextBlock Style="{StaticResource DzLabel}" Text="{{{Words("Box_RemotePlay_Hdr")}}}"/>
                    <CheckBox IsChecked="{Binding UsesHdr}"/><SettingResetButton/></StackPanel>
                """) + "<StackPanel Visibility=\"{Binding HasDisplay, Converter={StaticResource BoolToVisibilityConverter}}\">" + Card("Watch_SoundSettings", $$$"""
                <StackPanel><TextBlock Style="{StaticResource DzLabel}" Text="{{{Words("Pad_RumbleAudio_OutputDevice")}}}"/>
                    <ComboBox ItemsSource="{Binding Outputs}" SelectedIndex="{Binding Output}"/><SettingResetButton/></StackPanel>
                <StackPanel><TextBlock Style="{StaticResource DzLabel}" Text="{{{Words("Watch_Channels")}}}"/>
                    <ComboBox SelectedIndex="{Binding Channels}"/><SettingResetButton/></StackPanel>
                <StackPanel Visibility="{Binding Sound.IsKnown, Converter={StaticResource BoolToVisibilityConverter}}"><TextBlock Style="{StaticResource DzLabel}" Text="{{{Words("Pad_Audio_Eq")}}}"/>
                    <CheckBox IsChecked="{Binding Sound.Shape.EqEnabled}"/><SettingResetButton/></StackPanel>
                <StackPanel Visibility="{Binding Sound.IsStereo, Converter={StaticResource BoolToVisibilityConverter}}"><TextBlock Style="{StaticResource DzLabel}" Text="{{{Words("Pad_Audio_Crossfeed")}}}"/>
                    <ComboBox SelectedIndex="{Binding Sound.Shape.CrossfeedLevel}"/><SettingResetButton/></StackPanel>
                <StackPanel Visibility="{Binding Sound.IsKnown, Converter={StaticResource BoolToVisibilityConverter}}"><TextBlock Style="{StaticResource DzLabel}" Text="{{{Words("Pad_Audio_Limiter")}}}"/>
                    <CheckBox IsChecked="{Binding Sound.Shape.LimiterEnabled}"/><SettingResetButton/></StackPanel>
                """) + "</StackPanel></StackPanel></StackPanel></UserControl>",
    };

    // Past every place of PadForge's own markup, since a place is known by its
    // page and its order.
    const int OwnOrder = 1000000;

    /// <summary>The entries of the settings only the box has.</summary>
    internal static IEnumerable<SearchEntry> Own() => SearchIndexBuilder.Build(s_own).Select(e => e with { Order = OwnOrder + e.Order });

    /// <summary>Whether an entry reads Remote Play's own data on the box
    /// (RemotePlayRoot), which PadForge's Extras page has not got.</summary>
    internal static bool OnRemotePlay(SearchEntry entry) => entry.Order >= OwnOrder && entry.ExtraKey == "RemotePlay";

    /// <summary>An index without what the box leaves out.</summary>
    internal static IReadOnlyList<SearchEntry> Kept(IReadOnlyList<SearchEntry> index)
    {
        if (index == null) return null;
        var ids = SearchIds.Assign(index);
        return index.Where(e => !LeftOut(e, ids[e])).ToList();
    }

    static CultureInfo s_language;
    static readonly Dictionary<string, string> s_words = new(StringComparer.Ordinal), s_english = new(StringComparer.Ordinal);

    /// <summary>A key's words in the language picked, and its words in English
    /// as the box has them (PlatformWords.cs). A query reads some two thousand
    /// of them for each letter, so each is looked up once. The model thread's
    /// own, where every query runs.</summary>
    internal static string Word(string key)
    {
        var language = CultureInfo.CurrentUICulture;
        if (!language.Equals(s_language)) s_words.Clear();
        s_language = language;
        if (!s_words.TryGetValue(key, out string word)) s_words[key] = word = Strings.Get(key);
        return word;
    }

    internal static string EnglishWord(string key)
    {
        if (!s_english.TryGetValue(key, out string word))
            s_english[key] = word = PlatformWords.Of(key, CultureInfo.InvariantCulture) ?? Strings.ResourceManager.GetString(key, CultureInfo.InvariantCulture);
        return word;
    }

    static Task<(IReadOnlyList<SearchEntry> Pages, IReadOnlyList<SearchEntry> Dialogs)> s_index;

    /// <summary>Makes the pages' index and the dialogs' catalog on a worker
    /// (SearchService.BuildIndex), once. The first page to open starts it, so
    /// the box's own start does not wait for it.</summary>
    internal static Task<(IReadOnlyList<SearchEntry> Pages, IReadOnlyList<SearchEntry> Dialogs)> Start() => s_index ??= Task.Run(()
        => SearchService.BuildApart(() => Kept(SearchIndexBuilder.Build(SearchSources.Load())).Concat(Own()).ToList(), () => SearchIndexBuilder.BuildCatalog(SearchSources.LoadCatalog())));
}

/// <summary>One page's Search: PadForge's service and view model, wired as
/// MainWindow.WireSearch wires them. Runs on the model thread.</summary>
internal sealed class PageSearch
{
    readonly Dispatcher _dispatcher;
    readonly MainViewModel _main;
    readonly ObjectIds _ids;
    readonly Action<string, Action<Utf8JsonWriter>> _tell;
    internal readonly SearchService Service;
    internal readonly SearchViewModel View;
    bool _open;
    int _seq;

    internal PageSearch(Dispatcher dispatcher, MainViewModel main, ObjectIds ids, Action<string, Action<Utf8JsonWriter>> tell, RemotePlayRoot remotePlay)
    {
        _dispatcher = dispatcher;
        _main = main;
        _ids = ids;
        _tell = tell;
        // Each page's data, as MainWindow gives it. A controller's page has its
        // controller's, which each of its entries names.
        var pages = new Dictionary<SearchPage, System.Windows.FrameworkElement>
        {
            [SearchPage.Settings] = new System.Windows.Controls.UserControl { DataContext = main.Settings },
            [SearchPage.Extras] = new System.Windows.Controls.UserControl { DataContext = main.Dashboard },
            [SearchPage.Devices] = new System.Windows.Controls.UserControl { DataContext = main.Devices },
            [SearchPage.Profiles] = new System.Windows.Controls.UserControl { DataContext = main.Settings },
        };
        Service = new SearchService(main, page => pages.GetValueOrDefault(page)) { RemotePlay = remotePlay };
        View = new SearchViewModel(Service.Query, () =>
        {
            if (!_open) return;
            Service.RefreshAvailability(otherControllers: false);
            ReadOthersLater();
        });
        // The last notice of a run (SearchViewModel.Run).
        View.PropertyChanged += (_, e) =>
        {
            if (_open && e.PropertyName == nameof(SearchViewModel.HasNoResultsText)) Send();
        };
        var index = BoxSearch.Start();
        if (index.IsCompleted) Take(index.Result);
        else index.ContinueWith(done => _dispatcher.BeginInvoke(new Action(() =>
        {
            Take(done.Result);
            if (!_open) return;
            // IndexBuilt's steps (WireSearch).
            Service.RefreshAvailability(otherControllers: false);
            View.Run(keepSelection: true);
            ReadOthersLater();
        })), TaskScheduler.Default);
    }

    void Take((IReadOnlyList<SearchEntry> Pages, IReadOnlyList<SearchEntry> Dialogs) index)
    {
        if (index.Pages != null) Service.SetIndex(index.Pages);
        if (index.Dialogs != null) Service.SetDialogs(index.Dialogs);
    }

    /// <summary>OpenSearch: the controller page shown last is the bound one, or
    /// the first controller made when there is none. Which entries show is read
    /// now, and the other controllers once the first answer has gone.</summary>
    internal void Open(string words, int seq, int slot)
    {
        _seq = seq;
        _open = true;
        static bool Made(int i) => i >= 0 && i < InputManager.MaxPads && SettingsManager.SlotCreated[i];
        if (!Made(slot)) slot = _main.NavControllerItems.Select(n => n.PadIndex).FirstOrDefault(Made, -1);
        Service.BoundPad = slot >= 0 && slot < _main.Pads.Count ? _main.Pads[slot] : null;
        Service.RefreshAvailability(otherControllers: false);
        if (View.Query == (words ?? string.Empty)) View.Run();
        else View.Query = words;
        ReadOthersLater();
    }

    /// <summary>The words typed. The answer goes out even when they are the
    /// words it had, since the page waits for one.</summary>
    internal void Words(string words, int seq)
    {
        if (!_open) return;
        _seq = seq;
        if (View.Query == (words ?? string.Empty)) Send();
        else View.Query = words;
    }

    internal void Close() => _open = false;

    void ReadOthersLater() => Service.ReadOtherControllersLater(_dispatcher, () => _open, () => View.Run(keepSelection: true));

    /// <summary>The results as SearchPanel.xaml binds them, each with its
    /// place.</summary>
    void Send() => _tell("search", w =>
    {
        w.WriteNumber("seq", _seq);
        w.WriteString("none", View.NoResultsText);
        w.WriteStartArray("rows");
        foreach (var r in View.Results)
        {
            w.WriteStartObject();
            w.WriteString("group", r.GroupLabel);
            w.WriteString("title", r.Title);
            if (r.Qualifier.Length > 0) w.WriteString("qualifier", r.Qualifier);
            if (r.Where.Length > 0) w.WriteString("where", r.Where);
            if (r.Value.Length > 0) w.WriteString("value", r.Value);
            if (r.ValueIsNumber) w.WriteBoolean("number", true);
            w.WriteString("said", r.AutomationName);
            w.WritePropertyName("go");
            WritePlace(w, r);
            w.WriteEndObject();
        }
        w.WriteEndArray();
    });

    /// <summary>Where a result opens (SearchNavigator.Open).</summary>
    internal void WritePlace(Utf8JsonWriter w, SearchResult r)
    {
        w.WriteStartObject();
        w.WriteString("to", r.Target.ToString());
        switch (r.Target)
        {
            case SearchTarget.Page: w.WriteString("tag", (string)r.Payload); break;
            case SearchTarget.Controller: w.WriteNumber("pad", (int)r.Payload); break;
            case SearchTarget.Device or SearchTarget.Profile: w.WriteNumber("id", _ids.Of(r.Payload)); break;
            case SearchTarget.Macro when r.Payload is ValueTuple<int, MacroItem> macro:
                w.WriteNumber("pad", macro.Item1);
                w.WriteNumber("id", _ids.Of(macro.Item2));
                break;
            case SearchTarget.Docs: w.WriteString("query", (string)r.Payload); break;
            case SearchTarget.Entry: WriteEntry(w, r.Entry, r.Payload, r.Pad); break;
        }
        w.WriteEndObject();
    }

    /// <summary>The tab an entry stands on. The index gives an item of the
    /// menu on a macro's or a touch menu's own page no tab, though each page is
    /// one of the section's two tabs.</summary>
    static int Tab(SearchEntry entry) => entry.Kind != SearchKind.MenuItem || entry.Tab >= 0 ? entry.Tab : SearchService.MenuOwnerOf(entry) switch
    {
        "MacroMoreButton" => PadViewModel.MacrosTabIndex,
        "MenuMoreButton" => PadViewModel.MenusTabIndex,
        _ => -1,
    };

    internal void WriteEntry(Utf8JsonWriter w, SearchEntry entry, object payload, PadViewModel pad)
    {
        w.WriteString("page", entry.Page.ToString());
        w.WriteString("kind", entry.Kind.ToString());
        if (pad != null) w.WriteNumber("pad", pad.PadIndex);
        if (entry.Section >= 0) w.WriteNumber("section", entry.Section);
        if (Tab(entry) is >= 0 and var tab) w.WriteNumber("tab", tab);
        if (entry.ExtraKey != null) w.WriteString("extra", entry.ExtraKey);
        if (SearchService.GroupOf(entry.At)?.Key is { } group) w.WriteString("group", group);
        if (entry.LabelSource == SearchLabelSource.Button) w.WriteBoolean("button", true);
        if (entry.ItemsList != null) w.WriteString("list", entry.ItemsList);
        else if (entry.Kind == SearchKind.MenuItem && SearchService.MenuOwnerOf(entry) is { } owner) w.WriteString("owner", owner);
        if (entry.AutomationId != null) w.WriteString("ownId", entry.AutomationId);
        if (entry.TargetAutomationId != null) w.WriteString("inputId", entry.TargetAutomationId);
        int nth;
        if (entry.RowOptions)
        {
            (var row, nth) = Service.RowOf(entry, pad);
            w.WriteBoolean("option", true);
            if (row != null) w.WriteNumber("row", _ids.Of(row));
            payload = row;
        }
        else nth = Service.NthOf(entry, payload, pad);
        var (label, qualifier, card) = Service.WordsOf(entry, payload, pad);
        w.WriteString("label", label);
        if (qualifier.Length > 0) w.WriteString("qualifier", qualifier);
        if (card.Length > 0) w.WriteString("card", card);
        if (nth > 0) w.WriteNumber("nth", nth);
    }
}
