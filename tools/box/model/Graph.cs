// Writes PadForge objects the way the page's model reads them
// (tools/box/web/data/model.js): each object carries "$id", a number
// assigned once for the object's life, and "$type", its class name. Member
// names are PadForge's own. A list is an array of objects or of plain values.
// A number JSON has no form for (NaN, the infinities) is written as null.
//
// Two member policies. Saved writes what PadForge's XmlSerializer writes:
// public read/write properties and fields without [XmlIgnore], and get-only
// collections. View writes every public property of a view model, and lists
// its ICommand properties by name under "$commands" instead of as values.
// Either policy leaves out a member whose type is a WPF type, or one JSON
// cannot hold, and records it in Members.LeftOut. The WPF views the page
// draws (Members.Views) are one exception: each goes out as the list its
// ListBox or ComboBox shows. The pictures it shows (Members.Pictures) are
// the other: each goes out as an address. A few classes keep internal what
// PadForge's own views draw them by, which goes out too (Members.s_internal).
using System;
using System.Collections;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Xml.Serialization;

namespace BoxModel.Channel;

public enum Policy { Saved, View }

/// <summary>A step the page may invoke by name on an object, beside its
/// commands: a code-behind step of PadForge's window or pages, which the box
/// runs for the page (PageRoot.Configure). <paramref name="arg"/> is the
/// invoke's arg, Undefined when it has none, and <paramref name="ids"/>
/// finds the objects it mentions as {"$ref": id}.</summary>
public delegate void PageCall(object holder, JsonElement arg, ObjectIds ids);

/// <summary>Ids for objects, assigned on first sight and kept for the
/// object's life. Lookup by id holds the object weakly.</summary>
public sealed class ObjectIds
{
    readonly ConditionalWeakTable<object, StrongBox<long>> _ids = new();
    readonly Dictionary<long, WeakReference<object>> _objects = new();
    long _next;
    /// <summary>The lookup's size at which Of next drops the entries of
    /// objects that are gone. Without it the lookup keeps an entry, and a
    /// weak handle the collector visits on every collection, for every
    /// object given an id in the box's run.</summary>
    int _pruneAt = 4096;

    public long Of(object o)
    {
        // The table answers a lookup without a lock, and nearly every ask is
        // for an object that has its id: a list of choices names the same
        // objects once for each row of a pad's mappings.
        if (_ids.TryGetValue(o, out var known)) return known.Value;
        lock (_objects)
        {
            if (_ids.TryGetValue(o, out var box)) return box.Value;
            box = new StrongBox<long>(++_next);
            _ids.Add(o, box);
            if (_objects.Count >= _pruneAt) Prune();
            _objects[box.Value] = new WeakReference<object>(o);
            return box.Value;
        }
    }

    /// <summary>Drops the entries of objects that are gone, then waits until
    /// the lookup doubles, so the work per id stays constant.</summary>
    void Prune()
    {
        // Removing while enumerating is allowed on .NET Core 3.0 and later.
        foreach (var kv in _objects)
            if (!kv.Value.TryGetTarget(out _)) _objects.Remove(kv.Key);
        _pruneAt = Math.Max(4096, _objects.Count * 2);
    }

    public object Find(long id)
    {
        lock (_objects)
            return _objects.TryGetValue(id, out var r) && r.TryGetTarget(out var o) ? o : null;
    }
}

public sealed class Member
{
    readonly string _name;
    public string Name
    {
        get => _name;
        init
        {
            _name = value;
            Wire = JsonEncodedText.Encode(value, System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping);
        }
    }
    /// <summary>The name as it goes out, encoded once.</summary>
    public JsonEncodedText Wire { get; private init; }
    public Type Type;
    public MemberInfo Info;
    public Func<object, object> Get;
    public Action<object, object> Set;   // null when the member cannot be written
}

/// <summary>Reads a property through a delegate made for its class and type.
/// PropertyInfo.GetValue compiles a method of its own for each property from
/// its second read on, and the classes on the page have some 3,400 of them.
/// Here every property of a reference type shares one compiled method, and
/// those of each other type share another.</summary>
static class Getter
{
    public static Func<object, object> Of(PropertyInfo p)
    {
        var owner = p.DeclaringType;
        var type = p.PropertyType;
        // A struct is read by reference, and these types cannot be a class's
        // type argument.
        if (owner == null || owner.IsValueType || owner.ContainsGenericParameters || type.IsByRef || type.IsByRefLike || type.IsPointer)
            return p.GetValue;
        return ((IRead)Activator.CreateInstance(typeof(Read<,>).MakeGenericType(owner, type), p.GetMethod)).Get;
    }

    interface IRead { object Get(object o); }

    sealed class Read<TOwner, TValue> : IRead where TOwner : class
    {
        readonly Func<TOwner, TValue> _get;
        public Read(MethodInfo get) { _get = get.CreateDelegate<Func<TOwner, TValue>>(); }
        public object Get(object o) => _get((TOwner)o);
    }
}

public sealed class MemberSet
{
    public readonly List<Member> Values = new();
    public readonly List<Member> Commands = new();
    public Member Find(string name) => FindIn(Values, name);
    public Member FindCommand(string name) => FindIn(Commands, name);

    /// <summary>The member of that name in the list, or null. A loop, so a
    /// lookup allocates nothing.</summary>
    public static Member FindIn(IReadOnlyList<Member> members, string name)
    {
        for (int i = 0; i < members.Count; i++)
            if (members[i].Name == name) return members[i];
        return null;
    }
}

public static class Members
{
    static readonly ConcurrentDictionary<(Type, Policy), MemberSet> s_cache = new();
    public static readonly SortedSet<string> LeftOut = new(StringComparer.Ordinal);

    /// <summary>The WPF views the page draws, by class and member: the
    /// Devices page's three lists, which DevicesPage.xaml binds to its
    /// ListBoxes (840, 861 and 880), the main list in parts by kind, then
    /// the Not Connected and Hidden folds, and the menu editor's input
    /// pickers, which PadPage.xaml binds to its ComboBoxes: a keyboard
    /// row's, for Opens With and the Hotbar's Show or Hide (16575 and
    /// 16748), Custom X and Y (16683 and 16708), Click (17257), and the Hotbar's
    /// Previous, Next and Fire (16784, 16810 and 16836). Each goes out as
    /// the list its control shows (GraphWriter.WriteMemberValue). The
    /// pickers' views are made anew on every read (MenuEditorItem.cs
    /// 976-983, MenuEditorItem.Hotbar.cs 100-105, MenuEditorItem.Keyboard.cs
    /// 884), so each goes out as its items in the view's order, group by
    /// group. Every other member of a WPF type stays out.</summary>
    public static readonly HashSet<(Type Class, string Member)> Views = new()
    {
        (typeof(PadForge.ViewModels.DevicesViewModel), nameof(PadForge.ViewModels.DevicesViewModel.MainView)),
        (typeof(PadForge.ViewModels.DevicesViewModel), nameof(PadForge.ViewModels.DevicesViewModel.NotConnectedView)),
        (typeof(PadForge.ViewModels.DevicesViewModel), nameof(PadForge.ViewModels.DevicesViewModel.HiddenView)),
        (typeof(PadForge.ViewModels.KeyboardInputRow), nameof(PadForge.ViewModels.KeyboardInputRow.ChoicesView)),
        (typeof(PadForge.ViewModels.MenuEditorItem), nameof(PadForge.ViewModels.MenuEditorItem.CustomXChoicesView)),
        (typeof(PadForge.ViewModels.MenuEditorItem), nameof(PadForge.ViewModels.MenuEditorItem.CustomYChoicesView)),
        (typeof(PadForge.ViewModels.MenuEditorItem), nameof(PadForge.ViewModels.MenuEditorItem.ClickChoicesView)),
        (typeof(PadForge.ViewModels.MenuEditorItem), nameof(PadForge.ViewModels.MenuEditorItem.HotbarPreviousChoicesView)),
        (typeof(PadForge.ViewModels.MenuEditorItem), nameof(PadForge.ViewModels.MenuEditorItem.HotbarNextChoicesView)),
        (typeof(PadForge.ViewModels.MenuEditorItem), nameof(PadForge.ViewModels.MenuEditorItem.HotbarFireChoicesView)),
    };

    /// <summary>The pictures the page shows, by class and member: a tile of
    /// the icon picker (IconPicker.xaml 160-161), a menu cell's icon
    /// (PadPage.xaml 16959-16963), the selected device's 2D art
    /// (DevicesPage.xaml 971), a profile's controller's (ProfilesPage.xaml
    /// 95), a Touch Controller's pad in its list and each control of a pad in
    /// Arrange. Each goes out as the picture's address, or null while it has none
    /// (PagePictures.cs).</summary>
    public static readonly HashSet<(Type Class, string Member)> Pictures = new()
    {
        (typeof(PadForge.Views.IconPicker.IconChoice), nameof(PadForge.Views.IconPicker.IconChoice.Image)),
        (typeof(PadForge.ViewModels.MenuCellItem), nameof(PadForge.ViewModels.MenuCellItem.IconImage)),
        (typeof(PadForge.ViewModels.DevicesViewModel), nameof(PadForge.ViewModels.DevicesViewModel.SelectedPicture)),
        (typeof(PadForge.ViewModels.ProfileController), nameof(PadForge.ViewModels.ProfileController.Picture)),
        (typeof(PadForge.Views.WorkshopGameItem), nameof(PadForge.Views.WorkshopGameItem.Portrait)),
        (typeof(PadForge.ViewModels.TouchControllerPadRow), nameof(PadForge.ViewModels.TouchControllerPadRow.Picture)),
        (typeof(PadForge.Views.ArrangedControl), nameof(PadForge.Views.ArrangedControl.Picture)),
    };

    /// <summary>What PadForge hands to a view of its own that draws it, by class
    /// and member. The page gets the finished picture's address: a crosshair's
    /// preview (PageRoot.Overlays.cs).</summary>
    static readonly Dictionary<(Type Class, string Member), Func<object, System.Windows.Media.ImageSource>> s_drawn = new()
    {
        [(typeof(PadForge.ViewModels.CrosshairItem), nameof(PadForge.ViewModels.CrosshairItem.Look))] =
            look => CrosshairPreview.Of((PadForge.Services.CrosshairData)look),
    };

    /// <summary>What PadForge's own views read of a class through members it
    /// keeps internal, and the page reads in their place: the layers of a
    /// Home card's 2D art (LiveArtStage.cs 63-117, PagePictures.Layers), and
    /// the preset and finishes a profile's controller is drawn with
    /// (InputService.PictureOf, 4361-4380), and the color of the brush a row
    /// of What Comes Across has for its dot
    /// (CommunityConfigsPanel.xaml.cs 2404-2426). None of them changes on its
    /// object.</summary>
    static readonly Dictionary<Type, Member[]> s_internal = new()
    {
        [typeof(PadForge.Models2D.LiveArt)] = new[]
        {
            Internal<PadForge.Models2D.LiveArt, double>("Width", a => a.Width),
            Internal<PadForge.Models2D.LiveArt, double>("Height", a => a.Height),
            Internal<PadForge.Models2D.LiveArt, double>("StickTravel", a => a.StickTravel),
            Internal<PadForge.Models2D.LiveArt, IReadOnlyList<PageArtLayer>>("Layers", PagePictures.Layers),
        },
        [typeof(PadForge.ViewModels.ProfileController)] = new[]
        {
            Internal<PadForge.ViewModels.ProfileController, string>("PresetId", c => c.PresetId),
            Internal<PadForge.ViewModels.ProfileController, string>("Finishes", c => c.Finishes),
        },
        [typeof(PadForge.Views.WorkshopManifestRowItem)] = new[]
        {
            Internal<PadForge.Views.WorkshopManifestRowItem, string>("DotColor", r =>
                r.DotBrush is System.Windows.Media.SolidColorBrush { Color: var c } ? $"#{c.R:X2}{c.G:X2}{c.B:X2}" : null),
        },
    };

    static Member Internal<TClass, TValue>(string name, Func<TClass, TValue> get) =>
        new() { Name = name, Type = typeof(TValue), Get = o => get((TClass)o) };

    public static MemberSet Of(Type t, Policy policy) => s_cache.GetOrAdd((t, policy), k => Build(k.Item1, k.Item2));

    /// <summary>One line per class met so far: its policy and members.</summary>
    public static IEnumerable<string> Describe() =>
        s_cache.OrderBy(kv => kv.Key.Item1.FullName, StringComparer.Ordinal)
            .Select(kv => $"{kv.Key.Item1.FullName} ({kv.Key.Item2}): {kv.Value.Values.Count} values"
                + (kv.Value.Commands.Count > 0 ? $", {kv.Value.Commands.Count} commands" : "")
                + ": " + string.Join(", ", kv.Value.Values.Select(m => m.Name)));

    static int Depth(Type t) { int d = 0; for (var b = t.BaseType; b != null; b = b.BaseType) d++; return d; }

    static MemberSet Build(Type t, Policy policy)
    {
        var set = new MemberSet();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var all = t.GetMembers(BindingFlags.Public | BindingFlags.Instance)
            .Where(m => m is PropertyInfo || m is FieldInfo)
            .OrderBy(m => Depth(m.DeclaringType)).ThenBy(m => m.MetadataToken);
        foreach (var m in all)
        {
            if (!seen.Add(m.Name)) continue;   // a 'new' member hides its base
            Type type;
            Func<object, object> get;
            Action<object, object> set1 = null;
            bool xmlIgnore = m.GetCustomAttribute<XmlIgnoreAttribute>() != null;
            if (m is PropertyInfo p)
            {
                if (p.GetIndexParameters().Length != 0 || p.GetMethod?.IsPublic != true) continue;
                type = p.PropertyType;
                get = Getter.Of(p);
                if (p.SetMethod?.IsPublic == true) set1 = p.SetValue;
                if (policy == Policy.Saved && (xmlIgnore || (set1 == null && !IsList(type)))) continue;
                if (policy == Policy.View && typeof(System.Windows.Input.ICommand).IsAssignableFrom(type))
                {
                    set.Commands.Add(new Member { Name = p.Name, Type = type, Info = p, Get = get });
                    continue;
                }
                if (s_drawn.TryGetValue((t, p.Name), out var draw))
                {
                    set.Values.Add(new Member { Name = p.Name, Type = typeof(string), Info = p, Get = o => PagePictures.UrlOf(draw(p.GetValue(o))) });
                    continue;
                }
                if (Pictures.Contains((t, p.Name)))
                {
                    set.Values.Add(new Member
                    {
                        Name = p.Name, Type = typeof(string), Info = p,
                        Get = o => PagePictures.UrlOf(p.GetValue(o) as System.Windows.Media.ImageSource),
                    });
                    continue;
                }
            }
            else
            {
                var f = (FieldInfo)m;
                if (f.IsLiteral) continue;
                if (policy == Policy.Saved && (xmlIgnore || f.IsInitOnly)) continue;
                type = f.FieldType;
                get = f.GetValue;
                if (!f.IsInitOnly) set1 = f.SetValue;
            }
            string why = WpfType(type) is Type w && !Views.Contains((t, m.Name)) ? "WPF type " + w.FullName
                : Unwritable(type) is Type u ? "no JSON form for " + u.FullName : null;
            if (why != null)
            {
                LeftOut.Add($"{t.FullName}.{m.Name}: {why}");
                continue;
            }
            set.Values.Add(new Member { Name = m.Name, Type = type, Info = m, Get = get, Set = set1 });
        }
        if (policy == Policy.View && s_internal.TryGetValue(t, out var kept)) set.Values.AddRange(kept);
        return set;
    }

    public static bool IsList(Type t) => t != typeof(string) && typeof(IEnumerable).IsAssignableFrom(t);

    public static Type WpfType(Type t)
    {
        if (t == null) return null;
        if (t.IsArray) return WpfType(t.GetElementType());
        if (t.IsGenericType)
            foreach (var a in t.GetGenericArguments())
                if (WpfType(a) is Type w) return w;
        string ns = t.Namespace ?? "";
        bool windows = ns == "System.Windows" || ns.StartsWith("System.Windows.", StringComparison.Ordinal);
        // A WPF type declared on the box for PadForge's files to compile
        // carries [WpfShim], wherever its namespace (ICollectionView is in
        // System.ComponentModel).
        if (t.GetCustomAttributes(false).Any(a => a.GetType().Name == "WpfShimAttribute")) return t;
        return windows && t != typeof(System.Windows.Input.ICommand) ? t : null;
    }

    static Type Unwritable(Type t)
    {
        if (t.IsArray) return Unwritable(t.GetElementType());
        if (t.IsPointer || typeof(Delegate).IsAssignableFrom(t) || typeof(MemberInfo).IsAssignableFrom(t))
            return t;
        if (t.IsGenericType)
            foreach (var a in t.GetGenericArguments())
                if (Unwritable(a) is Type u) return u;
        return null;
    }
}

/// <summary>One walk over an object graph, written as JSON. Records what
/// the page's model cannot hold: an object reached twice (the page would
/// keep two copies under one id), a cycle, a number JSON has no form for,
/// and a dictionary (an object with no "$id").</summary>
public sealed class GraphWriter
{
    readonly ObjectIds _ids;
    readonly HashSet<object> _path = new(ReferenceEqualityComparer.Instance);
    readonly Dictionary<object, string> _first = new(ReferenceEqualityComparer.Instance);
    public readonly List<string> Problems = new();
    public readonly Dictionary<Type, string> TypeNames = new();
    /// <summary>For a class named here, only these members are written, in
    /// this order. The pad page's PadViewModel has hundreds of public
    /// members, most of them the hub's.</summary>
    public readonly Dictionary<Type, string[]> Only = new();
    /// <summary>Per class and member: a list the getter builds anew on every
    /// read whose items are objects that keep their life elsewhere in the
    /// graph, such as a filter over a collection the page also holds. Its
    /// items go out as the objects they are, with "$id", so the page can
    /// name one back, in place of the values a list built anew is written
    /// as.</summary>
    public readonly HashSet<(Type, string)> KeptItems = new();
    /// <summary>The calls of a class by name, listed under "$commands" after
    /// its commands. A class has the calls of its base classes too.</summary>
    public readonly Dictionary<Type, Dictionary<string, PageCall>> Calls = new();

    /// <summary>The call of that name for a class or one of its base
    /// classes, or null.</summary>
    public PageCall CallOf(Type t, string name)
    {
        for (var d = t; d != null; d = d.BaseType)
            if (Calls.TryGetValue(d, out var calls) && calls.TryGetValue(name, out var call)) return call;
        return null;
    }

    /// <summary>The names of a class's calls, its base classes' after its own.</summary>
    List<string> CallNamesOf(Type t)
    {
        List<string> names = null;
        for (var d = t; d != null; d = d.BaseType)
            if (Calls.TryGetValue(d, out var calls))
                foreach (var n in calls.Keys) (names ??= new List<string>()).Add(n);
        return names;
    }
    /// <summary>Where the write stands, for a problem's line: the caller's
    /// text, and the members and items gone into since. It is put into words
    /// only when there is a problem (At), since a text for every item of
    /// every list took a good part of a write's time.</summary>
    string _from = "";
    readonly List<(string Name, int Index)> _at = new();

    string At()
    {
        var s = new System.Text.StringBuilder(_from);
        foreach (var (name, index) in _at)
            if (name == null) s.Append('[').Append(index).Append(']');   // a list's item
            else if (index < 0) s.Append('.').Append(name);              // a member
            else s.Append('[').Append(name).Append(']');                 // a dictionary's entry
        return s.ToString();
    }

    void Leave() => _at.RemoveAt(_at.Count - 1);

    static readonly JsonEncodedText s_ref = JsonEncodedText.Encode("$ref"), s_id = JsonEncodedText.Encode("$id"),
        s_type = JsonEncodedText.Encode("$type");

    /// <summary>Off: an object reached again is written again in full, and a
    /// cycle is written as null. On: both are written as {"$ref": id}.</summary>
    public bool Refs;
    /// <summary>With Refs on, the ids of the objects written in full so far.
    /// One writer serves one page connection, across all its messages: an
    /// object goes in full the first time and as {"$ref": id} after.</summary>
    public readonly HashSet<long> Sent = new();
    /// <summary>The classes of the objects written as values, without
    /// "$id": the items of lists built anew on every read. The page may send
    /// one back, by its "$type" and members (Connection.TryMakeValue).</summary>
    public readonly HashSet<Type> ValueTypes = new();
    /// <summary>Called for each object written, with its policy.</summary>
    public Action<object, Policy> ObjectWritten;
    /// <summary>Called for each list written, with the object and member that hold it.</summary>
    public Action<object, object, string, Policy> ListWritten;
    /// <summary>Called after each member of an object with an id is written:
    /// the object's id, the member, its value, and the ids of the objects
    /// the value mentions, in full or as {"$ref": id}, down to the first
    /// object with an id on each path. Those are the member's edges in the
    /// graph the page holds.</summary>
    public Action<long, string, object, List<long>> MemberWritten;

    /// <summary>Members of objects with an id whose value threw while it was
    /// written, by holder id and member. Each is written as null from then
    /// on, as a member whose getter throws is (WriteObjectBody).</summary>
    public readonly HashSet<(long Holder, string Member)> Unwritable = new();

    /// <summary>The innermost member of an object with an id whose write
    /// threw since this was last cleared, or null.</summary>
    public (long Holder, string Member)? Threw;

    /// <summary>The edges of the members being written, innermost last.</summary>
    readonly Stack<List<long>> _collect = new();

    /// <summary>A value written as a JSON string, number, bool or null.
    /// A culture is written as its name: the pages bind a culture only to
    /// match a language row and to set a row's Language (SettingsPage.xaml
    /// 340-351), and its own members are the framework's formats.</summary>
    public static bool IsScalar(object v) =>
        v is null or string or bool or char or Enum or byte or sbyte or short or ushort or int or uint
            or long or ulong or decimal or float or double or Guid or DateTime or DateTimeOffset or TimeSpan
            or IntPtr or UIntPtr or CultureInfo;

    public GraphWriter(ObjectIds ids) { _ids = ids; }

    public string TypeName(Type t) => TypeNames.TryGetValue(t, out var n) ? n : t.Name;

    /// <summary>The value members written for a class under a policy, cut to
    /// the Only list where the class has one.</summary>
    public IReadOnlyList<Member> ValuesOf(Type t, Policy policy) => CutOf(t, policy).Values;

    /// <summary>The value member of that name written for a class under a
    /// policy, or null.</summary>
    public Member ValueOf(Type t, Policy policy, string name) =>
        name != null && CutOf(t, policy).ByName.TryGetValue(name, out var m) ? m : null;

    /// <summary>The commands listed for a class under a policy, cut the same way.</summary>
    public IReadOnlyList<Member> CommandsOf(Type t, Policy policy) => CutOf(t, policy).Commands;

    /// <summary>A class's members under a policy, cut to its Only list: the
    /// values and the commands, in the Only list's order, and the names in
    /// that list the class does not have.</summary>
    sealed class Cut
    {
        public string[] Only;
        public IReadOnlyList<Member> Values, Commands;
        public string[] Missing;
        public readonly Dictionary<string, Member> ByName = new(StringComparer.Ordinal);
    }

    readonly Dictionary<(Type, Policy), Cut> _cuts = new();

    /// <summary>The cut for a class, made the first time it is asked for and
    /// again only when the class's Only entry is replaced. The connection
    /// asks on every PropertyChanged it hears (Channel.OnPropertyChanged),
    /// so a cut made on each ask costs a list and a lookup of every Only
    /// name in the class's members for each event PadViewModel raises.</summary>
    Cut CutOf(Type t, Policy policy)
    {
        Only.TryGetValue(t, out var only);
        if (_cuts.TryGetValue((t, policy), out var cut) && ReferenceEquals(cut.Only, only)) return cut;
        var members = Members.Of(t, policy);
        cut = new Cut { Only = only, Values = members.Values, Commands = members.Commands, Missing = Array.Empty<string>() };
        if (only != null)
        {
            var values = new List<Member>();
            var commands = new List<Member>();
            var missing = new List<string>();
            foreach (var n in only)
            {
                var value = members.Find(n);
                var command = members.FindCommand(n);
                if (value != null) values.Add(value);
                if (command != null) commands.Add(command);
                if (value == null && command == null) missing.Add(n);
            }
            cut.Values = values;
            cut.Commands = commands;
            cut.Missing = missing.ToArray();
        }
        foreach (var m in cut.Values) cut.ByName.TryAdd(m.Name, m);
        _cuts[(t, policy)] = cut;
        return cut;
    }

    /// <summary>Writes one member's value of an object: in the object's own
    /// entry, or as the value of a change. Track is false for a member of an
    /// object written without an id (a struct, or an item of a list built
    /// anew on every read): its mentions count for the member that holds it.</summary>
    public void WriteMember(Utf8JsonWriter w, object holder, string member, object value, Policy policy, string path,
        bool track = true)
    {
        _from = path;
        _at.Clear();
        if (track && holder != null && !holder.GetType().IsValueType)
            WriteTracked(w, holder, _ids.Of(holder), member, value, policy);
        else
            WriteMemberValue(w, holder, member, value, policy, false);
    }

    /// <summary>What a member with no mentions reports. Never written to.</summary>
    static readonly List<long> s_none = new();

    /// <summary>WriteMember for a member of an object with an id.</summary>
    void WriteTracked(Utf8JsonWriter w, object holder, long holderId, string member, object value, Policy policy)
    {
        if (Unwritable.Count > 0 && Unwritable.Contains((holderId, member)))
        {
            w.WriteNullValue();
            MemberWritten?.Invoke(holderId, member, null, s_none);
            return;
        }
        // Most members are plain values, which mention nothing.
        var edges = s_none;
        bool collects = !IsScalar(value);
        if (collects) _collect.Push(edges = new List<long>());
        try
        {
            if (collects) WriteMemberValue(w, holder, member, value, policy, true);
            else Write(w, value, policy);
        }
        catch
        {
            Threw ??= (holderId, member);
            throw;
        }
        finally { if (collects) _collect.Pop(); }
        MemberWritten?.Invoke(holderId, member, value, edges);
    }

    void WriteMemberValue(Utf8JsonWriter w, object holder, string member, object value, Policy policy, bool track)
    {
        if (value is IEnumerable list and not string and not byte[] and not IDictionary)
        {
            if (holder != null && IsFresh(holder, member, value, policy))
            {
                // A list the getter builds anew on every read, items and all
                // (PadForge's choice lists, such as MappingItem.Shaping.cs
                // 88). Its items have no life to keep an id for: they are
                // written as values, without "$id", and nothing watches them.
                w.WriteStartArray();
                var items = Items(list);
                try
                {
                    for (int i = 0; Next(items, i, out var item); i++)
                    {
                        _at.Add((null, i));
                        if (item != null && !item.GetType().IsValueType && item is not string
                            && item is not IEnumerable && item is not Type && item is not Delegate)
                            WriteObject(w, item, policy, asValue: true);
                        else
                            Write(w, item, policy);
                        Leave();
                    }
                }
                finally { (items as IDisposable)?.Dispose(); }
                w.WriteEndArray();
                return;
            }
            if (track) ListWritten?.Invoke(value, holder, member, policy);
            // A view the page draws (Members.Views) goes out as its ListBox
            // shows it: its groups while it groups, each with its Name,
            // ItemCount and Items, else its items (Groups and
            // InternalGetEnumerator, ListCollectionView.cs 252-255 and
            // 2262-2272). The connection hears the view itself, which raises
            // Reset each time it is made again.
            if (value is System.ComponentModel.ICollectionView { Groups: { } groups })
            {
                Write(w, groups, policy);
                return;
            }
        }
        Write(w, value, policy);
    }

    /// <summary>Per class and member: whether the getter returns a new list
    /// on every read. Found by reading the member a second time, once.</summary>
    static readonly ConcurrentDictionary<(Type, string), bool> s_fresh = new();

    /// <summary>The members found to build a new list on every read.</summary>
    public static IEnumerable<string> FreshMembers =>
        s_fresh.Where(kv => kv.Value).Select(kv => $"{kv.Key.Item1.FullName}.{kv.Key.Item2}").OrderBy(s => s, StringComparer.Ordinal);

    bool IsFresh(object holder, string member, object value, Policy policy)
    {
        var t = holder.GetType();
        if (t.IsValueType) return false;
        var key = (t, member);
        if (KeptItems.Contains(key)) return false;
        if (s_fresh.TryGetValue(key, out bool fresh)) return fresh;
        var m = Members.Of(t, policy).Find(member);
        object again = null;
        try { again = m?.Get(holder); } catch { }
        fresh = m != null && again != null && !ReferenceEquals(value, again);
        s_fresh[key] = fresh;
        return fresh;
    }

    public void Write(Utf8JsonWriter w, object v, Policy policy, string path)
    {
        _from = path;
        _at.Clear();
        Write(w, v, policy);
    }

    /// <summary>Per class, whether its values go out as objects and not in
    /// one of the other forms of Write. The last class asked for is kept
    /// apart, since a list's items are mostly of one.</summary>
    readonly Dictionary<Type, bool> _asObject = new();
    Type _lastType;
    bool _lastAsObject;

    bool IsObject(object v)
    {
        var t = v.GetType();
        if (ReferenceEquals(t, _lastType)) return _lastAsObject;
        if (!_asObject.TryGetValue(t, out bool known))
            _asObject[t] = known = !IsScalar(v) && v is not (IEnumerable or Type or Delegate);
        _lastType = t;
        return _lastAsObject = known;
    }

    void Write(Utf8JsonWriter w, object v, Policy policy)
    {
        if (v != null && IsObject(v))
        {
            WriteObject(w, v, policy);
            return;
        }
        switch (v)
        {
            case null: w.WriteNullValue(); return;
            case string s: w.WriteStringValue(s); return;
            case bool b: w.WriteBooleanValue(b); return;
            case char c: w.WriteStringValue(c.ToString()); return;
            case Enum e: w.WriteStringValue(e.ToString()); return;
            case byte or sbyte or short or ushort or int or uint or long:
                w.WriteNumberValue(Convert.ToInt64(v, CultureInfo.InvariantCulture)); return;
            case ulong ul: w.WriteNumberValue(ul); return;
            case decimal m: w.WriteNumberValue(m); return;
            case float f:
                if (float.IsFinite(f)) w.WriteNumberValue(f);
                else { w.WriteNullValue(); Problems.Add($"{At()}: {f.ToString(CultureInfo.InvariantCulture)} written as null"); }
                return;
            case double d:
                if (double.IsFinite(d)) w.WriteNumberValue(d);
                else { w.WriteNullValue(); Problems.Add($"{At()}: {d.ToString(CultureInfo.InvariantCulture)} written as null"); }
                return;
            case Guid g: w.WriteStringValue(g.ToString("D")); return;
            case DateTime dt: w.WriteStringValue(dt.ToString("o", CultureInfo.InvariantCulture)); return;
            case DateTimeOffset dto: w.WriteStringValue(dto.ToString("o", CultureInfo.InvariantCulture)); return;
            case TimeSpan ts: w.WriteStringValue(ts.ToString("c", CultureInfo.InvariantCulture)); return;
            case CultureInfo ci: w.WriteStringValue(ci.Name); return;
            case IntPtr ip: w.WriteNumberValue(ip.ToInt64()); return;
            case UIntPtr up: w.WriteNumberValue(up.ToUInt64()); return;
            case byte[] bytes: w.WriteBase64StringValue(bytes); return;
            case Type or Delegate:
                w.WriteNullValue(); Problems.Add($"{At()}: {v.GetType().Name} written as null"); return;
            case IDictionary dict:
                Problems.Add($"{At()}: dictionary {v.GetType().Name} written as an object with no $id");
                w.WriteStartObject();
                foreach (DictionaryEntry de in dict)
                {
                    string key = Convert.ToString(de.Key, CultureInfo.InvariantCulture);
                    w.WritePropertyName(key);
                    _at.Add((key, 0));
                    Write(w, de.Value, policy);
                    Leave();
                }
                w.WriteEndObject();
                return;
            case IEnumerable list:
            {
                w.WriteStartArray();
                var items = Items(list);
                try
                {
                    for (int i = 0; Next(items, i, out var item); i++)
                    {
                        _at.Add((null, i));
                        Write(w, item, policy);
                        Leave();
                    }
                }
                finally { (items as IDisposable)?.Dispose(); }
                w.WriteEndArray();
                return;
            }
        }
        WriteObject(w, v, policy);
    }

    /// <summary>The list's enumerator, or null, with a problem recorded, when
    /// the list throws instead of giving one. The array is then written
    /// empty.</summary>
    IEnumerator Items(IEnumerable list)
    {
        try { return list.GetEnumerator(); }
        catch (Exception e)
        {
            Problems.Add($"{At()}: the list threw {e.GetType().Name}: {e.Message} (written empty)");
            return null;
        }
    }

    /// <summary>Moves to the list's next item: false at the end, and false
    /// with a problem recorded when the list throws, so the array ends with
    /// the items before it and the message stays whole JSON. A list changed
    /// while it is written throws so. A throw from writing an item is not
    /// caught here: the writer is then inside the item, and the message
    /// cannot be finished (Connection.Send).</summary>
    bool Next(IEnumerator items, int i, out object item)
    {
        item = null;
        if (items == null) return false;
        try
        {
            if (!items.MoveNext()) return false;
            item = items.Current;
            return true;
        }
        catch (Exception e)
        {
            Problems.Add($"{At()}[{i}]: the list threw {e.GetType().Name}: {e.Message} (the list ends there)");
            return false;
        }
    }

    int _valueDepth;

    void WriteObject(Utf8JsonWriter w, object o, Policy policy, bool asValue = false)
    {
        var t = o.GetType();
        // A struct has no identity to keep an id for: it is written in full
        // each time, without "$id". So is an item of a list built anew on
        // every read (asValue).
        bool reference = !t.IsValueType && !asValue;
        if (asValue && _valueDepth >= 4)
        {
            Problems.Add($"{At()}: {TypeName(t)} nested too deep in values built on every read (written as null)");
            w.WriteNullValue();
            return;
        }
        if (asValue)
        {
            _valueDepth++;
            ValueTypes.Add(t);
        }
        bool full;
        try { full = WriteObjectBody(w, o, t, policy, reference); }
        finally { if (asValue) _valueDepth--; }
        if (full && !asValue) ObjectWritten?.Invoke(o, policy);
    }

    /// <summary>Writes the object in full and returns true, or writes it as
    /// {"$ref": id} or null and returns false.</summary>
    bool WriteObjectBody(Utf8JsonWriter w, object o, Type t, Policy policy, bool reference)
    {
        long id = reference ? _ids.Of(o) : 0;
        // A mention of an object with an id, in full or not, is an edge of
        // the member being written.
        if (reference && _collect.Count > 0) _collect.Peek().Add(id);
        // An object still being written, higher up, is in Sent too.
        if (reference && Refs && !Sent.Add(id))
        {
            w.WriteStartObject();
            w.WriteNumber(s_ref, id);
            w.WriteEndObject();
            return false;
        }
        if (reference && !Refs)
        {
            // Without Refs, an object reached inside itself goes as null, and
            // a repeat is written again and reported. With Refs the Sent set
            // above has caught both, and nothing here holds the object past
            // the write.
            if (_path.Contains(o))
            {
                Problems.Add($"{At()}: cycle back to {TypeName(t)} #{id} (written as null)");
                w.WriteNullValue();
                return false;
            }
            if (_first.TryGetValue(o, out var firstPath))
                Problems.Add($"{At()}: {TypeName(t)} #{id} already written at {firstPath}");
            else
                _first[o] = At();
            _path.Add(o);
        }
        // The object leaves the path however its body ends. A throw that
        // left it there would make every later write of it a cycle.
        try
        {
            var cut = CutOf(t, policy);
            foreach (var n in cut.Missing)
                Problems.Add($"{At()}: {TypeName(t)} has no written member {n}");
            w.WriteStartObject();
            if (reference) w.WriteNumber(s_id, id);
            w.WriteString(s_type, TypeName(t));
            var callNames = Calls.Count == 0 ? null : CallNamesOf(t);
            if (cut.Commands.Count > 0 || callNames != null)
            {
                w.WriteStartArray("$commands");
                foreach (var c in cut.Commands) w.WriteStringValue(c.Wire);
                if (callNames != null)
                    foreach (var n in callNames) w.WriteStringValue(n);
                w.WriteEndArray();
            }
            foreach (var m in cut.Values)
            {
                object value;
                try { value = m.Get(o); }
                catch (Exception e)
                {
                    var inner = e is TargetInvocationException tie && tie.InnerException != null ? tie.InnerException : e;
                    Problems.Add($"{At()}.{m.Name}: getter threw {inner.GetType().Name}: {inner.Message} (written as null)");
                    value = null;
                }
                w.WritePropertyName(m.Wire);
                _at.Add((m.Name, -1));
                if (reference) WriteTracked(w, o, id, m.Name, value, policy);
                else WriteMemberValue(w, o, m.Name, value, policy, false);
                Leave();
            }
            w.WriteEndObject();
        }
        finally
        {
            if (reference && !Refs) _path.Remove(o);
        }
        return true;
    }
}
