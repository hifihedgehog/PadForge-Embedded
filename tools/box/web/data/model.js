// The page's copy of the PadForge state the box holds. Every page reads and
// writes that state through this file and nowhere else, so the pages do not
// change when the box side changes.
//
// The box sends PadForge's own objects under PadForge's own property names.
// Each object carries "$id", a number the box assigns, and "$type", the
// PadForge class name. A list is an array of such objects or of plain values.
// The box writes each object in full once per connection. Every later
// mention of it, in the same message or a later one, is { "$ref": id }, and
// this file swaps each such mention for the object itself. So one object
// shared by many holders is one object here, and the graph can hold cycles:
// walk it by the properties a page needs, never all the way down.
//
// Messages, each a JSON object with an "op":
//   box to page  { op: "graph", root }               the whole state, once per connection
//                { op: "change", id, prop, value }   one property's new value
//   page to box  { op: "set", id, prop, value }      asks the box to write a property
//                { op: "invoke", id, command, arg }  asks the box to run a command
//                { op: "reread", id, prop }          asks the box to send obj[prop] again,
//                                                    or every member when prop is left out
// A list that changes arrives as a change of the property that holds it,
// with the whole new list as the value.
//
// A graph replaces the state whole. One comes with every connection: after
// the socket reconnects, and after the box restarts, when ids start again
// and an old id can name another object. Every on() listener goes with the
// old graph, and each onGraph() function gets the new root, reads its
// objects from it and registers again. The pad page mounts its sections
// again.
//
// Fixture mode: with ?fixture=NAME in the address, the page loads
// /fixtures/NAME.json as the graph and applies its own "set" messages
// locally, so a page can be built and checked with no box behind it.
// "invoke" has no effect there and is logged to the console. "reread"
// gives back the values the page holds, as the box would.
(function () {
    "use strict";

    const byId = new Map();
    const listeners = new Map();
    const graphFns = new Set();
    let root = null;
    let send = null;
    // The objects of the connection there is now, or null from its start until
    // its graph has come. The box numbers its objects anew after a restart, so
    // the number of an object from before is another object's, and the page
    // sends nothing about one: neither a window it still shows, nor a press
    // made before the graph came.
    let own = null;
    let resolveReady;
    const ready = new Promise((resolve) => { resolveReady = resolve; });

    function isRef(v) {
        return v !== null && typeof v === "object" && !Array.isArray(v) && v.$ref !== undefined;
    }

    // Records every object v holds in full, under its $id.
    function index(v, seen) {
        if (v === null || typeof v !== "object" || seen.has(v) || isRef(v)) return;
        seen.add(v);
        if (Array.isArray(v)) {
            for (const item of v) index(item, seen);
            return;
        }
        if (v.$id !== undefined) {
            byId.set(v.$id, v);
            own.add(v);
        }
        for (const k of Object.keys(v)) {
            if (k !== "$id" && k !== "$type") index(v[k], seen);
        }
    }

    // Swaps each { $ref } inside v for the object it names, and returns v,
    // or the object itself when v is a mention.
    function resolve(v, seen) {
        if (v === null || typeof v !== "object") return v;
        if (isRef(v)) {
            const target = byId.get(v.$ref);
            if (target === undefined) console.warn("model: no object " + v.$ref);
            return target;
        }
        if (seen.has(v)) return v;
        seen.add(v);
        if (Array.isArray(v)) {
            for (let i = 0; i < v.length; i++) v[i] = resolve(v[i], seen);
        } else {
            for (const k of Object.keys(v)) {
                if (k !== "$id" && k !== "$type") v[k] = resolve(v[k], seen);
            }
        }
        return v;
    }

    function take(v) {
        index(v, new Set());
        return resolve(v, new Set());
    }

    // Forgets every object the root no longer reaches, as the box forgets
    // them right after a change drops a mention. The box writes a
    // forgotten object in full again when something mentions it
    // later, and index() takes it back under the same $id. Listeners stay
    // with the $id, so a page that listens on an object that comes back
    // hears its changes.
    function sweep() {
        sweeps++;
        const seen = new Set();
        const stack = [root];
        while (stack.length) {
            const v = stack.pop();
            if (v === null || typeof v !== "object" || seen.has(v)) continue;
            seen.add(v);
            if (Array.isArray(v)) {
                for (const item of v) stack.push(item);
            } else {
                for (const k of Object.keys(v)) {
                    if (k !== "$id" && k !== "$type") stack.push(v[k]);
                }
            }
        }
        for (const [id, obj] of byId) {
            if (!seen.has(obj)) byId.delete(id);
        }
    }

    let sweeps = 0;

    // The ids a value mentions, written in full or as { $ref }, down to the
    // first object with an id on each path, as the box records a member's
    // mentions (Channel.cs, OnMemberWritten).
    function mentions(v, out) {
        if (v === null || typeof v !== "object") return out;
        if (Array.isArray(v)) {
            for (const item of v) mentions(item, out);
        } else if (v.$ref !== undefined) {
            out.add(v.$ref);
        } else if (v.$id !== undefined) {
            out.add(v.$id);
        } else {
            for (const k of Object.keys(v)) mentions(v[k], out);
        }
        return out;
    }

    // True when the new value drops an id the old one mentioned, the only
    // way an object can leave the root's reach. The box sweeps on the same
    // test.
    function dropsMention(old, raw) {
        const before = mentions(old, new Set());
        if (before.size === 0) return false;
        const now = mentions(raw, new Set());
        for (const id of before) if (!now.has(id)) return true;
        return false;
    }

    // Writes that miss
    //
    // PadForge builds some lists anew while a page shows them: each refresh
    // of a slot's inputs clears and fills the device filter's entries and the
    // pickers' inputs (PopulateAvailableInputs, InputService.cs 9056-9330,
    // and RebuildPickerDeviceFilterEntries, PadViewModel.cs 1767-1786). In
    // PadForge the click and the list share the UI thread, so a click reaches
    // the object that is live. A write of the page's that crosses such a
    // change on its way names an object the box has dropped, or sends one as
    // its value, and the box finds none (Channel.cs, Set and TryConvert).
    //
    // The box answers a write with that member, in the order it took them,
    // so a write still unanswered when a list that held its object or its
    // value comes in without it missed. It then goes to the one that stands
    // for the same thing in the new list. REBUILT names what PadForge tells
    // the objects of each such class apart by (PadViewModel.cs 1772-1783,
    // and InputChoice's Descriptor and DeviceGuid, by which a picker finds
    // its pick, MappingItem.cs 2750-2758). Where that object already reads
    // the value written, nothing goes.
    const REBUILT = {
        PickerDeviceFilterEntry: ["Key"],
        InputChoice: ["Descriptor", "DeviceGuid"],
    };
    // A write waits this long at the most, and goes again this often, as a
    // slot made and opened has its lists built anew twice within a second.
    const WAIT_MS = 5000, AGAIN = 5;
    let waiting = [];

    // What obj is told apart by, or null for a class PadForge keeps.
    function sameAs(obj) {
        const keys = obj !== null && typeof obj === "object" ? REBUILT[obj.$type] : undefined;
        return keys ? JSON.stringify([obj.$type].concat(keys.map((k) => obj[k]))) : null;
    }

    function wait(obj, prop, value, left) {
        const now = Date.now();
        waiting = waiting.filter((w) => now - w.at < WAIT_MS && !(w.obj === obj && w.prop === prop));
        if (sameAs(obj) !== null || sameAs(value) !== null) waiting.push({ obj, prop, value, left, at: now });
    }

    function answered(id, prop) {
        if (waiting.length) waiting = waiting.filter((w) => w.obj.$id !== id || w.prop !== prop);
    }

    // Sends each write that missed again, when list has taken the place of
    // old, which held its object or its value.
    function missed(old, list) {
        if (!waiting.length || !Array.isArray(old) || !Array.isArray(list)) return;
        const gone = (o) => sameAs(o) !== null && old.includes(o) && !list.includes(o);
        const next = (o) => list.find((n) => sameAs(n) === sameAs(o));
        for (const w of [...waiting]) {
            const objGone = gone(w.obj), valueGone = gone(w.value);
            if (!objGone && !valueGone) continue;
            const obj = objGone ? next(w.obj) : byId.get(w.obj.$id), value = valueGone ? next(w.value) : w.value;
            if (!obj || (valueGone && !value)) continue;
            waiting = waiting.filter((x) => x !== w);
            if (w.left > 0 && Date.now() - w.at < WAIT_MS && obj[w.prop] !== value) write(obj, w.prop, value, w.left - 1);
        }
    }

    function write(obj, prop, value, left) {
        if (!sends(obj)) return;
        wait(obj, prop, value, left);
        send({ op: "set", id: obj.$id, prop, value: mention(value) });
    }

    function sends(obj) { return !!send && !!own && own.has(obj); }

    function fire(obj, prop, value) {
        const m = listeners.get(obj.$id);
        if (!m) return;
        for (const key of [prop, "*"]) {
            const fns = m.get(key);
            if (fns) for (const fn of [...fns]) fn(value, prop, obj);
        }
    }

    function receive(msg) {
        if (msg.op === "graph") {
            byId.clear();
            listeners.clear();
            waiting = [];
            own = new WeakSet();
            root = take(msg.root);
            resolveReady(root);
            for (const fn of [...graphFns]) fn(root);
        } else if (msg.op === "change" && own) {
            const obj = byId.get(msg.id);
            if (!obj) return;
            answered(msg.id, msg.prop);
            const old = obj[msg.prop];
            const drops = dropsMention(old, msg.value);
            const value = take(msg.value);
            obj[msg.prop] = value;
            if (drops) sweep();
            fire(obj, msg.prop, value);
            if (drops) missed(old, value);
        }
    }

    const model = {
        // Resolves with the root object once the first graph has arrived.
        // A page that stays mounted across graphs uses onGraph() instead.
        ready,
        root: () => root,
        // Calls fn(root) with the graph the page has, once one has arrived,
        // and again with each graph after it. Returns a function that stops
        // the calls.
        onGraph(fn) {
            graphFns.add(fn);
            // A graph that arrives before this call runs has called fn already.
            const now = root;
            if (now) queueMicrotask(() => { if (graphFns.has(fn) && root === now) fn(now); });
            return () => graphFns.delete(fn);
        },
        byId: (id) => byId.get(id),
        // How many times the model has walked from the root to forget
        // objects since the page loaded.
        get sweeps() { return sweeps; },
        // Asks the box to write obj[prop]. The page changes when the box's
        // change comes back, never before. An object in the value goes as
        // a mention of its $id. A write that misses an object the box built
        // anew goes again to the one that took its place (REBUILT).
        set(obj, prop, value) {
            write(obj, prop, value, AGAIN);
        },
        // Returns whether the box was asked.
        invoke(obj, command, arg) {
            if (!sends(obj)) return false;
            send({ op: "invoke", id: obj.$id, command, arg: arg === undefined ? null : mention(arg) });
            return true;
        },
        // Asks the box to send obj[prop] again, or every member of obj when
        // prop is left out, though the page holds them. The box answers this
        // page alone with a change for each, as a WPF binding reads its
        // source when a new container binds it (BindingExpression.cs
        // 998-1017), and on() listeners run for each one.
        reread(obj, prop) {
            if (sends(obj)) send(prop === undefined ? { op: "reread", id: obj.$id } : { op: "reread", id: obj.$id, prop });
        },
        // Calls fn(value, prop, obj) on each change of obj[prop], or of any
        // property with prop "*". Returns a function that stops the calls.
        on(obj, prop, fn) {
            let m = listeners.get(obj.$id);
            if (!m) listeners.set(obj.$id, (m = new Map()));
            let fns = m.get(prop);
            if (!fns) m.set(prop, (fns = new Set()));
            fns.add(fn);
            return () => fns.delete(fn);
        },
        // For the socket code: hand each message from the box to receive(),
        // and give connect() the function that sends one to the box.
        receive,
        connect(sender) {
            send = sender;
            own = null;
        },
    };

    // A value the page sends: an object the box gave it goes back as
    // { $ref }, a list of them as a list of mentions.
    function mention(v) {
        if (v === null || typeof v !== "object") return v;
        if (Array.isArray(v)) return v.map(mention);
        if (v.$id !== undefined && byId.get(v.$id) === v) return { $ref: v.$id };
        return v;
    }

    // The fixture's name, or null. The socket code leaves the model alone
    // while it runs on a fixture.
    const fixture = new URLSearchParams(location.search).get("fixture");
    model.fixture = fixture;
    if (fixture) {
        send = (msg) => {
            if (msg.op === "set") receive({ op: "change", id: msg.id, prop: msg.prop, value: msg.value });
            else if (msg.op === "reread") {
                const o = byId.get(msg.id);
                if (!o) return;
                const props = msg.prop === undefined ? Object.keys(o).filter((k) => k.charAt(0) !== "$") : [msg.prop];
                for (const k of props)
                    if (Object.prototype.hasOwnProperty.call(o, k)) receive({ op: "change", id: msg.id, prop: k, value: mention(o[k]) });
            }
            else console.log("invoke", msg.id, msg.command, msg.arg);
        };
        fetch("/fixtures/" + encodeURIComponent(fixture) + ".json")
            .then((r) => r.json())
            .then((r) => receive({ op: "graph", root: r }));
    }

    window.padforge = window.padforge || {};
    window.padforge.model = model;
})();
