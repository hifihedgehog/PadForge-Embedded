// Checks what the page does with a file or a text the box does not take
// (shell/shell.js, postFiles and postText). The page's own post is answered
// in its place with 507, as a box with a full card answers, or lost, and
// once goes to the box for real under a name of 256 bytes, which it refuses.
// Each time one notice shows PadForge's words over whatever is open, the box
// gets no call, and a window that was open stays open. Add Theme, Import and
// Add Package take no press while their files go, and keep the focus.
// - Settings: Add Theme three ways, and Choose the SDK for a Falcon, shown
//   with the Falcon's switch turned on for the run.
// - Add Rows: a text too long for one message typed into the row box, which
//   then holds the box's text again, and Open a File.
// - Profiles: two files dropped, of which the box takes none, and Get
//   Profiles' Import.
// - A controller: Paste with a clipboard of the run's own, Add Package on the
//   icon packages, and Browse Files in a menu's icon picker, which stays open
//   under the notice.
// The run makes a controller where the box lists none and removes it, and
// puts back the Falcon's switch. It adds no profile, theme or package.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("shell/shell.js");
    var ownFetch = window.fetch, ownClick = HTMLInputElement.prototype.click, posts = 0, how = null, pressed = null, sending = null;
    var made = false, falcon = null, secure = Object.getOwnPropertyDescriptor(window, "isSecureContext");
    var HAND = String.fromCharCode(0x2026), Q = String.fromCharCode(0x2019);
    var UNREAD = "PadForge can" + Q + "t read that file.";
    var UNPASTED = "Failed to paste: PadForge could not save the file.";

    function list(v) { return Array.isArray(v) ? v : []; }
    function known(o) { return o && typeof o === "object" ? o : null; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function shown(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function notices() { return qa(".cf-dialog").filter(shown); }
    function byWords(root, words) { return qa("button", root).filter(function (b) { return shown(b) && b.textContent === words; })[0] || null; }
    async function button(root, words) {
        return B.waitFor(function () { var r = typeof root === "function" ? root() : root; return r && byWords(r, words); }, 10000, words);
    }

    // The page's file picker answers with these files.
    function handFiles(names) {
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownClick.apply(this, arguments);
            var input = this, dt = new DataTransfer();
            names.forEach(function (n) { dt.items.add(new File(["not much"], n)); });
            input.files = dt.files;
            setTimeout(function () { input.dispatchEvent(new Event("change")); }, 0);
        };
    }
    window.fetch = function (url, init) {
        if (url !== "/transfer/" || !init || init.method !== "POST") return ownFetch.apply(window, arguments);
        posts++;
        sending = pressed && pressed.disabled;
        if (how === "lost") return Promise.reject(new TypeError("Failed to fetch"));
        if (how === "real") return ownFetch.apply(window, arguments);
        return Promise.resolve(new Response("The box holds too many files not yet imported.", { status: 507 }));
    };

    // Runs a press whose files or text are not taken, reads the one notice
    // over everything, and closes it.
    async function refused(what, title, words, call, press, posted, turnsOff) {
        check(!notices().length, "a notice stood before " + what);
        posts = 0;
        pressed = turnsOff || null;
        if (pressed) pressed.focus();
        var heard = B.asks([call]);
        await press();
        var n = await B.waitFor(function () { return notices()[0]; }, 6000, "a notice after " + what);
        await B.sleep(300);
        heard.stop();
        check(notices().length === 1, notices().length + " notices after " + what);
        check(posts === (posted || 1), posts + " posts for " + what);
        check(!heard.got.length, what + " sent " + call + " all the same");
        var got = [q(".pr-dlg-title", n).textContent, q(".pr-dlg-subtitle", n).textContent];
        check(got[0] === title && got[1] === words, "the notice of " + what + " reads " + got.join(" / "));
        var foot = qa(".pr-dlg-foot button", n);
        check(foot.length === 1 && foot[0].textContent === "Close", "the notice of " + what + " has other buttons than Close");
        B.click(foot[0], "Close on the notice of " + what);
        await B.waitFor(function () { return !notices().length; }, 3000, "the notice of " + what + " to close");
        if (pressed) {
            check(sending === true && !pressed.disabled, "the button of " + what + " took presses while the files went, or takes none after");
            check(document.activeElement === pressed, "the button of " + what + " lost the focus");
        }
        out.notes.push(what + ": one notice, " + got[0].replace(/[^ -~]/g, ""));
    }

    try {
        if (!B || !M || !S || !window.BoxDialogWindow) throw new Error("the kit, the model, the shell or the windows are missing");
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () { return vm() && Array.isArray(vm().ProfileItems) && list(M.root().Pads); }, 20000, "the graph");

        B.step("Settings");
        location.hash = "#/settings";
        await B.waitFor(function () { return q("#page-settings .st-card"); }, 10000, "the Settings page");
        M.set(vm(), "SelectedSettingsGroup", "General");
        var add = await button(q("#page-settings"), "Add Theme" + HAND);
        for (var way of ["507", "lost", "real"]) {
            how = way;
            // 250 letters and .pftheme are 258 bytes, more than a name on the box may have.
            handFiles([way === "real" ? "n".repeat(250) + ".pftheme" : "a.pftheme"]);
            await refused("Add Theme, " + way, "Add Theme" + HAND, UNREAD, "AddTheme_Click", function () { B.click(add, "Add Theme"); }, 1, add);
        }
        how = "507";
        falcon = vm().NovintFalconEnabled;
        M.set(vm(), "SelectedSettingsGroup", "Hardware");
        M.set(vm(), "NovintFalconEnabled", true);
        var sdk = await button(q("#page-settings"), "Choose the SDK" + HAND);
        handFiles(["sdk.tar.gz"]);
        await refused("Choose the SDK", "Choose the SDK" + HAND, UNREAD, "PickFalconLibrary_Click", function () { B.click(sdk, "Choose the SDK"); });

        B.step("Add Rows");
        M.set(vm(), "SelectedSettingsGroup", "General");
        M.invoke(vm(), "AddDatabaseRows_Click");
        var rows = await B.waitFor(function () { var d = q(".sdl-dialog"); return shown(d) && d; }, 10000, "the Add Rows window");
        var box = q(".sdl-rowbox", rows), title = q(".pr-dlg-title", rows).textContent;
        box.focus();
        box.value = "kept";
        box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: "kept" }));
        await B.waitFor(function () { return known(vm().SdlMappingDialog) && vm().SdlMappingDialog.RowBoxText === "kept"; }, 5000, "the box to hold the row box's text");
        await refused("a long text typed", title, UNPASTED, "SetBoxText", function () {
            box.value = "x".repeat(70000);
            box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
        });
        await B.waitFor(function () { return box.value === "kept"; }, 3000, "the row box to show the box's text again");
        handFiles(["rows.txt"]);
        await refused("Open a File", title, UNREAD, "OpenFile_Click", async function () { B.click(await button(rows, "Open a File" + HAND), "Open a File"); });
        check(shown(q(".sdl-dialog")), "the Add Rows window closed");
        M.invoke(vm().SdlMappingDialog, "Cancel");
        await B.waitFor(function () { return !q(".sdl-dialog"); }, 5000, "the Add Rows window to close");

        B.step("Profiles");
        location.hash = "#/profiles";
        var card = await B.waitFor(function () { var c = q(".pr-card"); return shown(c) && c; }, 10000, "a profile's card");
        await refused("two files dropped", "Import a File", UNREAD, "ImportDroppedFiles", function () {
            var dt = new DataTransfer();
            ["a.pfprofile", "b.dsx"].forEach(function (n) { dt.items.add(new File(["x"], n)); });
            ["dragenter", "dragover", "drop"].forEach(function (type) {
                card.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
            });
        }, 2);
        M.invoke(M.root().ProfilesPage, "DropTile_Click");
        var gp = await B.waitFor(function () { var d = q(".gp-dialog"); return shown(d) && d; }, 10000, "Get Profiles");
        handFiles(["a.pfprofile"]);
        var imp = await button(gp, "Import" + HAND);
        await refused("Import", "Import a File", UNREAD, "Import_Click", function () { B.click(imp, "Import"); }, 1, imp);
        check(shown(q(".gp-dialog")), "Get Profiles closed");
        B.click(await button(gp, "Cancel"), "Cancel");
        await B.waitFor(function () { return !q(".gp-dialog"); }, 5000, "Get Profiles to close");

        B.step("a controller");
        if (!list(M.root().Pads).length) {
            M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
            await B.waitFor(function () { return S.padOf(0); }, 10000, "a controller");
            made = true;
        }
        var pad = list(M.root().Pads)[0];
        location.hash = "#/pad/" + (pad.PadIndex + 1);
        Object.defineProperty(window, "isSecureContext", { configurable: true, value: true });
        Object.defineProperty(navigator, "clipboard", { configurable: true, value: { readText: function () { return Promise.resolve("{}"); } } });
        await refused("Paste", "Paste", UNPASTED, "PasteSettingsText", function () {
            window.BoxPadKit.pasteFromComputer(pad, "PasteSettingsText", "PasteSettingsCommand");
        });
        M.set(pad, "SelectedConfigTab", 1);
        await B.waitFor(function () { return pad.SelectedConfigTab === 1; }, 6000, "Macros & Menus");
        M.invoke(pad, "AddMenuCommand");
        await B.waitFor(function () { return known(pad.SelectedMenu) && list(pad.SelectedMenu.Cells).length; }, 8000, "the new menu and its cells");
        var line = await B.waitFor(function () {
            var l = q('#pad-section-host .icon-packages-block .fold-card[data-state-key="Pad.Menus.IconPackages"]');
            return shown(l) && l;
        }, 10000, "the icon packages' line");
        if (!line.classList.contains("expanded")) B.click(q(".fold-head", line), "the icon packages' line");
        var pkg = await B.waitFor(function () { var p = q(".pkg-body", line); return shown(p) && p; }, 5000, "the icon packages");
        await B.sleep(500);
        handFiles(["a.pficons", "b.pficons"]);
        var addPackage = await button(pkg, "Add Package" + HAND);
        await refused("Add Package", "Add Package" + HAND, UNREAD, "IconPackageAdd_Click", function () { B.click(addPackage, "Add Package"); }, 2, addPackage);

        B.step("the icon picker");
        if (!known(pad.SelectedMenu.SelectedCell)) M.set(pad.SelectedMenu, "SelectedCell", pad.SelectedMenu.Cells[0]);
        var choose = await B.waitFor(function () { var b = q(".menus-cells .macro-actions-step.picked .menus-cell-choose"); return shown(b) && b; }, 8000, "Choose Icon");
        B.click(choose, "Choose Icon");
        var picker = await B.waitFor(function () { var p = q(".icon-picker"); return shown(p) && p; }, 15000, "the icon picker");
        handFiles(["a.png"]);
        await refused("Browse Files", "Pick an Icon", UNREAD, "Browse_Click", function () { B.click(q(".icon-picker-browse", picker), "Browse Files"); });
        check(shown(q(".icon-picker")) && known(pad.IconPicker), "the icon picker closed");
        await B.press(q(".icon-picker-browse", picker), "Escape", "the icon picker");
        await B.waitFor(function () { return !q(".icon-picker-layer"); }, 5000, "the icon picker to close");
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        window.fetch = ownFetch;
        HTMLInputElement.prototype.click = ownClick;
        if (secure) Object.defineProperty(window, "isSecureContext", secure);
        delete navigator.clipboard;
        try {
            if (falcon !== null) M.set(vm(), "NovintFalconEnabled", falcon);
            if (made) M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: 0 });
            await B.sleep(1000);
        } catch (e) { out.error = out.error || "the clean-up: " + e; }
    }
    return out;
})();
