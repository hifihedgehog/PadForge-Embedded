// Checks the Touchpad Overlay's and the Touch Controller's tiles and pages
// (Views/ExtrasPage.xaml) and Arrange (Views/TouchControllerArrangeWindow.xaml)
// through the page, on a box with both off at their defaults and no pads. It
// needs no display and no touch screen. Without them the tiles and the status
// cards say so in one line.
//
// - Both tiles under On Screen, in PadForge's order: words, switch and foot.
// - The Touchpad Overlay's page: opacity slid and typed, both resets, Reset
//   Position and Reset All.
// - The Touch Controller's page: a pad made with New Pad from a starter and
//   put together in Arrange with the mouse and the keys: a control moved,
//   its label and shape, the grid, one added and removed, the pad's name and
//   Done. The pad with its picture, Pad Shown, a name typed over, a copy, and
//   Remove with its question. A second Arrange ends in Cancel.
// - One row of each kind of Look and Feel, and each card's Reset All.
// - The Touch Controller's row on Devices while it is on.
//
// The script puts back what it changed and removes the pads it made.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/ExtrasPage.xaml");
    // The box's own words.
    var NONE = "This shows on a touch screen connected to this device by HDMI and USB, while Use a Display is on.";
    var WAITS = "Shows once a PC\u2019s picture is on this device\u2019s own display.";
    var made = false;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function tc() { return e().TouchControllerPage; }
    function pads() { return (tc().Pads || []).filter(Boolean); }
    function str(v) { return typeof v === "string" ? v : ""; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function tile(key) { return q('#page-extras .ex-tile[data-key="' + key + '"]'); }
    function page(key) { return q('#page-extras .ex-extra-page[data-key="' + key + '"]'); }
    function rowOf(words, key) {
        return qa(".setting-row", page(key)).filter(function (r) { return shows(r) && q(".ex-label", r) && q(".ex-label", r).textContent === words; })[0];
    }
    function card(words, key) {
        return qa(".ex-extra-card", page(key)).filter(function (c) { return q(".ex-card-title", c).textContent === words; })[0];
    }
    function resetOf(words, key) { return q('button[data-setting-label="' + words + '"]', rowOf(words, key)); }
    function named(words, root) { return qa("button", root).filter(function (b) { return shows(b) && b.textContent === words; })[0]; }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // A member of the Dashboard as the box has it, read on a connection of
    // its own.
    async function holds(prop, value, what) {
        await B.waitFor(function () { return e()[prop] === value; }, 8000, what);
        for (var tries = 0; tries < 5; tries++) {
            var f = await B.fresh();
            await B.sleep(200);
            if (f.get(e().$id, prop) === value) return;
        }
        throw new Error("a fresh connection reads another " + prop + " after " + what);
    }
    async function menuPick(words) {
        var item = await B.waitFor(function () {
            return qa(".kit-menu-popup .kit-menu-item").filter(function (i) { return i.textContent === words; })[0];
        }, 5000, "the menu's " + words);
        await B.waitFor(function () { return item.closest(".kit-menu-popup").getAnimations({ subtree: true }).length === 0; }, 3000, "the menu at rest");
        await realClick(item, words);
    }
    function win() { return e().TouchControllerArrange; }
    function view() { return q(".arr-view"); }
    function controls() { return (win() && win().Controls || []).filter(Boolean); }
    async function arranging() {
        await B.waitFor(function () { return win() && view() && qa(".arr-screen > img", view()).length > 0; }, 15000, "Arrange");
        await B.waitFor(function () {
            var all = qa(".arr-screen > img", view());
            return all.length === controls().length && all.every(function (i) { return !i.hidden && i.naturalWidth > 0; });
        }, 15000, "a picture of each control");
    }
    // A place of the display on the page.
    function at(x, y) {
        var r = q(".arr-screen", view()).getBoundingClientRect(), k = r.width / win().ScreenWidth;
        return { x: r.left + x * k, y: r.top + y * k };
    }
    function middle(c) { return { x: c.Left + c.Width / 2, y: c.Top + c.Height / 2 }; }
    // held: runs before the mouse's button is let go.
    async function dragTo(from, to, held) {
        var a = at(from.x, from.y), b = at(to.x, to.y);
        await B.mouse("mouseMoved", a.x, a.y, 0);
        await B.mouse("mousePressed", a.x, a.y, 1);
        for (var i = 1; i <= 8; i++) {
            await B.mouse("mouseMoved", a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8, 1);
            await B.sleep(20);
        }
        if (held) await held();
        await B.mouse("mouseReleased", b.x, b.y, 0);
    }
    // A picture of the window, where the run asks for them (shots).
    async function shot(name) {
        if (!args.shots || typeof window.cdpShot !== "function") return;
        await B.sleep(300);
        window.cdpShot(JSON.stringify({ name: name }));
        await B.sleep(500);
    }
    async function key(name) {
        q(".arr-screen", view()).dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
    }

    try {
        check(B && M, "the kit or the page's model is missing");
        B.deadline(args.limitMs || 120000);
        await B.waitFor(function () { return e() && tc() && tile("TouchController") && tile("TouchpadOverlay"); }, 20000, "the box's Dashboard and the tiles");
        check(e().EnableTouchController === false && e().EnableTouchpadOverlay === false && !pads().length, "the run starts with both off and no pads");
        var opacity0 = e().TouchpadOverlayOpacity;

        B.step("the tiles");
        var t = tile("TouchpadOverlay"), next = tile("TouchController");
        check(t.closest(".ex-tiles").previousElementSibling.textContent === "On Screen" && t.nextElementSibling === next, "the tiles stand elsewhere");
        check(q(".ex-tile-title", t).textContent === "Touchpad Overlay" && q(".ex-tile-title", next).textContent === "Touch Controller", "the tiles' names differ");
        var there = e().HasTouchScreen === true;
        var sw = q('input[aria-label="Enable Touchpad Overlay"]', t).closest("label");
        await realClick(sw, "the tile's switch");
        await holds("EnableTouchpadOverlay", true, "the tile's switch on");
        await B.waitFor(function () { return q(".ex-status", t).textContent === (there ? WAITS : NONE); }, 5000, "the tile's foot");
        await shot("tiles");
        await realClick(sw, "the tile's switch");
        await holds("EnableTouchpadOverlay", false, "the tile's switch off");
        out.records.push({ line: 482, check: "both tiles stand under On Screen, and the Touchpad Overlay's switch turns it on, when its foot says whether a touch screen is there, and off" });

        B.step("the Touchpad Overlay's page");
        await realClick(q(".ex-open", t), "the tile's face");
        await B.waitFor(function () { return shows(page("TouchpadOverlay")); }, 5000, "the page");
        var status = q(".ex-status-text", page("TouchpadOverlay"));
        await B.waitFor(function () { return status.textContent === (there ? WAITS : NONE); }, 5000, "the status card");
        var row = rowOf("Opacity", "TouchpadOverlay"), slider = q(".ui-slider", row), typed = q(".dz-value-edit", row);
        check(Math.round(slider.getBoundingClientRect().width) === 240, "the slider is " + slider.getBoundingClientRect().width + " wide");
        await B.typeThenLeave(typed, "35", "Opacity's number");
        await holds("TouchpadOverlayOpacityPercent", 35, "Opacity typed");
        await B.slide(slider, 0.8, "Opacity's slider");
        await B.waitFor(function () { return Math.abs(e().TouchpadOverlayOpacity - 0.8) < 0.01 && typed.value === String(e().TouchpadOverlayOpacityPercent); }, 5000, "Opacity slid");
        await realClick(resetOf("Opacity", "TouchpadOverlay"), "Opacity's reset");
        await holds("TouchpadOverlayOpacity", opacity0, "Opacity's reset");
        await shot("surface");
        await realClick(named("Reset Position", page("TouchpadOverlay")), "Reset Position");
        await B.typeThenLeave(typed, "20", "Opacity's number");
        await holds("TouchpadOverlayOpacityPercent", 20, "Opacity typed again");
        await realClick(q(".reset-all", card("Look and Place", "TouchpadOverlay")), "Reset All");
        await holds("TouchpadOverlayOpacity", opacity0, "Reset All");
        await realClick(q(".ex-crumb-link", page("TouchpadOverlay")), "the crumb");
        await B.waitFor(function () { return shows(next); }, 5000, "the catalog");
        out.records.push({ line: 2009, check: "the Touchpad Overlay's opacity is typed, slid and reset, Reset Position is pressed, and Reset All puts the opacity back, each read on a fresh connection" });

        B.step("New Pad");
        await realClick(q(".ex-open", next), "the Touch Controller's tile");
        var own = await B.waitFor(function () { var p = page("TouchController"); return shows(p) && p; }, 5000, "the Touch Controller's page");
        check(shows(q(".ex-to-none", own)), "No pads yet does not show");
        await realClick(q(".ex-to-new", own), "New Pad");
        await menuPick(str(tc().StarterFullGamepad));
        made = true;
        await arranging();
        var room = q(".arr-room", view()).getBoundingClientRect(), screen = q(".arr-screen", view()).getBoundingClientRect();
        check(Math.abs(screen.width / screen.height - win().ScreenWidth / win().ScreenHeight) < 0.01, "the display's shape differs");
        check(Math.abs(screen.width - room.width) < 2 || Math.abs(screen.height - room.height) < 2, "the display does not fill its room");
        out.records.push({ line: 2158, check: "New Pad's menu has PadForge's starters, and one opens Arrange over the page with a picture of each of its " + controls().length + " controls" });

        B.step("Arrange");
        // The first button that stands free, moved up and to the right. It
        // lands on the grid, so the place is near and not exact.
        var c = controls().slice().sort(function (a, b) { return a.Width - b.Width; })[0], from = middle(c);
        var to = { x: win().ScreenWidth / 2 + 6 * win().GridStep, y: win().ScreenHeight / 2 };
        await dragTo(from, to);
        await B.waitFor(function () {
            return controls().some(function (n) { var m = middle(n); return Math.abs(m.x - to.x) <= win().GridStep && Math.abs(m.y - to.y) <= win().GridStep; });
        }, 5000, "the control at the place it was dragged to");
        check(shows(q(".arr-label", view())) && shows(q(".arr-picked .segment-track", view())), "the picked button has no label or no shape");
        var spot = controls().filter(function (n) { var m = middle(n); return Math.abs(m.x - to.x) <= win().GridStep && Math.abs(m.y - to.y) <= win().GridStep; })[0];
        var x0 = middle(spot).x;
        await key("ArrowRight");
        await B.waitFor(function () { return Math.abs(middle(spot).x - x0 - win().GridStep) < 1; }, 5000, "the arrow to move it a step");
        var was = win().FirstChoice, other = qa(".arr-picked .segment", view())[was ? 1 : 0];
        await realClick(other, other.textContent);
        await B.waitFor(function () { return win().FirstChoice === !was && other.getAttribute("aria-checked") === "true"; }, 5000, "the other shape");
        // The handle at the lower right corner sizes it, and its new picture
        // is there while the mouse still holds it. The picture reaches as far
        // past the button's box as PadScene.ArrangeBounds has it.
        var u = 4 * win().MiddleLine, past = Math.max(16, 5.6 * u) / 2 + Math.max(2, 0.5 * u) + Math.max(2, 0.77 * u) + 2;
        var wide = spot.Width, corner = { x: spot.Left + spot.Width - past, y: spot.Top + spot.Height - past };
        await dragTo(corner, { x: corner.x + 150, y: corner.y + 150 }, async function () {
            await B.waitFor(function () {
                var img = qa(".arr-screen > img", view())[controls().indexOf(spot)];
                return spot.Width > wide + 60 && img && Math.abs(img.naturalWidth - spot.Width) < 1 && Math.abs(parseFloat(img.style.width) - spot.Width) < 1;
            }, 5000, "the picture of the button at its new size");
        });
        await B.typeLive(q(".arr-label", view()), "Jump", "the label");
        await B.waitFor(function () { return win().PickedLabel === "Jump"; }, 5000, "the label at the box");
        // A label has room for 40 letters (TouchControllerPadRules.MaxLabelLength).
        // The browser's own keys stop there. The run types plain letters, as not every
        // browser takes others from it.
        var label = q(".arr-label", view()), long = "jumpoverthelongfenceandthewidebrookandback";
        label.focus();
        label.select();
        await B.typeKeys(label, long, long.slice(0, 40), "the label");
        label.blur();
        await B.waitFor(function () { return win().PickedLabel === long.slice(0, 40); }, 5000, "the long label at the box");
        var grid = q(".arr-grid", view());
        await realClick(grid, "Grid");
        await B.waitFor(function () { return win().GridOn === false && q(".arr-middle", view()).hidden; }, 5000, "the grid off");
        await realClick(grid, "Grid");
        await B.waitFor(function () { return win().GridOn === true; }, 5000, "the grid on");
        var count = controls().length, touch = (win().AddList || []).filter(function (a) { return a.Kind; }).pop();
        await realClick(named("Remove", view()), "Remove");
        await B.waitFor(function () { return controls().length === count - 1; }, 5000, "one control fewer");
        if (touch) {
            await realClick(named("Add", view()), "Add");
            await menuPick(str(touch.Header));
            await B.waitFor(function () { return controls().length === count; }, 5000, "the control that was added");
        }
        await realClick(named("Add", view()), "Add");
        var group = win().AddList.filter(function (a) { return (a.Entries || []).length; })[0];
        await menuPick(str(group.Header));
        await menuPick(str(group.Entries[0].Header));
        await B.waitFor(function () { return controls().length === count + (touch ? 1 : 0); }, 5000, "the control of a group");
        await key("Delete");
        await B.waitFor(function () { return controls().length === count - (touch ? 0 : 1); }, 5000, "Delete to remove it");
        var name = q('.arr-tools input[aria-label="Pad Name"]', view());
        name.value = "";
        await B.typeLive(name, "Left thumb", "the pad's name");
        await B.waitFor(function () { return win().PadName === "Left thumb"; }, 5000, "the pad's name at the box");
        await arranging();
        await shot("arrange");
        await realClick(named("Done", view()), "Done");
        await B.waitFor(function () { return !win() && !view() && pads().length === 1; }, 10000, "the pad");
        out.records.push({ line: 2158, check: "in Arrange a button is dragged with the mouse, moved a step by an arrow, given its other shape, sized by its handle and given a label, the grid is turned off and on, controls are removed and added, the pad is named, and Done keeps it" });

        B.step("the pads");
        var line = q(".ex-to-pad", own), picture = q(".ex-to-well > img", line);
        await B.waitFor(function () { return picture.naturalWidth > 0 && shows(picture); }, 8000, "the pad's picture");
        check(q(".ex-to-name", line).value === "Left thumb" && shows(q(".ex-to-chosen", line)), "the pad's line has another name, or it is not the pad shown");
        await B.typeThenLeave(q(".ex-to-name", line), "Couch", "the pad's name");
        await B.waitFor(function () { return pads()[0].Name === "Couch"; }, 5000, "the pad's new name");
        await realClick(named("Arrange", line), "Arrange");
        await arranging();
        var first = middle(controls()[0]).x;
        await dragTo(middle(controls()[0]), { x: win().ScreenWidth / 2, y: win().ScreenHeight / 2 });
        await realClick(named("Cancel", view()), "Cancel");
        await B.waitFor(function () { return !win() && !view(); }, 5000, "Cancel");
        await realClick(named("Arrange", q(".ex-to-pad", own)), "Arrange");
        await arranging();
        check(Math.abs(middle(controls()[0]).x - first) < 1, "Cancel kept the move");
        await realClick(named("Cancel", view()), "Cancel");
        await B.waitFor(function () { return !win() && !view(); }, 5000, "Cancel");
        await realClick(named("Duplicate", q(".ex-to-pad", own)), "Duplicate");
        await B.waitFor(function () { return pads().length === 2 && qa(".ex-to-pad", own).length === 2; }, 5000, "the copy");
        var shown = q("select", rowOf("Pad Shown", "TouchController"));
        function isCopy(o) { return o.textContent === pads()[1].Name; }
        await B.waitFor(function () { return Array.prototype.some.call(shown.options, isCopy); }, 5000, "Pad Shown to list the copy");
        await B.comboPick(shown, isCopy, "Pad Shown");
        await B.waitFor(function () { return pads()[1].IsChosen === true && pads()[0].IsChosen !== true; }, 5000, "the copy as the pad shown");
        out.records.push({ line: 2225, check: "a pad has its picture, its name typed over, Arrange with Cancel that keeps the pad as it was, a copy by Duplicate, and Pad Shown picks the copy" });

        await shot("pads");
        B.step("look and feel");
        await B.typeThenLeave(q(".dz-value-edit", rowOf("Size", "TouchController")), "140", "Size");
        await holds("TouchControllerSizePercent", 140, "Size typed");
        await realClick(resetOf("Size", "TouchController"), "Size's reset");
        await holds("TouchControllerSizePercent", 100, "Size's reset");
        await B.typeThenLeave(q(".dz-value-edit", rowOf("Fade When Idle", "TouchController")), "9", "Fade When Idle");
        await holds("TouchControllerFadeIdleSeconds", 9, "Fade When Idle typed");
        await realClick(q(".reset-all", card("Look", "TouchController")), "Look's Reset All");
        await B.waitFor(function () { return e().TouchControllerFadeIdleSeconds !== 9; }, 5000, "Look's Reset All");
        var sticks = q("select", rowOf("New Sticks", "TouchController"));
        await B.comboPick(sticks, function (o) { return o.textContent === "Fixed"; }, "New Sticks");
        await B.waitFor(function () { return e().TouchControllerNewSticksIndex === 1; }, 5000, "New Sticks");
        var slide = e().TouchControllerSlideBetweenButtons;
        await realClick(q("input", rowOf("Slide Between Buttons", "TouchController")).closest("label"), "Slide Between Buttons");
        await holds("TouchControllerSlideBetweenButtons", !slide, "Slide Between Buttons");
        await realClick(q(".reset-all", card("Feel", "TouchController")), "Feel's Reset All");
        await holds("TouchControllerSlideBetweenButtons", slide, "Feel's Reset All");
        await holds("TouchControllerNewSticksIndex", 0, "Feel's Reset All");
        out.records.push({ line: 2238, check: "Size, Fade When Idle, New Sticks and Slide Between Buttons are set, and their resets and each card's Reset All put them back" });

        B.step("Devices");
        await realClick(q(".ex-page-switch label", own), "the page's switch");
        await holds("EnableTouchController", true, "the page's switch");
        // With a touch screen the page has PadForge's own status. None is
        // there, so the page is told of one as the box tells it.
        var card2 = q(".ex-status-card", own), foot = q(".ex-status", tile("TouchController"));
        var says = function (words) { return function () { return q(".ex-status-text", card2).textContent === words() && foot.textContent === words(); }; };
        M.receive({ op: "change", id: e().$id, prop: "HasTouchScreen", value: true });
        function pcOnDisplay(is) { M.receive({ op: "change", id: M.root().RemotePlay.$id, prop: "ShowsPc", value: is }); }
        function padIsUp(is) { M.receive({ op: "change", id: tc().$id, prop: "IsShowing", value: is }); }
        var showing = tc().IsShowing === true;
        pcOnDisplay(true);
        await B.waitFor(says(function () { return str(tc().StatusLine) || "a status"; }), 5000, "PadForge's status with a touch screen and a PC on the display");
        check(q(".ex-flame", card2).classList.contains("wait") === !showing, "the flame does not follow the pad");
        padIsUp(true);
        check(!q(".ex-flame", card2).classList.contains("wait"), "the flame does not burn while the pad shows");
        pcOnDisplay(false);
        await B.waitFor(says(function () { return WAITS; }), 5000, "what an open pad waits for without a PC on the display");
        check(q(".ex-flame", card2).classList.contains("wait"), "the flame burns with no PC on the display");
        padIsUp(showing);
        out.notes = (out.notes || []).concat("with a touch screen: " + str(tc().StatusLine));
        M.receive({ op: "change", id: e().$id, prop: "HasTouchScreen", value: there });
        if (!there) await B.waitFor(says(function () { return NONE; }), 5000, "the line about a touch screen again");
        var row2 = await B.waitFor(function () {
            return (M.root().Live.Devices || []).filter(function (d) { return d && str(d.DeviceName) === "Touch Controller"; })[0];
        }, 10000, "the Touch Controller among the devices");
        out.records.push({ line: 2124, check: "the page's switch turns the Touch Controller on, its status is PadForge's own where a touch screen is there, and Devices then has its row, " + (row2.IsOnline ? "connected" : "offline") });
        await realClick(q(".ex-page-switch label", own), "the page's switch");
        await holds("EnableTouchController", false, "the page's switch off");
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        // The pads the run made. Remove asks for the one the profile shows.
        try {
            if (win() && view()) await realClick(named("Cancel", view()), "Cancel");
            for (var n = 0; made && pads().length && n < 5; n++) {
                var left = pads().length, asks = pads()[0].IsChosen === true;
                await realClick(named("Remove", q(".ex-to-pad", page("TouchController"))), "Remove");
                if (asks) {
                    var ask = await B.waitFor(function () { return q(".pr-dialog-layer .ember-destructive"); }, 8000, "Remove's question");
                    await shot("question");
                    await realClick(ask, "the question's Remove");
                }
                await B.waitFor(function () { return pads().length === left - 1; }, 8000, "the pad to go");
            }
            if (made && out.ok) {
                await B.waitFor(function () { return shows(q(".ex-to-none", page("TouchController"))); }, 5000, "No pads yet");
                out.records.push({ line: 2233, check: "Remove takes a pad away at once, and asks first for the pad the profile shows" });
            }
        } catch (err) {
            out.ok = false;
            out.error = (out.error ? out.error + ", then " : "") + String(err && err.message || err);
        }
    }
    return out;
})();
