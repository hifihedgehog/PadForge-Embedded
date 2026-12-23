// Search on the box: the parts of PadForge's SearchService (lines.json
// SearchService.cs) that walk the drawn elements of its pages. The box draws no
// window, so these read the same markup the index is made from
// (BoxAssistantMarkup.cs). Which entries show, what each is worth now and where
// each stands come from the markup's bindings and visibility rules on the
// page's data. The query, the scores, the groups and the second lines are
// PadForge's own.
//
// The box also leaves out what it does not have (BoxSearch.LeftOut), so Search
// never names a place the page cannot show.
#nullable disable
using System.Collections;
using System.Globalization;
using System.Windows;
using System.Windows.Controls;
using System.Xml.Linq;
using BoxModel;
using PadForge.Common.Input;
using PadForge.Resources.Strings;
using PadForge.ViewModels;

namespace PadForge.Search
{
    /// <summary>An entry's place on a page's data, where the element that shows
    /// its label stands on Windows. One is kept for an entry and a controller,
    /// so two reads give the same place (SearchViewModel.SameResult).</summary>
    internal sealed class BoxPlace : DependencyObject
    {
        internal object Data { get; init; }
    }

    internal sealed partial class SearchService
    {
        /// <summary>The controller the page shows, or showed last. PadForge
        /// has one controller page, bound to it.</summary>
        internal PadViewModel BoundPad { get; set; }

        /// <summary>Remote Play as the box has it, whose switch stands on
        /// Extras.</summary>
        internal RemotePlayRoot RemotePlay { get; init; }

        private readonly Dictionary<(SearchPage, int, PadViewModel), BoxPlace> _places = new();

        private BoxPlace PlaceOf(SearchEntry entry, PadViewModel pad)
        {
            if (!_places.TryGetValue((entry.Page, entry.Order, pad), out var place))
                _places[(entry.Page, entry.Order, pad)] = place = new BoxPlace { Data = pad ?? (BoxSearch.OnRemotePlay(entry) ? RemotePlay : DataOfPage(entry.Page)) };
            return place;
        }

        private object DataOfPage(SearchPage page) => _pageOf(page)?.DataContext;

        /// <summary>IsTabAvailable: Output and Bass Shakers by the view
        /// model's gates, and each other tab by its group's rule
        /// (BoxMarkupView.SetInCode). A tab with no group always has something
        /// to show.</summary>
        private static bool TabShows(PadViewModel pad, int tab)
        {
            if (tab == PadViewModel.OutputTabIndex) return pad.OutputTabVisible;
            if (tab == PadViewModel.BassShakersTabIndex) return pad.RumbleAudioTabVisible;
            if (PadViewModel.SectionOfTab(tab) < 0) return false;
            foreach (var (name, of) in PadForge.Views.PadPage.TabOfGroupName)
                if (of == tab) return BoxMarkupView.SetInCode(pad, name) != false;
            return true;
        }

        /// <summary>IsSectionShown: a section with a tab to show
        /// (PadPage.FirstAvailableTab).</summary>
        private static bool SectionShows(PadViewModel pad, int section)
            => PadViewModel.TabsOfSection(section).Any(tab => TabShows(pad, tab));

        /// <summary>SectionName: the words of the section's button.</summary>
        private string SectionName(int section)
            => _index.FirstOrDefault(e => e.Kind == SearchKind.Section && e.Section == section) is { } button
                ? SearchLocator.LabelText(button.Label, null) : null;

        /// <summary>Reads every controller made but the bound one, in the
        /// sidebar's order. The markup is read on each controller's own data,
        /// so no page is bound to it.</summary>
        internal void ReadOtherControllers()
        {
            if (!_othersToRead) return;
            _othersToRead = false;
            var read = new List<PadViewModel> { _readBound };
            foreach (int index in _vm.NavControllerItems.Select(n => n.PadIndex).Concat(Enumerable.Range(0, InputManager.MaxPads)))
            {
                var other = index >= 0 && index < _vm.Pads.Count ? _vm.Pads[index] : null;
                if (!IsMade(other) || read.Contains(other)) continue;
                read.Add(other);
                ReadEntries(e => e.Page == SearchPage.Pad, other, _taken, readValues: false);
            }
        }

        /// <summary>Reads the entries <paramref name="which"/> picks as their
        /// pages show now, by PadForge's own rules for each kind. A value is
        /// read at the query, on the entry's own data, so no value is read
        /// ahead.</summary>
        private void ReadEntries(Func<SearchEntry, bool> which, PadViewModel pad, HashSet<(SearchEntry, string, string)> taken, bool readValues)
        {
            var views = new Dictionary<SearchPage, BoxMarkupView>();
            var items = new Dictionary<object, BoxMarkupView>(ReferenceEqualityComparer.Instance);
            var tabs = new Dictionary<int, bool>();
            List<MappingItem> rows = null;
            var passes = new Dictionary<(object, SearchGate), bool>();

            BoxMarkupView ViewOf(SearchPage page)
            {
                if (!views.TryGetValue(page, out var view)) views[page] = view = new BoxMarkupView(page == SearchPage.Pad ? pad : DataOfPage(page));
                return view;
            }
            bool TabOpens(int tab)
            {
                if (!tabs.TryGetValue(tab, out bool shows)) tabs[tab] = shows = TabShows(pad, tab);
                return shows;
            }
            bool RowPasses(object item, SearchGate gate)
            {
                if (!passes.TryGetValue((item, gate), out bool pass))
                    passes[(item, gate)] = pass = (gate.ConverterKey == null || BoxMarkupView.Converter(gate.ConverterKey) != null)
                        && BindingProbe.Passes(item, gate, BoxMarkupView.Converter);
                return pass;
            }
            void Add(SearchEntry entry, object item)
            {
                object data = item ?? pad ?? DataOfPage(entry.Page);
                if (pad != null && !taken.Add((entry, SearchLocator.LabelText(entry.Label, data) ?? string.Empty,
                        SearchLocator.LabelText(entry.Qualifier, data) ?? string.Empty))) return;
                if (entry.Page == SearchPage.Settings && GroupOf(entry.At) is { } group) _settingsGroup[entry] = group.Words;
                _available.Add(new Available(entry, item, item == null ? PlaceOf(entry, pad) : null, pad,
                    pad != null && entry.Section >= 0 ? SectionName(entry.Section) : null));
            }

            foreach (var entry in _index)
            {
                if (!which(entry)) continue;
                try
                {
                    if (entry.Page == SearchPage.Pad)
                    {
                        if (pad == null) continue;
                        if (entry.Section >= 0 && !PadViewModel.TabsOfSection(entry.Section).Any(TabOpens)) continue;
                        if (entry.Tab >= 0 && !TabOpens(entry.Tab)) continue;
                    }
                    else if (entry.Page == SearchPage.Devices && _vm.Devices?.SelectedDevice == null)
                        continue;

                    var view = ViewOf(entry.Page);
                    if (entry.Kind is SearchKind.Section or SearchKind.Part or SearchKind.Extra)
                    {
                        Add(entry, null);
                        continue;
                    }
                    if (entry.Kind == SearchKind.MenuItem)
                    {
                        if (MenuShows(entry, view)) Add(entry, null);
                        continue;
                    }
                    if (entry.RowOptions)
                    {
                        rows ??= pad.RowsOfSlot.ToList();
                        if (view.PageShows(entry.At) && rows.Any(item => entry.ItemGates.All(g => RowPasses(item, g)))) Add(entry, null);
                        continue;
                    }
                    if (entry.ItemsPath != null)
                    {
                        if (BindingProbe.Read(view.Data, entry.ItemsPath) is not IEnumerable list) continue;
                        foreach (object item in list)
                        {
                            if (!items.TryGetValue(item, out var on)) items[item] = on = new BoxMarkupView(item, view);
                            if (on.Shows(entry.At)) Add(entry, item);
                        }
                        continue;
                    }
                    if (view.Shows(entry.At)) Add(entry, null);
                }
                catch (Exception error)
                {
                    PadForge.Engine.SdlDiagLog.WriteLine("Search: entry " + entry.Label?.Key + entry.Label?.Path + " could not be read: " + error.Message);
                }
            }
        }

        /// <summary>MenuShows: a page's menu shows when the button that has it
        /// does, and a menu each item of a list has of its own when the list
        /// shows and has an item.</summary>
        private static bool MenuShows(SearchEntry entry, BoxMarkupView view)
        {
            if (entry.ItemsList != null)
            {
                var list = entry.At.Ancestors().FirstOrDefault(e => BoxMarkupView.NameOf(e) == entry.ItemsList);
                if (list == null || !view.Shows(list)) return false;
                var source = SearchIndexBuilder.Binding.Parse(BoxMarkupView.Attr(list, "ItemsSource"));
                return source is not { IsPlainPath: true }
                    || BindingProbe.Read(view.DataOf(list), source.Path) is IEnumerable items && items.GetEnumerator().MoveNext();
            }
            var menu = MenuOf(entry);
            // A button of a template no list names is no element of the page.
            return menu?.Parent != null && !menu.Ancestors().Any(e => BoxMarkupView.Local(e) == "DataTemplate") && view.Shows(menu.Parent);
        }

        private static XElement MenuOf(SearchEntry entry)
            => entry.At.Ancestors().FirstOrDefault(e => BoxMarkupView.Local(e).EndsWith(".ContextMenu", StringComparison.Ordinal));

        /// <summary>The name of the button that has a menu item's menu.</summary>
        internal static string MenuOwnerOf(SearchEntry entry) => MenuOf(entry)?.Parent is { } button ? BoxMarkupView.NameOf(button) : null;

        /// <summary>What a result's label, its qualifier and its card read, on
        /// the data its place is read from.</summary>
        internal (string Label, string Qualifier, string Card) WordsOf(SearchEntry entry, object payload, PadViewModel pad)
        {
            object data = payload is BoxPlace place ? place.Data : payload ?? pad ?? DataOfPage(entry.Page);
            return (SearchLocator.LabelText(entry.Label, data) ?? string.Empty, SearchLocator.LabelText(entry.Qualifier, data) ?? string.Empty,
                SearchLocator.LabelText(entry.CardTitle, data) ?? string.Empty);
        }

        /// <summary>How many entries that show before this one read the same
        /// words in the same card of the same place. The page finds the label
        /// by its words, as SearchLocator.Find does, so the count says which of
        /// them is meant. A button is counted among the buttons.</summary>
        internal int NthOf(SearchEntry entry, object payload, PadViewModel pad)
        {
            var words = WordsOf(entry, payload, pad);
            object item = payload is BoxPlace ? null : payload;
            int n = 0;
            foreach (var a in _available)
            {
                var e = a.Entry;
                if (e.Page != entry.Page || e.Order >= entry.Order || !ReferenceEquals(a.Pad, pad) || !ReferenceEquals(a.Item, item)) continue;
                if (e.Tab != entry.Tab || e.ExtraKey != entry.ExtraKey || e.RowOptions || e.Kind is SearchKind.MenuItem or SearchKind.Section or SearchKind.Part) continue;
                if ((e.LabelSource == SearchLabelSource.Button) != (entry.LabelSource == SearchLabelSource.Button)) continue;
                if (WordsOf(e, a.Item ?? a.Label, a.Pad) == words && GroupOf(e.At)?.Key == GroupOf(entry.At)?.Key) n++;
            }
            return n;
        }

        /// <summary>The mapping row a row option's result opens: the
        /// controller's first row the option shows on
        /// (SearchNavigator.RowOption), with how many options before it on that
        /// row read the same words.</summary>
        internal (MappingItem Row, int Nth) RowOf(SearchEntry entry, PadViewModel pad)
        {
            static bool Shows(SearchEntry e, MappingItem row)
                => e.ItemGates.All(g => (g.ConverterKey == null || BoxMarkupView.Converter(g.ConverterKey) != null) && BindingProbe.Passes(row, g, BoxMarkupView.Converter));
            var found = pad?.RowsOfSlot.FirstOrDefault(row => Shows(entry, row));
            if (found == null) return (null, 0);
            string words = SearchLocator.LabelText(entry.Label, found);
            return (found, _index.Count(e => e.RowOptions && e.Order < entry.Order && SearchLocator.LabelText(e.Label, found) == words && Shows(e, found)));
        }

        /// <summary>The Settings group a part of that page sits in, as
        /// SettingsPage.GroupOf finds it: its key (SettingsGroup) and the words
        /// its button reads.</summary>
        internal static (string Key, string Words)? GroupOf(XElement part)
        {
            foreach (var at in part?.AncestorsAndSelf() ?? Enumerable.Empty<XElement>())
                if (BoxMarkupView.Attr(at, "SettingSearch.Group") is { } words && BoxMarkupView.NameOf(at) is { } name
                    && name.EndsWith("Group", StringComparison.Ordinal))
                    return (name[..^"Group".Length], SearchIndexBuilder.Binding.Parse(words)?.Path is { } key ? Strings.Get(key) : null);
            return null;
        }

        /// <summary>The value an entry's row shows now: a fold card's summary,
        /// the number and its unit, On or Off, or the picker's
        /// text.</summary>
        private static string ValueOf(SearchEntry entry, object payload)
        {
            if (entry == null) return string.Empty;
            try
            {
                object data = payload is BoxPlace place ? place.Data : payload;
                if (entry.Kind == SearchKind.Card) return BoxMarkupView.Local(entry.At) == "FoldCard" ? SummaryOf(entry.At, data) : string.Empty;
                if (entry.Value == null || entry.RowOptions) return string.Empty;
                switch (entry.Value.Kind)
                {
                    case SearchValueKind.Number:
                        string number = BindingProbe.Format(BindingProbe.Read(data, entry.Value.Path, BoxMarkupView.Converter(entry.Value.ConverterKey)),
                            entry.Value.StringFormat);
                        if (string.IsNullOrEmpty(number)) return string.Empty;
                        string unit = entry.Value.UnitKey != null ? Strings.Get(entry.Value.UnitKey) : entry.Value.UnitText;
                        return string.IsNullOrEmpty(unit) ? number : number + " " + unit;
                    case SearchValueKind.Switch:
                        return BindingProbe.Read(data, entry.Value.Path) is bool on
                            ? (on ? Strings.Instance.Common_On : Strings.Instance.Common_Off) : string.Empty;
                    default:
                        if (entry.ItemsPath != null || new BoxMarkupView(data).PickerOf(BoxMarkupView.RowOf(entry.At)) is not { } picker) return string.Empty;
                        int at = picker.Picked();
                        return at < 0 ? string.Empty : picker.Words[at];
                }
            }
            catch
            {
                return string.Empty;
            }
        }

        /// <summary>A fold card's Summary: its string, or its binding with the
        /// format it has.</summary>
        private static string SummaryOf(XElement card, object data)
        {
            string text = BoxMarkupView.Attr(card, "Summary");
            if (text == null) return string.Empty;
            var binding = SearchIndexBuilder.Binding.Parse(text);
            if (binding == null) return text;
            if (text.Contains("Strings.Instance", StringComparison.Ordinal)) return Strings.Get(binding.Path);
            return BindingProbe.Format(BindingProbe.Read(new BoxMarkupView(data).DataOf(card), binding.Path, BoxMarkupView.Converter(binding.ConverterKey)),
                binding.StringFormat) ?? string.Empty;
        }
    }
}
