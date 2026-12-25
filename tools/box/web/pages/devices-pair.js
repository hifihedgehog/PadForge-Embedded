// The Devices page's Pair dialog (Views/PairDeviceDialog.xaml and .xaml.cs
// at bb59658c8) with the box's family, Bluetooth Controller, which does the
// pairing Windows' Bluetooth settings do for PadForge on a PC
// (model/BoxBluetooth.cs). PadForge's PairCommand opens the dialog
// (DevicesPage.xaml 633-641, MainWindow.xaml.cs 999-1003), and the box
// holds it open as root.Bluetooth.PairOpen. PadForge's Wii, DualShock 3 and
// Move families follow the box's in the family list, drawn from PadForge's
// own dialog, which the box runs while the page's is open (root.PairDevice,
// model/PairDevice.cs). Its serial family follows them, whose
// controllers the box reads on its COM ports (sdlbox/serial.c),
// and its DJI family, whose remotes are added by address and read over the
// network (sdlbox/djinet.c). The box's family's words are the box's
// (root.Bluetooth.Words), and PadForge's where the two share a part.
//
// A Bluetooth request (root.Bluetooth.Prompt) shows over any page, since
// it comes when the other device asks: a code to compare, a PIN or a
// passkey to type, a pairing or a service to allow, or a code to type on
// the other device.
(function (global) {
    "use strict";
    var S = global.BoxShell, Icons = global.BoxIcons, UI = global.BoxUI;
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = BoxWords({
        Common_Cancel: "Cancel",                                     // 63
        Common_Remove: "Remove",                                     // 66
        Home_FirstRun_Connected: "Connected",                        // 375
        WiiPair_Step1: "Open the battery cover and press the red SYNC button.", // 4615
        WiiPair_Step2: "Keep the remote near this PC while its lights blink.", // 4616
        WiiPair_Family: "Controller Family",                         // 4621
        WiiPair_FamilyWii: "Nintendo Wii",                           // 4622
        WiiPair_Pair: "Pair",                                        // 4624
        WiiPair_Done: "Done",                                        // 4632
        SerialPair_Family: "Serial Controller (COM Port)",           // 4646
        SerialPair_Port: "Port",                                     // 4648
        SerialPair_Controller: "Controller",                         // 4649
        SerialPair_Added: "Added Controllers",                       // 4650
        WiiPair_Found: "Found Controllers",                          // 4626
        WiiPair_SuccessFormat: "Paired {0}. It will show up in your device list.", // 4628
        WiiPair_NoBluetooth: "No Bluetooth radio found. Connect a Bluetooth adapter and try again.", // 4629
        WiiPair_FamilyDs3: "Sony DualShock 3",                       // 4633
        MovePair_Family: "PlayStation Move / Navigation",            // 4645
        DjiPair_Family: "DJI RC or RC 2 (Network)",                  // 4654
        DjiPair_Address: "Address",                                  // 4656
        DjiPair_Added: "Added Remotes"                               // 4657
    });

    // What the page reads of PadForge's dialog (model/PairDevice.cs).
    var OWN = ["BoxFamily", "Family", "FamilyEnabled", "TitleText", "WiiStepsShown", "InstructionsShown",
        "SerialPickersShown", "SerialPorts", "SerialPort", "SerialNames", "SerialController", "SerialAddedShown",
        "SerialAddedNames",
        "InstructionsTextText", "StatusShown", "StatusTextText", "StatusBrush", "LastStepShown", "LastStepTextText",
        "FlameBrush", "FoundShown", "FoundNames", "PairShown", "PairEnabled", "PairContent", "DismissContent",
        "DjiPickersShown", "DjiAddedShown", "DjiAddedNames"];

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
    function fmt(words, a) { return str(words).replace("{0}", function () { return a; }); }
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
    // Family) and takes no click while the list takes no pick (61). The
    // box's family comes first. PadForge's Wii, DualShock 3 and Move
    // families follow it (55-57) while the box has PadForge's dialog
    // (own). pick(n) gets -1 for the box's family, or the family's index
    // in PadForge's list.
    function familyRow(Kit, words, pick, reset) {
        var row = Kit.settingRow({ minHeight: 44 });
        var label = S.h("div", "pr-dlg-label", W.WiiPair_Family);
        var select = S.h("select", "bp-family");
        select.setAttribute("data-ui", "ComboBox");
        select.setAttribute("aria-label", W.WiiPair_Family);
        select.style.minWidth = "200px";
        select.style.maxWidth = "300px";
        var button = S.h("button", "ui-button quiet-reset");
        button.type = "button";
        button.setAttribute("data-ui", "SettingResetButton");
        button.setAttribute("data-setting-label", W.WiiPair_Family);
        button.addEventListener("click", function () { if (!button.disabled) reset(); });
        select.addEventListener("change", function () { pick(Number(select.value)); });
        row.add(label, Kit.fillsSlot(select, 300), button);
        var f = { row: row, select: select, reset: button, own: null };
        f.families = function (own) {
            if (f.own === own) return;
            f.own = own;
            select.textContent = "";
            var list = [[-1, str(words.Family)]];
            if (own) list.push([0, W.WiiPair_FamilyWii], [1, W.WiiPair_FamilyDs3], [2, W.MovePair_Family], [3, W.SerialPair_Family],
                [4, W.DjiPair_Family]);
            list.forEach(function (o) {
                var opt = S.h("option", null, o[1]);
                opt.value = String(o[0]);
                select.appendChild(opt);
            });
            select.selectedIndex = 0;
        };
        f.families(false);
        return f;
    }

    // A ListBox in DialogListBox whose rows are lines of text, each with its
    // Remove or with none, for FoundList, SerialAddedList and DjiAddedList
    // (PairDeviceDialog.xaml). The list is one stop for Tab: the row that had
    // the focus last, the first at the start, and Tab goes from the row to
    // its Remove and then past the list (TabNavigation Once, wpf ListBox.cs
    // 62, and Local, ListBoxItem.cs 46). A press of the left or the right
    // button on a row away from its Remove gives it the focus
    // (ListBoxItem.cs 241-274), and the arrow keys go from row to row. Home,
    // End, Page Up, Page Down and the text search on words(line) are the
    // shared list's (controls/controls.js, listKeys). No pick shows, as the
    // rows' template draws none (DialogListItemTemplate, Dialogs.xaml).
    // Gives back show(lines), which draws the lines when they change and
    // leaves the focus on the line that held it.
    function lineList(src, box, o) {
        var Kit = global.BoxPadKit;
        var rows = [], stop = null, shown = "";
        function of(t) { return rows.filter(function (r) { return r.node.contains(t); })[0] || null; }
        function stops() {
            if (rows.indexOf(stop) < 0) stop = rows[0] || null;
            rows.forEach(function (r) {
                r.node.tabIndex = r === stop ? 0 : -1;
                if (r.remove) r.remove.tabIndex = r.node.tabIndex;
            });
        }
        function row(line) {
            var node = Kit.keyboardRing(src, S.h("div", "bp-row bp-link")), remove = null;
            node.setAttribute("role", "listitem");
            node.setAttribute("aria-label", line);
            node.appendChild(S.h("span", "bp-name" + (o.cls ? " " + o.cls : ""), line));
            if (o.remove) {
                remove = S.h("button", "ui-button pr-dlg-button bp-remove", W.Common_Remove);
                remove.type = "button";
                remove.addEventListener("click", function () { o.remove(line); });
                node.appendChild(remove);
            }
            box.appendChild(node);
            return { node: node, line: line, remove: remove };
        }
        box.addEventListener("mousedown", function (e) {
            var r = e.button === 0 || e.button === 2 ? of(e.target) : null;
            if (!r || e.target.closest("button")) return;
            e.preventDefault();
            r.node.focus({ preventScroll: true });
        });
        box.addEventListener("focusin", function (e) {
            var r = of(e.target);
            if (!r) return;
            stop = r;
            stops();
            if (e.target === r.node) r.node.scrollIntoView({ block: "nearest", inline: "nearest" });
        });
        UI.listKeys(box, {
            rows: function () { return rows.map(function (r) { return r.node; }); },
            words: function (i) { return o.words ? o.words(rows[i].line) : rows[i].line; },
            go: function (i) { rows[i].node.focus({ preventScroll: true }); }
        });
        box.addEventListener("keydown", function (e) {
            if (e.defaultPrevented || e.altKey || e.metaKey) return;
            var i = rows.indexOf(of(e.target)), to = e.key === "ArrowDown" ? i + 1 : e.key === "ArrowUp" ? i - 1 : -1;
            if (i < 0 || !/^Arrow(Up|Down)$/.test(e.key)) return;
            e.preventDefault();
            if (rows[to]) rows[to].node.focus({ preventScroll: true });
        });
        return function (lines) {
            if (lines === shown) return;
            shown = lines;
            var had = of(document.activeElement);
            var onRemove = !!had && had.remove === document.activeElement;
            // Two lines can read alike, so a line keeps its place among them.
            var was = stop, at = rows.indexOf(was);
            box.textContent = "";
            rows = lines.split("\n").filter(Boolean).map(row);
            stop = was && (rows[at] && rows[at].line === was.line ? rows[at] : rows.filter(function (r) { return r.line === was.line; })[0]) || null;
            var same = had && stop;
            stops();
            if (same) (onRemove ? same.remove : same.node).focus({ preventScroll: true });
        };
    }

    function openPair(bt, before, root) {
        var Kit = global.BoxPadKit, Win = global.BoxDialogWindow;
        var v = pairShown = Win.view(bt, before);
        var words = known(bt.Words) || {};
        var picked = null, asked = null, rowsSrc = null, ownSrc = null, lastText = "", pd = null;
        // Whether one of PadForge's families shows: while the box's copy of
        // PadForge's dialog has the box's family off.
        function own() { return !!pd && pd.BoxFamily === false; }
        // Cancel, Done and Escape run PadForge's Dismiss_Click (392-397),
        // whose close also closes the box's dialog (PageRoot.PairDevice.cs).
        // Enter pairs the box's pick. PadForge's Pair is no default button
        // (42-44, Dialogs.xaml 41-48), so Enter does not press it.
        v.cancel = function () {
            if (pd) call(pd, "Dismiss_Click");
            else call(bt, "ClosePair");
        };
        v.enter = function () { if (!own()) pairPicked(); };
        Win.frame(v, str(words.Title), { id: "bp-dlg", cls: "bp-dialog" });
        var title = v.frame.querySelector(".pr-dlg-title");
        var family = familyRow(Kit, words, function (n) {
            if (pd) call(pd, "PickFamily", { index: n });
            // The box's search runs while its family shows.
            call(bt, "Search", n < 0);
        }, function () {
            if (pd) call(pd, "ResetSetting_Click", { tag: "Family" });
            else {
                family.select.selectedIndex = 0;
                refresh(family.select);
            }
            call(bt, "Search", true);
        });
        v.body.appendChild(family.row);

        // The Wii's two steps (64-84), 8 under the row: each number in a
        // column 20 wide (68 and 77) beside its words, which wrap, the
        // second 8 under the first.
        var steps = S.h("div", "bp-steps");
        [["1.", W.WiiPair_Step1], ["2.", W.WiiPair_Step2]].forEach(function (step) {
            var r = S.h("div", "bp-step");
            r.appendChild(S.h("span", "bp-step-number", step[0]));
            r.appendChild(S.h("span", "bp-step-text", step[1]));
            steps.appendChild(r);
        });
        steps.hidden = true;
        v.body.appendChild(steps);

        // The family's paragraph (86-88), 8 under the row: the box's words
        // for its family, and PadForge's InstructionsText for PadForge's.
        var instructions = S.h("div", "bp-instructions", str(words.Instructions));
        v.body.appendChild(instructions);

        // The DJI family's address (119-130), 4 under what is over it: its
        // label, DialogTextBox taking the row's room, and its reset. The
        // box holds what is typed once the focus leaves the text box, and
        // Add sends it first, so a click that moves no focus adds what
        // shows.
        var djiSite = S.h("div", "bp-dji"), djiAddress = null;
        djiSite.hidden = true;
        v.body.appendChild(djiSite);
        function makeDji() {
            djiSite.textContent = "";
            djiAddress = null;
            if (!pd) return;
            var row = Kit.settingRow({ minHeight: 44 });
            djiAddress = Kit.textEdit(ownSrc, pd, "DjiAddressText", { cls: "pr-dlg-name", label: W.DjiPair_Address });
            djiAddress.setAttribute("data-fills", "");
            row.add(S.h("div", "pr-dlg-label", W.DjiPair_Address), djiAddress,
                Kit.settingReset(ownSrc, pd, "ResetSetting_Click", W.DjiPair_Address, { tag: "DjiAddress" }));
            djiSite.appendChild(row);
        }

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

        // PadForge's Found Controllers (155-164): the Wii Remotes its search
        // has found, a name to a row, each DialogListItemLinks (161).
        var ownFoundPanel = S.h("div", "bp-panel");
        var ownFoundHead = S.h("div", "pr-dlg-head3", W.WiiPair_Found);
        ownFoundHead.setAttribute("role", "heading");
        ownFoundHead.setAttribute("aria-level", "2");
        ownFoundPanel.appendChild(ownFoundHead);
        var ownFoundFrame = S.h("div", "pr-cf-list");
        var ownFoundList = S.h("div", "bp-scroll bp-found");
        ownFoundList.setAttribute("role", "list");
        ownFoundList.setAttribute("aria-label", W.WiiPair_Found);
        ownFoundList.setAttribute("data-ui", "ScrollViewer");
        ownFoundFrame.appendChild(ownFoundList);
        var showFound = lineList(v.src, ownFoundList, {});
        ownFoundPanel.appendChild(ownFoundFrame);
        ownFoundPanel.hidden = true;
        v.body.appendChild(ownFoundPanel);

        // The serial family (model/PairDevice.Serial.cs): the port and the
        // controller on it (100-117), under the paragraph, each a label,
        // DialogSelect taking the row's room and its reset. The port list
        // is read again as it opens (105).
        var serialSite = S.h("div", "bp-serial");
        serialSite.hidden = true;
        instructions.insertAdjacentElement("afterend", serialSite);
        function serialRow(label, tag, pick) {
            var row = Kit.settingRow({ minHeight: 44 });
            var select = S.h("select", "bp-family");
            select.setAttribute("data-ui", "ComboBox");
            select.setAttribute("aria-label", label);
            select.addEventListener("change", function () { pick(select); });
            var reset = S.h("button", "ui-button quiet-reset");
            reset.type = "button";
            reset.setAttribute("data-ui", "SettingResetButton");
            reset.setAttribute("data-setting-label", label);
            reset.addEventListener("click", function () { call(pd, "ResetSetting_Click", { tag: tag }); });
            row.add(S.h("div", "pr-dlg-label", label), Kit.fillsSlot(select), reset);
            serialSite.appendChild(row);
            return select;
        }
        var serialPort = serialRow(W.SerialPair_Port, "SerialPort", function (select) {
            var opt = select.options[select.selectedIndex];
            if (opt) call(pd, "PickPort", { name: opt.textContent });
        });
        serialPort.addEventListener("dropdownopened", function () { call(pd, "PortCombo_DropDownOpened"); });
        var serialPad = serialRow(W.SerialPair_Controller, "SerialController", function (select) {
            call(pd, "PickController", { index: select.selectedIndex });
        });
        function fillSerial(select, text, index) {
            if (select.getAttribute("data-lines") !== text) {
                select.setAttribute("data-lines", text);
                select.textContent = "";
                text.split("\n").filter(Boolean).forEach(function (line) { select.appendChild(S.h("option", null, line)); });
            }
            select.selectedIndex = typeof index === "number" ? index : -1;
            refresh(select);
        }

        // The controllers added so far (168-192), each with its Remove.
        var serialPanel = S.h("div", "bp-panel bp-serial-added");
        var serialHead = S.h("div", "pr-dlg-head3", W.SerialPair_Added);
        serialHead.setAttribute("role", "heading");
        serialHead.setAttribute("aria-level", "2");
        serialPanel.appendChild(serialHead);
        var serialFrame = S.h("div", "pr-cf-list");
        var serialList = S.h("div", "bp-scroll bp-paired");
        serialList.setAttribute("role", "list");
        serialList.setAttribute("aria-label", W.SerialPair_Added);
        serialList.setAttribute("data-ui", "ScrollViewer");
        serialFrame.appendChild(serialList);
        serialPanel.appendChild(serialFrame);
        serialPanel.hidden = true;
        v.body.appendChild(serialPanel);
        // SerialControllerEntry has no words of its own (SerialControllers.cs),
        // so the search reads the name of its type on every row.
        var showSerial = lineList(v.src, serialList, {
            words: function () { return "PadForge.Common.Input.SerialControllerEntry"; },
            remove: function (line) { call(pd, "SerialRemove_Click", { tag: line }); }
        });
        function drawSerial(on) {
            serialSite.hidden = !on || pd.SerialPickersShown !== true;
            serialPanel.hidden = !on || pd.SerialAddedShown !== true;
            if (!serialSite.hidden) {
                fillSerial(serialPort, str(pd.SerialPorts), pd.SerialPort);
                fillSerial(serialPad, str(pd.SerialNames), pd.SerialController);
            }
            showSerial(on ? str(pd.SerialAddedNames) : "");
        }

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

        // The DJI remotes added so far (194-220): DialogHead3 over
        // DialogList, at most 168 tall, each row its address at 13 cut
        // short with an ellipsis 12 before its Remove.
        var djiPanel = S.h("div", "bp-panel bp-dji-added");
        var djiHead = S.h("div", "pr-dlg-head3", W.DjiPair_Added);
        djiHead.setAttribute("role", "heading");
        djiHead.setAttribute("aria-level", "2");
        djiPanel.appendChild(djiHead);
        var djiFrame = S.h("div", "pr-cf-list");
        var djiList = S.h("div", "bp-scroll bp-paired");
        djiList.setAttribute("role", "list");
        djiList.setAttribute("aria-label", W.DjiPair_Added);
        djiList.setAttribute("data-ui", "ScrollViewer");
        djiFrame.appendChild(djiList);
        djiPanel.appendChild(djiFrame);
        djiPanel.hidden = true;
        v.body.appendChild(djiPanel);
        var showDji = lineList(v.src, djiList, {
            cls: "bp-address",
            remove: function (key) { call(pd, "DjiRemove_Click", { tag: key }); }
        });
        function drawDji(on) {
            djiSite.hidden = !on || pd.DjiPickersShown !== true;
            djiPanel.hidden = !on || pd.DjiAddedShown !== true;
            showDji(on ? str(pd.DjiAddedNames) : "");
        }

        // The foot (38-46): Cancel, DialogButton, the cancel, then Pair,
        // DialogPrimaryButton, which shows until a pairing runs and comes
        // back when it ends (ShowWorking, 105-118). In PadForge's families
        // both read PadForge's dialog: Cancel reads Done once something
        // paired (165 and 275), and Pair takes no click while it is
        // disabled or hidden.
        var cancel = S.h("button", "ui-button pr-dlg-button bp-cancel", W.Common_Cancel);
        cancel.type = "button";
        cancel.addEventListener("click", function () { v.cancel(); });
        var pair = S.h("button", "ui-button ember-primary pr-dlg-button bp-pair", W.WiiPair_Pair);
        pair.type = "button";
        pair.addEventListener("click", function () {
            if (!own()) pairPicked();
            else if (!pair.hidden && !pair.disabled) {
                if (djiAddress) djiAddress.commit();
                call(pd, "Pair_Click");
            }
        });
        v.foot.appendChild(cancel);
        v.foot.appendChild(pair);

        function devices() { return list(bt.Found).concat(list(bt.Paired)).map(known).filter(Boolean); }
        function busy() { return devices().filter(function (d) { return d.State === "pairing" || d.State === "connecting"; })[0] || null; }

        function pairPicked() {
            if (!picked || pair.hidden || pair.disabled) return;
            asked = { d: picked, seenBusy: false, good: false };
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

        // PadForge's live line as its SetStatus left it (404-432): the words
        // in the brush it set, the step before a verdict over them, and
        // the flame lit in ember once something paired. Then its foot.
        function showOwn() {
            var brush = str(pd.StatusBrush);
            var kind = brush === "EmberHotBrush" ? "success" : brush === "DangerInkBrush" ? "error"
                : brush === "TextFillColorSecondaryBrush" ? "secondary" : "";
            live.hidden = pd.StatusShown !== true;
            status.textContent = str(pd.StatusTextText);
            status.className = "bp-status" + (kind ? " " + kind : "");
            lastStep.hidden = pd.LastStepShown !== true;
            lastStep.textContent = str(pd.LastStepTextText);
            flame.textContent = "";
            flame.appendChild(Icons.flame(16, str(pd.FlameBrush) === "EmberBrush" ? "lit" : "cooling"));
            lastText = "";
            pair.hidden = pd.PairShown !== true;
            pair.disabled = pd.PairEnabled !== true;
            pair.textContent = str(pd.PairContent) || W.WiiPair_Pair;
            refresh(pair);
        }

        // The verdict on the pairing asked for here, the words a last line
        // that PadForge writes once: a success stands when the controller
        // falls asleep, and one that connects a moment after it paired
        // turns to it. A paired controller that is on neither list any more
        // was removed, and its verdict goes with it. One that never paired
        // keeps its line when BlueZ drops it.
        function showStatus() {
            if (own()) {
                cancel.textContent = str(pd.DismissContent) || W.Common_Cancel;
                return showOwn();
            }
            pair.textContent = W.WiiPair_Pair;
            var b = busy();
            if (asked && asked.d.State !== "") asked.seenBusy = true;
            if (asked && asked.seenBusy && (asked.good || asked.d.IsPaired) && devices().indexOf(asked.d) < 0) asked = null;
            if (bt.IsAvailable !== true) setStatus(W.WiiPair_NoBluetooth, "error");
            else if (b) setStatus(fmt(b.State === "pairing" ? words.PairingFormat : words.ConnectingFormat, nameOf(bt, b)), "secondary");
            else if (asked && asked.seenBusy) {
                var d = asked.d;
                if (d.IsPaired && d.IsConnected) asked.good = true;
                if (asked.good) setStatus(fmt(W.WiiPair_SuccessFormat, nameOf(bt, d)), "success");
                else if (!d.IsPaired) setStatus(fmt(words.FailedFormat, nameOf(bt, d)), "error");
                else setStatus(fmt(words.NotConnectedFormat, nameOf(bt, d)), "error");
            } else if (bt.IsSearching === true) setStatus(list(bt.Found).length ? str(words.Searching) : str(words.NothingYet), "secondary");
            else setStatus("", "");
            var working = !!b;
            pair.hidden = working;
            pair.disabled = !picked || bt.IsAvailable !== true;
            // Done once something paired, as the dialog's own families have it
            // (PairDeviceDialog.xaml.cs 165 and 275).
            cancel.textContent = asked && asked.good ? W.WiiPair_Done : W.Common_Cancel;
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
                var to = e.key === "ArrowDown" ? at + 1 : e.key === "ArrowUp" ? at - 1 : -2;
                if (to === -2) return;
                e.preventDefault();
                var found = list(bt.Found).map(known).filter(Boolean);
                if (to >= 0 && to < found.length) pick(found[to], true);
            });
            return r;
        }

        // Home, End, Page Up, Page Down and the text search on the names,
        // which PadForge's list holds as its items (PairDeviceDialog.xaml.cs
        // 235), are the shared list's (controls/controls.js, listKeys).
        UI.listKeys(foundList, {
            rows: function () { return Array.prototype.slice.call(foundList.querySelectorAll(".bp-row")); },
            words: function (i) { return nameOf(bt, list(bt.Found).map(known).filter(Boolean)[i]); },
            go: function (i) { pick(list(bt.Found).map(known).filter(Boolean)[i], true); }
        });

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
            var name = r.appendChild(S.h("span", "bp-name"));
            var tag = r.appendChild(S.h("span", "bp-tag", W.Home_FirstRun_Connected));
            var remove = S.h("button", "ui-button pr-dlg-button bp-remove", W.Common_Remove);
            remove.type = "button";
            remove.addEventListener("click", function () {
                if (asked && asked.d === d) asked = null;
                call(d, "Remove");
            });
            r.appendChild(remove);
            return {
                node: r,
                sync: function () {
                    name.textContent = nameOf(bt, d);
                    tag.hidden = d.IsConnected !== true;
                    remove.disabled = d.State !== "";
                }
            };
        }

        // The paired rows in the box's order. A device keeps its row, so a
        // Remove that has the focus or is being pressed stays under it
        // while the search changes other devices: the rows of devices gone
        // leave first, and only a row out of its place moves.
        var pairedRows = new Map();
        function drawPaired(paired) {
            pairedRows.forEach(function (row, d) {
                if (paired.indexOf(d) >= 0) return;
                row.node.remove();
                pairedRows.delete(d);
            });
            var at = pairedList.firstChild;
            paired.forEach(function (d) {
                var row = pairedRows.get(d);
                if (!row) pairedRows.set(d, row = pairedRow(d));
                row.sync();
                if (row.node === at) at = at.nextSibling;
                else pairedList.insertBefore(row.node, at);
            });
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
            drawPaired(paired);
            pairedPanel.hidden = paired.length === 0 || own();
            foundPanel.hidden = found.length === 0 || own();
            found.concat(paired).forEach(function (d) {
                rowsSrc.watch(d, ["Name", "State", "IsPaired", "IsConnected"], function () { drawRows(); showStatus(); });
            });
            if (hadFocus) {
                var keep = foundList.querySelector(".bp-row.picked") || foundList.firstElementChild;
                if (keep) keep.focus({ preventScroll: true });
            }
        }

        // The parts that belong to the family shown: the title Family_
        // SelectionChanged sets (69-73), the Wii's steps or the paragraph,
        // the box's lists or PadForge's Found Controllers, then the live
        // line and the foot.
        function drawOwn() {
            var on = own();
            title.textContent = on ? str(pd.TitleText) : str(words.Title);
            family.families(!!pd);
            family.select.value = String(on ? pd.Family : -1);
            family.select.disabled = !!pd && pd.FamilyEnabled !== true;
            family.reset.disabled = family.select.disabled;
            refresh(family.select);
            refresh(family.reset);
            steps.hidden = !on || pd.WiiStepsShown !== true;
            instructions.textContent = on ? str(pd.InstructionsTextText) : str(words.Instructions);
            instructions.hidden = on && pd.InstructionsShown !== true;
            drawSerial(on);
            ownFoundPanel.hidden = !on || pd.FoundShown !== true;
            showFound(on ? str(pd.FoundNames) : "");
            drawDji(on);
            drawRows();
            showStatus();
        }

        // PadForge's dialog, from when the box has made it to when it goes.
        function followOwn() {
            var p = known(root.PairDevice);
            if (p === pd) return;
            if (ownSrc) ownSrc.close();
            ownSrc = null;
            pd = p;
            if (pd) {
                ownSrc = new Kit.Source();
                ownSrc.watch(pd, OWN, drawOwn);
            }
            makeDji();
            drawOwn();
        }

        v.src.watch(bt, ["Found", "Paired"], function () { drawRows(); showStatus(); });
        v.src.watch(bt, ["IsSearching", "IsAvailable"], showStatus);
        v.src.watch(root, "PairDevice", followOwn);
        v.src.offs.push(function () {
            if (rowsSrc) rowsSrc.close();
            if (ownSrc) ownSrc.close();
        });
        followOwn();
        var fromKeyboard = keyLast;
        v.rank = 2;
        Win.mount(v);
        Win.run(v);
        // The search runs while the dialog shows the box's family. A page
        // that comes back, or a second one, can find one of PadForge's.
        call(bt, "Search", !own());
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
        v.rank = 3;
        v.wake = function () { (input || no).focus({ preventScroll: true }); };
        Win.mount(v);
        Win.run(v);
        v.wake();
    }

    function closePrompt(restore) {
        var v = promptShown;
        if (!v) return;
        promptShown = null;
        global.BoxDialogWindow.unmount(v, restore);
    }

    // The Pair dialog and the request, from each graph on: a new one in
    // place of the one shown, none when the box's member goes back. The
    // request goes over the dialog by its rank, whichever opens first
    // (pages/profiles.js, openViews).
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
                if (open) openPair(bt, before, root);
            }
            // The question the Pair dialog's Pair answers is not drawn, and
            // the dialog stays on top (root.PairQuestion,
            // model/PageRoot.PairDevice.cs).
            function syncPrompt(bt) {
                var p = bt ? known(bt.Prompt) : null;
                if (p && known(root.PairQuestion) === p) p = null;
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
            rootSrc.watch(root, "PairQuestion", function () { syncPrompt(known(root.Bluetooth)); });
            follows();
        });
    }

    follow();
})(window);
