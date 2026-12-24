// Checks the Pair dialog's live line, its lists and its search
// (pages/devices-pair.js) with controllers and a radio the run makes up: it
// puts them into the page's model as the box would send them, and what the
// page then calls on Bluetooth is heard here and does not reach the box.
// - A pad that paired keeps its success line when it falls asleep, also when
//   the box says it is done before it says it is connected.
// - Once that pad is removed, the line reads the search's words again.
// - A pad BlueZ drops without pairing it keeps "did not pair".
// - A Remove that has the focus keeps it while the search adds, renames and
//   drops devices.
// - A name with $& and $$ in it stays as it is written.
// - A graph that comes while one of PadForge's families shows asks for no
//   search, and one with the box's own family does.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var FILE = "Views/PairDeviceDialog.xaml", out = B.result(FILE);
    var ownInvoke = M.invoke, was = null, calls = [], next = 900000010, id = null;
    var D = {};

    function q(sel) { return document.querySelector(sel); }
    function bt() { return M.root().Bluetooth; }
    function change(obj, prop, value) { M.receive({ op: "change", id: obj, prop: prop, value: value }); }
    function check(ok, why) { if (!ok) throw new Error(why); }
    function line() { return q(".bp-status").textContent; }
    function made(name, state) {
        var n = next++;
        D[n] = Object.assign({ $id: n, $type: "BluetoothDevice", $commands: ["Pair", "Remove"], Name: name, State: "", IsPaired: false, IsConnected: false }, state);
        return n;
    }
    // The two lists by their devices' numbers, in full where the page may
    // have dropped one, as the box writes them.
    function lists(found, paired) {
        function full(n) { return M.byId(n) ? { $ref: n } : Object.assign({}, D[n]); }
        change(id, "Paired", paired.map(full));
        change(id, "Found", found.map(full));
    }
    function row(list, name) {
        return Array.prototype.filter.call(document.querySelectorAll(list + " .bp-row"), function (r) { return r.querySelector(".bp-name").textContent === name; })[0];
    }
    function rec(l, what) { out.records.push({ line: l, check: what }); }
    function raw() {
        return new Promise(function (resolve, reject) {
            var ws = new WebSocket((location.protocol === "https:" ? "wss:" : "ws:") + "//" + location.host + "/ws");
            ws.onmessage = function (ev) { var m = JSON.parse(ev.data); if (m.op === "graph") { ws.close(); resolve(m); } };
            ws.onerror = reject;
        });
    }
    // A graph as after a reconnect, the Pair dialog open on a family.
    async function graph(boxFamily) {
        var m = await raw(), found = null;
        (function look(v) {
            if (v === null || typeof v !== "object" || found) return;
            if (v.$id === id) { found = v; return; }
            Object.keys(v).forEach(function (k) { look(v[k]); });
        })(m.root);
        check(found, "the graph holds no Bluetooth");
        Object.assign(found, { IsAvailable: true, PairOpen: true });
        m.root.PairDevice = { $id: next++, $type: "PairDeviceDialog", $commands: [], BoxFamily: boxFamily, Family: 0, FamilyEnabled: true, TitleText: "Wii", PairShown: true };
        calls = [];
        M.receive(m);
        await B.waitFor(function () { return q(".bp-dialog"); }, 3000, "the dialog of the new graph");
        await B.sleep(100);
        return calls.filter(function (c) { return c.command === "Search"; }).map(function (c) { return c.arg; });
    }

    try {
        await B.waitFor(function () { return M.root() && bt() && bt().$id !== undefined; }, 20000, "the box's Bluetooth");
        id = bt().$id;
        was = { IsAvailable: bt().IsAvailable, IsSearching: bt().IsSearching, PairOpen: false };
        M.invoke = function (obj, command, arg) {
            if (obj && (obj.$id === id || obj.$id >= 900000000)) { calls.push({ id: obj.$id, command: command, arg: arg }); return true; }
            return ownInvoke.apply(this, arguments);
        };
        change(id, "IsAvailable", true);
        change(id, "PairOpen", true);
        change(id, "IsSearching", true);
        await B.waitFor(function () { return q(".bp-dialog"); }, 3000, "the Pair dialog");
        var words = bt().Words, a = made("Pad A"), c = made("Pad $& and $$"), e = made("Pad E");
        lists([a, c], []);

        function pairs(name) {
            row(".bp-found", name).dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
            B.click(q(".bp-pair"), "Pair");
            check(calls[calls.length - 1].command === "Pair", "Pair called nothing");
        }
        // -- The success line stands --
        pairs("Pad A");
        change(a, "State", "pairing");
        change(a, "IsPaired", true);
        lists([c], [a]);
        change(a, "State", "");
        change(a, "IsConnected", true);
        var success = "Paired Pad A. It will show up in your device list.";
        check(line() === success, "after the pairing the line reads: " + line());
        change(a, "IsConnected", false);
        check(line() === success && q(".bp-status").classList.contains("success"), "once the pad slept the line reads: " + line());
        rec(404, "The success line stands when the paired pad falls asleep");

        // -- Remove keeps the focus --
        var remove = row(".bp-paired", "Pad A").querySelector(".bp-remove");
        remove.focus();
        lists([c, e], [a]);
        change(e, "Name", "Pad E 2");
        change(a, "Name", "Pad A 2");
        var b = made("Pad B", { IsPaired: true });
        lists([c], [b, a]);
        check(remove.isConnected && document.activeElement === remove, "Remove lost the focus as the lists changed");
        check(row(".bp-paired", "Pad A 2").contains(remove) && row(".bp-paired", "Pad B"), "the paired rows do not show the new names");
        check(document.querySelectorAll(".bp-paired .bp-row")[0] === row(".bp-paired", "Pad B"), "the paired rows stand in another order than the box's");
        change(a, "IsConnected", true);
        check(row(".bp-paired", "Pad A 2").querySelector(".bp-tag").hidden === false, "Connected does not show");
        rec(166, "Remove keeps the focus while the search adds, renames and drops devices, and the paired rows follow the box");

        // -- Removed --
        calls = [];
        B.click(remove, "Remove");
        check(calls.length === 1 && calls[0].command === "Remove" && calls[0].id === a, "Remove called something else");
        change(a, "State", "removing");
        check(line() === words.Searching, "after Remove the line reads: " + line());
        check(remove.disabled, "Remove takes another press while it runs");
        lists([c], [b]);
        check(line() === words.Searching && !row(".bp-paired", "Pad A 2"), "once the pad was removed the line reads: " + line());
        rec(404, "Remove puts the search's words back on the live line");

        // -- Not paired, and a name with $ in it --
        pairs("Pad $& and $$");
        change(c, "State", "pairing");
        check(line() === words.PairingFormat.split("{0}").join("Pad $& and $$"), "while it pairs the line reads: " + line());
        change(c, "State", "");
        lists([], [b]);
        check(line() === words.FailedFormat.split("{0}").join("Pad $& and $$"), "after a pairing that failed the line reads: " + line());
        rec(404, "A pad that did not pair keeps its line once BlueZ drops it, its name as it is written");

        // -- The search after a reconnect --
        var box = await graph(true), own = await graph(false);
        check(JSON.stringify(box) === "[true]", "with the box's family the page asked: " + JSON.stringify(box));
        check(own.indexOf(true) < 0, "with PadForge's family the page asked: " + JSON.stringify(own));
        rec(69, "A page that comes back while one of PadForge's families shows starts no Bluetooth search");
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        M.invoke = ownInvoke;
        if (was) {
            change(M.root().$id, "PairDevice", null);
            Object.keys(was).forEach(function (k) { change(id, k, was[k]); });
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
