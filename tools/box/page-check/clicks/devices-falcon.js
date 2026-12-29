// Drives a Novint Falcon on a box: Settings' Drive Novint Falcon with its
// two buttons (Views/SettingsPage.xaml 1280-1316, pages/settings.js), the
// Falcon's row on the Devices page with its line, its handle, its axes and
// its buttons, and Calibrate Reach (Views/DevicesPage.xaml 1098-1099,
// 1464-1476 and 2823-2831, pages/devices.js).
//
// The test setup has no Falcon and no copy of Force Dimension's library, so the
// run brings a stand-in for both: tools/linux-probe/dhd-standin.c, a library
// with the 17 calls PadForge makes, which answers for one Falcon whose
// handle swings by itself, 52 mm left and right, 31 mm up and down and 42 mm
// in and out, and whose four buttons go down in turn. --set-file gives
// { "sdk": the stand-in in a .tar.gz laid out as Force Dimension's SDK for
// Linux, in base64 }. The run checks:
// - The switch off shows no report and no buttons. On, it shows both, with
//   the words of the box (model/PlatformWords.cs) where PadForge's name
//   Windows' library, and the report says there is no library, and still
//   says so once PadForge has looked for one.
// - Get Force Dimension's SDK opens the download page's address.
// - Choose the SDK takes any file. A text file and a Windows library each
//   get their own words, in the wait color. The .tar.gz loads, and the report
//   is then the library's line alone in the quiet color.
// - The Falcon's row reads the homing words, then its rate. The handle's
//   dot, the three axes and the four buttons follow the stand-in.
// - Calibrate Reach measures the three swings, and the axes then fill their
//   range.
// - With a controller on the box, the row goes on it for three seconds and
//   off again, for the stand-in's own record of the forces it was given.
// - A wrong file after the good one leaves the Falcon open, and the report
//   has a second line that says so.
// - The switch's reset closes the Falcon and takes the report and the
//   buttons away.
//
// With { "sdk", "state": "none", "busy" or "refuse" } the stand-in's control
// file on the board holds that word for the run's whole time, so it opens
// nothing, and the run checks the report's second line for it alone. For
// "refuse" a USB device with a Falcon's ID must be on the board.
//
// With { "sdk", "part": "leave" } the run chooses the SDK, calibrates and
// leaves the switch on. After a restart of the box, { "sdk", "part": "kept" }
// checks that the box opened the Falcon again by itself with the library
// chosen and the reach measured, and turns the switch off.
//
// With { "part": "words" } and no SDK the run checks the row, its report and
// the address of the download button on a box that has no library, and
// chooses none.
//
// The switch must be off when the run starts, with no library chosen and no
// force-dimension folder beside the box's program. It ends off with the page
// where it started. The library stays in that folder, its path in the
// settings and the reach on the Falcon's record. Fresh settings alone do not
// take the library away: the box finds it in the folder at its next start,
// as it should for a user, and a second run then stops at its first step.
// Remove the folder and start the program again before each run.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/SettingsPage.xaml");
    var DEV = "Views/DevicesPage.xaml";
    var R = String.fromCharCode(0x2019), DOTS = String.fromCharCode(0x2026);
    // PadForge's words (Strings.resx at bb59658c8, by line): 6170, 6168,
    // 6159, 6144, 6152, 6163, 6210, 6211 and 6133-6135. The others are the
    // box's (model/PlatformWords.cs), in place of 6139-6143, 6147, 6149, 6153,
    // 6154, 6160, 6169 and 6171.
    var DRIVE = "Drive Novint Falcon", TITLE = "Novint Falcon", GET = "Get Force Dimension" + R + "s SDK";
    var CHOOSE = "Choose the SDK" + DOTS;
    var CHOOSE_TIP = "Takes Force Dimension" + R + "s SDK for Linux on aarch64 as you downloaded it, or the libdhd.so in it. PadForge loads this "
        + "copy in place of any other. A Falcon open on another copy closes and opens again on this one.";
    var GET_TIP = "Opens Force Dimension" + R + "s SDK download page in your browser. This device needs the SDK for Linux on aarch64. PadForge "
        + "loads the copy you choose and ships none of it.";
    var SWITCH_TIP = "Opens each Falcon through Force Dimension" + R + "s library. An open Falcon belongs to PadForge alone, so no other program "
        + "on this device can open it while this is on. Off, PadForge closes every Falcon.";
    var LABEL_TIP = "Plays games with a Novint Falcon through Force Dimension" + R + "s SDK, which you download from Force Dimension and choose "
        + "here. The handle is a stick, the grip" + R + "s four buttons are buttons, and PadForge puts the game" + R + "s rumble and effects on the "
        + "handle as force. The Novint Falcon card under each controller" + R + "s Rumble & Haptics sets how the Falcon feels.";
    var NONE = "No Force Dimension library on this device. Get the SDK for Linux on aarch64 from Force Dimension" + R + "s download page, then "
        + "choose the file you downloaded.";
    var NO_LIBRARY = "That file is not the Force Dimension library PadForge expects. Choose Force Dimension" + R + "s SDK for Linux on aarch64.";
    var OTHER_KIND = "That library is for another kind of computer. Choose Force Dimension" + R + "s SDK for Linux on aarch64.";
    var LOADED = "Force Dimension SDK stand-in, loaded from ", KEPT = "/force-dimension/libdhd.so.3.17.7";
    var NOT_USED = "The library you chose did not load, so PadForge uses the copy above.";
    var CLOSED = {
        none: "No Falcon found. Plug in its power and its USB cable.",
        busy: "A Falcon is open in another program on this device. Close it there.",
        refuse: "A Falcon is plugged in, and Force Dimension" + R + "s library could not open it: the stand-in was told to fail. Check its power and "
            + "its USB cable."
    };
    var HOME = "Falcon 4242: pull the handle all the way out, then push it all the way in, to home it", RATE = /^Falcon 4242: running at (\d\.\d) kHz$/;
    var CALIBRATE = "Calibrate Reach";
    var CALIBRATE_TIP = "Measures how far the handle travels. Move it to every edge of its reach for the four seconds the sweep runs. The forces "
        + "rest meanwhile.";
    var FIRST_REACH = "Reach: 60 mm left and right, 60 mm up and down, 60 mm in and out.", MOVE = "Move the handle to every edge of its reach" + DOTS;
    // 95 percent of each swing (FalconDevice.cs Measure).
    var MEASURED = "Calibrated. Reach: 49 mm left and right, 29 mm up and down, 40 mm in and out.";
    var AXES = ["Left/Right", "Up/Down", "In/Out"], PAGE = "https://www.forcedimension.com/software/sdk";
    var GROUPS = ["General", "Input", "Hardware", "Data"];
    var startHash = location.hash, start = null, group0 = null, picked0 = null, slotted = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function text(v) { return JSON.stringify(v); }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function shown(el) { return !!el && !el.hidden && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function vm() { var r = M.root(); return r && r.Main ? known(r.Main.Settings) : null; }
    function devices() { var r = M.root(); return r ? known(r.Devices) : null; }

    // The middle of el, once it has held still for 150 ms, then the mouse.
    async function press(el, what) {
        B.reachable(el, what);
        var r = null, still = 0;
        await B.waitFor(function () {
            var now = el.getBoundingClientRect();
            still = r && now.left === r.left && now.top === r.top && now.width === r.width ? still + 1 : 0;
            r = now;
            return still >= 3;
        }, 5000, what + " to hold still");
        B.reachable(el, what);
        r = el.getBoundingClientRect();
        var x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }

    // -- The Settings row --

    function switchOf() { var i = q('input[type="checkbox"][aria-label="' + DRIVE + '"]'); return i && i.closest("label"); }
    function item() { var s = switchOf(); return s && s.closest(".st-item"); }
    function statusEl() { return q(".st-row-status", item()); }
    function buttonsLine() { return q(".st-under-buttons", item()); }
    function button(words) { return qa("button", buttonsLine()).filter(function (b) { return b.textContent === words; })[0] || null; }

    async function boxReads(prop, want, what) {
        await B.waitFor(function () { return vm()[prop] === want; }, 8000, prop + " " + text(want) + " " + what);
        var f = await B.fresh(), got = f.get(vm().$id, prop);
        check(got === want, "a fresh connection reads " + prop + " " + text(got) + " " + what);
    }
    async function toSettings() {
        location.hash = "#/settings";
        await B.waitFor(function () { return vm() && switchOf(); }, 20000, DRIVE + "'s row");
        if (qa(".st-groups > section.st-group")[GROUPS.indexOf("Hardware")].hidden) {
            await press(qa(".st-group-list .st-group-button")[GROUPS.indexOf("Hardware")], "Hardware's button");
            await boxReads("SelectedSettingsGroup", "Hardware", "after Hardware's button");
        }
        await B.waitFor(function () { return shown(switchOf()); }, 5000, DRIVE + "'s switch to show");
    }
    async function turnOn() {
        await press(switchOf(), DRIVE + "'s switch");
        await boxReads("NovintFalconEnabled", true, "after the switch");
        check(q("input", switchOf()).checked, "the switch does not show on");
    }
    async function resetSwitch() {
        await press(q('button[data-setting-label="' + DRIVE + '"]', item()), DRIVE + "'s reset");
        await boxReads("NovintFalconEnabled", false, "after the row's reset");
        await B.waitFor(function () { return vm().FalconStatus === "" && !shown(statusEl()) && !shown(buttonsLine()); }, 8000,
            "the report and the buttons to go");
    }
    // The report: its lines in order, PadForge's first one matched by its
    // start and end when it names the copy, shown politely, each on a line of
    // its own, in the wait color while it warns.
    function lines() { return str(vm().FalconStatus).split(/\r?\n/); }
    async function reports(want, warns, what) {
        await B.waitFor(function () { return text(lines()) === text(want); }, 45000, what).catch(function (e) {
            throw new Error(e.message + ", the report has " + lines().length + " lines, the last " + text(lines().slice(-1)[0]));
        });
        await B.waitFor(function () { return vm().FalconStatusIsWarning === warns; }, 4000, what + ", its warning " + warns);
        await B.sleep(150);
        var st = statusEl();
        check(shown(st) && st.getAttribute("aria-live") === "polite" && text(st.textContent.split(/\r?\n/)) === text(want), "the row does not show " + what);
        check(st.classList.contains("st-wait") === warns, "the report's color does not follow its warning, for " + what);
        var range = document.createRange(), tops = {};
        range.selectNodeContents(st);
        Array.prototype.forEach.call(range.getClientRects(), function (r) { tops[Math.round(r.top)] = 1; });
        check(Object.keys(tops).length >= want.length, "the report shows " + want.length + " lines in " + Object.keys(tops).length);
    }
    // The report says there is no library before PadForge has looked for one
    // (FalconSweepStatus.None) and after a look that found none. PadForge
    // looks as the switch goes on, or three seconds after its last look
    // (InputManager.FalconSweep), so words that stand for eight seconds are
    // the answer of a look.
    async function noLibrary() {
        await reports([NONE], true, "the words for no library");
        for (var until = Date.now() + 8000; Date.now() < until; await B.sleep(100)) {
            var now = lines();
            if (text(now) === text([NONE])) continue;
            throw new Error("the box finds a library before this run chose one, and the report reads " + text(now[0])
                + ". Remove the force-dimension folder beside the program and start the program again before this run");
        }
        await reports([NONE], true, "the words for no library after a look for one");
        // On a narrower page they stand under the switch, never in a column
        // too narrow to read.
        var st = statusEl(), row = st.closest(".setting-row");
        for (var wide of [1024, 700, 360]) {
            await B.viewSize(wide, 900);
            await B.rowHolds(row, [q(".st-label", row), switchOf(), st, q(".quiet-reset", row)], "the report's row at " + wide);
            check(st.getBoundingClientRect().width >= 160, "the report has " + Math.round(st.getBoundingClientRect().width) + " pixels at " + wide);
        }
        await B.viewSize();
    }
    // The copy's path is in the box's own folder, wherever that is.
    function loadedLine() {
        var l = lines()[0];
        return l.indexOf(LOADED) === 0 && l.slice(-KEPT.length) === KEPT ? l : null;
    }

    var ownClick = HTMLInputElement.prototype.click, ownOpen = window.open, offered = null;
    // The computer's file picker answered with one file.
    async function choose(file, what) {
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownClick.apply(this, arguments);
            HTMLInputElement.prototype.click = ownClick;
            offered = this.accept;
            var input = this, dt = new DataTransfer();
            dt.items.add(file);
            input.files = dt.files;
            setTimeout(function () { input.dispatchEvent(new Event("change")); }, 0);
        };
        var heard = B.asks(["PickFalconLibrary_Click"]);
        try {
            await press(button(CHOOSE), CHOOSE);
            await B.waitFor(function () { return heard.got.length; }, 8000, what + " to reach the box");
        } finally {
            heard.stop();
        }
        check(heard.got.length === 1 && heard.got[0].id === vm().$id && str(heard.got[0].arg && heard.got[0].arg.token).length > 0,
            "the button sent " + heard.got.length + " calls for " + what);
        check(offered === "", "the file picker offers only " + offered);
    }
    function sdkFile() {
        var bin = atob(args.sdk), b = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
        return new File([b], "sdk-3.17.7-linux-aarch64-gcc.tar.gz", { type: "application/gzip" });
    }

    async function settingsRow() {
        await toSettings();
        var label = q(".st-label", item());
        check(!!label && label.textContent === DRIVE && label.title === LABEL_TIP, "the row's label or its tooltip is not the box's");
        check(switchOf().title === SWITCH_TIP, "the switch's tooltip is not the box's");
        check(vm().NovintFalconEnabled === false && !q("input", switchOf()).checked, "the switch is on at the start");
        check(!shown(statusEl()) && !shown(buttonsLine()), "the report or the buttons show with the switch off");
        await turnOn();
        await B.waitFor(function () { return shown(buttonsLine()); }, 5000, "the buttons");
        check(text(qa("button", buttonsLine()).map(function (b) { return b.textContent; })) === text([CHOOSE, GET]), "the buttons are not Choose and Get");
        check(button(CHOOSE).title === CHOOSE_TIP && button(GET).title === GET_TIP, "a button's tooltip is not the box's");
        // The row's own margin of 2 and the panel's 2 (SettingsPage.xaml 21-23
        // and 1303), and 12 after each button.
        var row = q(".setting-row", item()).getBoundingClientRect(), first = button(CHOOSE).getBoundingClientRect(), second = button(GET).getBoundingClientRect();
        check(Math.abs(first.top - row.bottom - 4) < 1 && Math.abs(second.left - first.right - 12) < 1, "the buttons stand " + (first.top - row.bottom)
            + " under the row and " + (second.left - first.right) + " apart");
        await noLibrary();
    }

    // The Falcon's row and its line.
    function falcon() {
        return list(devices().Devices).filter(function (r) { return r && r.IsOnline === true && r.VendorId === 0x0403 && r.ProductId === 0xCB48; })[0] || null;
    }
    // The stand-in's row, online or not, told from a real Falcon's by its
    // serial number (tools/linux-probe/dhd-standin.c).
    function standIn() {
        return list(devices().Devices).filter(function (r) { return r && r.VendorId === 0x0403 && r.ProductId === 0xCB48 && r.SerialNumber === "4242"; })[0] || null;
    }
    function rowElOf(r) { return qa("#page-devices .dv-row").filter(function (e) { return e.boxRowView && e.boxRowView.row === r; })[0] || null; }
    function onPage(words) { return qa("#page-devices *").some(function (e) { return e.children.length === 0 && e.textContent === words && shown(e); }); }
    function tools() { return qa("#page-devices .dv-settings .dv-tools .dv-device-button").filter(shown); }
    function reachEl() { return q("#page-devices .dv-falcon-reach"); }
    // An axis takes no room of its own, its parts do (pages/devices.css).
    function axes() { return qa("#page-devices .dv-axis").filter(function (a) { return shown(q(".dv-axisname", a)); }); }
    function cells() { return qa("#page-devices .dv-buttoncell").filter(shown); }

    // What the axes, the dot and the buttons do over ms.
    async function watch(ms) {
        var seen = { low: [1e9, 1e9, 1e9], high: [-1, -1, -1], x: [9, -9], y: [9, -9], held: [], most: 0 }, dot = q("#page-devices .dv-falconbox .dv-touchdot");
        for (var until = Date.now() + ms; Date.now() < until; await B.sleep(25)) {
            axes().forEach(function (a, i) {
                var v = parseInt(q(".dv-axisraw", a).textContent.replace(/[^0-9]/g, ""), 10);
                seen.low[i] = Math.min(seen.low[i], v);
                seen.high[i] = Math.max(seen.high[i], v);
            });
            var x = parseFloat(dot.style.getPropertyValue("--x")), y = parseFloat(dot.style.getPropertyValue("--y"));
            seen.x = [Math.min(seen.x[0], x), Math.max(seen.x[1], x)];
            seen.y = [Math.min(seen.y[0], y), Math.max(seen.y[1], y)];
            var down = cells().map(function (c, i) { return c.classList.contains("held") ? i : -1; }).filter(function (i) { return i >= 0; });
            seen.most = Math.max(seen.most, down.length);
            if (down.length === 1 && seen.held[seen.held.length - 1] !== down[0]) seen.held.push(down[0]);
        }
        return seen;
    }
    // An axis at a share of its range, both ways, within 2 percent of it.
    function spans(seen, i, share, what) {
        var low = 32768 - share * 32767, high = 32768 + share * 32767;
        check(Math.abs(seen.low[i] - low) < 1400 && Math.abs(seen.high[i] - high) < 1400, AXES[i] + " went " + seen.low[i] + " to " + seen.high[i]
            + " " + what + ", not " + Math.round(low) + " to " + Math.round(high));
    }

    async function devicesPage() {
        var v = devices();
        picked0 = v.SelectedDevice || null;
        location.hash = "#/devices";
        await B.waitFor(function () { return shown(document.getElementById("page-devices")); }, 8000, "the Devices page");
        var r = await B.waitFor(function () { var x = falcon(); return x && rowElOf(x) ? x : null; }, 15000, "the Falcon's row");
        check(r.DeviceName === "Novint Falcon", "the row is named " + str(r.DeviceName));
        await press(q(".dv-namecell", rowElOf(r)) || rowElOf(r), "the Falcon's row");
        await B.waitFor(function () { return v.SelectedDevice === r && v.PickedCount === 1; }, 8000, "the row's pick");
        await B.waitFor(function () { return r.FalconLine === HOME && onPage(HOME); }, 5000, "the homing words, the line reads " + text(r.FalconLine));
        await B.waitFor(function () { return RATE.test(str(r.FalconLine)) && onPage(r.FalconLine); }, 25000, "the rate");
        var khz = parseFloat(RATE.exec(r.FalconLine)[1]);
        check(khz >= 0.8 && khz <= 1.1, "the Falcon runs at " + khz + " kHz");
        out.notes.push("the Falcon runs at " + khz + " kHz");

        var names = function () { return text(axes().map(function (a) { return q(".dv-axisname", a).textContent; })); };
        await B.waitFor(function () { return names() === text(AXES); }, 5000, "PadForge's names for the axes").catch(function (e) {
            throw new Error(e.message + ", they read " + names());
        });
        // PadForge numbers a raw button by its place in the state, from 0
        // (DevicesViewModel.cs 1142-1152).
        check(text(cells().map(function (c) { return c.textContent; })) === text(["0", "1", "2", "3"]), "the buttons are not 0 to 3");
        check(v.IsFalconDevice === true && onPage("Handle"), "the handle is not shown");
        // Half the stand-in's eight seconds are the buttons' turns.
        var seen = await watch(9000);
        // Full at 85 percent of a reach of 60 mm (FalconFeels.cs 80 and
        // 115-120), and In/Out at the whole of it.
        spans(seen, 0, 1, "before the calibration");
        spans(seen, 1, 31 / 60 / 0.85, "before the calibration");
        spans(seen, 2, 42 / 60, "before the calibration");
        check(seen.x[0] < 0.03 && seen.x[1] > 0.97 && Math.abs(seen.y[0] - 0.196) < 0.03 && Math.abs(seen.y[1] - 0.804) < 0.03, "the handle's dot went "
            + text(seen.x) + " and " + text(seen.y));
        check(seen.most === 1 && ["0,1,2,3", "1,2,3,0", "2,3,0,1", "3,0,1,2"].some(function (o) { return seen.held.join(",").indexOf(o) >= 0; }),
            "the buttons went " + seen.held.join(", ") + ", " + seen.most + " at a time");

        // Calibrate Reach.
        var t = await B.waitFor(function () { var a = tools(); return a.length === 1 && a[0].textContent === CALIBRATE ? a[0] : null; }, 5000,
            CALIBRATE + " alone among the tools");
        check(t.title === CALIBRATE_TIP, "the button's tooltip is not PadForge's");
        var line = reachEl();
        check(shown(line) && line.getAttribute("aria-live") === "polite" && line.textContent === FIRST_REACH, "the reach reads " + text(line && line.textContent));
        var gap = line.getBoundingClientRect().top - parseFloat(getComputedStyle(line).top) - t.getBoundingClientRect().bottom;
        check(Math.abs(gap - 8) < 1, "the reach stands " + gap + " under the tools");
        var heard = B.asks(["FalconCalibrate_Click"]);
        try {
            await press(t, CALIBRATE);
            await B.waitFor(function () { return line.textContent === MOVE; }, 3000, "the words to move the handle");
            await B.waitFor(function () { return line.textContent === MEASURED; }, 8000, "the measured reach").catch(function (e) {
                throw new Error(e.message + ", it reads " + text(line.textContent));
            });
        } finally {
            heard.stop();
        }
        check(heard.got.length === 1 && heard.got[0].id === v.$id && heard.got[0].arg === undefined, "the button sent " + heard.got.length + " calls");
        // As long as before it, since a slow page misses a swing's end.
        seen = await watch(9000);
        AXES.forEach(function (_, i) { spans(seen, i, 1, "after the calibration"); });

        // On a controller for three seconds, where the box has one.
        var chip = list(v.ActiveSlotItems)[0], chipEl = qa("#page-devices .dv-chip").filter(shown)[0];
        if (chip && chipEl && chip.IsAssigned !== true) {
            slotted = chip;
            await press(chipEl, "the first controller's chip");
            await B.waitFor(function () { return chip.IsAssigned === true && chipEl.classList.contains("checked"); }, 5000, "the Falcon on the controller");
            await B.sleep(3500);
            await press(chipEl, "the first controller's chip");
            // A lit chip asks before it takes the device off.
            await press(await B.waitFor(function () { return document.querySelectorAll(".cf-dialog .pr-dlg-foot > button")[1]; }, 3000, "the question's Unassign"), "Unassign");
            await B.waitFor(function () { return chip.IsAssigned !== true; }, 5000, "the Falcon off the controller");
            slotted = null;
            out.notes.push("the Falcon was on a controller for 3.5 s");
        } else out.notes.push("the box has no controller to put the Falcon on");
    }

    // The row with no library, and the address its button opens.
    async function rowAlone() {
        await settingsRow();

        window.open = function (url, target, features) { window.__falconOpened = [url, target, features]; return null; };
        await press(button(GET), GET);
        await B.waitFor(function () { return window.__falconOpened; }, 5000, "the download page's address");
        window.open = ownOpen;
        check(text(window.__falconOpened) === text([PAGE, "_blank", "noopener,noreferrer"]), "the address opened is " + text(window.__falconOpened));
    }

    async function words() {
        await rowAlone();
        await resetSwitch();
        out.notes.push("the row, its report and the download page's address were read with no library, and none was chosen");
    }

    async function whole() {
        await rowAlone();

        await choose(new File(["This is a text file.\n"], "box-click.txt", { type: "text/plain" }), "a text file");
        await reports([NO_LIBRARY], true, "the words for a file that is no library");
        await choose(new File([new Uint8Array([0x4D, 0x5A, 0x90, 0, 3, 0, 0, 0, 4, 0, 0, 0, 255, 255, 0, 0, 184, 0, 0, 0, 0, 0, 0, 0])], "dhd64.dll"),
            "a Windows library");
        await reports([OTHER_KIND], true, "the words for a library of another system");
        await choose(sdkFile(), "the SDK");
        await B.waitFor(function () { return loadedLine() && lines().length === 1; }, 20000, "the library to load and the Falcon to open").catch(function (e) {
            throw new Error(e.message + ", the report has " + lines().length + " lines, the last " + text(lines().slice(-1)[0]));
        });
        await reports([loadedLine()], false, "the library's line alone");
        await devicesPage();

        await toSettings();
        await choose(new File(["This is another text file.\n"], "box-click-two.txt", { type: "text/plain" }), "a second text file");
        await B.waitFor(function () { return lines().length === 2; }, 20000, "the report's second line");
        await reports([loadedLine(), NOT_USED], true, "the words for a choice that was not used");
        check(!!falcon(), "the wrong file closed the Falcon");
        await resetSwitch();
        await B.waitFor(function () { return !falcon(); }, 10000, "the Falcon's row to go offline");

        var how = "Run with a stand-in for Force Dimension's library that answers for one scripted Falcon";
        out.records.push({ line: 1271, check: "Drive Novint Falcon sets NovintFalconEnabled, read on a fresh connection, and shows its report and two "
            + "buttons while it is on. Get Force Dimension's SDK opens the download page's address in a new tab. Choose the SDK posts any file: a text file, "
            + "a Windows library and the SDK's .tar.gz each get their words, politely, in the wait color unless the library loaded and a Falcon is open. A "
            + "wrong file after a good one leaves the Falcon open and adds a line that says so. The row's reset closes the Falcon. " + how });
        out.records.push({ line: 2817, file: DEV, check: "Calibrate Reach shows alone among an open Falcon's tools with PadForge's tooltip and the reach under "
            + "it. Its click sends FalconCalibrate_Click, the line asks for the handle to be moved, and four seconds later it reads the three swings the "
            + "stand-in makes, 49, 29 and 40 mm, after which each axis fills its range. The row's line reads the homing words and then the rate, and the "
            + "handle's dot, the three axes by PadForge's names and the four buttons follow the stand-in. " + how });
    }

    // What a restart keeps, in two runs with the restart between them.
    async function leave() {
        await settingsRow();
        await choose(sdkFile(), "the SDK");
        await B.waitFor(function () { return loadedLine() && lines().length === 1; }, 20000, "the library to load and the Falcon to open");
        await devicesPage();
        start = null;
        out.notes.push("left on, with the library chosen and the reach measured");
    }
    async function kept() {
        await toSettings();
        check(vm().NovintFalconEnabled === true && q("input", switchOf()).checked && shown(buttonsLine()), "the switch is not on after the restart");
        await B.waitFor(function () { return loadedLine() && lines().length === 1; }, 30000, "the library to load and the Falcon to open by themselves");
        await reports([loadedLine()], false, "the library's line alone after the restart");
        var v = devices();
        picked0 = v.SelectedDevice || null;
        location.hash = "#/devices";
        var r = await B.waitFor(function () { var x = falcon(); return x && rowElOf(x) ? x : null; }, 15000, "the Falcon's row");
        await press(q(".dv-namecell", rowElOf(r)) || rowElOf(r), "the Falcon's row");
        await B.waitFor(function () { return shown(reachEl()) && reachEl().textContent === MEASURED.replace("Calibrated. ", ""); }, 8000,
            "the reach measured before the restart, it reads " + text(reachEl() && reachEl().textContent));
        await toSettings();
        await resetSwitch();
        out.notes.push("the restart kept the switch, the library and the reach");
    }

    // The report for a Falcon that does not open.
    async function closed(state) {
        await settingsRow();
        await choose(sdkFile(), "the SDK");
        await B.waitFor(function () { return loadedLine() && lines().length === 2; }, 20000, "the library's line and why no Falcon opened").catch(function (e) {
            throw new Error(e.message + ", the report has " + lines().length + " lines, the last " + text(lines().slice(-1)[0]));
        });
        await reports([loadedLine(), CLOSED[state]], true, "the words for a Falcon that did not open");
        check(!falcon(), "a Falcon is open");
        await resetSwitch();
        out.notes.push(state + ": the report's second line is the box's");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        var parts = { leave: leave, kept: kept, words: words };
        if ((!args.sdk && args.part !== "words") || (args.state && !CLOSED[args.state]) || (args.part && !parts[args.part]))
            throw new Error("--set-file gives no sdk, or --set names an unknown state or part");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () { return vm() && devices(); }, 20000, "the graph");
        check(!vm().SettingsSearchText, "the box holds search words");
        group0 = vm().SelectedSettingsGroup;
        start = vm().NovintFalconEnabled;
        await (args.state ? closed(args.state) : args.part ? parts[args.part]() : whole());
        out.ok = true;
    } catch (err) {
        out.ok = false;
        out.error = String(err && err.message || err);
    } finally {
        try {
            HTMLInputElement.prototype.click = ownClick;
            window.open = ownOpen;
            if (slotted && slotted.IsAssigned === true) { M.invoke(devices(), "ToggleSlotCommand", slotted.PadIndex); await B.sleep(400); }
            if (vm() && (start === false || args.part === "kept") && vm().NovintFalconEnabled !== false) M.set(vm(), "NovintFalconEnabled", false);
            // The stand-in's row goes once its Falcon is closed, but for the
            // part that leaves it for a restart. PadForge keeps every device
            // it has seen, and the review of a problem recording looks for
            // each one's serial number in every line it keeps. These four
            // digits turn up in the time of a line, and the recording then
            // cannot be saved.
            if (vm() && devices() && standIn() && !(args.part === "leave" && out.ok)) {
                await B.waitFor(function () { return vm().NovintFalconEnabled === false && standIn().IsOnline !== true; }, 10000, "the stand-in's Falcon to close");
                M.invoke(devices(), "RemoveDevice", standIn());
                await B.waitFor(function () { return !standIn(); }, 5000, "the stand-in's row to leave the list");
            }
            if (vm() && group0 && vm().SelectedSettingsGroup !== group0) M.set(vm(), "SelectedSettingsGroup", group0);
            var dv = devices();
            if (dv && picked0 && list(dv.Devices).indexOf(picked0) >= 0) M.invoke(dv, "SetPicked", [picked0]);
            location.hash = startHash;
        } catch (err2) {
            out.ok = false;
            out.error = (out.error ? out.error + ", and " : "") + "clean-up: " + String(err2 && err2.message || err2);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
