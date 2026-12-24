// Checks Read Your Recording's Save and Post and the line under it
// (Views/RecordingReviewView.xaml 187-193 at bb59658c8) through the page on
// a box. Start Recording and Stop Recording, pressed with the mouse on the
// Diagnostics card, open the review, as clicks/settings-recorder.js opens it.
// - Save and Post reads PadForge's words 12 px after Save..., at least 40
//   high, and is off exactly while Save... is: both follow CanSave (186 and
//   189).
// - The line under the buttons says that the zip downloads, in the box's
//   words, and names no Explorer. It stands in the secondary text color at
//   13 px, 12 below the buttons and 24 in from each side (192-193).
// - Copy Summary, pressed first, gives the summary's length on the page's
//   clipboard. Save and Post pressed with the mouse sends SaveAndPost_Click
//   once. While the press still counts as the user's, the page then puts a
//   text of that length on its clipboard and opens PadForge's page where
//   reports go (UpdateService.cs 296 and 304) in a new tab with no opener
//   and no referrer, and it gets the zip through one hidden link to /transfer/, served
//   once, in PadForge's order (RecordingReviewModel.cs 383-385). The review
//   closes and nothing waits on Home (399-401).
//
// The run starts with no recording on the box, and one that fails deletes
// its own, so nothing of it stays in the review or on Home.
//
// The script catches the page's clipboard writes, window.open and its
// download links, so the PC's clipboard, browser and folders stay as
// they were. The notes give numbers, booleans and PadForge's words, never
// the box's lines or a file's name.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var RV = "Views/RecordingReviewView.xaml";
    var out = B.result(RV);
    var RSQ = String.fromCharCode(0x2019), ELL = String.fromCharCode(0x2026);
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        diagnostics: "Diagnostics", // 1329
        start: "Start Recording", // 1337
        stopLead: "Stop Recording (", // 1338, Settings_RecordProblem_Stop_Format
        title: "Read Your Recording", // 1373
        copy: "Copy Summary", // 1404
        copied: "Copied", // 1405
        save: "Save" + ELL, // 1406
        post: "Save and Post", // 1407
        line: "Save and Post downloads the zip, copies the summary and opens PadForge" + RSQ
            + "s page where reports go. Paste the summary there and drop the file on it." // 1408, in the box's words
    };
    // UpdateService.ReportPage (UpdateService.cs 296 and 304), in the box's
    // repository (PageOpen.Address).
    var REPORTS = "https://github.com/hifihedgehog/PadForge-Embedded/discussions/new?category=q-a";
    var GROUPS = ["General", "Input", "Hardware", "Data"];
    var events = [];
    var ownExec = document.execCommand, ownAnchor = HTMLAnchorElement.prototype.click, ownOpen = window.open;
    var clip = navigator.clipboard, ownWrite = clip && clip.writeText, ownRead = clip && clip.readText;
    var g0 = null, q0 = null;
    // True from the press that makes a recording until it is gone.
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
    function recordButton() { var c = card(); return c ? qa("button.st-tabular", c)[0] || null : null; }
    function frame() { return q(".shell-dialog-frame.review"); }
    function partRows() { return qa(".rv-part", frame()); }
    function byWords(words) { var f = frame(); return f ? qa("button", f).filter(function (b) { return b.textContent === words; })[0] || null : null; }
    function active() { return navigator.userActivation ? navigator.userActivation.isActive : null; }
    function kinds(from) { return events.slice(from).map(function (e) { return e.kind; }); }

    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // One call of a command, and nothing else asked, while act runs.
    async function oneCall(command, id, what, act) {
        var a = B.asks([command]);
        try { await act(); } finally { a.stop(); }
        await B.waitFor(function () { return a.got.length > 0; }, 3000, what + " to send " + command);
        if (a.got.length !== 1 || a.got[0].id !== id) throw new Error(what + " sent " + a.got.length + " " + command + " calls, or to another object");
    }

    async function settingsShown() {
        if (location.hash !== "#/settings") location.hash = "#/settings";
        await B.waitFor(function () { return vm() && card() && vm(); }, 20000, "the box's Settings and the Diagnostics card");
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
        await B.waitFor(function () { return vm().SelectedSettingsGroup === "Data" && !panel("Data").hidden && shows(recordButton()); }, 8000,
            "the Data group with the recorder's row");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 160000);
        // The page's clipboard writes, opens and download links are caught here.
        document.execCommand = function (cmd) {
            if (String(cmd).toLowerCase() === "copy") {
                events.push({ kind: "copy", length: String(document.getSelection() || "").length, active: active(), at: performance.now() });
                return true;
            }
            return ownExec.apply(document, arguments);
        };
        if (clip) {
            clip.writeText = function (t) {
                events.push({ kind: "copy", length: String(t).length, active: active(), at: performance.now() });
                return Promise.resolve();
            };
            clip.readText = function () { return Promise.resolve(""); };
        }
        window.open = function (url, target, features) {
            events.push({ kind: "open", url: String(url), target: target, features: features, active: active(), at: performance.now() });
            return null;
        };
        HTMLAnchorElement.prototype.click = function () {
            events.push({ kind: "link", href: this.getAttribute("href"), name: this.download, hidden: this.hidden, at: performance.now() });
        };
        await settingsShown();
        if (review()) throw new Error("a review is open as the run starts");
        if (vm().IsProblemRecording === true) throw new Error("a recording runs as the run starts");
        if (engine() && engine().HasWaitingRecording === true) throw new Error("a recording waits as the run starts");

        // -- Start and stop --
        B.step("Start Recording");
        var rb = recordButton();
        if (rb.textContent !== W.start) throw new Error("the record button reads other words than Start Recording");
        mine = true;
        await oneCall("RecordProblem_Click", vm().$id, "Start Recording", function () { return realClick(rb, "Start Recording"); });
        await B.waitFor(function () { return vm().IsProblemRecording === true; }, 8000, "the box's recorder to start");
        await B.waitFor(function () { return recordButton().textContent.indexOf(W.stopLead) === 0; }, 3000, "the button to read Stop Recording");
        await B.sleep(2500);
        B.step("Stop Recording");
        await oneCall("RecordProblem_Click", vm().$id, "Stop Recording", function () { return realClick(recordButton(), "Stop Recording"); });
        var rv = await B.waitFor(review, 15000, "the box's RecordingReview after Stop Recording");
        await B.waitFor(function () { return shows(frame()) && partRows().length === list(review().Parts).length; }, 8000, "the review to show");
        if (frame().getAttribute("aria-label") !== W.title) throw new Error("the review's title differs");

        // -- The button and its line --
        B.step("Save and Post's button and line");
        var post = byWords(W.post), save = byWords(W.save);
        if (!post || !save) throw new Error("Save and Post or Save... is missing");
        var end = post.parentElement;
        if (!end || end.lastElementChild !== post || post.previousElementSibling !== save) throw new Error("Save and Post is not the last button, after Save...");
        // Both follow CanSave while the scrub check answers.
        var sampled = 0, wrong = 0, seenOff = false;
        await B.waitFor(function () {
            var r = review(), p = byWords(W.post), s = byWords(W.save);
            if (!r || !p || !s) return false;
            sampled++;
            if (p.disabled !== s.disabled || p.disabled !== (r.CanSave !== true)) wrong++;
            if (p.disabled) seenOff = true;
            return r.CanSave === true || r.CheckFailed === true;
        }, 20000, "the scrub check to answer");
        if (review().CheckFailed === true) throw new Error("the scrub check found the box's own values in the parts kept");
        if (wrong) throw new Error("Save and Post's state differed from Save... or CanSave in " + wrong + " of " + sampled + " reads");
        post = byWords(W.post); save = byWords(W.save);
        if (post.disabled || save.disabled) throw new Error("Save and Post or Save... is off once Save is allowed");
        var pr = post.getBoundingClientRect(), sr = save.getBoundingClientRect();
        var gap = pr.left - sr.right;
        if (Math.abs(gap - 12) > 1) throw new Error("Save and Post stands " + gap.toFixed(1) + " px after Save..., not 12");
        if (pr.height < 40 - 0.5) throw new Error("Save and Post is " + pr.height.toFixed(1) + " px high, under 40");
        if (Math.abs((pr.top + pr.bottom) / 2 - (sr.top + sr.bottom) / 2) > 1) throw new Error("Save and Post is off Save...'s line");
        var cs = getComputedStyle(post);
        if (cs.paddingLeft !== "18px" || cs.paddingRight !== "18px") throw new Error("Save and Post's side padding reads " + cs.paddingLeft + " and " + cs.paddingRight);
        var line = q(".rv-post-line", frame()), row = q(".rv-buttons", frame());
        if (!shows(line) || line.previousElementSibling !== row) throw new Error("the line on Save and Post is missing, or not right under the buttons");
        if (line.textContent !== W.line) throw new Error("the line on Save and Post reads other words than PadForge's");
        var ls = getComputedStyle(line);
        if (ls.fontSize !== "13px" || ls.marginTop !== "12px" || ls.marginLeft !== "24px" || ls.marginRight !== "24px")
            throw new Error("the line reads " + ls.fontSize + " with margins " + ls.marginTop + " " + ls.marginLeft + " " + ls.marginRight);
        var probe = document.createElement("span");
        probe.style.color = "var(--TextFillColorSecondaryBrush)";
        frame().appendChild(probe);
        var secondary = getComputedStyle(probe).color;
        probe.remove();
        if (ls.color !== secondary) throw new Error("the line's color is not the secondary text color");
        var fr = frame().getBoundingClientRect(), lr = line.getBoundingClientRect(), rr = row.getBoundingClientRect();
        if (Math.abs(lr.top - rr.bottom - 12) > 1) throw new Error("the line stands " + (lr.top - rr.bottom).toFixed(1) + " px under the buttons, not 12");
        if (lr.right > fr.right - 24 + 1 || lr.left < fr.left + 24 - 1) throw new Error("the line runs past the frame's 24 px sides");
        var lines = Math.round(lr.height / parseFloat(ls.lineHeight || "0") || 0);
        out.notes.push("Save and Post read PadForge's words 12 px after Save..., " + Math.round(pr.height) + " px high, and matched Save... and CanSave in all "
            + sampled + " reads" + (seenOff ? ", off while the scrub check ran" : "") + ". The line under it read the box's words at 13 px in the secondary color"
            + (lines > 0 ? ", taking " + lines + (lines === 1 ? " line" : " lines") : ""));

        // -- Copy Summary, for the summary's length --
        B.step("Copy Summary");
        var n0 = events.length;
        await oneCall("CopySummary_Click", rv.$id, "Copy Summary", function () { return realClick(q('button[aria-label="' + W.copy + '"]', frame()), "Copy Summary"); });
        await B.waitFor(function () { return events.length > n0 && review().CopyWords === W.copied; }, 5000, "the summary on the clipboard and Copied");
        var c0 = events.slice(n0);
        if (c0.length !== 1 || c0[0].kind !== "copy" || !(c0[0].length > 0)) throw new Error("Copy Summary gave " + kinds(n0).join(",") + ", not one copy");
        var summary = c0[0].length;

        // -- Save and Post --
        B.step("Save and Post");
        // While the save runs CanSave is false (RecordingReviewModel.cs
        // 364-365), and both buttons go off together, read after each change
        // of either one's disabled until the review goes.
        var busyReads = 0, busyWrong = 0, busyOff = 0;
        var watch = new MutationObserver(function () {
            var r = review(), p = byWords(W.post), s = byWords(W.save);
            if (!r || !p || !s) return;
            busyReads++;
            if (p.disabled !== s.disabled || p.disabled !== (r.CanSave !== true)) busyWrong++;
            if (p.disabled) busyOff++;
        });
        watch.observe(frame(), { subtree: true, attributes: true, attributeFilter: ["disabled"] });
        var n1 = events.length, t0 = performance.now();
        await oneCall("SaveAndPost_Click", rv.$id, "Save and Post", function () { return realClick(byWords(W.post), "Save and Post"); });
        await B.waitFor(function () { return events.slice(n1).some(function (e) { return e.kind === "link"; }); }, 30000, "the box's file");
        await B.sleep(500);
        var got = events.slice(n1);
        if (got.map(function (e) { return e.kind; }).join(",") !== "copy,open,link")
            throw new Error("Save and Post gave " + kinds(n1).join(",") + ", not a copy, an open and a link in that order");
        var copy = got[0], open = got[1], link = got[2];
        if (copy.length !== summary) throw new Error("Save and Post copied " + copy.length + " characters, Copy Summary " + summary);
        if (copy.active !== true) throw new Error("the copy came " + Math.round(copy.at - t0) + " ms after the press, when it no longer counted as the user's");
        if (open.url !== REPORTS) throw new Error("Save and Post opened another address than PadForge's page where reports go");
        if (open.target !== "_blank" || open.features !== "noopener,noreferrer") throw new Error("the tab opened with an opener or a referrer, or in this one");
        if (open.active !== true) throw new Error("the open came " + Math.round(open.at - t0) + " ms after the press, when it no longer counted as the user's");
        if (!link.hidden || !/^\/transfer\/[0-9a-f]{32}$/.test(link.href)) throw new Error("the link is shown, or does not point at a transfer");
        if (!/\.zip$/i.test(link.name)) throw new Error("the file's name does not end in .zip");
        var res = await fetch(link.href, { cache: "no-store" });
        if (res.status !== 200) throw new Error("the file's fetch answered " + res.status);
        var bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes.length < 22 || bytes[0] !== 0x50 || bytes[1] !== 0x4B) throw new Error("the file is not a zip");
        var again = await fetch(link.href, { cache: "no-store" });
        if (again.status !== 404) throw new Error("a second fetch answered " + again.status);
        await B.waitFor(function () { return !review(); }, 15000, "the box's RecordingReview null after Save and Post");
        mine = false;
        await B.waitFor(function () { return !frame(); }, 3000, "the review to go after Save and Post");
        watch.disconnect();
        if (busyWrong) throw new Error("during the save Save and Post's state differed from Save... or CanSave in " + busyWrong + " of " + busyReads + " reads");
        if (!busyOff) throw new Error("Save and Post was never seen off while the save ran");
        var f = await B.fresh();
        if (f.get(main().$id, "RecordingReview") !== null) throw new Error("a fresh connection reads a review after Save and Post");
        await B.waitFor(function () { return engine().HasWaitingRecording !== true; }, 8000, "the saved recording to leave Home");
        out.notes.push("Save and Post copied the summary's " + summary + " characters at " + Math.round(copy.at - t0) + " ms, opened PadForge's page where reports go at "
            + Math.round(open.at - t0) + " ms with the press still the user's, handed the page a zip of " + bytes.length + " bytes at "
            + Math.round(link.at - t0) + " ms, served once, closed the review and left nothing waiting. While the save ran both buttons were off together in "
            + busyOff + " of " + busyReads + " reads, as CanSave was");
        out.records.push({ file: RV, line: 187, check: "Save and Post reads PadForge's words 12 px after Save..., 40 high with 18 at each side, and is off exactly while Save... is. Pressed with the mouse it sends SaveAndPost_Click once. While the press counts as the user's, the page puts the summary on its clipboard, the same length Copy Summary gives, then opens PadForge's page where reports go in a new tab with no opener and no referrer, then gets the recording as a zip through one hidden link to /transfer/, served once. The review closes and nothing waits on Home. The line under the buttons (192), the box's Review_SaveAndPost_Line, says that the zip downloads and reads at 13 px in the secondary text color, 12 under the buttons and 24 in from each side" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        document.execCommand = ownExec;
        HTMLAnchorElement.prototype.click = ownAnchor;
        window.open = ownOpen;
        if (clip) { clip.writeText = ownWrite; clip.readText = ownRead; }
        try {
            var s = vm();
            if (s && g0 !== null && s.SelectedSettingsGroup !== g0) M.set(s, "SelectedSettingsGroup", g0);
            if (s && q0) M.set(s, "SettingsSearchText", q0);
            if (mine) await B.dropRecording(true);
        } catch (e2) {
            out.ok = false;
            out.error = (out.error ? out.error + ", and " : "") + "clean-up: " + String(e2 && e2.message || e2);
        }
    }
    return out;
})()
