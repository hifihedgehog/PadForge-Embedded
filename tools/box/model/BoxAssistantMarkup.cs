// The settings of PadForge's pages for the assistants' catalog. On Windows the
// catalog reads and writes a setting through the page's drawn control
// (Services/Automation/Assistant/AssistantCatalog.cs). The box draws no page of
// its own, so this reads the same markup Search builds its index from
// (Search/SearchIndexBuilder.cs): the binding paths of a row's input, its range
// and its choices, and the Visibility and IsEnabled rules on the way up to the
// page. A part of the controller page that PadForge shows and hides in code
// follows SelectedDeviceCaps, which holds the facts of PadPage.SyncTabVisibility.
// A rule the markup alone cannot answer, such as one that reads another
// element's property, is not read, and such a row counts as shown.
#nullable disable
using System.Collections;
using System.Globalization;
using System.Windows;
using System.Windows.Data;
using System.Xml.Linq;
using PadForge.Search;
using PadForge.ViewModels;

namespace BoxModel;

/// <summary>One page's markup read on one object's data: the page's own, or a
/// card's item under the page it stands on. Made for one read and dropped.</summary>
internal sealed class BoxMarkupView
{
    private static readonly XNamespace X = "http://schemas.microsoft.com/winfx/2006/xaml";

    /// <summary>The converters the pages name in their resources (App.xaml
    /// 1787-1818, PadPage.xaml 53).</summary>
    private static readonly Dictionary<string, IValueConverter> s_converters = new(StringComparer.Ordinal)
    {
        ["BoolToVisibilityConverter"] = new PadForge.Converters.BoolToVisibilityConverter(),
        ["StringToVisibility"] = new PadForge.Converters.StringToVisibilityConverter(),
        ["IndexLessThanVisibilityConverter"] = new PadForge.Converters.IndexLessThanVisibilityConverter(),
        ["EnumEqualityVisibilityConverter"] = new PadForge.Converters.EnumEqualityVisibilityConverter(),
        ["NullToCollapsedConverter"] = new PadForge.Converters.NullToCollapsedConverter(),
        ["BracketPartConverter"] = new PadForge.Converters.BracketPartConverter(),
        ["BytePercentConverter"] = new PadForge.Converters.BytePercentConverter(),
        ["EnumEqualityConverter"] = new PadForge.Converters.EnumEqualityConverter(),
        ["EnumIndexConverter"] = new PadForge.Converters.EnumIndexConverter(),
        ["OneBasedIndexConverter"] = new PadForge.Converters.OneBasedIndexConverter(),
        ["LogScaleConverter"] = new PadForge.Converters.LogScaleConverter(),
        ["FractionToPercentConverter"] = new PadForge.Views.FractionToPercentConverter(),
    };

    internal static IValueConverter Converter(string key) => key != null && s_converters.TryGetValue(key, out var c) ? c : null;

    private readonly object _data;
    private readonly BoxMarkupView _page;
    private readonly Dictionary<XElement, bool> _shown = new(), _enabled = new();
    private readonly Dictionary<XElement, object> _dataOf = new();

    internal BoxMarkupView(object data, BoxMarkupView page = null)
    {
        _data = data;
        _page = page;
    }

    internal object Data => _data;

    internal static string Local(XElement e) => e.Name.LocalName;

    internal static string Attr(XElement e, string name) => e.Attributes().FirstOrDefault(a => a.Name.LocalName == name && a.Name.Namespace != X)?.Value;

    internal static string NameOf(XElement e) => (string)e.Attribute(X + "Name") ?? Attr(e, "Name");

    /// <summary>The view and the element above one: a card's template hands
    /// over to the list that draws it, on the page's own data.</summary>
    private (BoxMarkupView View, XElement Element) Above(XElement e)
    {
        var up = e.Parent;
        if (up != null && _page != null && Local(up) == "DataTemplate") return (_page, up.Parent);
        return (this, up);
    }

    /// <summary>The data an element's bindings read: the page's or the item's,
    /// through each DataContext set on the way down
    /// (SearchIndexBuilder.OnData).</summary>
    internal object DataOf(XElement e)
    {
        if (e == null) return _data;
        if (_dataOf.TryGetValue(e, out object known)) return known;
        var (view, up) = Above(e);
        object data = ReferenceEquals(view, this) ? DataOf(up) : _data;
        string own = Attr(e, "DataContext");
        if (own != null)
            data = SearchIndexBuilder.Binding.Parse(own) is { Elsewhere: false } b
                ? (string.IsNullOrEmpty(b.Path) || b.Path == "." ? data : BindingProbe.Read(data, b.Path, Converter(b.ConverterKey), b.ConverterParameter)) : null;
        return _dataOf[e] = data;
    }

    /// <summary>Whether an element shows on its page: each rule on the way up
    /// to the page, or to the part of it that a tab, a group or an extra's own
    /// page shows one at a time (SearchService.Shows and
    /// SettingsPage.ShowsByItsRules).</summary>
    internal bool Shows(XElement e)
    {
        if (e == null) return true;
        if (_shown.TryGetValue(e, out bool known)) return known;
        var (view, up) = Above(e);
        return _shown[e] = OwnRule(e) && view.Shows(up);
    }

    private bool OwnRule(XElement e)
    {
        string rule = Attr(e, "Visibility");
        string name = NameOf(e);
        if (name != null && _data is PadViewModel pad && SetInCode(pad, name) is { } set) return set;
        if (rule == null) return StyleRule(e);
        if (!rule.StartsWith('{')) return rule == "Visible" || OneAtATime(name);
        var b = SearchIndexBuilder.Binding.Parse(rule);
        if (b == null || (b.ConverterKey != null && Converter(b.ConverterKey) == null) || !SourceOf(e, rule, b, out object data, out string path)) return true;
        return BindingProbe.Passes(data, new SearchGate(path, b.ConverterKey, b.ConverterParameter), Converter);
    }

    /// <summary>Whether the rules that a part of a row's template reads from the
    /// page around the row hold (Do Not Inherit, which shows on a layer that
    /// inherits). The rules on the row itself are the entry's own
    /// (SearchEntry.ItemGates).</summary>
    internal bool PageShows(XElement e)
    {
        for (; e != null; e = e.Parent)
            if (SearchIndexBuilder.Binding.Parse(Attr(e, "Visibility")) is { Elsewhere: true } && !OwnRule(e)) return false;
        return true;
    }

    /// <summary>The data a binding on an element reads, and the path on it. A
    /// binding to the data of an element above it (RelativeSource AncestorType
    /// with a path of DataContext) reads that element's. False for one that
    /// reads another element's own property.</summary>
    private bool SourceOf(XElement e, string text, SearchIndexBuilder.Binding b, out object data, out string path)
    {
        const string context = "DataContext.";
        (data, path) = (null, b.Path);
        if (string.IsNullOrEmpty(path) || path.StartsWith('(')) return false;
        if (!b.Elsewhere)
        {
            data = DataOf(e);
            return true;
        }
        var type = s_ancestor.Match(text);
        if (!type.Success || !path.StartsWith(context, StringComparison.Ordinal)) return false;
        path = path[context.Length..];
        var (view, up) = Above(e);
        while (up != null && Local(up) != type.Groups[1].Value) (view, up) = view.Above(up);
        if (up == null) return false;
        data = view.DataOf(up);
        return true;
    }

    private static readonly System.Text.RegularExpressions.Regex s_ancestor =
        new(@"AncestorType=(?:\{x:Type\s+)?(?:\w+:)?(\w+)", System.Text.RegularExpressions.RegexOptions.Compiled);

    /// <summary>The Visibility an element's own style gives it: the style's
    /// setter, and over it the last data trigger whose values all match.
    /// Shown when a trigger that sets Visibility cannot be read.</summary>
    private bool StyleRule(XElement e)
    {
        var style = e.Elements().FirstOrDefault(p => Local(p) == Local(e) + ".Style")?.Elements().FirstOrDefault(s => Local(s) == "Style");
        if (style == null) return true;
        static XElement Setter(XElement of) => of.Elements().FirstOrDefault(s => Local(s) == "Setter" && Attr(s, "Property") == "Visibility");
        string shows = Setter(style) is { } own ? Attr(own, "Value") : "Visible";
        foreach (var trigger in style.Elements().Where(t => Local(t) == "Style.Triggers").Elements())
        {
            if (Setter(trigger) is not { } set) continue;
            var needs = Local(trigger) == "MultiDataTrigger" ? trigger.Descendants().Where(c => Local(c) == "Condition").ToList() : new List<XElement> { trigger };
            bool all = true;
            foreach (var need in needs)
            {
                if (Attr(need, "Binding") is not { } text || Attr(need, "Value") is not { } wanted || SearchIndexBuilder.Binding.Parse(text) is not { } b) return true;
                if ((b.ConverterKey != null && Converter(b.ConverterKey) == null) || !SourceOf(e, text, b, out object data, out string path)) return true;
                string has = Convert.ToString(BindingProbe.Read(data, path, Converter(b.ConverterKey), b.ConverterParameter), CultureInfo.InvariantCulture);
                all &= wanted == "{x:Null}" ? has.Length == 0 : has == (wanted.StartsWith("{x:Static ", StringComparison.Ordinal) ? wanted[(wanted.LastIndexOf('.') + 1)..^1] : wanted);
            }
            if (all) shows = Attr(set, "Value");
        }
        return shows is not ("Collapsed" or "Hidden");
    }

    /// <summary>A part its page shows one at a time, which hides nothing from
    /// the catalog: an extra's own page (SearchService.PlaceRoot) and a group
    /// of Settings (SettingsPage.xaml.cs 252-253).</summary>
    private bool OneAtATime(string name)
        => name != null && ((_data is DashboardViewModel && name.EndsWith("Page", StringComparison.Ordinal))
            || (_data is SettingsViewModel && name.EndsWith("Group", StringComparison.Ordinal)));

    /// <summary>The parts of the controller page PadForge shows and hides in
    /// code, by PadPage.SyncTabVisibility's own lines (PadPage.xaml.cs 969-1016
    /// and 1242-1435 at 87cb34a07). Null for a part it leaves alone.</summary>
    internal static bool? SetInCode(PadViewModel pad, string name)
    {
        var c = pad.SelectedDeviceCaps;
        var type = pad.OutputType;
        bool kbm = type == PadForge.Engine.VirtualControllerType.KeyboardMouse, midi = type == PadForge.Engine.VirtualControllerType.Midi,
            vr = type == PadForge.Engine.VirtualControllerType.Vr;
        bool triggerVib = c?.hasImpulseTriggers == true || c?.hasAdaptiveTriggers == true;
        bool flydigi = c != null && c.flydigiModel != PadForge.Engine.Flydigi.FlydigiApexModel.None;
        switch (name)
        {
            case "TabSticks": return !(midi || vr || c?.outputOnlyRow == true);
            case "TabTriggers":
                return !(midi || kbm || vr || c?.outputOnlyRow == true
                    || (type is PadForge.Engine.VirtualControllerType.Extended or PadForge.Engine.VirtualControllerType.Nintendo && (pad.ExtendedConfig?.TriggerCount ?? 0) == 0));
            case "FlickStickCard": return kbm;
            case "TabForceFeedback": return c?.hasForceFeedback == true;
            case "FalconCard": return c?.falconRow == true;
            case "TabAdaptiveTriggers": return c?.hasAdaptiveTriggers == true || c?.gripsPlayTriggers == true;
            case "AtTranslateRow": case "GameModImpulseLineHost": return !flydigi;
            case "GameModFlydigiLineHost": return flydigi;
            case "TabLighting": return c != null && (c.hasLightbar || c.hasGuideLed || c.hasPeripheralLighting);
            case "LightbarModeCard": return c != null && (c.hasLightbar || c.hasPeripheralLighting);
            case "LightbarPreviewPanel": case "LockLightbarRow": case "LockLightbarSection": return c?.hasLightbar == true;
            case "PeripheralLightingPanel": return c?.hasPeripheralLighting == true;
            case "PeripheralLightingCard": return c != null && c.hasPeripheralLighting && !c.vendorLightingRow;
            case "PeripheralClaimLevelRow": return c != null && c.offeredHold > 0;
            case "KeyColorsCard": return c?.keyColorsCard == true;
            case "LedStripsCard": return c?.ledStripsCard == true;
            case "GuideLedCard": return c?.hasGuideLed == true;
            case "TabGyro": return c?.hasGyro == true;
            case "TabImpulseTriggers": return c?.hasImpulseTriggers == true;
            case "TabTouchpad": return c?.hasTouchpad == true;
            case "TabAudio": return c?.hasAudio == true;
            case "TabPointer": return c?.hasIrPointer == true;
            case "TabMouse": return c?.hasMouse == true;
            case "TabWheel": return c != null && (c.hasWheel || c.hasGenericWheel);
            case "WheelCard": return c?.hasWheel == true;
            case "IndicatorLedsCard": return c?.hasIndicatorLeds == true;
            case "LockFeedbackCard": return c != null && (c.hasRumble || triggerVib || c.hasLightbar);
            case "LockRumbleRow": return c?.hasRumble == true;
            case "LockTriggerVibRow": return triggerVib;
            case "LockResistanceRow": return c?.hasAdaptiveTriggers == true;
            case "LockPulseSection": return c?.hasRumble == true || triggerVib;
            case "FfbTriggerFoldChk": return c != null && c.hasRumble && !c.hasImpulseTriggers;
            case "FfbSwapMotorsRow": return c?.hasPeripheralHaptics != true;
            case "CompassYawCard": return c?.hasS2Mag == true;
            case "GyroSimulationCard": return c?.simulatesGyro == true;
            case "GyroPassthroughCard": case "GyroCalibrationCard": case "GyroSensitivityCard": case "GyroSensitivityMore":
            case "GyroRatesLive": case "GyroResponseCard": case "GyroEngageCard": case "GyroSpaceCard": return c?.hasGyroRate == true;
            default: return null;
        }
    }

    /// <summary>Whether an element's input takes a change now: IsEnabled on it
    /// and on each element above it, which WPF hands down.</summary>
    internal bool Enabled(XElement e)
    {
        if (e == null) return true;
        if (_enabled.TryGetValue(e, out bool known)) return known;
        var (view, up) = Above(e);
        bool own = true;
        string rule = Attr(e, "IsEnabled");
        if (rule == "False") own = false;
        else if (rule != null && SearchIndexBuilder.Binding.Parse(rule) is { Elsewhere: false } b && (b.ConverterKey == null || Converter(b.ConverterKey) != null))
            own = BindingProbe.Read(DataOf(e), b.Path, Converter(b.ConverterKey), b.ConverterParameter, typeof(bool)) is not false;
        return _enabled[e] = own && view.Enabled(up);
    }

    /// <summary>The row an entry's input or reset button sits in
    /// (SearchIndexBuilder.RowOf).</summary>
    internal static XElement RowOf(XElement at)
    {
        var row = at?.Parent;
        while (row != null && Local(row).Contains('.')) row = row.Parent;
        return row;
    }

    /// <summary>The range a row's number takes, in the unit the row shows
    /// (AssistantCatalog.RangeOf): its number box's, else its slider's, through
    /// the converter its value box alone goes through.</summary>
    internal (double? Min, double? Max) RangeOf(XElement row, SearchValueSource value)
    {
        foreach (var part in row.Descendants())
        {
            if (Local(part) is not ("NumberBox" or "Slider" or "RangeSlider")) continue;
            double? min = Number(part, "Minimum"), max = Number(part, "Maximum");
            if (Local(part) != "Slider") return (min, max);
            // Slider's own bounds where the markup sets none (Slider.cs 55-56, dotnet/wpf at 3cff265).
            min ??= 0;
            max ??= 10;
            var own = SearchIndexBuilder.Binding.Parse(Attr(part, "Value"));
            var converter = Converter(value.ConverterKey);
            if (value.ConverterKey == null || own == null || own.ConverterKey != null || own.Path != value.Path) return (min, max);
            if (converter == null) return (null, null);
            double? Shown(double raw)
                => double.TryParse(Convert.ToString(converter.Convert(raw, typeof(string), null, CultureInfo.InvariantCulture), CultureInfo.InvariantCulture),
                    NumberStyles.Float, CultureInfo.InvariantCulture, out double v) ? v : null;
            double? a = Shown(min.Value), z = Shown(max.Value);
            return a == null || z == null ? (null, null) : (Math.Min(a.Value, z.Value), Math.Max(a.Value, z.Value));
        }
        return (null, null);
    }

    private double? Number(XElement e, string attribute)
    {
        string text = Attr(e, attribute) ?? Styled(e, attribute);
        if (text == null) return null;
        if (!text.StartsWith('{')) return double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out double n) ? n : null;
        if (SearchIndexBuilder.Binding.Parse(text) is not { IsPlainPath: true } b) return null;
        object read = BindingProbe.Read(DataOf(e), b.Path, Converter(b.ConverterKey), b.ConverterParameter);
        return read is IConvertible c && read is not string ? c.ToDouble(CultureInfo.InvariantCulture) : null;
    }

    /// <summary>What an element's style sets for a property: the nearest style
    /// of its key on the way up, as StaticResource finds one, and through the
    /// styles it is based on.</summary>
    private static string Styled(XElement e, string property)
    {
        string key = KeyOf(Attr(e, "Style"));
        for (int depth = 0; key != null && depth < 8; depth++)
        {
            var style = e.AncestorsAndSelf().SelectMany(a => a.Elements()).Where(r => Local(r).EndsWith(".Resources", StringComparison.Ordinal))
                .SelectMany(r => r.Descendants()).FirstOrDefault(r => Local(r) == "Style" && (string)r.Attribute(X + "Key") == key);
            if (style == null) return null;
            if (style.Elements().FirstOrDefault(t => Local(t) == "Setter" && Attr(t, "Property") == property) is { } setter) return Attr(setter, "Value");
            string next = KeyOf(Attr(style, "BasedOn"));
            if (next == key) return null;
            key = next;
        }
        return null;
    }

    private static string KeyOf(string resource)
        => resource != null && resource.StartsWith("{StaticResource ", StringComparison.Ordinal) ? resource["{StaticResource ".Length..^1].Trim() : null;

    /// <summary>A picker's rows, their words and how its pick is bound. Null
    /// when its rows or its pick are bound to something the markup does not
    /// name on the data.</summary>
    internal BoxPicker PickerOf(XElement row)
    {
        var combo = row.Descendants().FirstOrDefault(e => Local(e) == "ComboBox");
        if (combo == null) return null;
        foreach (string by in new[] { "SelectedItem", "SelectedValue", "SelectedIndex" })
        {
            if (SearchIndexBuilder.Binding.Parse(Attr(combo, by)) is not { IsPlainPath: true } pick) continue;
            var converter = Converter(pick.ConverterKey);
            if (pick.ConverterKey != null && converter == null) return null;
            string valuePath = Attr(combo, "SelectedValuePath");
            var words = new List<string>();
            var values = new List<object>();
            var inline = combo.Elements().Where(e => Local(e) == "ComboBoxItem").ToList();
            if (inline.Count > 0)
            {
                foreach (var item in inline)
                {
                    if (!Shows(item)) continue;
                    if (WordOf(Attr(item, "Content")) is not { } word) return null;
                    words.Add(word);
                    values.Add(by == "SelectedIndex" ? inline.IndexOf(item) : valuePath == "Tag" ? Attr(item, "Tag") : word);
                }
            }
            else
            {
                if (SearchIndexBuilder.Binding.Parse(Attr(combo, "ItemsSource")) is not { IsPlainPath: true } source
                    || BindingProbe.Read(DataOf(combo), source.Path) is not IEnumerable rows) return null;
                string member = Attr(combo, "DisplayMemberPath") ?? TemplateText(combo);
                int n = 0;
                foreach (object r in rows)
                {
                    words.Add((member == null ? r : BindingProbe.Read(r, member))?.ToString() ?? string.Empty);
                    values.Add(by == "SelectedIndex" ? n : by == "SelectedValue" && valuePath != null ? BindingProbe.Read(r, valuePath) : r);
                    n++;
                }
            }
            if (words.Count == 0) return null;
            return new BoxPicker(combo, DataOf(combo), pick.Path, converter, pick.ConverterParameter, words, values);
        }
        return null;
    }

    /// <summary>The path of the first text a picker's row template shows.</summary>
    private static string TemplateText(XElement combo)
        => combo.Elements().Where(e => Local(e) == "ComboBox.ItemTemplate").SelectMany(e => e.Descendants())
            .Where(e => Local(e) is "TextBlock" or "Run").Select(e => SearchIndexBuilder.Binding.Parse(Attr(e, "Text") ?? Attr(e, "BidiText.Text")))
            .FirstOrDefault(b => b is { IsPlainPath: true })?.Path;

    /// <summary>A text attribute's words: a string's, or its own when it is no
    /// binding.</summary>
    private static string WordOf(string text)
    {
        if (text == null) return null;
        if (!text.StartsWith('{')) return text;
        return text.Contains("Strings.Instance", StringComparison.Ordinal) && SearchIndexBuilder.Binding.Parse(text) is { Path: { } key }
            ? PadForge.Resources.Strings.Strings.Get(key) : null;
    }
}

/// <summary>A picker as its markup describes it: the binding of its pick, and
/// each row's words with the value that picks it.</summary>
internal sealed record BoxPicker(XElement Combo, object Data, string Path, IValueConverter Converter, string Parameter, List<string> Words, List<object> Values)
{
    /// <summary>The row picked now, or -1.</summary>
    internal int Picked()
    {
        object now = BindingProbe.Read(Data, Path, Converter, Parameter);
        if (now == null) return -1;
        return Values.FindIndex(v => Equals(v, now) || (v is string or int && string.Equals(Convert.ToString(v, CultureInfo.InvariantCulture),
            Convert.ToString(now is Enum && v is int ? Convert.ToInt32(now, CultureInfo.InvariantCulture) : now, CultureInfo.InvariantCulture), StringComparison.Ordinal)));
    }

    internal void Pick(int at) => BindingProbe.Write(Data, Path, Values[at], Converter == null ? null : new WithParameter(Converter, Parameter));

    /// <summary>A pick's converter with its parameter, which BindingProbe.Write
    /// has no place for.</summary>
    private sealed class WithParameter(IValueConverter inner, string parameter) : IValueConverter
    {
        public object Convert(object value, Type targetType, object unused, CultureInfo culture) => inner.Convert(value, targetType, parameter, culture);
        public object ConvertBack(object value, Type targetType, object unused, CultureInfo culture) => inner.ConvertBack(value, targetType, parameter, culture);
    }
}
