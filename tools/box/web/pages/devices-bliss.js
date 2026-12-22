// A Bliss-Box port's two dialogs: PadForge's BlissBoxPlayerDialog and
// DreamcastScreenDialog (Views/BlissBoxPlayerDialog.xaml,
// DreamcastScreenDialog.xaml and their .xaml.cs, bb59658c8), which Player
// Number and Dreamcast Screen on the Devices page open (DevicesPage.xaml
// 2790-2799, pages/devices.js) through MainWindow's Bliss-Box lines
// (MainWindow.BlissBox.cs 35-88). The box runs the dialogs' own lines and
// holds each as the settings' BlissBoxPlayerDialog or DreamcastScreenDialog
// until it closes (model/BlissBox.cs). The page draws the dialog from the
// members the box sends and sends each press as a call. The file picks of
// the Devices page's Restore Controller Pak and the Dreamcast dialog's two
// Choose Picture buttons post their files here first (BoxBlissBox).
//
// BoxDialogWindow (pages/profiles.js) draws each window, 560 wide with
// no X (Dialogs.xaml 681-683). A picture the Dreamcast dialog cannot read
// shows the settings' notice over it (DreamcastScreenDialog.xaml.cs 139),
// which pages/pad-shift.js draws, and the dialog ranks under it.
(function (global) {
    "use strict";

    var S = global.BoxShell, UI = global.BoxUI;
    var h = S.h;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key) that the dialogs' markup names and the box does not send. The
    // titles, the Player Number dialog's line under its title, the lists'
    // names, the hint and the profile's Choose Picture come from the box.
    var W = BoxWords({
        Common_Save: "Save", // 62
        Common_Cancel: "Cancel", // 63
        Pad_Tab_Preview: "Preview", // 437
        BlissBoxPlayer_Label: "Player", // 1599
        BlissBoxPlayer_Action: "Set Player", // 1600
        DreamcastScreen_Subtitle: "Nothing reaches the port until you save.", // 1602
        DreamcastScreen_Mode_Label: "Show", // 1603
        DreamcastScreen_Mode_Picture: "Chosen Picture", // 1610
        DreamcastScreen_ChoosePicture: "Choose Picture\u2026", // 1618
        DreamcastScreen_RemoveProfilePicture: "Remove Profile Picture", // 1620
        DreamcastScreen_PictureFilter: "Pictures (*.png, *.bmp, *.lcd, *.vms)|*.png;*.bmp;*.lcd;*.vms|All Files (*.*)|*.*" // 1621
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

    // -- Files from the page's computer --

    // The kinds of file a dialog's Filter offers first, each as its
    // extension, from the Filter's second part. The computer's file picker
    // offers them, as the dialog does before All Files.
    function filterKinds(filter) {
        var groups = String(filter).split("|");
        return groups.length < 2 ? "" : groups[1].split(";").map(function (p) { return p.trim(); })
            .filter(function (p) { return p.indexOf("*.") === 0 && p.length > 2; })
            .map(function (p) { return p.slice(1); }).join(",");
    }

    // Opens the computer's file picker for a Filter's kinds and hands the
    // files picked to done. canceled, where given, runs when the person
    // closes it with none.
    function pickFile(filter, multiple, done, canceled) {
        var input = h("input");
        input.type = "file";
        input.multiple = multiple === true;
        input.accept = filterKinds(filter);
        input.addEventListener("change", function () { done(Array.prototype.slice.call(input.files || [])); });
        if (canceled) input.addEventListener("cancel", canceled);
        input.click();
    }

    // The files posted to the box, which answers each with a token for it
    // (model/Transfers.cs), as the macro editor's picture steps post
    // theirs (pages/pad-macro-actions.js). Resolves with the tokens, in the
    // files' order, of the files it took.
    function postFiles(files) {
        var tokens = [], chain = Promise.resolve();
        files.forEach(function (file) {
            chain = chain.then(function () {
                return global.fetch("/transfer/", {
                    method: "POST", credentials: "same-origin", cache: "no-store",
                    headers: { "X-PadForge-File": encodeURIComponent(file.name), "X-PadForge-Open": "1" },
                    body: file
                }).then(function (r) { return r.status === 200 ? r.json() : null; })
                    .then(function (answer) { if (answer && typeof answer.token === "string") tokens.push(answer.token); }, function () { });
            });
        });
        return chain.then(function () { return tokens; });
    }

    global.BoxBlissBox = { pickFile: pickFile, postFiles: postFiles };

    // -- The dialogs --

    // The dialog drawn now, or null.
    var shown = null;

    // A call on the dialog, while it is the one drawn.
    function call(v, name, arg) {
        if (shown === v && v.src.has(v.obj, name)) v.src.invoke(v.obj, name, arg);
    }

    // A DialogSelect (Dialogs.xaml 180-186) over the box's names, bound by
    // SelectedIndex, which the box takes as the list's pick.
    function picker(v, itemsProp, indexProp, label) {
        var d = v.obj, select = h("select", "bb-select");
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
        fill();
        select.addEventListener("change", function () {
            v.src.set(d, indexProp, Number(select.value));
            v.src.settle(d, indexProp, pick);
        });
        v.src.watch(d, itemsProp, fill);
        v.src.watch(d, indexProp, pick);
        return select;
    }

    // A SettingResetButton (App.xaml 753-764) that sends the dialog's reset.
    function reset(v, Kit, name, label) {
        var b = Kit.settingReset(v.src, v.obj, name, label);
        return b;
    }

    // Player Number (BlissBoxPlayerDialog.xaml 1-45): the port's line, then
    // a SettingRow of 34 at the least with Player, 120 wide and 12 before
    // the list of 1 to 4, and the number's reset. The foot holds Cancel,
    // the default and Escape's, which takes the focus as the dialog loads
    // (BlissBoxPlayerDialog.xaml.cs 22), and Set Player.
    function openPlayer(d, before) {
        var Kit = global.BoxPadKit, Win = global.BoxDialogWindow;
        var v = shown = Win.view(d, before);
        v.rank = -1;
        v.cancel = function () { call(v, "Cancel"); };
        v.enter = function () { call(v, "Cancel"); };
        Win.frame(v, str(d.Title), { id: "bb-player", cls: "bb-dialog bb-player" });
        function sub() { Win.subtitle(v, str(d.Subtitle)); }
        sub();
        v.src.watch(d, "Subtitle", sub);
        var detail = el("div", "bb-figure-note", null, v.body);
        function detailSync() {
            detail.textContent = str(d.DetailTextText);
            detail.hidden = d.DetailTextVisible !== true;
        }
        detailSync();
        v.src.watch(d, ["DetailTextText", "DetailTextVisible"], detailSync);
        var row = Kit.settingRow({ minHeight: 34 });
        var select = picker(v, "PlayerBoxItems", "PlayerBoxSelectedIndex", W.BlissBoxPlayer_Label);
        select.classList.add("bb-player-select");
        row.add(h("div", "bb-label bb-player-label", W.BlissBoxPlayer_Label), select, reset(v, Kit, "ResetPlayer_Click", W.BlissBoxPlayer_Label));
        v.body.appendChild(row);
        var cancel = button("pr-dlg-button", W.Common_Cancel);
        cancel.addEventListener("click", function () { v.cancel(); });
        var action = button("ember-primary pr-dlg-button", W.BlissBoxPlayer_Action);
        action.addEventListener("click", function () { call(v, "ActionButton_Click"); });
        v.foot.appendChild(cancel);
        v.foot.appendChild(action);
        Win.mount(v);
        Win.run(v);
        cancel.focus({ preventScroll: true });
    }

    // Dreamcast Screen (DreamcastScreenDialog.xaml 1-77): at the left the
    // VMU's 48 by 32 pixels, four screen pixels each, in a frame of 194 by
    // 130 with corners 6 on the LCD's pale green inside an edge in the pill
    // line, 20 before the column. Show with its list and the mode's reset,
    // the mode's hint, Choose Picture with its reset for Chosen Picture,
    // and the profile's Choose Picture and Remove Profile Picture for
    // Profile Picture, the latter while the profile has a picture. The foot
    // holds Cancel, Escape's, and Save, the default, so Enter saves.
    function openDreamcast(d, before) {
        var Kit = global.BoxPadKit, Win = global.BoxDialogWindow;
        var v = shown = Win.view(d, before);
        v.rank = -1;
        v.cancel = function () { call(v, "Cancel"); };
        v.enter = function () { call(v, "SaveButton_Click"); };
        Win.frame(v, str(d.Title), { id: "bb-dreamcast", cls: "bb-dialog bb-dreamcast" });
        Win.subtitle(v, W.DreamcastScreen_Subtitle);
        var body = el("div", "bb-body", null, v.body);
        var frame = el("div", "bb-preview", null, body);
        var img = el("img", "bb-preview-image", null, frame);
        img.alt = W.Pad_Tab_Preview;
        img.width = 192;
        img.height = 128;
        function preview() {
            var png = str(d.PreviewPng);
            img.hidden = !png;
            if (png && img.getAttribute("src") !== png) img.src = png;
        }
        preview();
        v.src.watch(d, "PreviewPng", preview);
        el("div", "bb-gap", null, body);
        var col = el("div", "bb-column", null, body);
        var modeRow = Kit.settingRow({ minHeight: 44 });
        modeRow.add(h("div", "bb-label bb-mode-label", W.DreamcastScreen_Mode_Label),
            picker(v, "ModeBoxItems", "ModeBoxSelectedIndex", W.DreamcastScreen_Mode_Label),
            reset(v, Kit, "ResetMode_Click", W.DreamcastScreen_Mode_Label));
        col.appendChild(modeRow);
        var hint = el("div", "bb-note bb-hint", null, col);
        hint.setAttribute("aria-live", "polite");
        function hintSync() { hint.textContent = str(d.HintTextText); }
        hintSync();
        v.src.watch(d, "HintTextText", hintSync);

        // Choose Picture and the profile's: the computer's file picker for
        // the kinds the dialog's file dialog offers first, the file posted,
        // and the Click sent with its token.
        var posting = false;
        function choose(b, name) {
            b.addEventListener("click", function () {
                if (posting || b.disabled) return;
                pickFile(W.DreamcastScreen_PictureFilter, false, function (files) {
                    if (!files.length || shown !== v) return;
                    posting = true;
                    postFiles(files).then(function (tokens) {
                        posting = false;
                        if (tokens.length) call(v, name, { tokens: tokens });
                    });
                });
            });
        }
        var pictureRow = Kit.settingRow({ minHeight: 44 });
        var choosePicture = button("bb-button", W.DreamcastScreen_ChoosePicture);
        choose(choosePicture, "ChoosePicture_Click");
        pictureRow.add(choosePicture, reset(v, Kit, "ResetPicture_Click", W.DreamcastScreen_Mode_Picture));
        col.appendChild(pictureRow);
        function pictureShown() { pictureRow.hidden = d.PictureRowVisible !== true; }
        pictureShown();
        v.src.watch(d, "PictureRowVisible", pictureShown);

        var profilePanel = el("div", "bb-profile", null, col);
        var chooseProfile = button("bb-button bb-choose-profile", null);
        var chooseText = el("span", "bb-choose-profile-text", null, chooseProfile);
        choose(chooseProfile, "ChooseProfilePicture_Click");
        profilePanel.appendChild(chooseProfile);
        var remove = button("bb-button", W.DreamcastScreen_RemoveProfilePicture);
        remove.addEventListener("click", function () { call(v, "RemoveProfilePicture_Click"); });
        profilePanel.appendChild(remove);
        function profileSync() {
            profilePanel.hidden = d.ProfilePicturePanelVisible !== true;
            chooseText.textContent = str(d.ChooseProfilePictureText);
            chooseProfile.title = str(d.ChooseProfilePictureText);
            remove.hidden = d.RemoveProfilePictureButtonVisible !== true;
        }
        profileSync();
        v.src.watch(d, ["ProfilePicturePanelVisible", "ChooseProfilePictureText", "RemoveProfilePictureButtonVisible"], profileSync);

        var cancel = button("pr-dlg-button", W.Common_Cancel);
        cancel.addEventListener("click", function () { v.cancel(); });
        var save = button("ember-primary pr-dlg-button", W.Common_Save);
        save.addEventListener("click", function () { v.enter(); });
        v.foot.appendChild(cancel);
        v.foot.appendChild(save);
        Win.mount(v);
        Win.run(v);
        // The first part that takes the focus gets it (InitialFocus.First,
        // 22): the mode's list, the shared ComboBox's button.
        var first = modeRow.querySelector(".ui-combo") || modeRow.querySelector("select");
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
    // as pages/devices-flydigi.js follows the Controller Screen dialog. The
    // box holds one of the two at a time, since each is modal.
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
                var player = settings ? known(settings.BlissBoxPlayerDialog) : null;
                var dreamcast = settings ? known(settings.DreamcastScreenDialog) : null;
                var d = player || dreamcast;
                if (shown ? shown.obj === d : !d) return;
                var before = shown ? shown.before : document.activeElement;
                closeDialog(!d);
                if (!d) return;
                if (d === player) openPlayer(d, before);
                else openDreamcast(d, before);
            }
            function followSettings(main) {
                if (setSrc) setSrc.close();
                setSrc = new Kit.Source();
                settings = main ? known(main.Settings) : null;
                if (settings) setSrc.watch(settings, ["BlissBoxPlayerDialog", "DreamcastScreenDialog"], sync);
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
