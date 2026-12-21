// Map Key Lights: PadForge's MapKeyLightsDialog (Views/MapKeyLightsDialog.xaml
// and MapKeyLightsDialog.xaml.cs, bb59658c8), which Map Key Lights on the
// Devices page opens for a device whose lighting knows its key lights
// (DevicesPage.xaml 2787-2789, pages/devices.js). The box runs the dialog's
// own lines and its view model, and holds the dialog as the Devices view
// model's MapKeyLightsDialog until it closes (model/MapKeyLights.cs on
// the box). The page draws the dialog from the members the box sends,
// draws its key picture with pages/key-lights.js, and sends each press as
// a call. PadForge lights one key light white
// over black at a time, and the key pressed next names it.
//
// BoxDialogWindow (pages/profiles.js) draws the window, 820 wide
// (MapKeyLightsDialog.xaml 8), with no X.
//
// While the dialog listens, every key is the dialog's, Escape, Enter and
// Tab too (OnPreviewKeyDown and OnPreviewKeyUp, MapKeyLightsDialog.xaml.cs
// 67-94). The page takes each one at the window, ahead of the window's own
// keys, and sends it to the box, which names the lit light with it. The
// Left Ctrl AltGr sends ahead of its Right Alt is no key the user pressed,
// and the page drops it as pages/key-lights.js does (81). A browser keeps
// Ctrl+Tab for its own tabs outside full screen (pages/key-lights.js), so
// the page loses the focus with the Ctrl still down. The page then sends
// the Tab PadForge's window would have had, which stops the listening
// (74-78).
//
// Left out: the hint under the line on what to do now (94-95), which names
// Windows Dynamic Lighting and the maker's software as what may hold the
// device. Neither runs on the box.
(function (global) {
    "use strict";

    var S = global.BoxShell;
    var h = S.h;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key) that the dialog's markup names and the box does not send. The
    // title, the device's name, the count and the line on what to do now
    // come from the box.
    var W = BoxWords({
        MapKeyLights_Title: "Map Key Lights", // 4778
        MapKeyLights_Intro: "PadForge lights one light at a time. Press the key under it.", // 4779
        MapKeyLights_DeviceLabel: "Device:", // 4780
        MapKeyLights_Start: "Start", // 4786
        MapKeyLights_Back: "Back", // 4787
        MapKeyLights_Skip: "Skip", // 4788
        MapKeyLights_Skip_Tooltip: "Leave this light without a name and light the next one.", // 4789
        MapKeyLights_Forget: "Forget", // 4790
        MapKeyLights_Forget_Tooltip: "Remove the name learned for the lit light.", // 4791
        MapKeyLights_Stop: "Stop", // 4792
        MapKeyLights_Export: "Export\u2026", // 4794
        MapKeyLights_Import: "Import\u2026", // 4795
        MapKeyLights_ForgetAll: "Forget All", // 4796
        MapKeyLights_ForgetAll_Tooltip: "Remove every name learned for this model.", // 4797
        Common_Close: "Close" // 4674
    });

    // WM_KEYDOWN's key codes the dialog tests (MapKeyLightsDialog.xaml.cs
    // 35).
    var VK_TAB = 0x09;
    // How long a Left Ctrl press waits for the Right Alt that AltGr sends
    // behind it, as pages/key-lights.js waits.
    var ALTGR_WAIT = 50;

    function model() { return global.padforge && global.padforge.model; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function el(tag, cls, text, parent) {
        var e = h(tag, cls, text);
        if (parent) parent.appendChild(e);
        return e;
    }
    function button(cls, text) {
        var b = h("button", "ui-button " + cls, text);
        b.type = "button";
        return b;
    }

    // The dialog drawn now, or null.
    var shown = null;

    // A call on the dialog, while it is the one drawn.
    function call(v, name, arg) {
        if (shown === v && v.src.has(v.obj, name)) v.src.invoke(v.obj, name, arg);
    }

    // The view model the dialog's markup binds, its DataContext
    // (MapKeyLightsDialog.xaml.cs 43).
    function vmOf(v) { return known(v.obj.Model); }
    function listening(v) {
        var m = vmOf(v);
        return !!m && m.IsListening === true;
    }

    // The device and the count (37-50): a FlexLinePanel 16 apart and 8
    // between lines. The device is its label 4 before the device's name in
    // SemiBold, trimmed with an ellipsis, both in the middle of their line.
    // The count is a DialogNote that does not wrap, its two numbers in
    // tabular figures. Its five runs stand side by side in one line, which
    // a screen reader reads whole, as the line's name gives it (48-49).
    function head(v, m, parent) {
        var line = el("div", "mk-head", null, parent);
        var device = el("div", "mk-device", null, line);
        el("span", "mk-device-label", W.MapKeyLights_DeviceLabel, device);
        var name = el("span", "mk-device-name", null, device);
        var count = el("div", "mk-progress", null, line);
        var props = ["ProgressLead", "ProgressFirst", "ProgressMiddle", "ProgressSecond", "ProgressTail"];
        var runs = props.map(function (p, i) { return el("span", i === 1 || i === 3 ? "mk-figure" : null, null, count); });
        function sync() {
            name.textContent = str(m.DeviceName);
            props.forEach(function (p, i) { runs[i].textContent = str(m[p]); });
        }
        sync();
        v.src.watch(m, ["DeviceName"].concat(props), sync);
    }

    // StepButtons (61-75): Start, the primary button, on while the device
    // has a key light to learn (CanLearn), then Back, Skip, Forget and Stop,
    // on while the dialog listens. Skip and Forget carry their tooltips.
    // Start lights the first key light without a name and puts the keyboard
    // on the window itself, so Space no longer presses it (49-55).
    function steps(v, m, parent) {
        var row = el("div", "mk-steps", null, parent);
        var start = button("ember-primary mk-step", W.MapKeyLights_Start);
        start.addEventListener("click", function () {
            call(v, "StartButton_Click");
            v.frame.focus({ preventScroll: true });
        });
        row.appendChild(start);
        var listed = [
            ["BackButton_Click", W.MapKeyLights_Back, ""],
            ["SkipButton_Click", W.MapKeyLights_Skip, W.MapKeyLights_Skip_Tooltip],
            ["ForgetButton_Click", W.MapKeyLights_Forget, W.MapKeyLights_Forget_Tooltip],
            ["StopButton_Click", W.MapKeyLights_Stop, ""]
        ].map(function (s) {
            var b = button("pr-dlg-button mk-step", s[1]);
            if (s[2]) b.title = s[2];
            b.addEventListener("click", function () { call(v, s[0]); });
            row.appendChild(b);
            return b;
        });
        function sync() {
            start.disabled = m.CanLearn !== true;
            listed.forEach(function (b) { b.disabled = m.IsListening !== true; });
        }
        sync();
        v.src.watch(m, ["CanLearn", "IsListening"], sync);
    }

    // Import (23-24): the computer's own file picker, which offers the
    // dialog's kind, PadForge Key Lights files (FileDialog_KeyLightsFilter,
    // Strings.resx 3643), then the file to the box at /transfer/ marked for
    // an open dialog, and its token to ImportButton_Click, which reads it as
    // the file the picker chose. WPF's file dialog
    // holds the window until it closes, so a second press waits for the
    // first file to reach the box.
    function importFile(v) {
        if (shown !== v || v.uploading || !v.src.has(v.obj, "ImportButton_Click")) return;
        var input = h("input");
        input.type = "file";
        input.accept = ".json";
        input.addEventListener("change", function () {
            var file = input.files && input.files[0];
            if (!file || shown !== v) return;
            v.uploading = true;
            global.fetch("/transfer/", {
                method: "POST",
                credentials: "same-origin",
                cache: "no-store",
                headers: { "X-PadForge-File": encodeURIComponent(file.name), "X-PadForge-Open": "1" },
                body: file
            }).then(function (r) {
                return r.status === 200 ? r.json() : null;
            }).then(function (answer) {
                if (shown === v && answer && typeof answer.token === "string")
                    call(v, "ImportButton_Click", { token: answer.token });
            }, function () { }).then(function () { v.uploading = false; });
        });
        input.click();
    }

    // The keys while the dialog listens (67-94), taken at the window ahead
    // of everything else on the page. A repeat names nothing, and neither
    // does Print Screen's press, since Windows sends its release alone
    // (91-93). Every release goes to the box, which names the light with
    // Print Screen's.
    function listenKeys(v) {
        var held = {}, pendingCtrl = null;
        function scanOf(code) {
            var map = global.BoxScanKeys || {};
            return Object.prototype.hasOwnProperty.call(map, code) ? map[code] : 0;
        }
        function keyArg(e) {
            return { scanKey: scanOf(e.code), vk: e.keyCode & 0xFF, repeat: e.repeat === true, ctrl: e.ctrlKey === true };
        }
        function flushCtrl() {
            if (!pendingCtrl) return;
            var p = pendingCtrl;
            pendingCtrl = null;
            global.clearTimeout(p.timer);
            call(v, "KeyDown", p.arg);
        }
        function mine(e) {
            return shown === v && v.live && !e.isComposing && !v.layer.hasAttribute("inert") && listening(v);
        }
        v.src.listen(global, "keydown", function (e) {
            if (!e.repeat) held[e.code] = true;
            if (!mine(e)) return;
            e.preventDefault();
            e.stopPropagation();
            if (e.code === "AltRight" && pendingCtrl && Math.abs(e.timeStamp - pendingCtrl.time) < 1) {
                global.clearTimeout(pendingCtrl.timer);
                pendingCtrl = null;
            } else {
                flushCtrl();
            }
            if (e.repeat || e.code === "PrintScreen") return;
            var arg = keyArg(e);
            if (e.code === "ControlLeft") {
                pendingCtrl = { arg: arg, time: e.timeStamp, timer: global.setTimeout(flushCtrl, ALTGR_WAIT) };
                return;
            }
            call(v, "KeyDown", arg);
        }, true);
        v.src.listen(global, "keyup", function (e) {
            delete held[e.code];
            if (!mine(e)) return;
            e.preventDefault();
            e.stopPropagation();
            flushCtrl();
            var arg = keyArg(e);
            call(v, "KeyUp", { scanKey: arg.scanKey, vk: arg.vk });
        }, true);
        // The page loses the focus to the browser with a Ctrl down, which is
        // the browser's Ctrl+Tab: the Tab goes to the box after the Ctrl.
        v.src.listen(global, "blur", function () {
            var ctrl = held.ControlLeft || held.ControlRight;
            held = {};
            if (!ctrl || shown !== v || !v.live || !listening(v)) {
                if (pendingCtrl) global.clearTimeout(pendingCtrl.timer);
                pendingCtrl = null;
                return;
            }
            flushCtrl();
            call(v, "KeyDown", { scanKey: scanOf("Tab"), vk: VK_TAB, repeat: false, ctrl: true });
        });
    }

    // The window (12-100): the device and the count, the picture in its
    // box, the step buttons, the line on what to do now and the line an
    // export or an import leaves. The foot holds Export, Import and Forget
    // All, then Close, the cancel, at its end. No button is the default, so
    // Enter presses only the button that has the focus.
    function openDialog(d, before) {
        var Win = global.BoxDialogWindow;
        var m = known(d.Model);
        var v = shown = Win.view(d, before);
        v.cancel = function () { call(v, "Cancel"); };
        v.enter = null;
        Win.frame(v, str(d.Title), { id: "mk-dlg", cls: "mk-dialog" });
        Win.subtitle(v, W.MapKeyLights_Intro);
        var body = el("div", "mk-body", null, v.body);
        if (m) head(v, m, body);
        // The picture (52-59): a Border 12 under the device's line, 14 in,
        // corners 8, the steel field inside an edge of 1 in the soft steel
        // line, the key picture in its middle, which a screen reader calls
        // Map Key Lights. A click on a key light asks about it next.
        var box = el("div", "mk-picture-box", null, body);
        if (global.BoxKeyLights) box.appendChild(global.BoxKeyLights.picture(v.src, d, null, W.MapKeyLights_Title));
        if (m) steps(v, m, body);
        // What to do now (82-93): wrapping, 13, 2 under the buttons, in the
        // secondary text, ember while the dialog listens. A polite live
        // region, so a screen reader hears the next light to name.
        var status = el("div", "mk-status", null, body);
        status.setAttribute("aria-live", "polite");
        function statusShown() {
            status.textContent = m ? str(m.Status) : "";
            status.classList.toggle("listening", listening(v));
        }
        statusShown();
        if (m) v.src.watch(m, ["Status", "IsListening"], statusShown);
        // What an export or an import did (96-99, ShowNote 158-162):
        // wrapping, 13, 6 under, in the secondary text, gone while it says
        // nothing. A polite live region.
        var note = el("div", "mk-note", null, body);
        note.setAttribute("aria-live", "polite");
        function noteShown() {
            note.textContent = str(d.NoteTextText);
            note.hidden = d.NoteTextVisible !== true;
        }
        noteShown();
        v.src.watch(d, ["NoteTextText", "NoteTextVisible"], noteShown);
        // The foot (19-31): Export and Import, quiet, and Forget All, quiet
        // in the danger ink with its tooltip, lead it, and Close stands at
        // its end.
        var exportB = button("mk-quiet", W.MapKeyLights_Export);
        exportB.addEventListener("click", function () { call(v, "ExportButton_Click"); });
        var importB = button("mk-quiet", W.MapKeyLights_Import);
        importB.addEventListener("click", function () { importFile(v); });
        var forgetAll = button("mk-quiet danger", W.MapKeyLights_ForgetAll);
        forgetAll.title = W.MapKeyLights_ForgetAll_Tooltip;
        forgetAll.addEventListener("click", function () { call(v, "ForgetAllButton_Click"); });
        var close = button("pr-dlg-button mk-close", W.Common_Close);
        close.addEventListener("click", function () { v.cancel(); });
        v.foot.appendChild(exportB);
        v.foot.appendChild(importB);
        v.foot.appendChild(forgetAll);
        v.foot.appendChild(close);
        listenKeys(v);
        Win.mount(v);
        Win.run(v);
        // The window opens with nothing in it focused (no InitialFocus,
        // Common/InitialFocus.cs 8-17): the keys go to the window itself.
        v.frame.focus({ preventScroll: true });
    }

    function closeDialog(restore) {
        var v = shown;
        if (!v) return;
        shown = null;
        global.BoxDialogWindow.unmount(v, restore);
    }

    // -- Following the box --

    // The dialog the Devices view model holds (root.Devices), from each
    // graph on, as pages/devices-sdl.js follows the SDL mapping dialog.
    function follow() {
        var M = model();
        if (!M || !M.onGraph) return;
        var rootSrc = null, holdSrc = null;
        M.onGraph(function (root) {
            if (rootSrc) rootSrc.close();
            if (holdSrc) holdSrc.close();
            holdSrc = null;
            closeDialog(false);
            var Kit = global.BoxPadKit;
            if (!Kit || !global.BoxDialogWindow) return;
            rootSrc = new Kit.Source();
            var devices = null;
            function sync() {
                var d = devices ? known(devices.MapKeyLightsDialog) : null;
                if (shown ? shown.obj === d : !d) return;
                var before = shown ? shown.before : document.activeElement;
                closeDialog(!d);
                if (d) openDialog(d, before);
            }
            function follows() {
                if (holdSrc) holdSrc.close();
                holdSrc = new Kit.Source();
                devices = known(root.Devices);
                if (devices) holdSrc.watch(devices, "MapKeyLightsDialog", sync);
                sync();
            }
            rootSrc.watch(root, "Devices", follows);
            follows();
        });
    }

    follow();
})(window);
