// Checks that a card gets a new picture when the shell file it shows changes
// (MainWindow.xaml.cs 567-573), on a box whose first controller is drawn with
// PadForge's Xbox Series model. The pad's store names the file and stays as it
// is, so the list of shells alone tells the page (pages/home.js, follow, and
// pages/profiles.js, follow). The run builds a red shell by the pad's and the
// builder's own calls, waits for the red card on Home, saves the same file in
// blue and waits for the blue one. Then it opens Profiles, where a card that
// shows the controller has to be blue, saves the file in green there and waits
// for the green one. A profile's card is counted only when one shows the
// controller, and the notes say so. The run takes off its shell again. The
// store keeps its last pick, so copy the box's settings first and put them
// back after.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/HomePage.xaml");
    var NAME = "PadForge Card Check", FAMILY = "XboxSeries", viewWas = null;

    function check(ok, what) { if (!ok) throw new Error(what); }
    function pad() { return S.padOf(0); }
    function store() { return String(pad().Model3DAppearances || ""); }
    function builder() { var d = M.root().ShellBuilder; return d && typeof d === "object" && d.$id !== undefined ? d : null; }
    function ours() {
        var f = (M.root().Shells.Families || []).filter(function (x) { return x && x.Family === FAMILY; })[0];
        return ((f && f.Choices) || []).filter(function (c) { return c.IsFile === true && String(c.Name).indexOf(NAME) === 0; });
    }
    function settings() { return M.root().Main.Settings; }
    async function view2D(on) {
        if (viewWas === null) viewWas = settings().Use2DControllerView === true;
        if ((settings().Use2DControllerView === true) === on) return;
        M.set(settings(), "Use2DControllerView", on);
        await B.waitFor(function () { return (settings().Use2DControllerView === true) === on; }, 8000, "the box's Use2DControllerView to read " + on);
    }

    // The channel that leads in a picture's mean color, or null while the
    // picture is not there or none leads.
    function lead(img) {
        if (!img || !img.complete || !img.naturalWidth) return null;
        var c = document.createElement("canvas");
        c.width = 160;
        c.height = Math.max(1, Math.round(160 * img.naturalHeight / img.naturalWidth));
        var g = c.getContext("2d", { willReadFrequently: true });
        g.drawImage(img, 0, 0, c.width, c.height);
        var d = g.getImageData(0, 0, c.width, c.height).data, sum = [0, 0, 0], n = 0;
        for (var i = 0; i < d.length; i += 4) if (d[i + 3] >= 250) { n++; for (var k = 0; k < 3; k++) sum[k] += d[i + k]; }
        if (!n) return null;
        var order = [0, 1, 2].sort(function (a, b) { return sum[b] - sum[a]; });
        return (sum[order[0]] - sum[order[1]]) / n > 25 ? ["red", "green", "blue"][order[0]] : null;
    }
    function homeCard() { return document.querySelector(".home-picture-art .home-still"); }
    function profileCards() { return Array.prototype.slice.call(document.querySelectorAll("img.pr-picture")); }

    // Builds the shell in a color, or saves its file in another.
    async function save(color) {
        var there = ours()[0];
        if (there) M.invoke(pad(), "EditShell_Click", { family: FAMILY, id: there.Id });
        else M.invoke(pad(), "NewShell_Click", { family: FAMILY, id: "" });
        var d = await B.waitFor(builder, 8000, "the builder");
        // Front and back, the first two parts.
        [0, 1].forEach(function (i) { M.invoke(d, "Hex_TextChanged", { Index: i, Text: color }); });
        M.set(d, "NameBoxText", NAME);
        M.invoke(d, "SaveButton_Click");
        await B.waitFor(function () { return !builder(); }, 20000, "the builder to save and close");
    }

    async function test() {
        check(pad(), "the box has no first controller");
        await clean();
        await view2D(false);
        location.hash = "#/home";
        await save("#C01010");
        await B.waitFor(function () { return store().indexOf(FAMILY + "=file:") >= 0; }, 8000, "the store to name the file");
        var named = store();
        await B.waitFor(function () { return lead(homeCard()) === "red"; }, 30000, "the card on Home in the shell's red");
        await save("#1010C0");
        await B.waitFor(function () { return lead(homeCard()) === "blue"; }, 30000, "the card on Home in the blue of the changed file");
        check(store() === named, "the store changed with the file: " + store());
        out.notes.push("Home: the card turned from red to blue with the file, and the store stayed");

        location.hash = "#/profiles";
        var shows = true;
        try { await B.waitFor(function () { return profileCards().some(function (p) { return lead(p) === "blue"; }); }, 15000, "a profile's card that shows the controller"); }
        catch (e) { shows = false; }
        if (!shows) { out.notes.push("Profiles: no card shows the controller, " + profileCards().length + " pictures"); return; }
        await save("#10A010");
        await B.waitFor(function () { return profileCards().some(function (p) { return lead(p) === "green"; }); }, 30000, "the profile's card in the green of the changed file");
        check(!profileCards().some(function (p) { return lead(p) === "blue"; }), "a profile's card kept the old picture");
        out.notes.push("Profiles: the card turned from blue to green with the file");
    }

    async function clean() {
        for (var old = ours(); old.length; old = ours()) {
            var id = old[0].Id;
            M.invoke(pad(), "RemoveShell_Click", { family: FAMILY, id: id });
            var question = await B.waitFor(function () { var d = document.querySelector(".cf-dialog"); return d && !d.closest("[hidden]") && d.getClientRects().length ? d : null; }, 8000, "the question before the shell goes");
            B.click(Array.prototype.filter.call(question.querySelectorAll(".pr-dlg-foot button"), function (b) { return b.textContent === "Delete"; })[0], "Delete");
            await B.waitFor(function () { return !ours().some(function (c) { return c.Id === id; }); }, 8000, "the shell to go");
        }
    }

    try {
        check(B && M && S, "the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 180000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && r.Shells && Array.isArray(r.Shells.Families) && r.Shells.Families.length && S.padOf(0); }, 20000, "the graph and the shells");
        await test();
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            await clean();
            if (viewWas !== null) await view2D(viewWas);
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + " | " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
