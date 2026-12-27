// Reads the Devices page's Test Inputs card (DevicesPage.xaml 1281-2357 at b09a9a31c)
// against the box's own values, with the first connected device that is
// not hidden picked. Picking writes no setting, so it runs on any box.
// It checks these.
// - The card shows while ShowTestCard holds, its title is Test Inputs, and
//   the gamepad test shows while ShowGamepadTest holds.
// - Each stick's picture tells where the stick is as "X n%, Y n%", its dot
//   and line placed as NormToCanvasConverter places them.
// - Each trigger's percent and bar are the box's value, tertiary at 0.
// - The held buttons' chips are TestPressed's names, and None shows while
//   NothingPressed holds.
// - More shows for a gamepad, whose hint names the full readout, and for any
//   other device with names scripts use for its controls, whose hint names
//   those (TestMore, 2331-2346). The readout stands under More for a gamepad
//   and in the card for any other device.
// - Opened, the readout has a row for each of RawAxes with its raw value
//   and bar, a cell for each of RawButtons, a compass for each of RawPovs,
//   the motion sensors' values to three places, the touchpad's name, and a
//   row for each voice phrase. A device with buttons of its own names has a
//   row for each by its name, and no axes and no numbered buttons
//   (ShowNamedButtons, 1505, 1620 and 2220).
// - The names scripts use stand under More as the box's ScriptControlNames,
//   while the device has any (2350-2353).
// - Test Rumble stands while the device has a rumble to test (CanTestRumble).
//   The run says both in the box's place.
// The notes name no device: they give counts and kinds only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("Views/DevicesPage.xaml");

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { return !!el && !el.hidden && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    var K = window.BoxPadKit;
    function p0(v) {
        var n = parseInt(K.fixedF(Math.abs(v), 2).replace(".", ""), 10);
        return (v < 0 || (v === 0 && 1 / v < 0) ? "-" : "") + n + "%";
    }
    function near(a, b) { return Math.abs(a - b) < 1e-9; }
    // The kinds whose readout shows no axes (1477-1511, 1524-1558) and no
    // numbered buttons (1595-1629, 1637-1671).
    var NO_AXES = ["IsKeyboardDevice", "IsMouseDevice", "IsTouchpadDevice", "IsMidiDevice", "IsAnalogKeyboardDevice",
        "IsNfcDevice", "IsMicrophoneDevice", "IsConsumerDevice", "IsHeadsetMotionDevice", "ShowNamedButtons", "IsSystemMotionDevice"];
    var NO_BUTTONS = ["IsKeyboardDevice", "IsMouseDevice", "IsMidiDevice", "IsAnalogKeyboardDevice", "IsNfcDevice",
        "IsMicrophoneDevice", "IsConsumerDevice", "IsHeadsetMotionDevice", "ShowNamedButtons", "IsSystemMotionDevice", "IsHeadTrackerDevice"];
    function drawn(vm, items, hiddenFor) { return hiddenFor.some(function (n) { return vm[n] === true; }) ? [] : list(items); }

    try {
        B.deadline(100000);
        location.hash = "#/devices";
        var vm = await B.waitFor(function () { var r = M.root(); return r && r.Devices; }, 20000, "Root.Devices");
        var pick = list(vm.Devices).filter(function (r) { return r && r.IsOnline === true && r.IsHiddenFromList !== true; })[0];
        if (!pick) throw new Error("no connected device to pick");
        if (vm.SelectedDevice !== pick) M.invoke(vm, "SetPicked", [pick]);
        await B.waitFor(function () { return vm.SelectedDevice === pick; }, 8000, "the pick");
        var can = pick.CanTestRumble === true;
        for (var t = 0; t < 3; t++) {
            var now = [!can, can, can][t];
            if (t < 2) M.receive({ op: "change", id: pick.$id, prop: "CanTestRumble", value: now });
            await B.waitFor(function () { return shown(document.querySelector("#page-devices .dv-rumble")) === now; }, 4000,
                "Test Rumble to " + (now ? "stand while the device has a rumble to test" : "go while it has none"));
        }
        var card = await B.waitFor(function () {
            var c = document.querySelector("#page-devices .dv-test");
            return vm.ShowTestCard === true ? (shown(c) ? c : null) : (c && !shown(c) ? c : null);
        }, 8000, "the Test Inputs card to follow ShowTestCard");
        if (vm.ShowTestCard !== true) {
            out.notes.push("the picked device's ShowTestCard is false and the card is hidden");
            out.ok = true;
            return out;
        }
        var title = card.querySelector(".dv-test-title");
        if (!title || title.textContent !== "Test Inputs") throw new Error("the card's title reads " + (title && title.textContent));
        // The box empties the card's members at a pick and fills them after,
        // and the page draws them at its next frame. The card is read once
        // its kind has held still for half a second.
        var pad = card.querySelector(".dv-gamepad"), kind = null, since = 0;
        await B.waitFor(function () {
            var now = [shown(pad), vm.ShowGamepadTest === true, list(vm.RawAxes).length, list(vm.RawButtons).length].join("/");
            if (now !== kind) { kind = now; since = Date.now(); }
            return Date.now() - since > 500;
        }, 8000, "the card to hold still after the pick");
        var gamepad = vm.ShowGamepadTest === true;
        if (shown(pad) !== gamepad) throw new Error("the gamepad test is " + (shown(pad) ? "shown" : "hidden") + " while ShowGamepadTest is " + gamepad);
        out.notes.push("kind: " + (gamepad ? "gamepad" : "other") + ", axes " + list(vm.RawAxes).length + ", buttons " + list(vm.RawButtons).length
            + ", hats " + list(vm.RawPovs).length + ", gyro " + (vm.HasGyroData === true) + ", accel " + (vm.HasAccelData === true)
            + ", touchpad " + (vm.HasTouchpadData === true) + ", voice " + list(vm.VoicePhrases).length);

        // Let a frame pass with no change between the box's values and the
        // page's, then read both.
        async function settled(read) {
            for (var i = 0; i < 40; i++) {
                var a = read();
                await B.sleep(60);
                var b = read();
                if (a === b) return b;
            }
            throw new Error("the values did not hold still for a frame");
        }

        if (gamepad) {
            B.step("the sticks");
            var sticks = card.querySelectorAll(".dv-stick");
            if (sticks.length !== 2) throw new Error(sticks.length + " stick pictures");
            var pairs = [["Left Thumbstick", "TestLeftX", "TestLeftY"], ["Right Thumbstick", "TestRightX", "TestRightY"]];
            for (var s = 0; s < 2; s++) {
                var el = sticks[s], pr = pairs[s];
                var said = await settled(function () { return el.getAttribute("aria-description") + "|" + vm[pr[1]] + "|" + vm[pr[2]]; });
                var x = vm[pr[1]], y = vm[pr[2]];
                if (el.getAttribute("aria-label") !== pr[0]) throw new Error("stick " + s + " is named " + el.getAttribute("aria-label"));
                var want = "X " + p0(x) + ", Y " + p0(y);
                if (said.split("|")[0] !== want) throw new Error(pr[0] + " says " + said.split("|")[0] + ", not " + want);
                var dot = el.querySelector(".dv-stick-dot"), line = el.querySelector(".dv-stick-line");
                var dx = Math.min(Math.max(x * 80 - 6, 0), 68) + 6, lx = Math.min(Math.max(x * 80, 0), 80);
                if (!near(+dot.getAttribute("cx"), dx) || !near(+line.getAttribute("x2"), lx)) throw new Error(pr[0] + "'s dot or line is off its place");
            }
            out.notes.push("both sticks name themselves and tell their places as the box's values give them");

            B.step("the triggers");
            var trig = card.querySelectorAll(".dv-trigger");
            var tpairs = [["Left Trigger", "TestLeftTrigger"], ["Right Trigger", "TestRightTrigger"]];
            for (var t = 0; t < 2; t++) {
                var row = trig[t], tp = tpairs[t];
                var text = await settled(function () { return row.querySelector(".dv-trigger-value").textContent + "|" + vm[tp[1]]; });
                var v = vm[tp[1]];
                if (row.querySelector(".dv-trigger-name").textContent !== tp[0]) throw new Error("trigger " + t + " is named wrongly");
                if (text.split("|")[0] !== p0(v)) throw new Error(tp[0] + " reads " + text.split("|")[0] + ", not " + p0(v));
                var bar = row.querySelector(".dv-activity");
                if (!near(+bar.getAttribute("aria-valuenow"), Math.min(Math.max(v, 0), 1))) throw new Error(tp[0] + "'s bar is at " + bar.getAttribute("aria-valuenow"));
                if (row.querySelector(".dv-trigger-value").classList.contains("rest") !== (v === 0)) throw new Error(tp[0] + "'s percent has the wrong color");
                out.records.push({ line: t === 0 ? 1373 : 1401, check: tp[0] + "'s bar and percent follow the box's " + tp[1] });
            }
            out.notes.push("both triggers read the box's values, " + p0(vm.TestLeftTrigger) + " and " + p0(vm.TestRightTrigger));

            B.step("the held buttons");
            var none = card.querySelector(".dv-pressed-none");
            var chipsText = await settled(function () {
                return Array.prototype.map.call(card.querySelectorAll(".dv-pressed-word"), function (c) { return c.textContent; }).join(",") + "|" + list(vm.TestPressed).join(",");
            });
            if (chipsText.split("|")[0] !== chipsText.split("|")[1]) throw new Error("the chips read " + chipsText.split("|")[0]);
            if (shown(none) !== (vm.NothingPressed === true)) throw new Error("None is " + (shown(none) ? "shown" : "hidden") + " while NothingPressed is " + vm.NothingPressed);
            if (card.querySelector(".dv-pressed-lead").textContent !== String(vm.TestPressedLead || "")) throw new Error("the lead is not TestPressedLead");
            out.notes.push("the held line shows " + list(vm.TestPressed).length + " chips and None " + (shown(none) ? "shown" : "hidden"));
        }

        B.step("More");
        var more = card.querySelector(".more-row");
        if (!more) throw new Error("no More row");
        // The names show only where the box offers scripts (shell.js, outsidePrograms).
        var hint = more.querySelector(".fold-hint"), scripted = window.BoxShell.outsidePrograms() && pick.HasScriptControlNames === true;
        if (!gamepad && !scripted) {
            if (shown(more)) throw new Error("More shows for a device with nothing under it");
        } else {
            if (!shown(more)) throw new Error("More is hidden");
            if (!hint || hint.textContent !== (gamepad ? "Every axis, button and sensor" : "Its controls by the names scripts use"))
                throw new Error("More's hint reads " + (hint && hint.textContent));
        }
        var raw = card.querySelector(".dv-raw");
        var underMore = more.contains(raw);
        if (underMore !== gamepad) throw new Error("the readout stands " + (underMore ? "under More" : "in the card"));
        if ((gamepad || scripted) && !more.classList.contains("expanded")) {
            var head = more.querySelector(".fold-head");
            B.click(head, "More's head");
            await B.waitFor(function () { return more.classList.contains("expanded") && shown(raw); }, 4000, "More to open");
        }

        B.step("the readout");
        var wantAxes = drawn(vm, vm.RawAxes, NO_AXES), wantButtons = drawn(vm, vm.RawButtons, NO_BUTTONS);
        // An axis row has no box of its own (display: contents), so its name says whether it shows.
        var axes = Array.prototype.filter.call(raw.querySelectorAll(".dv-axis"), function (a) { return shown(a.querySelector(".dv-axisname")); });
        if (axes.length !== wantAxes.length) throw new Error(axes.length + " axis rows for " + wantAxes.length + " axes");
        var axisText = await settled(function () {
            return axes.map(function (r) { return r.querySelector(".dv-axisraw").textContent; }).join(",")
                + "|" + wantAxes.map(function (a) { return a.RawValue; }).join(",");
        });
        if (axisText.split("|")[0] !== axisText.split("|")[1]) throw new Error("the raw values read " + axisText.split("|")[0]);
        wantAxes.forEach(function (a, i) {
            var row = axes[i];
            if (row.querySelector(".dv-axisname").textContent !== a.Name) throw new Error("axis row " + i + " is not named for its axis");
            var bar = row.querySelector(".dv-activity");
            if (!near(+bar.getAttribute("aria-valuenow"), Math.min(Math.max(a.NormalizedValue, 0), 1))) throw new Error("axis " + i + "'s bar is off");
        });
        if (axes.length) out.records.push({ line: 1572, check: "each axis's bar and raw value follow RawAxes" });
        var cells = Array.prototype.filter.call(raw.querySelectorAll(".dv-buttoncell"), shown);
        if (cells.length !== wantButtons.length) throw new Error(cells.length + " button cells for " + wantButtons.length + " buttons");
        wantButtons.forEach(function (b, i) {
            if (cells[i].textContent !== String(b.DisplayNumber) || cells[i].title !== "Button " + b.DisplayNumber) throw new Error("button cell " + i + " is numbered wrongly");
        });
        var povs = raw.querySelectorAll(".dv-pov");
        if (povs.length !== list(vm.RawPovs).length) throw new Error(povs.length + " compasses for " + list(vm.RawPovs).length + " hats");
        list(vm.RawPovs).forEach(function (p, i) {
            var hand = povs[i].querySelector("g");
            if ((hand.getAttribute("visibility") === "hidden") !== (p.IsCentered === true)) throw new Error("hat " + i + "'s hand shows wrongly");
            if (povs[i].querySelector(".dv-povname").textContent !== "POV " + p.Index) throw new Error("hat " + i + " is named wrongly");
        });
        [["Gyroscope", "Gyro", "HasGyroData"], ["Accelerometer", "Accel", "HasAccelData"]].forEach(function (g) {
            var label = Array.prototype.filter.call(raw.querySelectorAll(".dv-rawlabel"), function (l) { return l.textContent === g[0]; })[0];
            if (shown(label) !== (vm[g[2]] === true)) throw new Error(g[0] + "'s label shows wrongly");
            if (vm[g[2]] !== true) return;
            var values = label.nextElementSibling.querySelectorAll(".dv-xyzvalue");
            Array.prototype.forEach.call(values, function (e, i) {
                if (!/^-?\d+\.\d{3}$/.test(e.textContent)) throw new Error(g[0] + " " + "XYZ"[i] + " reads " + e.textContent);
            });
        });
        var touchLabel = Array.prototype.filter.call(raw.querySelectorAll(".dv-rawlabel"), function (l) { return l.nextElementSibling && l.nextElementSibling.classList.contains("dv-touchbox"); })[0];
        if (shown(touchLabel) !== (vm.HasTouchpadData === true)) throw new Error("the touchpad's label shows wrongly");
        if (vm.HasTouchpadData === true && touchLabel.textContent !== vm.TouchpadLabel) throw new Error("the touchpad's label is not TouchpadLabel");
        var named = Array.prototype.filter.call(raw.querySelectorAll(".dv-handheldrows .dv-namedrow"), shown);
        var wantNamed = vm.ShowNamedButtons === true ? list(vm.HandheldButtons) : [];
        if (named.length !== wantNamed.length) throw new Error(named.length + " named rows for " + wantNamed.length + " named buttons");
        wantNamed.forEach(function (b, i) {
            if (named[i].querySelector(".dv-namedname").textContent !== String(b.Name || "")) throw new Error("named row " + i + " is not named for its button");
        });
        var voice = raw.querySelectorAll(".dv-rawpart .dv-namedrows:not(.dv-handheldrows) .dv-namedrow");
        if (vm.ShowVoicePhrases === true && voice.length !== list(vm.VoicePhrases).length) throw new Error(voice.length + " voice rows for " + list(vm.VoicePhrases).length);
        out.notes.push("the readout draws " + axes.length + " axes, " + cells.length + " buttons, " + named.length + " named buttons, " + povs.length + " hats and " + voice.length + " voice rows, as the box sends them");

        B.step("the names scripts use");
        var names = card.querySelector(".dv-scriptnames");
        if (shown(names) !== scripted) throw new Error("the names scripts use are " + (shown(names) ? "shown" : "hidden"));
        if (scripted) {
            if (!pick.ScriptControlNames || names.textContent !== pick.ScriptControlNames) throw new Error("the names scripts use are not the box's");
            out.records.push({ line: 2350, check: "the device's controls by the names scripts use stand under More as ScriptControlNames" });
        }
        out.notes.push("the names scripts use are " + (scripted ? "shown"
            : window.BoxShell.outsidePrograms() ? "hidden, since the device has none" : "hidden, since the box offers no scripts"));
        // The card in view for the run's last picture.
        card.scrollIntoView({ block: "start" });
        await B.sleep(300);
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    }
    return out;
})()
