// Checks the keys of two lists that hold more than rows of their own, on a
// box that lists no controller. Start it at #/settings.
//
// - Read Your Recording's lines (Views/RecordingReviewView.xaml, ShownLines):
//   the letters typed find a line the page has not read, which stands in view
//   with the theme's focus mark. The same letter again finds the next line,
//   and letters typed faster than the box answers join in their order. A
//   letter no line starts with moves nothing, and the letters lapse after a
//   second. The arrows, Page Up and Page Down, Home and End go on from the
//   found line, and a press on a line takes the mark off. A line found after
//   the list lost the focus gets no mark, and the letters find lines again
//   after the connection was down.
// - Gyro On Buttons (Views/PadPage.xaml): Home and End scroll the list to its
//   ends with the focus kept on its check box, Page Up and Page Down bring
//   that check box into view, and a letter does nothing. The page is told of
//   a gyroscope the box has not got, so the card shows.
//
// It makes a snapshot and a controller and deletes both. The notes give
// numbers only, never a line of the snapshot.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/RecordingReviewView.xaml");
    var made = -1, group = null, startHash = location.hash;
    var GYRO = 8; // TabGyro, PadPage.xaml.cs
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function need(ok, what) { if (!ok) throw new Error(what); }
    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function review() { var r = M.root(); return r && r.Main && r.Main.RecordingReview || null; }
    function frame() { return q(".shell-dialog-frame.review"); }
    function scroller() { return q(".rv-lines", frame()); }
    function press(name) {
        var ev = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
        document.activeElement.dispatchEvent(ev);
        return ev.defaultPrevented;
    }
    // The line the search marked: its words and whether it is whole in view.
    function found() {
        var row = q(".rv-line.found", frame()), v = scroller().getBoundingClientRect();
        if (!row) return null;
        var r = row.getBoundingClientRect();
        return {
            text: q(".rv-line-text", row).textContent, whole: r.top >= v.top - 1 && r.bottom <= v.top + scroller().clientHeight + 1,
            mark: shows(q(".rv-line-focus > rect", row)), wide: r.width >= scroller().clientWidth - 1
        };
    }
    // Every line of the part shown, read as the page reads them.
    async function linesOf(rv) {
        var got = [], total = -1, id = rv.$id, shown = rv.Shown.$id;
        while (total < 0 || got.length < total) {
            var a = await new Promise(function (done, fail) {
                var late = setTimeout(function () { fail(new Error("the box answered no lines")); }, 8000);
                hear = function (m) {
                    if (m.op !== "lines" || m.id !== id || m.shown !== shown || m.from !== got.length) return;
                    clearTimeout(late);
                    hear = null;
                    done(m);
                };
                M.invoke(rv, "ShownLines_Read", { From: got.length, Count: 500 });
            });
            total = a.total;
            a.lines.forEach(function (l) { got.push(l[0]); });
            if (!a.lines.length) break;
        }
        return got;
    }
    // The page's socket hands its messages to the script too.
    var hear = null, ownParse = JSON.parse;
    JSON.parse = function () {
        var m = ownParse.apply(JSON, arguments);
        if (hear && m && m.op === "lines") hear(m);
        return m;
    };
    // The first line from from on, round the part, that starts with words.
    function lineOf(all, words, from) {
        for (var i = 0; i < all.length; i++) {
            var at = (from + i) % all.length;
            if (all[at].toLowerCase().indexOf(words.toLowerCase()) === 0) return at;
        }
        return -1;
    }
    async function wait(all, at, what) {
        await B.waitFor(function () { var f = found(); return f && f.text === all[at]; }, 5000, what);
        var f = found();
        need(f.whole, what + ": the line is not whole in view");
        need(f.mark && f.wide, what + ": the line has no focus mark as wide as the list");
    }

    try {
        need(B && M && S, "the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 120000);
        await B.waitFor(function () { return vm() && q('.st-card[data-card="Diagnostics"]'); }, 20000, "the Diagnostics card");
        need(!(S.navItems() || []).length, "run this on a box that lists no controller");
        group = vm().SelectedSettingsGroup;
        await B.focusPage(true);

        // -- Read Your Recording --
        B.step("a snapshot");
        M.set(vm(), "SelectedSettingsGroup", "Data");
        var snap = await B.waitFor(function () {
            return qa('.st-card[data-card="Diagnostics"] button').filter(function (b) { return b.textContent.indexOf("Save a Snapshot") === 0 && shows(b); })[0];
        }, 8000, "Save a Snapshot");
        B.click(snap, "Save a Snapshot");
        await B.waitFor(function () { return review() && shows(frame()) && qa(".rv-part", frame()).length; }, 20000, "the review");
        var rv = review(), all = null, best = null;
        for (var part of rv.Parts.filter(function (p) { return p.IsRecorded === true; })) {
            B.click(q(".rv-show", qa(".rv-part", frame())[rv.Parts.indexOf(part)]), "a part's name");
            await B.waitFor(function () { return review().Shown === part; }, 5000, "the part to show");
            var some = await linesOf(rv);
            if (!all || some.length > all.length) { all = some; best = part; }
        }
        B.click(q(".rv-show", qa(".rv-part", frame())[rv.Parts.indexOf(best)]), "the longest part's name");
        await B.waitFor(function () { return review().Shown === best && qa(".rv-line", frame()).length; }, 5000, "the longest part");
        out.notes.push("the longest part has " + all.length + " lines");
        need(all.length > 60, "no part is long enough for a line out of view");

        B.step("a line far down");
        // The farthest line whose words no line before it starts with.
        var goal = -1, words = "";
        for (var i = all.length - 1; i > 30 && goal < 0; i--) {
            for (var n = 1; n <= Math.min(24, all[i].length) && goal < 0; n++) {
                if (/^\s/.test(all[i]) || !/^[\x20-\x7e]+$/.test(all[i].slice(0, n))) break;
                if (lineOf(all, all[i].slice(0, n), 0) === i) { goal = i; words = all[i].slice(0, n); }
            }
        }
        need(goal > 0, "no line has a start of its own");
        scroller().focus();
        need(document.activeElement === scroller(), "the lines take no focus");
        // All at once, faster than the box can answer, and in capitals.
        for (var ch of words.toUpperCase()) need(press(ch), "the page left a letter to the browser");
        await wait(all, goal, words.length + " letters typed at once");
        out.notes.push(words.length + " letters found line " + goal + ", first out of view");
        await B.sleep(1200);

        B.step("the same letter again");
        var twice = null;
        for (i = 0; i < all.length && !twice; i++) {
            var c = all[i][0];
            if (!c || !/[!-}]/.test(c)) continue;
            var one = lineOf(all, c, 0), two = lineOf(all, c, one + 1);
            if (two !== one && all[two] !== all[one] && lineOf(all, c + c, 0) < 0) twice = { c: c, one: one, two: two };
        }
        need(twice, "no letter starts two lines, the lines start with " + all.map(function (l) { return (l[0] || "-").replace(/[a-z]/i, "a").replace(/[0-9]/, "9"); }).join(""));
        press(twice.c);
        await wait(all, twice.one, "a letter after the others lapsed");
        press(twice.c);
        await wait(all, twice.two, "the same letter again");
        out.notes.push("the same letter went from line " + twice.one + " to " + twice.two);
        await B.sleep(1200);
        var top = scroller().scrollTop, none = "~";
        need(lineOf(all, none, 0) < 0, "a line starts with a tilde");
        press(none);
        await B.sleep(400);
        need(found() && found().text === all[twice.two] && scroller().scrollTop === top, "a letter no line starts with moved the list");
        // The keys go on from the found line.
        var shows0 = Math.floor(scroller().clientHeight / q(".rv-line", frame()).getBoundingClientRect().height);
        async function goes(key, to) { press(key); await wait(all, to, key + " from the found line"); return to; }
        await goes("ArrowDown", twice.two + 1);
        await goes("ArrowUp", twice.two);
        await goes("Home", 0);
        need(scroller().scrollTop === 0, "Home left the list down its part");
        await goes("PageDown", shows0 - 1);
        await goes("PageDown", 2 * shows0 - 1);
        await goes("PageUp", shows0);
        await goes("End", all.length - 1);
        // A key typed after a letter waits for that letter's line.
        await B.sleep(1200);
        press(twice.c);
        press("ArrowDown");
        await wait(all, twice.one + 1, "a letter and an arrow at once");
        await B.sleep(1200);
        q(".rv-line", frame()).dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
        need(!found(), "a press on a line kept the mark");
        top = scroller().scrollTop;
        press("Home");
        need(!found() && scroller().scrollTop === 0, "Home after a press did not go to the start");
        out.notes.push("the keys went on from the found line, " + shows0 + " lines a page");
        // A line found after the list lost the focus gets no mark, and a
        // letter typed while the connection is down does not stop the next.
        await B.sleep(1200);
        press(twice.c);
        document.activeElement.blur();
        await B.sleep(600);
        need(!found(), "a line took the mark with the focus gone");
        scroller().focus();
        await B.sleep(1200);
        S.link = false;
        press(twice.c);
        S.link = true;
        await B.sleep(1200);
        press(twice.c);
        await wait(all, twice.one, "a letter after the connection was down");
        out.records.push({ line: 132, check: "the letters typed on the lines of the part shown find a line by its start, near or far down the part, the same letter again finds the next, a letter no line starts with moves nothing, and the letters lapse after a second. The arrows, Page Up, Page Down, Home and End go on from the found line, and a press on a line takes its mark off" });

        B.step("the snapshot's end");
        M.invoke(rv, "Delete_Click", null);
        await B.waitFor(function () { return !review() && !frame(); }, 10000, "the review to close");

        // -- Gyro On Buttons --
        B.step("the check list");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
        await B.waitFor(function () { return S.navItems()[0]; }, 10000, "the controller");
        made = S.navItems()[0].PadIndex;
        var pad = await B.waitFor(function () { return S.padOf(made); }, 8000, "the controller's settings");
        // The box has no controller with a gyroscope, so the page's copy of
        // the facts says there is one. The list and its mode are the box's.
        var caps = pad.SelectedDeviceCaps;
        pad.SelectedDeviceCaps = Object.assign({}, caps, { hasGyro: true, hasGyroRate: true });
        location.hash = "#/pad/" + (made + 1);
        await B.waitFor(function () { return typeof pad.SelectedConfigTab === "number"; }, 10000, "the controller's tab");
        M.set(pad, "SelectedConfigTab", GYRO);
        M.set(pad, "GyroActivationMode", "Hold");
        var list = await B.waitFor(function () { return qa(".check-list").filter(function (l) { return qa("input", l).length > 12; })[0]; }, 15000, "Gyro On Buttons")
            .catch(function (e) { throw new Error(e.message + ": tab " + pad.SelectedConfigTab + ", mode " + pad.GyroActivationMode + ", uses " + pad.GyroActivationUsesButtons + ", buttons " + (pad.GyroActivationButtons || []).length + ", lists " + qa(".check-list").length + ", sections " + qa(".motion-section").length + ", " + location.hash); });
        if (!shows(list)) {
            var fold = list.parentElement;
            while (fold && !q(".fold-head", fold)) fold = fold.parentElement;
            var head = fold && q(".fold-head", fold);
            need(head, "the Engage fold has no head");
            B.click(head, "Engage");
        }
        await B.waitFor(function () { return shows(list) && list.scrollHeight > list.clientHeight + 100; }, 5000, "the list to scroll");
        await B.sleep(400);
        var boxes = qa("input", list), first = boxes[0], far = list.scrollHeight - list.clientHeight;
        function inView(b) {
            var r = b.closest(".ui-check").getBoundingClientRect(), v = list.getBoundingClientRect();
            return r.top >= v.top - 1 && r.bottom <= v.bottom + 1;
        }
        list.scrollIntoView({ block: "center" });
        first.focus();
        need(document.activeElement === first, "a check box takes no focus");
        need(press("End") && Math.abs(list.scrollTop - far) <= 1, "End did not scroll the list to its end");
        need(document.activeElement === first && !inView(first), "End moved the focus");
        need(press("PageDown") && inView(first) && document.activeElement === first, "Page Down did not bring the check box back into view");
        var at = list.scrollTop;
        need(press("PageDown") && press("PageUp") && list.scrollTop === at && document.activeElement === first, "a page key moved a list whose check box is in view");
        press("End");
        need(press("PageUp") && inView(first) && document.activeElement === first, "Page Up did not bring the check box back into view");
        press("End");
        need(press("Home") && list.scrollTop === 0 && document.activeElement === first, "Home did not scroll the list to its start");
        need(!press("b") && list.scrollTop === 0 && document.activeElement === first, "a letter did something");
        out.notes.push("the check list holds " + boxes.length + " buttons");
        out.records.push({ line: 9250, file: "Views/PadPage.xaml", check: "Home and End scroll Gyro On Buttons to its ends with the focus kept, Page Up and Page Down bring the check box with the focus into view, and a letter does nothing" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        JSON.parse = ownParse;
        try {
            if (review()) M.invoke(review(), "Delete_Click", null);
            if (made >= 0) {
                location.hash = "#/home";
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made });
                await B.waitFor(function () { return !(S.navItems() || []).length; }, 15000, "the controller to go");
            }
            if (group !== null) M.set(vm(), "SelectedSettingsGroup", group);
            await B.focusPage(false);
        } catch (e) { out.notes.push("not put back: " + String(e && e.message || e)); }
        location.hash = startHash;
    }
    if (!out.ok) out.records = [];
    return out;
})()
