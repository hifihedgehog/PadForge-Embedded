// Clicks the 2D view's colorway picker and its reset on the controller page
// (pages/pad-mappings.js, cornerTools2D, ControllerModel2DView.xaml 36-44)
// on a box whose first controller draws PadForge's Xbox Series art, as
// the test controller does. It checks:
// - The box's Colorways2D carries PadForge's XBOXSERIES set
//   (Controller2DColorways.cs 65-79): six colorways, Robot White first.
// - The 2D view shows the picker with the set's names from A to Z, picking
//   the colorway the pad's store names or the set's first, and its reset,
//   named Reset Colorway.
// - A pick of Carbon Black sends AppearancePicker_SelectionChanged, the box
//   writes XboxSeries=Carbon into the pad's Model3DAppearances, read on a
//   fresh connection, and the view draws Carbon's base and its two
//   triggers (69-70).
// - The reset picks Robot White: the store names Robot, and the view draws
//   the stock base and triggers.
// The run puts the page's 2D or 3D choice back. The store keeps its last
// pick, so copy the box's settings first and put them back after.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/ControllerModel2DView.xaml");
    var switched = false;
    // The box's 2D/3D choice, PadForge's Use2DControllerView, which the
    // 2D/3D button flips (PadPage.xaml.cs 836-842).
    function view2D() { var r = M.root(), s = r && r.Main && r.Main.Settings; return !!(s && s.Use2DControllerView === true); }
    // Controller2DColorways.cs 67-78.
    var IDS = ["Robot", "Carbon", "ElectricVolt", "ShockBlue", "PulseRed", "DeepPink"];
    var NAMES = ["Robot White", "Carbon Black", "Electric Volt", "Shock Blue", "Pulse Red", "Deep Pink"];
    var LISTED = ["Carbon Black", "Deep Pink", "Electric Volt", "Pulse Red", "Robot White", "Shock Blue"];
    var RESET = "Reset Colorway"; // Pad_ResetSection_Format and Pad_Colorway, Strings.resx 2439 and 4154

    function arr(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function stageImgs() { return Array.prototype.slice.call(document.querySelectorAll(".pv-stage img")); }
    function drawn(file) {
        return stageImgs().some(function (i) {
            var s = i.getAttribute("src") || "";
            return s.slice(-(file.length + 1)) === "/" + file && i.complete && i.naturalWidth > 0;
        });
    }
    function anyDrawn(file) { return stageImgs().some(function (i) { return (i.getAttribute("src") || "").slice(-(file.length + 1)) === "/" + file; }); }
    function store(pad) { return typeof pad.Model3DAppearances === "string" ? pad.Model3DAppearances : ""; }
    function names(picker) { return Array.prototype.map.call(picker.options, function (o) { return o.textContent; }); }

    async function test() {
        var pad = S.padOf(0);
        if (!pad) throw new Error("the box has no first controller");
        out.notes.push("store before: " + JSON.stringify(store(pad)));
        var root = M.root();
        var set = arr(root.Colorways2D && root.Colorways2D.Folders).filter(function (f) { return f && f.Folder === "XBOXSERIES"; })[0];
        if (!set) throw new Error("the box's Colorways2D has no XBOXSERIES set");
        if (set.FamilyKey !== "XboxSeries") throw new Error("the XBOXSERIES set's family is " + set.FamilyKey);
        var ids = arr(set.Set).map(function (c) { return c.Id; }), nm = arr(set.Set).map(function (c) { return c.Name; });
        if (ids.join() !== IDS.join() || nm.join() !== NAMES.join()) throw new Error("the XBOXSERIES set reads " + ids.join());
        var carbon = arr(set.Set)[1];
        var swaps = arr(carbon.Overrides).map(function (p) { return p.join(">"); }).join(", ");
        if (swaps !== "XBSeries_LeftTrigger.png>XBSeries_LeftTrigger_Carbon.png, XBSeries_RightTrigger.png>XBSeries_RightTrigger_Carbon.png")
            throw new Error("Carbon's swaps read " + swaps);
        out.notes.push("folders with a set: " + arr(root.Colorways2D.Folders).map(function (f) { return f.Folder + " " + arr(f.Set).length; }).join(", "));

        location.hash = "#/pad/1";
        var toggle = await B.waitFor(function () { return document.querySelector(".pv-toggle"); }, 20000, "the 2D/3D button");
        if (!view2D()) { B.click(toggle, "the 2D/3D button"); switched = true; }
        await B.waitFor(function () { return drawn("XBSeries_base.png") || drawn("XBSeries_base_Carbon.png") || drawn("XBSeries_base_ElectricVolt.png")
            || drawn("XBSeries_base_ShockBlue.png") || drawn("XBSeries_base_PulseRed.png") || drawn("XBSeries_base_DeepPink.png"); }, 20000, "the 2D drawing");
        var picker = await B.waitFor(function () { var p = document.querySelector(".pv-corner-tools .model-colorway select"); return p && p.boxCombo && p; }, 8000, "the colorway picker");
        var box = picker.boxCombo.box;
        if (!shown(box)) throw new Error("the colorway picker is not shown");
        if (names(picker).join() !== LISTED.join()) throw new Error("the picker lists " + names(picker).join());
        if (box.getAttribute("data-tip") !== "Colorway" && picker.getAttribute("data-tip") !== "Colorway") throw new Error("the picker's tip is not Colorway");
        var reset = document.querySelector(".pv-corner-tools .model-colorway .quiet-reset");
        if (!shown(reset) || reset.title !== RESET || reset.getAttribute("aria-label") !== RESET) throw new Error("the reset reads " + (reset && reset.title));
        var tools = document.querySelector(".pv-corner-tools").getBoundingClientRect(), stage = document.querySelector(".pv-stage").getBoundingClientRect();
        out.notes.push("tools from the stage's top right: " + Math.round(tools.top - stage.top) + ", " + Math.round(stage.right - tools.right)
            + "; picker " + Math.round(box.getBoundingClientRect().width) + " wide");

        // Pick Carbon Black.
        var heard = B.asks(["AppearancePicker_SelectionChanged"]);
        await B.comboPick(picker, function (o) { return o.textContent === "Carbon Black"; }, "the colorway picker");
        await B.waitFor(function () { return /(^|,)\s*XboxSeries=Carbon\s*(,|$)/.test(store(pad)); }, 8000, "the store to name Carbon");
        heard.stop();
        if (heard.got.length !== 1 || heard.got[0].id !== pad.$id || JSON.stringify(heard.got[0].arg) !== JSON.stringify({ family: "XboxSeries", id: "Carbon" }))
            throw new Error("the pick sent " + JSON.stringify(heard.got.map(function (g) { return g.arg; })));
        var fresh = await B.fresh();
        if (!/(^|,)\s*XboxSeries=Carbon\s*(,|$)/.test(fresh.get(pad.$id, "Model3DAppearances") || "")) throw new Error("a fresh connection reads the store otherwise");
        await B.waitFor(function () { return drawn("XBSeries_base_Carbon.png") && drawn("XBSeries_LeftTrigger_Carbon.png") && drawn("XBSeries_RightTrigger_Carbon.png"); }, 10000, "Carbon's art");
        if (anyDrawn("XBSeries_base.png") || anyDrawn("XBSeries_LeftTrigger.png") || anyDrawn("XBSeries_RightTrigger.png")) throw new Error("the stock art is still drawn beside Carbon's");
        picker = await B.waitFor(function () { var p = document.querySelector(".pv-corner-tools .model-colorway select"); return p && p.boxCombo && p; }, 8000, "the colorway picker again");
        if (picker.selectedIndex !== LISTED.indexOf("Carbon Black")) throw new Error("the picker shows item " + picker.selectedIndex + " after the pick");
        out.records.push({ line: 35, check: "the 2D view's Colorway picker lists the box's XBOXSERIES set by name from A to Z. Picking Carbon Black "
            + "sends AppearancePicker_SelectionChanged with XboxSeries and Carbon, the box writes XboxSeries=Carbon into the pad's store, "
            + "read on a fresh connection, and the view draws Carbon's base and both triggers" });

        // The reset picks the set's first.
        heard = B.asks(["AppearancePicker_SelectionChanged"]);
        B.click(document.querySelector(".pv-corner-tools .model-colorway .quiet-reset"), "the colorway's reset");
        await B.waitFor(function () { return /(^|,)\s*XboxSeries=Robot\s*(,|$)/.test(store(pad)); }, 8000, "the store to name Robot");
        heard.stop();
        if (heard.got.length !== 1 || JSON.stringify(heard.got[0].arg) !== JSON.stringify({ family: "XboxSeries", id: "Robot" }))
            throw new Error("the reset sent " + JSON.stringify(heard.got.map(function (g) { return g.arg; })));
        fresh = await B.fresh();
        if (!/(^|,)\s*XboxSeries=Robot\s*(,|$)/.test(fresh.get(pad.$id, "Model3DAppearances") || "")) throw new Error("a fresh connection reads the reset's store otherwise");
        await B.waitFor(function () { return drawn("XBSeries_base.png") && !anyDrawn("XBSeries_base_Carbon.png") && !anyDrawn("XBSeries_LeftTrigger_Carbon.png"); }, 10000, "the stock art");
        picker = await B.waitFor(function () { var p = document.querySelector(".pv-corner-tools .model-colorway select"); return p && p.boxCombo && p; }, 8000, "the colorway picker after the reset");
        if (picker.selectedIndex !== LISTED.indexOf("Robot White")) throw new Error("the picker shows item " + picker.selectedIndex + " after the reset");
        // A reset with Robot White picked already changes nothing, as WPF
        // raises no SelectionChanged for the same index.
        heard = B.asks(["AppearancePicker_SelectionChanged"]);
        B.click(document.querySelector(".pv-corner-tools .model-colorway .quiet-reset"), "the colorway's reset again");
        await B.sleep(1500);
        heard.stop();
        if (heard.got.length !== 0) throw new Error("a reset with Robot White picked sent " + heard.got.length + " calls");
        out.records.push({ line: 42, check: "the colorway's reset, named Reset Colorway, picks Robot White: it sends AppearancePicker_SelectionChanged "
            + "with XboxSeries and Robot, the box's store names Robot, read on a fresh connection, and the view draws the stock base and "
            + "triggers. A reset with Robot White picked sends nothing" });
        out.notes.push("store after: " + JSON.stringify(store(pad)));
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Colorways2D; }, 20000, "the graph");
        await test();
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            var t = document.querySelector(".pv-toggle");
            if (switched && t) {
                B.click(t, "the 2D/3D button back");
                await B.waitFor(function () { return !view2D(); }, 8000, "the box's Use2DControllerView to read false again");
            }
        } catch (e) { }
        out.notes.push("2D/3D after: the box's Use2DControllerView " + view2D());
    }
    return out;
})()
