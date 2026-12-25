// Checks the Diagnostics card's recorder rows (Views/SettingsPage.xaml
// 1916-2109 at bb59658c8), Read Your Recording (Views/RecordingReviewView.xaml,
// MainWindow.xaml 475-482) and Home's waiting recording
// (Views/RecordingWaitingCard.xaml) through the page on a box. The box's
// window counts as in front, so a stop the page asks for is the user's and
// the review opens (MainWindow.ProblemRecording.cs 146 and 159, and
// model/Recorder.cs).
//
// Phase 1, the default:
// - Start Recording pressed with the mouse starts the box's recorder: the
//   button reads Stop Recording with the time the box gives, which moves.
// - Pressed again, it stops, and Read Your Recording opens with the focus
//   on the first part's switch. Each part's row shows its name and size,
//   the part shown is raised, and its lines come from the box as the list
//   shows them, read again in the middle of a long part.
// - Another part's name pressed with the mouse shows that part.
// - A part's switch turned off reads left out, and on again its size.
// - Copy Summary puts the summary on the page's clipboard, which the
//   script catches, and reads Copied.
// - Search opened over the review gives its place back as it closes.
// - Escape asks the box to close the review, which closes, and the
//   recording waits on Home, where the band shows the box's line while
//   the box lists a controller.
// Phase 1 starts with no recording waiting on the box, so phase 1's is
// the only one when phase 2 starts. A phase that fails deletes the
// recording it finds or makes. With { "wheel": true } a box that lists no
// controller gets one holding the test wheel, so Home shows the band.
// Phase 2, with { "phase": 2 } in --set, after phase 1:
// - Review on Home's band opens the waiting recording. Save hands the
//   file to the page as a zip once, and the review closes with the file
//   gone from Home.
// - Save a Snapshot opens the review of a snapshot, which stays as the
//   sidebar opens other pages. Its Delete closes it with nothing left
//   waiting.
// - Keep the Last 60 Seconds turned on shows Save the Last 60 Seconds,
//   which opens the review. Its X closes it, the band's Delete then
//   deletes it, and the switch goes back off.
//
// The script catches the page's clipboard writes and its download links,
// so the PC's clipboard and folders stay as they were. The notes give
// numbers, booleans and PadForge's words, never the box's lines or a
// file's name. Restore the board's settings after the run.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/SettingsPage.xaml");
    var Kit = window.BoxPadKit;
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        diagnostics: "Diagnostics", // 1329
        snapshot: "Save a Snapshot\u2026", // 1333
        start: "Start Recording", // 1337
        stopLead: "Stop Recording (", // 1338, Settings_RecordProblem_Stop_Format
        saveLast: "Save the Last 60 Seconds", // 1353
        keepLast: "Keep the Last 60 Seconds", // 1351
        hideTyped: "Write Typed Letters and Numbers as One Key", // 1354
        whatToRecord: "What to Record", // 1360
        timing: "Timing", // 1369
        notRecorded: "not recorded", // 1392
        title: "Read Your Recording", // 1373
        leftOut: "left out", // 1391
        del: "Delete", // 1403
        copy: "Copy Summary", // 1404
        copied: "Copied", // 1405
        save: "Save\u2026", // 1406
        review: "Review" // 1420
    };
    var GROUPS = ["General", "Input", "Hardware", "Data"];
    var RV = "Views/RecordingReviewView.xaml", CARD = "Views/RecordingWaitingCard.xaml";
    // A line's height in the part shown (shell.js, REVIEW_LINE).
    var LINE = 13 * 1.33 + 2;
    var phase = args.phase === 2 ? 2 : 1;
    var copies = [], links = [];
    var ownExec = document.execCommand, ownAnchor = HTMLAnchorElement.prototype.click;
    var clip = navigator.clipboard, ownWrite = clip && clip.writeText, ownRead = clip && clip.readText;
    var g0 = null, q0 = null, typed0 = null, keep0 = null;
    // True from the press that makes a recording until it is gone. Phase 1
    // leaves its own for phase 2.
    var mine = false;

    function list(v) { return Array.isArray(v) ? v : []; }
    // A check added to the record of a unit the run already proved, or a
    // record of its own.
    function proved(file, line, check) {
        var r = out.records.filter(function (x) { return x.file === file && x.line === line; })[0];
        if (r) r.check += ", and " + check;
        else out.records.push({ file: file, line: line, check: check });
    }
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
    function recordButton() {
        var c = card();
        return c ? qa("button.st-tabular", c)[0] || null : null;
    }
    function more() { var c = card(); return c && q(".more-row.st-more", c); }
    async function moreOpen() {
        if (more().classList.contains("expanded")) return;
        B.click(q(".fold-head", more()), "the Diagnostics card's More");
        await B.waitFor(function () { return more().classList.contains("expanded"); }, 3000, "More to open");
    }
    function moreSwitch(words) { return q('input[aria-label="' + words + '"]', more()); }
    function frame() { return q(".shell-dialog-frame.review"); }
    function partRows() { return qa(".rv-part", frame()); }
    function linesDrawn() { return qa(".rv-line", frame()); }
    function sizer() { return q(".rv-lines-size", frame()); }
    function scroller() { return q(".rv-lines", frame()); }
    function band() { return q(".home-waiting"); }
    // Home keeps the band's elements when only its words change, and puts new
    // ones in when its parts do (pages/home.js, part). A press across that
    // falls on a button that is gone by the release, so the band is pressed
    // once it shows the box's line and has stood 300 ms. Gives how many times Home drew it
    // again after it first showed.
    async function bandSteady() {
        var el = await B.waitFor(function () {
            var b = band(), words = engine().WaitingRecordingText;
            return shows(b) && words && q(".home-offer-line", b).textContent === String(words) && b;
        }, 8000, "Home's waiting band with the box's line");
        var drawn = 0, still = 0;
        while (still < 15) {
            await B.sleep(20);
            if (band() === el) { still++; continue; }
            drawn++; still = 0;
            el = await B.waitFor(function () { var b = band(); return shows(b) && b; }, 3000, "the band drawn again");
            if (drawn > 20) throw new Error("Home drew the band again more than 20 times");
        }
        return drawn;
    }
    function slots() { var r = M.root(); return list(r && r.Live && r.Live.Slots).filter(Boolean).length; }

    // The last press: what lay under the pointer, where the page's click
    // landed and whether the page's socket was up, for a press that sends
    // nothing.
    var lastPress = null;
    function nameOf(n) {
        if (!n) return "none";
        var c = n.className && typeof n.className === "string" ? n.className.trim().split(/\s+/)[0] : "";
        return n.tagName.toLowerCase() + (c ? "." + c : "");
    }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        var p = lastPress = { what: what, clickOn: null };
        var onClick = function (e) { p.clickOn = nameOf(e.target) + (e.target === el || el.contains(e.target) ? " (the button)" : ""); };
        document.addEventListener("click", onClick, true);
        try {
            await B.mouse("mouseMoved", x, y, 0);
            var at = document.elementFromPoint(x, y);
            p.under = nameOf(at) + (at && (at === el || el.contains(at)) ? " (the button)" : "");
            p.disabled = el.disabled === true;
            p.link = !!(window.BoxShell && window.BoxShell.link);
            await B.mouse("mousePressed", x, y, 1);
            await B.mouse("mouseReleased", x, y, 0);
            await B.sleep(50);
        } finally {
            document.removeEventListener("click", onClick, true);
        }
    }
    async function key(target, name, more) {
        var o = Object.assign({ key: name, code: name, bubbles: true, cancelable: true, composed: true }, more);
        var down = new KeyboardEvent("keydown", o);
        target.dispatchEvent(down);
        target.dispatchEvent(new KeyboardEvent("keyup", o));
        await B.sleep(0);
        return down.defaultPrevented;
    }
    // One call of a command, and nothing else asked, while act runs.
    async function oneCall(command, id, what, act) {
        var a = B.asks([command]);
        try { await act(); } finally { a.stop(); }
        try {
            await B.waitFor(function () { return a.got.length > 0; }, 3000, what + " to send " + command);
        } catch (e) {
            throw new Error(String(e && e.message || e) + ", the last press " + JSON.stringify(lastPress));
        }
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

    // The review open on the page as the box holds it: the frame, its
    // title, a row for each part and the focus on the first part's switch.
    async function reviewOpened(what) {
        var r = await B.waitFor(review, 15000, "the box's RecordingReview after " + what);
        await B.waitFor(function () { return shows(frame()) && partRows().length === list(review().Parts).length; }, 8000,
            "the review to show after " + what);
        var f = frame();
        if (f.getAttribute("aria-label") !== W.title || q(".rv-title", f).textContent !== W.title) throw new Error("the review's title differs after " + what);
        var first = partRows()[0], input = first && q("input", first);
        if (!input || document.activeElement !== input) throw new Error("the first part's switch does not hold the focus after " + what);
        var span = q(".rv-span", f);
        if (span.textContent !== String(r.SpanText || "")) throw new Error("the review's span differs from the box's SpanText after " + what);
        return r;
    }
    async function reviewClosed(what) {
        await B.waitFor(function () { return !review(); }, 15000, "the box's RecordingReview null after " + what);
        await B.waitFor(function () { return !frame(); }, 3000, "the review to go after " + what);
        var f = await B.fresh();
        if (f.get(main().$id, "RecordingReview") !== null) throw new Error("a fresh connection reads a review after " + what);
    }
    // The part shown and its lines: the raised row, the heading and sizes
    // the box gives, and lines drawn where the list shows them.
    // A part of LONG lines, whose lines the script answers in the box's
    // place: the page's line requests for the review stop at the socket's
    // send, and the answers come in through the socket's own handler. The
    // list keeps its height under 15 million pixels (shell.js, REVIEW_MOST)
    // and scrolls by lines: 3 a wheel notch, End to the last line, the
    // bar's middle to the middle line and Home to the first.
    var LONG = 3000000, MOST = 15e6;
    async function longPart(rv) {
        var ownSend = WebSocket.prototype.send, shown = rv.Shown.$id;
        function answer(sock, from, count) {
            var ls = [];
            for (var i = from; i < Math.min(LONG, from + count); i++) ls.push(["line " + i, ""]);
            sock.onmessage({ data: JSON.stringify({ op: "lines", id: rv.$id, shown: shown, total: LONG, from: from, lines: ls }) });
        }
        WebSocket.prototype.send = function (data) {
            var m = null;
            try { m = JSON.parse(data); } catch (e) { }
            if (m && m.op === "invoke" && m.command === "ShownLines_Read" && m.id === rv.$id) {
                var sock = this, a = m.arg || {};
                setTimeout(function () { answer(sock, a.From | 0, a.Count | 0); }, 0);
                return;
            }
            return ownSend.apply(this, arguments);
        };
        // Where a row stands, measured on the screen: a style's top past a
        // million pixels reads back with six figures ("1.49996e+07px").
        function topLine() {
            var top = scroller().getBoundingClientRect().top;
            var row = linesDrawn().filter(function (l) { return Math.abs(l.getBoundingClientRect().top - top) < 0.5; })[0];
            return row ? q(".rv-line-text", row).textContent : null;
        }
        function press(name) {
            scroller().dispatchEvent(new KeyboardEvent("keydown", { key: name, code: name, bubbles: true, cancelable: true }));
        }
        try {
            M.invoke(rv, "ShownLines_Read", { From: 0, Count: 200 });
            await B.waitFor(function () { return topLine() === "line 0" && parseFloat(sizer().style.height) > 1e6; }, 5000, "the long part's first lines");
            var height = parseFloat(sizer().style.height);
            if (height > MOST || scroller().scrollHeight > MOST + 1) throw new Error("the long part's list is " + height + " pixels high");
            scroller().dispatchEvent(new WheelEvent("wheel", { deltaY: 100, deltaMode: 0, bubbles: true, cancelable: true }));
            await B.waitFor(function () { return topLine() === "line 3"; }, 3000, "a wheel notch to move the list 3 lines");
            press("End");
            await B.waitFor(function () {
                var sc = scroller(), last = linesDrawn().filter(function (l) { return q(".rv-line-text", l).textContent === "line " + (LONG - 1); })[0];
                return last && last.getBoundingClientRect().bottom <= sc.getBoundingClientRect().top + sc.clientHeight + 0.5;
            }, 5000, "End to show the long part's last line");
            var sc = scroller(), room = sc.scrollHeight - sc.clientHeight, fit = Math.floor(sc.clientHeight / LINE), mid = Math.round((LONG - fit) / 2);
            sc.scrollTop = room / 2;
            await B.waitFor(function () {
                var top = topLine();
                return top !== null && Math.abs(parseInt(top.slice(5), 10) - mid) <= 2;
            }, 5000, "the bar's middle to show the long part's middle line");
            press("Home");
            await B.waitFor(function () { return topLine() === "line 0"; }, 3000, "Home to show the long part's first line");
        } finally {
            WebSocket.prototype.send = ownSend;
        }
        // The part's own lines again, from the box, once any answer the
        // script still owed has come.
        await B.sleep(50);
        M.invoke(rv, "ShownLines_Read", { From: 0, Count: 200 });
        await B.waitFor(function () { return parseFloat(sizer().style.height) < 1e6; }, 5000, "the part's own lines again");
    }

    async function partShown(what) {
        var r = review(), shown = r.Shown;
        if (!shown) throw new Error("the box shows no part " + what);
        var rows = list(r.Parts), at = rows.indexOf(shown);
        var raised = partRows().map(function (el) { return el.classList.contains("selected"); });
        if (raised.filter(Boolean).length !== 1 || !raised[at]) throw new Error("the raised row is not the part the box shows " + what);
        var f = frame();
        if (q(".rv-heading", f).textContent !== String(r.ShownHeading || "")) throw new Error("the heading differs from the box's ShownHeading " + what);
        if (q(".rv-partsizes", f).textContent !== String(r.ShownSizes || "")) throw new Error("the sizes differ from the box's ShownSizes " + what);
        if (shows(q(".rv-empty", f)) !== (r.ShownEmpty === true)) throw new Error("the empty line's state differs from the box's ShownEmpty " + what);
        if (r.ShownEmpty === true) {
            await B.sleep(600);
            if (linesDrawn().length) throw new Error("an empty part drew lines " + what);
            return 0;
        }
        await B.waitFor(function () { return linesDrawn().length > 0; }, 8000, "the part's lines " + what);
        var total = Math.round(parseFloat(sizer().style.height) / LINE);
        var sc = scroller(), want = Math.min(total, Math.ceil(sc.clientHeight / LINE) + 1);
        if (linesDrawn().length < Math.min(total, want - 1)) throw new Error(linesDrawn().length + " lines drawn of the " + want + " the list shows " + what);
        return total;
    }

    try {
        if (!B || !M || !Kit) throw new Error("the kit, the page's kit or the page's model is missing");
        B.deadline(args.limitMs || 280000);
        // The page's clipboard writes and download links are caught here.
        document.execCommand = function (cmd) {
            if (String(cmd).toLowerCase() === "copy") { copies.push(String(document.getSelection() || "").length); return true; }
            return ownExec.apply(document, arguments);
        };
        if (clip) {
            clip.writeText = function (t) { copies.push(String(t).length); return Promise.resolve(); };
            clip.readText = function () { return Promise.resolve(""); };
        }
        HTMLAnchorElement.prototype.click = function () {
            links.push({ href: this.getAttribute("href"), name: this.download, hidden: this.hidden });
        };
        await settingsShown();
        if (review()) throw new Error("a review is open as the run starts");
        if (vm().IsProblemRecording === true) throw new Error("a recording runs as the run starts");
        if (phase === 1 && engine().HasWaitingRecording === true) throw new Error("a recording waits as the run starts");
        // With { "wheel": true } in --set, a box that lists no controller
        // gets one holding the test wheel (tools/linux-probe/uinput-wheel.c on
        // the box), so Home shows the band.
        if (args.wheel && slots() === 0) {
            var wheels = list(M.root().Devices && M.root().Devices.Devices).filter(function (r) {
                return r && r.IsOnline === true && r.IsHiddenFromList !== true && r.ProductName === "PadForge Test Wheel";
            });
            if (wheels.length !== 1) throw new Error(wheels.length + " connected rows carry the test wheel's name, not 1");
            M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(wheels[0].InstanceGuid) });
            await B.waitFor(function () { return slots() > 0; }, 10000, "the controller holding the test wheel");
            out.notes.push("made a controller holding the test wheel");
        }

        if (phase === 1) {
            // -- What to Record, and Write Typed Letters and Numbers as One Key --
            B.step("What to Record");
            await moreOpen();
            if (vm().RecordTiming !== true || !moreSwitch(W.timing) || moreSwitch(W.timing).checked !== true) throw new Error("Timing is not on as the run starts");
            await realClick(moreSwitch(W.timing).closest("label"), "Timing's switch");
            await B.waitFor(function () { return vm().RecordTiming === false && moreSwitch(W.timing).checked === false; }, 5000, "the box's RecordTiming to turn false");
            typed0 = vm().ProblemRecordingHideTypedKeys === true;
            await realClick(moreSwitch(W.hideTyped).closest("label"), W.hideTyped);
            await B.waitFor(function () { return vm().ProblemRecordingHideTypedKeys === !typed0 && moreSwitch(W.hideTyped).checked === !typed0; }, 5000,
                "the box's ProblemRecordingHideTypedKeys to turn");
            if (typed0) {
                await realClick(moreSwitch(W.hideTyped).closest("label"), W.hideTyped);
                await B.waitFor(function () { return vm().ProblemRecordingHideTypedKeys === true; }, 5000, "the box's ProblemRecordingHideTypedKeys back to true");
            }
            await realClick(q('button[data-setting-label="' + W.hideTyped + '"]', more()), "the typed keys' reset");
            await B.waitFor(function () { return vm().ProblemRecordingHideTypedKeys === false && moreSwitch(W.hideTyped).checked === false; }, 5000,
                "the reset to set ProblemRecordingHideTypedKeys false");
            var ft = await B.fresh();
            if (ft.get(vm().$id, "ProblemRecordingHideTypedKeys") !== false || ft.get(vm().$id, "RecordTiming") !== false)
                throw new Error("a fresh connection reads other values for the typed keys or Timing");
            out.records.push({ line: 2092, check: "the switch Write Typed Letters and Numbers as One Key, pressed with the mouse, turns the box's ProblemRecordingHideTypedKeys, and its reset sends ResetSettingCommand: false, read on a fresh connection" });

            // -- Start and stop --
            B.step("Start Recording");
            var rb = recordButton();
            if (rb.textContent !== W.start) throw new Error("the record button reads other words than Start Recording");
            if (!shows(buttonIn(card(), W.snapshot))) throw new Error("no Save a Snapshot button");
            if (!more()) throw new Error("no More row on the Diagnostics card");
            mine = true;
            await oneCall("RecordProblem_Click", vm().$id, "Start Recording", function () { return realClick(rb, "Start Recording"); });
            await B.waitFor(function () { return vm().IsProblemRecording === true; }, 8000, "the box's recorder to start");
            await B.waitFor(function () { return recordButton().textContent.indexOf(W.stopLead) === 0; }, 3000, "the button to read Stop Recording");
            var e1 = vm().ProblemRecordingElapsed;
            if (recordButton().textContent !== W.stopLead + e1 + ")") throw new Error("the button's time differs from the box's ProblemRecordingElapsed");
            await B.waitFor(function () { return vm().ProblemRecordingElapsed !== e1; }, 4000, "the recording's time to move");
            if (recordButton().textContent !== W.stopLead + vm().ProblemRecordingElapsed + ")") throw new Error("the button kept an old time");
            out.notes.push("Start Recording started the box's recorder, and the button read Stop Recording with the box's moving time");
            await B.waitFor(function () { return vm().CanChooseRecordingParts === false && moreSwitch(W.timing).disabled === true; }, 3000,
                "the part switches to be disabled while the recording runs");
            await B.sleep(2500);

            // The press lasts until the button's time has moved, since a
            // press as the time moves has to count too.
            B.step("Stop Recording");
            await oneCall("RecordProblem_Click", vm().$id, "Stop Recording", async function () {
                var sb = recordButton(), before = sb.textContent;
                B.reachable(sb, "Stop Recording");
                var sr = sb.getBoundingClientRect(), sx = sr.left + sr.width / 2, sy = sr.top + sr.height / 2;
                await B.mouse("mouseMoved", sx, sy, 0);
                await B.mouse("mousePressed", sx, sy, 1);
                try {
                    await B.waitFor(function () { return recordButton().textContent !== before; }, 4000, "the button's time to move while it is pressed");
                } finally { await B.mouse("mouseReleased", sx, sy, 0); }
            });
            var rv = await reviewOpened("Stop Recording");
            if (vm().IsProblemRecording !== false || recordButton().textContent !== W.start) throw new Error("the row did not go back to Start Recording");
            var parts = list(rv.Parts);
            partRows().forEach(function (el, i) {
                if (q(".rv-show-name", el).textContent !== String(parts[i].Name || "")) throw new Error("part " + i + "'s name differs from the box's");
                if (q(".rv-show-size", el).textContent !== String(parts[i].SizeText || "")) throw new Error("part " + i + "'s size differs from the box's");
                if (q(".rv-show", el).getAttribute("aria-label") !== String(parts[i].ShowName || "")) throw new Error("part " + i + "'s button is not named by its Show words");
                var inp = q("input", el);
                if (inp.checked !== (parts[i].Keep === true) || inp.disabled !== (parts[i].IsRecorded === false)) throw new Error("part " + i + "'s switch differs from the box's Keep or IsRecorded");
            });
            var recorded = parts.filter(function (p) { return p.IsRecorded === true; }).length;
            var tp = parts.filter(function (p) { return p.Name === W.timing; })[0], ti = parts.indexOf(tp);
            if (!tp || tp.IsRecorded !== false || tp.SizeText !== W.notRecorded) throw new Error("the review does not show Timing as not recorded");
            if (q(".rv-show-size", partRows()[ti]).textContent !== W.notRecorded || q("input", partRows()[ti]).disabled !== true)
                throw new Error("Timing's row does not read not recorded with its switch disabled");
            var t1 = await partShown("as the review opens");
            out.notes.push("the review opened with " + parts.length + " parts, " + recorded + " recorded, the focus on the first part's switch, and part "
                + parts.indexOf(rv.Shown) + " shown with " + t1 + " lines");
            var fr = frame();
            if (q(".rv-sizes", fr).textContent !== String(rv.SizesText || "")) throw new Error("the sizes line differs from the box's SizesText");
            await B.waitFor(function () { return q(".rv-scrub", frame()).textContent === String(review().ScrubText || ""); }, 3000, "the scrub line to read the box's ScrubText");
            if (q(".rv-scrub", fr).classList.contains("failed") !== (review().CheckFailed === true)) throw new Error("the scrub line's color differs from the box's CheckFailed");
            out.records.push({ file: RV, line: 34, check: "each part's row shows the box's Name and SizeText, its button named by ShowName, and the raised row is the part the box shows" });
            out.notes.push("the sizes line read the box's SizesText, and the scrub line its ScrubText, in the danger color while CheckFailed");
            out.records.push({ file: RV, line: 132, check: "the part shown's heading, sizes and empty line read the box's ShownHeading, ShownSizes and ShownEmpty" });

            // -- A long part read in its middle --
            var withLines = null;
            for (var i = 0; i < parts.length && !withLines; i++) {
                if (parts[i] === rv.Shown || parts[i].IsRecorded !== true) continue;
                withLines = parts[i];
            }
            if (withLines) {
                B.step("another part");
                var rowEl = partRows()[parts.indexOf(withLines)];
                await oneCall("ShowPart_Click", withLines.$id, "a part's name", function () { return realClick(q(".rv-show", rowEl), "a part's name"); });
                await B.waitFor(function () { return review().Shown === withLines; }, 5000, "the box to show the part pressed");
                var t2 = await partShown("after a part's name was pressed");
                out.notes.push("another part's name showed that part with " + t2 + " lines");
                proved(RV, 34, "a part's name pressed with the mouse sends ShowPart_Click on its row once, and the box shows that part");
                proved(RV, 132, "the list draws the part's lines that it shows, read from the box with ShownLines_Read");
                B.step("a long part");
                await longPart(review());
                out.notes.push("a part of " + LONG + " lines, answered by the script in the box's place, kept the list under " + MOST +
                    " pixels and scrolled by lines: 3 a wheel notch, End to its last line, the bar's middle to its middle line and Home to its first");
            }

            // -- A part's switch --
            var flip = null;
            for (var k = 1; k < parts.length && !flip; k++) if (parts[k].IsRecorded === true && parts[k].Keep === true) flip = parts[k];
            if (flip) {
                B.step("a part's switch");
                var fl = partRows()[parts.indexOf(flip)], sw = q("label.switch-check-box", fl);
                await realClick(sw, "a part's switch");
                await B.waitFor(function () { return flip.Keep === false && flip.SizeText === W.leftOut; }, 5000, "the part to be left out");
                if (q(".rv-show-size", fl).textContent !== W.leftOut) throw new Error("the row does not read left out");
                await realClick(sw, "a part's switch again");
                await B.waitFor(function () { return flip.Keep === true && flip.SizeText !== W.leftOut; }, 5000, "the part to be kept again");
                if (q(".rv-show-size", fl).textContent !== flip.SizeText) throw new Error("the row does not read the part's size again");
                await B.waitFor(function () { return review().CanSave === true || review().CheckFailed === true; }, 15000, "the scrub check to answer");
                out.notes.push("a part's switch left it out and kept it again, and the scrub check answered with Save " + (review().CanSave === true ? "on" : "off"));
                out.records.push({ file: RV, line: 30, check: "a part's switch reads the box's Keep, off while not recorded, and turned off with the mouse reads left out, then on again its size" });
            }

            // -- Copy Summary --
            B.step("Copy Summary");
            var cb = buttonIn(frame(), W.copy);
            if (!cb) throw new Error("no Copy Summary");
            await oneCall("CopySummary_Click", review().$id, "Copy Summary", function () { return realClick(cb, "Copy Summary"); });
            await B.waitFor(function () { return copies.length > 0 && review().CopyWords === W.copied; }, 5000, "the summary on the clipboard and Copied");
            if (copies.length !== 1 || !(copies[0] > 0)) throw new Error(copies.length + " clipboard writes, or an empty one");
            if (cb.textContent !== W.copied || cb.getAttribute("aria-label") !== W.copy) throw new Error("Copy Summary does not read Copied under its own name");
            out.notes.push("Copy Summary put " + copies[0] + " characters on the page's clipboard and read Copied");
            out.records.push({ file: RV, line: 180, check: "Copy Summary sends CopySummary_Click once, the page puts the box's summary on its clipboard and the button reads Copied under the name Copy Summary" });

            // -- Search over the review --
            // The box holds the review until it is closed, and Home does not
            // offer the recording meanwhile, so the page has to keep it.
            B.step("Search over the review");
            await key(document.activeElement || document.body, "k", { ctrlKey: true });
            await B.waitFor(function () { return q(".shell-dialog-frame.search") && !frame(); }, 5000, "Search in the review's place");
            await key(document.activeElement, "Escape");
            await reviewOpened("Search closed");
            out.notes.push("the review came back as Search over it closed");
            out.records.push({ file: RV, line: 25, check: "the review the box holds shows again as Search that took its place closes" });

            // -- Escape, and Home --
            B.step("Escape");
            var rid = review().$id;
            await oneCall("Close_Click", rid, "Escape", function () { return key(document.activeElement || document.body, "Escape"); });
            await reviewClosed("Escape");
            if (document.activeElement !== recordButton()) throw new Error("the focus did not go back to the record button");
            var e = engine();
            await B.waitFor(function () { return engine().HasWaitingRecording === true; }, 8000, "the recording to wait on Home");
            out.notes.push("Escape closed the review through the box, the focus went back to the record button and the recording waits");
            out.records.push({ line: 1923, check: "Start Recording pressed with the mouse sends RecordProblem_Click once, the box's IsProblemRecording turns true and the button reads Stop Recording with ProblemRecordingElapsed as it moves. Stop Recording sends RecordProblem_Click again: the recorder stops and Read Your Recording opens on the box and in the page's dialog frame, titled, with the focus on the first part's switch. Escape sends Close_Click, the box's review closes, the page's dialog goes with it and the focus goes back to the record button" });
            if (slots()) {
                location.hash = "#/home";
                await B.waitFor(function () { return shows(band()); }, 8000, "Home's waiting band");
                var bl = q(".home-offer-line", band());
                if (bl.textContent !== String(engine().WaitingRecordingText || "")) throw new Error("the band's line differs from the box's WaitingRecordingText");
                if (!buttonIn(band(), W.review) || !buttonIn(band(), W.del)) throw new Error("the band lacks Review or Delete");
                out.notes.push("Home shows the waiting band with the box's line, Review and Delete");
                out.records.push({ file: CARD, line: 25, check: "a recording waiting shows Home's band with the box's WaitingRecordingText, Review and Delete" });
            } else out.notes.push("the box lists no controller, so Home shows its first run and no band, as HomeContent holds the band");

            B.step("What to Record's reset");
            await settingsShown();
            await moreOpen();
            await realClick(q('button[data-setting-label="' + W.whatToRecord + '"]', more()), "What to Record's reset");
            await B.waitFor(function () { return vm().RecordTiming === true && moreSwitch(W.timing).checked === true; }, 5000, "the reset to turn Timing on");
            var fp = await B.fresh();
            if (fp.get(vm().$id, "RecordTiming") !== true) throw new Error("a fresh connection reads Timing off after the reset");
            out.records.push({ line: 2002, check: "Timing's switch, pressed with the mouse, sets the box's RecordTiming false. While the recording runs CanChooseRecordingParts is false and the switches are disabled, the review shows Timing not recorded with its switch disabled, and What to Record's reset sends ResetSettingCommand ProblemRecordingLeaveOut: Timing on, read on a fresh connection" });
        } else {
            // -- Phase 2: Review and Save --
            if (engine().HasWaitingRecording !== true) throw new Error("no recording waits: run phase 1 first");
            mine = true;
            B.step("Review");
            if (slots()) {
                location.hash = "#/home";
                var drawnR = await bandSteady();
                if (drawnR) out.notes.push("Home drew the band again " + drawnR + " times after it first showed, before its Review");
                await oneCall("RecordingReview_Click", engine().$id, "the band's Review", function () { return realClick(buttonIn(band(), W.review), "the band's Review"); });
            } else {
                M.invoke(engine(), "RecordingReview_Click", null);
            }
            var r2 = await reviewOpened("the band's Review");
            await B.waitFor(function () { return review().CanSave === true || review().CheckFailed === true; }, 20000, "the scrub check to answer");
            if (review().CheckFailed === true) throw new Error("the scrub check found the box's own values in the parts kept");
            B.step("Save");
            var sv = buttonIn(frame(), W.save);
            if (!sv || sv.disabled) throw new Error("Save is missing or off");
            await oneCall("Save_Click", r2.$id, "Save", function () { return realClick(sv, "Save"); });
            var link = await B.waitFor(function () { return links[0] || null; }, 30000, "the box's file");
            if (links.length !== 1 || !link.hidden) throw new Error(links.length + " links were clicked, or a shown one");
            if (!/^\/transfer\/[0-9a-f]{32}$/.test(link.href)) throw new Error("the link does not point at a transfer");
            if (!/\.zip$/i.test(link.name)) throw new Error("the file's name does not end in .zip");
            var res = await fetch(link.href, { cache: "no-store" });
            if (res.status !== 200) throw new Error("the file's fetch answered " + res.status);
            var bytes = new Uint8Array(await res.arrayBuffer());
            if (bytes.length < 22 || bytes[0] !== 0x50 || bytes[1] !== 0x4B) throw new Error("the file is not a zip");
            var again = await fetch(link.href, { cache: "no-store" });
            if (again.status !== 404) throw new Error("a second fetch answered " + again.status);
            await reviewClosed("Save");
            await B.waitFor(function () { return engine().HasWaitingRecording !== true; }, 8000, "the saved recording to leave Home");
            mine = false;
            out.notes.push("Save handed the page a zip of " + bytes.length + " bytes once, closed the review and left nothing waiting");
            if (slots()) out.records.push({ file: CARD, line: 31, check: "the band's Review sends RecordingReview_Click once on the Dashboard, and the review opens" });
            out.records.push({ file: RV, line: 184, check: "Save sends Save_Click once: the page gets the recording as a zip through one hidden link to /transfer/, served once, the review closes and nothing waits on Home" });

            // -- Save a Snapshot, then Delete --
            await settingsShown();
            B.step("Save a Snapshot");
            mine = true;
            await oneCall("SaveDiagSnapshot_Click", vm().$id, "Save a Snapshot", function () { return realClick(buttonIn(card(), W.snapshot), "Save a Snapshot"); });
            var r3 = await reviewOpened("Save a Snapshot");
            var fr3 = frame(), dl = buttonIn(frame(), W.del), top0 = dl.getBoundingClientRect().top;
            await B.waitFor(function () { return review().CanSave === true || review().CheckFailed === true; }, 15000, "the snapshot's scrub check to answer");
            // The sidebar opens other pages under the review, which stays.
            B.step("the sidebar beside the review");
            await realClick(q('#pane .nav-item[data-page="devices"]'), "Devices in the sidebar");
            await B.waitFor(function () { return location.hash === "#/devices" && !q("#page-devices").hidden; }, 5000, "Devices");
            if (!review() || !shows(frame()) || partRows().length !== list(review().Parts).length) throw new Error("the review did not stay over Devices");
            await realClick(q('#pane .nav-item[data-page="settings"]'), "Settings in the sidebar");
            await B.waitFor(function () { return location.hash === "#/settings" && !q("#page-settings").hidden; }, 5000, "Settings again");
            if (document.querySelectorAll(".shell-dialog").length !== 1) throw new Error("the page has " + document.querySelectorAll(".shell-dialog").length + " dialogs, not the review alone");
            out.records.push({ file: RV, line: 25, check: "the review stays as the sidebar opens another page" });
            dl = buttonIn(frame(), W.del);
            out.notes.push("the snapshot review's Delete moved " + Math.round(dl.getBoundingClientRect().top - top0) + " px while its scrub check answered, and its frame was "
                + (frame() === fr3 ? "the same" : "drawn anew"));
            await oneCall("Delete_Click", r3.$id, "Delete", function () { return realClick(dl, "Delete"); });
            await reviewClosed("Delete");
            await B.sleep(500);
            if (engine().HasWaitingRecording === true) throw new Error("a deleted snapshot still waits");
            mine = false;
            out.notes.push("Save a Snapshot opened the review of a snapshot, and Delete closed it with nothing waiting");
            out.records.push({ line: 1960, check: "Save a Snapshot sends SaveDiagSnapshot_Click once, and the review opens on the snapshot" });
            out.records.push({ file: RV, line: 176, check: "Delete sends Delete_Click once, and the review closes with nothing waiting" });

            // -- Keep the Last 60 Seconds --
            B.step("Keep the Last 60 Seconds");
            var mr = more();
            if (!mr.classList.contains("expanded")) {
                B.click(q(".fold-head", mr), "the Diagnostics card's More");
                await B.waitFor(function () { return more().classList.contains("expanded"); }, 3000, "More to open");
            }
            var keepSwitch = q('input[aria-label="' + W.keepLast + '"]', more());
            var saveLast = buttonIn(more(), W.saveLast);
            if (!keepSwitch || !saveLast) throw new Error("no Keep the Last 60 Seconds switch or its Save");
            var wasOn = keep0 = vm().ProblemRecordingKeepLastMinute === true;
            if (shows(saveLast) !== wasOn) throw new Error("Save the Last 60 Seconds shows against the switch");
            if (!wasOn) {
                await realClick(keepSwitch.closest("label"), "Keep the Last 60 Seconds");
                await B.waitFor(function () { return vm().ProblemRecordingKeepLastMinute === true && shows(saveLast); }, 5000, "the switch on and Save shown");
            }
            await B.sleep(3000);
            mine = true;
            await oneCall("SaveLastMinute_Click", vm().$id, "Save the Last 60 Seconds", function () { return realClick(saveLast, "Save the Last 60 Seconds"); });
            var r4 = await reviewOpened("Save the Last 60 Seconds");
            var x = q(".quiet-close", frame());
            await oneCall("Close_Click", r4.$id, "the X", function () { return realClick(x, "the X"); });
            await reviewClosed("the X");
            await B.waitFor(function () { return engine().HasWaitingRecording === true; }, 8000, "the last minute to wait on Home");
            if (slots()) {
                location.hash = "#/home";
                var drawnD = await bandSteady();
                out.notes.push("Home drew the band again " + drawnD + " times after it first showed, before its Delete");
                await oneCall("RecordingDelete_Click", engine().$id, "the band's Delete", function () { return realClick(buttonIn(band(), W.del), "the band's Delete"); });
            } else {
                M.invoke(engine(), "RecordingDelete_Click", null);
            }
            await B.waitFor(function () { return engine().HasWaitingRecording !== true; }, 8000, "the last minute to be deleted");
            mine = false;
            if (slots() && band()) throw new Error("the band stays after its Delete");
            await settingsShown();
            if (!wasOn) {
                if (!more().classList.contains("expanded")) {
                    B.click(q(".fold-head", more()), "the Diagnostics card's More");
                    await B.waitFor(function () { return more().classList.contains("expanded"); }, 3000, "More to open");
                }
                await realClick(q('input[aria-label="' + W.keepLast + '"]', more()).closest("label"), "Keep the Last 60 Seconds off");
                await B.waitFor(function () { return vm().ProblemRecordingKeepLastMinute === false; }, 5000, "the switch off");
            }
            out.notes.push("Keep the Last 60 Seconds on showed its Save, which opened the review, the X closed it, " + (slots() ? "the band's Delete" : "RecordingDelete_Click, with no band while the box lists no controller,") + " deleted it, and the switch went back off");
            out.records.push({ line: 2075, check: "Keep the Last 60 Seconds turned on with the mouse sets the box's ProblemRecordingKeepLastMinute true, Save the Last 60 Seconds then shows and sends SaveLastMinute_Click once, which opens the review, and the switch turned off sets it false" });
            out.records.push({ file: RV, line: 85, check: "the X sends Close_Click once, the review closes and the recording waits on Home" });
            if (slots()) out.records.push({ file: CARD, line: 36, check: "the band's Delete sends RecordingDelete_Click once on the Dashboard, and nothing waits after" });
        }
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        document.execCommand = ownExec;
        HTMLAnchorElement.prototype.click = ownAnchor;
        if (clip) { clip.writeText = ownWrite; clip.readText = ownRead; }
        try {
            var s = vm();
            if (s && s.RecordTiming === false) M.set(s, "RecordTiming", true);
            if (s && !out.ok && typed0 !== null && s.ProblemRecordingHideTypedKeys !== typed0) M.set(s, "ProblemRecordingHideTypedKeys", typed0);
            if (s && keep0 !== null && s.ProblemRecordingKeepLastMinute !== keep0) M.set(s, "ProblemRecordingKeepLastMinute", keep0);
            if (s && g0 !== null && s.SelectedSettingsGroup !== g0) M.set(s, "SelectedSettingsGroup", g0);
            if (s && q0) M.set(s, "SettingsSearchText", q0);
            if (mine && !(phase === 1 && out.ok)) await B.dropRecording(true);
        } catch (e2) {
            out.ok = false;
            out.error = (out.error ? out.error + ", and " : "") + "clean-up: " + String(e2 && e2.message || e2);
        }
    }
    return out;
})()
