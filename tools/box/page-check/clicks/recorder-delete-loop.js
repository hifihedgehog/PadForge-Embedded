// Repeats the snapshot review's Delete (Views/RecordingReviewView.xaml 176
// at bb59658c8) to catch the press that sent nothing in one of four runs
// of settings-recorder.js. Each round
// presses Save a Snapshot, waits for the review and its scrub check, and
// presses Delete with the mouse, reading at the press what lies under the
// pointer, whether the review's frame or the button was drawn again, and
// where the click landed. It stops at the first Delete that sends nothing,
// or after { "runs": N } rounds, 12 by default. The clean-up puts back the
// settings group and search words the box held. The notes give counts,
// booleans and class names only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/RecordingReviewView.xaml");
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        diagnostics: "Diagnostics", // 1329
        snapshot: "Save a Snapshot" + String.fromCharCode(0x2026), // 1333
        del: "Delete" // 1403
    };
    var GROUPS = ["General", "Input", "Hardware", "Data"];
    var RUNS = typeof args.runs === "number" && args.runs > 0 ? args.runs : 12;
    var g0 = null, q0 = null;
    // True from the press that makes a snapshot until it is gone.
    var mine = false;

    function list(v) { return Array.isArray(v) ? v : []; }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function main() { var r = M.root(); return r && r.Main; }
    function engine() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function review() { var m = main(); return m ? m.RecordingReview || null : null; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function panel(key) { return qa(".st-groups > section.st-group")[GROUPS.indexOf(key)]; }
    function groupButton(key) { return qa(".st-group-list .st-group-button")[GROUPS.indexOf(key)]; }
    function card() { return q('.st-card[data-card="' + W.diagnostics + '"]'); }
    function buttonIn(root, words) { return root ? qa("button", root).filter(function (b) { return b.textContent === words; })[0] || null : null; }
    function frame() { return q(".shell-dialog-frame.review"); }
    function name(el) {
        if (!el) return "none";
        var c = el.className && typeof el.className === "string" ? el.className.trim().split(/\s+/)[0] : "";
        return el.tagName.toLowerCase() + (c ? "." + c : "");
    }

    async function settingsShown() {
        if (location.hash !== "#/settings") location.hash = "#/settings";
        await B.waitFor(function () { return vm() && card(); }, 20000, "the box's Settings and the Diagnostics card");
        var s = vm();
        if (g0 === null) {
            g0 = typeof s.SelectedSettingsGroup === "string" ? s.SelectedSettingsGroup : "";
            q0 = typeof s.SettingsSearchText === "string" ? s.SettingsSearchText : "";
        }
        if (s.SettingsSearchText) {
            M.set(s, "SettingsSearchText", "");
            await B.waitFor(function () { return vm().SettingsSearchText === ""; }, 5000, "the box's words to clear");
        }
        if (!groupButton("Data").classList.contains("checked")) B.click(groupButton("Data"), "Data & Privacy's button");
        await B.waitFor(function () { return vm().SelectedSettingsGroup === "Data" && !panel("Data").hidden && shows(buttonIn(card(), W.snapshot)); }, 8000,
            "the Data group with Save a Snapshot");
    }

    // A mouse press at the middle of el, with what lies under the pointer
    // at the press and where the page's click landed.
    async function pressAt(el) {
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        var seen = { under: null, onButton: null, clickOn: null, downOn: null };
        var onDown = function (e) { seen.downOn = name(e.target); };
        var onClick = function (e) { seen.clickOn = name(e.target); };
        document.addEventListener("pointerdown", onDown, true);
        document.addEventListener("click", onClick, true);
        try {
            await B.mouse("mouseMoved", x, y, 0);
            var at = document.elementFromPoint(x, y);
            seen.under = name(at);
            seen.onButton = !!at && (at === el || el.contains(at));
            await B.mouse("mousePressed", x, y, 1);
            await B.mouse("mouseReleased", x, y, 0);
            await B.sleep(50);
        } finally {
            document.removeEventListener("pointerdown", onDown, true);
            document.removeEventListener("click", onClick, true);
        }
        return seen;
    }

    // Samples the review each animation frame from now until 2 s after
    // CanSave or CheckFailed turns on: when the check answered, when the
    // Delete button last moved, how often it moved after the answer, and
    // which members changed after it.
    function timeline() {
        return new Promise(function (resolve, reject) {
            var t0 = performance.now(), answeredAt = null, lastTop = null, lastMoveAt = null, movesAfter = 0, late = {};
            var keys = ["ScrubText", "Status", "CanDelete", "ShownEmpty", "SizesText", "SpanText", "ShownHeading", "ShownSizes"];
            var last = {};
            function tick() {
                var now = performance.now() - t0, r = review(), f = frame(), d = f && buttonIn(f, W.del);
                if (!r || !d) { reject(new Error("the review went while sampled")); return; }
                if (answeredAt === null && (r.CanSave === true || r.CheckFailed === true)) answeredAt = Math.round(now);
                var top = Math.round(d.getBoundingClientRect().top);
                if (lastTop !== null && top !== lastTop) {
                    lastMoveAt = Math.round(now);
                    if (answeredAt !== null) movesAfter++;
                }
                lastTop = top;
                keys.forEach(function (k) {
                    var v = JSON.stringify(r[k] === undefined ? null : r[k]);
                    if (answeredAt !== null && last[k] !== undefined && last[k] !== v) late[k] = (late[k] || 0) + 1;
                    last[k] = v;
                });
                if (answeredAt !== null && now - answeredAt > 2000) { resolve({ answeredAt: answeredAt, lastMoveAt: lastMoveAt, movesAfter: movesAfter, late: late }); return; }
                if (now > 17000) { reject(new Error("the scrub check did not answer in 17 s")); return; }
                requestAnimationFrame(tick);
            }
            requestAnimationFrame(tick);
        });
    }

    async function closed() {
        await B.waitFor(function () { return !review(); }, 15000, "the box's RecordingReview null");
        await B.waitFor(function () { return !frame(); }, 3000, "the review to go");
    }

    var rounds = [];
    try {
        B.deadline(60000 + RUNS * 25000);
        if (review()) throw new Error("a review is open on the box at the start");
        if (engine().HasWaitingRecording === true) throw new Error("a recording waits on the box at the start");
        await settingsShown();
        for (var i = 0; i < RUNS; i++) {
            B.step("round " + (i + 1));
            var a1 = B.asks(["SaveDiagSnapshot_Click"]);
            mine = true;
            try { await pressAt(buttonIn(card(), W.snapshot)); } finally { a1.stop(); }
            await B.waitFor(function () { return a1.got.length > 0; }, 3000, "Save a Snapshot to send its call");
            await B.waitFor(function () { return review() && shows(frame()) && buttonIn(frame(), W.del); }, 15000, "the snapshot's review");
            var fr = frame(), dl0 = buttonIn(fr, W.del), top0 = dl0.getBoundingClientRect().top;
            // The timeline: each frame until 2 s after the check answers,
            // the button's top and the members the review draws from.
            var tl = await timeline();
            var dl = buttonIn(frame(), W.del);
            var rd = {
                answeredAt: tl.answeredAt,
                lastMoveAt: tl.lastMoveAt,
                movesAfter: tl.movesAfter,
                late: tl.late,
                moved: Math.round(dl.getBoundingClientRect().top - top0),
                frameAnew: frame() !== fr,
                buttonAnew: dl !== dl0,
                disabled: dl.disabled === true
            };
            var a2 = B.asks(["Delete_Click"]);
            var seen;
            try { seen = await pressAt(dl); } finally { a2.stop(); }
            rd.under = seen.under;
            rd.onButton = seen.onButton;
            rd.downOn = seen.downOn;
            rd.clickOn = seen.clickOn;
            rd.connected = dl.isConnected;
            await B.sleep(1500);
            rd.sent = a2.got.length;
            rounds.push(rd);
            if (!rd.sent) {
                out.notes.push("round " + (i + 1) + " sent nothing: " + JSON.stringify(rd));
                throw new Error("Delete sent nothing in round " + (i + 1));
            }
            await closed();
            if (engine().HasWaitingRecording === true) throw new Error("a deleted snapshot still waits after round " + (i + 1));
            mine = false;
        }
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            out.notes.push(rounds.length + " rounds: " + JSON.stringify(rounds));
            if (mine) await B.dropRecording(true);
            var s = vm();
            if (s && g0 !== null && s.SelectedSettingsGroup !== g0) M.set(s, "SelectedSettingsGroup", g0);
            if (s && q0 && s.SettingsSearchText !== q0) M.set(s, "SettingsSearchText", q0);
            await B.sleep(1000);
            out.notes.push("clean-up: review " + (review() ? "still open" : "closed") + ", group put back " + (vm().SelectedSettingsGroup === g0));
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    out.records = [];
    return out;
})()
