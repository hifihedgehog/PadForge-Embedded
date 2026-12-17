// The Devices page's Pair dialog (Views/PairDeviceDialog.xaml and .xaml.cs
// at bb59658c8) with the box's family, Bluetooth Controller, which does the
// pairing Windows' Bluetooth settings do for PadForge on a PC.
// PadForge's PairCommand opens the dialog (DevicesPage.xaml 633-641,
// MainWindow.xaml.cs 999-1003), and the box holds it open as
// root.Bluetooth.PairOpen. The families PadForge pairs by itself (Wii,
// DualShock 3, Move, serial and DJI) join the family list as each is
// ported. The box's family's words are the box's (root.Bluetooth.Words),
// and PadForge's where the two share a part.
//
// A Bluetooth request (root.Bluetooth.Prompt) shows over any page, since
// it comes when the other device asks: a code to compare, a PIN or a
// passkey to type, a pairing or a service to allow, or a code to type on
// the other device.
(function (global) {
    "use strict";
    var S = global.BoxShell, Icons = global.BoxIcons, UI = global.BoxUI;
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        Common_Cancel: "Cancel",                                     // 63
        Common_Remove: "Remove",                                     // 66
        Home_FirstRun_Connected: "Connected",                        // 375
        WiiPair_Family: "Controller Family",                         // 4621
        WiiPair_Pair: "Pair",                                        // 4624
        WiiPair_Found: "Found Controllers",                          // 4626
        WiiPair_SuccessFormat: "Paired {0}. It will show up in your device list.", // 4628
        WiiPair_NoBluetooth: "No Bluetooth radio found. Connect a Bluetooth adapter and try again." // 4629
    };

    var pairShown = null, promptShown = null;

    // Whether a key was the input the page took last, which InitialFocus
    // reads as KeyboardPopup.FromKeyboard (Common/KeyboardPopup.cs 27), as
    // pages/devices-sdl.js follows it. The key that opens a dialog comes
    // before the dialog, so the page follows its input from the start.
    var keyLast = false;
    ["keydown", "keyup"].forEach(function (t) {
        global.addEventListener(t, function () { keyLast = true; }, true);
    });
    ["pointerdown", "pointerup", "wheel"].forEach(function (t) {
        global.addEventListener(t, function () { keyLast = false; }, { capture: true, passive: true });
    });

    function model() { return global.padforge && global.padforge.model; }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function list(v) { return Array.isArray(v) ? v.filter(Boolean) : []; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function fmt(words, a) { return str(words).replace("{0}", a); }
    function call(obj, name, arg) {
        var M = model();
        if (M && obj) M.invoke(obj, name, arg);
    }
    function refresh(e) { if (UI && UI.refresh) UI.refresh(e); }

    // -- The Pair dialog --

    // A device's name, or the box's word for one that gave none.
    function nameOf(bt, d) {
        var words = known(bt.Words) || {};
        return str(d && d.Name) || str(words.Unnamed);
    }

    // The Controller Family row (49-62): its label, the family picker,
    // DialogSelect taking the row's room up to 300 (SettingRow.Fills), and
    // its reset, which puts the first family back (ResetSetting_Click, Tag
    // Family). The box's family is the only one ported so far.
    function familyRow(v, Kit, words) {
        var row = Kit.settingRow({ minHeight: 44 });
        var label = S.h("div", "pr-dlg-label", W.WiiPair_Family);
        var select = S.h("select", "bp-family");
        select.setAttribute("data-ui", "ComboBox");
        select.setAttribute("aria-label", W.WiiPair_Family);
        select.style.minWidth = "200px";
        select.style.maxWidth = "300px";
        var opt = S.h("option", null, str(words.Family));
        opt.value = "0";
        select.appendChild(opt);
        select.selectedIndex = 0;
        var reset = S.h("button", "ui-button quiet-reset");
        reset.type = "button";
        reset.setAttribute("data-ui", "SettingResetButton");
        reset.setAttribute("data-setting-label", W.WiiPair_Family);
        reset.addEventListener("click", function () {
            select.selectedIndex = 0;
            refresh(select);
        });
        row.add(label, Kit.fillsSlot(select, 300), reset);
        return row;
    }

    function openPair(bt, before) {
        var Kit = global.BoxPadKit, Win = global.BoxDialogWindow;
        var v = pairShown = Win.view(bt, before);
        var words = known(bt.Words) || {};
        var picked = null, asked = null, rowsSrc = null, lastText = "";
        v.cancel = function () { call(bt, "ClosePair"); };
        v.enter = function () { pairPicked(); };
        Win.frame(v, str(words.Title), { id: "bp-dlg", cls: "bp-dialog" });
        v.body.appendChild(familyRow(v, Kit, words));
        // The family's paragraph (86-88), 8 under the row.
        v.body.appendChild(S.h("div", "bp-instructions", str(words.Instructions)));

        // The live line (132-153): DialogLiveBox 14 under what is over it,
        // the flame 13 by 16 in the wait color, ember once a controller is
        // paired, then 10 on the step before a verdict, 13 in the tertiary
        // text, over the line itself, in the primary text, the secondary
        // text while it narrates, ember for a pairing that took and the
        // danger ink for one that failed (SetStatus, 404-432).
        var live = S.h("div", "bp-live");
        live.hidden = true;
        var flame = S.h("span", "bp-flame");
        live.appendChild(flame);
        var lines = S.h("div", "bp-live-lines");
        var lastStep = S.h("div", "bp-last-step");
        lastStep.hidden = true;
        var status = S.h("div", "bp-status");
        status.setAttribute("role", "status");
        status.setAttribute("aria-live", "polite");
        lines.appendChild(lastStep);
        lines.appendChild(status);
        live.appendChild(lines);
        v.body.appendChild(live);

        // Found Controllers (155-164), here the devices the search finds
        // with a name: DialogHead3 over DialogList, DialogListBox at most 126
        // tall, each row a DialogPickListItem 46 tall at the least that the
        // pointer or the arrow keys pick, Enter or Pair then pairing it.
        var foundPanel = S.h("div", "bp-panel");
        var foundHead = S.h("div", "pr-dlg-head3", W.WiiPair_Found);
        foundHead.setAttribute("role", "heading");
        foundHead.setAttribute("aria-level", "2");
        foundPanel.appendChild(foundHead);
        var foundFrame = S.h("div", "pr-cf-list");
        var foundList = S.h("div", "bp-scroll bp-found");
        foundList.setAttribute("role", "listbox");
        foundList.setAttribute("aria-label", W.WiiPair_Found);
        foundList.setAttribute("data-ui", "ScrollViewer");
        foundFrame.appendChild(foundList);
        foundPanel.appendChild(foundFrame);
        v.body.appendChild(foundPanel);

        // The paired devices, as the serial family lists the controllers it
        // added (166-192): DialogHead3 over DialogList, at most 168 tall,
        // each row DialogListItemLinks, 42 tall at the least, its name, the
        // word Connected while it is, and Remove at its end.
        var pairedPanel = S.h("div", "bp-panel");
        var pairedHead = S.h("div", "pr-dlg-head3", str(words.PairedHead));
        pairedHead.setAttribute("role", "heading");
        pairedHead.setAttribute("aria-level", "2");
        pairedPanel.appendChild(pairedHead);
        var pairedFrame = S.h("div", "pr-cf-list");
        var pairedList = S.h("div", "bp-scroll bp-paired");
        pairedList.setAttribute("role", "list");
        pairedList.setAttribute("aria-label", str(words.PairedHead));
        pairedList.setAttribute("data-ui", "ScrollViewer");
        pairedFrame.appendChild(pairedList);
        pairedPanel.appendChild(pairedFrame);
        v.body.appendChild(pairedPanel);

        // The foot (38-46): Cancel, DialogButton, the cancel, then Pair,
        // DialogPrimaryButton, which shows until a pairing runs and comes
        // back when it ends (ShowWorking, 105-118).
        var cancel = S.h("button", "ui-button pr-dlg-button bp-cancel", W.Common_Cancel);
        cancel.type = "button";
        cancel.addEventListener("click", function () { v.cancel(); });
        var pair = S.h("button", "ui-button ember-primary pr-dlg-button bp-pair", W.WiiPair_Pair);
        pair.type = "button";
        pair.addEventListener("click", function () { pairPicked(); });
        v.foot.appendChild(cancel);
        v.foot.appendChild(pair);

        function devices() { return list(bt.Found).concat(list(bt.Paired)).map(known).filter(Boolean); }
        function busy() { return devices().filter(function (d) { return d.State === "pairing" || d.State === "connecting"; })[0] || null; }

        function pairPicked() {
            if (!picked || pair.hidden || pair.disabled) return;
            asked = { d: picked, seenBusy: false };
            call(picked, "Pair");
        }

        function setStatus(text, kind) {
            // A verdict lifts the line it replaces into the line above it
            // (406-418).
            if ((kind === "success" || kind === "error") && lastText && lastText !== text) {
                lastStep.textContent = lastText;
                lastStep.hidden = false;
            } else if (kind !== "success" && kind !== "error") {
                lastStep.hidden = true;
            }
            lastText = text;
            status.textContent = text;
            status.className = "bp-status" + (kind ? " " + kind : "");
            live.hidden = !text;
            flame.textContent = "";
            flame.appendChild(Icons.flame(16, kind === "success" ? "lit" : "cooling"));
        }

        function showStatus() {
            var b = busy();
            if (asked && !known(asked.d)) asked = null;
            if (asked && asked.d.State !== "") asked.seenBusy = true;
            if (bt.IsAvailable !== true) setStatus(W.WiiPair_NoBluetooth, "error");
            else if (b) setStatus(fmt(b.State === "pairing" ? words.PairingFormat : words.ConnectingFormat, nameOf(bt, b)), "secondary");
            else if (asked && asked.seenBusy) {
                var d = asked.d;
                if (!d.IsPaired) setStatus(fmt(words.FailedFormat, nameOf(bt, d)), "error");
                else if (d.IsConnected) setStatus(fmt(W.WiiPair_SuccessFormat, nameOf(bt, d)), "success");
                else setStatus(fmt(words.NotConnectedFormat, nameOf(bt, d)), "error");
            } else if (bt.IsSearching === true) setStatus(list(bt.Found).length ? str(words.Searching) : str(words.NothingYet), "secondary");
            else setStatus("", "");
            var working = !!b;
            pair.hidden = working;
            pair.disabled = !picked || bt.IsAvailable !== true;
            refresh(pair);
        }

        function foundRow(d, i) {
            var r = S.h("div", "bp-row bp-pick");
            r.setAttribute("role", "option");
            r.tabIndex = d === picked || (!picked && i === 0) ? 0 : -1;
            r.setAttribute("aria-selected", d === picked ? "true" : "false");
            if (d === picked) r.classList.add("picked");
            r.appendChild(S.h("span", "bp-name", nameOf(bt, d)));
            r.addEventListener("mousedown", function () { pick(d, true); });
            r.addEventListener("keydown", function (e) {
                var rows = Array.prototype.slice.call(foundList.children);
                var at = rows.indexOf(r);
                var to = e.key === "ArrowDown" ? at + 1 : e.key === "ArrowUp" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? rows.length - 1 : -2;
                if (to === -2) return;
                e.preventDefault();
                var found = list(bt.Found).map(known).filter(Boolean);
                if (to >= 0 && to < found.length) pick(found[to], true);
            });
            return r;
        }

        function pick(d, focus) {
            picked = d;
            drawRows();
            showStatus();
            if (focus) {
                var row = foundList.querySelector(".bp-row.picked");
                if (row) row.focus({ preventScroll: false });
            }
        }

        function pairedRow(d) {
            var r = S.h("div", "bp-row bp-link");
            r.setAttribute("role", "listitem");
            r.appendChild(S.h("span", "bp-name", nameOf(bt, d)));
            var tag = S.h("span", "bp-tag", W.Home_FirstRun_Connected);
            tag.hidden = d.IsConnected !== true;
            r.appendChild(tag);
            var remove = S.h("button", "ui-button pr-dlg-button bp-remove", W.Common_Remove);
            remove.type = "button";
            remove.disabled = d.State !== "";
            remove.addEventListener("click", function () { call(d, "Remove"); });
            r.appendChild(remove);
            return r;
        }

        function drawRows() {
            if (rowsSrc) rowsSrc.close();
            rowsSrc = new Kit.Source();
            var found = list(bt.Found).map(known).filter(Boolean);
            var paired = list(bt.Paired).map(known).filter(Boolean);
            if (picked && found.indexOf(picked) < 0) picked = null;
            var hadFocus = foundList.contains(document.activeElement);
            foundList.textContent = "";
            found.forEach(function (d, i) { foundList.appendChild(foundRow(d, i)); });
            pairedList.textContent = "";
            paired.forEach(function (d) { pairedList.appendChild(pairedRow(d)); });
            pairedPanel.hidden = paired.length === 0;
            foundPanel.hidden = found.length === 0;
            found.concat(paired).forEach(function (d) {
                rowsSrc.watch(d, ["Name", "State", "IsPaired", "IsConnected", "Problem"], function () { drawRows(); showStatus(); });
            });
            if (hadFocus) {
                var keep = foundList.querySelector(".bp-row.picked") || foundList.firstElementChild;
                if (keep) keep.focus({ preventScroll: true });
            }
        }

        v.src.watch(bt, ["Found", "Paired"], function () { drawRows(); showStatus(); });
        v.src.watch(bt, ["IsSearching", "IsAvailable"], showStatus);
        v.src.offs.push(function () { if (rowsSrc) rowsSrc.close(); });
        drawRows();
        showStatus();
        var fromKeyboard = keyLast;
        Win.mount(v);
        Win.run(v);
        // The search runs while the dialog shows the box's family.
        call(bt, "Search", true);
        // InitialFocus.First on the body (48, Common/InitialFocus.cs
        // 34-48): when a key opened the dialog, its first control takes the
        // focus, the Controller Family picker, and when the mouse did,
        // nothing does.
        if (fromKeyboard && !v.frame.contains(document.activeElement)) {
            var first = Array.prototype.slice.call(v.body.querySelectorAll("select, input, button, [tabindex]")).filter(function (e) {
                return !e.disabled && e.tabIndex >= 0 && e.getClientRects().length > 0;
            })[0];
            if (first) first.focus({ preventScroll: true });
        }
    }

    function closePair(restore) {
        var v = pairShown;
        if (!v) return;
        pairShown = null;
        global.BoxDialogWindow.unmount(v, restore);
    }

    // -- A Bluetooth request --

    // The six digits split in two, as PadForge writes a code to compare
    // (RemoteLinkPairDialog.xaml.cs 28-33).
    function codeText(code) {
        var c = str(code);
        return c.length === 6 ? c.slice(0, 3) + " " + c.slice(3) : c;
    }

    // The request in the window's frame, 560 wide with no X (DialogWindow.cs
    // 31-32): the question as the title, what to do under it, the code in
    // DialogCodeBox where there is one (Dialogs.xaml 467-476), a box for a
    // PIN or a passkey, and the foot. Reject is the default and the cancel
    // and takes the first focus, as in PadForge's pairing dialog
    // (RemoteLinkPairDialog.xaml 19-21, .xaml.cs 19-21), so Enter and
    // Escape answer no, and the yes runs on a click, or on Enter once Tab
    // has brought the focus to it. In a PIN or passkey box Enter answers
    // with what was typed.
    function openPrompt(p, bt, before) {
        var Win = global.BoxDialogWindow;
        var v = promptShown = Win.view(p, before);
        var words = known(bt.Words) || {};
        var name = str(p.DeviceName) || str(words.Unnamed);
        var kind = str(p.Kind);
        var title = kind === "confirm" ? words.ConfirmTitleFormat
            : kind === "pin" ? words.PinTitleFormat
            : kind === "passkey" ? words.PasskeyTitleFormat
            : kind === "show-pin" || kind === "show-passkey" ? words.ShowTitleFormat
            : kind === "authorize" ? words.AuthorizeTitleFormat
            : words.ServiceTitleFormat;
        var line = kind === "confirm" ? words.ConfirmLine
            : kind === "pin" ? words.PinLine
            : kind === "show-pin" || kind === "show-passkey" ? words.ShowLine
            : "";
        v.cancel = function () { call(p, "Reject"); };
        v.enter = function () { call(p, "Reject"); };
        Win.frame(v, fmt(title, name), { id: "bq-dlg", cls: "bq-dialog" });
        Win.subtitle(v, str(line));
        var input = null;
        if (kind === "confirm" || kind === "show-pin" || kind === "show-passkey") {
            var code = S.h("div", "bq-code");
            var text = S.h("span", "bq-code-text", codeText(p.Code));
            code.appendChild(text);
            v.body.appendChild(code);
            v.src.watch(p, "Code", function () { text.textContent = codeText(p.Code); });
        }
        if (kind === "pin" || kind === "passkey") {
            input = global.BoxPadKit.keyboardRing(v.src, S.h("input", "text-box pr-dlg-name bq-input"));
            input.type = "text";
            input.spellcheck = false;
            input.autocomplete = "off";
            input.setAttribute("aria-label", fmt(title, name));
            input.setAttribute("data-accepts-return", "");
            input.maxLength = kind === "pin" ? 16 : 6;
            if (kind === "passkey") input.inputMode = "numeric";
            input.addEventListener("keydown", function (e) {
                if (e.key !== "Enter") return;
                e.preventDefault();
                e.stopPropagation();
                call(p, "Submit", { text: input.value });
            });
            v.body.appendChild(input);
        }
        v.body.hidden = !v.body.firstChild;
        var no = S.h("button", "ui-button pr-dlg-button bq-reject",
            kind === "show-pin" || kind === "show-passkey" ? W.Common_Cancel : str(words.Reject));
        no.type = "button";
        no.addEventListener("click", function () { call(p, "Reject"); });
        v.foot.appendChild(no);
        if (kind !== "show-pin" && kind !== "show-passkey") {
            var yes = S.h("button", "ui-button ember-primary pr-dlg-button bq-accept",
                kind === "authorize" || kind === "service" ? str(words.Allow) : W.WiiPair_Pair);
            yes.type = "button";
            yes.addEventListener("click", function () {
                if (input) call(p, "Submit", { text: input.value });
                else call(p, "Accept");
            });
            v.foot.appendChild(yes);
        }
        Win.mount(v);
        Win.run(v);
        (input || no).focus({ preventScroll: true });
    }

    function closePrompt(restore) {
        var v = promptShown;
        if (!v) return;
        promptShown = null;
        global.BoxDialogWindow.unmount(v, restore);
    }

    // The Pair dialog and the request, from each graph on: a new one in
    // place of the one shown, none when the box's member goes back. The
    // request mounts after the dialog, so it goes over it.
    function follow() {
        var M = model();
        if (!M || !M.onGraph) return;
        var rootSrc = null, btSrc = null;
        M.onGraph(function (root) {
            if (rootSrc) rootSrc.close();
            if (btSrc) btSrc.close();
            btSrc = null;
            closePrompt(false);
            closePair(false);
            var Kit = global.BoxPadKit;
            if (!Kit || !global.BoxDialogWindow) return;
            rootSrc = new Kit.Source();
            function syncPair(bt) {
                var open = !!bt && bt.PairOpen === true;
                if (pairShown ? pairShown.obj === bt && open : !open) return;
                var before = pairShown ? pairShown.before : document.activeElement;
                closePair(!open);
                if (open) {
                    // A request already up stays over the dialog.
                    var p = promptShown;
                    if (p) closePrompt(false);
                    openPair(bt, before);
                    if (p) syncPrompt(bt);
                }
            }
            function syncPrompt(bt) {
                var p = bt ? known(bt.Prompt) : null;
                if (promptShown ? promptShown.obj === p : !p) return;
                var before = promptShown ? promptShown.before : document.activeElement;
                closePrompt(!p);
                if (p) openPrompt(p, bt, before);
            }
            function follows() {
                if (btSrc) btSrc.close();
                btSrc = new Kit.Source();
                var bt = known(root.Bluetooth);
                if (bt) {
                    btSrc.watch(bt, "PairOpen", function () { syncPair(bt); });
                    btSrc.watch(bt, "Prompt", function () { syncPrompt(bt); });
                }
                syncPair(bt);
                syncPrompt(bt);
            }
            rootSrc.watch(root, "Bluetooth", follows);
            follows();
        });
    }

    follow();
})(window);
