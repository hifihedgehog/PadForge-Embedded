// Checks that Home's card for the first controller takes the colorway the
// pad's store names (pages/home.js artOf and pictureChoice, PictureOf,
// InputService.cs 4373-4398), on a box whose first controller is drawn
// with PadForge's Xbox Series art, as the test setup's controller is. It
// writes Electric Volt through the pad's AppearancePicker_SelectionChanged,
// which colors both pictures: the 3D still is made from the
// xboxseries.electricvolt bundle, and the box makes the 2D art from Electric
// Volt's base and its stick swaps (Controller2DColorways.cs 71-72, LiveArt),
// told by the layers' colors against the files'. Nothing it checks
// is a unit of its own: Home's card picture is counted present already.
// With --set {"phase":"cold"} it changes nothing and checks a page opened
// at Home, with Electric Volt already in the store from a run before: the
// card's still comes from Electric Volt's bundle without the page leaving
// Home, which needs the cards drawn again once the colorways' list has
// come. The store keeps the pick, so copy the box's settings first and put
// them back after.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/HomePage.xaml");

    function store(pad) { return typeof pad.Model3DAppearances === "string" ? pad.Model3DAppearances : ""; }
    // The 2D/3D choice the cards follow, PadForge's Use2DControllerView
    // (pages/home.js pictureMode). It is a saved setting too.
    var viewWas = null;
    function settingsOf() { var rt = M.root(), s = rt && rt.Main && rt.Main.Settings; return s && typeof s === "object" && s.$id !== undefined ? s : null; }
    async function setView2D(on) {
        var s = settingsOf();
        if (!s) throw new Error("the box sent no Settings");
        if (viewWas === null) viewWas = s.Use2DControllerView === true;
        if ((s.Use2DControllerView === true) === on) return;
        M.set(s, "Use2DControllerView", on);
        await B.waitFor(function () { return (s.Use2DControllerView === true) === on; }, 8000, "the box's Use2DControllerView to read " + on);
    }
    function fetched(file) {
        return performance.getEntriesByType("resource").some(function (e) { return e.name.indexOf("/models/" + file) >= 0; });
    }
    function cardImgs() { return Array.prototype.slice.call(document.querySelectorAll(".home-picture-art img")); }
    // A picture's mean color over the pixels it covers, as r, g and b.
    function meanOf(img) {
        var c = document.createElement("canvas");
        c.width = Math.min(200, img.naturalWidth);
        c.height = Math.max(1, Math.round(c.width * img.naturalHeight / img.naturalWidth));
        var g = c.getContext("2d", { willReadFrequently: true });
        g.drawImage(img, 0, 0, c.width, c.height);
        var d = g.getImageData(0, 0, c.width, c.height).data, sum = [0, 0, 0], n = 0;
        for (var i = 0; i < d.length; i += 4) {
            if (d[i + 3] < 250) continue;
            n++;
            for (var k = 0; k < 3; k++) sum[k] += d[i + k];
        }
        return sum.map(function (v) { return v / Math.max(1, n); });
    }
    async function fileMean(file) {
        var img = new Image();
        img.src = "/img/2DModels/XBOXSERIES/" + file;
        await img.decode();
        return meanOf(img);
    }
    function apart(a, b) { return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])); }

    async function cold() {
        var pad = S.padOf(0);
        if (!pad) throw new Error("the box has no first controller");
        if (!/(^|,)\s*XboxSeries=ElectricVolt\s*(,|$)/.test(store(pad))) throw new Error("the store does not name Electric Volt: run the first phase first");
        var r = await fetch("/models/index.json", { cache: "no-store", credentials: "same-origin" });
        var index = await r.json();
        await B.waitFor(function () { return fetched(index["xboxseries.electricvolt"]); }, 20000, "the card's Electric Volt bundle on a page opened at Home");
        await B.waitFor(function () {
            var st = document.querySelector(".home-picture-art .home-still");
            return st && st.complete && st.naturalWidth > 0;
        }, 20000, "the card's still");
        if (location.hash !== "#/home") throw new Error("the page left Home");
        out.notes.push("cold: a page opened at Home drew the card's still from " + index["xboxseries.electricvolt"].split("-")[0]);
    }

    async function test() {
        var pad = S.padOf(0);
        if (!pad) throw new Error("the box has no first controller");
        out.notes.push("store before: " + JSON.stringify(store(pad)));
        var r = await fetch("/models/index.json", { cache: "no-store", credentials: "same-origin" });
        var index = await r.json();
        if (!index["xboxseries.electricvolt"]) throw new Error("the index has no Electric Volt bundle");
        if (!Array.isArray(pad.$commands) || pad.$commands.indexOf("AppearancePicker_SelectionChanged") < 0) throw new Error("the pad offers no colorway call");
        M.invoke(pad, "AppearancePicker_SelectionChanged", { family: "XboxSeries", id: "ElectricVolt" });
        await B.waitFor(function () { return /(^|,)\s*XboxSeries=ElectricVolt\s*(,|$)/.test(store(pad)); }, 8000, "the store to name Electric Volt");

        // 3D: the card's still from the colorway's bundle.
        await setView2D(false);
        location.hash = "#/devices";
        await B.sleep(800);
        location.hash = "#/home";
        await B.waitFor(function () { return fetched(index["xboxseries.electricvolt"]); }, 20000, "the card's Electric Volt bundle");
        await B.waitFor(function () {
            var st = document.querySelector(".home-picture-art .home-still");
            return st && st.complete && st.naturalWidth > 0;
        }, 20000, "the card's still");
        out.notes.push("3D: the card's still is made from " + index["xboxseries.electricvolt"].split("-")[0]);

        // 2D: the colorway's base and stick swaps.
        await setView2D(true);
        location.hash = "#/devices";
        await B.sleep(800);
        location.hash = "#/home";
        var volt = [await fileMean("XBSeries_base_ElectricVolt.png"), await fileMean("XBSeries_LeftStick_ElectricVolt.png"), await fileMean("XBSeries_RightStick_ElectricVolt.png")];
        var stock = [await fileMean("XBSeries_base.png"), await fileMean("XBSeries_LeftStick.png"), await fileMean("XBSeries_RightStick.png")];
        // The body is the biggest layer, and the sticks are the two that tilt.
        function parts() {
            var s = ((M.root().Live || {}).Slots || []).filter(function (x) { return x && x.PadIndex === 0; })[0], layers = s && s.LiveArt && s.LiveArt.Layers;
            var imgs = cardImgs();
            if (!layers || imgs.length !== layers.length || imgs.some(function (i) { return !i.complete || !i.naturalWidth; })) return null;
            var at = [-1, -1, -1];
            layers.forEach(function (l, i) {
                if (l.Kind === "Still" && (at[0] < 0 || l.Width * l.Height > layers[at[0]].Width * layers[at[0]].Height)) at[0] = i;
                if (l.Kind === "Stick") at[l.Left ? 1 : 2] = i;
            });
            return at.indexOf(-1) < 0 ? at.map(function (i) { return meanOf(imgs[i]); }) : null;
        }
        var got = null;
        await B.waitFor(function () { got = parts(); return got && apart(got[0], volt[0]) < 6; }, 20000, "the card's Electric Volt art");
        got.forEach(function (c, i) {
            var name = ["body", "left stick", "right stick"][i];
            if (apart(volt[i], stock[i]) < 12) throw new Error("the " + name + "'s two finishes are too close to tell apart");
            if (apart(c, volt[i]) > 6) throw new Error("the card's " + name + " is not in Electric Volt");
        });
        out.notes.push("2D: the card's body and both sticks have the colors of Electric Volt's files, " + got.map(function (c, i) { return Math.round(apart(c, volt[i]) * 10) / 10; }).join(", ")
            + " of 255 apart, where the stock files are " + got.map(function (c, i) { return Math.round(apart(c, stock[i])); }).join(", ") + " away");
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 180000);
        await B.waitFor(function () { var rt = M.root(); return rt && rt.Main && Array.isArray(rt.Main.NavControllerItems) && S.padOf(0); }, 20000, "the graph");
        if (args.phase === "cold") await cold();
        else await test();
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (viewWas !== null) await setView2D(viewWas);
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up of the 2D/3D choice: " + String(e && e.message || e);
        }
    }
    return out;
})()
