// The assistants' catalog on the box. PadForge's catalog (Services/Automation/
// Assistant/AssistantCatalog.cs) walks the window's drawn controls: Search's
// index of each page's markup, the open dialogs and the menus. The box draws no
// window, so this one holds what PadForge reads without one, its live objects
// (Services/Catalog/LiveCatalog.cs): the pages by name, the devices, the
// controllers, the profiles, the macros and the items PadForge's own view
// models give it, each with PadForge's own class of who may change it. The rest
// of a page's settings are not in it, and find gives none of them. A tool that
// needs the window answers as PadForge answers for a place its page does not
// show. Each member follows AssistantCatalog's lines, named beside it.
#nullable disable
using System.Globalization;
using System.IO;
using System.Text.Json;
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

    internal BoxAssistantCatalog(MainViewModel vm) => _vm = vm;

    private List<LiveEntry> Places() => LiveCatalog.Entries(_vm);

    /// <summary>Resolve (348-379) for a live object, and Unknown's words
    /// (381-382).</summary>
    private static LiveEntry Resolve(string id, List<LiveEntry> all)
        => all.FirstOrDefault(p => string.Equals(p.Id, id?.Trim(), StringComparison.Ordinal))
            ?? throw new AssistantRefusal("unknown-setting", "Nothing in PadForge has the ID " + id + ". find gives IDs.");

    /// <summary>ClassOf (498-522): a live item's own class, free for the
    /// objects PadForge lists itself, and the user's alone for an item with
    /// none.</summary>
    private static (ReachClass Class, ReachReason Why) ClassOf(LiveEntry p)
        => p.Payload is not LiveItem item ? (ReachClass.Free, ReachReason.None)
            : item.Reach == ReachClass.Unset ? (ReachClass.UsersOwn, item.Why) : (item.Reach, item.Why);

    /// <summary>KindWord (441-454).</summary>
    private static string KindWord(LiveKind kind) => kind switch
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

    private static string WhereOf(LiveEntry p) => (p.Payload as LiveItem)?.Where ?? p.Where ?? string.Empty;

    /// <summary>Describe (572-625) for a live object, read through the
    /// scrubber as there. A place the user alone reaches gives no
    /// value.</summary>
    private static AssistantPlace Describe(LiveEntry p)
    {
        var (cls, _) = ClassOf(p);
        var place = new AssistantPlace
        {
            Id = p.Id,
            Kind = KindWord(p.Kind),
            Name = AutomationReadScrub.Text(p.Name),
            Where = WhereOf(p),
            Reach = AutomationReadScrub.ReachWord(cls),
        };
        if (p.Payload is DeviceRowViewModel row && SettingsManager.FindDeviceByInstanceGuid(row.InstanceGuid) is { } ud)
            place.Maker = OutsideText.Of(AssistantDeviceMaker.Of(ud));
        if (p.Payload is not LiveItem item) return place;
        if (item.Help is { Length: > 0 } help) place.Help = AutomationReadScrub.Text(help);
        if (cls == ReachClass.UsersOwn) return place;
        place.Opens = item.Opens;
        DescribeItem(item, place, cls);
        return place;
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

    /// <summary>Find (957-978) and Score's line for a live object
    /// (998).</summary>
    public AssistantFound Find(string words, string kind, int most)
    {
        string q = (words ?? string.Empty).Trim();
        string k = string.IsNullOrWhiteSpace(kind) ? null : kind.Trim().ToLowerInvariant();
        if (k != null && Array.IndexOf(Kinds, k) < 0)
            throw new AssistantRefusal("bad-argument", "kind is one of " + string.Join(", ", Kinds) + ".");
        if (q.Length == 0 && k == null) throw new AssistantRefusal("bad-argument", "Give words from the place's name or where it is, or a kind.");
        var scored = new List<(LiveEntry Place, int Score, int Order)>();
        int order = 0;
        foreach (var p in Places())
        {
            order++;
            if (k != null && KindWord(p.Kind) != k) continue;
            int score = q.Length == 0 ? 1
                : string.IsNullOrEmpty(p.Name) ? 0 : SearchMatcher.Score(q, AutomationReadScrub.Text(p.Name), AutomationReadScrub.Text(WhereOf(p)), null);
            if (score > 0) scored.Add((p, score, order));
        }
        var picked = scored.OrderByDescending(s => s.Score).ThenBy(s => s.Order).Take(Math.Max(1, most)).Select(s => Describe(s.Place)).ToList();
        return new AssistantFound { Places = picked, LeftOut = Math.Max(0, scored.Count - picked.Count) };
    }

    /// <summary>ReadNow (1013-1156) for a live object: the place, and the
    /// live objects under it. No lines and no lists, which are read off the
    /// drawn page.</summary>
    public AssistantRead Read(string id)
    {
        var all = Places();
        var p = Resolve(id, all);
        var read = new AssistantRead { Place = Describe(p), Docs = AssistantDocs.PageFor(null, p) };
        if (ClassOf(p).Class == ReachClass.UsersOwn) return read;
        string prefix = p.Id + "/";
        bool Item(LiveEntry c, string start) => c.Payload is LiveItem li && li.Id.StartsWith(start, StringComparison.Ordinal);
        IEnumerable<LiveEntry> under = p.Kind switch
        {
            // 1078-1080 and 1087-1093.
            LiveKind.Page => all.Where(c => Item(c, (p.Payload as string)?.ToLowerInvariant() + "/")),
            LiveKind.Controller => all.Where(c =>
                (c.Kind == LiveKind.Macro && c.Id.StartsWith("macro/c" + p.Id.Substring("controller/".Length) + "/", StringComparison.Ordinal))
                || Item(c, "row/c" + p.Id.Substring("controller/".Length) + "/")),
            // 1141-1144.
            _ => all.Where(c => Item(c, prefix) || (p.Payload is LiveItem own && c.Payload is LiveItem m && own.Menu.Any(x => ReferenceEquals(x, m)))),
        };
        read.Children = under.Take(MostChildren).Select(Describe).ToList();
        return read;
    }

    /// <summary>RefuseUsersOwn (1260-1264).</summary>
    private static void RefuseUsersOwn(ReachClass cls)
    {
        if (cls == ReachClass.UsersOwn)
            throw new AssistantRefusal("users-own", "Only the user can change this, in PadForge. show takes the user to it.");
    }

    /// <summary>AskFor (1282-1314) for a live item. An item that listens on
    /// the network asks each time it is turned on: what it would start is read
    /// off its markup there (1295-1301).</summary>
    public AssistantAsk AskFor(string id, JsonElement value)
    {
        var p = Resolve(id, Places());
        var (cls, why) = ClassOf(p);
        RefuseUsersOwn(cls);
        if (cls != ReachClass.Asks) return null;
        if (why == ReachReason.Network && value.ValueKind != JsonValueKind.True) return null;
        string valueText = value.ValueKind switch
        {
            JsonValueKind.True => PadForge.Resources.Strings.Strings.Instance.Common_On,
            JsonValueKind.False => PadForge.Resources.Strings.Strings.Instance.Common_Off,
            JsonValueKind.String => value.GetString(),
            _ => value.ToString(),
        };
        return new AssistantAsk(AssistantToolWords.AskSetting(p.Name),
            new List<string> { AssistantToolWords.SetsTo(p.Name, valueText), AssistantToolWords.Reason(why) });
    }

    /// <summary>Set (1316-1364) for a live item (1326-1341), with its words for
    /// a place that takes no value, and TextOf (1368-1374).</summary>
    public AssistantPlace Set(string id, JsonElement value)
    {
        var p = Resolve(id, Places());
        RefuseUsersOwn(ClassOf(p).Class);
        if (p.Payload is not LiveItem item)
            throw new AssistantRefusal("not-available", "This is read and shown, not set. Its own tool changes it.");
        if (item.Write == null) throw new AssistantRefusal("not-available", "This takes no value from a program. press presses it.");
        string text = value.ValueKind switch
        {
            JsonValueKind.String => value.GetString(),
            JsonValueKind.True => "true",
            JsonValueKind.False => "false",
            JsonValueKind.Number => value.GetRawText(),
            _ => throw new AssistantRefusal("bad-argument", "value is a number, true or false, or text."),
        };
        try { item.Write(text); }
        catch (ArgumentException refused) { throw new AssistantRefusal("out-of-range", refused.Message); }
        catch (InvalidOperationException gone) { throw new AssistantRefusal("not-available", gone.Message); }
        return Describe(Resolve(id, Places()));
    }

    /// <summary>PlanPress (1668-1684) for a live item, and Plan
    /// (1709-1727).</summary>
    public AssistantPressPlan PlanPress(string id)
    {
        var p = Resolve(id, Places());
        if (p.Payload is not LiveItem item)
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

    /// <summary>DeviceHolding (1273-1280) and HolderOf (2391-2402): a
    /// device's declared item belongs to its device. Every other place has
    /// none, so a program held to its own devices is refused it.</summary>
    public Guid? DeviceHolding(string id)
    {
        var all = Places();
        var p = all.FirstOrDefault(x => string.Equals(x.Id, id?.Trim(), StringComparison.Ordinal));
        if (p?.Payload is not LiveItem { Kind: LiveKind.PluginDeclaration } item) return null;
        int slash = item.Id.LastIndexOf('/');
        return slash > 0 && all.FirstOrDefault(x => x.Id == item.Id.Substring(0, slash))?.Payload is DeviceRowViewModel row ? row.InstanceGuid : null;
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
        string tag = _vm.SelectedNavTag;
        if (tag != null && tag.StartsWith("Pad", StringComparison.Ordinal) && int.TryParse(tag.AsSpan(3), NumberStyles.None, CultureInfo.InvariantCulture, out int one))
        {
            int index = one - 1;
            var pad = index >= 0 && index < _vm.Pads.Count ? _vm.Pads[index] : null;
            if (pad == null) return where;
            int number = SettingsManager.SlotOrders.GetGlobalSlotNumber(index);
            where.Controller = number > 0 ? number : one;
            if (pad.SelectedMappedDevice is { } picked && picked.InstanceGuid != Guid.Empty)
                where.ControllerDevice = AutomationDevices.IdOf(picked.InstanceGuid);
            where.Page = "controller/" + where.Controller?.ToString(CultureInfo.InvariantCulture);
            where.PageName = SearchService.SlotName(pad);
        }
        else if (tag != null)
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

    /// <summary>All (1002) lists the settings a page shows now, which are read
    /// off the drawn page: the live items a program sets stand in for
    /// them.</summary>
    public List<AssistantPlace> All()
        => Places().Where(p => p.Kind == LiveKind.Setting && ClassOf(p).Class != ReachClass.UsersOwn).Select(Describe).ToList();
}
