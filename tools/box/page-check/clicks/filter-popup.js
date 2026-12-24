// Opens the Mappings section's device filter (pages/pad-mappings.js
// toggleFilter and fillFilter, PadPage.xaml 3147-3171) on a box with a
// DualSense: the test one that tools/linux-probe/uhid-persona.c makes on
// the board. The run makes an Xbox controller holding that device, as
// adaptive-triggers.js does, opens its first section and checks:
// - The popup opens under the filter button, its top on the button's bottom
//   and its left on the button's left. It is a Popup with Placement Bottom
//   and no offset (PadPage.xaml 3153-3155), and its child, a FlyoutSurface
//   Border, has no margin (App.xaml 1652-1657), so WPF puts the child's top
//   left on the button's bottom left (wpf Popup.cs 2513-2514 and
//   2372-2412). Where that would take it past the view's right edge, its
//   right is on that edge (Popup.cs 2152-2154).
// - It casts no shadow and opens with no animation: a Popup draws no
//   shadow (Popup.cs 821-849), FlyoutSurface sets no Effect, and this
//   Popup sets no PopupAnimation, which is None unless set (Popup.cs 760).
// - Where the view has no room under the button, it opens over it, its
//   bottom on the button's top: Bottom's second pair, the button's top
//   left on the child's bottom left. The button's row does not scroll in
//   the List view, so the run makes the view short (kit.js viewSize), as
//   a window whose bottom is near the button.
// - The device's box (PadPage.xaml 3164-3165) writes its entry's IsShown,
//   unchecked and then checked again, each read on a fresh connection
//   (IsShown and OnPickerEntryToggled, PadViewModel.cs 1836-1840 and
//   1820-1826).
// The controller is deleted at the end, whatever happened before. Run it
// with the settings copied first and put back after, and the
// test DualSense running. The notes name no device.
// --set {"device":"none"} makes the controller with no device in place of
// the DualSense, for a box that has none.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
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

    // Escape inside the popup closes it and gives the focus back to the
    // button (DeviceFilterPopup_KeyDown, PadPage.xaml.cs 2392-2400).
    async function shut(what) {
        await B.press(pop().querySelector("input[type=checkbox]"), "Escape", what + "'s first box");
        await B.waitFor(function () { return !shown(pop()); }, 2000, what + " to close");
        if (document.activeElement !== button()) throw new Error("Escape in " + what + " left the focus off the filter button");
    }

    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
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
        // With --set {"device":"none"} the slot holds no device, and its
        // filter lists PadForge's one entry for any device.
        var bare = args.device === "none", devs = bare ? [] : list(M.root().Devices.Devices).filter(function (r) {
            return r && r.IsOnline === true && r.IsHiddenFromList !== true && NAMES.indexOf(r.ProductName) >= 0;
        });
        out.notes.push("connected rows by the test DualSense's names: " + devs.length);
        if (!bare && devs.length !== 1) throw new Error(devs.length + " connected rows carry the test DualSense's names, not 1");

        B.step("making the controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: bare ? null : String(devs[0].InstanceGuid) });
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
        // view (IsButtonsListView, PadPage.xaml 3124-3125).
        var listView = await B.waitFor(function () {
            return Array.prototype.filter.call(document.querySelectorAll(".pm-headrow .segment"), function (b) { return b.textContent === LIST && shown(b); })[0];
        }, 10000, "the Mappings card's List");
        B.click(listView, "the Mappings card's List");
        await B.waitFor(function () { return shown(button()) && entries().length > 0; }, 15000, "the filter button and the slot's filter entries");
        // PadForge builds the slot's entries anew on each refresh of its
        // inputs (RebuildPickerDeviceFilterEntries, PadViewModel.cs
        // 1767-1786 at bb59658c8), and making a slot and opening its page set off a few
        // in the first second: the box opens the new slot's page itself
        // (MainWindow.xaml.cs 6275-6280), and each visit to a controller's
        // page refreshes them (BindPadPage, 7012-7014). A click that reaches
        // the box after it replaced the entry goes again to the new one
        // (data/model.js, Writes that miss), and this run follows the entry
        // by its id, so it waits for the entries to hold still for 1.5 s. A click does not build them anew: the setter refilters
        // the pickers and marks the settings changed (PadViewModel.cs
        // 1808-1814, InputService.cs 9379-9382).
        var lastIds = "", since = Date.now();
        await B.waitFor(function () {
            var ids = entries().map(function (x) { return x.$id; }).join(",");
            if (ids !== lastIds) { lastIds = ids; since = Date.now(); }
            return ids !== "" && Date.now() - since >= 1500;
        }, 15000, "the slot's filter entries to hold still");
        var en = entries()[0];
        if (typeof en.IsShown !== "boolean") throw new Error("the first filter entry carries no IsShown");
        var b0 = button();
        if (b0.getAttribute("aria-pressed") !== "false") throw new Error("the filter button reads pressed before a click");

        // Under the button, from the view's middle.
        B.step("the popup under the button");
        b0.scrollIntoView({ block: "center", inline: "nearest" });
        await B.sleep(150);
        await open("the filter popup");
        var cs = getComputedStyle(pop());
        if (cs.boxShadow !== "none") throw new Error("the popup casts a shadow (" + cs.boxShadow + ")");
        if (cs.animationName !== "none") throw new Error("the popup opens with the " + cs.animationName + " animation");
        var s = stand("under");
        if (s.over) throw new Error("with " + s.room.toFixed(1) + " under the button, the popup opened over it");
        if (!near(s.top, 0, 1) || !near(s.left, 0, 1))
            throw new Error("the popup under the button stands " + s.top.toFixed(2) + " under it and " + s.left.toFixed(2) + " from " + side(s));
        if (b0.getAttribute("aria-pressed") !== "true") throw new Error("the open popup's button does not read pressed");
        out.notes.push("under the button: top " + s.top.toFixed(2) + " under it, " + s.left.toFixed(2) + " from " + side(s));

        // The device's box.
        B.step("the device's box");
        var boxes = pop().querySelectorAll("input[type=checkbox]");
        if (boxes.length !== entries().length) throw new Error("the popup holds " + boxes.length + " boxes for " + entries().length + " entries");
        if (boxes[0].checked !== (en.IsShown === true)) throw new Error("the first box does not show its entry's IsShown");
        var start = en.IsShown;
        B.click(boxes[0], "the first device's box");
        await holdsShown(en.$id, !start, "the box's first click");
        await B.waitFor(function () { var x = pop().querySelectorAll("input[type=checkbox]")[0]; return x && x.checked === !start; }, 3000, "the box to follow");
        B.click(pop().querySelectorAll("input[type=checkbox]")[0], "the first device's box");
        await holdsShown(en.$id, start, "the box's second click");
        out.notes.push("the first entry's IsShown went from " + start + " to " + !start + " and back");
        await shut("the filter popup");
        if (b0.getAttribute("aria-pressed") !== "false") throw new Error("the closed popup's button reads pressed");

        // Neither WPF's Popup nor its ToggleButton handles Escape, and the
        // popup's own handler is on its Border (PadPage.xaml 3157): Escape
        // on the button leaves it open.
        B.step("Escape on the button");
        await open("the filter popup");
        await B.press(b0, "Escape", "the filter button");
        await B.sleep(200);
        if (!shown(pop())) throw new Error("Escape on the filter button closed the popup");
        out.notes.push("Escape on the button left the popup open");

        // StaysOpen False (PadPage.xaml 3155): the popup holds the mouse,
        // so a press outside closes it and goes no further (Popup.cs
        // 1102-1132).
        B.step("a press outside");
        var field = document.querySelector("#pad-section-host .pm-search input");
        if (!shown(field)) throw new Error("no search box beside the filter button");
        if (document.activeElement === field) throw new Error("the search box holds the focus before the press");
        await realClick(field, "the search box");
        await B.waitFor(function () { return !shown(pop()); }, 2000, "the popup to close on a press outside");
        await B.sleep(150);
        if (document.activeElement === field) throw new Error("the press outside the popup went on to the search box");
        if (b0.getAttribute("aria-pressed") !== "false") throw new Error("the button reads pressed after a press outside closed the popup");
        out.notes.push("a press on the search box closed the popup and did not reach the box");

        // A press on the button while the popup is open closes it, and the
        // button's click never comes, so it stays closed.
        B.step("a press on the button");
        await realClick(b0, "the filter button");
        await B.waitFor(function () { return shown(pop()); }, 2000, "the popup to open on a press");
        await B.waitFor(function () { return pop().getAnimations().length === 0; }, 2000, "the popup's fade");
        await realClick(b0, "the filter button");
        await B.sleep(300);
        if (shown(pop())) throw new Error("a press on the button left the popup open, or opened it again");
        if (b0.getAttribute("aria-pressed") !== "false") throw new Error("the button reads pressed after a press closed the popup");
        out.notes.push("a press on the button closed the popup, which stayed closed");

        // Over the button, with no room under it.
        B.step("the popup over the button");
        // The List view scrolls inside its card and the button's row stays
        // put, so the run makes the view short instead, its bottom under the
        // button by half the popup's height.
        var ph = s.height, bt = b0.getBoundingClientRect();
        if (bt.top < ph + 8) throw new Error("the view has no room over the button for the popup's " + ph.toFixed(1));
        sized = true;
        await B.viewSize(1600, Math.ceil(bt.bottom + ph / 2));
        await open("the filter popup over its button");
        s = stand("over");
        if (!s.over) throw new Error("with " + s.room.toFixed(1) + " under the button, the popup opened under it");
        if (!near(s.bottom, 0, 1) || !near(s.left, 0, 1))
            throw new Error("the popup over the button has its bottom " + s.bottom.toFixed(2) + " from the button's top and stands " + s.left.toFixed(2) + " from " + side(s));
        out.notes.push("over the button, with " + s.room.toFixed(1) + " under it: the popup's bottom " + s.bottom.toFixed(2) + " from the button's top, " + s.left.toFixed(2) + " from " + side(s));
        // A Popup places itself again when its size changes while it is
        // open (Popup.cs 1855-1877 and 1920-1927).
        var grow = document.createElement("div");
        grow.style.height = "40px";
        pop().appendChild(grow);
        await B.sleep(150);
        s = stand("grown");
        if (!s.over || !near(s.bottom, 0, 1)) throw new Error("grown by 40 over the button, the popup's bottom stands " + s.bottom.toFixed(2) + " from the button's top");
        grow.remove();
        await B.sleep(150);
        s = stand("shrunk");
        if (!s.over || !near(s.bottom, 0, 1)) throw new Error("shrunk back over the button, the popup's bottom stands " + s.bottom.toFixed(2) + " from the button's top");
        out.notes.push("grown by 40 and back, the popup kept its bottom on the button's top");
        await shut("the filter popup over its button");
        await B.viewSize();
        sized = false;
        rec(3164, "the device filter's popup (3153-3171) opens with its top on the filter button's bottom, and where the view has no room "
            + "under the button, over it with its bottom on the button's top: Placement Bottom with no offset and a FlyoutSurface child with "
            + "no margin (App.xaml 1575-1580, wpf Popup.cs 2513-2514). Its left is on the button's, or where that would take it past the "
            + "view's right edge, its right is on that edge, as WPF moves a popup back onto the screen (Popup.cs 2152-2154) "
            + "(this run: " + side(s) + "). It casts no shadow and opens with no animation, as its Popup sets no PopupAnimation "
            + "(None unless set, Popup.cs 760) and draws no shadow (Popup.cs 821-849). The device's box writes its entry's IsShown, unchecked and checked again "
            + "(PadViewModel.cs 1824-1828 and 1808-1814), each read on a fresh connection. Escape inside it closes it and gives the "
            + "button the focus (DeviceFilterPopup_KeyDown, PadPage.xaml.cs 2392-2400), and Escape on the button leaves it open, as neither "
            + "the Popup nor its ToggleButton handles Escape. A press outside closes it and goes no further, and a press on the button "
            + "closes it without opening it again, as StaysOpen False (3155) holds the mouse (Popup.cs 1102-1132). Grown by 40 and back "
            + "while open over the button, it kept its bottom on the button's top (Popup.cs 1855-1877 and 1920-1927)");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (sized) await B.viewSize();
            if (shown(pop())) await B.press(pop().querySelector("input[type=checkbox]") || pop(), "Escape", "the filter popup");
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
    if (!out.ok) out.records = [];
    return out;
})()
