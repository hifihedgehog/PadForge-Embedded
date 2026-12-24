// Drives the Extended card's Clone Device 1:1 (pages/pad-mappings.js,
// PadPage.xaml 4442-4445) on the one Extended slot that extended-present.js
// made, holding the wheel, and checks it against PadForge's lines
// (PadPage.xaml.cs 5844-6142 at bb59658c8, PassthroughCloneGenerator.cs 110-181). Run it
// three times on a board, with the box restarted before the second and the
// third:
//   --set '{"phase":"prep"}' clears the slot's RawBtn0 and RawAxis0 rows
//   with their Clear (the row's ClearCommand), two rows the clone covers,
//   and waits for the box to save them, so the slot in the settings holds
//   two rows the clone has to write.
//   With no phase it checks that the two rows came back empty from the
//   settings, opens the confirm and cancels it, which changes nothing
//   (ConfirmDialog.xaml.cs 56-65), then opens it again and takes Clone.
//   After the apply Customize is on, the counts are the clone's, and each
//   Extended row the clone covers reads the device's own input of the same
//   number on the selected device (5973-6007).
//   --set '{"phase":"saved","expect":[...]}', with the counts the clone
//   phase printed, checks that the counts and the covered rows came back
//   from the settings, which the apply saves (6016-6019).
// It hands back booleans and numbers and leaves the slot cloned, so restore
// the board's settings after it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }
    function list(v) { return Array.isArray(v) ? v : []; }
    var failed = 0;
    function check(name, ok, got) {
        out.notes.push((ok ? "ok " : "FAIL ") + name + (got === undefined ? "" : ": " + JSON.stringify(got)));
        if (!ok) failed++;
    }
    var phase = args.phase || "clone";
    var CLEARED = ["RawBtn0", "RawAxis0"];

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 120000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems); }, 20000, "the graph's controllers");
        if (S.navItems().length !== 1) throw new Error("the box lists " + S.navItems().length + " controllers, not 1");
        var pi = S.navItems()[0].PadIndex;
        await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.OutputType === "Extended" && p.ExtendedConfig && p.ExtendedConfigBar && p;
        }, 15000, "the Extended slot's config and card");
        function pad() { return S.padOf(pi); }
        function cfg() { return pad().ExtendedConfig; }
        function counts() { var c = cfg(); return [c.Customize === true, c.ThumbstickCount, c.TriggerCount, c.PovCount, c.ButtonCount]; }
        function rows() { return list(pad().Mappings).filter(function (m) { return m && typeof m.TargetSettingName === "string"; }); }
        function row(name) { return rows().filter(function (m) { return m.TargetSettingName === name; })[0]; }
        function empty(name) { var r = row(name); return !!r && !r.SourceDescriptor; }
        function numberOf(s) { var m = /(\d+)/.exec(s); return m ? +m[1] : -1; }
        location.hash = "#/pad/" + (pi + 1);
        var card = await B.waitFor(function () {
            var c = document.querySelector(".pm-ext-card");
            return c && !c.hidden && c.getBoundingClientRect().height > 0 && c;
        }, 15000, "the Extended card");
        await B.waitFor(function () { return CLEARED.every(function (n) { return !!row(n); }); }, 15000, "the slot's rows");
        var sel = pad().SelectedMappedDevice;
        var guid = sel && typeof sel === "object" ? String(sel.InstanceGuid).toLowerCase() : "";
        check("the slot has a selected device", guid.length > 0);
        function onDevice(m) { return String(m.PrimarySourceDeviceGuid || "").toLowerCase() === guid; }
        var before = counts();
        out.notes.push("before: " + JSON.stringify(before));

        // The rows the clone covers: RawAxisN, RawBtnN and RawPovN with a
        // direction, each with a source.
        function covered(re) {
            return rows().filter(function (m) { return re.test(m.TargetSettingName) && m.SourceDescriptor; });
        }
        function identityButtons() {
            return covered(/^RawBtn\d+$/).filter(function (m) {
                return onDevice(m) && m.SourceDescriptor === "Button " + numberOf(m.TargetSettingName);
            }).length;
        }

        // The checks after the apply, and after the restart that follows it.
        function afterChecks(when) {
            var axes = covered(/^RawAxis\d+$/), buttons = covered(/^RawBtn\d+$/), povs = covered(/^RawPov\d+(Up|Down|Left|Right)$/);
            out.notes.push(when + ", covered rows: axes " + axes.length + ", buttons " + buttons.length + ", POV directions " + povs.length);
            var c = cfg();
            check(when + ": Customize is on and the counts are the clone's (5937-5942)",
                c.Customize === true && c.TriggerCount === 0 && c.ThumbstickCount === Math.ceil(axes.length / 2) &&
                c.ButtonCount === buttons.length && c.PovCount * 4 === povs.length,
                [c.ThumbstickCount, c.TriggerCount, c.PovCount, c.ButtonCount]);
            check(when + ": each covered row reads the selected device", axes.concat(buttons, povs).every(onDevice));
            check(when + ": RawBtnK reads Button K",
                buttons.length > 0 && buttons.every(function (m) { return m.SourceDescriptor === "Button " + numberOf(m.TargetSettingName); }));
            check(when + ": RawAxisK reads the device's axis of the same number",
                axes.length > 0 && axes.every(function (m) { return /^(Axis|Slider) \d+$/.test(m.SourceDescriptor); }) &&
                axes.filter(function (m) { return /^Axis /.test(m.SourceDescriptor); }).every(function (m) {
                    return numberOf(m.SourceDescriptor) === numberOf(m.TargetSettingName);
                }));
            check(when + ": the rows cleared before the clone read the device again",
                CLEARED.every(function (n) { var r = row(n); return !!r && !!r.SourceDescriptor && onDevice(r); }));
            var boxes = card.querySelectorAll("input.text-box");
            check(when + ": the card shows the counts",
                boxes.length === 7 && boxes[3].value === String(c.ThumbstickCount) && boxes[4].value === String(c.TriggerCount) &&
                boxes[5].value === String(c.PovCount) && boxes[6].value === String(c.ButtonCount),
                Array.prototype.slice.call(boxes, 3).map(function (b) { return plain(b.value); }));
        }

        if (phase === "prep") {
            out.notes.push("RawBtnK rows on Button K of the device before the clear: " + identityButtons());
            CLEARED.forEach(function (n) {
                var r = row(n);
                if (list(r.$commands).indexOf("ClearCommand") < 0) throw new Error(n + " offers no Clear");
                M.invoke(r, "ClearCommand");
            });
            var gone = false;
            try {
                await B.waitFor(function () { return CLEARED.every(empty); }, 10000, "the two rows cleared");
                gone = true;
            } catch (e) { gone = false; }
            check("RawBtn0 and RawAxis0 hold no source after their Clear", gone);
            // The save follows the change after a delay. The restart comes
            // after this wait.
            await B.sleep(6000);
            check("they still hold none", CLEARED.every(empty));
        } else if (phase === "saved") {
            var expect = list(args.expect);
            check("the counts came back from the settings", JSON.stringify(counts()) === JSON.stringify(expect), counts());
            afterChecks("after the restart");
        } else {
            check("the rows cleared before the restart came back empty from the settings",
                CLEARED.every(empty), CLEARED.map(empty));
            out.notes.push("RawBtnK rows on Button K of the device before the clone: " + identityButtons());
            function cloneButton() { return card.querySelector("button.pm-ext-clone"); }
            check("the card draws Clone Device 1:1, enabled, under its head",
                !!cloneButton() && !cloneButton().disabled &&
                cloneButton().getBoundingClientRect().top >= card.querySelector(".pm-ext-head").getBoundingClientRect().bottom);

            var openConfirm = async function () {
                cloneButton().click();
                var d = await B.waitFor(function () { var c = pad().ConfirmDialog; return c && typeof c === "object" && c; }, 10000, "the confirm");
                var frame = await B.waitFor(function () { return document.querySelector(".pr-dialog.cf-dialog"); }, 5000, "the confirm drawn");
                await B.sleep(300);
                return { d: d, frame: frame };
            };
            var closed = function () { return !pad().ConfirmDialog && !document.querySelector(".pr-dialog.cf-dialog"); };

            // 1. Clone, then Cancel.
            var c1 = await openConfirm();
            var subtitle = c1.frame.querySelector(".pr-dlg-subtitle");
            var action = c1.frame.querySelector("button.ember-primary");
            check("the confirm asks with its action in the primary look (5888-5889)",
                c1.d.ActionButtonVisible === true && c1.d.ActionButtonStyle === "DialogPrimaryButton" && !!action,
                [c1.d.ActionButtonVisible === true, plain(c1.d.ActionButtonStyle), !!action]);
            check("its title is the button's words and its message shows with its line breaks",
                c1.d.Title === cloneButton().textContent && !!subtitle && subtitle.textContent === c1.d.Subtitle &&
                getComputedStyle(subtitle).whiteSpace === "pre-wrap",
                [c1.d.Title === cloneButton().textContent, !!subtitle && subtitle.textContent === c1.d.Subtitle]);
            out.notes.push("message has a second paragraph: " + (String(c1.d.Subtitle).indexOf("\n\n") >= 0));
            var cancel = Array.prototype.filter.call(c1.frame.querySelectorAll("button.pr-dlg-button"), function (b) {
                return !b.classList.contains("ember-primary") && !b.classList.contains("ember-destructive");
            })[0];
            cancel.click();
            await B.waitFor(closed, 10000, "the confirm closed");
            await B.sleep(800);
            check("Cancel closes the confirm and changes nothing",
                JSON.stringify(counts()) === JSON.stringify(before) && CLEARED.every(empty), counts());

            // 2. Clone, then Clone.
            var c2 = await openConfirm();
            c2.frame.querySelector("button.ember-primary").click();
            await B.waitFor(closed, 10000, "the confirm closed by Clone");
            await B.waitFor(function () { return cfg().Customize === true; }, 10000, "Customize on");
            await B.sleep(2500);
            out.notes.push("after: " + JSON.stringify(counts()));
            afterChecks("after the apply");
            // The save follows the apply after a delay (6016-6019). The
            // restart comes after this wait.
            await B.sleep(6000);
        }
        out.notes.push("failed checks: " + failed);
        out.ok = failed === 0;
    } catch (e) { out.ok = false; out.error = plain(e && e.message || e); }
    out.notes = out.notes.map(plain);
    return out;
})()
