// What the Mappings section keeps while other things change
// (pages/pad-mappings.js), on a Keyboard + Mouse controller the run makes
// with no device and deletes at the end:
// - A click on a second control of the picture, a second after the first,
//   says again why nothing records (ShowRecordRefusal, PadViewModel.
//   Sections.cs 739-752): the box holds the same words for both.
// - A pipeline chip of the list keeps its element while the motion's live
//   numbers change 30 times a second, so a click held 150 ms on it lands.
//   The flame alone changes with the chip's Live. The numbers and the chips
//   are change messages handed to the page alone.
// - The keyboard and mouse scope goes back to All when its box leaves, as
//   PadForge's does (NotifyKbmSurfacesChanged, PadViewModel.cs 1133-1166),
//   so the list is not left narrowed with no way back.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = false, focused = false, padId = null, wrong = [], feed = 0;

    function list(v) { return Array.isArray(v) ? v : []; }
    function all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
    function one(sel) { return document.querySelector(sel); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function P() { return M.byId(padId); }
    function padOf(root) { return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === 0; })[0] || null; }
    function tell(prop, value) { M.receive({ op: "change", id: padId, prop: prop, value: value }); }
    async function part(line, what, run) {
        B.step(what);
        try {
            await run();
            out.records.push({ line: line, check: what });
        } catch (e) { wrong.push(what + ": " + String(e && e.message || e)); }
    }
    async function realClick(el, what, ms) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.sleep(ms || 0);
        await B.mouse("mouseReleased", x, y, 0);
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        var root = await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        if (list(root.Pads).length) throw new Error("the box lists a slot: the run needs a box with none");
        M.invoke(root, "CreateController", { Type: "KeyboardMouse", Device: null });
        var pad = await B.waitFor(function () { var p = padOf(M.root()); return p && p.OutputType === "KeyboardMouse" && p; }, 10000, "slot 1");
        made = true;
        padId = pad.$id;
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/1";
        await B.waitFor(function () { return shown(one(".pv-stage .kbm-view")); }, 15000, "the keyboard and mouse picture");
        await B.sleep(1500);

        await part(3673, "a click on a second control says again why nothing records", async function () {
            var keys = all(".kbm-board .kbm-key.live .kbm-cap"), words = "";
            await realClick(keys[20], "a key");
            await B.waitFor(function () { words = shown(one(".pv-linerow")) ? one(".pv-linetext").textContent : ""; return words && words === P().RecordRefusal; }, 3000, "the reason after the first click");
            await B.sleep(1000);
            var said = one(".pv-pickedname").textContent;
            await realClick(all(".kbm-board .kbm-key.live .kbm-cap")[30], "another key");
            await B.waitFor(function () { return one(".pv-pickedname").textContent !== said; }, 3000, "the second key picked");
            await B.sleep(700);
            if (!shown(one(".pv-linerow")) || one(".pv-linetext").textContent !== words) throw new Error("the line gives no reason after the second click");
        });

        var views = all(".pm-headrow .segment").filter(function (b) { return b.textContent === "List"; });
        B.click(views[0], "the Mappings card's List");
        await B.waitFor(function () { return all(".pm-row").length > 0; }, 8000, "the list's rows");

        await part(3361, "a chip keeps its element and takes a held click while live numbers change", async function () {
            tell("HasAnyPipelineChips", true);
            tell("PipelineGyroActive", true);
            tell("PipelineGyroLive", false);
            var chip = await B.waitFor(function () { var c = one('.pm-chip[data-kind="Gyro"]'); return shown(c) && c; }, 3000, "the Gyro chip");
            var n = 0, clicks = 0, heads = 0;
            function count() { clicks++; }
            one(".pm-chips-in").addEventListener("click", function (e) { if (e.target.closest(".pm-chip")) count(); });
            var seen = new MutationObserver(function (r) { heads += r.length; });
            seen.observe(one(".pm-headrow"), { childList: true, subtree: true, characterData: true, attributes: true });
            feed = setInterval(function () { ["GyroLiveRateX", "GyroLiveRateY", "AccelLiveX"].forEach(function (p) { tell(p, ++n / 7); }); }, 33);
            await B.sleep(300);
            await realClick(chip, "the Gyro chip", 150);
            await B.sleep(200);
            clearInterval(feed);
            feed = 0;
            seen.disconnect();
            if (one('.pm-chip[data-kind="Gyro"]') !== chip) throw new Error("the chip was made anew, and the click " + (clicks ? "landed" : "was lost"));
            if (clicks !== 1) throw new Error("a held click raised " + clicks + " clicks on the chip");
            if (heads) throw new Error("the card's head changed " + heads + " times");
            var cold = chip.innerHTML;
            tell("PipelineGyroLive", true);
            await B.waitFor(function () { return chip.innerHTML !== cold; }, 2000, "the lit flame");
            if (one('.pm-chip[data-kind="Gyro"]') !== chip) throw new Error("the lit flame made the chip anew");
            tell("PipelineInvertActive", true);
            await B.waitFor(function () { return all(".pm-chip").length === 2; }, 2000, "a second chip");
            tell("HasAnyPipelineChips", false);
            await B.waitFor(function () { return !shown(one(".pm-chip")); }, 2000, "the chips gone");
        });

        await part(3188, "the scope goes back to All when its box leaves", async function () {
            var sel = one(".pm-scope select"), whole = all(".pm-row").length;
            if (!shown(one(".pm-scope"))) throw new Error("no scope box");
            sel.value = "Keyboard";
            sel.dispatchEvent(new Event("change", { bubbles: true }));
            await B.sleep(400);
            var some = all(".pm-row").length;
            if (!some || some >= whole) throw new Error("the Keyboard scope lists " + some + " of " + whole + " rows");
            M.set(P(), "KbmSurfaces", "MouseOnly");
            await B.waitFor(function () { return P().KbmSurfaceScopeVisible === false; }, 5000, "the mouse alone");
            await B.sleep(400);
            var left = all(".pm-row").length;
            if (!left) throw new Error("the list stands empty");
            if (sel.value !== "All") throw new Error("the scope stands at " + sel.value);
            M.set(P(), "KbmSurfaces", "Both");
            await B.waitFor(function () { return shown(one(".pm-scope")) && all(".pm-row").length === whole; }, 5000, "all " + whole + " rows again");
            out.notes.push("rows: " + whole + " for All, " + some + " for Keyboard, " + left + " for the mouse alone");
        });
        out.ok = !wrong.length;
        if (wrong.length) out.error = wrong.join("; ");
    } catch (e) {
        out.error = wrong.concat(String(e && e.message || e)).join("; ");
    } finally {
        try {
            if (feed) clearInterval(feed);
            if (focused) await B.focusPage(false);
            if (made) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: 0 });
                await B.waitFor(function () { return !padOf(M.root()); }, 10000, "the slot's delete");
            }
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
