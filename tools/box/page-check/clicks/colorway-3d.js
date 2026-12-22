// Clicks the 3D view's colorway picker and its reset on the controller page
// (viewer3d.js, buildCornerTools and updateAppearancePicker,
// ControllerModelView.xaml 65-72) on a box whose first controller draws
// PadForge's Xbox Series model, as the test controller does. It
// checks:
// - The box serves the colorways' list (appearances.json, pack3d.py): 21
//   Xbox Series colorways, Carbon Black first, each with its bundle in the
//   model index.
// - The 3D view shows the picker with the list's names, picking the
//   colorway the pad's store names or the first, and its reset, named Reset
//   Colorway, then the legend's toggle and Reset View.
// - A pick of Robot White sends AppearancePicker_SelectionChanged, the box
//   writes XboxSeries=Robot into the pad's store, read on a fresh
//   connection, and the view fetches Robot White's bundle.
// - The reset picks Carbon Black: the store names Carbon and the picker
//   shows the first. A reset with the first picked sends nothing.
// - A pick of the Razer colorway, a shell of its own, fetches its bundle.
//   The run ends with it drawn, for the screenshot to show.
// The store keeps its last pick, so copy the box's settings first and put
// them back after.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/ControllerModelView.xaml");
    var switched = false;
    // The box's 2D/3D choice, PadForge's Use2DControllerView, which the
    // 2D/3D button flips (PadPage.xaml.cs 824-830).
    function view2D() { var r = M.root(), s = r && r.Main && r.Main.Settings; return !!(s && s.Use2DControllerView === true); }
    var RESET = "Reset Colorway"; // Pad_ResetSection_Format and Pad_Colorway, Strings.resx 2087 and 3799

    function arr(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function store(pad) { return typeof pad.Model3DAppearances === "string" ? pad.Model3DAppearances : ""; }
    function names(picker) { return Array.prototype.map.call(picker.options, function (o) { return o.textContent; }); }
    function fetched(file) {
        return performance.getEntriesByType("resource").some(function (e) { return e.name.indexOf("/models/" + file) >= 0; });
    }
    async function json(url) {
        var r = await fetch(url, { cache: "no-store", credentials: "same-origin" });
        if (!r.ok) throw new Error(url + " answered " + r.status);
        return r.json();
    }
    function picker() {
        var p = document.querySelector(".model-corner-tools .model-colorway select");
        return p && p.boxCombo ? p : null;
    }

    async function test() {
        var pad = S.padOf(0);
        if (!pad) throw new Error("the box has no first controller");
        out.notes.push("store before: " + JSON.stringify(store(pad)));
        var looks = await json("/models/appearances.json"), index = await json("/models/index.json");
        var xs = looks.XboxSeries;
        if (!xs || arr(xs.ids).length !== 21 || arr(xs.names).length !== 21 || arr(xs.keys).length !== 21) throw new Error("the list's Xbox Series entry is not 21 colorways");
        if (xs.ids.slice(0, 3).join() !== "Carbon,Robot,ElectricVolt" || xs.names.slice(0, 3).join() !== "Carbon Black,Robot White,Electric Volt")
            throw new Error("the list's Xbox Series entry starts " + xs.ids.slice(0, 3).join());
        if (xs.keys[0] !== "xboxseries" || xs.keys[1] !== "xboxseries.robot") throw new Error("the list's keys start " + xs.keys.slice(0, 2).join());
        var missing = [];
        Object.keys(looks).forEach(function (f) { arr(looks[f].keys).forEach(function (k) { if (!index[k]) missing.push(k); }); });
        if (missing.length) throw new Error("the index has no bundle for " + missing.join());
        out.notes.push("families listed: " + Object.keys(looks).sort().map(function (f) { return f + " " + looks[f].ids.length; }).join(", ")
            + "; bundles indexed: " + Object.keys(index).length);

        location.hash = "#/pad/1";
        var toggle = await B.waitFor(function () { return document.querySelector(".pv-toggle"); }, 20000, "the 2D/3D button");
        if (view2D()) { B.click(toggle, "the 2D/3D button"); switched = true; }
        var p = await B.waitFor(function () { var q = picker(); return q && shown(q.boxCombo.box) && q; }, 30000, "the 3D view's colorway picker");
        if (names(p).join("|") !== xs.names.join("|")) throw new Error("the picker lists " + names(p).slice(0, 3).join());
        if (p.getAttribute("data-tip") !== "Colorway") throw new Error("the picker's tip is not Colorway");
        var reset = document.querySelector(".model-corner-tools .model-colorway button.quiet-reset");
        if (!shown(reset) || reset.title !== RESET || reset.getAttribute("aria-label") !== RESET) throw new Error("the reset reads " + (reset && reset.title));
        var row = Array.prototype.slice.call(document.querySelector(".model-corner-tools").children).filter(shown);
        // The colorway, the legend's toggle and Reset View, in that order
        // (ControllerModelView.xaml 65-72, 73-81 and 82-85).
        if (row.length !== 3 || !row[0].classList.contains("model-colorway") || !row[1].classList.contains("pv-legend-toggle")
            || row[2].textContent !== "Reset View")
            throw new Error("the corner tools hold " + row.length + " shown parts");
        var startAt = xs.ids.indexOf((store(pad).match(/(?:^|,)\s*XboxSeries=([^,]*)/) || [])[1]);
        if (p.selectedIndex !== (startAt >= 0 ? startAt : 0)) throw new Error("the picker starts at " + p.selectedIndex);
        var tools = document.querySelector(".model-corner-tools").getBoundingClientRect(), stage = document.querySelector(".pv-stage").getBoundingClientRect();
        out.notes.push("tools from the stage's top right: " + Math.round(tools.top - stage.top) + ", " + Math.round(stage.right - tools.right)
            + "; picker " + Math.round(p.boxCombo.box.getBoundingClientRect().width) + " wide");

        // Robot White.
        var heard = B.asks(["AppearancePicker_SelectionChanged"]);
        await B.comboPick(p, function (o) { return o.textContent === "Robot White"; }, "the colorway picker");
        await B.waitFor(function () { return /(^|,)\s*XboxSeries=Robot\s*(,|$)/.test(store(pad)); }, 8000, "the store to name Robot");
        heard.stop();
        if (heard.got.length !== 1 || heard.got[0].id !== pad.$id || JSON.stringify(heard.got[0].arg) !== JSON.stringify({ family: "XboxSeries", id: "Robot" }))
            throw new Error("the pick sent " + JSON.stringify(heard.got.map(function (g) { return g.arg; })));
        var fresh = await B.fresh();
        if (!/(^|,)\s*XboxSeries=Robot\s*(,|$)/.test(fresh.get(pad.$id, "Model3DAppearances") || "")) throw new Error("a fresh connection reads the store otherwise");
        await B.waitFor(function () { return fetched(index["xboxseries.robot"]); }, 15000, "Robot White's bundle");
        await B.sleep(1500);
        p = picker();
        if (!p || p.selectedIndex !== 1) throw new Error("the picker shows item " + (p && p.selectedIndex) + " after the pick");
        out.records.push({ line: 65, check: "the 3D view's Colorway picker lists the box's 21 Xbox Series colorways by name, Carbon Black first. Picking "
            + "Robot White sends AppearancePicker_SelectionChanged with XboxSeries and Robot, the box writes XboxSeries=Robot into the pad's "
            + "store, read on a fresh connection, and the view fetches Robot White's bundle" });

        // The reset.
        heard = B.asks(["AppearancePicker_SelectionChanged"]);
        B.click(document.querySelector(".model-corner-tools .model-colorway button.quiet-reset"), "the colorway's reset");
        await B.waitFor(function () { return /(^|,)\s*XboxSeries=Carbon\s*(,|$)/.test(store(pad)); }, 8000, "the store to name Carbon");
        heard.stop();
        if (heard.got.length !== 1 || JSON.stringify(heard.got[0].arg) !== JSON.stringify({ family: "XboxSeries", id: "Carbon" }))
            throw new Error("the reset sent " + JSON.stringify(heard.got.map(function (g) { return g.arg; })));
        fresh = await B.fresh();
        if (!/(^|,)\s*XboxSeries=Carbon\s*(,|$)/.test(fresh.get(pad.$id, "Model3DAppearances") || "")) throw new Error("a fresh connection reads the reset's store otherwise");
        await B.sleep(1000);
        p = picker();
        if (!p || p.selectedIndex !== 0) throw new Error("the picker shows item " + (p && p.selectedIndex) + " after the reset");
        heard = B.asks(["AppearancePicker_SelectionChanged"]);
        B.click(document.querySelector(".model-corner-tools .model-colorway button.quiet-reset"), "the colorway's reset again");
        await B.sleep(1500);
        heard.stop();
        if (heard.got.length !== 0) throw new Error("a reset at the first sent " + heard.got.length + " calls");
        out.records.push({ line: 72, check: "the colorway's reset, named Reset Colorway, picks Carbon Black: it sends AppearancePicker_SelectionChanged "
            + "with XboxSeries and Carbon, the box's store names Carbon, read on a fresh connection, and the picker shows the first. A reset "
            + "with the first picked sends nothing" });

        // A shell of its own.
        var razer = xs.ids.indexOf("Razer");
        await B.comboPick(picker(), function (o) { return o.textContent === xs.names[razer]; }, "the colorway picker");
        await B.waitFor(function () { return /(^|,)\s*XboxSeries=Razer\s*(,|$)/.test(store(pad)); }, 8000, "the store to name Razer");
        await B.waitFor(function () { return fetched(index["xboxseries.razer"]); }, 15000, "the Razer colorway's bundle");
        await B.sleep(2500);
        out.notes.push("store after: " + JSON.stringify(store(pad)));
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems); }, 20000, "the graph");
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
                await B.waitFor(function () { return view2D(); }, 8000, "the box's Use2DControllerView to read true again");
            }
        } catch (e) { }
    }
    return out;
})()
