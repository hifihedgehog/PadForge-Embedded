// Checks Remote Link's Assign Shared Devices window
// (Views/RemoteAssignmentsDialog.xaml and .xaml.cs at bb59658c8) through the
// page, with the two boards paired with each other. A paired PC's Assign
// Shared Devices on the Remote Link page opens it while that PC is online
// (ExtrasPage.xaml 1497-1499), a new one for each press (InputService.cs
// 721-730), and it asks the other PC over the link (RemoteAssignmentService.cs
// on the other side).
//
// args.mode picks the run:
// - "main", the default: the window opened with the mouse stands beside the
//   page, which stays live, with its words and the other PC named, the wait
//   for the other PC and then its answer. Escape closes it and the focus goes
//   back to the button. Opened again: the devices' list by the mouse, with
//   Control, and by the keys, a controller's box set and cleared with the
//   mouse, Refresh, Tab on the page and in the window, Chat Commands over it,
//   and two windows at once, the one pressed coming on top with its click
//   going through, and the second one's click on an answer the first one's
//   changes made old.
// - "allow": this board's paired row's Allow Remote Assignment Changes
//   pressed with the mouse until it reads args.allow.
// - "denied": the window on a board the other one does not allow, its
//   refusal at the start and after Refresh, and Close.
// - "leave": a window opened and left up for the next run.
// - "first": the window left up shows on a page that opens while it is up,
//   and Close closes it.
//
// The notes give booleans, counts and PadForge's words, never a name, a
// device or a profile. A window still up at the end is closed but in
// "leave". The other PC saves an assignment, and "allow" saves the switch,
// so restore both boards' settings after the runs.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    // The words the box serves for a key of PadForge's (data/words.js): the
    // box's own where PlatformWords.cs gives them, PadForge's otherwise.
    function served(key, english) {
        var w = window.BoxStrings && window.BoxStrings.words && window.BoxStrings.words[key];
        return w ? w[1] : english;
    }
    var FILE = "Views/RemoteAssignmentsDialog.xaml";
    var out = B.result(FILE);
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        assign: "Assign Shared Devices", // 5731
        titleStart: "Devices Shared with ", // 5734, before the other PC's name
        description: served("RemoteLink_AssignmentDescription", "Pick a device, then the controllers on that PC it should drive."), // 5737
        shared: served("RemoteLink_SharedFromThisPc", "Shared from This PC"), // 5740
        controllersStart: "Controllers on ", // 5741, before the other PC's name
        profileStart: "Active profile: ", // 5742, before the profile's name
        refresh: "Refresh", // 70
        close: "Close", // 4674
        allow: "Allow Remote Assignment Changes" // 5725
    };
    var STATUS = {
        denied: served("RemoteLink_AssignmentDenied", "On the other PC, allow remote assignment changes for this PC under Remote Link > Paired PCs."), // 5745
        unavailable: "The device or connection is unavailable. Reconnect and reopen this window.", // 5748
        stale: served("RemoteLink_AssignmentStale", "Settings changed on the other PC. Review the assignments and try again."), // 5751
        timeout: served("RemoteLink_AssignmentTimeout", "The other PC did not answer. Refresh to check whether the change was applied. Both PCs need a version that supports remote assignments."), // 5754
        noDevices: "No local devices are being shared. Connect a controller or open a web controller, then refresh.", // 5757
        noSlots: served("RemoteLink_AssignmentNoSlots", "Create a virtual controller on the other PC, then refresh."), // 5760
        busy: served("RemoteLink_AssignmentBusy", "Waiting for the other PC" + String.fromCharCode(0x2026)) // 5763
    };
    var CALLS = ["AssignmentsCommand", "DeviceChanged", "AssignmentClicked", "RefreshClicked", "CloseClicked"];

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function rl() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function list(v) { return Array.isArray(v) ? v.filter(Boolean) : []; }
    function wins() { return list(e() && e().RemoteAssignmentsDialogs); }
    function kind(t) {
        if (!t) return "none";
        for (var k in STATUS) if (STATUS[k] === t) return k;
        return "other";
    }
    // The windows on the page in the order they opened, which is the
    // Dashboard's (pages/extras.js, syncRa), by the number in their title's id.
    function frames() {
        return qa(".pr-dialog.ra-dialog").map(function (f) {
            var t = q(".pr-dlg-title", f), m = t && /^ra-dlg-(\d+)-title$/.exec(t.id);
            return { f: f, n: m ? +m[1] : 0 };
        }).sort(function (a, b) { return a.n - b.n; }).map(function (x) { return x.f; });
    }
    function layerOf(f) { return f ? f.closest(".pr-dialog-layer") : null; }
    function chatFrame() { return q(".pr-dialog.cc-dialog"); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function record(line, check) { out.records.push({ file: FILE, line: line, check: check }); }
    function remotePage() { return q('#page-extras .ex-extra-page[data-key="RemoteLink"]'); }
    function peerRows() { return remotePage() ? qa(".ex-peer", remotePage()) : []; }
    function assignOf(row) { return qa(".ex-peer-button", row).filter(function (b) { return b.textContent === W.assign; })[0] || null; }
    function assignButton() {
        return peerRows().map(assignOf).filter(function (b) { return b && !b.hidden && shows(b); })[0] || null;
    }
    function rows(f) { return qa(".ra-device", f); }
    function picked(f) { return rows(f).filter(function (r) { return r.getAttribute("aria-selected") === "true"; }); }
    function boxes(f) { return qa(".ra-slot input[type=checkbox]", f); }
    function slotAt(d, index) { return list(d.SlotsItems).filter(function (s) { return s.Index === index; })[0] || null; }
    function boxFor(f, d, index) {
        var at = list(d.SlotsItems).map(function (s) { return s.Index; }).indexOf(index);
        return at >= 0 ? boxes(f)[at] || null : null;
    }
    function footButtons(f) { return qa(".pr-dlg-foot button", f); }
    function sent(ask, from, command) { return ask.got.slice(from).filter(function (a) { return a.command === command; }); }
    function whose(a, d1, d2) { return a.id === d1.$id ? "first" : d2 && a.id === d2.$id ? "second" : "other"; }
    function uncovered(el) {
        var r = el.getBoundingClientRect();
        if (r.width < 1 || r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) return false;
        var top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!top && (top === el || el.contains(top));
    }

    // What the box holds, as counts and kinds.
    function summary(d) {
        var slots = list(d.SlotsItems);
        return "devices " + list(d.DevicesItems).length + " shown " + (d.DevicesFrameVisible === true) + " picked " + d.DevicesSelectedIndex
            + ", controllers " + slots.length + " shown " + (d.ControllersBlockVisible === true)
            + " assigned " + slots.filter(function (s) { return s.Assigned === true; }).length
            + " enabled " + slots.filter(function (s) { return s.Enabled === true; }).length
            + ", profile line " + (String(d.ProfileTextText || "").indexOf(W.profileStart) === 0)
            + ", status " + kind(d.StatusTextText);
    }

    // The parts of the window that differ from what the box holds.
    function differs(d, f) {
        var items = list(d.DevicesItems), rs = rows(f), sel = picked(f), slots = list(d.SlotsItems), bx = boxes(f);
        var at = d.DevicesSelectedIndex, status = q(".ra-status", f);
        var c = {
            devicesShown: shows(q(".ra-devices", f)) === (d.DevicesFrameVisible === true),
            deviceRows: rs.length === items.length,
            picked: at >= 0 ? sel.length === 1 && rs.indexOf(sel[0]) === at : sel.length === 0,
            listOff: q(".ra-devices", f).classList.contains("disabled") === (d.DevicesBoxIsEnabled !== true),
            blockShown: shows(q(".ra-controllers", f)) === (d.ControllersBlockVisible === true),
            slotRows: bx.length === slots.length,
            slotStates: bx.every(function (b, i) {
                return b.checked === (slots[i].Assigned === true) && b.disabled === !(d.SlotsListIsEnabled === true && slots[i].Enabled === true);
            }),
            heading: q(".ra-controllers-on", f).textContent === String(d.ControllersOnTextText || ""),
            profile: q(".ra-profile", f).textContent === String(d.ProfileTextText || ""),
            status: status.textContent === String(d.StatusTextText || "") && status.hidden === (d.StatusTextVisible !== true),
            refresh: q(".ra-refresh", f).disabled === (d.RefreshButtonIsEnabled !== true)
        };
        return Object.keys(c).filter(function (k) { return !c[k]; });
    }
    function asHeld(d, f) {
        var bad = differs(d, f);
        return "the page as the box holds it " + (bad.length ? "no: " + bad.join(" ") : "yes");
    }

    // The line under the lists and Refresh in the nth window on the page, as
    // they change, from before the window shows.
    function watchLine(n) {
        var got = [];
        function look() {
            var f = frames()[n];
            if (!f) return;
            var st = q(".ra-status", f), rf = q(".ra-refresh", f);
            var k = (st.hidden ? "none" : kind(st.textContent)) + (rf.disabled ? " refresh-off" : " refresh-on");
            if (got[got.length - 1] !== k) got.push(k);
        }
        var mo = new MutationObserver(look);
        mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["disabled", "hidden"] });
        return { stop: function () { look(); mo.disconnect(); return got; } };
    }

    async function realClick(el, what, mods) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0, mods || 0);
        await B.mouse("mousePressed", x, y, 1, mods || 0);
        await B.mouse("mouseReleased", x, y, 0, mods || 0);
    }
    async function pressBox(f, d, index, what) {
        var input = boxFor(f, d, index);
        if (!input) throw new Error("no box for " + what);
        await realClick(input.closest("label").querySelector(".ui-check-box"), what);
    }
    // A drag of a window's title with the real mouse, dx across. The
    // window's move takes every pointer move ahead of everything else on the
    // page (pages/profiles.js, dialogPointer), so the kit's mouse, which
    // waits to see the page's pointermove, cannot carry the moves: they go
    // to cdp.py's binding as the kit sends them, a short wait apart.
    async function dragBy(el, dx, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        for (var i = 1; i <= 6; i++) {
            window.cdpMouse(JSON.stringify({ type: "mouseMoved", x: x + dx * i / 6, y: y, button: "left", buttons: 1, clickCount: 0, modifiers: 0 }));
            await B.sleep(60);
        }
        await B.mouse("mouseReleased", x + dx, y, 0);
        await B.sleep(100);
    }
    // A key on el, or on the page with nothing focused when el is null, as
    // the kit's press, with Shift or Control held when o says so. It returns
    // whether the page took the key.
    function key(el, k, o) {
        o = o || {};
        if (el) {
            el.focus({ preventScroll: true });
            if (document.activeElement !== el) throw new Error("the key's target did not take the focus");
        } else if (document.activeElement && document.activeElement !== document.body) {
            document.activeElement.blur();
        }
        var init = { key: k, code: k, bubbles: true, cancelable: true, composed: true, shiftKey: !!o.shift, ctrlKey: !!o.ctrl };
        var target = el || document.body, down = new KeyboardEvent("keydown", init);
        target.dispatchEvent(down);
        target.dispatchEvent(new KeyboardEvent("keyup", init));
        return down.defaultPrevented;
    }
    // The keyboard's stops, as the page counts them (UI.tabStops,
    // controls/controls.js), and those in a window (tabStops).
    function allStops() {
        return qa("button, input, select, textarea, a[href], [tabindex]", document.body).filter(function (x) {
            if (x.tabIndex < 0 || x.disabled || x.closest("[inert]") || !x.getClientRects().length) return false;
            if (x.type !== "radio" || x.checked || !x.name) return true;
            return !document.querySelector('input[type="radio"][name="' + x.name + '"]:checked');
        });
    }
    function windowStops(f) {
        return qa("button, input, select, textarea, a[href], [tabindex]", f).filter(function (x) {
            return x.tabIndex >= 0 && !x.disabled && x.getClientRects().length > 0;
        });
    }

    // The other PC's answer to what the page just asked: the window waits no
    // more, and fn, which only the answer makes true, holds. The box sends
    // each change in a message of its own, so a value read between two of
    // them can be the last answer's.
    async function answer(d, fn, what, ms) {
        await B.waitFor(function () { return d.RefreshButtonIsEnabled === true && d.StatusTextText !== STATUS.busy && fn(); }, ms || 20000, what);
        await B.sleep(200);
    }
    function newRows(d) { var was = d.SlotsItems; return function () { return d.SlotsItems !== was; }; }

    async function openRemoteLink() {
        await B.waitFor(function () { return !!q('#page-extras .ex-tile[data-key="RemoteLink"] .ex-open'); }, 20000, "Remote Link's tile");
        await realClick(q('#page-extras .ex-tile[data-key="RemoteLink"] .ex-open'), "Remote Link's tile");
        await B.waitFor(function () { return peerRows().length > 0; }, 20000, "the paired PCs");
    }

    // Opens a window with the mouse on Assign Shared Devices and waits for
    // it on the page.
    async function openByMouse(assign, n, what) {
        await realClick(assign, what);
        await B.waitFor(function () { return wins().length === n && frames().length === n; }, 10000, "window " + n + " to show");
        return { d: wins()[n - 1], f: frames()[n - 1] };
    }

    function wordsOf(d, f) {
        var title = q(".pr-dlg-title", f).textContent, heading = q(".ra-controllers-on", f).textContent, foot = footButtons(f);
        return title === d.TitleText && title.indexOf(W.titleStart) === 0
            && heading === d.ControllersOnTextText && heading.indexOf(W.controllersStart) === 0
            && title.slice(W.titleStart.length) === heading.slice(W.controllersStart.length)
            && q(".pr-dlg-subtitle", f).textContent === W.description && shows(q(".pr-dlg-subtitle", f))
            && q(".ra-head", f).textContent === W.shared
            && foot.length === 2 && foot[0].textContent === W.refresh && foot[1].textContent === W.close
            && q(".ra-devices [role=listbox]", f).getAttribute("aria-label") === W.shared;
    }
    function besideNote(f) {
        var layer = layerOf(f), pages = document.getElementById("pages"), shell = document.getElementById("shell");
        return "beside " + layer.classList.contains("beside") + ", a dialog " + (f.getAttribute("role") === "dialog")
            + " and not modal " + !f.hasAttribute("aria-modal")
            + ", the page live " + !!(pages && !pages.closest("[inert]") && shell && !shell.hasAttribute("inert"))
            + ", the focus on the window " + (document.activeElement === f)
            + ", on top " + (document.body.lastElementChild === layer);
    }

    async function mainRun() {
        await openRemoteLink();
        var assign = await B.waitFor(assignButton, 30000, "Assign Shared Devices on an online paired PC");
        var peer = list(rl().TrustedPeers).filter(function (p) { return p.IsOnline === true; })[0];
        out.notes.push("paired rows on the page " + peerRows().length);
        var ask = B.asks(CALLS);
        stops.push(function () { ask.stop(); });

        // -- Opened with the mouse, then Escape --
        B.step("open with the mouse");
        var line = watchLine(0);
        var w = await openByMouse(assign, 1, "Assign Shared Devices");
        var d = w.d, f = w.f;
        out.notes.push(besideNote(f));
        out.notes.push("AssignmentsCommand sent " + sent(ask, 0, "AssignmentsCommand").length);
        var words = wordsOf(d, f);
        out.notes.push("words " + words);
        if (!words) throw new Error("the window's words differ from PadForge's or from what the box holds");
        await answer(d, function () { return true; }, "the other PC's answer");
        out.notes.push("the line and Refresh as the window waited and had its answer: " + line.stop().join(", "));
        out.notes.push("answer: " + summary(d) + ", " + asHeld(d, f));
        record(1, "Assign Shared Devices pressed with the mouse opens the window beside the page, which stays live, with the other PC named in the title and over its controllers, Waiting for the other PC with the lists and Refresh off, then the other PC's answer");
        B.step("escape");
        var n0 = ask.got.length;
        var esc = await B.press(f, "Escape", "the window");
        await B.waitFor(function () { return !wins().length && !frames().length; }, 10000, "the window to close");
        out.notes.push("Escape taken " + esc + ", CloseClicked sent " + sent(ask, n0, "CloseClicked").length
            + ", closed, the focus back on Assign Shared Devices " + (document.activeElement === assign));
        record(27, "Escape in the window, Close's key since Close is IsCancel, sends CloseClicked, which closes the window, and the focus goes back to Assign Shared Devices on the page");

        // -- Opened again for the rest --
        B.step("open again");
        w = await openByMouse(assign, 1, "Assign Shared Devices again");
        d = w.d; f = w.f;
        await answer(d, function () { return true; }, "the second open's answer");
        out.notes.push("opened again: " + summary(d) + ", " + asHeld(d, f));
        var at0 = d.DevicesSelectedIndex;

        if (d.DevicesFrameVisible !== true || !rows(f).length) {
            out.notes.push("no device shared: the list shown " + shows(q(".ra-devices", f)) + ", controllers shown " + shows(q(".ra-controllers", f))
                + ", the line " + kind(q(".ra-status", f).textContent) + " shown " + shows(q(".ra-status", f)));
            if (kind(d.StatusTextText) === "noDevices" && !shows(q(".ra-devices", f)) && !shows(q(".ra-controllers", f)) && shows(q(".ra-status", f)))
                record(76, "With no device shared, the window leaves out the devices' list and the controllers and says so on the line under them, as the box holds it");
        } else {
            // -- The devices' list --
            B.step("devices");
            var row = rows(f)[at0];
            n0 = ask.got.length;
            await realClick(row, "the picked device with Control", 2);
            await answer(d, function () { return d.DevicesSelectedIndex === -1 && d.StatusTextText === STATUS.noDevices; }, "the device let go");
            out.notes.push("Control and a press on the picked device: sent " + sent(ask, n0, "DeviceChanged").map(function (a) { return a.arg && a.arg.index; }).join(" ")
                + ", " + summary(d) + ", " + asHeld(d, f) + ", the focus on the row " + (document.activeElement === rows(f)[at0]));
            var letGo = d.DevicesSelectedIndex === -1 && !picked(f).length && !shows(q(".ra-controllers", f));
            n0 = ask.got.length;
            var fresh = newRows(d);
            await realClick(rows(f)[at0], "the device again");
            await answer(d, function () { return d.DevicesSelectedIndex === at0 && fresh(); }, "the device's answer");
            out.notes.push("a press on it again: sent " + sent(ask, n0, "DeviceChanged").map(function (a) { return a.arg && a.arg.index; }).join(" ")
                + ", " + summary(d) + ", " + asHeld(d, f));
            var again = d.DevicesSelectedIndex === at0 && picked(f)[0] === rows(f)[at0];
            var keys = null;
            if (rows(f).length >= 2) {
                var other = at0 === 0 ? 1 : 0, last = rows(f).length - 1;
                fresh = newRows(d);
                await realClick(rows(f)[other], "another device");
                await answer(d, function () { return d.DevicesSelectedIndex === other && fresh(); }, "the other device's answer");
                var moved = d.DevicesSelectedIndex === other && differs(d, f).length === 0;
                // Up or Down back to the first pick, End, then Home, each on
                // the picked row with the focus put back on it. The pick
                // turns the list off until the other PC answers, and WPF
                // moves the focus off a part that turns off at Input
                // priority (KeyboardDevice.cs 495-501 and 528-559), ahead
                // of the answer, to the window (pages/extras.js, raKeep).
                var steps = [[other > at0 ? "ArrowUp" : "ArrowDown", at0], ["End", last], ["Home", 0]];
                keys = [];
                var keysHeld = true;
                for (var i = 0; i < steps.length; i++) {
                    var from = rows(f)[d.DevicesSelectedIndex], to = steps[i][1];
                    if (to === d.DevicesSelectedIndex) { keys.push(steps[i][0] + " stays"); continue; }
                    fresh = newRows(d);
                    var took = await B.press(from, steps[i][0], "the picked device");
                    await answer(d, function () { return d.DevicesSelectedIndex === to && fresh(); }, steps[i][0] + "'s answer");
                    var place = document.activeElement === rows(f)[to] ? "row" : document.activeElement === f ? "window" : "other";
                    var held = differs(d, f).length === 0;
                    keys.push(steps[i][0] + " taken " + took + " picked " + (d.DevicesSelectedIndex === to) + " focus " + place + " as held " + held);
                    if (!took || d.DevicesSelectedIndex !== to || place !== "window" || !held) keysHeld = false;
                }
                out.notes.push("a press on another device " + moved + ", keys: " + keys.join(", "));
                if (d.DevicesSelectedIndex !== at0) {
                    fresh = newRows(d);
                    await realClick(rows(f)[at0], "the first device");
                    await answer(d, function () { return d.DevicesSelectedIndex === at0 && fresh(); }, "the first device's answer");
                }
            }
            if (letGo && again && (!keys || (moved && keysHeld)))
                record(37, "A device pressed with the mouse is picked and asked of the other PC, with Control a press on the picked one lets it go and the line says no device is picked, and Up, Down, Home and End pick the row they go to, the focus going to the window while the list waits, each as the box holds it");
        }

        // -- A controller's box --
        var idx = -1, was = false;
        if (d.ControllersBlockVisible === true) {
            var slot = list(d.SlotsItems).filter(function (s) { return s.Enabled === true; })[0];
            if (!slot) out.notes.push("no controller takes the device");
            else {
                B.step("a controller's box");
                idx = slot.Index;
                was = slot.Assigned === true;
                var off = B.tap(d.$id, ["SlotsListIsEnabled"]);
                n0 = ask.got.length;
                var fr = newRows(d);
                await pressBox(f, d, idx, "the controller's box");
                await answer(d, function () { return fr() && slotAt(d, idx) && slotAt(d, idx).Assigned === !was; }, "the controller set");
                var offOn = off.stop().map(function (m) { return m.value; }).join(" ");
                var set = boxFor(f, d, idx).checked === !was && differs(d, f).length === 0;
                out.notes.push("the box pressed: sent " + sent(ask, n0, "AssignmentClicked").length + ", the boxes off and on " + offOn
                    + ", assigned " + (slotAt(d, idx).Assigned === true) + ", checked " + boxFor(f, d, idx).checked + ", " + asHeld(d, f) + ", status " + kind(d.StatusTextText));
                fr = newRows(d);
                await pressBox(f, d, idx, "the controller's box again");
                await answer(d, function () { return fr() && slotAt(d, idx) && slotAt(d, idx).Assigned === was; }, "the controller cleared");
                var back = boxFor(f, d, idx).checked === was && differs(d, f).length === 0;
                out.notes.push("pressed again: assigned " + (slotAt(d, idx).Assigned === true) + ", checked " + boxFor(f, d, idx).checked + ", " + asHeld(d, f));
                if (set && back) record(58, "A controller's box pressed with the mouse sends AssignmentClicked, the other PC sets the picked device on that controller, and pressed again clears it, the boxes off while it answers and each answer shown as the box holds it");
            }
        }

        // -- Refresh --
        B.step("refresh");
        var rt = B.tap(d.$id, ["RefreshButtonIsEnabled", "StatusTextText"]);
        var atR = d.DevicesSelectedIndex;
        n0 = ask.got.length;
        var hadRows = d.ControllersBlockVisible === true, fr2 = newRows(d);
        await realClick(q(".ra-refresh", f), "Refresh");
        await answer(d, function () { return hadRows ? fr2() : rt.got.some(function (m) { return m.prop === "RefreshButtonIsEnabled" && m.value === true; }); }, "Refresh's answer", 20000);
        var seenR = rt.stop().map(function (m) { return m.prop === "StatusTextText" ? kind(m.value) : "refresh " + m.value; });
        var keptR = d.DevicesSelectedIndex === atR;
        out.notes.push("Refresh: sent " + sent(ask, n0, "RefreshClicked").length + ", heard " + seenR.join(" ") + ", the pick kept " + keptR
            + ", the focus in the window " + f.contains(document.activeElement) + ", " + asHeld(d, f));
        if (sent(ask, n0, "RefreshClicked").length === 1 && keptR && differs(d, f).length === 0)
            record(24, "Refresh pressed with the mouse sends RefreshClicked, which reads the shared devices again with the same one picked and asks the other PC again, with Refresh off until it answers");

        // -- Tab --
        B.step("tab");
        var own = allStops().filter(function (x) { return !x.closest(".pr-dialog-layer"); });
        var lastOwn = own[own.length - 1], firstOwn = own[0];
        var after = allStops().filter(function (x) { return (lastOwn.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0; })[0];
        var into = !!after && !!after.closest(".pr-dialog-layer.beside");
        var tab = key(lastOwn, "Tab");
        var tabTo = document.activeElement === firstOwn;
        var shiftTab = key(null, "Tab", { shift: true });
        var shiftTo = document.activeElement === lastOwn;
        var ws = windowStops(f);
        var inTab = key(ws[ws.length - 1], "Tab");
        var inTo = document.activeElement === ws[0];
        out.notes.push("Tab past the page's last stop, whose next stop is in the window " + into + ": taken " + tab + ", to the page's first stop " + tabTo
            + ". Shift+Tab with nothing focused: taken " + shiftTab + ", to the page's last stop " + shiftTo
            + ". Tab on the window's last stop: taken " + inTab + ", to its first " + inTo + " of " + ws.length);

        // -- Chat Commands over it --
        B.step("chat commands");
        var r0 = picked(f)[0];
        if (r0) await realClick(r0, "the picked device");
        else f.focus();
        var had = document.activeElement;
        M.invoke(e(), "ManageChatCommands_Click");
        await B.waitFor(function () { return !!chatFrame(); }, 10000, "Chat Commands to show");
        var cl = layerOf(chatFrame());
        out.notes.push("under Chat Commands: the window off " + layerOf(f).hasAttribute("inert") + ", Chat Commands on " + !cl.hasAttribute("inert")
            + ", after the window " + ((layerOf(f).compareDocumentPosition(cl) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0)
            + ", the focus out of the window " + !layerOf(f).contains(document.activeElement));
        M.invoke(e().ChatCommandsDialog, "Cancel");
        await B.waitFor(function () { return !e().ChatCommandsDialog && !chatFrame(); }, 10000, "Chat Commands to close");
        await B.sleep(150);
        out.notes.push("Chat Commands closed: the window on " + !layerOf(f).hasAttribute("inert") + ", the focus back where it was in it " + (had !== document.body && document.activeElement === had));

        // -- Two windows --
        B.step("two windows");
        var left1 = f.getBoundingClientRect().left;
        await dragBy(q(".pr-dlg-title", f), -340, "the first window's title");
        out.notes.push("the first window dragged by " + Math.round(f.getBoundingClientRect().left - left1));
        var byMouse = uncovered(assign);
        if (byMouse) await realClick(assign, "Assign Shared Devices with a window up");
        else M.invoke(peer, "AssignmentsCommand");
        await B.waitFor(function () { return wins().length === 2 && frames().length === 2; }, 10000, "a second window");
        var d2 = wins()[1], f2 = frames()[1];
        out.notes.push("second window, opened by the mouse " + byMouse + ": " + besideNote(f2) + ", the first still on " + !layerOf(f).hasAttribute("inert"));
        await answer(d2, function () { return true; }, "the second window's answer");
        var left2 = f2.getBoundingClientRect().left;
        await dragBy(q(".pr-dlg-title", f2), 340, "the second window's title");
        var r1 = f.getBoundingClientRect(), r2 = f2.getBoundingClientRect();
        out.notes.push("the second window dragged by " + Math.round(r2.left - left2) + ", the two apart " + (r1.right <= r2.left));
        if (idx >= 0 && d2.ControllersBlockVisible === true && slotAt(d2, idx)) {
            B.step("the first window pressed");
            n0 = ask.got.length;
            var fa = newRows(d);
            await pressBox(f, d, idx, "the first window's box");
            var top1 = document.body.lastElementChild === layerOf(f);
            await answer(d, function () { return fa() && slotAt(d, idx).Assigned === !was; }, "the first window's set");
            var from1 = sent(ask, n0, "AssignmentClicked").map(function (a) { return whose(a, d, d2); });
            out.notes.push("a press on the first window's box with the second on top: the first came on top " + top1 + ", the click sent from " + from1.join(" ")
                + ", assigned " + (slotAt(d, idx).Assigned === true) + ", the second window still shows its old answer " + (slotAt(d2, idx).Assigned === was));
            fa = newRows(d);
            await pressBox(f, d, idx, "the first window's box again");
            await answer(d, function () { return fa() && slotAt(d, idx).Assigned === was; }, "the first window's clear");
            B.step("the second window's old answer");
            n0 = ask.got.length;
            var fb = newRows(d2);
            await pressBox(f2, d2, idx, "the second window's box");
            var top2 = document.body.lastElementChild === layerOf(f2);
            var checkedAtClick = boxFor(f2, d2, idx).checked;
            await answer(d2, function () { return fb(); }, "the second window's answer to its click");
            var s2 = slotAt(d2, idx);
            out.notes.push("the second window's click on its old answer: on top " + top2 + ", sent from " + sent(ask, n0, "AssignmentClicked").map(function (a) { return whose(a, d, d2); }).join(" ")
                + ", checked as clicked " + checkedAtClick + ", status " + kind(d2.StatusTextText) + ", assigned " + (s2 && s2.Assigned === true)
                + ", its box checked " + (boxFor(f2, d2, idx) && boxFor(f2, d2, idx).checked) + ", " + asHeld(d2, f2));
            if (kind(d2.StatusTextText) === "stale" && s2 && s2.Assigned === was && boxFor(f2, d2, idx).checked === was && differs(d2, f2).length === 0)
                record(76, "A click in a window on an answer the other PC's settings have changed since gets Settings changed on the other PC, with the controllers as that PC holds them, the box the click turned over turned back");
            if (s2 && s2.Assigned !== was) {
                fb = newRows(d2);
                await pressBox(f2, d2, idx, "the second window's box again");
                await answer(d2, function () { return fb() && slotAt(d2, idx).Assigned === was; }, "the second window's clear");
                out.notes.push("the second window's set put back " + (slotAt(d2, idx).Assigned === was));
            }
        }

        // -- Both closed --
        B.step("close both");
        n0 = ask.got.length;
        await realClick(footButtons(f2)[1], "the second window's Close");
        await B.waitFor(function () { return wins().length === 1 && frames().length === 1; }, 10000, "the second window to close");
        out.notes.push("Close pressed with the mouse in the second window: CloseClicked sent from " + sent(ask, n0, "CloseClicked").map(function (a) { return whose(a, d, d2); }).join(" ")
            + ", the focus to the first window " + f.contains(document.activeElement));
        record(27, "Close pressed with the mouse sends CloseClicked, which closes that window, and the focus goes to the window under it");
        await B.press(f, "Escape", "the first window");
        await B.waitFor(function () { return !wins().length && !frames().length; }, 10000, "the first window to close");
        out.notes.push("Escape in the first window: closed, the focus back on Assign Shared Devices " + (document.activeElement === assign));
    }

    // Allow Remote Assignment Changes on this board's paired row, pressed
    // with the mouse until it reads args.allow.
    async function allowRun() {
        await openRemoteLink();
        var want = args.allow === true, row = peerRows()[0];
        var input = q('label.switch-check-box input[aria-label="' + W.allow + '"]', row);
        if (!input) throw new Error("no Allow Remote Assignment Changes on the paired row");
        var peer = list(rl().TrustedPeers)[0];
        out.notes.push("paired rows " + peerRows().length + ", the switch at the start " + input.checked + ", the box " + (peer.AllowRemoteAssignments === true));
        if (input.checked !== want) await realClick(input.closest("label.switch-check-box"), "the switch");
        await B.waitFor(function () { return peer.AllowRemoteAssignments === want && input.checked === want; }, 10000, "the switch to read " + want);
        out.notes.push("the switch now " + input.checked + ", the box " + (peer.AllowRemoteAssignments === true));
    }

    // The window on a board the other one does not allow.
    async function deniedRun() {
        await openRemoteLink();
        var assign = await B.waitFor(assignButton, 30000, "Assign Shared Devices on an online paired PC");
        var w = await openByMouse(assign, 1, "Assign Shared Devices");
        var d = w.d, f = w.f;
        await answer(d, function () { return true; }, "the other PC's answer");
        var first = kind(d.StatusTextText);
        out.notes.push("answer: " + summary(d) + ", " + asHeld(d, f) + ", controllers shown on the page " + shows(q(".ra-controllers", f)));
        var rt = B.tap(d.$id, ["StatusTextText", "RefreshButtonIsEnabled"]);
        await realClick(q(".ra-refresh", f), "Refresh");
        await B.waitFor(function () { return rt.got.some(function (m) { return m.prop === "RefreshButtonIsEnabled" && m.value === true; }); }, 20000, "Refresh's answer");
        await B.sleep(200);
        var heard = rt.stop().map(function (m) { return m.prop === "StatusTextText" ? kind(m.value) : "refresh " + m.value; });
        out.notes.push("Refresh: heard " + heard.join(" ") + ", " + summary(d) + ", " + asHeld(d, f));
        if (first === "denied" && kind(d.StatusTextText) === "denied" && d.ControllersBlockVisible !== true && d.ProfileTextText === "" && differs(d, f).length === 0)
            record(76, "On a PC the other one does not allow assignment changes, the window says where to allow them, at the start and after Refresh, with no controllers and no profile");
        await realClick(footButtons(f)[1], "Close");
        await B.waitFor(function () { return !wins().length && !frames().length; }, 10000, "the window to close");
        out.notes.push("closed by Close");
    }

    async function leaveRun() {
        await B.waitFor(function () { return e().IsRemoteLinkRunning === true; }, 20000, "Remote Link to run");
        var peer = list(rl().TrustedPeers).filter(function (p) { return p.IsOnline === true; })[0];
        if (!peer) throw new Error("no paired PC is online");
        M.invoke(peer, "AssignmentsCommand");
        await B.waitFor(function () { return wins().length === 1 && frames().length === 1; }, 10000, "the window to show");
        await answer(wins()[0], function () { return true; }, "the other PC's answer");
        out.notes.push("left up: " + summary(wins()[0]));
    }

    async function firstRun() {
        var n = wins().length;
        await B.waitFor(function () { return frames().length === n && n > 0; }, 10000, "the window from the first graph");
        var d = wins()[0], f = frames()[0];
        var shown = wordsOf(d, f) && differs(d, f).length === 0 && layerOf(f).classList.contains("beside");
        out.notes.push("in the first graph " + n + ", " + besideNote(f) + ", words " + wordsOf(d, f) + ", " + summary(d) + ", " + asHeld(d, f));
        await realClick(footButtons(f)[1], "Close");
        await B.waitFor(function () { return !wins().length && !frames().length; }, 10000, "the window to close");
        out.notes.push("closed by Close");
        if (shown) record(1, "A window up shows on a page that opens while it is up, beside the page, as the box holds it, and Close closes it");
    }

    var stops = [], mode = args.mode || "main";
    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 280000);
        await B.waitFor(function () { return e() && e().$id !== undefined && rl() && rl().$id !== undefined; }, 20000, "the Dashboard and Settings");
        out.notes.push("mode " + mode + ", windows up in the first graph " + wins().length);
        if (mode === "first") await firstRun();
        else {
            if (wins().length) throw new Error("a window was up at the start");
            if (mode === "main") await mainRun();
            else if (mode === "allow") await allowRun();
            else if (mode === "denied") await deniedRun();
            else if (mode === "leave") await leaveRun();
            else throw new Error("no mode named " + mode);
        }
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        stops.forEach(function (s) { try { s(); } catch (x) { } });
        if (mode !== "leave" || !out.ok) {
            var left = wins();
            left.forEach(function (w) { M.invoke(w, "CloseClicked"); });
            if (left.length) {
                try { await B.waitFor(function () { return !wins().length; }, 10000, "the windows left to close"); } catch (x) { }
                out.notes.push("windows left up closed " + left.length + ", up now " + wins().length);
            }
        }
    }
    return out;
})()
