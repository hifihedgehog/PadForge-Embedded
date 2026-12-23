// Runs a whole update through the Settings page's update rows
// (SettingsPage.xaml 529-635 at bb59658c8) on a box whose
// /etc/padforge-embedded/update.json names a feed (pages/settings.js,
// updateStatusItem, and the box's BoxUpdate.cs):
// - The Updates card leads with the status row, its Check Now and the
//   three switches, Install Updates Automatically shown only while Check
//   for Updates Automatically is on (636-648).
// - Check Now on the release channel sends CheckForUpdatesNowCommand, and
//   the box says the build is up to date (UpdateController.cs 375).
// - Include Pre-Releases, pressed with the mouse, sets
//   IncludePreReleaseUpdates, and the box checks the dev channel again
//   (181-188). The status names the offer, Install and Restart shows, and
//   the mark turns to the ember arrow.
// - Install and Restart sends InstallUpdateCommand. The box downloads the
//   payload with the bar under the row, its root helper copies, hashes and
//   unpacks it and runs its install.sh, which stops the box and starts the
//   new build. The page's socket comes back with a new graph, and the
//   box names the new build (ApplicationVersion).
// - Check Now on the dev channel then says the new build is up to date,
//   and Include Pre-Releases goes off again in the clean-up.
// --set takes { "offer": the offer's display, such as "r1672 (1a2b3c4)",
// "newDisplay": the new build's BuildIdentity.Display }. With
// "refused": true the feed's digest for the offer does not match its file:
// the download ends with PadForge's line that it did not match, the box
// does not restart and names the same build, and the run writes no record.
// The notes give booleans, numbers and PadForge's words.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/SettingsPage.xaml");
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        updates: "Updates", // 1176
        checkAuto: "Check for Updates Automatically", // 1178
        installAuto: "Install Updates Automatically", // 1180
        pre: "Include Pre-Releases", // 1182
        checkNow: "Check Now", // 1184
        install: "Install and Restart", // 1185
        notes: "Release Notes", // 1186
        upToDate: function (d) { return "PadForge " + d + " is up to date."; }, // 1192
        preAvailable: function (d) { return "Pre-release " + d + " is available."; }, // 1194
        updated: function (d) { return "PadForge was updated to " + d + "."; }, // 1215
        verifyFailed: "The download did not match the checksum GitHub published for it, so PadForge did not install it." // 1201
    };
    var start = null, graphs = [], statuses = [], offGraph = null, offStatus = null;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }
    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function card() { return q('.st-card[data-card="' + W.updates + '"]'); }
    function statusItem() { var c = card(); return c && q(".st-update", c); }
    function buttonIn(root, words) { return root ? qa("button", root).filter(function (b) { return b.textContent === words; })[0] || null : null; }
    function switchOf(words) { var c = card(), i = c && q('input[type="checkbox"][aria-label="' + words + '"]', c); return i && i.closest("label"); }
    function itemOf(words) { var s = switchOf(words); return s && s.closest(".st-item"); }
    function statusText() { var i = statusItem(), s = i && q(".st-update-status", i); return s && !s.hidden ? s.textContent : ""; }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function heard(act) {
        var ownSet = M.set, ownInvoke = M.invoke, got = [];
        M.set = function (obj, prop) { got.push({ op: "set", id: obj && obj.$id, prop: prop }); return ownSet.apply(this, arguments); };
        M.invoke = function (obj, command) { got.push({ op: "invoke", id: obj && obj.$id, command: command }); return ownInvoke.apply(this, arguments); };
        try { await act(); } finally { M.set = ownSet; M.invoke = ownInvoke; }
        return got;
    }
    function said(got) { return got.map(function (g) { return g.op === "set" ? "set " + g.prop : g.command; }).join(", "); }
    function oneInvoke(got, command, what) {
        var c = got.filter(function (g) { return g.op === "invoke"; });
        if (c.length !== 1 || c[0].command !== command || c[0].id !== vm().$id) throw new Error(what + " sent " + (said(got) || "nothing") + ", not one " + command);
    }
    function oneSet(got, prop, what) {
        var c = got.filter(function (g) { return g.op === "set"; });
        if (c.length !== 1 || c[0].prop !== prop || c[0].id !== vm().$id) throw new Error(what + " sent " + (said(got) || "nothing") + ", not one set of " + prop);
    }
    // Every StatusText the page's model holds or hears, with the time.
    function watchStatus() {
        if (offStatus) offStatus();
        var r = M.root(), main = r && r.Main;
        if (!main) return;
        statuses.push({ t: Math.round(performance.now()), text: String(main.StatusText || ""), at: "graph" });
        offStatus = M.on(main, "StatusText", function (v) { statuses.push({ t: Math.round(performance.now()), text: String(v || ""), at: "change" }); });
    }
    async function checkNowSays(text, what) {
        var check = buttonIn(statusItem(), W.checkNow);
        var got = await heard(function () { return realClick(check, W.checkNow + " " + what); });
        oneInvoke(got, "CheckForUpdatesNowCommand", W.checkNow + " " + what);
        await B.waitFor(function () { return vm().UpdateStatusText === text && vm().IsUpToDate === true && statusText() === text; }, 30000,
            "the status to read " + plain(text) + " " + what);
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        var refused = args.refused === true;
        if (typeof args.offer !== "string" || (!refused && typeof args.newDisplay !== "string")) throw new Error("--set needs offer and newDisplay");
        B.deadline(args.limitMs || 900000);
        await B.waitFor(function () { return vm() && card() && statusItem(); }, 20000, "the box's Settings and the Updates card's status row");
        if (M.root().HasUpdateAddress !== true) throw new Error("the box has no update address");
        var s = vm();
        start = { CheckForUpdatesAutomatically: s.CheckForUpdatesAutomatically, InstallUpdatesAutomatically: s.InstallUpdatesAutomatically,
            IncludePreReleaseUpdates: s.IncludePreReleaseUpdates };
        if (start.IncludePreReleaseUpdates !== false || start.InstallUpdatesAutomatically !== false || start.CheckForUpdatesAutomatically !== true)
            throw new Error("the run starts with Check for Updates Automatically on and the other two off, and the box reads "
                + JSON.stringify(start));
        // The build PadForge names in its status lines (BuildIdentity.Display,
        // MainWindow.xaml.cs 3514). VersionNumber holds the version alone (3515).
        var before = String(s.ApplicationVersion || "");
        offGraph = M.onGraph(function (root) { graphs.push(Math.round(performance.now())); watchStatus(); });
        watchStatus();

        // -- The rows, read only --
        B.step("the rows");
        var items = qa(".st-item", card()).filter(function (i) { return !i.hidden; });
        if (items[0] !== statusItem()) throw new Error("the status row is not the card's first item");
        if (!buttonIn(statusItem(), W.checkNow)) throw new Error("the status row has no Check Now");
        if (shows(buttonIn(statusItem(), W.install)) || shows(buttonIn(statusItem(), W.notes))) throw new Error("Install and Restart or Release Notes shows with no offer");
        [W.checkAuto, W.installAuto, W.pre].forEach(function (w) { if (!switchOf(w)) throw new Error("no switch " + w); });
        if (!shows(itemOf(W.installAuto))) throw new Error(W.installAuto + " is hidden while " + W.checkAuto + " is on");
        out.notes.push("start: build " + plain(before) + ", status " + JSON.stringify(plain(statusText())) + ", switches " + JSON.stringify(start));

        // -- Check Now on the release channel --
        B.step("Check Now, release channel");
        await checkNowSays(W.upToDate(before), "on the release channel");
        if (!q(".st-update-mark.st-update-cold", statusItem())) throw new Error("the mark is not the cold check when up to date");
        out.notes.push("Check Now sent CheckForUpdatesNowCommand, and the box's release channel read the feed and said "
            + plain(W.upToDate(before)) + ", with the cold check");

        // -- Include Pre-Releases --
        B.step("Include Pre-Releases on");
        var g1 = await heard(function () { return realClick(switchOf(W.pre), W.pre); });
        oneSet(g1, "IncludePreReleaseUpdates", W.pre);
        await B.waitFor(function () { return vm().IncludePreReleaseUpdates === true; }, 8000, "IncludePreReleaseUpdates on");
        var f1 = await B.fresh();
        if (f1.get(vm().$id, "IncludePreReleaseUpdates") !== true) throw new Error("a fresh connection reads Include Pre-Releases off");
        var offerText = W.preAvailable(args.offer);
        try {
            await B.waitFor(function () { return vm().IsUpdateAvailable === true; }, 30000, "the box's own check of the dev channel");
            out.notes.push("the box checked the dev channel on its own after the switch");
        } catch (e) {
            out.notes.push("no check came on its own in 30 s after the switch, so Check Now was pressed");
            var g2 = await heard(function () { return realClick(buttonIn(statusItem(), W.checkNow), W.checkNow); });
            oneInvoke(g2, "CheckForUpdatesNowCommand", W.checkNow);
            await B.waitFor(function () { return vm().IsUpdateAvailable === true; }, 30000, "an offer after Check Now");
        }
        await B.waitFor(function () { return vm().UpdateStatusText === offerText && statusText() === offerText && shows(buttonIn(statusItem(), W.install)); }, 8000,
            "the status to read " + plain(offerText) + " with Install and Restart");
        if (!q(".st-update-mark.st-update-ember", statusItem())) throw new Error("the mark is not the ember arrow while an update waits");
        if (!shows(buttonIn(statusItem(), W.notes))) throw new Error("Release Notes does not show while an update waits");
        out.records.push({ line: 630, check: "Include Pre-Releases set IncludePreReleaseUpdates false to true, read on a fresh connection, "
            + "and the box checked its dev channel: " + plain(offerText) + ", the ember arrow and Install and Restart shown" });

        if (refused) {
            B.step("Install and Restart, refused");
            var root0 = M.root(), g5 = await heard(function () { return realClick(buttonIn(statusItem(), W.install), W.install); });
            oneInvoke(g5, "InstallUpdateCommand", W.install);
            var barSeen0 = false;
            await B.waitFor(function () {
                if (shows(statusItem() && q(".st-update-progress", statusItem()))) barSeen0 = true;
                return vm().UpdateStatusText === W.verifyFailed && statusText() === W.verifyFailed;
            }, 120000, "PadForge's line that the download did not match");
            await B.sleep(20000);
            if (M.root() !== root0) throw new Error("the box restarted after a download that did not match");
            if (String(vm().ApplicationVersion || "") !== before) throw new Error("the box names another build after the refusal");
            out.notes.push("refused: Install and Restart sent InstallUpdateCommand, the bar showed " + barSeen0 + ", the box said "
                + plain(W.verifyFailed) + ", and 20 s later the same graph and build " + plain(before));
            out.records = [];
            out.ok = true;
        } else {
            // -- Install and Restart --
            B.step("Install and Restart");
            var oldRoot = M.root(), maxProgress = -1, barSeen = false, pressedAt = performance.now();
            var g3 = await heard(function () { return realClick(buttonIn(statusItem(), W.install), W.install); });
            oneInvoke(g3, "InstallUpdateCommand", W.install);
            var downSeen = false;
            await B.waitFor(function () {
                if (M.root() !== oldRoot) return true;
                var v = vm();
                if (v && v.IsUpdateDownloading === true) downSeen = true;
                if (v && typeof v.UpdateProgress === "number") maxProgress = Math.max(maxProgress, v.UpdateProgress);
                var bar = statusItem() && q(".st-update-progress", statusItem());
                if (shows(bar)) barSeen = true;
                return false;
            }, 600000, "a new graph after the box restarts");
            var back = Math.round((performance.now() - pressedAt) / 1000);
            await B.waitFor(function () { return vm() && card() && statusItem(); }, 30000, "the Updates card after the restart");
            var after = String(vm().ApplicationVersion || "");
            out.notes.push("after Install and Restart: downloading seen " + downSeen + ", bar seen " + barSeen + ", the highest progress seen "
                + maxProgress + ", a new graph " + back + " s after the press, build " + plain(after));
            if (after !== args.newDisplay) throw new Error("the box names its build " + plain(after) + " after the restart, not " + plain(args.newDisplay));
            if (after === before) throw new Error("the build did not change");
            var line = W.updated(args.newDisplay);
            var seen = statuses.filter(function (x) { return x.t >= pressedAt; }).map(function (x) { return x.at + " " + plain(x.text); });
            var told = statuses.some(function (x) { return x.text === line; });
            out.notes.push("status lines after the press: " + JSON.stringify(seen.slice(-12)) + ". The page " + (told ? "showed " : "never held ") + plain(line));
            var installed = "Install and Restart sent InstallUpdateCommand, and the box downloaded the offer, its update helper installed it "
                + "and the box came back as " + plain(after) + " from " + plain(before) + " in " + back + " s";

            // -- Check Now on the dev channel --
            B.step("Check Now, dev channel");
            await checkNowSays(W.upToDate(args.newDisplay), "on the dev channel after the update");
            out.records.push({ line: 530, check: "Check Now said " + plain(W.upToDate(before)) + " on the release channel. " + installed
                + ". Check Now then said " + plain(W.upToDate(args.newDisplay)) + " on the dev channel" });
            out.ok = true;
        }
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (offGraph) offGraph();
            if (offStatus) offStatus();
            if (start && vm() && vm().IncludePreReleaseUpdates !== start.IncludePreReleaseUpdates && switchOf(W.pre)) {
                var g4 = await heard(function () { return realClick(switchOf(W.pre), W.pre + " in the clean-up"); });
                oneSet(g4, "IncludePreReleaseUpdates", W.pre + " in the clean-up");
                await B.waitFor(function () { return vm().IncludePreReleaseUpdates === start.IncludePreReleaseUpdates; }, 8000, "Include Pre-Releases back off");
            }
            if (start && vm()) {
                var f2 = await B.fresh(), id = vm().$id, left = [];
                Object.keys(start).forEach(function (k) { if (f2.get(id, k) !== start[k]) left.push(k); });
                out.notes.push("clean-up: a fresh connection reads " + (left.length ? "these still changed: " + left.join(", ") : "every start value"));
                if (left.length) throw new Error("the clean-up left " + left.join(", ") + " changed");
            }
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
