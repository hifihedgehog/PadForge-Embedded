// Clicks the touch sensors' capsules (pages/pad-mappings.js, drawTouch,
// PadPage.xaml 3607-3613 and Views/TouchSensorStrip.cs) on a box. The run
// makes an Extended controller with no device, as Add a Controller's tiles
// make one (MainWindow.xaml.cs 6264-6281), and sets its preset as the
// header's Preset writes ProfileId. What it checks:
// - The 2026 Steam Controller's preset shows four capsules in the role
//   order, each with its label as its words, its tooltip and its name,
//   centered at the picture's foot, 8 above it.
// - The Steam Deck's preset shows the two stick tops, and an Xbox 360
//   preset none.
// - In the 2D view the art of both keeps the room PadForge keeps around it
//   (PictureRoom, ControllerModelFraming.cs 251-258), so the capsules begin
//   under its foot.
// - At the sizes of PadForge's own window, of its least one and of a phone,
//   in both views, the row stands inside the picture and meets neither the
//   buttons in its corners nor a label, and every capsule takes the pointer
//   at its middle. Where one line does not fit, the sticks stand over the
//   grips, and with words too long for that each capsule has its own line.
//   The 2D view's art ends above the row.
// - The readout of a label the pointer is on stands above the row.
// - A lit capsule and a flashing one have their words in the ink of the
//   accent, and in a right-to-left language the left sensors stand at the
//   left, as they do in the picture.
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
    var startHash = location.hash, made = [], padId = null, flat = null;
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

    // The 2D view's art in the picture: 8 percent of the height clear above
    // and below it, at least 46 above and 50 below, and 5 percent of the
    // width at each side, as large as that room takes and in its middle.
    async function roomAround(what) {
        function drawn() {
            var p = document.querySelector(".pv-stage > .pf-pad"), i = p && p.querySelector("img.pf-base");
            return i && i.complete && i.naturalWidth > 0 && p.getBoundingClientRect().width > 50 ? p : null;
        }
        await B.waitFor(drawn, 15000, what + "'s 2D picture");
        await B.sleep(200);
        // The view draws its art anew while the preset's rows come in.
        var art = await B.waitFor(drawn, 5000, what + "'s 2D picture");
        var g = document.querySelector(".pv-stage").getBoundingClientRect(), a = art.getBoundingClientRect(), s = strip().getBoundingClientRect();
        var top = Math.max(46, 0.08 * g.height), bottom = Math.max(50, 0.08 * g.height, g.bottom - s.top + 6), side = 0.05 * g.width;
        var clear = [a.top - g.top, g.bottom - a.bottom, a.left - g.left, g.right - a.right];
        var told = what + "'s art keeps " + clear.map(function (v) { return v.toFixed(1); }).join(", ") + " clear above, below, left and right in a picture of "
            + Math.round(g.width) + " by " + Math.round(g.height);
        if (clear[0] < top - 1 || clear[1] < bottom - 1 || clear[2] < side - 1 || clear[3] < side - 1) throw new Error(told);
        if (Math.min(clear[0] + clear[1] - top - bottom, clear[2] + clear[3] - 2 * side) > 2.5) throw new Error(told + ", smaller than its room");
        if (Math.abs(clear[0] - top - (clear[1] - bottom)) > 2 || Math.abs(clear[2] - clear[3]) > 2) throw new Error(told + ", off its room's middle");
        if (!(s.top > a.bottom)) throw new Error(told + ", and the capsules begin " + (a.bottom - s.top).toFixed(1) + " above its foot");
        out.notes.push(told);
    }

    // A label shows for each control that has a source, and this controller
    // has no device, so the page alone is told that every row has one.
    function allLabeled() {
        list(P() && P().Mappings).forEach(function (m) { if (m && m.HasAnySource !== true) M.receive({ op: "change", id: m.$id, prop: "HasAnySource", value: true }); });
    }

    // Each capsule of the row on a page of this size: inside the picture,
    // clear of the buttons in its corners and of the labels, and on top at
    // its middle. Every line of the row is centered, and no grip shares a
    // line with a stick where there are two.
    var seen = "";
    async function rowFits(what, w, hgt, art) {
        var stage = document.querySelector(".pv-stage"), told = null;
        await B.viewSize(w, hgt);
        function fault() {
            allLabeled();
            stage = document.querySelector(".pv-stage");
            if (strip()) strip().scrollIntoView({ block: "center" });
            var g = stage.getBoundingClientRect(), list = caps(), pad = art && document.querySelector(".pv-stage > .pf-pad");
            if (list.length !== FOUR.length) return list.length + " capsules";
            if (art && !(pad && pad.getBoundingClientRect().width > 50)) return "no 2D picture";
            var buttons = all(stage, ".pv-toggle, .pv-corner-buttons").filter(shown), labels = all(stage, ".pv-legend-chip").filter(shown);
            if (!buttons.length) return "no buttons in the corners";
            if (!labels.length) return "no labels";
            var lines = {};
            for (var i = 0; i < list.length; i++) {
                var r = list[i].getBoundingClientRect(), name = list[i].textContent;
                function met(e) { var b = e.getBoundingClientRect(); return b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top; }
                if (r.left < g.left + 7.5 || r.right > g.right - 7.5 || r.top < g.top || r.bottom > g.bottom - 7.5) return name + " runs past the picture";
                if (buttons.some(met)) return name + " meets the buttons in a corner";
                if (labels.some(met)) return name + " meets the label " + labels.filter(met)[0].textContent;
                var top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                if (top !== list[i]) return name + " lies under " + (top ? top.tagName.toLowerCase() + "." + top.getAttribute("class") : "nothing");
                if (pad && r.top <= pad.getBoundingClientRect().bottom) return name + " begins above the art's foot";
                (lines[Math.round(r.top)] = lines[Math.round(r.top)] || []).push({ left: r.left, right: r.right, stick: /Stick/.test(list[i].getAttribute("data-role")) });
            }
            var tops = Object.keys(lines).map(Number).sort(function (a, b) { return a - b; });
            for (var k = 0; k < tops.length; k++) {
                var on = lines[tops[k]], off = (on[0].left + on[on.length - 1].right) / 2 - (g.left + g.right) / 2;
                if (Math.abs(off) > 1) return "line " + (k + 1) + " of the row is " + off.toFixed(1) + " off center";
                if (tops.length > 1 && on.some(function (c) { return c.stick !== on[0].stick; })) return "a stick and a grip share a line";
            }
            if (tops.length > 1 && !lines[tops[0]][0].stick) return "the grips stand over the sticks";
            seen = tops.length + (tops.length > 1 ? " lines" : " line") + " in " + Math.round(g.width) + " by " + Math.round(g.height) + " with " + labels.length + " labels";
            return null;
        }
        await B.waitFor(function () { told = fault(); return !told; }, 8000, "the row to fit").catch(function () {
            throw new Error(what + " on a page of " + w + " by " + hgt + ": " + told);
        });
        out.notes.push(what + " on a page of " + w + " by " + hgt + ": " + seen);
    }

    // The readout of a label, which stands above the row. A picture higher
    // than the page's room for it is scrolled to the row, and the labels at
    // its top are out of sight then, so the pointer goes to the first label
    // that it can reach.
    async function readoutClears(what) {
        var stage = document.querySelector(".pv-stage"), r = null, box = null;
        function readout() { var b = stage.querySelector(".pv-legend-strip"); return shown(b) && b; }
        function inSight(label) {
            var q = label.getBoundingClientRect(), at = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
            return !!at && label.contains(at);
        }
        // The picture can still settle after the page took its new size, and
        // the labels are made anew with a row that changed, so each try
        // looks for the first label again.
        for (var tries = 0; tries < 6 && !box; tries++) {
            var label = await B.waitFor(function () { return all(stage, ".pv-legend-chip").filter(shown).filter(inSight)[0]; }, 3000, "a label in sight");
            r = label.getBoundingClientRect();
            await B.mouse("mouseMoved", r.left + r.width / 2, r.top + r.height / 2, 0);
            box = await B.waitFor(readout, 600, "").catch(function () { return null; });
        }
        if (!box) throw new Error(what + " shows no readout of a label");
        var b = box.getBoundingClientRect(), s = strip().getBoundingClientRect();
        if (b.bottom > s.top - 2) throw new Error(what + "'s readout of a label ends " + (b.bottom - s.top).toFixed(1) + " under the row's top");
        await B.mouse("mouseMoved", r.left + r.width / 2, stage.getBoundingClientRect().top - 4, 0);
        await B.waitFor(function () { return !shown(box); }, 3000, "the readout gone");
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
        if (Math.abs(gr.bottom - sr.bottom - 8) > 0.5 || Math.abs(mid) > 0.5) throw new Error("the strip stands " + (gr.bottom - sr.bottom) + " above the foot and " + mid + " off center");

        // -- The room around the 2D view's art --
        B.step("the 2D view");
        flat = M.root().Main.Settings.Use2DControllerView === true;
        M.set(M.root().Main.Settings, "Use2DControllerView", true);
        await roomAround("the 2026 pad");

        // -- The other presets --
        B.step("the other presets");
        await preset("steam-deck", ["LeftStickTouch", "RightStickTouch"], "the Steam Deck's two capsules");
        await roomAround("the Steam Deck");

        // -- Pages of other sizes --
        B.step("pages of other sizes");
        await preset("steam-controller-2", FOUR, "four capsules on other pages");
        for (var look = 0; look < 2; look++) {
            M.set(M.root().Main.Settings, "Use2DControllerView", look === 0);
            await B.waitFor(function () { return shown(document.querySelector(look === 0 ? ".pv-corner-tools" : ".model-corner-tools")); }, 15000, "the other view");
            var seenIn = look === 0 ? "the 2D view" : "the 3D view";
            await rowFits(seenIn, 1100, 720, look === 0);
            await readoutClears(seenIn);
            await rowFits(seenIn, 900, 600, look === 0);
            await rowFits(seenIn, 390, 844, look === 0);
            caps().forEach(function (c) { c.textContent += ", in a language of very long words"; });
            await rowFits(seenIn, 380, 844, look === 0);
            if (!/^4 lines/.test(seen)) throw new Error(seenIn + " with long words has " + seen);
            caps().forEach(function (c) { c.textContent = W[c.getAttribute("data-role")]; });
            await B.viewSize();
        }
        M.set(M.root().Main.Settings, "Use2DControllerView", flat);
        await preset("xbox-360-wired", [], "no capsule on an Xbox 360 preset");
        if (strip() && shown(strip())) throw new Error("the strip shows on an Xbox 360 preset");
        await preset("steam-controller-2", FOUR, "four capsules again");

        // -- The words on the accent, and the sides --
        B.step("the words on the accent");
        var probe = strip().appendChild(document.createElement("i"));
        probe.style.color = "var(--EmberInkBrush)";
        var ink = getComputedStyle(probe).color, rest = getComputedStyle(caps()[0]).color;
        probe.remove();
        ["lit", "flash"].forEach(function (look) {
            var c = caps()[0];
            c.classList.add(look);
            var words = getComputedStyle(c).color;
            c.classList.remove(look);
            if (words !== ink || ink === rest) throw new Error("the words of a capsule that is " + look + " are " + words + ", the ink is " + ink + " and at rest they are " + rest);
        });
        var page = document.documentElement, ltr = page.dir;
        function sides() {
            var at = {};
            caps().forEach(function (c) { at[c.getAttribute("data-role")] = c.getBoundingClientRect().left; });
            return at.LeftStickTouch < at.RightStickTouch && at.LeftGripTouch < at.RightGripTouch;
        }
        page.dir = "rtl";
        try {
            await B.sleep(300);
            if (getComputedStyle(caps()[0]).direction !== "rtl" || !sides()) throw new Error("in a right-to-left language the left sensors do not stand at the left");
        } finally { page.dir = ltr; }
        await B.sleep(300);
        if (!sides()) throw new Error("the left sensors do not stand at the left");

        // -- The pointer --
        B.step("the pointer");
        var cap = caps()[2], r = cap.getBoundingClientRect();
        await B.mouse("mouseMoved", r.left + r.width / 2, r.top + r.height / 2, 0);
        await B.waitFor(function () { return cap.classList.contains("edge"); }, 2000, "the line lit under the pointer");
        await B.mouse("mouseMoved", r.left + r.width / 2, r.top - 40, 0);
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
        // Held as a hand holds it: the bar stands under the picture by the
        // time the button comes up, the picture is smaller for it, and the
        // pointer is no longer on the capsule.
        await B.sleep(300);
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
            + "Touch, Left Grip Touch and Right Grip Touch, centered 8 above the picture's foot, the Steam Deck's the two stick "
            + "tops and an Xbox 360 preset none. In the 2D view both arts keep PadForge's room, and the capsules begin under "
            + "them. On pages of three sizes the row meets neither the corners' buttons nor a label, on two lines where one does "
            + "not fit, and a label's readout stands above it. A lit capsule's words are in the accent's ink, and the left sensors "
            + "stand at the left in a right-to-left language too. The pointer lights a capsule's line, and a press sends "
            + "ControllerElementRecordRequested with the role's raw row, after which the bar shows the pick and the ring stands "
            + "around the capsule" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (flat !== null) M.set(M.root().Main.Settings, "Use2DControllerView", flat);
            await B.viewSize();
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
