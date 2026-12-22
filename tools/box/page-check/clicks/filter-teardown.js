// Opens the device filter on the Mappings card (pages/pad-mappings.js,
// PadPage.xaml 3147-3171) on a box with the test DualSense
// (tools/linux-probe/uhid-persona.c), and takes the popup's
// ground away while it is open, four ways: the card's view goes to Picture,
// which hides the List view's tools (IsButtonsListView, PadPage.xaml
// 3124-3125), the slot's type changes (ChangeSlotType, MainWindow.xaml.cs
// 4886), the window loses the focus, and the controller's page gives way to
// Home, which takes the section off the page, as WPF closes a Popup that is
// unloaded (CloseOnUnloaded, Popup.cs 360-369 and 420-423). While it is
// open the popup holds the mouse (StaysOpen False, PadPage.xaml 3155,
// pad-kit.js holdMouse), so a hold left behind would swallow every later
// press. After each the run presses a control outside the popup with the
// real mouse and checks that the press lands. Save the focus, none of the
// four meets an open popup in PadForge's one window, since the press that
// makes the change closes the popup first. The page meets them when another
// page on the same box makes the change, so the run notes whether the popup
// stays open through the type change and records nothing. The view goes to
// Picture by a click the page raises, which no press comes before. The
// controller is deleted at the end, whatever happened before. Run it on
// a board with the settings copied first and put back after, and the test
// DualSense running. The notes name no device.
// --set {"device":"none"} makes the controller with no device in place of
// the DualSense, for a box that has none.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, pi = -1;
    var NAMES = ["DualSense Wireless Controller", "PadForge Test pad"];
    // Pad_View_List and Pad_View_Picture, Strings.resx 396 and 395.
    var LIST = "List", PICTURE = "Picture";

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { return !!el && el.getClientRects().length > 0; }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function button() { return document.querySelector("#pad-section-host .pm-toggle"); }
    function pop() { return document.querySelector(".pm-filter-pop"); }
    function field() { return document.querySelector("#pad-section-host .pm-search input"); }
    function segment(words) {
        return Array.prototype.filter.call(document.querySelectorAll(".pm-headrow .segment"), function (b) { return b.textContent === words && shown(b); })[0];
    }
    function entries() { var p = S.padOf(pi); return list(p && p.PickerDeviceFilterEntries).map(deref).filter(Boolean); }
    function ids() { return entries().map(function (x) { return x.$id; }).join(","); }

    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function settle(what) {
        var last = "", since = Date.now();
        await B.waitFor(function () {
            var now = ids();
            if (now !== last) { last = now; since = Date.now(); }
            return now !== "" && Date.now() - since >= 1500;
        }, 15000, what);
    }
    async function open(what) {
        B.click(button(), "the filter button");
        await B.waitFor(function () { return shown(pop()); }, 2000, what);
        if (button().getAttribute("aria-pressed") !== "true") throw new Error(what + ": the button does not read pressed");
    }
    // A real press on the search box lands: the box takes the focus.
    async function landsOnField(what) {
        var f = field();
        if (!shown(f)) throw new Error(what + ": no search box shows");
        if (document.activeElement === f) f.blur();
        await realClick(f, "the search box");
        await B.waitFor(function () { return document.activeElement === f; }, 2000, what + ": the press on the search box to land");
        f.blur();
    }
    function closedAfter(what) {
        if (shown(pop())) throw new Error(what + ": the popup still shows");
        var b = button();
        if (b && b.getAttribute("aria-pressed") !== "false") throw new Error(what + ": the button reads pressed");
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
        B.click(await B.waitFor(function () { return segment(LIST); }, 10000, "the Mappings card's List"), "the Mappings card's List");
        await B.waitFor(function () { return shown(button()) && entries().length > 0; }, 15000, "the filter button and the slot's filter entries");
        await settle("the slot's filter entries to hold still");

        B.step("the view going to Picture");
        await open("the filter popup");
        B.click(segment(PICTURE), "the Mappings card's Picture");
        await B.waitFor(function () { return !shown(button()); }, 5000, "the List view's tools to hide");
        closedAfter("with the view on Picture");
        await realClick(segment(LIST), "the Mappings card's List");
        await B.waitFor(function () { return shown(button()); }, 5000, "the real press on List to land and show the tools");
        out.notes.push("the view's going to Picture closed the popup, and a real press on List then landed");

        B.step("the slot's type changing");
        await settle("the entries after the view's return");
        var startType = S.padOf(pi).OutputType;
        await open("the filter popup");
        M.invoke(M.root(), "ChangeSlotType", { PadIndex: pi, Type: "PlayStation" });
        await B.waitFor(function () { var p = S.padOf(pi); return p && p.OutputType !== startType; }, 10000, "the slot's new type");
        await settle("the entries after the type change");
        var stayed = shown(pop());
        if (stayed) {
            var f = field();
            await realClick(f, "the search box");
            await B.waitFor(function () { return !shown(pop()); }, 2000, "the popup to close on a press outside");
            await B.sleep(150);
            if (document.activeElement === f) throw new Error("the press that closed the popup after the type change went on to the search box");
            closedAfter("after the press outside");
        } else {
            closedAfter("after the type change");
        }
        await landsOnField("after the type change");
        out.notes.push("after the type change the popup " + (stayed ? "stayed open, a press outside closed it and went no further" : "was closed") + ", and a real press then landed");

        B.step("the window's deactivation");
        await open("the filter popup");
        window.dispatchEvent(new Event("blur"));
        await B.waitFor(function () { return !shown(pop()); }, 2000, "the popup to close as the window loses the focus");
        closedAfter("after the window's blur");
        await landsOnField("after the window's blur");
        out.notes.push("the window's blur closed the popup, and a real press then landed");

        B.step("the page giving way to Home");
        await open("the filter popup");
        location.hash = "#/home";
        await B.waitFor(function () { return M.root().Main.SelectedNavTag === "Home" && !shown(pop()); }, 10000, "the box on Home with the popup gone");
        if (pop()) throw new Error("the popup's element stays on the page after the section left");
        var add = document.getElementById("add-controller");
        await realClick(add, "Add a Controller");
        await B.waitFor(function () { return shown(document.querySelector(".shell-dialog-frame.add")); }, 3000, "the real press on Add a Controller to land");
        S.closeDialog(false);
        await B.waitFor(function () { return !document.querySelector(".shell-dialog-frame.add"); }, 5000, "Add a Controller to close");
        out.notes.push("Home took the popup off the page, and a real press on Add a Controller then landed");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (shown(pop())) await B.press(pop().querySelector("input[type=checkbox]") || pop(), "Escape", "the filter popup");
            if (document.querySelector(".shell-dialog-frame.add")) S.closeDialog(false);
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
