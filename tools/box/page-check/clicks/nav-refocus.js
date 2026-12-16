// Checks that a controller's page that comes back to the front, or back
// into view, does not send the box the page it already shows. The shell
// tells the box which page shows on the window's focus, on its coming back
// into view and on each graph (shell/shell.js tellCurrent), as several
// pages can share one box. PadForge's NavigateToTag binds the controller's
// page anew for any controller's tag, the one showing too (MainWindow.xaml.cs
// 6985-6987), and BindPadPage builds the slot's picker lists anew
// (7012-7014), so each such send replaced the slot's lists. PadForge's own
// window sends a tag from its sidebar and its own moves (ActivateNavItem
// 4611-4630, SelectNavItemByTag 6366-6371, NavView_ItemInvoked 6440-6458),
// never on its focus.
// The run makes an Xbox controller holding the test DualSense
// (tools/linux-probe/uhid-persona.c), waits on its page for the
// device filter's entries to hold still, raises the window's focus and
// visibilitychange events, and checks that no NavigateToTag goes out and the
// entries keep their ids. It then goes Home and back, which must send both
// tags, and clicks the shown controller's pill, Add a Controller and the
// shown Home item, each of which must send its page's tag once. After the
// pill and Add a Controller, focus and visibility inside the 5 s the shell
// keeps a sent tag must send nothing more, as a tag the box already holds
// draws no answer to wait for. It writes no records. Run it on the board with the settings copied first and put back
// after, and the test DualSense running. The notes name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("MainWindow.xaml");
    var origInvoke = window.padforge && window.padforge.model && window.padforge.model.invoke;
    var startHash = location.hash, made = [], focused = false, sized = false, pi = -1;
    // The names SDL gives the test DualSense: its PS5 driver's own, or the
    // persona's strings.
    var NAMES = ["DualSense Wireless Controller", "PadForge Test pad"];
    // Pad_View_List, Strings.resx 396.
    var LIST = "List";

    function list(v) { return Array.isArray(v) ? v : []; }
    function rec(line, check) { out.records.push({ line: line, check: check }); }
    function shown(el) { return !!el && el.getClientRects().length > 0; }
    function near(a, b, d) { return Math.abs(a - b) < d; }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function button() { return document.querySelector("#pad-section-host .pm-toggle"); }
    function pop() { return document.querySelector(".pm-filter-pop"); }
    function entries() { var p = S.padOf(pi); return list(p && p.PickerDeviceFilterEntries).map(deref).filter(Boolean); }

    // Where the open popup stands against the button. Its left belongs on
    // the button's left, or where that would take it past the view's right
    // edge, its right on that edge: WPF moves a popup that runs past the
    // screen's right back onto it (Popup.cs 2152-2154), and the view is the
    // page's screen.
    function stand(what) {
        var p = pop(), b = button();
        if (!shown(p)) throw new Error(what + ": the popup is not open");
        var pr = p.getBoundingClientRect(), br = b.getBoundingClientRect(), vw = document.documentElement.clientWidth;
        var nudged = br.left + pr.width > vw, want = nudged ? vw - pr.width : Math.max(0, br.left);
        return { top: pr.top - br.bottom, bottom: pr.bottom - br.top, left: pr.left - want, nudged: nudged,
            room: innerHeight - br.bottom, height: pr.height, over: pr.bottom <= br.top + 1 };
    }
    function side(s) { return s.nudged ? "its right on the view's right edge" : "its left on the button's left"; }

    async function open(what) {
        B.click(button(), "the filter button");
        await B.waitFor(function () { return shown(pop()); }, 2000, what);
        await B.waitFor(function () { return pop().getAnimations().length === 0; }, 2000, what + "'s fade");
    }

    async function shut(what) {
        await B.press(button(), "Escape", "the filter button");
        await B.waitFor(function () { return !shown(pop()); }, 2000, what + " to close");
    }

    // The entry's IsShown on the page's model and on a fresh connection.
    async function holdsShown(id, want, what) {
        await B.waitFor(function () { var e = M.byId(id); return e && e.IsShown === want; }, 6000, what);
        var f = await B.fresh(), o = f.obj(id);
        if (!o || o.IsShown !== want) throw new Error(what + ": a fresh connection reads IsShown " + (o && o.IsShown));
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 300000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        var devs = list(M.root().Devices.Devices).filter(function (r) {
            return r && r.IsOnline === true && r.IsHiddenFromList !== true && NAMES.indexOf(r.ProductName) >= 0;
        });
        out.notes.push("connected rows by the test DualSense's names: " + devs.length);
        if (devs.length !== 1) throw new Error(devs.length + " connected rows carry the test DualSense's names, not 1");

        var navs = [];
        M.invoke = function (o, n, a) {
            if (n === "NavigateToTag") navs.push(a);
            return origInvoke.apply(this, arguments);
        };
        B.step("making the controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(devs[0].InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        pi = made[0];
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        var strip = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button")[0];
            return shown(b) && b;
        }, 15000, "the section strip");
        B.click(strip, "the first section");
        // The filter button stands in ListTools, which shows with the List
        // view (IsButtonsListView, 3123-3124).
        var listView = await B.waitFor(function () {
            return Array.prototype.filter.call(document.querySelectorAll(".pm-headrow .segment"), function (b) { return b.textContent === LIST && shown(b); })[0];
        }, 10000, "the Mappings card's List");
        B.click(listView, "the Mappings card's List");
        await B.waitFor(function () { return shown(button()) && entries().length > 0; }, 15000, "the filter button and the slot's filter entries");
        // PadForge builds the slot's entries anew on each refresh of its
        // inputs (RebuildPickerDeviceFilterEntries, PadViewModel.cs
        // 1767-1785), and making a slot and opening its page set off a few
        // in the first second: the box opens the new slot's page itself
        // (MainWindow.xaml.cs 6275-6280), and each visit to a controller's
        // page refreshes them (BindPadPage, 7012-7014). A click that reaches
        // the box after it replaced the entry is lost, as the box holds no
        // object of that id, so the run waits for the entries to hold still
        // for 1.5 s. A click does not build them anew: the setter refilters
        // the pickers and marks the settings changed (PadViewModel.cs
        // 1808-1814, InputService.cs 9379-9382).
        var lastIds = "", since = Date.now();
        await B.waitFor(function () {
            var ids = entries().map(function (x) { return x.$id; }).join(",");
            if (ids !== lastIds) { lastIds = ids; since = Date.now(); }
            return ids !== "" && Date.now() - since >= 1500;
        }, 15000, "the slot's filter entries to hold still");
        function ids() { return entries().map(function (x) { return x.$id; }).join(","); }
        var tag = "Pad" + (pi + 1);
        if (!(M.root().Main && M.root().Main.SelectedNavTag === tag)) throw new Error("the box does not hold the controller's page");

        B.step("the window's focus and visibility");
        var before = ids();
        navs = [];
        window.dispatchEvent(new Event("focus"));
        document.dispatchEvent(new Event("visibilitychange"));
        await B.sleep(2500);
        if (navs.length) throw new Error("the page sent NavigateToTag " + navs.join(", ") + " for the page the box already shows");
        if (ids() !== before) throw new Error("the slot's filter entries were built anew");
        out.notes.push("focus and visibilitychange on the shown controller's page: no NavigateToTag, the entries kept their ids");

        B.step("Home and back");
        navs = [];
        location.hash = "#/home";
        await B.waitFor(function () { return M.root().Main.SelectedNavTag === "Home"; }, 10000, "the box on Home");
        location.hash = "#/pad/" + (pi + 1);
        await B.waitFor(function () { return M.root().Main.SelectedNavTag === tag; }, 10000, "the box back on the controller's page");
        if (navs.join(",") !== "Home," + tag) throw new Error("going Home and back sent " + (navs.join(", ") || "nothing"));
        out.notes.push("Home and back sent Home and " + tag);

        // PadForge sends the tag on each of its own moves, to the page that
        // shows too: a controller's entry opens its page through
        // NavigateToSlot and SelectNavItemByTag (MainWindow.xaml.cs
        // 6034-6037 and 6366-6373), a sidebar item through ActivateNavItem
        // (4611-4631), and NavView_ItemInvoked sends the selected item's tag
        // again on every click in the sidebar, Add a Controller's too
        // (6436-6458 and 6943-6945).
        B.step("the sidebar's clicks on the page that shows");
        // The entries are built anew after a send (BindPadPage, 7012-7014):
        // this waits for them to hold their ids for 1 s.
        async function settle(what) {
            var last = "", since = Date.now();
            await B.waitFor(function () {
                var now = ids();
                if (now !== last) { last = now; since = Date.now(); }
                return now !== "" && Date.now() - since >= 1000;
            }, 10000, what);
        }
        // Focus and visibility inside the 5 s a sent tag is kept, after a
        // send that drew no answer.
        async function quietAfter(what, at) {
            var before = ids();
            navs = [];
            window.dispatchEvent(new Event("focus"));
            document.dispatchEvent(new Event("visibilitychange"));
            var raised = Date.now() - at;
            await B.sleep(1500);
            if (raised >= 4500) throw new Error("focus came " + raised + " ms after " + what + ", too late to fall in the 5 s");
            if (navs.length) throw new Error("focus and visibility " + raised + " ms after " + what + " sent NavigateToTag " + navs.join(", "));
            if (ids() !== before) throw new Error("focus and visibility after " + what + " built the slot's filter entries anew");
            out.notes.push("focus and visibility " + raised + " ms after " + what + ": no NavigateToTag, the entries kept their ids");
        }
        var pill = document.querySelector('#slot-list .slot-entry[data-pad="' + pi + '"] .slot-pill');
        if (!shown(pill)) throw new Error("no pill for the controller in the sidebar");
        navs = [];
        var t0 = Date.now();
        B.click(pill, "the controller's pill");
        await B.sleep(500);
        await settle("the entries after the pill's click");
        if (navs.join(",") !== tag) throw new Error("a click on the shown controller's pill sent " + (navs.join(", ") || "nothing"));
        await quietAfter("the pill's click", t0);
        navs = [];
        t0 = Date.now();
        B.click(document.getElementById("add-controller"), "Add a Controller");
        await B.waitFor(function () { return shown(document.querySelector(".shell-dialog-frame.add")); }, 5000, "Add a Controller");
        await B.sleep(500);
        await settle("the entries after Add a Controller's click");
        var sent = navs.join(",");
        var quiet = null;
        try { await quietAfter("Add a Controller's click", t0); } catch (e) { quiet = e; }
        S.closeDialog(false);
        await B.waitFor(function () { return !document.querySelector(".shell-dialog-frame.add"); }, 5000, "Add a Controller to close");
        if (sent !== tag) throw new Error("a click on Add a Controller sent " + (sent || "nothing"));
        if (quiet) throw quiet;
        location.hash = "#/home";
        await B.waitFor(function () { return M.root().Main.SelectedNavTag === "Home"; }, 10000, "the box on Home");
        navs = [];
        B.click(document.querySelector('#pane .nav-item[data-page="home"]'), "the Home item");
        await B.sleep(1000);
        if (navs.join(",") !== "Home") throw new Error("a click on the shown Home item sent " + (navs.join(", ") || "nothing"));
        out.notes.push("a click on the shown controller's pill, on Add a Controller and on the shown Home item each sent its page's tag once");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            M.invoke = origInvoke;
            if (focused) await B.focusPage(false);
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            for (var q = 0; q < left.length; q++) {
                var i2 = left[q];
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: i2 });
                await B.waitFor(function () { return !S.navItemOf(i2); }, 10000, "slot " + (i2 + 1) + "'s delete");
            }
            location.hash = startHash;
            out.notes.push("clean-up: the box lists " + S.navItems().length + " controllers");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    out.records = [];
    return out;
})()
