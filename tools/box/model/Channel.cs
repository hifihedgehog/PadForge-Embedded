// The box's side of one page connection: the messages
// tools/box/web/data/model.js reads and sends.
//
// Box to page: { op: "graph", root } once, then { op: "change", id, prop,
// value } for each member that changed. Page to box: { op: "set", id, prop,
// value } and { op: "invoke", id, command, arg }.
//
// The connection watches every object and list it has sent. An object's
// PropertyChanged marks that member, and a list's CollectionChanged marks the
// member of each sent holder the list was last sent under. A marked member
// goes out on the next Flush with the value it holds then, so the newest value
// wins and a burst of changes is one message per member. The host calls Flush
// after each message from the page (Receive does) and once per pass of
// PadForge's UI timer (InputService.cs 40 and 2599-2604, 33 ms).
//
// Two filters, F1 and F2 below. F1: a scalar member whose value equals the
// last value this connection sent for it is not sent again, except as the
// answer to a set. F2: the connection keeps the graph the page holds, as the
// ids each sent member mentions: right after a change that dropped a mention,
// it sweeps that graph from the root and forgets every object the page can no
// longer reach. A forgotten object gets no changes, and a later mention writes
// it in full again under the same id.
//
// A message whose write throws is not sent, and the member whose value threw
// goes as null from then on, as a member whose getter throws does. After a
// change that fails, the connection sends the graph again. A graph that
// still fails after GraphTries tries, or that throws outside any member,
// ends the connection's sending (Failed), and the connection hands its send
// function FailedMark, on which the box closes the page's socket with 1011.
//
// All calls are made on the thread that owns the view models, as PadForge
// makes every view-model write on its dispatcher (InputService.cs 27-30).
// WPF takes a PropertyChanged raised on another thread and updates its
// bindings on the dispatcher, so a view model may raise one there. A
// connection given its thread's post function does the same: a change event
// raised on another thread is posted to the connection's own thread, and
// each class and member that raised one is logged once.
using System;
using System.Collections;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Collections.Specialized;
using System.ComponentModel;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Windows.Input;

namespace BoxModel.Channel;

public sealed class Connection : IDisposable
{
    readonly ObjectIds _ids;
    readonly GraphWriter _gw;
    readonly Action<string> _send;
    readonly Action<string> _log;
    /// <summary>The thread the connection was made on, which owns the view
    /// models, and its post function, or null to take every event where it
    /// is raised.</summary>
    readonly System.Threading.Thread _owner = System.Threading.Thread.CurrentThread;
    readonly Action<Action> _post;
    /// <summary>The classes and members that raised a change event off the
    /// owner's thread, logged once each across the process.</summary>
    static readonly ConcurrentDictionary<(Type, string), bool> s_offThread = new();

    /// <summary>The objects sent on this connection, by id, with the policy
    /// each was written under. Ids only: nothing here keeps an object alive.</summary>
    readonly Dictionary<long, Policy> _policy = new();

    /// <summary>For each list sent, the holders it was sent under: the
    /// holder's id and the member that held it.</summary>
    readonly ConditionalWeakTable<object, List<(long Holder, string Member)>> _holders = new();

    /// <summary>Per object sent, per member that holds a watched list, the
    /// list this connection last sent there and whether it went empty.</summary>
    readonly Dictionary<long, Dictionary<string, (WeakReference<object> List, bool Empty, bool Changed)>> _lists = new();

    /// <summary>The member FlushRound is reading. A change its list raises
    /// during the read is in the value sent next.</summary>
    (long, string) _reading;

    /// <summary>Objects and lists this connection handles events of, for Dispose.</summary>
    readonly ConditionalWeakTable<object, object> _watching = new();
    readonly List<WeakReference<object>> _watched = new();
    /// <summary>The size of _watched at which Watch next drops the entries of
    /// objects that are gone. Rows' cells and sources are made anew on
    /// changes, and each one the page is sent adds an entry.</summary>
    int _pruneWatchedAt = 1024;

    /// <summary>Members marked since the last flush, in the order first marked.</summary>
    readonly List<(long Id, string Member)> _dirty = new();
    readonly HashSet<(long, string)> _dirtySet = new();

    /// <summary>Members marked by a set from the page: sent even when the
    /// value did not change.</summary>
    readonly HashSet<(long, string)> _forced = new();

    /// <summary>The graph the page holds: per object sent (and the root), per
    /// member, the ids the member's value mentions. A member that mentions
    /// nothing has no entry, and neither has an object all of whose members
    /// mention nothing.</summary>
    readonly Dictionary<long, Dictionary<string, long[]>> _edges = new();

    /// <summary>The same graph read backward: per object, the holders whose
    /// members mention it, and how many times each does.</summary>
    readonly Dictionary<long, Dictionary<long, int>> _in = new();

    /// <summary>The ids that changes dropped since the last sweep, where the
    /// next sweep starts.</summary>
    readonly HashSet<long> _dropped = new();

    /// <summary>Each sweep is checked against a walk from the root while a
    /// file named sweep-check sits beside the box.</summary>
    static readonly bool s_checkSweeps = File.Exists(Path.Combine(AppContext.BaseDirectory, "sweep-check"));
    int _sweepsChecked, _sweepsDiffered;

    /// <summary>Per object sent, per scalar member, the last value sent.</summary>
    readonly Dictionary<long, Dictionary<string, object>> _last = new();

    long _rootId;
    bool _sweepNeeded;

    /// <summary>The graph's root and the function that writes it, kept to
    /// send the graph again when a change cannot be written.</summary>
    Action<Utf8JsonWriter, GraphWriter> _writeRoot;
    object _root;

    /// <summary>True once a graph could not be written, after the members
    /// that threw were set to null (SendGraph). The page then holds no graph
    /// the connection can follow, so the connection sends nothing more and
    /// drops what the page sends. Logged once.</summary>
    public bool Failed { get; private set; }

    /// <summary>Handed to the send function once, in place of a message,
    /// when the connection fails. Every message is a JSON object, and this
    /// is not JSON. The page's queue takes it by reference
    /// (BoxBridge.Outbox.Post) and closes the socket with 1011, so the
    /// page does not sit open on a model that sends nothing.</summary>
    public static readonly string FailedMark = "the connection failed";

    /// <summary>The tries a graph gets. Each failed try sets the member that
    /// threw to null for the next.</summary>
    const int GraphTries = 4;

    /// <summary>Changes not sent because the page holds the value (F1),
    /// sweeps run, and objects forgotten (F2), since the connection opened.</summary>
    public int SkippedUnchanged, Sweeps, Forgotten;
    /// <summary>Of SkippedUnchanged, the lists raised again unchanged.</summary>
    public int SkippedLists;
    /// <summary>Time spent in sweeps, in milliseconds.</summary>
    public double SweepMs;
    /// <summary>Time spent in flushes, sweeps included, in milliseconds.</summary>
    public double FlushMs;
    /// <summary>While set, each change sent is counted here under its
    /// type and member, with its bytes, for the slow-message line.</summary>
    public Dictionary<string, (int Count, long Bytes)> SentByMember;

    readonly PropertyChangedEventHandler _onProperty;
    readonly NotifyCollectionChangedEventHandler _onCollection;

    public int MessagesSent;
    public long BytesSent;

    /// <summary>Why the page may not set this object's member or run its
    /// command or call of this name now, or null when it may. A set it
    /// refuses still gets its answer, the value the box holds.</summary>
    public Func<object, string, string> Refuses;

    public Connection(ObjectIds ids, GraphWriter writer, Action<string> send, Action<string> log,
        Action<Action> post = null)
    {
        _post = post;
        _ids = ids;
        _gw = writer;
        _gw.Refs = true;
        _gw.ObjectWritten = OnObjectWritten;
        _gw.ListWritten = OnListWritten;
        _gw.MemberWritten = OnMemberWritten;
        _send = send;
        _log = log ?? (_ => { });
        _onProperty = OnPropertyChanged;
        _onCollection = OnCollectionChanged;
    }

    // ── Box to page ──

    /// <summary>Sends the whole state. A connection sends it once, first,
    /// and again when a change cannot be written (FlushRound). Sending it
    /// again starts the connection over, as model.js does on a graph
    /// (byId.clear()). Root is the object writeRoot writes at the top, with
    /// its members written through GraphWriter.WriteMember.</summary>
    public void SendGraph(Action<Utf8JsonWriter, GraphWriter> writeRoot, object root)
    {
        if (_closed) return;
        _writeRoot = writeRoot;
        _root = root;
        for (int tries = 1; ; tries++)
        {
            // Each try starts from nothing sent, so what a failed try
            // recorded as sent, which never left the box, is gone.
            Reset();
            _rootId = _ids.Of(root);
            var e = Send(w =>
            {
                w.WriteString("op", "graph");
                w.WritePropertyName("root");
                writeRoot(w, _gw);
            });
            if (e == null) return;
            if (!MarkUnwritable(e, "the graph") || tries == GraphTries)
            {
                Reset();
                Failed = true;
                _closed = true;
                _log("the connection sends nothing more");
                _send(FailedMark);
                return;
            }
        }
    }

    /// <summary>After a write threw: sets the member whose value threw to
    /// null from then on (GraphWriter.Unwritable) and logs it. False when
    /// the throw came from outside any member.</summary>
    bool MarkUnwritable(Exception e, string what)
    {
        if (_gw.Threw is not { } at)
        {
            _log($"{what} could not be written. " + Describe(e));
            return false;
        }
        _gw.Unwritable.Add(at);
        var holder = _ids.Find(at.Holder);
        string type = holder == null ? "object" : _gw.TypeName(holder.GetType());
        _log($"{what} could not be written: the value of {type} #{at.Holder}.{at.Member} threw, and that member "
            + "goes as null from now on. " + Describe(e));
        return true;
    }

    /// <summary>Forgets everything sent: the page's graph, the marks and
    /// the last values.</summary>
    void Reset()
    {
        _gw.Sent.Clear();
        _policy.Clear();
        _dirty.Clear();
        _dirtySet.Clear();
        _forced.Clear();
        _edges.Clear();
        _in.Clear();
        _dropped.Clear();
        _last.Clear();
        _lists.Clear();
        _sweepNeeded = false;
    }

    /// <summary>Run at the start of each flush: the work PadForge posts to its
    /// dispatcher to run before the window draws, which the box runs before
    /// it sends. The list's build is one (PadViewModel.List.cs 103-115, at
    /// DataBind priority).</summary>
    public Action BeforeFlush;

    bool _closed;

    /// <summary>The page is gone, and nothing more is sent to it.</summary>
    internal bool Closed => _closed;

    /// <summary>Sends each marked member's current value, one change message
    /// per member. Returns the number of messages sent.</summary>
    public int Flush()
    {
        if (_closed) return 0;
        long started = System.Diagnostics.Stopwatch.GetTimestamp();
        BeforeFlush?.Invoke();
        // A getter read for one change can raise more (a row's Cells builds
        // the list, MappingItem.List.cs 364-371, which raises Cells on every
        // row). Those go out in the same flush, for up to four rounds.
        int n = 0;
        for (int round = 0; round < 4 && _dirty.Count > 0; round++) n += FlushRound();
        if (_sweepNeeded) Sweep();
        FlushMs += System.Diagnostics.Stopwatch.GetElapsedTime(started).TotalMilliseconds;
        return n;
    }

    int FlushRound()
    {
        var batch = _dirty.ToArray();
        _dirty.Clear();
        _dirtySet.Clear();
        int n = 0;
        foreach (var (id, member) in batch)
        {
            bool forced = _forced.Remove((id, member));
            var o = _ids.Find(id);
            if (o == null || !_policy.TryGetValue(id, out var policy)) continue;
            var m = FindValue(o, policy, member);
            if (m == null) continue;
            object value;
            var reading = _reading;
            _reading = (id, member);
            try { value = m.Get(o); }
            catch (Exception e)
            {
                _log($"change: {_gw.TypeName(o.GetType())} #{id}.{member} was not sent. Its getter threw "
                    + $"{Inner(e).GetType().Name}: {Inner(e).Message}");
                continue;
            }
            finally { _reading = reading; }
            // The same list the member last sent, unchanged since: WPF sets a
            // binding's target only when the value differs (DependencyObject.cs
            // 1512, 3375-3387), so a member raised again with it changes
            // nothing. A change of the list's items raises its own
            // CollectionChanged, which marks it (OnCollectionChanged), and
            // each item with an id has its own changes.
            if (!forced && value is INotifyCollectionChanged && _lists.TryGetValue(id, out var listsOf)
                && listsOf.TryGetValue(member, out var sentList) && !sentList.Changed
                && sentList.List.TryGetTarget(out var wasList) && ReferenceEquals(wasList, value))
            {
                SkippedUnchanged++;
                SkippedLists++;
                continue;
            }
            // F1: the page already holds this value.
            if (!forced && GraphWriter.IsScalar(value) && _last.TryGetValue(id, out var lastOf)
                && lastOf.TryGetValue(member, out var was) && Equals(was, value))
            {
                SkippedUnchanged++;
                continue;
            }
            long bytesBefore = BytesSent;
            if (Send(w =>
                {
                    w.WriteString("op", "change");
                    w.WriteNumber("id", id);
                    w.WriteString("prop", member);
                    w.WritePropertyName("value");
                    _gw.WriteMember(w, o, member, value, policy, $"#{id}.{member}");
                }) is { } failed)
            {
                // The write may have recorded objects as sent that never
                // left the box, so the page gets the whole state again,
                // which holds every value this round had left to send, and
                // null for the member that threw.
                MarkUnwritable(failed, $"change: {_gw.TypeName(o.GetType())} #{id}.{member}");
                _log("the graph goes again");
                SendGraph(_writeRoot, _root);
                return n;
            }
            n++;
            if (SentByMember != null)
            {
                string key = _gw.TypeName(o.GetType()) + "." + member;
                var (count, bytes) = SentByMember.GetValueOrDefault(key);
                SentByMember[key] = (count + 1, bytes + BytesSent - bytesBefore);
            }
            // F2, right after the change that dropped a mention, so the
            // changes still queued skip what it cut off.
            if (_sweepNeeded) Sweep();
        }
        return n;
    }

    // ── Page to box ──

    /// <summary>Applies one message from the page, then flushes, so the
    /// page sees what its message changed. A message that cannot be applied
    /// is logged and dropped.</summary>
    public void Receive(string json)
    {
        if (_closed) return;
        var outer = t_current;
        t_current = this;
        try
        {
            using var doc = JsonDocument.Parse(json);
            var r = doc.RootElement;
            string op = r.TryGetProperty("op", out var opEl) && opEl.ValueKind == JsonValueKind.String ? opEl.GetString() : null;
            switch (op)
            {
                case "set": Set(r); break;
                case "invoke": Invoke(r); break;
                case "reread": Reread(r); break;
                default: _log($"message with op '{op}' ignored"); break;
            }
        }
        catch (JsonException e) { _log("message is not JSON: " + e.Message); }
        catch (Exception e) { _log($"message not applied: {Inner(e).GetType().Name}: {Inner(e).Message}"); }
        finally { t_current = outer; }
        Flush();
    }

    [ThreadStatic] static Connection t_current;

    /// <summary>The connection whose message is being applied on this
    /// thread, or null: the page a call answers.</summary>
    public static Connection Current => t_current;

    /// <summary>Sends this page alone a message of the box's own, such as
    /// a file it asked for.</summary>
    public void Tell(string op, Action<Utf8JsonWriter> write)
    {
        if (_closed) return;
        var ms = new MemoryStream();
        using (var w = new Utf8JsonWriter(ms))
        {
            w.WriteStartObject();
            w.WriteString("op", op);
            write(w);
            w.WriteEndObject();
        }
        _send(System.Text.Encoding.UTF8.GetString(ms.GetBuffer(), 0, (int)ms.Length));
    }

    /// <summary>{ op: "set", id, prop, value }: writes the member through its
    /// public setter, so PadForge's own setter runs (clamps, rebuilds and
    /// all). The member is then sent back with the value it holds, whether
    /// the set took, was clamped, or failed.</summary>
    void Set(JsonElement r)
    {
        long id = r.GetProperty("id").GetInt64();
        string prop = r.GetProperty("prop").GetString();
        var o = _ids.Find(id);
        if (o == null || !_policy.TryGetValue(id, out var policy))
        {
            _log($"set: no object #{id} on this connection");
            return;
        }
        var m = FindValue(o, policy, prop);
        if (m == null)
        {
            _log($"set: {_gw.TypeName(o.GetType())} has no member {prop} on the page");
            return;
        }
        MarkDirty(id, prop);
        _forced.Add((id, prop));
        if (Refuses?.Invoke(o, prop) is string no)
        {
            _log($"set: {_gw.TypeName(o.GetType())}.{prop} refused: {no}");
            return;
        }
        if (m.Set == null)
        {
            _log($"set: {_gw.TypeName(o.GetType())}.{prop} cannot be written");
            return;
        }
        if (!r.TryGetProperty("value", out var v))
        {
            _log($"set: no value for {_gw.TypeName(o.GetType())}.{prop}");
            return;
        }
        if (!TryConvert(v, m.Type, out var value, out var why))
        {
            _log($"set: {_gw.TypeName(o.GetType())}.{prop}: {why}");
            return;
        }
        try { m.Set(o, value); }
        catch (Exception e) { _log($"set: {_gw.TypeName(o.GetType())}.{prop} setter threw {Inner(e).GetType().Name}: {Inner(e).Message}"); }
    }

    /// <summary>{ op: "invoke", id, command, arg }: runs the command as a
    /// button bound to it would: CanExecute, then Execute. A name that is no
    /// command of the class runs the class's call of that name
    /// (GraphWriter.Calls), with the arg as the page sent it.</summary>
    void Invoke(JsonElement r)
    {
        long id = r.GetProperty("id").GetInt64();
        string name = r.GetProperty("command").GetString();
        var o = _ids.Find(id);
        if (o == null || !_policy.TryGetValue(id, out var policy))
        {
            _log($"invoke: no object #{id} on this connection");
            return;
        }
        if (Refuses?.Invoke(o, name) is string no)
        {
            _log($"invoke: {_gw.TypeName(o.GetType())}.{name} refused: {no}");
            return;
        }
        var c = MemberSet.FindIn(_gw.CommandsOf(o.GetType(), policy), name);
        if (c == null)
        {
            var call = _gw.CallOf(o.GetType(), name);
            if (call == null)
            {
                _log($"invoke: {_gw.TypeName(o.GetType())} has no command {name} on the page");
                return;
            }
            call(o, r.TryGetProperty("arg", out var callArg) ? callArg : default, _ids);
            return;
        }
        if (c.Get(o) is not ICommand cmd)
        {
            _log($"invoke: {_gw.TypeName(o.GetType())}.{name} is null");
            return;
        }
        object arg = null;
        if (r.TryGetProperty("arg", out var a) && a.ValueKind != JsonValueKind.Null
            && !TryConvert(a, ParameterType(cmd), out arg, out var why))
        {
            _log($"invoke: {_gw.TypeName(o.GetType())}.{name}: {why}");
            return;
        }
        if (!cmd.CanExecute(arg))
        {
            _log($"invoke: {_gw.TypeName(o.GetType())}.{name} cannot run now");
            return;
        }
        cmd.Execute(arg);
    }

    /// <summary>{ op: "reread", id, prop }: sends the member again as its
    /// getter reads it now, or with no prop every member the object went out
    /// with, as a WPF binding reads its source when a new container binds
    /// it (BindingExpression.cs 998-1017). The change goes to this page
    /// alone, whether or not the value moved. It changes nothing on the
    /// box, so a dialog does not refuse it.</summary>
    void Reread(JsonElement r)
    {
        long id = r.GetProperty("id").GetInt64();
        var o = _ids.Find(id);
        if (o == null || !_policy.TryGetValue(id, out var policy))
        {
            _log($"reread: no object #{id} on this connection");
            return;
        }
        string prop = r.TryGetProperty("prop", out var p) && p.ValueKind == JsonValueKind.String ? p.GetString() : null;
        bool found = false;
        foreach (var m in _gw.ValuesOf(o.GetType(), policy))
        {
            if (prop != null && m.Name != prop) continue;
            MarkDirty(id, m.Name);
            _forced.Add((id, m.Name));
            found = true;
        }
        if (!found && prop != null) _log($"reread: {_gw.TypeName(o.GetType())} has no member {prop} on the page");
    }

    // ── Watching what was sent ──

    void OnObjectWritten(object o, Policy policy)
    {
        if (o.GetType().IsValueType) return;
        long id = _ids.Of(o);
        _policy.TryAdd(id, policy);
        if (o is INotifyPropertyChanged inpc && Watch(o))
            inpc.PropertyChanged += _onProperty;
    }

    void OnListWritten(object list, object holder, string member, Policy policy)
    {
        if (list is not INotifyCollectionChanged incc || holder == null || holder.GetType().IsValueType) return;
        long holderId = _ids.Of(holder);
        var hs = _holders.GetValue(list, _ => new List<(long, string)>());
        if (!hs.Contains((holderId, member))) hs.Add((holderId, member));
        // The writer reports the list before it writes the items (Graph.cs
        // WriteMemberValue), so the count is the one the page gets.
        if (!_lists.TryGetValue(holderId, out var listsOf)) _lists[holderId] = listsOf = new();
        bool empty = list is ICollection { Count: 0 };
        listsOf[member] = listsOf.TryGetValue(member, out var was) && was.List.TryGetTarget(out var l) && ReferenceEquals(l, list)
            ? (was.List, empty, false)
            : (new WeakReference<object>(list), empty, false);
        if (Watch(list)) incc.CollectionChanged += _onCollection;
    }

    bool Watch(object o)
    {
        if (_watching.TryGetValue(o, out _)) return false;
        _watching.Add(o, null);
        if (_watched.Count >= _pruneWatchedAt)
        {
            // An object that is gone raises nothing and needs no unhooking.
            _watched.RemoveAll(r => !r.TryGetTarget(out _));
            _pruneWatchedAt = Math.Max(1024, _watched.Count * 2);
        }
        _watched.Add(new WeakReference<object>(o));
        return true;
    }

    /// <summary>True when the event came on another thread than the
    /// connection's, after posting <paramref name="again"/> to that one.</summary>
    bool PostedToOwner(object sender, string member, Action again)
    {
        if (_post == null || System.Threading.Thread.CurrentThread == _owner) return false;
        if (s_offThread.TryAdd((sender?.GetType(), member ?? ""), true))
            _log($"{(sender == null ? "an object" : _gw.TypeName(sender.GetType()))} raised a change of "
                + $"{(string.IsNullOrEmpty(member) ? "its members" : member)} on another thread. It is taken on the model's");
        _post(again);
        return true;
    }

    void OnPropertyChanged(object sender, PropertyChangedEventArgs e)
    {
        if (sender == null) return;
        if (PostedToOwner(sender, e.PropertyName, () => OnPropertyChanged(sender, e))) return;
        long id = _ids.Of(sender);
        if (!_policy.TryGetValue(id, out var policy)) return;   // not sent since the last graph
        if (string.IsNullOrEmpty(e.PropertyName))
        {
            foreach (var m in _gw.ValuesOf(sender.GetType(), policy)) MarkDirty(id, m.Name);
            return;
        }
        if (_gw.ValueOf(sender.GetType(), policy, e.PropertyName) is { } one) MarkDirty(id, one.Name);
    }

    void OnCollectionChanged(object sender, NotifyCollectionChangedEventArgs e)
    {
        if (PostedToOwner(sender, "the list", () => OnCollectionChanged(sender, e))) return;
        if (!_holders.TryGetValue(sender, out var hs)) return;
        bool empty = sender is ICollection { Count: 0 };
        for (int i = hs.Count - 1; i >= 0; i--)
        {
            var (holderId, member) = hs[i];
            // A holder forgotten (F2), or whose member was last sent with
            // another value, hears nothing more from this list. The record
            // is read here, not the holder's getter: a getter can change its
            // list as it is read (MacroItem.cs 4636-4653 rebuilds an empty
            // list, Clear first), and a read inside the list's own change
            // raises that change again, without end.
            if (_ids.Find(holderId) == null || !_policy.ContainsKey(holderId)
                || !_lists.TryGetValue(holderId, out var listsOf) || !listsOf.TryGetValue(member, out var sent)
                || !sent.List.TryGetTarget(out var was) || !ReferenceEquals(was, sender))
            {
                hs.RemoveAt(i);
                continue;
            }
            // Nothing for the page: a list sent empty that is still empty.
            if (sent.Empty && empty) continue;
            listsOf[member] = (sent.List, sent.Empty, true);
            // The member FlushRound is reading goes out next, so it is not
            // marked again. The change is still recorded, or FlushRound would
            // take the same list back from the getter as unchanged.
            if (_reading == (holderId, member)) continue;
            MarkDirty(holderId, member);
        }
    }

    void MarkDirty(long id, string member)
    {
        if (_dirtySet.Add((id, member))) _dirty.Add((id, member));
    }

    // ── The page's graph (F1, F2) ──

    void OnMemberWritten(long holderId, string member, object value, List<long> mentions)
    {
        long[] before = null;
        if (_edges.TryGetValue(holderId, out var edgesOf)) edgesOf.TryGetValue(member, out before);
        // The same mentions as before change nothing in the page's graph.
        if (!CollectionsMarshal.AsSpan(mentions).SequenceEqual(before))
        {
            var now = mentions.ToArray();
            // A dropped mention is the only way an object can leave the
            // page's reach. The sweep starts from every id dropped.
            if (before != null)
            {
                var kept = now.Length > 16 ? new HashSet<long>(now) : null;
                foreach (var x in before)
                {
                    if (kept != null ? !kept.Contains(x) : Array.IndexOf(now, x) < 0) { _sweepNeeded = true; _dropped.Add(x); }
                    Unlink(x, holderId);
                }
            }
            foreach (var x in now) Link(x, holderId);
            if (now.Length > 0)
            {
                if (edgesOf == null) _edges[holderId] = edgesOf = new();
                edgesOf[member] = now;
            }
            else if (edgesOf.Remove(member) && edgesOf.Count == 0) _edges.Remove(holderId);
        }
        if (!_last.TryGetValue(holderId, out var lastOf)) _last[holderId] = lastOf = new();
        if (GraphWriter.IsScalar(value)) lastOf[member] = value;
        else lastOf.Remove(member);
        // A member sent with a value other than the list it last held hears
        // nothing more from that list.
        if (_lists.TryGetValue(holderId, out var listsOf) && listsOf.TryGetValue(member, out var sent)
            && !(sent.List.TryGetTarget(out var l) && ReferenceEquals(l, value)))
            listsOf.Remove(member);
    }

    /// <summary>F2: forgets every object sent that the page's graph no
    /// longer reaches from the root. Only what the dropped mentions reach can
    /// have left it. Every other object sent was reached before the drops,
    /// by a path that runs through no dropped mention, since such a path
    /// would run into what the dropped objects reach. So the sweep walks that
    /// part alone, keeps what a holder outside it still mentions and what
    /// those reach, and forgets the rest: the objects a walk from the root
    /// would forget.</summary>
    void Sweep()
    {
        long started = System.Diagnostics.Stopwatch.GetTimestamp();
        _sweepNeeded = false;
        Sweeps++;
        var gone = new List<long>();
        if (DroppedMentionNothing())
        {
            // Then the part below is the dropped objects alone, none of which
            // holds another, so each stays while anything still mentions it.
            // The choices of a pad's rows are such objects, dropped once by
            // each row when the pad's devices change.
            foreach (var d in _dropped)
                if (d != _rootId && _policy.ContainsKey(d) && !Mentioned(d)) gone.Add(d);
            _dropped.Clear();
        }
        else SweepPart(gone);
        if (s_checkSweeps) CheckSweep(gone);
        foreach (var id in gone)
        {
            if (_edges.TryGetValue(id, out var edgesOf))
                foreach (var ids in edgesOf.Values)
                    foreach (var x in ids) Unlink(x, id);
            _policy.Remove(id);
            _gw.Sent.Remove(id);
            _edges.Remove(id);
            _last.Remove(id);
            _lists.Remove(id);
        }
        foreach (var id in gone) _in.Remove(id);
        Forgotten += gone.Count;
        SweepMs += System.Diagnostics.Stopwatch.GetElapsedTime(started).TotalMilliseconds;
    }

    bool DroppedMentionNothing()
    {
        foreach (var d in _dropped)
            if (_edges.ContainsKey(d)) return false;
        return true;
    }

    /// <summary>Whether the root or an object the page holds mentions this one.</summary>
    bool Mentioned(long id)
    {
        if (_in.TryGetValue(id, out var from))
            foreach (var h in from.Keys)
                if (h == _rootId || _policy.ContainsKey(h)) return true;
        return false;
    }

    /// <summary>The sweep's walk over what the dropped mentions reach: adds
    /// the objects the page can no longer reach to <paramref name="gone"/>.</summary>
    void SweepPart(List<long> gone)
    {
        var part = new HashSet<long>();
        var stack = new Stack<long>();
        foreach (var d in _dropped)
            if (d != _rootId && _policy.ContainsKey(d) && part.Add(d)) stack.Push(d);
        _dropped.Clear();
        while (stack.Count > 0)
        {
            if (!_edges.TryGetValue(stack.Pop(), out var edgesOf)) continue;
            foreach (var ids in edgesOf.Values)
                foreach (var x in ids)
                    if (x != _rootId && _policy.ContainsKey(x) && part.Add(x)) stack.Push(x);
        }
        var kept = new HashSet<long>();
        foreach (var y in part)
            if (_in.TryGetValue(y, out var from))
                foreach (var h in from.Keys)
                    if (!part.Contains(h) && (h == _rootId || _policy.ContainsKey(h))) { kept.Add(y); stack.Push(y); break; }
        while (stack.Count > 0)
        {
            if (!_edges.TryGetValue(stack.Pop(), out var edgesOf)) continue;
            foreach (var ids in edgesOf.Values)
                foreach (var x in ids)
                    if (part.Contains(x) && kept.Add(x)) stack.Push(x);
        }
        foreach (var id in part)
            if (!kept.Contains(id)) gone.Add(id);
    }

    void Link(long x, long holder)
    {
        if (!_in.TryGetValue(x, out var from)) _in[x] = from = new();
        from[holder] = from.GetValueOrDefault(holder) + 1;
    }

    void Unlink(long x, long holder)
    {
        if (!_in.TryGetValue(x, out var from) || !from.TryGetValue(holder, out int n)) return;
        if (n > 1) from[holder] = n - 1;
        else if (from.Remove(holder) && from.Count == 0) _in.Remove(x);
    }

    /// <summary>The walk from the root that the sweep stands for: logs the
    /// objects one forgets and the other keeps, before the sweep forgets
    /// anything.</summary>
    void CheckSweep(List<long> gone)
    {
        _sweepsChecked++;
        var reach = new HashSet<long> { _rootId };
        var stack = new Stack<long>();
        stack.Push(_rootId);
        while (stack.Count > 0)
        {
            if (!_edges.TryGetValue(stack.Pop(), out var edgesOf)) continue;
            foreach (var ids in edgesOf.Values)
                foreach (var x in ids)
                    if (reach.Add(x)) stack.Push(x);
        }
        var byWalk = new HashSet<long>();
        foreach (var id in _policy.Keys)
            if (!reach.Contains(id)) byWalk.Add(id);
        var bySweep = new HashSet<long>(gone);
        if (byWalk.SetEquals(bySweep)) return;
        _sweepsDiffered++;
        if (_sweepsDiffered <= 5)
            _log($"sweep check: sweep {Sweeps} forgets {bySweep.Count}, the walk from the root {byWalk.Count}, "
                + $"{bySweep.Count(i => !byWalk.Contains(i))} only by the sweep, {byWalk.Count(i => !bySweep.Contains(i))} only by the walk");
    }

    Member FindValue(object o, Policy policy, string name) => _gw.ValueOf(o.GetType(), policy, name);

    // ── Values from the page ──

    /// <summary>A value this connection sent without an id, an item of a
    /// list built anew on every read (GraphWriter.ValueTypes), sent back as
    /// it went out: its "$type" and its members. It is made again with its
    /// class's constructor without arguments and those members, each of
    /// which must have a public setter. WPF's ComboBox hands its binding the
    /// item it holds, and a list built anew is matched by Equals, as
    /// MenuHostOption is for Steer With (MenuEditorItem.cs 11-28 and
    /// 709-733). Without "$type" the class is the member's own, which must
    /// be one this connection sent as a value.</summary>
    bool TryMakeValue(JsonElement v, Type t, out object value, out string why)
    {
        value = null;
        why = null;
        Type made = null;
        string name = null;
        if (v.TryGetProperty("$type", out var typeEl))
        {
            name = typeEl.ValueKind == JsonValueKind.String ? typeEl.GetString() : null;
            foreach (var sent in _gw.ValueTypes)
                if (_gw.TypeName(sent) == name) { made = sent; break; }
        }
        else if (_gw.ValueTypes.Contains(t))
        {
            made = t;
        }
        if (made == null)
        {
            why = name == null
                ? "an object value must be a mention { \"$ref\": id } or a value this connection sent, with its \"$type\""
                : $"no {name} went out as a value on this connection";
            return false;
        }
        if (!t.IsAssignableFrom(made))
        {
            why = $"a {_gw.TypeName(made)} is not a {t.Name}";
            return false;
        }
        var make = made.GetConstructor(Type.EmptyTypes);
        if (make == null)
        {
            why = $"{_gw.TypeName(made)} has no constructor without arguments";
            return false;
        }
        var o = make.Invoke(null);
        foreach (var member in v.EnumerateObject())
        {
            if (member.Name.StartsWith('$')) continue;
            var p = made.GetProperty(member.Name, BindingFlags.Public | BindingFlags.Instance);
            if (p?.SetMethod is not { IsPublic: true })
            {
                why = $"{_gw.TypeName(made)}.{member.Name} cannot be set";
                return false;
            }
            if (!TryConvert(member.Value, p.PropertyType, out var x, out why))
            {
                why = $"{_gw.TypeName(made)}.{member.Name}: {why}";
                return false;
            }
            try { p.SetValue(o, x); }
            catch (Exception e)
            {
                why = $"{_gw.TypeName(made)}.{member.Name} setter threw {Inner(e).GetType().Name}: {Inner(e).Message}";
                return false;
            }
        }
        value = o;
        return true;
    }

    /// <summary>A JSON value as a member's type. A mention { "$ref": n } is
    /// the object of that id, which must have been sent on this connection.
    /// Any other object is a value this connection sent without an id
    /// (TryMakeValue). null on a double or a float is NaN, the form NaN goes
    /// out in.</summary>
    bool TryConvert(JsonElement v, Type t, out object value, out string why)
    {
        value = null;
        why = null;
        var under = Nullable.GetUnderlyingType(t);
        if (v.ValueKind == JsonValueKind.Null)
        {
            if (t == typeof(double)) { value = double.NaN; return true; }
            if (t == typeof(float)) { value = float.NaN; return true; }
            if (!t.IsValueType || under != null) return true;
            why = $"null for {t.Name}";
            return false;
        }
        if (under != null) t = under;
        if (v.ValueKind == JsonValueKind.Object)
        {
            if (!v.TryGetProperty("$ref", out var refEl)) return TryMakeValue(v, t, out value, out why);
            if (!refEl.TryGetInt64(out long refId))
            {
                why = "an object value must be a mention { \"$ref\": id }";
                return false;
            }
            var target = _policy.ContainsKey(refId) ? _ids.Find(refId) : null;
            if (target == null) { why = $"no object #{refId} on this connection"; return false; }
            if (!t.IsInstanceOfType(target)) { why = $"#{refId} is a {_gw.TypeName(target.GetType())}, not a {t.Name}"; return false; }
            value = target;
            return true;
        }
        if (t == typeof(object))
        {
            switch (v.ValueKind)
            {
                case JsonValueKind.String: value = v.GetString(); return true;
                case JsonValueKind.True: value = true; return true;
                case JsonValueKind.False: value = false; return true;
                case JsonValueKind.Number:
                    value = v.TryGetInt32(out int i) ? i : v.TryGetInt64(out long l) ? l : v.GetDouble();
                    return true;
            }
        }
        if (v.ValueKind == JsonValueKind.Array)
        {
            Type elem = t.IsArray ? t.GetElementType()
                : t.IsGenericType && t.GetGenericArguments().Length == 1 ? t.GetGenericArguments()[0] : null;
            if (elem == null) { why = $"a list for {t.Name}"; return false; }
            var items = (IList)Activator.CreateInstance(typeof(List<>).MakeGenericType(elem));
            foreach (var item in v.EnumerateArray())
            {
                if (!TryConvert(item, elem, out var x, out why)) return false;
                items.Add(x);
            }
            if (t.IsArray)
            {
                var arr = Array.CreateInstance(elem, items.Count);
                items.CopyTo(arr, 0);
                value = arr;
            }
            else if (t.IsInstanceOfType(items)) value = items;
            else { why = $"a list for {t.Name}"; return false; }
            return true;
        }
        if (t.IsEnum)
        {
            if (v.ValueKind == JsonValueKind.String && Enum.TryParse(t, v.GetString(), false, out var e)
                && Enum.IsDefined(t, e))
            {
                value = e;
                return true;
            }
            why = $"'{v}' is not a {t.Name} name";
            return false;
        }
        if (t == typeof(CultureInfo))
        {
            // A culture goes out as its name (GraphWriter.Write), so a write
            // names one.
            if (v.ValueKind == JsonValueKind.String)
            {
                try { value = CultureInfo.GetCultureInfo(v.GetString()); return true; }
                catch (CultureNotFoundException) { }
            }
            why = $"'{v}' is not a culture name";
            return false;
        }
        if (t == typeof(char))
        {
            var s = v.ValueKind == JsonValueKind.String ? v.GetString() : null;
            if (s is { Length: 1 }) { value = s[0]; return true; }
            why = "a char is a one-letter string";
            return false;
        }
        try
        {
            value = JsonSerializer.Deserialize(v.GetRawText(), t);
            return true;
        }
        catch (Exception e)
        {
            why = $"{v.ValueKind} for {t.Name}: {e.Message}";
            return false;
        }
    }

    /// <summary>The parameter type of a command made with CommunityToolkit's
    /// RelayCommand&lt;T&gt; or AsyncRelayCommand&lt;T&gt;, else object.</summary>
    static Type ParameterType(ICommand cmd)
    {
        foreach (var i in cmd.GetType().GetInterfaces())
            if (i.IsGenericType && i.Name.StartsWith("IRelayCommand`", StringComparison.Ordinal))
                return i.GetGenericArguments()[0];
        return typeof(object);
    }

    // ── Wire ──

    /// <summary>Writes one message and hands it to the page's queue. Returns
    /// null, or what the write threw, and then nothing is sent, since the
    /// message is not whole JSON. The writer's problems are logged either
    /// way.</summary>
    Exception Send(Action<Utf8JsonWriter> body)
    {
        using var ms = new MemoryStream();
        Exception failed = null;
        _gw.Threw = null;
        try
        {
            using var w = new Utf8JsonWriter(ms, new JsonWriterOptions
            {
                Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
            });
            w.WriteStartObject();
            body(w);
            w.WriteEndObject();
        }
        catch (Exception e) { failed = e; }
        foreach (var p in _gw.Problems) _log(p);
        _gw.Problems.Clear();
        if (failed != null) return failed;
        MessagesSent++;
        BytesSent += ms.Length;
        _send(System.Text.Encoding.UTF8.GetString(ms.GetBuffer(), 0, (int)ms.Length));
        return null;
    }

    static Exception Inner(Exception e) =>
        e is TargetInvocationException { InnerException: not null } t ? t.InnerException : e;

    /// <summary>An exception's type, message and stack, for a write that
    /// failed: those are faults in the box's code or PadForge's.</summary>
    static string Describe(Exception e)
    {
        var x = Inner(e);
        return $"{x.GetType().Name}: {x.Message}\n{x.StackTrace}";
    }

    /// <summary>Stops handling the events of everything sent.</summary>
    public void Dispose()
    {
        _closed = true;
        BeforeFlush = null;
        if (s_checkSweeps) _log($"sweep check: {_sweepsChecked} sweeps checked, {_sweepsDiffered} differed from the walk from the root");
        _edges.Clear();
        _in.Clear();
        _dropped.Clear();
        _last.Clear();
        _lists.Clear();
        _forced.Clear();
        foreach (var r in _watched)
        {
            if (!r.TryGetTarget(out var o)) continue;
            if (o is INotifyPropertyChanged inpc) inpc.PropertyChanged -= _onProperty;
            if (o is INotifyCollectionChanged incc) incc.CollectionChanged -= _onCollection;
        }
        _watched.Clear();
        _watching.Clear();
    }
}
