// Clicks the touch sensors' capsules (pages/pad-mappings.js, drawTouch,
// PadPage.xaml 3607-3613 and Views/TouchSensorStrip.cs) on a box. The run
// makes an Extended controller with no device, as Add a Controller's tiles
// make one (MainWindow.xaml.cs 6264-6281), and sets its preset as the
// header's Preset writes ProfileId. What it checks:
// - The 2026 Steam Controller's preset shows four capsules in the role
//   order, each with its label as its words, its tooltip and its name,
//   centered at the picture's top, 8 under it.
// - The Steam Deck's preset shows the two stick tops, and an Xbox 360
//   preset none.
// - The pointer over a capsule lights its line.
// - A press on a capsule sends ControllerElementRecordRequested once with
//   the role's raw row, the bar under the picture shows the pick, the ring
//   stands around the capsule, and the click lets go of nothing.
// The run deletes the controller at the end, whatever happened before.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], padId = null;
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        LeftStickTouch: "Left Stick Touch", // 3187
        RightStickTouch: "Right Stick Touch", // 3188
        LeftGripTouch: "Left Grip Touch", // 3189
        RightGripTouch: "Right Grip Touch" // 3190
    };
    var FOUR = ["LeftStickTouch", "RightStickTouch", "LeftGripTouch", "RightGripTouch"];

    function list(v) { return Array.isArray(v) ? v : []; }
    function P() { return M.byId(padId); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function all(scope, sel) { return Array.prototype.slice.call(scope.querySelectorAll(sel)); }
    function strip() { return document.querySelector(".pv-stage .pv-touch-strip"); }
    function caps() { var s = strip(); return s && shown(s) ? all(s, ".pv-touch") : []; }
    function rowNamed(t) { return list(P() && P().Mappings).some(function (m) { return m && m.TargetSettingName === t; }); }
    function roles() { return caps().map(function (c) { return c.getAttribute("data-role"); }).join("|"); }
    async function preset(id, want, what) {
        M.set(P(), "ProfileId", id);
        await B.waitFor(function () { return P().ProfileId === id && roles() === want.join("|"); }, 10000, what);
        await B.sleep(200);
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems); }, 20000, "the graph's controllers");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        if (!window.BoxNintendoMap) throw new Error("the page has no Nintendo map");

        B.step("making the controller");
        M.invoke(M.root(), "CreateController", { Type: "Extended", Device: null });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        var pi = made[0];
        var pad = await B.waitFor(function () { var p = S.padOf(pi); return p && p.OutputType === "Extended" && p; }, 15000, "the Extended pad");
        padId = pad.$id;
        location.hash = "#/pad/" + (pi + 1);
        await B.waitFor(function () { return shown(document.querySelector(".pv-stage")); }, 15000, "the picture");

        // -- The 2026 pad's four capsules --
        B.step("the 2026 pad");
        await preset("steam-controller-2", FOUR, "four capsules");
        var c = caps(), stage = document.querySelector(".pv-stage");
        var words = c.map(function (x) { return [x.textContent, x.title, x.getAttribute("aria-label")].join("/"); });
        var want = FOUR.map(function (r) { return [W[r], W[r], W[r]].join("/"); });
        if (JSON.stringify(words) !== JSON.stringify(want)) throw new Error("the capsules read " + JSON.stringify(words));
        var sr = strip().getBoundingClientRect(), gr = stage.getBoundingClientRect();
        var mid = sr.left + sr.width / 2 - (gr.left + gr.width / 2);
        if (Math.abs(sr.top - gr.top - 8) > 0.5 || Math.abs(mid) > 0.5) throw new Error("the strip stands " + (sr.top - gr.top) + " under the top and " + mid + " off center");

        // -- The other presets --
        B.step("the other presets");
        await preset("steam-deck", ["LeftStickTouch", "RightStickTouch"], "the Steam Deck's two capsules");
        await preset("xbox-360-wired", [], "no capsule on an Xbox 360 preset");
        if (strip() && shown(strip())) throw new Error("the strip shows on an Xbox 360 preset");
        await preset("steam-controller-2", FOUR, "four capsules again");

        // -- The pointer --
        B.step("the pointer");
        var cap = caps()[2], r = cap.getBoundingClientRect();
        await B.mouse("mouseMoved", r.left + r.width / 2, r.top + r.height / 2, 0);
        await B.waitFor(function () { return cap.classList.contains("edge"); }, 2000, "the line lit under the pointer");
        await B.mouse("mouseMoved", r.left + r.width / 2, r.bottom + 40, 0);
        await B.waitFor(function () { return !cap.classList.contains("edge"); }, 2000, "the line back at rest");

        // -- A press --
        B.step("a press");
        var raw = window.BoxNintendoMap.toRaw("LeftGripTouch", "steam-controller-2");
        if (!/^RawBtn\d+$/.test(String(raw))) throw new Error("the map gives no raw row for the left grip");
        // The capsules follow the preset's name, and the box sends the rows it
        // makes for that preset a moment later. A press before then picks
        // nothing, since the picture holds a pick only while a row bears it.
        var asked = Date.now(), early = !rowNamed(raw);
        await B.waitFor(function () { return rowNamed(raw); }, 10000, "the left grip's row");
        out.notes.push("the left grip's row " + (early ? "came " + (Date.now() - asked) + " ms after the pointer's steps" : "was there"));
        r = cap.getBoundingClientRect();
        var heard = B.asks(["ControllerElementRecordRequested"]);
        await B.mouse("mouseMoved", r.left + r.width / 2, r.top + r.height / 2, 0);
        await B.mouse("mousePressed", r.left + r.width / 2, r.top + r.height / 2, 1);
        await B.mouse("mouseReleased", r.left + r.width / 2, r.top + r.height / 2, 0);
        await B.waitFor(function () { return heard.got.length >= 1; }, 4000, "the record call");
        await B.sleep(600);
        heard.stop();
        if (heard.got.length !== 1 || heard.got[0].arg !== raw) throw new Error("the press sent " + heard.got.length + " calls");
        var bar = document.querySelector(".pv-bar");
        await B.waitFor(function () { return bar && shown(bar); }, 4000, "the bar under the picture");
        var line = document.querySelector(".pv-ring-line");
        await B.waitFor(function () { return line && !line.hidden && shown(line); }, 4000, "the ring");
        var lr = line.getBoundingClientRect(), cr = cap.getBoundingClientRect();
        if (!(lr.left <= cr.left && lr.top <= cr.top && lr.right >= cr.right && lr.bottom >= cr.bottom))
            throw new Error("the ring does not stand around the capsule");
        out.notes.push("the press sent the left grip's raw row, the bar showed the pick and the ring stood around the capsule");
        out.records.push({ line: 3613, check: "the 2026 Steam Controller's preset shows four capsules, Left Stick Touch, Right Stick "
            + "Touch, Left Grip Touch and Right Grip Touch, centered 8 under the picture's top, the Steam Deck's the two stick "
            + "tops and an Xbox 360 preset none. The pointer lights a capsule's line, and a press sends "
            + "ControllerElementRecordRequested with the role's raw row, after which the bar shows the pick and the ring stands "
            + "around the capsule" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            left.sort(function (x, y) { return y - x; });
            for (var j = 0; j < left.length; j++) {
                var i2 = left[j], count = S.navItems().length;
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: i2 });
                await B.waitFor(function () { return S.navItems().length === count - 1; }, 10000, "slot " + (i2 + 1) + "'s delete");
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
