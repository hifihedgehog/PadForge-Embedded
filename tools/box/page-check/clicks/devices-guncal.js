// Clicks Gun Calibration on a light gun's row (pages/devices.js, the Settings
// card's GunRows, DevicesPage.xaml 2721-2736) and follows its four-target
// screen (pages/devices-gun.js, Views/GunCalibrationScreen.cs) on a box that
// reads a stand-in for the GunCon 2, 0B9A:016A. The stand-in plays the person
// with the gun: 1.5 s after a target is up it aims there and pulls the
// trigger. --set gives what it reads at the picture's left, right, top and
// bottom edges, { "edges": [200, 680, 30, 230] }.
//
// The run's headless Edge refuses the full screen (clicks/full-screen.js), so
// the run answers for the browser: it holds the element that asked and raises
// fullscreenchange. The run checks:
// - The row: PadForge's label, Calibrate, its tooltip in the box's words, the
//   range in use, and the reset.
// - A browser that refuses the full screen gets no screen from the box.
// - Escape, and the browser leaving the full screen, each close the screen on
//   the page and on the box with the range as it was.
// - Calibrate asks for the full screen first and the box for the calibration
//   after it. The window is white over the whole view with no pointer and
//   PadForge's words, and each of the four targets, a ring 48 across with four
//   arms, stands at its tenth of the view. After the fourth shot the window
//   is gone, the full screen is let go, the range in use is the one the
//   stand-in's edges give, and the keyboard is back on Calibrate.
// - The reset brings the starting range back.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/DevicesPage.xaml");
    var EDGES = args.edges || [200, 680, 30, 230];
    // PadForge's words (Strings.resx at bb59658c8, by line), but for the
    // tooltip, which is the box's (model/PlatformWords.cs).
    var LABEL = "Gun Calibration", CALIBRATE = "Calibrate";                                       // 1699-1700
    var TIP = "Turns this screen white and shows four targets in turn. Aim the gun at each target on its CRT and pull the trigger. "
        + "The gun has to be connected to this device.";
    var START = "Default aim range: X 175 to 720, Y 20 to 240";                                   // 1697
    var FITTED = "Calibrated aim range: X " + EDGES[0] + " to " + EDGES[1] + ", Y " + EDGES[2] + " to " + EDGES[3]; // 1698
    var SHOOT = "Aim the gun at the target and pull the trigger.", CANCEL = "Esc, A, or B cancels."; // 1706 and 1710
    var TARGETS = [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]];
    var startHash = location.hash;

    function list(v) { return Array.isArray(v) ? v : []; }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function shown(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function devices() { var r = M.root(); return r ? known(r.Devices) : null; }
    function held() { var vm = devices(); return vm ? known(vm.GunCalibrationSurface) : null; }
    function windowNow() { return document.querySelector(".gun-screen"); }
    function gunRows() { return document.querySelector("#page-devices .dv-settings .dv-settings-gun"); }
    function rowElOf(row) {
        var rows = document.querySelectorAll("#page-devices .dv-row");
        for (var i = 0; i < rows.length; i++) if (rows[i].boxRowView && rows[i].boxRowView.row === row) return rows[i];
        return null;
    }
    async function press(el, what) {
        B.reachable(el, what);
        await B.sleep(200);
        // The cards above fill in once the box has answered a pick, and move
        // what stands below them.
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    function near(a, b) { return Math.abs(a - b) <= 0.6; }

    var ownRequest = Element.prototype.requestFullscreen, ownExit = document.exitFullscreen;
    var full = null, asked = [], gives = true;
    function raise() { setTimeout(function () { document.dispatchEvent(new Event("fullscreenchange")); }, 0); }

    try {
        B.deadline(args.limitMs || 120000);
        check(document.fullscreenEnabled === true, "this browser gives a page no full screen at all");
        Object.defineProperty(document, "fullscreenElement", { configurable: true, get: function () { return full; } });
        Element.prototype.requestFullscreen = function () {
            asked.push(this.classList.contains("gun-screen") ? "window" : "other");
            if (!gives) return Promise.reject(new TypeError("not granted"));
            full = this;
            raise();
            return Promise.resolve();
        };
        document.exitFullscreen = function () {
            asked.push("exit");
            full = null;
            raise();
            return Promise.resolve();
        };

        B.step("the gun's row");
        var vm = await B.waitFor(devices, 15000, "the Devices view model");
        var row = await B.waitFor(function () {
            return list(vm.Devices).filter(function (r) { return r && r.IsOnline === true && r.VendorId === 0x0B9A && r.ProductId === 0x016A && rowElOf(r); })[0];
        }, 20000, "the stand-in's row");
        if (vm.SelectedDevice !== row || vm.PickedCount !== 1) {
            await press(rowElOf(row).querySelector(".dv-namecell") || rowElOf(row), "the row");
            await B.waitFor(function () { return vm.SelectedDevice === row && vm.PickedCount === 1; }, 8000, "the row's pick");
        }
        var part = await B.waitFor(function () { var g = gunRows(); return shown(g) ? g : null; }, 8000, "the gun's rows");
        var line = part.querySelector(".setting-row"), button = part.querySelector(".dv-gun-calibrate");
        var reset = part.querySelector(".quiet-reset"), range = part.querySelector(".dv-settings-note");
        check(line.querySelector(".dv-settings-label").textContent === LABEL, "the label reads otherwise");
        check(button.textContent === CALIBRATE && button.title === TIP, "Calibrate or its tooltip reads otherwise");
        await B.waitFor(function () { return !button.disabled; }, 5000, "Calibrate to turn on");
        if (row.GunCalibration) await press(reset, "the reset");
        await B.waitFor(function () { return range.textContent === START; }, 5000, "the starting range");
        var b = button.getBoundingClientRect(), l = line.getBoundingClientRect();
        check(b.height >= 36 && l.height >= 44, "Calibrate is " + b.height + " tall in a row of " + l.height);
        check(getComputedStyle(button).borderTopLeftRadius === "6px", "Calibrate's corners are not 6");
        out.records.push({ line: 2723, check: "Gun Calibration shows on the light gun's row with Calibrate on, its tooltip and the starting range "
            + "under it, and its reset" });

        B.step("a refused full screen");
        gives = false;
        await press(button, "Calibrate");
        await B.waitFor(function () { return asked.length === 1; }, 3000, "the browser to be asked");
        await B.sleep(600);
        check(!windowNow() && !held(), "a refused full screen left a screen up");
        gives = true;

        async function opens() {
            asked = [];
            await press(button, "Calibrate");
            await B.waitFor(function () { return windowNow() && held() && windowNow().querySelector(".gun-instruction").textContent; }, 5000, "the calibration screen");
            check(asked.join(",") === "window", "the press asked for " + asked.join(","));
            check(held().Page && full === windowNow(), "the screen came before the full screen");
        }
        async function closes(what) {
            await B.waitFor(function () { return !windowNow() && !held(); }, 4000, what + " to close the screen");
            check(range.textContent === START, what + " changed the range to: " + range.textContent);
        }

        B.step("Escape");
        await opens();
        await B.press(document.activeElement, "Escape", "Escape");
        await closes("Escape");
        check(asked.join(",") === "window,exit", "Escape left the full screen with " + asked.join(","));

        B.step("leaving the full screen");
        await opens();
        full = null;
        raise();
        await closes("leaving the full screen");
        check(asked.join(",") === "window", "the page asked again: " + asked.join(","));

        B.step("the four targets");
        await opens();
        var w = windowNow(), box = w.getBoundingClientRect(), look = getComputedStyle(w);
        check(box.left === 0 && box.top === 0 && box.width === innerWidth && box.height === innerHeight, "the window does not cover the view");
        check(look.backgroundColor === "rgb(255, 255, 255)" && look.cursor === "none", "the window is " + look.backgroundColor + " with the pointer " + look.cursor);
        check(document.elementFromPoint(innerWidth / 2, innerHeight / 2 - 200).closest(".gun-screen") === w, "something stands over the window");
        check(w.querySelector(".gun-instruction").textContent === SHOOT && w.querySelector(".gun-cancel").textContent === CANCEL
            && w.getAttribute("aria-label") === LABEL && !shown(w.querySelector(".gun-message")), "the window's words read otherwise");
        for (var n = 0; n < 4; n++) {
            var words = "Target " + (n + 1) + " of 4";
            await B.waitFor(function () { return w.querySelector(".gun-progress").textContent === words; }, 6000, words);
            var ring = w.querySelector(".gun-target circle").getBoundingClientRect(), all = w.querySelector(".gun-target").getBoundingClientRect();
            var x = TARGETS[n][0] * innerWidth, y = TARGETS[n][1] * innerHeight;
            check(near((ring.left + ring.right) / 2, x) && near((ring.top + ring.bottom) / 2, y) && near((all.left + all.right) / 2, x),
                words + " stands at " + (ring.left + ring.right) / 2 + ", " + (ring.top + ring.bottom) / 2 + " and not at " + x + ", " + y);
            check(Math.abs(all.width - 72) < 0.1 && w.querySelectorAll(".gun-target line").length === 4, "the target is " + all.width + " across");
        }
        await B.waitFor(function () { return !windowNow() && !held(); }, 6000, "the screen to close after the fourth shot");
        check(asked.join(",") === "window,exit", "the full screen was not let go: " + asked.join(","));
        await B.waitFor(function () { return range.textContent === FITTED; }, 3000, "the range " + EDGES.join(", ")).catch(function (e) {
            throw new Error(e.message + ", it reads " + range.textContent);
        });
        check(document.activeElement === button, "the keyboard is not back on Calibrate");
        out.records.push({ line: 2724, check: "Calibrate takes the full screen, answered as a browser answers it, and draws PadForge's white screen: "
            + "its words and the four targets in turn at a tenth from the view's edges. The stand-in gun shot each one, the screen closed, and the "
            + "range under Calibrate is the one its edges give. Escape and leaving the full screen cancel, and a refused full screen opens nothing" });

        B.step("the reset");
        await press(reset, "the reset");
        await B.waitFor(function () { return range.textContent === START; }, 3000, "the starting range back");
        out.records.push({ line: 2733, check: "The reset takes the calibrated range off, and the line under Calibrate gives the starting range again" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        if (held()) M.invoke(held(), "Escape");
        await B.sleep(200);
        Element.prototype.requestFullscreen = ownRequest;
        document.exitFullscreen = ownExit;
        delete document.fullscreenElement;
        if (location.hash !== startHash) location.hash = startHash;
    }
    if (!out.ok) out.records = [];
    return out;
})()
