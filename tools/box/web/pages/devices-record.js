// NFC Tags: PadForge's RegisterNfcTagDialog (Views/RegisterNfcTagDialog.xaml
// and .xaml.cs at bb59658c8), which Register / Manage NFC Tags on the Devices
// page opens for a device that reads tags (DevicesPage.xaml 2775-2777,
// pages/devices.js). The box runs the dialog's own lines and holds the dialog
// as the Devices view model's RegisterNfcTagDialog until it closes
// (model/NfcTags.cs). The page draws it from the members the box
// sends and sends each press as a call, and the box sends what each call and
// each tag changed. BoxDialogWindow (pages/profiles.js) draws the window,
// 560 wide with no X (DialogWindow.cs 29-32). While it is open the box refuses
// every set and call outside it.
//
// The list is the chat commands dialog's (pages/extras.js): the same
// DialogListBox with a Remove in each row, less the text search and the page
// keys it names as not ported.
(function (global) {
    "use strict";

    var S = global.BoxShell, Icons = global.BoxIcons;
    var h = S.h;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key) that the dialog's markup names and the box does not send.
    var W = BoxWords({
        Common_Remove: "Remove", // 66
        Common_Close: "Close", // 4674
        Nfc_Subtitle: "Tap a tag on the reader and name it. It becomes a button you can map.", // 4676
        Nfc_NameLabel: "Name", // 4678
        Nfc_NamePlaceholder: "Name this tag", // 4679
        Nfc_RegisterButton: "Register", // 4680
        Nfc_RegisteredTagsHeader: "Registered" // 4681
    });

    var nfcShown = null;

    function model() { return global.padforge && global.padforge.model; }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function items(v) { return Array.isArray(v) ? v.filter(known) : []; }

    function button(cls, words, act) {
        var b = h("button", "ui-button " + cls, words);
        b.type = "button";
        b.addEventListener("click", act);
        return b;
    }

    // A dialog's text box, DialogTextBox, bound to PROP: its text goes to the
    // box as it is typed, so the box's lines read what was typed. An answer to
    // a text still waiting leaves the box alone, and a text nobody here typed
    // replaces it. The page reads PROP again 400 ms after each text and each
    // press, as a binding reads its source back (pages/pad-kit.js, settle),
    // since a press that comes in the flush of the last key brings no change
    // back. Enter in it presses ENTER.
    function textBox(v, prop, o) {
        var d = v.obj, sent = [], round = 0;
        var box = global.BoxPadKit.keyboardRing(v.src, h("input", "text-box pr-dlg-name rd-text"));
        box.type = "text";
        box.spellcheck = false;
        box.autocomplete = "off";
        box.placeholder = o.placeholder;
        box.setAttribute("aria-label", o.label);
        box.setAttribute("data-fills", "");
        box.value = str(d[prop]);
        function show(now) {
            if (box.value !== str(now)) box.value = str(now);
        }
        box.readBack = function () {
            var mine = ++round;
            v.src.settle(d, prop, function (now) {
                if (mine !== round) return;
                sent.length = 0;
                show(now);
            }, sent);
        };
        box.addEventListener("input", function () {
            sent.push(box.value);
            v.src.set(d, prop, box.value);
            box.readBack();
        });
        box.addEventListener("keydown", function (e) {
            if (e.key !== "Enter" || e.isComposing) return;
            e.preventDefault();
            o.enter();
        });
        v.src.watch(d, prop, function (now) {
            var i = sent.indexOf(str(now));
            if (i >= 0) sent.splice(0, i + 1);
            else show(now);
        });
        return box;
    }

    // DialogListBox in DialogList: a row for each item (DialogListItem), read
    // by its first text, which takes the room and is cut short with an
    // ellipsis, its second 12 at either side in the note's text, and Remove,
    // DialogSmallQuietButton. The rows go and come whole, as the box's list
    // does. The list is one stop for Tab (TabNavigation Once, wpf ListBox.cs
    // 62): the row that had the focus last, the first at the start, and Tab
    // goes from the row to its Remove and then past the list (Local,
    // ListBoxItem.cs 46). A press on a row away from its Remove gives it the
    // focus (ListBoxItem.cs 241-274), and the arrow keys, Home and End move
    // the focus from row to row (ListBox.cs 342-389). The theme's focus visual
    // shows on a row the keyboard brought the focus to.
    function rowList(v, o) {
        var frame = h("div", "pr-cf-list");
        var scroll = h("div", "rd-scroll");
        scroll.setAttribute("role", "list");
        scroll.setAttribute("aria-label", o.label);
        scroll.setAttribute("data-ui", "ScrollViewer");
        frame.appendChild(scroll);
        var rows = [], stop = null;
        function stops() {
            if (rows.indexOf(stop) < 0) stop = rows[0] || null;
            rows.forEach(function (r) { r.node.tabIndex = r.remove.tabIndex = r === stop ? 0 : -1; });
        }
        function row(item) {
            var node = h("div", "rd-row");
            node.setAttribute("role", "listitem");
            node.setAttribute("aria-label", o.name(item));
            node.appendChild(h("span", "rd-row-name", o.name(item)));
            node.appendChild(h("span", "rd-row-note", o.note(item)));
            var remove = button("rd-quiet", W.Common_Remove, function () { o.remove(item); });
            node.appendChild(remove);
            node.addEventListener("focus", function () { node.classList.toggle("kb", v.src.keyboardLast()); });
            node.addEventListener("blur", function () { node.classList.remove("kb"); });
            scroll.appendChild(node);
            return { node: node, item: item, remove: remove };
        }
        function of(t) { return rows.filter(function (r) { return r.node.contains(t); })[0] || null; }
        frame.show = function (list) {
            var was = stop ? o.key(stop.item) : null;
            scroll.textContent = "";
            rows = list.map(row);
            stop = rows.filter(function (r) { return o.key(r.item) === was; })[0] || null;
            stops();
        };
        v.src.listen(scroll, "mousedown", function (e) {
            var r = e.button === 0 || e.button === 2 ? of(e.target) : null;
            if (!r || e.target.closest("button")) return;
            e.preventDefault();
            r.node.focus({ preventScroll: true });
        });
        v.src.listen(scroll, "focusin", function (e) {
            var r = of(e.target);
            if (!r) return;
            stop = r;
            stops();
            if (e.target === r.node) r.node.scrollIntoView({ block: "nearest", inline: "nearest" });
        });
        v.src.listen(scroll, "keydown", function (e) {
            if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
            var i = rows.indexOf(of(e.target)), last = rows.length - 1;
            if (i < 0) return;
            var to = e.key === "ArrowDown" ? Math.min(i + 1, last) : e.key === "ArrowUp" ? Math.max(i - 1, 0)
                : e.key === "Home" ? 0 : e.key === "End" ? last : -1;
            if (to < 0) return;
            e.preventDefault();
            rows[to].node.focus({ preventScroll: true });
        });
        v.src.listen(scroll, "contextmenu", function (e) { e.preventDefault(); });
        return frame;
    }

    // The heading over a list, DialogHead3, and the list, gone together while
    // the list is empty.
    function listBlock(words, list) {
        var block = h("div", "rd-block");
        var head = h("div", "pr-dlg-head3", words);
        head.setAttribute("role", "heading");
        head.setAttribute("aria-level", "2");
        block.appendChild(head);
        block.appendChild(list);
        return block;
    }

    function openNfc(d, before) {
        var Kit = global.BoxPadKit, Win = global.BoxDialogWindow;
        var v = nfcShown = Win.view(d, before);
        function call(name, arg) {
            if (nfcShown === v) v.src.invoke(d, name, arg);
        }
        // Close is IsCancel with no handler, so it and Escape send Cancel
        // (27-28). There is no default button, so Enter outside the Name box
        // does nothing.
        v.cancel = function () { call("Cancel"); };
        v.enter = null;
        v.src.keyboardLast();
        Win.frame(v, str(d.Title), { id: "nfc-dlg", cls: "rd-dialog" });
        Win.subtitle(v, W.Nfc_Subtitle);

        // The live line (36-50): DialogLiveBox, the flame 13 by 16, which is
        // the wait color until a tag is read and ember while it waits for its
        // name, 10 on either side of what the dialog waits for, read out
        // politely, and the tag's number at the line's end.
        var live = h("div", "rd-live");
        var flame = h("span", "rd-flame");
        var status = h("div", "rd-status");
        status.setAttribute("aria-live", "polite");
        var uid = h("span", "rd-figure");
        live.appendChild(flame);
        live.appendChild(status);
        live.appendChild(uid);
        v.body.appendChild(live);
        function liveShown() {
            flame.textContent = "";
            flame.appendChild(Icons.flame(16, str(d.FlameBrush) === "EmberBrush" ? "lit" : "cooling"));
            if (status.textContent !== str(d.StatusTextText)) status.textContent = str(d.StatusTextText);
            uid.textContent = str(d.UidTextText);
        }
        liveShown();
        v.src.watch(d, ["StatusTextText", "FlameBrush", "UidTextText"], liveShown);

        // The name row (52-62), 8 under it: a SettingRow 44 tall at the least
        // with the label, the Name box taking the rest, and Register,
        // DialogPrimaryButton, 10 after it, on while a tag waits for its name.
        var line = Kit.settingRow({ minHeight: 44 });
        line.classList.add("rd-name-row");
        var name = textBox(v, "NameBoxText", {
            label: W.Nfc_NameLabel,
            placeholder: W.Nfc_NamePlaceholder,
            enter: function () {
                call("NameBox_KeyDown");
                name.readBack();
            }
        });
        var register = button("ember-primary rd-register", W.Nfc_RegisterButton, function () {
            call("RegisterButton_Click");
            name.readBack();
        });
        line.add(h("div", "pr-dlg-label rd-label", W.Nfc_NameLabel), name, register);
        v.body.appendChild(line);
        function registerShown() { register.disabled = d.RegisterBtnIsEnabled !== true; }
        registerShown();
        v.src.watch(d, "RegisterBtnIsEnabled", registerShown);
        // A tag read while the Name box is empty gives the box the focus
        // (RegisterNfcTagDialog.xaml.cs 89).
        v.src.watch(d, "UidTextText", function (now) {
            if (str(now) !== "" && name.value.trim() === "") name.focus({ preventScroll: true });
        });

        // The registered tags (64-94), at most 240 tall, each with its name
        // and number. Remove takes the tag off at once and gives the Name box
        // the focus (113-115).
        var tags = rowList(v, {
            label: W.Nfc_RegisteredTagsHeader,
            key: function (t) { return str(t.Uid); },
            name: function (t) { return str(t.Name); },
            note: function (t) { return str(t.Uid); },
            remove: function (t) {
                call("RemoveButton_Click", t);
                name.focus({ preventScroll: true });
            }
        });
        var block = listBlock(W.Nfc_RegisteredTagsHeader, tags);
        v.body.appendChild(block);
        function tagsShown() {
            block.hidden = d.TagsBlockVisible !== true;
            tags.show(items(d.TagListItems));
        }
        tagsShown();
        v.src.watch(d, ["TagsBlockVisible", "TagListItems"], tagsShown);

        v.foot.appendChild(button("pr-dlg-button", W.Common_Close, function () { v.cancel(); }));
        Win.mount(v);
        Win.run(v);
        // Loaded gives the Name box the focus (56).
        name.focus({ preventScroll: true });
    }

    function closeNfc(restore) {
        var v = nfcShown;
        if (!v) return;
        nfcShown = null;
        global.BoxDialogWindow.unmount(v, restore);
    }

    // -- Following the box --

    // The dialogs the Devices view model holds (root.Devices), from each
    // graph on, as pages/devices-keylights.js follows Map Key Lights.
    var followed = [
        { prop: "RegisterNfcTagDialog", shown: function () { return nfcShown; }, open: openNfc, close: closeNfc }
    ];

    function follow() {
        var M = model();
        if (!M || !M.onGraph) return;
        var rootSrc = null, holdSrc = null;
        M.onGraph(function (root) {
            if (rootSrc) rootSrc.close();
            if (holdSrc) holdSrc.close();
            holdSrc = null;
            followed.forEach(function (f) { f.close(false); });
            var Kit = global.BoxPadKit;
            if (!Kit || !global.BoxDialogWindow) return;
            rootSrc = new Kit.Source();
            var devices = null;
            function sync(f) {
                var d = devices ? known(devices[f.prop]) : null, v = f.shown();
                if (v ? v.obj === d : !d) return;
                var before = v ? v.before : document.activeElement;
                f.close(!d);
                if (d) f.open(d, before);
            }
            function follows() {
                if (holdSrc) holdSrc.close();
                holdSrc = new Kit.Source();
                devices = known(root.Devices);
                if (devices) followed.forEach(function (f) { holdSrc.watch(devices, f.prop, function () { sync(f); }); });
                followed.forEach(sync);
            }
            rootSrc.watch(root, "Devices", follows);
            follows();
        });
    }

    follow();
})(window);
