// Checks About's four buttons (Views/AboutPage.xaml 104-117 at bb59658c8)
// and its update line (87-101) through the page on a box.
// - The app card holds the buttons PadForge draws, in its order and words:
//   Documentation, GitHub, Release Notes, and Check for Updates while the
//   box has an update address (HasUpdateAddress), each 36 tall at the
//   least, 14 in at each side and 8 apart on a line.
// - The line under the name reads the box's AboutSubLine, or the subtitle
//   before the box has sent it, ember while IsUpdateAvailable.
// - Documentation, GitHub and Release Notes, pressed with the mouse, each
//   send their one call, and the page opens the box's address in a new tab
//   with no opener and no referrer while the press's activation holds:
//   PadForge's documentation, its repository and its releases page while
//   no update waits. With an update waiting, Release Notes opens nothing,
//   since the box's updates have no page in PadForge's repository.
// - With an address, Check for Updates sends its command once, takes no
//   press while the box's IsUpdateBusy is true, and the line under the name
//   then reads the box's new AboutSubLine.
// The script catches window.open, so the PC's browser opens nothing.
// The notes give booleans, counts and PadForge's words, never the box's
// lines.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/AboutPage.xaml");
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        subtitle: "Controller Mapping Utility", // 1430, About_Subtitle
        docs: "Documentation", // 1433
        github: "GitHub", // 1434
        check: "Check for Updates", // 1435
        notes: "Release Notes" // 1186, Settings_ReleaseNotes
    };
    // The addresses PadForge opens: AboutPage.xaml.cs 26 and 84,
    // UpdateService.cs 296 and UpdateController.cs 679.
    var DOCS = "https://padforge.org/docs/";
    var REPO = "https://github.com/hifihedgehog/PadForge";
    var RELEASES = REPO + "/releases";
    var opens = [];
    var ownOpen = window.open;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function root() { return M.root(); }
    function vm() { var r = root(); return r && r.Main && r.Main.Settings; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function card() { return q("#page-about .about-app"); }
    function buttons() { return qa(".about-app-buttons button", card()); }
    function shown() { return buttons().filter(shows); }
    function byWords(words) { return buttons().filter(function (b) { return b.textContent === words; })[0] || null; }
    function sub() { return q(".about-app-sub", card()); }

    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        var at = performance.now();
        await B.mouse("mouseReleased", x, y, 0);
        return at;
    }
    // One call of a command, and nothing else asked, while act runs.
    async function oneCall(command, id, what, act) {
        var a = B.asks([command]), r;
        try { r = await act(); } finally { a.stop(); }
        await B.waitFor(function () { return a.got.length > 0; }, 3000, what + " to send " + command);
        if (a.got.length !== 1 || a.got[0].id !== id) throw new Error(what + " sent " + a.got.length + " " + command + " calls, or to another object");
        return r;
    }
    // A press that opens url: its one call, then one open of url in a new
    // tab with no opener and no referrer, while the press's activation
    // holds. Gives the milliseconds from the press to the open.
    async function opensPage(words, call, url) {
        var b = byWords(words);
        if (!shows(b) || b.disabled) throw new Error(words + " is missing or off");
        var n = opens.length;
        var at = await oneCall(call, vm().$id, words, function () { return realClick(b, words); });
        var o = await B.waitFor(function () { return opens[n] || null; }, 5000, words + " to open its page");
        await B.sleep(300);
        if (opens.length !== n + 1) throw new Error(words + " opened " + (opens.length - n) + " pages");
        if (o.url !== url) throw new Error(words + " opened another address than PadForge's");
        if (o.target !== "_blank" || o.features !== "noopener,noreferrer") throw new Error(words + " opened without a new tab, or with an opener or referrer");
        if (o.active !== true) throw new Error(words + "'s open came after the press's activation");
        return Math.round(o.at - at);
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 100000);
        window.open = function (url, target, features) {
            opens.push({ url: String(url), target: target, features: features,
                active: navigator.userActivation ? navigator.userActivation.isActive : null, at: performance.now() });
            return null;
        };
        if (location.hash !== "#/about") location.hash = "#/about";
        await B.waitFor(function () { return vm() && shows(card()) && buttons().length === 4; }, 20000, "About's app card with its buttons");
        var s = vm(), address = root().HasUpdateAddress === true;
        out.notes.push("the box " + (address ? "has an" : "has no") + " update address, IsUpdateAvailable " + (s.IsUpdateAvailable === true)
            + ", IsUpdateBusy " + (s.IsUpdateBusy === true));

        // -- The buttons and their layout --
        B.step("the buttons");
        var words = shown().map(function (b) { return b.textContent; });
        var want = address ? [W.docs, W.github, W.notes, W.check] : [W.docs, W.github, W.notes];
        if (words.join("|") !== want.join("|")) throw new Error("the card shows " + words.length + " buttons, not PadForge's in its order");
        if (!address && shows(byWords(W.check))) throw new Error("Check for Updates shows on a box with no update address");
        var rects = shown().map(function (b) { return b.getBoundingClientRect(); });
        shown().forEach(function (b, i) {
            var cs = getComputedStyle(b);
            if (rects[i].height < 36 - 0.01) throw new Error(b.textContent + " stands " + rects[i].height + " tall");
            if (cs.paddingLeft !== "14px" || cs.paddingRight !== "14px") throw new Error(b.textContent + "'s sides are not 14 in");
        });
        for (var i = 1; i < rects.length; i++) {
            if (Math.abs(rects[i].top - rects[i - 1].top) < 1 && Math.abs(rects[i].left - rects[i - 1].right - 8) > 0.5)
                throw new Error("the buttons stand " + (rects[i].left - rects[i - 1].right) + " apart");
        }
        var text = q(".about-app-text", card()).getBoundingClientRect();
        if (Math.abs(rects[0].top - rects[rects.length - 1].top) < 1 && rects[0].left - text.right < 20 - 0.5)
            throw new Error("the buttons stand closer than 20 to the words");
        out.notes.push("the card shows " + words.length + " buttons in PadForge's order, " + Math.round(rects[0].height) + " tall, "
            + (Math.abs(rects[0].top - text.top) < rects[0].height ? "on the words' line" : "on a line of their own"));

        // -- The update line --
        B.step("the update line");
        var line = typeof s.AboutSubLine === "string" && s.AboutSubLine ? s.AboutSubLine : W.subtitle;
        if (sub().textContent !== line) throw new Error("the line under the name differs from the box's AboutSubLine");
        if (sub().classList.contains("about-ember") !== (s.IsUpdateAvailable === true)) throw new Error("the line's ember differs from the box's IsUpdateAvailable");
        out.notes.push("the line under the name reads the box's AboutSubLine" + (line === W.subtitle ? ", the subtitle alone" : ""));

        // -- The pages --
        B.step("Documentation");
        var t1 = await opensPage(W.docs, "Documentation_Click", DOCS);
        out.records.push({ line: 105, check: "Documentation, pressed with the mouse, sends Documentation_Click once on the Settings view model, and the page opens PadForge's documentation in a new tab with no opener and no referrer, " + t1 + " ms after the press while its activation held" });
        B.step("GitHub");
        var t2 = await opensPage(W.github, "GitHub_Click", REPO);
        out.records.push({ line: 108, check: "GitHub, pressed with the mouse, sends GitHub_Click once on the Settings view model, and the page opens PadForge's repository in a new tab with no opener and no referrer, " + t2 + " ms after the press while its activation held" });
        B.step("Release Notes");
        if (vm().IsUpdateAvailable !== true) {
            var t3 = await opensPage(W.notes, "OpenReleaseNotesCommand", RELEASES);
            out.records.push({ line: 111, check: "Release Notes, pressed with the mouse while no update waits, sends OpenReleaseNotesCommand once, and the page opens PadForge's releases page in a new tab with no opener and no referrer, " + t3 + " ms after the press, "
                + (address ? "from the box's update controller" : "from the box's own listener, since a box with no update address runs no controller") });
        } else {
            var n = opens.length;
            await oneCall("OpenReleaseNotesCommand", vm().$id, W.notes, function () { return realClick(byWords(W.notes), W.notes); });
            await B.sleep(1500);
            if (opens.length !== n) throw new Error("Release Notes opened a page while an update from the box's feed waits");
            out.records.push({ line: 111, check: "Release Notes, pressed with the mouse while an update from the box's feed waits, sends OpenReleaseNotesCommand once and opens nothing, since that update has no page in PadForge's repository, where the same run's Documentation and GitHub opened theirs" });
        }

        // -- Check for Updates --
        if (address) {
            B.step("Check for Updates");
            var cb = byWords(W.check);
            if (cb.disabled !== (vm().IsUpdateBusy === true)) throw new Error("Check for Updates' state differs from the box's IsUpdateBusy before the press");
            var busySeen = [], line0 = vm().AboutSubLine;
            var off = M.on(vm(), "IsUpdateBusy", function () {
                setTimeout(function () { busySeen.push({ busy: vm().IsUpdateBusy === true, off: byWords(W.check).disabled }); }, 0);
            });
            try {
                await oneCall("CheckForUpdatesNowCommand", vm().$id, W.check, function () { return realClick(cb, W.check); });
                await B.waitFor(function () { return busySeen.some(function (x) { return x.busy; }) && vm().IsUpdateBusy !== true; }, 30000, "the box's check to run and end");
                await B.sleep(300);
            } finally { off(); }
            if (busySeen.some(function (x) { return x.busy !== x.off; })) throw new Error("Check for Updates took a press while the box's IsUpdateBusy was true, or none after");
            if (byWords(W.check).disabled) throw new Error("Check for Updates stays off after the check");
            await B.waitFor(function () { return sub().textContent === String(vm().AboutSubLine); }, 3000, "the line to read the box's new AboutSubLine");
            if (sub().classList.contains("about-ember") !== (vm().IsUpdateAvailable === true)) throw new Error("the line's ember differs from the box's IsUpdateAvailable after the check");
            out.notes.push("Check for Updates ran the box's check: the line under the name " + (vm().AboutSubLine === line0 ? "kept" : "changed to") + " the box's AboutSubLine, with "
                + (vm().IsUpToDate === true ? "the build up to date" : vm().IsUpdateAvailable === true ? "an update waiting" : "another outcome"));
            out.records.push({ line: 114, check: "Check for Updates, shown while the box has an update address and pressed with the mouse, sends CheckForUpdatesNowCommand once, takes no press while the box's IsUpdateBusy is true, and the line under the name then reads the box's AboutSubLine, ember while IsUpdateAvailable" });
        } else {
            out.notes.push("Check for Updates is hidden on a box with no update address, where no update controller would hear it");
        }
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        window.open = ownOpen;
    }
    return out;
})()
