// The Controller Screen dialog: PadForge's FlydigiScreenDialog
// (Views/FlydigiScreenDialog.xaml and FlydigiScreenDialog.xaml.cs,
// bb59658c8), which a Flydigi Apex pad's Controller Screen on the Devices
// page opens (DevicesPage.xaml 2813-2816, pages/devices.js) through
// MainWindow's ConfigureFlydigiScreen (MainWindow.FlydigiScreen.cs 23-59).
// The box runs the dialog's own lines and holds it as the settings'
// FlydigiScreenDialog until it closes (model/FlydigiScreen.cs). The page
// draws the dialog from the members the box sends and sends each press as
// a call. The send runs on the box after Send, and the box sends what each
// of its steps changes as it comes.
//
// BoxDialogWindow (pages/profiles.js) draws the window, 560 wide with no
// X (Dialogs.xaml 681-683). The grid's columns, the preview's 322, 20,
// and the rows' 300 at the least (FlydigiScreenDialog.xaml 26-30 and 44),
// need 642, more than the 516 inside the body's padding of 22
// (DialogWindow.cs 37-38). WPF draws the rows at their 300 and cuts them
// at the body's 516 (FrameworkElement.cs 4375 and 4597-4600, wpf at
// 3cff265), and the page cuts them there too.
//
// While a send runs, Close, Cancel and Escape ask first (OnClosing,
// 386-402), and an Apex 4's Send asks before its send (296-299). Each
// question is the settings' confirm, which pages/pad-shift.js draws. It
// goes over this window, which ranks under it, since the box refuses the
// window while the confirm is up.
//
// The preview (33-42) shows the frames that go to the pad, which the box
// sends once, as PNGs. An animated picture's frames turn on the page at the
// time the box's preview timer has (FlydigiScreenDialog.xaml.cs 189-201 and
// 229-234).
(function (global) {
    "use strict";

    var S = global.BoxShell, UI = global.BoxUI;
    var h = S.h;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key) that the dialog's markup names and the box does not send. The
    // title, the lists' names, the notes, the send's lines and Close's
    // words come from the box.
    var W = BoxWords({
        DreamcastScreen_Mode_Label: "Show", // 1603
        DreamcastScreen_ChoosePicture: "Choose Picture\u2026", // 1618
        DreamcastScreen_RemoveProfilePicture: "Remove Profile Picture", // 1620
        FlydigiScreen_Subtitle: "Nothing reaches the controller until you send.", // 1624
        FlydigiScreen_Fit_Label: "Fit", // 1629
        FlydigiScreen_PictureFilter: "Pictures (*.png, *.jpg, *.bmp, *.gif)|*.png;*.jpg;*.jpeg;*.bmp;*.gif|All Files (*.*)|*.*", // 1633
        FlydigiScreen_Send: "Send", // 1634
        Pad_Tab_Preview: "Preview" // 437
    });

    function model() { return global.padforge && global.padforge.model; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function list(v) { return Array.isArray(v) ? v : []; }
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

    // A picker over the box's names (79-82), bound by SelectedIndex, which
    // the box takes as the list's pick (146-162), and off while the box
    // says the list is (241).
    function picker(v, itemsProp, indexProp, enabledProp, label) {
        var d = v.obj, select = h("select", "fs-select");
        select.setAttribute("data-ui", "ComboBox");
        select.setAttribute("aria-label", label);
        function pick() {
            select.selectedIndex = typeof d[indexProp] === "number" ? d[indexProp] : -1;
            if (UI && UI.refresh) UI.refresh(select);
        }
        function fill() {
            select.textContent = "";
            list(d[itemsProp]).forEach(function (it, i) {
                var o = h("option", null, str(it));
                o.value = String(i);
                select.appendChild(o);
            });
            pick();
        }
        function enabled() { select.disabled = d[enabledProp] !== true; }
        fill();
        enabled();
        select.addEventListener("change", function () {
            v.src.set(d, indexProp, Number(select.value));
            v.src.settle(d, indexProp, pick);
        });
        v.src.watch(d, itemsProp, fill);
        v.src.watch(d, indexProp, pick);
        v.src.watch(d, enabledProp, enabled);
        return select;
    }

    // A SettingRow of 44 at the least with its label, 50 wide at the least
    // and 10 before the list, which fills the rest (45-52 and 55-62).
    function pickRow(Kit, label, select) {
        var row = Kit.settingRow({ minHeight: 44 });
        row.add(h("div", "fs-label", label), select);
        return row;
    }

    // A DialogNote (Dialogs.xaml 147-151) that shows the box's text.
    function note(v, cls, member, parent) {
        var d = v.obj, t = el("div", "fs-note " + cls, null, parent);
        function sync() { t.textContent = str(d[member]); }
        sync();
        v.src.watch(d, member, sync);
        return t;
    }

    // WPF-UI's ProgressBar (wpfui Controls/ProgressBar/ProgressBar.xaml
    // 10-58): 4 tall, the track 1 in, ProgressBarBackground inside
    // ProgressBarBorderBrush with corners 1.5, and the indicator 1 in with
    // corners 2 in the accent (ProgressBarForeground), as long as the
    // value's share of 0 to 1 (FlydigiScreenDialog.xaml 80-81).
    function progress(v, parent) {
        var d = v.obj, bar = el("div", "fs-progress", null, parent);
        bar.setAttribute("role", "progressbar");
        bar.setAttribute("aria-label", W.FlydigiScreen_Send);
        bar.setAttribute("aria-valuemin", "0");
        bar.setAttribute("aria-valuemax", "1");
        var fill = el("div", "fs-progress-fill", null, bar);
        function sync() {
            var t = typeof d.SendProgressValue === "number" ? Math.min(1, Math.max(0, d.SendProgressValue)) : 0;
            fill.style.setProperty("--share", String(t));
            bar.setAttribute("aria-valuenow", String(t));
            bar.hidden = d.SendProgressVisible !== true;
        }
        sync();
        v.src.watch(d, ["SendProgressValue", "SendProgressVisible"], sync);
        return bar;
    }

    // The preview's picture in its frame (33-42): 320 by 160, two pixels
    // each, clipped to corners of 5, named Preview. Each frame the box sends
    // shows for the box's interval, and one alone stays.
    function preview(v, parent) {
        var d = v.obj, frame = el("div", "fs-preview", null, parent);
        var img = el("img", "fs-preview-image", null, frame), at = 0, turning = null;
        img.alt = W.Pad_Tab_Preview;
        img.width = 320;
        img.height = 160;
        function frames() { return list(d.PreviewPngs).filter(function (p) { return typeof p === "string" && p; }); }
        function stop() {
            clearInterval(turning);
            turning = null;
        }
        function show() {
            stop();
            var f = frames(), ms = typeof d.PreviewIntervalMs === "number" ? d.PreviewIntervalMs : 0;
            at = 0;
            img.hidden = !f.length;
            if (!f.length) {
                img.removeAttribute("src");
                return;
            }
            img.src = f[0];
            if (f.length > 1 && ms > 0) turning = setInterval(function () {
                if (shown !== v) {
                    stop();
                    return;
                }
                at = (at + 1) % f.length;
                img.src = f[at];
            }, ms);
        }
        show();
        v.src.watch(d, ["PreviewPngs", "PreviewIntervalMs"], show);
        return frame;
    }

    // Choose Picture and the profile's: the computer's file picker for the
    // kinds the dialog's file dialog offers first, the file posted, and the
    // Click sent with its token (pages/devices-bliss.js). One file at a time.
    function choose(v, b, name) {
        b.addEventListener("click", function () {
            var files = global.BoxBlissBox;
            if (v.posting || b.disabled || !files) return;
            files.pickFile(W.FlydigiScreen_PictureFilter, false, function (picked) {
                if (!picked.length || shown !== v) return;
                v.posting = true;
                files.postFiles(picked, str(v.obj.Title)).then(function (tokens) {
                    v.posting = false;
                    if (tokens.length) call(v, name, { tokens: tokens });
                });
            });
        });
    }

    // The window (25-85): the preview's frame at the left, 322 by 162 with
    // corners 6, black inside an edge in the pill line, 20 before the
    // column of rows. Show and the source's hint, the fit's row while it
    // shows, Choose Picture for Chosen Picture, the profile's Choose Picture
    // and Remove Profile Picture for Profile Picture, the latter while the
    // profile has one, then the frames and the send's time, the note, the
    // send's bar and the send's line. The foot holds Close, Cancel while a
    // send runs, and Send, the default, so Enter sends.
    function openDialog(d, before) {
        var Kit = global.BoxPadKit, Win = global.BoxDialogWindow;
        var v = shown = Win.view(d, before);
        v.rank = -1;
        v.cancel = function () { call(v, "Cancel"); };
        v.enter = function () { if (d.SendButtonIsEnabled === true) call(v, "SendButton_Click"); };
        Win.frame(v, str(d.Title), { id: "fs-dlg", cls: "fs-dialog" });
        Win.subtitle(v, W.FlydigiScreen_Subtitle);
        var body = el("div", "fs-body", null, v.body);
        preview(v, body);
        el("div", "fs-gap", null, body);
        var col = el("div", "fs-column", null, body);
        var sourceRow = pickRow(Kit, W.DreamcastScreen_Mode_Label,
            picker(v, "SourceBoxItems", "SourceBoxSelectedIndex", "SourceBoxIsEnabled", W.DreamcastScreen_Mode_Label));
        col.appendChild(sourceRow);
        var hint = note(v, "fs-hint", "HintTextText", col);
        hint.setAttribute("aria-live", "polite");
        var fitRow = pickRow(Kit, W.FlydigiScreen_Fit_Label,
            picker(v, "FitBoxItems", "FitBoxSelectedIndex", "FitBoxIsEnabled", W.FlydigiScreen_Fit_Label));
        col.appendChild(fitRow);
        function fitShown() { fitRow.hidden = d.FitRowVisible !== true; }
        fitShown();
        v.src.watch(d, "FitRowVisible", fitShown);
        var picture = button("fs-button", W.DreamcastScreen_ChoosePicture);
        choose(v, picture, "ChoosePicture_Click");
        col.appendChild(picture);
        function pictureShown() {
            picture.hidden = d.ChoosePictureButtonVisible !== true;
            picture.disabled = d.ChoosePictureButtonIsEnabled !== true;
        }
        pictureShown();
        v.src.watch(d, ["ChoosePictureButtonVisible", "ChoosePictureButtonIsEnabled"], pictureShown);
        var chooseProfile = button("fs-button fs-choose-profile", null);
        var chooseText = el("span", "fs-choose-profile-text", null, chooseProfile);
        choose(v, chooseProfile, "ChooseProfilePicture_Click");
        col.appendChild(chooseProfile);
        function chooseShown() {
            chooseProfile.hidden = d.ProfilePicturePanelVisible !== true;
            chooseProfile.disabled = d.ChooseProfilePictureButtonIsEnabled !== true;
            chooseText.textContent = str(d.ChooseProfilePictureText);
            chooseProfile.title = str(d.ChooseProfilePictureText);
        }
        chooseShown();
        v.src.watch(d, ["ProfilePicturePanelVisible", "ChooseProfilePictureButtonIsEnabled", "ChooseProfilePictureText"], chooseShown);
        var remove = button("fs-button", W.DreamcastScreen_RemoveProfilePicture);
        remove.addEventListener("click", function () { call(v, "RemoveProfilePicture_Click"); });
        col.appendChild(remove);
        function removeShown() {
            remove.hidden = !(d.ProfilePicturePanelVisible === true && d.RemoveProfilePictureButtonVisible === true);
            remove.disabled = d.RemoveProfilePictureButtonIsEnabled !== true;
        }
        removeShown();
        v.src.watch(d, ["ProfilePicturePanelVisible", "RemoveProfilePictureButtonVisible", "RemoveProfilePictureButtonIsEnabled"], removeShown);
        note(v, "fs-size", "SizeTextText", col);
        note(v, "fs-model", "NoteTextText", col);
        progress(v, col);
        var status = note(v, "fs-status", "StatusTextText", col);
        status.setAttribute("aria-live", "polite");
        var close = button("pr-dlg-button", null);
        function closeWords() { close.textContent = str(d.CloseButtonContent); }
        closeWords();
        v.src.watch(d, "CloseButtonContent", closeWords);
        close.addEventListener("click", function () { v.cancel(); });
        var send = button("ember-primary pr-dlg-button", W.FlydigiScreen_Send);
        function sendOn() { send.disabled = d.SendButtonIsEnabled !== true; }
        sendOn();
        v.src.watch(d, "SendButtonIsEnabled", sendOn);
        send.addEventListener("click", function () { v.enter(); });
        v.foot.appendChild(close);
        v.foot.appendChild(send);
        Win.mount(v);
        Win.run(v);
        // The first part that takes the focus gets it (InitialFocus.First,
        // 25): the source's picker, the shared ComboBox's button.
        var first = sourceRow.querySelector(".ui-combo") || sourceRow.querySelector("select");
        if (first) first.focus({ preventScroll: true });
    }

    function closeDialog(restore) {
        var v = shown;
        if (!v) return;
        shown = null;
        global.BoxDialogWindow.unmount(v, restore);
    }

    // -- Following the box --

    // The dialog the settings hold (root.Main.Settings), from each graph on,
    // as pages/extras.js follows the keyboard screen dialog.
    function follow() {
        var M = model();
        if (!M || !M.onGraph) return;
        var rootSrc = null, mainSrc = null, setSrc = null;
        M.onGraph(function (root) {
            [rootSrc, mainSrc, setSrc].forEach(function (s) { if (s) s.close(); });
            mainSrc = setSrc = null;
            closeDialog(false);
            var Kit = global.BoxPadKit;
            if (!Kit || !global.BoxDialogWindow) return;
            rootSrc = new Kit.Source();
            var settings = null;
            function sync() {
                var d = settings ? known(settings.FlydigiScreenDialog) : null;
                if (shown ? shown.obj === d : !d) return;
                var before = shown ? shown.before : document.activeElement;
                closeDialog(!d);
                if (d) openDialog(d, before);
            }
            function followSettings(main) {
                if (setSrc) setSrc.close();
                setSrc = new Kit.Source();
                settings = main ? known(main.Settings) : null;
                if (settings) setSrc.watch(settings, "FlydigiScreenDialog", sync);
                sync();
            }
            function followMain() {
                if (mainSrc) mainSrc.close();
                mainSrc = new Kit.Source();
                var main = known(root.Main);
                if (main) mainSrc.watch(main, "Settings", function () { followSettings(main); });
                followSettings(main);
            }
            rootSrc.watch(root, "Main", followMain);
            followMain();
        });
    }

    follow();
})(window);
