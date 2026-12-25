// The assistants' catalog on the box. PadForge's catalog (Services/Automation/
// Assistant/AssistantCatalog.cs) walks the window's drawn controls: Search's
// index of each page's markup, the open dialogs and the menus. The box draws no
// window of its own, so this one holds the settings of the pages' markup, read
// and written through their bindings (BoxAssistantMarkup.cs), and PadForge's
// live objects (Services/Catalog/LiveCatalog.cs): the pages by name, the
// devices, the controllers, the profiles, the macros and the items PadForge's
// own view models give it. Each has PadForge's own class of who may change it.
// The index, the IDs, the words, the places and the scores are Search's own
// (Search/SearchService.cs). A page's cards, sections and buttons, the menus and
// the dialogs are not in it, since a program can do nothing with them where no
// window stands. A tool that needs the window answers as PadForge answers for a
// place its page does not show. Each member follows AssistantCatalog's lines,
// named beside it.
#nullable disable
using System.Collections;
using System.Globalization;
using System.IO;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Data;
using PadForge.Common;
using PadForge.Common.Input;
using PadForge.Search;
using PadForge.Services.Automation;
using PadForge.Services.Catalog;
using PadForge.ViewModels;

namespace BoxModel;

internal sealed class BoxAssistantCatalog : IAssistantCatalog
{
    private readonly MainViewModel _vm;
    private readonly Dictionary<SearchPage, FrameworkElement> _pages;
    private readonly SearchService _service;

    internal BoxAssistantCatalog(MainViewModel vm)
    {
        _vm = vm;
        // Each page's data, as MainWindow gives it (MainWindow.xaml.cs 348-351).
        // The controller page has its controller's, which each place names.
        _pages = new()
        {
            [SearchPage.Settings] = new UserControl { DataContext = vm.Settings },
            [SearchPage.Extras] = new UserControl { DataContext = vm.Dashboard },
            [SearchPage.Devices] = new UserControl { DataContext = vm.Devices },
            [SearchPage.Profiles] = new UserControl { DataContext = vm.Settings },
        };
        _service = new SearchService(vm, page => _pages.GetValueOrDefault(page));
        vm.Dashboard.PropertyChanged += (_, e) =>
        {
            if (e.PropertyName == nameof(DashboardViewModel.IsAutomationRunning) && vm.Dashboard.IsAutomationRunning) StartIndex();
        };
    }

    // ---- The places

    /// <summary>One place of the catalog, read now (112-126).</summary>
    private sealed class Place
    {
        public string Id;
        public LiveEntry Live;
        public SearchEntry Entry;
        public object Item;
        public PadViewModel Pad;
        public BoxMarkupView View;
        public bool Showing = true;

        public LiveItem LiveItem => Live?.Payload as LiveItem;
        public object Data => View?.Data;
        public System.Xml.Linq.XElement Row => BoxMarkupView.RowOf(Entry?.At);
    }

    /// <summary>The extras the box's page has, whose settings the catalog
    /// holds. Automation's own page is the user's alone, as its markup
    /// says.</summary>
    private static readonly HashSet<string> s_extras = new(StringComparer.Ordinal)
        { "WebController", "HeadTracking", "GameTelemetry", "TwitchChat", "RemoteLink", "MotionServer", "Automation" };

    private Task<IReadOnlyList<SearchEntry>> _index;

    /// <summary>Builds the index on a worker once Automation runs, as Search
    /// does once PadForge's window has loaded (SearchService.cs 76-93). A board
    /// reads the pages' markup for seconds, which the page would wait
    /// out.</summary>
    private Task<IReadOnlyList<SearchEntry>> StartIndex() => _index ??= Task.Run<IReadOnlyList<SearchEntry>>(() => SearchIndexBuilder.Build(SearchSources.Load()));

    /// <summary>EnsureIndex (128-132) for the five pages.</summary>
    private void EnsureIndex()
    {
        if (_service.Index.Count == 0) _service.SetIndex(StartIndex().GetAwaiter().GetResult());
    }

    /// <summary>NumberOf (134-139).</summary>
    private static int? NumberOf(PadViewModel pad)
    {
        if (pad == null) return null;
        int n = SettingsManager.SlotOrders.GetGlobalSlotNumber(pad.PadIndex);
        return n > 0 ? n : pad.PadIndex + 1;
    }

    /// <summary>DeviceOf (223-231).</summary>
    private string DeviceOf(SearchEntry entry, PadViewModel pad)
    {
        if (entry.Page == SearchPage.Devices)
            return _vm.Devices?.SelectedDevice is { } row ? AutomationDevices.IdOf(row.InstanceGuid) : null;
        if (entry.Page == SearchPage.Pad && pad?.SelectedMappedDevice is { } picked && picked.InstanceGuid != Guid.Empty)
            return AutomationDevices.IdOf(picked.InstanceGuid);
        return null;
    }

    /// <summary>The controllers made, the one the page shows first and the rest
    /// in the sidebar's order (SearchService.cs 312-318).</summary>
    private List<PadViewModel> PadsMade()
    {
        static bool Made(PadViewModel p) => p != null && p.PadIndex >= 0 && p.PadIndex < InputManager.MaxPads && SettingsManager.SlotCreated[p.PadIndex];
        var pads = new List<PadViewModel>();
        if (PadShown() is { } shown && Made(shown)) pads.Add(shown);
        foreach (int index in _vm.NavControllerItems.Select(n => n.PadIndex).Concat(Enumerable.Range(0, InputManager.MaxPads)))
            if (index >= 0 && index < _vm.Pads.Count && Made(_vm.Pads[index]) && !pads.Contains(_vm.Pads[index])) pads.Add(_vm.Pads[index]);
        return pads;
    }

    /// <summary>The controller the box's page last moved to.</summary>
    private PadViewModel PadShown()
        => _vm.SelectedNavTag is { } tag && tag.StartsWith("Pad", StringComparison.Ordinal)
            && int.TryParse(tag.AsSpan(3), NumberStyles.None, CultureInfo.InvariantCulture, out int one) && one > 0 && one <= _vm.Pads.Count ? _vm.Pads[one - 1] : null;

    /// <summary>Every place of the catalog (262-289). A controller's setting is
    /// kept for the first controller that shows it
    /// (SearchService.RefreshAvailability).</summary>
    private List<Place> Places()
    {
        EnsureIndex();
        var list = new List<Place>();
        foreach (var (page, element) in _pages) AddPage(list, page, element.DataContext, null, null);
        var taken = new HashSet<(SearchEntry, string, string)>();
        foreach (var pad in PadsMade()) AddPage(list, SearchPage.Pad, pad, pad, taken);
        foreach (var live in LiveCatalog.Entries(_vm)) list.Add(new Place { Live = live, Id = live.Id });
        return list;
    }

    /// <summary>The settings a page shows now, on its data, and for a card per
    /// item on each item (SearchService.ReadEntries, 380-452).</summary>
    private void AddPage(List<Place> list, SearchPage page, object data, PadViewModel pad, HashSet<(SearchEntry, string, string)> taken)
    {
        if (data == null || (page == SearchPage.Devices && _vm.Devices?.SelectedDevice == null)) return;
        var view = new BoxMarkupView(data);
        var items = new Dictionary<object, BoxMarkupView>(ReferenceEqualityComparer.Instance);
        List<MappingItem> rows = null;

        void Add(SearchEntry entry, object item, int? index, BoxMarkupView on)
        {
            object words = item ?? data;
            if (taken != null && !taken.Add((entry, SearchLocator.LabelText(entry.Label, words) ?? string.Empty, SearchLocator.LabelText(entry.Qualifier, words) ?? string.Empty))) return;
            list.Add(new Place
            {
                Entry = entry, Item = item, Pad = pad, View = on,
                Id = SearchIds.With(_service.IdOf(entry), pad == null ? null : NumberOf(pad), index, DeviceOf(entry, pad)),
            });
        }

        foreach (var entry in _service.Index)
        {
            if (entry.Page != page || entry.Kind != SearchKind.Setting || entry.At == null) continue;
            if (page == SearchPage.Extras && entry.ExtraKey != null && !s_extras.Contains(entry.ExtraKey)) continue;
            // IsTabAvailable (PadPage.xaml.cs 1570-1578) for the two parts it
            // names. The groups' own rules are read with the rest.
            if (entry.Tab == PadViewModel.OutputTabIndex && pad?.OutputTabVisible != true) continue;
            if (entry.Tab == PadViewModel.BassShakersTabIndex && pad?.RumbleAudioTabVisible != true) continue;
            if (entry.RowOptions)
            {
                rows ??= pad?.RowsOfSlot.ToList() ?? new List<MappingItem>();
                if (rows.Any(r => entry.ItemGates.All(g => (g.ConverterKey == null || BoxMarkupView.Converter(g.ConverterKey) != null)
                        && BindingProbe.Passes(r, g, BoxMarkupView.Converter)))) Add(entry, null, null, view);
                continue;
            }
            if (entry.ItemsPath != null)
            {
                if (BindingProbe.Read(data, entry.ItemsPath) is not IEnumerable each) continue;
                int i = 0;
                foreach (object item in each)
                {
                    if (!items.TryGetValue(item, out var on)) items[item] = on = new BoxMarkupView(item, view);
                    if (on.Shows(entry.At)) Add(entry, item, i, on);
                    i++;
                }
                continue;
            }
            if (view.Shows(entry.At)) Add(entry, null, null, view);
        }
    }

    /// <summary>Resolve (348-379), and Unknown's words (381-382). An ID that
    /// names a controller is looked up on that controller's page, whichever
    /// controller shows the setting first.</summary>
    private Place Resolve(string id, List<Place> all)
    {
        string want = id?.Trim() ?? string.Empty;
        if (want.Length == 0) throw Unknown(id);
        if (all.FirstOrDefault(p => string.Equals(p.Id, want, StringComparison.Ordinal)) is { } found) return found;
        if (SearchIds.TryRead(want, out string bare, out int? controller, out int? item, out string device))
        {
            if (controller != null && PadsMade().FirstOrDefault(p => NumberOf(p) == controller) is { } pad)
            {
                var own = new List<Place>();
                AddPage(own, SearchPage.Pad, pad, pad, null);
                found = own.FirstOrDefault(p => string.Equals(p.Id, want, StringComparison.Ordinal))
                    ?? (device != null ? null : own.FirstOrDefault(p => _service.IdOf(p.Entry) == bare
                        && SearchIds.TryRead(p.Id, out _, out _, out int? i, out _) && i == item));
                if (found != null) return found;
            }
            if (bare == want && all.FirstOrDefault(p => p.Entry != null && _service.IdOf(p.Entry) == want) is { } first) return first;
            // An ID of the index for a controller, item or device that does not
            // show it now: named, and not showing.
            if (_service.Index.FirstOrDefault(e => e.Kind == SearchKind.Setting && _service.IdOf(e) == bare) is { } entry)
                return new Place { Entry = entry, Id = want, Showing = false };
        }
        throw Unknown(id);
    }

    private static AssistantRefusal Unknown(string id)
        => new("unknown-setting", "Nothing in PadForge has the ID " + id + ". find gives IDs.");

    /// <summary>WithDevice and WithDrivenBy (386-431): the device an ID names is
    /// the one its page shows for the length of <paramref name="work"/>.</summary>
    private T WithDevice<T>(string id, Func<T> work)
    {
        SearchIds.TryRead(id?.Trim(), out string bare, out int? controller, out _, out string device);
        if (device == null || bare == null) return work();
        if (controller != null && bare.StartsWith("pad/", StringComparison.Ordinal))
        {
            if (_vm.Pads.FirstOrDefault(p => NumberOf(p) == controller) is not { } pad) return work();
            string number = controller.Value.ToString(CultureInfo.InvariantCulture);
            var picked = pad.MappedDevices.FirstOrDefault(m => AutomationDevices.IdOf(m.InstanceGuid) == device)
                ?? throw new AssistantRefusal("unknown-device", "Controller " + number + " has no device with the ID " + device
                    + ". read of controller/" + number + " gives its settings' IDs.");
            var shown = pad.SelectedMappedDevice;
            if (ReferenceEquals(shown, picked)) return work();
            pad.SelectedMappedDevice = picked;
            try { return work(); }
            finally { pad.SelectedMappedDevice = shown; }
        }
        if (_vm.Devices is not { } devices || !(bare.StartsWith("devices/", StringComparison.Ordinal) || bare.StartsWith("devices.", StringComparison.Ordinal))) return work();
        var row = devices.Devices?.FirstOrDefault(r => AutomationDevices.IdOf(r.InstanceGuid) == device)
            ?? throw new AssistantRefusal("unknown-device", "No device has the ID " + device + ". list_devices gives them.");
        var before = devices.SelectedDevice;
        if (ReferenceEquals(before, row)) return work();
        devices.SelectedDevice = row;
        try { return work(); }
        finally { devices.SelectedDevice = before; }
    }

    // ---- Describing a place

    /// <summary>ClassOf (498-522): the markup's class for a setting, where none
    /// reads as the user's own (ReachOf, 80-81), a live item's own, and free for
    /// the objects PadForge lists itself.</summary>
    private static (ReachClass Class, ReachReason Why) ClassOf(Place p)
    {
        var (cls, why) = p.Entry != null ? (p.Entry.Reach, p.Entry.Why) : p.LiveItem is { } item ? (item.Reach, item.Why) : (ReachClass.Free, ReachReason.None);
        return (cls == ReachClass.Unset ? ReachClass.UsersOwn : cls, why);
    }

    /// <summary>KindWord (433-454).</summary>
    private static string KindOf(Place p) => p.Entry != null ? "setting" : p.Live.Kind switch
    {
        LiveKind.Device => "device",
        LiveKind.Controller => "controller",
        LiveKind.Profile => "profile",
        LiveKind.Macro => "macro",
        LiveKind.Plugin => "plugin",
        LiveKind.PluginDeclaration => "plugin_setting",
        LiveKind.Action => "action",
        LiveKind.MenuItem => "menu_item",
        LiveKind.Page => "page",
        _ => "setting",
    };

    /// <summary>WordsOf (524-535).</summary>
    private static string WordsOf(Place p)
    {
        if (p.Live != null) return p.Live.Name;
        string title = SearchLocator.LabelText(p.Entry.Label, p.Data) ?? string.Empty;
        string qualifier = SearchLocator.LabelText(p.Entry.Qualifier, p.Data);
        if (title.Length == 0 && p.Entry.Name != null) title = SearchLocator.LabelText(p.Entry.Name, p.Data) ?? string.Empty;
        if (title.Length == 0 && p.Entry.AutomationId != null) title = p.Entry.AutomationId;
        return string.IsNullOrEmpty(qualifier) ? title : title + " " + qualifier;
    }

    /// <summary>A setting as Search knows it, with the name of its section on
    /// the controller page (SearchService.cs 399).</summary>
    private SearchService.Shown ShownOf(Place p)
    {
        var section = p.Entry.Page != SearchPage.Pad || p.Entry.Section < 0 ? null
            : _service.Index.FirstOrDefault(e => e.Kind == SearchKind.Section && e.Section == p.Entry.Section);
        return new SearchService.Shown(p.Entry, p.Item, null, p.Pad, section == null ? null : SearchLocator.LabelText(section.Label, p.Pad), null);
    }

    /// <summary>WhereOf (537-560). A setting its page does not show now has the
    /// page's name alone (543).</summary>
    private string WhereOf(Place p)
        => p.Live != null ? p.LiveItem?.Where ?? p.Live.Where ?? string.Empty
            : p.Showing ? _service.WhereFor(ShownOf(p)) : PageName(p.Entry.Page);

    /// <summary>PageName (467-482) for the pages the index holds.</summary>
    private static string PageName(SearchPage page)
    {
        var s = PadForge.Resources.Strings.Strings.Instance;
        return page switch
        {
            SearchPage.Pad => s.Home_Controllers,
            SearchPage.Settings => s.Settings_Title,
            SearchPage.Extras => s.Extras_Title,
            SearchPage.Devices => s.Devices_Title,
            SearchPage.Profiles => s.Profiles_Title,
            _ => string.Empty,
        };
    }

    /// <summary>Describe (572-625), read through the scrubber as there. A place
    /// the user alone reaches gives no value.</summary>
    private AssistantPlace Describe(Place p)
    {
        var (cls, _) = ClassOf(p);
        var place = new AssistantPlace
        {
            Id = p.Id,
            Kind = KindOf(p),
            Name = AutomationReadScrub.Text(WordsOf(p)),
            Where = WhereOf(p),
            Showing = p.Showing,
            UnderMore = p.Entry?.UnderMore ?? false,
            Reach = AutomationReadScrub.ReachWord(cls),
        };
        if (p.Entry != null) place.Help = AutomationReadScrub.Text(SearchLocator.LabelText(p.Entry.Help, p.Data));
        if (p.Live?.Payload is DeviceRowViewModel row && SettingsManager.FindDeviceByInstanceGuid(row.InstanceGuid) is { } ud)
            place.Maker = OutsideText.Of(AssistantDeviceMaker.Of(ud));
        if (p.LiveItem?.Help is { Length: > 0 } help) place.Help = AutomationReadScrub.Text(help);
        if (cls == ReachClass.UsersOwn) return place;
        if (p.LiveItem is { } item)
        {
            place.Opens = item.Opens;
            DescribeItem(item, place, cls);
        }
        else if (p.Entry != null && p.Showing && !p.Entry.RowOptions) DescribeValue(p, place, cls);
        return place;
    }

    /// <summary>DescribeValue (695-782): a setting's value, its kind, its range
    /// or choices and whether its input takes a change now.</summary>
    private static void DescribeValue(Place p, AssistantPlace place, ReachClass cls)
    {
        var s = PadForge.Resources.Strings.Strings.Instance;
        place.Enabled = p.View.Enabled(p.Entry.At);
        var value = p.Entry.Value;
        switch (value?.Kind)
        {
            case SearchValueKind.Number:
            {
                place.Takes = "number";
                (place.Minimum, place.Maximum) = p.View.RangeOf(p.Row, value);
                place.Unit = value.UnitKey != null ? PadForge.Resources.Strings.Strings.Get(value.UnitKey) : value.UnitText;
                object raw = BindingProbe.Read(p.Data, value.Path, BoxMarkupView.Converter(value.ConverterKey));
                string number = BindingProbe.Format(raw, value.StringFormat);
                place.ValueText = AutomationReadScrub.ForReach(cls, string.IsNullOrEmpty(number) || string.IsNullOrEmpty(place.Unit) ? number : number + " " + place.Unit);
                if (TryNumber(raw, out double n)) place.Value = JsonSerializer.SerializeToElement(n);
                return;
            }
            case SearchValueKind.Switch:
                place.Takes = "switch";
                if (BindingProbe.Read(p.Data, value.Path) is not bool on) return;
                place.Value = JsonSerializer.SerializeToElement(on);
                place.ValueText = on ? s.Common_On : s.Common_Off;
                return;
        }
        // A picker, by the index or by the row's own control, and a text box
        // the index reads no value of.
        if (p.View.PickerOf(p.Row) is { } picker)
        {
            place.Takes = "choice";
            place.Choices = picker.Words.Take(MostChildren).ToList();
            int at = picker.Picked();
            if (at < 0) return;
            place.ValueText = AutomationReadScrub.ForReach(cls, picker.Words[at]);
            place.Value = JsonSerializer.SerializeToElement(place.ValueText);
        }
        else if (value == null && TextOf(p) is { } text)
        {
            place.Takes = "text";
            place.ValueText = AutomationReadScrub.ForReach(cls, BindingProbe.Read(p.View.DataOf(text.Box), text.Path)?.ToString());
            if (place.ValueText != null) place.Value = JsonSerializer.SerializeToElement(place.ValueText);
        }
    }

    /// <summary>The row's text box and the path its text is bound to, for a row
    /// with no other value.</summary>
    private static (System.Xml.Linq.XElement Box, string Path)? TextOf(Place p)
    {
        var box = p.Row?.Descendants().FirstOrDefault(e => BoxMarkupView.Local(e) == "TextBox" && BoxMarkupView.Attr(e, "IsReadOnly") != "True");
        return box != null && SearchIndexBuilder.Binding.Parse(BoxMarkupView.Attr(box, "Text")) is { IsPlainPath: true, ConverterKey: null } b ? (box, b.Path) : null;
    }

    /// <summary>TryNumber (838-855).</summary>
    private static bool TryNumber(object raw, out double number)
    {
        number = 0;
        if (raw is string text) return double.TryParse(text, NumberStyles.Float, CultureInfo.CurrentCulture, out number) || double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out number);
        if (raw is not IConvertible convertible) return false;
        try { number = convertible.ToDouble(CultureInfo.InvariantCulture); return !double.IsNaN(number); }
        catch (Exception e) when (e is FormatException or InvalidCastException) { return false; }
    }

    /// <summary>DescribeItem (636-667), and SafeRead (627-631): a live item's
    /// value, kind, range and choices.</summary>
    private static void DescribeItem(LiveItem item, AssistantPlace place, ReachClass cls)
    {
        string read;
        try { read = item.Read?.Invoke(); }
        catch (Exception) { read = null; }
        string raw = AutomationReadScrub.ForReach(cls, read);
        place.Takes = item.Takes ?? (item.Write != null ? "text" : null);
        place.Minimum = item.Minimum;
        place.Maximum = item.Maximum;
        place.Unit = item.Unit;
        if (item.Choices != null)
        {
            IReadOnlyList<string> choices;
            try { choices = item.Choices(); }
            catch (Exception) { choices = null; }
            place.Choices = choices?.Take(MostChildren).Select(c => AutomationReadScrub.Text(c) ?? string.Empty).ToList();
        }
        place.ValueText = raw;
        if (raw == null) return;
        var s = PadForge.Resources.Strings.Strings.Instance;
        switch (place.Takes)
        {
            case "switch" when bool.TryParse(raw, out bool on):
                place.Value = JsonSerializer.SerializeToElement(on);
                place.ValueText = on ? s.Common_On : s.Common_Off;
                break;
            case "number" when double.TryParse(raw, NumberStyles.Float, CultureInfo.InvariantCulture, out double number):
                place.Value = JsonSerializer.SerializeToElement(number);
                place.ValueText = item.Unit == null ? raw : raw + " " + item.Unit;
                break;
            default:
                if (item.Write != null || place.Takes != null) place.Value = JsonSerializer.SerializeToElement(raw);
                break;
        }
    }

    /// <summary>Kinds (461-465).</summary>
    private static readonly string[] Kinds =
    {
        "setting", "action", "card", "section", "part", "extra", "page", "dialog", "menu_item",
        "device", "controller", "profile", "macro", "plugin", "plugin_setting",
    };

    /// <summary>MostChildren (1009).</summary>
    private const int MostChildren = 400;

    /// <summary>Find (957-978).</summary>
    public AssistantFound Find(string words, string kind, int most)
    {
        string q = (words ?? string.Empty).Trim();
        string k = string.IsNullOrWhiteSpace(kind) ? null : kind.Trim().ToLowerInvariant();
        if (k != null && Array.IndexOf(Kinds, k) < 0)
            throw new AssistantRefusal("bad-argument", "kind is one of " + string.Join(", ", Kinds) + ".");
        if (q.Length == 0 && k == null) throw new AssistantRefusal("bad-argument", "Give words from the place's name or where it is, or a kind.");
        var scored = new List<(Place Place, int Score, int Order)>();
        int order = 0;
        foreach (var p in Places())
        {
            order++;
            if (k != null && KindOf(p) != k) continue;
            int score = q.Length == 0 ? 1 : Score(p, q);
            if (score > 0) scored.Add((p, score, order));
        }
        var picked = scored.OrderByDescending(s => s.Score).ThenBy(s => s.Order).Take(Math.Max(1, most)).Select(s => Describe(s.Place)).ToList();
        return new AssistantFound { Places = picked, LeftOut = Math.Max(0, scored.Count - picked.Count) };
    }

    /// <summary>Score (980-1000).</summary>
    private int Score(Place p, string q)
    {
        string scrubbed = AutomationReadScrub.Text(WordsOf(p)), where = AutomationReadScrub.Text(WhereOf(p));
        if (p.Entry == null) return string.IsNullOrEmpty(p.Live.Name) ? 0 : SearchMatcher.Score(q, scrubbed, where, null);
        int score = _service.ScoreFor(ShownOf(p), q);
        return score > 0 && p.Entry.Page == SearchPage.Devices && SearchMatcher.Score(q, scrubbed, where, SearchLocator.EnglishText(p.Entry.Label)) == 0 ? 0 : score;
    }

    /// <summary>Read and ReadNow (1011-1156): the place, and what is under it.
    /// Under a page and a controller stand their settings, which PadForge lists
    /// by the cards and sections between. No lines and no lists, which are read
    /// off the drawn page.</summary>
    public AssistantRead Read(string id) => WithDevice(id, () =>
    {
        var all = Places();
        var p = Resolve(id, all);
        var read = new AssistantRead { Place = Describe(p), Docs = AssistantDocs.PageFor(p.Entry, p.Live) };
        if (ClassOf(p).Class == ReachClass.UsersOwn || p.Live == null) return read;
        string prefix = p.Id + "/";
        bool Item(Place c, string start) => c.LiveItem is { } li && li.Id.StartsWith(start, StringComparison.Ordinal);
        IEnumerable<Place> under;
        switch (p.Live.Kind)
        {
            // 1078-1080.
            case LiveKind.Page:
                string tag = (p.Live.Payload as string)?.ToLowerInvariant();
                under = all.Where(c => Item(c, tag + "/") || (c.Entry != null && c.Pad == null && SearchIds.PageWord(c.Entry.Page) == tag));
                break;
            // 1087-1093.
            case LiveKind.Controller:
                string number = p.Id.Substring("controller/".Length);
                int index = (int)p.Live.Payload;
                var own = new List<Place>();
                if (index >= 0 && index < _vm.Pads.Count) AddPage(own, SearchPage.Pad, _vm.Pads[index], _vm.Pads[index], null);
                under = all.Where(c => (c.Live?.Kind == LiveKind.Macro && c.Id.StartsWith("macro/c" + number + "/", StringComparison.Ordinal)) || Item(c, "row/c" + number + "/"))
                    .Concat(own.Where(c => !c.Entry.RowOptions));
                break;
            // 1094-1123: its own settings, read while the page shows it.
            case LiveKind.Device when p.Live.Payload is DeviceRowViewModel row && _vm.Devices is { } devices && !ReferenceEquals(devices.SelectedDevice, row):
                var before = devices.SelectedDevice;
                devices.SelectedDevice = row;
                try { read.Children = DeviceChildren(Places(), prefix); }
                finally { devices.SelectedDevice = before; }
                return read;
            case LiveKind.Device:
                read.Children = DeviceChildren(all, prefix);
                return read;
            // 1141-1144.
            default:
                under = all.Where(c => Item(c, prefix) || (p.LiveItem is { } mine && c.LiveItem is { } m && mine.Menu.Any(x => ReferenceEquals(x, m))));
                break;
        }
        read.Children = under.Take(MostChildren).Select(Describe).ToList();
        return read;
    });

    private List<AssistantPlace> DeviceChildren(List<Place> all, string prefix)
        => all.Where(c => c.Entry?.Page == SearchPage.Devices || (c.LiveItem is { } li && li.Id.StartsWith(prefix, StringComparison.Ordinal)))
            .Take(MostChildren).Select(Describe).ToList();

    // ---- Changing a place

    /// <summary>RefuseUsersOwn (1260-1264).</summary>
    private static void RefuseUsersOwn(ReachClass cls)
    {
        if (cls == ReachClass.UsersOwn)
            throw new AssistantRefusal("users-own", "Only the user can change this, in PadForge. show takes the user to it.");
    }

    /// <summary>AskFor (1282-1314).</summary>
    public AssistantAsk AskFor(string id, JsonElement value) => WithDevice(id, () =>
    {
        var p = Resolve(id, Places());
        var (cls, why) = ClassOf(p);
        RefuseUsersOwn(cls);
        if (cls != ReachClass.Asks) return null;
        IReadOnlyList<string> lines = null;
        if (why == ReachReason.Network)
        {
            string path = p.Entry?.Value?.Path;
            if (value.ValueKind != JsonValueKind.True || !AssistantScan.StartsAListener(path, p.Data)) return null;
            lines = AssistantScan.NetworkLines(path, p.Data, _vm);
            if (lines is { Count: 0 }) return null;
        }
        string name = WordsOf(p);
        string valueText = value.ValueKind switch
        {
            JsonValueKind.True => PadForge.Resources.Strings.Strings.Instance.Common_On,
            JsonValueKind.False => PadForge.Resources.Strings.Strings.Instance.Common_Off,
            JsonValueKind.String => value.GetString(),
            _ => value.ToString(),
        };
        var detail = new List<string> { AssistantToolWords.SetsTo(name, valueText) };
        if (lines != null) detail.AddRange(lines);
        detail.Add(AssistantToolWords.Reason(why));
        return new AssistantAsk(AssistantToolWords.AskSetting(name), detail);
    });

    /// <summary>Set (1316-1364).</summary>
    public AssistantPlace Set(string id, JsonElement value) => WithDevice(id, () =>
    {
        var p = Resolve(id, Places());
        RefuseUsersOwn(ClassOf(p).Class);
        if (p.Entry?.RowOptions == true) throw new AssistantRefusal("not-available", RowOptionWords);
        if (!p.Showing) throw new AssistantRefusal("not-available", NotShownNow);
        if (p.Entry != null) WriteSetting(p, value);
        else if (p.LiveItem is { } item)
        {
            if (item.Write == null) throw new AssistantRefusal("not-available", "This takes no value from a program. press presses it.");
            try { item.Write(value.ValueKind switch { JsonValueKind.String => value.GetString(), JsonValueKind.True => "true", JsonValueKind.False => "false", _ => value.ToString() }); }
            catch (ArgumentException refused) { throw new AssistantRefusal("out-of-range", refused.Message); }
            catch (InvalidOperationException gone) { throw new AssistantRefusal("not-available", gone.Message); }
        }
        else throw new AssistantRefusal("not-available", "This is read and shown, not set. Its own tool changes it.");
        return Describe(Resolve(id, Places()));
    });

    /// <summary>WriteSetting (1378-1450): the value goes through the binding of
    /// the row's own input, as a person's change does.</summary>
    private static void WriteSetting(Place p, JsonElement value)
    {
        if (!p.View.Enabled(p.Entry.At)) throw new AssistantRefusal("not-available", "The page has this turned off for now. show takes the user to it, where the reason shows.");
        switch (p.Entry.Value?.Kind)
        {
            case SearchValueKind.Number: WriteNumber(p, value); return;
            case SearchValueKind.Switch: WriteSwitch(p, value); return;
        }
        if (p.View.PickerOf(p.Row) is { } picker) { picker.Pick(PickOf(picker.Words, value)); return; }
        if (p.Entry.Value == null && TextOf(p) is { } box)
        {
            // WriteRowControl (1452-1470).
            if (value.ValueKind != JsonValueKind.String) throw new AssistantRefusal("bad-argument", "This takes text.");
            string text = value.GetString() ?? string.Empty;
            if (int.TryParse(BoxMarkupView.Attr(box.Box, "MaxLength"), out int most) && most > 0 && text.Length > most)
                throw new AssistantRefusal("out-of-range", "This takes at most " + most + " characters.");
            BindingProbe.Write(p.View.DataOf(box.Box), box.Path, text);
            return;
        }
        throw new AssistantRefusal("not-available", "This has no value PadForge can write for a program. show takes the user to it.");
    }

    /// <summary>WriteNumber (1515-1590).</summary>
    private static void WriteNumber(Place p, JsonElement value)
    {
        var source = p.Entry.Value;
        double number;
        if (value.ValueKind == JsonValueKind.Number) number = value.GetDouble();
        else if (value.ValueKind == JsonValueKind.String && double.TryParse(value.GetString(), NumberStyles.Float, CultureInfo.InvariantCulture, out double parsed)) number = parsed;
        else throw new AssistantRefusal("bad-argument", "This setting takes a number.");
        if (!double.IsFinite(number)) throw new AssistantRefusal("bad-argument", "This setting takes a number.");
        var (min, max) = p.View.RangeOf(p.Row, source);
        if ((min != null && number < min.Value) || (max != null && number > max.Value))
        {
            string unit = source.UnitKey != null ? PadForge.Resources.Strings.Strings.Get(source.UnitKey) : source.UnitText;
            throw new AssistantRefusal("out-of-range", "This setting takes " + Num(min) + " to " + Num(max) + (unit == null ? string.Empty : " " + unit)
                + ". " + Num(number) + " is outside it.");
        }
        // The value box takes the number as typed, in the binding's own culture.
        bool typed = p.Row.Descendants().Any(e => BoxMarkupView.Local(e) == "TextBox" && SearchIndexBuilder.Binding.Parse(BoxMarkupView.Attr(e, "Text"))?.Path is { } path
            && source.Path.EndsWith(path, StringComparison.Ordinal));
        BindingProbe.Write(p.Data, source.Path, typed ? number.ToString("R", CultureInfo.InvariantCulture) : number, BoxMarkupView.Converter(source.ConverterKey));
    }

    private static string Num(double? n) => n == null ? "?" : n.Value.ToString("0.###", CultureInfo.InvariantCulture);

    /// <summary>WriteSwitch (1597-1612).</summary>
    private static void WriteSwitch(Place p, JsonElement value)
    {
        if (value.ValueKind is not (JsonValueKind.True or JsonValueKind.False)) throw new AssistantRefusal("bad-argument", "This setting is a switch: it takes true or false.");
        BindingProbe.Write(p.Data, p.Entry.Value.Path, value.GetBoolean(), BoxMarkupView.Converter(p.Entry.Value.ConverterKey));
    }

    /// <summary>PickOf (1493-1507).</summary>
    private static int PickOf(List<string> choices, JsonElement value)
    {
        int at = -1;
        if (value.ValueKind == JsonValueKind.String)
        {
            string text = value.GetString()?.Trim() ?? string.Empty;
            at = choices.FindIndex(c => string.Equals(c, text, StringComparison.CurrentCultureIgnoreCase));
            if (at < 0) at = choices.FindIndex(c => string.Equals(SearchMatcher.FoldQuotes(c), SearchMatcher.FoldQuotes(text), StringComparison.CurrentCultureIgnoreCase));
        }
        else if (value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out int index) && index >= 0 && index < choices.Count) at = index;
        if (at < 0) throw new AssistantRefusal("out-of-range", "This takes one of: " + string.Join(", ", choices.Select(c => "\"" + c + "\"")) + ".");
        return at;
    }

    /// <summary>PlanPress (1668-1684) for a live item, and Plan
    /// (1709-1727).</summary>
    public AssistantPressPlan PlanPress(string id)
    {
        var p = Resolve(id, Places());
        if (p.Entry != null) throw new AssistantRefusal("not-available", "This is not pressed. set sets a setting, and show takes the user to a card or section.");
        if (p.LiveItem is not { } item)
            throw new AssistantRefusal("not-available", "This is read and shown, not pressed. Its own tool acts on it.");
        if (item.Press == null) throw new AssistantRefusal("not-available", "This is read or set, not pressed.");
        var (cls, why) = ClassOf(p);
        RefuseUsersOwn(cls);
        var place = Describe(p);
        return new AssistantPressPlan
        {
            Place = place,
            Ask = cls == ReachClass.Asks ? new AssistantAsk(AssistantToolWords.AskPress(place.Name), new List<string> { AssistantToolWords.Reason(why) }) : null,
            Press = item.Press,
        };
    }

    /// <summary>DeviceHolding (1273-1280) and HolderOf (2391-2402): a Devices
    /// setting belongs to the device its ID names, and a device's declared item
    /// to its device. Every other place has none, so a program held to its own
    /// devices is refused it.</summary>
    public Guid? DeviceHolding(string id)
    {
        var all = Places();
        Place p;
        try { p = Resolve(id, all); }
        catch (AssistantRefusal) { return null; }
        if (p.Entry?.Page == SearchPage.Devices)
            return SearchIds.TryRead(p.Id, out _, out _, out _, out string device) && device != null
                ? _vm.Devices?.Devices?.FirstOrDefault(r => AutomationDevices.IdOf(r.InstanceGuid) == device)?.InstanceGuid : null;
        if (p.LiveItem is not { Kind: LiveKind.PluginDeclaration } item) return null;
        int slash = item.Id.LastIndexOf('/');
        return slash > 0 && all.FirstOrDefault(x => x.Id == item.Id.Substring(0, slash))?.Live?.Payload is DeviceRowViewModel row ? row.InstanceGuid : null;
    }

    /// <summary>Where (2084-2126), with the window as PadForge's is in the
    /// tray: the page the box's page last moved to.</summary>
    public AssistantWhere Where()
    {
        var s = PadForge.Resources.Strings.Strings.Instance;
        var where = new AssistantWhere
        {
            Window = AssistantWindowPlace.InTray,
            Device = _vm.Devices?.SelectedDevice is { } row ? AutomationDevices.IdOf(row.InstanceGuid) : null,
            Profile = SettingsManager.ActiveProfileId ?? _vm.Settings?.ProfileItems?.FirstOrDefault(p => p.IsDefault)?.Id,
            ProfileSelected = _vm.Settings?.SelectedProfile?.Id,
        };
        if (PadShown() is { } pad)
        {
            where.Controller = NumberOf(pad);
            if (pad.SelectedMappedDevice is { } picked && picked.InstanceGuid != Guid.Empty)
                where.ControllerDevice = AutomationDevices.IdOf(picked.InstanceGuid);
            where.Page = "controller/" + where.Controller?.ToString(CultureInfo.InvariantCulture);
            where.PageName = SearchService.SlotName(pad);
        }
        else if (_vm.SelectedNavTag is { } tag && !tag.StartsWith("Pad", StringComparison.Ordinal))
        {
            where.Page = "page/" + tag;
            where.PageName = tag switch
            {
                "Home" => s.Home_Title,
                "Devices" => s.Devices_Title,
                "Profiles" => s.Profiles_Title,
                "Extras" => s.Extras_Title,
                "Settings" => s.Settings_Title,
                "About" => s.About_Title,
                _ => tag,
            };
        }
        return where;
    }

    /// <summary>The dialogs open now: the box opens no window.</summary>
    public AssistantDialogs Dialogs() => new();

    /// <summary>CheckShow (2131-2175) refuses a place its page does not show
    /// now in these words, NotShownWords (2129). The box points at nothing, so
    /// it refuses every place, before the user is asked.</summary>
    public AssistantPlace CheckShow(AssistantShowRequest request)
        => throw new AssistantRefusal("not-available", "The page does not show this setting now, for that controller or device.");

    /// <summary>Show (2183-2216): a request with no step takes the callout
    /// away, and none is ever up.</summary>
    public AssistantShown Show(AssistantShowRequest request)
        => request.Steps.Count == 0
            ? new AssistantShown { Shown = false, Window = AssistantWindowPlace.InTray, Message = string.Empty }
            : throw new AssistantRefusal("not-available", "The page does not show this setting now, for that controller or device.");

    public bool NextCall(int owner) => false;

    /// <summary>All (1002): the settings the pages show now.</summary>
    public List<AssistantPlace> All() => Places().Where(p => p.Entry != null).Select(Describe).ToList();

    /// <summary>The words set refuses a mapping row's option with (1366), and a
    /// place that does not show (1326).</summary>
    private const string RowOptionWords = "This option belongs to one mapping row, and its ID names no row, so PadForge cannot set it for a program. The user sets it on the row.";
    private const string NotShownNow = "The page does not show this now, for that controller or device, so it cannot be set. read says so with showing false.";
}
