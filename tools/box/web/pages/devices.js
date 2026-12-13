// Devices, from PadForge's Views/DevicesPage.xaml with DevicesPage.xaml.cs
// (bb59658c8). Line numbers are DevicesPage.xaml's unless a file is named.
//
// The page, top to bottom (608-905): the title row (616-647), the filter
// row (655-733) and the body (739-905), where the list card and the panel
// scroll on their own while the page is wide and the body scrolls whole
// while it is narrow (DevicesPage.xaml.cs 79-167).
//
// The list card (761-892) holds the table's head, the line that says no
// row matches, the main list in its parts, the Not Connected and Hidden
// folds and the drag hint. The panel (895-905) holds the hint for no pick
// and the selected device's first card (908-1279). The cards after it are
// not ported yet.
//
// Where the state comes from: Root.Devices, PadForge's DevicesViewModel,
// with its rows (DeviceRowViewModel) in Devices. The box runs PadForge's
// filter and grouping and sends the three lists as views: MainView as its
// parts, { Name, ItemCount, Items }, in DeviceFilter's order with no part
// for no rows, and NotConnectedView and HiddenView as rows. The page
// writes Filter, Connection and SearchText, and asks the box for the
// pick (SetPicked), a removal (RemoveDevice) and the two commands of the
// title row. From the selected device's card it asks the box to rumble the
// device (IdentifyDevice), runs the card's commands and opens Add a
// Controller. Until the graph holds a DevicesViewModel the page shows its
// title alone.
//
// A row's drag onto a controller in the sidebar (xaml.cs 1159-1287) and
// the hint that tells of it (887-890) wait for the shell: the hint shows
// and a drag starts only while BoxShell.takesDeviceDrops says the
// sidebar takes the drop and the box assigns the device.
//
// Left out: the lists' type-ahead search (ListBox's IsTextSearchEnabled),
// Page Up and Page Down in a list, and the card's line that names the
// plugin that added a device (1082-1087), since the box runs no plugins.
// Since no PC program runs on a box, the card also leaves
// out its three lines that speak of a program running on the PC
// (1094-1109), which notices() names.
(function () {
    "use strict";

    var S = window.BoxShell;
    var UI = window.BoxUI;
    var Icons = window.BoxIcons;

    function model() { return window.padforge && window.padforge.model; }

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key).
    var W = {
        Common_Cancel: "Cancel",                                     // 63
        Common_Remove: "Remove",                                     // 66
        Common_Refresh: "Refresh",                                   // 70
        Home_Offer_Use: "Use It",                                    // 366
        Pad_Battery_Low: "Low",                                      // 394
        Devices_IdentifyTooltip: "Rumbles this device so you can tell which one it is.", // 1050
        DeviceType_Gamepad: "Gamepad",                               // 1531
        DeviceType_Joystick: "Joystick",                             // 1532
        DeviceType_Wheel: "Wheel",                                   // 1533
        DeviceType_Mouse: "Mouse",                                   // 1537
        DeviceType_Keyboard: "Keyboard",                             // 1538
        Devices_Title: "Devices",                                    // 1754
        Devices_ConnectedCount_Format: "{0} connected",              // 1755
        Devices_SearchPlaceholder: "Search devices",                 // 1756
        Devices_Filter_All: "All",                                   // 1757
        Devices_Filter_Other: "Other",                               // 1758
        Devices_Group_Connected: "Connected",                        // 1759
        Devices_Group_NotConnected: "Not Connected",                 // 1760
        Devices_NoMatch: "No devices match.",                        // 1761
        Devices_UsedBy: "Used By",                                   // 1765
        Devices_UsedBy_New: "New Controller",                        // 1766
        Devices_Detail_Link: "Link",                                 // 1779
        Devices_Detail_Battery: "Battery",                           // 1780
        Devices_RemoveTooltip: "Remove this device and its settings", // 1849
        Devices_RemoveConfirmTitle: "Remove Device",                 // 1850
        Devices_RemoveConfirm_Format: "{0} will be removed from the device list and its saved settings forgotten.", // 1851
        Devices_DragAssignHint: "Drag a device onto a controller in the sidebar to assign it.", // 1852
        Devices_ToggleAssignment: "Assigns this device to this controller, or takes it off.", // 1854
        Devices_EmptyHint: "Select a device to see its settings and test its inputs.", // 1863
        Pad_TestRumble: "Test Rumble",                               // 3697
        Devices_Pair: "Pair a Controller",                           // 4613
        Devices_ClearModEffects: "Clear Mod Effects",                // 6131
        Devices_ClearModEffects_Tooltip: "Ends what game mods set on this controller. Its own settings return until a mod sends again.", // 6132
        Devices_HideFromList: "Hide from List",                      // 7272
        Devices_ShowInList: "Show in List",                          // 7273
        Devices_HideFromListTooltip: "Moves to the Hidden fold at the end of the list. A hidden device keeps working for its controllers, macros, scripts and recordings.", // 7274
        Devices_Group_Hidden: "Hidden"                               // 7275
    };

    // The link marks (Resources/Shell.xaml 24 and 36-38), on the 24 grid.
    var LINK_MARKS = {
        Bluetooth: Icons.LINES.bluetooth,
        Usb: "M10.5 5.5 L12 3 L13.5 5.5 Z M12 5.5 V18.5 M10.75 19.5 a1.25 1.25 0 1 0 2.5 0 a1.25 1.25 0 1 0 -2.5 0 M12 15.5 L7 11.5 V9.5 M6.25 8.25 a0.75 0.75 0 1 0 1.5 0 a0.75 0.75 0 1 0 -1.5 0 M12 12.5 L17 9 V7.5 M16.25 5.75 h1.5 v1.5 h-1.5 z",
        I2c: "M6 2.5 h12 a2.5 2.5 0 0 1 2.5 2.5 v14 a2.5 2.5 0 0 1 -2.5 2.5 h-12 a2.5 2.5 0 0 1 -2.5 -2.5 v-14 a2.5 2.5 0 0 1 2.5 -2.5 z M7.5 6.5 v8.5 M10.3 6.7 a1.2 1.2 0 1 1 2 1.1 l-2 1.8 h2.6 M17 6.5 h-3 v8.5 h3 M7.5 18.3 h9",
        Ps2: "M3 12 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M10.75 3.2 v1.6 h2.5 v-1.6 M10.75 7.5 h2.5 v5.5 h-2.5 z M7.75 8.5 h0.01 M16.25 8.5 h0.01 M6.75 12.5 h0.01 M17.25 12.5 h0.01 M9.5 16.5 h0.01 M14.5 16.5 h0.01"
    };

    // The rumble section's line (SectionRumbleGeometry, Resources/Shell.xaml
    // 44), on the 24 grid.
    var RUMBLE_LINE = "M10 5 h4 a2 2 0 0 1 2 2 v10 a2 2 0 0 1 -2 2 h-4 a2 2 0 0 1 -2 -2 v-10 a2 2 0 0 1 2 -2 z M4.5 9 v6 M2 10.5 v3 M19.5 9 v6 M22 10.5 v3";

    // A slot badge's type (VirtualControllerType), sent by its name, and
    // the shell's key for its icon. A number is the enum's value.
    var TYPE_KEYS = { Xbox: "xbox", PlayStation: "playstation", Extended: "extended", Midi: "midi",
        KeyboardMouse: "keyboardmouse", Nintendo: "nintendo", Vr: "vr" };
    var TYPE_ORDER = ["Xbox", "PlayStation", "Extended", "Midi", "KeyboardMouse", "Nintendo", "Vr"];

    function typeKey(vc) {
        if (typeof vc === "number") vc = TYPE_ORDER[vc];
        return Object.prototype.hasOwnProperty.call(TYPE_KEYS, vc) ? TYPE_KEYS[vc] : null;
    }

    // A part's name (DeviceGroup, 510-553): the word of its kind, and Other
    // for any part the triggers do not name.
    var GROUP_WORDS = { Gamepad: W.DeviceType_Gamepad, Joystick: W.DeviceType_Joystick, Wheel: W.DeviceType_Wheel,
        Keyboard: W.DeviceType_Keyboard, Mouse: W.DeviceType_Mouse };

    // The Show segments (667-713) and the connection segments (716-732),
    // by their Tags.
    var FILTERS = [["All", W.Devices_Filter_All], ["Gamepad", W.DeviceType_Gamepad], ["Joystick", W.DeviceType_Joystick],
        ["Wheel", W.DeviceType_Wheel], ["Keyboard", W.DeviceType_Keyboard], ["Mouse", W.DeviceType_Mouse],
        ["Other", W.Devices_Filter_Other]];
    var CONNECTIONS = [["All", W.Devices_Filter_All], ["Connected", W.Devices_Group_Connected],
        ["NotConnected", W.Devices_Group_NotConnected]];

    // The layout (DevicesPage.xaml.cs 79-114).
    var PAGE_SIDE = 36, LIST_MIN = 520, BODY_GAP = 16, PANEL_WIDTH = 372, TABLE_MIN = 696;
    function isStacked(pageWidth) { return pageWidth - 2 * PAGE_SIDE < LIST_MIN + BODY_GAP + PANEL_WIDTH; }
    function searchWidth(rowWidth, segmentWidth) {
        return rowWidth >= 220 + 16 + segmentWidth ? Math.min(320, rowWidth - 16 - segmentWidth) : Math.min(320, Math.max(0, rowWidth));
    }
    function segmentsWidth(rowWidth, showWidth, connectionWidth) {
        return rowWidth >= 220 + 16 + showWidth + 16 + connectionWidth ? showWidth + 16 + connectionWidth : showWidth;
    }
    function isWide(listWidth) { return listWidth >= TABLE_MIN; }

    // How long after the last letter the search box shows the box's words
    // again, as pages/pad-mappings.js does.
    var SETTLE_MS = 400;
    // How far a held press moves before Windows calls it a drag
    // (SystemParameters.MinimumHorizontalDragDistance and its vertical
    // twin, 4 at every scale).
    var DRAG_DISTANCE = 4;
    // The drag's two formats (xaml.cs 1238-1242), lowercased, as a browser
    // keeps a drag's types: the first device's Guid, and every device's.
    var DEVICE_GUID = "deviceinstanceguid", DEVICE_GUIDS = "deviceinstanceguids";
    // The drag card stands below and to the right of the pointer, clear of
    // its arrow (DeviceDragCard.cs 42-43).
    var CARD_X = 14, CARD_Y = 12;
    // A clear image of one pixel. PadForge gives Windows no drag image
    // (xaml.cs 1249-1271), so the card alone follows the pointer, and
    // this takes the place of the browser's own picture of the row.
    var BLANK_GIF = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
    var blank = null;

    // The three lists in the order they stand (xaml.cs 197-199).
    var LISTS = ["main", "nc", "hidden"];

    // The Halo behind a row's tile (466-476): a light around the tile's
    // rounded edge, its strength at the edge falling with the square of the
    // distance to its reach, in nine stops (Controls/Halo.cs 296-336), drawn
    // as four sides and four corners outside the tile (339-412). The tile
    // is 36 square, the Halo's corner 11, its reach 19.5 and its strength
    // 0.2. The light is ember (EmberColor). The pieces' shared edges are put
    // on whole pixels, as Halo.cs's guideline set puts them.
    var HALO = (function () {
        var w = 36, corner = 11, reach = 19.5, strength = 0.2, color = "#FF6B2C", steps = 8;
        var radius = corner + reach;
        function stops(start) {
            var out = [];
            function stop(offset, alpha) {
                out.push('<stop offset="' + offset + '" stop-color="' + color + '" stop-opacity="' + (Math.round(Math.min(Math.max(alpha, 0), 1) * 255) / 255) + '"/>');
            }
            if (start > 0) stop(0, strength);
            for (var i = 0; i <= steps; i++) {
                var t = i / steps;
                stop(start + (1 - start) * t, strength * (1 - t) * (1 - t));
            }
            return out.join("");
        }
        var side = stops(0), round = stops(corner / radius);
        var defs = [], parts = [];
        function sideBrush(id, x1, y1, x2, y2) {
            defs.push('<linearGradient id="' + id + '" gradientUnits="userSpaceOnUse" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '">' + side + "</linearGradient>");
        }
        function cornerBrush(id, cx, cy) {
            defs.push('<radialGradient id="' + id + '" gradientUnits="userSpaceOnUse" cx="' + cx + '" cy="' + cy + '" fx="' + cx + '" fy="' + cy + '" r="' + radius + '">' + round + "</radialGradient>");
        }
        function piece(id, x, y, pw, ph) {
            parts.push('<rect x="' + x + '" y="' + y + '" width="' + pw + '" height="' + ph + '" fill="url(#' + id + ')" shape-rendering="crispEdges"/>');
        }
        sideBrush("t", 0, 0, 0, -reach); piece("t", corner, -reach, w - 2 * corner, reach);
        sideBrush("b", 0, w, 0, w + reach); piece("b", corner, w, w - 2 * corner, reach);
        sideBrush("l", 0, 0, -reach, 0); piece("l", -reach, corner, reach, w - 2 * corner);
        sideBrush("r", w, 0, w + reach, 0); piece("r", w, corner, reach, w - 2 * corner);
        cornerBrush("tl", corner, corner); piece("tl", -reach, -reach, radius, radius);
        cornerBrush("tr", w - corner, corner); piece("tr", w - corner, -reach, radius, radius);
        cornerBrush("bl", corner, w - corner); piece("bl", -reach, w - corner, radius, radius);
        cornerBrush("br", w - corner, w - corner); piece("br", w - corner, w - corner, radius, radius);
        var all = -reach, span = w + 2 * reach;
        var outside = "M" + all + "," + all + "h" + span + "v" + span + "h" + (-span) + "Z"
            + "M" + corner + ",0H" + (w - corner) + "A" + corner + "," + corner + " 0 0 1 " + w + "," + corner
            + "V" + (w - corner) + "A" + corner + "," + corner + " 0 0 1 " + (w - corner) + "," + w
            + "H" + corner + "A" + corner + "," + corner + " 0 0 1 0," + (w - corner)
            + "V" + corner + "A" + corner + "," + corner + " 0 0 1 " + corner + ",0Z";
        var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + span + '" height="' + span + '" viewBox="' + all + " " + all + " " + span + " " + span + '">'
            + "<defs>" + defs.join("") + '<clipPath id="c"><path clip-rule="evenodd" d="' + outside + '"/></clipPath></defs>'
            + '<g clip-path="url(#c)">' + parts.join("") + "</g></svg>";
        return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
    })();

    // The view's own state, kept while another page shows, as PadForge
    // keeps the page for the window's life (MainWindow.xaml 456): where the
    // three scrollers stood, each list's anchor and active row, by the
    // row's InstanceGuid, and the picture the stage holds, PadForge's
    // SelectedPicture (DevicesViewModel.Board.cs 70), or null for none.
    var view = { scroll: { list: 0, panel: 0, body: 0 }, anchor: {}, active: {}, picture: null };
    // The page's parts while it shows, with what to undo when it leaves.
    var mounted = null;

    function str(v) { return typeof v === "string" ? v : v == null ? "" : String(v); }
    function arr(v) { return Array.isArray(v) ? v : []; }
    function hasCommand(obj, name) { return !!obj && Array.isArray(obj.$commands) && obj.$commands.indexOf(name) >= 0; }
    // Sets an element's words only when they change.
    function setText(el, s) { if (el.textContent !== s) el.textContent = s; }

    function listen(m, el, type, fn, options) {
        el.addEventListener(type, fn, options);
        m.undo.push(function () { el.removeEventListener(type, fn, options); });
    }

    // -- The title row (616-647) --

    // HeaderRow, a FlexLinePanel 36 from the sides and 26 from the top with
    // 16 between its parts and 12 between its lines: the title over the
    // count, basis 200 and the rest of the line, then Pair a Controller and
    // Refresh, all at the line's foot.
    function headRow(m) {
        var row = S.h("div", "dv-headrow");
        var titles = S.h("div", "dv-titles");
        titles.appendChild(S.h("h1", "page-title", W.Devices_Title));
        m.count = S.h("div", "dv-small dv-count");
        titles.appendChild(m.count);
        row.appendChild(titles);

        // PairButton (633-641): a WPF-UI Button 36 tall at least with 14 at
        // its sides and corners 8, the Bluetooth symbol at 16 before its
        // words.
        m.pair = S.h("button", "ui-button dv-pair");
        m.pair.type = "button";
        m.pair.appendChild(UI.symbol("Bluetooth24", 16));
        m.pair.appendChild(S.h("span", null, W.Devices_Pair));
        listen(m, m.pair, "click", function () { if (m.vm) model().invoke(m.vm, "PairCommand"); });
        row.appendChild(m.pair);

        // RefreshButton (642-646): 38 wide and 36 tall at least, 10 at its
        // sides, corners 8, the clockwise arrow at 16, Refresh as its
        // tooltip.
        m.refresh = S.h("button", "ui-button dv-refresh");
        m.refresh.type = "button";
        m.refresh.title = W.Common_Refresh;
        m.refresh.setAttribute("aria-label", W.Common_Refresh);
        m.refresh.appendChild(UI.symbol("ArrowClockwise24", 16));
        listen(m, m.refresh, "click", function () { if (m.vm) model().invoke(m.vm, "RefreshCommand"); });
        row.appendChild(m.refresh);
        return row;
    }

    // -- The filter row (655-733) --

    // DeviceSearchBox (657-672): WPF-UI's TextBox (wpfui
    // Controls/TextBox/TextBox.xaml 123-280 at 153baade, PadForge's
    // implicit style over it, App.xaml 1620-1623) with the search line at
    // 14 as its icon, 36 tall at least, 10 inside at its sides, corners 8.
    // The icon stands 10 in, the text's column 10 after it, the
    // placeholder 1 into the column and the text 2 into it, where WPF's
    // text view stands it (TextBoxView.cs 35-36). The clear button stands 4
    // from the end while the box has the focus and text (TextBox.cs
    // 207-244). The accent line lies over the box's foot.
    function searchBox(m) {
        var box = S.h("div", "dv-search");
        var icon = UI.strokeIcon(Icons.LINES.search, 14, 2);
        icon.classList.add("dv-search-icon");
        box.appendChild(icon);
        var slot = S.h("div", "dv-search-slot");
        var hint = S.h("span", "dv-search-hint", W.Devices_SearchPlaceholder);
        hint.setAttribute("aria-hidden", "true");
        var input = S.h("input", "dv-search-input");
        input.type = "text";
        input.autocomplete = "off";
        input.spellcheck = false;
        input.setAttribute("aria-label", W.Devices_SearchPlaceholder);
        slot.appendChild(hint);
        slot.appendChild(input);
        box.appendChild(slot);
        var clear = S.h("button", "dv-search-clear");
        clear.type = "button";
        clear.tabIndex = -1;
        clear.hidden = true;
        clear.setAttribute("aria-hidden", "true");
        clear.appendChild(UI.symbol("Dismiss24", 14));
        box.appendChild(clear);
        box.appendChild(S.h("span", "dv-search-accent"));
        m.search = { box: box, input: input, hint: hint, clear: clear, timer: 0 };

        // The text goes to SearchText as each letter lands (Mode=TwoWay,
        // UpdateSourceTrigger=PropertyChanged, 662). While the box has the
        // focus it keeps what was typed, and a moment after the last
        // letter, or when it lets the focus go, it shows the box's words
        // again, as a binding reads its source back (pages/pad-mappings.js
        // 1379-1408, 1511-1519).
        function typed() {
            if (m.vm) model().set(m.vm, "SearchText", input.value);
            showHint(m);
            syncClear(m);
            readLater(m);
        }
        listen(m, input, "input", typed);
        listen(m, input, "focus", function () {
            box.classList.add("focused");
            input.classList.toggle("kb", m.keys);
            syncClear(m);
            // OnGotFocus (TextBox.cs 207-214): the caret goes to the end. A
            // browser selects the whole text on a keyboard focus after the
            // focus event, so the caret is put back a moment later.
            if (m.keys) {
                window.clearTimeout(m.search.caret);
                m.search.caret = window.setTimeout(function () {
                    m.search.caret = 0;
                    if (mounted === m && document.activeElement === input) input.setSelectionRange(input.value.length, input.value.length);
                }, 0);
            }
        });
        listen(m, input, "blur", function () {
            box.classList.remove("focused");
            input.classList.remove("kb");
            syncClear(m);
            syncSearch(m, false);
        });
        // The clear button (TextBox.xaml 175-204) empties the box and keeps
        // the focus in it.
        listen(m, clear, "mousedown", function (e) { e.preventDefault(); });
        listen(m, clear, "click", function () {
            input.value = "";
            typed();
            input.focus();
        });
        return box;
    }

    function showHint(m) { m.search.hint.hidden = m.search.input.value !== ""; }

    function syncClear(m) {
        var s = m.search;
        s.clear.hidden = !(document.activeElement === s.input && s.input.value !== "");
    }

    function readLater(m) {
        window.clearTimeout(m.search.timer);
        m.search.timer = window.setTimeout(function () {
            m.search.timer = 0;
            if (mounted === m) syncSearch(m, true);
        }, SETTLE_MS);
    }

    function syncSearch(m, settled) {
        var s = m.search, words = m.vm ? str(m.vm.SearchText) : "";
        if (s.input.value === words) return;
        if (!settled && document.activeElement === s.input) return;
        s.input.value = words;
        showHint(m);
        syncClear(m);
    }

    // A segment track (SegmentTrack and SegmentRadio, ControllerIcons.xaml
    // 391-430): a radio for each Tag. Checking one writes the view model's
    // property (Filter_Checked and Connection_Checked, xaml.cs 172-188). A
    // checked radio raises no Checked again. The track has no name of its
    // own (673 and 714).
    function segments(m, choices, prop) {
        var track = S.h("div", "segment-track dv-segments");
        track.setAttribute("role", "radiogroup");
        var buttons = {};
        choices.forEach(function (c) {
            var b = S.h("button", "segment", c[1]);
            b.type = "button";
            b.setAttribute("role", "radio");
            b.setAttribute("aria-checked", "false");
            listen(m, b, "click", function () {
                if (!m.vm || b.getAttribute("aria-checked") === "true") return;
                model().set(m.vm, prop, c[0]);
            });
            buttons[c[0]] = b;
            track.appendChild(b);
        });
        return { el: track, buttons: buttons };
    }

    function filterRow(m) {
        var row = S.h("div", "dv-filters");
        row.appendChild(searchBox(m));
        m.show = segments(m, FILTERS, "Filter");
        m.conn = segments(m, CONNECTIONS, "Connection");
        row.appendChild(m.show.el);
        row.appendChild(m.conn.el);
        return row;
    }

    // -- The list card (761-892) --

    // ListHead (773-832): the main list's name over the names, then Link
    // and Battery while a row has one and the table is wide, then Used By.
    // The X's column has no name.
    function tableHead(m) {
        var head = S.h("div", "dv-thead");
        head.setAttribute("aria-hidden", "true");
        m.mainHeading = S.h("div", "dv-label dv-label-name", W.Devices_Group_Connected);
        m.linkLabel = S.h("div", "dv-label dv-label-link", W.Devices_Detail_Link);
        m.batteryLabel = S.h("div", "dv-label dv-label-battery", W.Devices_Detail_Battery);
        head.appendChild(m.mainHeading);
        head.appendChild(m.linkLabel);
        head.appendChild(m.batteryLabel);
        head.appendChild(S.h("div", "dv-label dv-label-usedby", W.Devices_UsedBy));
        return head;
    }

    // A list (DeviceList, 577-601): its rows only, picked several at a
    // time with Ctrl and Shift.
    function listEl(m, key, name) {
        var el = S.h("div", "dv-list");
        el.setAttribute("role", "listbox");
        el.setAttribute("aria-multiselectable", "true");
        if (name) el.setAttribute("aria-label", name);
        el.boxList = key;
        return el;
    }

    // A fold (854-886): a FoldCard whose line is the board's 52, its
    // chevron under the rows' tiles and its title under their names. Its
    // rows take back the fold's padding (the ListBox's margin, -20,0,-12,-12,
    // cancels ExpandSite's 20,0,12,12), and a hairline lies over its top.
    function fold(m, key, stateKey, header) {
        var wrap = S.h("div", "dv-fold-wrap");
        wrap.hidden = true;
        var part = S.h("div", "dv-fold");
        part.setAttribute("data-ui", "FoldCard");
        part.setAttribute("data-state-key", stateKey);
        part.setAttribute("data-header", header);
        part.setAttribute("data-hint", "");
        var list = listEl(m, key, header);
        part.appendChild(list);
        wrap.appendChild(part);
        wrap.appendChild(S.h("div", "dv-fold-hairline"));
        return { wrap: wrap, part: part, list: list };
    }

    function listCard(m) {
        var card = S.h("div", "card-border dv-card");
        card.appendChild(tableHead(m));
        // NoMatchLine (833-836).
        m.noMatch = S.h("div", "dv-small dv-nomatch", W.Devices_NoMatch);
        m.noMatch.hidden = true;
        card.appendChild(m.noMatch);
        // MainList (840-847), named by the main heading.
        m.lists = {};
        m.lists.main = { key: "main", el: listEl(m, "main", null) };
        card.appendChild(m.lists.main.el);
        var nc = fold(m, "nc", "Devices.NotConnected", W.Devices_Group_NotConnected);
        var hid = fold(m, "hidden", "Devices.Hidden", W.Devices_Group_Hidden);
        m.lists.nc = { key: "nc", el: nc.list, fold: nc };
        m.lists.hidden = { key: "hidden", el: hid.list, fold: hid };
        card.appendChild(nc.wrap);
        card.appendChild(hid.wrap);
        // The drag hint (887-890): its words in a Border, while a drag can
        // land.
        m.dragHint = S.h("div", "dv-draghint");
        m.dragHint.appendChild(S.h("div", "dv-small", W.Devices_DragAssignHint));
        m.dragHint.hidden = !m.drops;
        card.appendChild(m.dragHint);
        return card;
    }

    // -- A row (DeviceRowContainer 202-243, DeviceRowTemplate 336-505) --

    // DeviceLinkFact (248-269): the link's mark at 15 on a stroke of 2 in
    // the tertiary color, then its word 7 after it, 13 in the secondary.
    function linkFact() {
        var f = S.h("span", "dv-fact dv-linkfact");
        f.markRoom = S.h("span", "dv-mark");
        f.word = S.h("span", "dv-linkword");
        f.appendChild(f.markRoom);
        f.appendChild(f.word);
        f.d = null;
        return f;
    }

    function drawLinkFact(f, row) {
        var d = Object.prototype.hasOwnProperty.call(LINK_MARKS, row.Link) ? LINK_MARKS[row.Link] : null;
        if (f.d !== d) {
            f.d = d;
            f.markRoom.textContent = "";
            if (d) f.markRoom.appendChild(UI.strokeIcon(d, 15, 2));
        }
        f.word.textContent = str(row.LinkText);
    }

    // DeviceBatteryFact (273-295): the meter, the percentage 7 after it in
    // tabular figures, cold or gold while low, then Low 7 after it.
    function batteryFact() {
        var f = S.h("span", "dv-fact dv-batteryfact");
        f.meter = S.h("span");
        f.meter.setAttribute("data-ui", "BatteryMeter");
        f.text = S.h("span", "dv-batterytext");
        f.low = S.h("span", "dv-batterylow", W.Pad_Battery_Low);
        f.appendChild(f.meter);
        f.appendChild(f.text);
        f.appendChild(f.low);
        UI.upgrade(f);
        return f;
    }

    function drawBatteryFact(f, row) {
        var percent = typeof row.BatteryPercent === "number" ? String(row.BatteryPercent) : "-1";
        var charging = row.BatteryCharging === true ? "true" : "false";
        var low = row.BatteryLow === true ? "true" : "false";
        if (f.meter.getAttribute("data-percent") !== percent || f.meter.getAttribute("data-charging") !== charging
            || f.meter.getAttribute("data-low") !== low) {
            f.meter.setAttribute("data-percent", percent);
            f.meter.setAttribute("data-charging", charging);
            f.meter.setAttribute("data-low", low);
            UI.refresh(f.meter);
        }
        f.text.textContent = str(row.BatteryText);
        f.text.classList.toggle("low", row.BatteryLow === true);
        f.low.hidden = row.BatteryLow !== true;
    }

    function makeRow(m, row) {
        var v = { row: row, key: null, pillsKey: null, glyphKey: null };
        var el = v.el = S.h("div", "dv-row");
        el.setAttribute("role", "option");
        el.tabIndex = -1;
        el.draggable = m.drops;
        el.boxRowView = v;
        el.appendChild(S.h("span", "dv-ring"));

        // The tile (466-481) on its Halo, the kind's icon at 18.
        var tileCell = S.h("div", "dv-tilecell");
        tileCell.appendChild(S.h("span", "dv-halo"));
        v.tile = S.h("span", "dv-tile");
        v.glyph = UI.kindIcon(null, null, 18);
        v.tile.appendChild(v.glyph);
        tileCell.appendChild(v.tile);
        el.appendChild(tileCell);

        // NameAndType (485-500).
        v.nameCell = S.h("div", "dv-namecell");
        v.name = S.h("div", "dv-name");
        var typeLine = S.h("div", "dv-typeline");
        v.type = S.h("span", "dv-small dv-type");
        typeLine.appendChild(v.type);
        var facts = S.h("span", "dv-facts");
        v.factLink = linkFact();
        v.factBattery = batteryFact();
        facts.appendChild(v.factLink);
        facts.appendChild(v.factBattery);
        typeLine.appendChild(facts);
        v.nameCell.appendChild(v.name);
        v.nameCell.appendChild(typeLine);
        el.appendChild(v.nameCell);

        // LinkCell and BatteryCell (502-508).
        v.linkCell = S.h("div", "dv-linkcell");
        v.cellLink = linkFact();
        v.linkCell.appendChild(v.cellLink);
        el.appendChild(v.linkCell);
        v.batteryCell = S.h("div", "dv-batterycell");
        v.cellBattery = batteryFact();
        v.batteryCell.appendChild(v.cellBattery);
        el.appendChild(v.batteryCell);

        // Used By (509-577): the pills, or Use It.
        var usedBy = v.usedBy = S.h("div", "dv-usedby");
        v.pills = S.h("div", "dv-pills");
        usedBy.appendChild(v.pills);
        v.use = S.h("button", "ui-button ember-outline dv-use", W.Home_Offer_Use);
        v.use.type = "button";
        v.use.tabIndex = -1;
        usedBy.appendChild(v.use);
        el.appendChild(usedBy);

        // RowRemoveButton (580-586): the X, named for a screen reader.
        v.x = S.h("button", "ui-button card-close dv-x");
        v.x.type = "button";
        v.x.tabIndex = -1;
        v.x.title = W.Devices_RemoveTooltip;
        v.x.setAttribute("aria-label", W.Devices_RemoveTooltip);
        v.x.appendChild(Icons.line("close", 14, 1.8));
        el.appendChild(v.x);

        // The row's name for a screen reader, its line as the help text and
        // the controllers that use it as its status (203-205).
        v.line = S.h("span", null);
        v.line.id = "dv-line-" + row.$id;
        v.line.hidden = true;
        v.status = S.h("span", null);
        v.status.id = "dv-status-" + row.$id;
        v.status.hidden = true;
        el.appendChild(v.line);
        el.appendChild(v.status);
        el.setAttribute("aria-describedby", v.line.id + " " + v.status.id);
        return v;
    }

    // A pill for each controller that uses the device (522-550): the type's
    // icon in 13 square, the label 6 after it, 12 SemiBold.
    function drawPills(v) {
        var badges = arr(v.row.SlotBadges).filter(function (b) { return b && typeof b === "object"; });
        var key = badges.map(function (b) { return [b.$id, b.VcType, b.Label].join(":"); }).join("|");
        if (key === v.pillsKey) return false;
        v.pillsKey = key;
        v.pills.textContent = "";
        v.pills.style.width = "";
        badges.forEach(function (b) {
            var pill = S.h("span", "dv-pill");
            var icon = S.h("span", "dv-pillicon");
            var k = typeKey(b.VcType);
            if (k) icon.appendChild(Icons.type(k, 13));
            icon.classList.toggle("fills", !b.TypeGlyph);
            pill.appendChild(icon);
            pill.appendChild(S.h("span", "dv-pilllabel", str(b.Label)));
            v.pills.appendChild(pill);
        });
        return true;
    }

    // The pills' WrapPanel is as wide as its widest line (WrapPanel's
    // MeasureOverride), within the ItemsControl's 260 at most.
    function fitPills(v) {
        var pills = v.pills;
        var kids = pills.children;
        for (var k = 0; k < kids.length; k++) fitWidth(kids[k].lastChild, 6);
        pills.style.width = "";
        if (kids.length < 2 || kids[0].offsetTop === kids[kids.length - 1].offsetTop) return;
        var widest = 0, start = pills.getBoundingClientRect().left;
        for (var i = 0; i < kids.length; i++) {
            var r = kids[i].getBoundingClientRect();
            widest = Math.max(widest, r.right + parseFloat(getComputedStyle(kids[i]).marginRight) - start);
        }
        pills.style.width = widest + "px";
    }

    // The Used By cell stands in the middle of the row (399), and WPF
    // rounds its place to the device pixel, a half to the even one
    // (FrameworkElement.cs 4747-4770 in dotnet/wpf 3cff265). A line of
    // pills, 45 device pixels at 1.5 in a row of 94, stands 24 under the
    // row's top, where Chrome would set it at 24.5.
    function fitUsedBy(v) {
        var cell = v.usedBy, px = window.devicePixelRatio || 1;
        cell.style.alignSelf = "";
        cell.style.marginTop = "";
        if (!cell.getClientRects().length) return;
        var edge = parseFloat(getComputedStyle(v.el).borderTopWidth) || 0;
        var row = roundEven((v.el.getBoundingClientRect().height - edge) * px) / px;
        var ink = roundEven(cell.getBoundingClientRect().height * px) / px;
        var top = roundEven((row - ink) * 0.5 * px) / px;
        cell.style.alignSelf = "start";
        cell.style.marginTop = Math.max(0, top + 0.0001) + "px";
    }

    function drawRow(m, v) {
        var r = v.row, el = v.el, vm = m.vm;
        el.classList.toggle("offline", r.IsOnline !== true);
        el.classList.toggle("sending", r.IsSending === true);
        el.setAttribute("aria-label", str(r.DeviceName));
        v.line.textContent = str(r.RowLine);
        v.status.textContent = str(r.RowStatus);
        var glyphKey = str(r.KindGlyph) + "|" + str(r.DeviceTypeKey);
        if (glyphKey !== v.glyphKey) {
            v.glyphKey = glyphKey;
            if (r.KindGlyph) v.glyph.setAttribute("data-glyph", r.KindGlyph);
            else v.glyph.removeAttribute("data-glyph");
            if (r.DeviceTypeKey) v.glyph.setAttribute("data-kind", r.DeviceTypeKey);
            else v.glyph.removeAttribute("data-kind");
            UI.refresh(v.glyph);
        }
        v.name.textContent = str(r.DeviceName);
        v.name.title = str(r.DeviceName);
        v.type.textContent = str(r.DeviceType);
        // The name runs on into the columns the row has nothing in (608-614).
        v.nameCell.style.gridColumnEnd = "span " + (r.HasLinkOrBattery !== true ? 3 : r.HasLink !== true ? 2 : 1);
        v.linkCell.hidden = r.HasLink !== true;
        v.factLink.hidden = r.HasLink !== true;
        drawLinkFact(v.cellLink, r);
        drawLinkFact(v.factLink, r);
        v.batteryCell.hidden = r.HasBattery !== true;
        v.factBattery.hidden = r.HasBattery !== true;
        drawBatteryFact(v.cellBattery, r);
        drawBatteryFact(v.factBattery, r);
        var unused = r.IsAssigned !== true;
        if (v.pills.hidden !== unused) {
            v.pills.hidden = unused;
            m.fit.add(v);
        }
        if (drawPills(v)) m.fit.add(v);
        // Use It (548-566): a connected game controller nothing uses, while
        // a slot is free.
        var noUse = !(r.OffersUse === true && !!vm && vm.CanAddController === true);
        if (v.use.hidden !== noUse) {
            v.use.hidden = noUse;
            m.fit.add(v);
        }
    }

    // -- A part of the main list (DeviceGroup, 510-553) --

    function makeGroup(name) {
        var g = { name: name, el: S.h("div", "dv-group") };
        g.el.setAttribute("role", "group");
        var head = S.h("div", "dv-grouphead");
        head.setAttribute("aria-hidden", "true");
        var word = Object.prototype.hasOwnProperty.call(GROUP_WORDS, name) ? GROUP_WORDS[name] : W.Devices_Filter_Other;
        g.el.setAttribute("aria-label", word);
        head.appendChild(S.h("span", "dv-groupname", word));
        g.count = S.h("span", "dv-groupcount");
        head.appendChild(g.count);
        g.el.appendChild(head);
        return g;
    }

    // Puts the children in parent in this order, moving only the ones out
    // of place, and takes out the rest after them.
    function arrange(parent, children, keepFirst) {
        var cur = parent.firstChild;
        for (var k = 0; k < keepFirst && cur; k++) cur = cur.nextSibling;
        children.forEach(function (n) {
            if (n === cur) { cur = cur.nextSibling; return; }
            parent.insertBefore(n, cur);
        });
        while (cur) {
            var next = cur.nextSibling;
            parent.removeChild(cur);
            cur = next;
        }
    }

    // -- Drawing --

    function rowView(m, row) {
        var v = m.rows.get(row.$id);
        if (!v || v.row !== row) {
            v = makeRow(m, row);
            m.rows.set(row.$id, v);
            m.dirtyRows.add(v);
        }
        return v;
    }

    // The three lists from the views the box sent. A row the views no
    // longer hold leaves the page.
    function drawLists(m) {
        var vm = m.vm, seen = new Set();
        var focused = document.activeElement;
        m.order = { main: [], nc: [], hidden: [] };
        m.where = new Map();
        var groups = arr(vm.MainView).filter(function (g) { return g && typeof g === "object"; });
        var groupEls = groups.map(function (g) {
            var gv = m.groups.get(g.Name) || makeGroup(g.Name);
            m.groups.set(g.Name, gv);
            gv.count.textContent = typeof g.ItemCount === "number" ? String(g.ItemCount) : "";
            var rowEls = arr(g.Items).filter(function (r) { return r && typeof r === "object"; }).map(function (r) {
                var v = rowView(m, r);
                seen.add(r.$id);
                m.order.main.push(r);
                m.where.set(r.$id, "main");
                return v.el;
            });
            arrange(gv.el, rowEls, 1);
            return gv.el;
        });
        arrange(m.lists.main.el, groupEls, 0);
        m.groups.forEach(function (gv, name) {
            if (!groups.some(function (g) { return g.Name === name; })) m.groups.delete(name);
        });
        [["nc", vm.NotConnectedView], ["hidden", vm.HiddenView]].forEach(function (p) {
            var els = arr(p[1]).filter(function (r) { return r && typeof r === "object"; }).map(function (r) {
                var v = rowView(m, r);
                seen.add(r.$id);
                m.order[p[0]].push(r);
                m.where.set(r.$id, p[0]);
                return v.el;
            });
            arrange(m.lists[p[0]].el, els, 0);
        });
        m.rows.forEach(function (v, id) {
            if (!seen.has(id)) {
                m.rows.delete(id);
                m.dirtyRows.delete(v);
            }
        });
        LISTS.forEach(function (k) {
            m.order[k].forEach(function (r) { m.rows.get(r.$id).key = k; });
        });
        // A row that moved while it had the focus takes it back.
        if (focused && focused !== document.activeElement && focused.isConnected && focused.boxRowView) focused.focus({ preventScroll: true });
        drawTabStops(m);
    }

    // Each list is one stop of the Tab key (ListBox's TabNavigation Once):
    // the row it last acted on or that last had the focus, else its first.
    function drawTabStops(m) {
        LISTS.forEach(function (k) {
            var order = m.order[k], want = view.active[k];
            var stop = null;
            for (var i = 0; i < order.length && !stop; i++) if (order[i].InstanceGuid === want) stop = order[i];
            if (!stop && order.length) stop = order[0];
            order.forEach(function (r) { m.rows.get(r.$id).el.tabIndex = r === stop ? 0 : -1; });
        });
    }

    function drawSelection(m) {
        LISTS.forEach(function (k) {
            m.order[k].forEach(function (r) {
                var on = m.sel[k].has(r.$id), el = m.rows.get(r.$id).el;
                el.classList.toggle("selected", on);
                el.setAttribute("aria-selected", on ? "true" : "false");
            });
        });
    }

    function drawVm(m) {
        var vm = m.vm;
        var any = !!vm;
        m.filters.hidden = !any;
        m.body.hidden = !any;
        m.pair.hidden = !hasCommand(vm, "PairCommand");
        m.refresh.hidden = !hasCommand(vm, "RefreshCommand");
        m.count.textContent = any && typeof vm.ConnectedTotal === "number" ? S.format(W.Devices_ConnectedCount_Format, vm.ConnectedTotal) : "";
        if (!any) return;
        FILTERS.forEach(function (c) { m.show.buttons[c[0]].setAttribute("aria-checked", vm.Filter === c[0] ? "true" : "false"); });
        CONNECTIONS.forEach(function (c) { m.conn.buttons[c[0]].setAttribute("aria-checked", vm.Connection === c[0] ? "true" : "false"); });
        syncSearch(m, false);
        // MainHeading (790-801): Not Connected under that segment.
        var heading = vm.Connection === "NotConnected" ? W.Devices_Group_NotConnected : W.Devices_Group_Connected;
        m.mainHeading.textContent = heading;
        m.lists.main.el.setAttribute("aria-label", heading);
        m.linkLabel.classList.toggle("shown", vm.ShowLinkColumn === true);
        m.batteryLabel.classList.toggle("shown", vm.ShowBatteryColumn === true);
        m.noMatch.hidden = vm.ShowNoMatch !== true;
        drawFold(m.lists.nc.fold, vm.HasNotConnected === true, str(vm.NotConnectedHint));
        drawFold(m.lists.hidden.fold, vm.HasHidden === true, str(vm.HiddenHint));
        // EmptyCard (900-904).
        m.empty.hidden = vm.HasNoPick !== true;
    }

    function drawFold(f, shown, hint) {
        f.wrap.hidden = !shown;
        if (f.part.getAttribute("data-hint") !== hint) {
            f.part.setAttribute("data-hint", hint);
            UI.refresh(f.part);
        }
    }

    function schedule(m) {
        if (!m.frame) m.frame = window.requestAnimationFrame(function () { m.frame = 0; flush(m); });
    }

    function flush(m) {
        if (mounted !== m) return;
        var d = m.dirty;
        m.dirty = {};
        if (d.vm) drawVm(m);
        if (m.vm && d.lists) {
            drawLists(m);
            m.rows.forEach(function (v) { m.dirtyRows.add(v); });
        }
        if (m.vm && (d.lists || d.pick)) syncListSelection(m);
        if (m.vm && d.useIt) m.rows.forEach(function (v) { m.dirtyRows.add(v); });
        if (m.vm && d.panel) drawPanel(m);
        m.dirtyRows.forEach(function (v) { if (m.rows.get(v.row.$id) === v) drawRow(m, v); });
        m.dirtyRows.clear();
        measure(m);
        if (m.vm && !m.restored) {
            m.restored = true;
            m.listScroll.scrollTop = view.scroll.list;
            m.panelScroll.scrollTop = view.scroll.panel;
            m.body.scrollTop = view.scroll.body;
        }
    }

    // -- The layout (xaml.cs 37, 121-168) --

    function measure(m) {
        var root = m.root;
        if (root.hidden || !root.isConnected) return;
        // The pills fit again at a new scale, since WPF rounds to the
        // device pixel.
        var px = window.devicePixelRatio || 1;
        if (m.px !== px) {
            m.px = px;
            m.rows.forEach(function (v) { m.fit.add(v); });
        }
        m.fit.forEach(function (v) {
            if (!v.el.isConnected) return;
            fitPills(v);
            fitUsedBy(v);
        });
        m.fit.clear();
        var stacked = isStacked(root.clientWidth);
        if (m.stacked !== stacked) {
            m.stacked = stacked;
            root.classList.toggle("dv-stacked", stacked);
        }
        // The search box takes what the line leaves beside the segments
        // (FilterRow_SizeChanged, 162-164).
        if (!m.filters.hidden) {
            var rowWidth = m.filters.getBoundingClientRect().width;
            var width = searchWidth(rowWidth, segmentsWidth(rowWidth, m.show.el.getBoundingClientRect().width,
                m.conn.el.getBoundingClientRect().width));
            if (m.searchWidth !== width) {
                m.searchWidth = width;
                m.search.box.style.width = width + "px";
            }
        }
        // The card's width picks the table's form (ListCard_SizeChanged,
        // 128-133).
        if (!m.body.hidden) {
            var wide = isWide(m.card.getBoundingClientRect().width);
            if (m.wide !== wide) {
                m.wide = wide;
                m.card.classList.toggle("narrow", !wide);
            }
        }
        if (!m.body.hidden && !m.selected.hidden) fitCard(m);
        // WPF-UI lays a scroll bar over its padding (wpfui
        // Controls/ScrollViewer/ScrollViewer.xaml 38-54). Here each
        // scroller keeps its bar's gutter, which its padding gives back.
        [["--dv-gutter-list", m.listScroll], ["--dv-gutter-panel", m.panelScroll], ["--dv-gutter-body", m.body]].forEach(function (g) {
            var gutter = (g[1].offsetWidth - g[1].clientWidth) + "px";
            if (root.style.getPropertyValue(g[0]) !== gutter) root.style.setProperty(g[0], gutter);
        });
    }

    // -- The pick (xaml.cs 190-277) --

    // SyncListSelection (248-267): each list shows picked the rows of it
    // the view model's pick holds.
    function syncListSelection(m) {
        var picked = arr(m.vm.PickedDevices);
        LISTS.forEach(function (k) {
            var set = new Set();
            picked.forEach(function (r) { if (r && m.where.get(r.$id) === k) set.add(r.$id); });
            m.sel[k] = set;
        });
        drawSelection(m);
    }

    function picksAnything(m) {
        return (!!m.vm && m.vm.PickedCount > 0) || LISTS.some(function (k) { return m.sel[k].size > 0; });
    }

    // The view model's pick (PickedDevices, Pick.cs 37). In PadForge a
    // press changes it before the press is over (SetPicked inside
    // SelectionChanged, 227), and the press and a drag read it new
    // (1177, 1215). Here the page asks the box, so until the box answers
    // the pick is the one the page asked for last.
    function pickNow(m) {
        return m.picked || arr(m.vm.PickedDevices);
    }

    function askPick(m, rows) {
        m.picked = rows ? rows.slice() : [];
        model().invoke(m.vm, "SetPicked", rows);
    }

    // DeviceList_SelectionChanged (202-234), for a change a list made. With
    // no Ctrl or Shift the rows just picked are the pick and the other
    // lists let go. With either, every list's picked rows are, in the
    // lists' order. The box answers with the pick, which SyncListSelection
    // draws.
    function selectionChanged(m, key, before, mods) {
        var after = m.sel[key], added = [], removed = [];
        after.forEach(function (id) { if (!before.has(id)) added.push(id); });
        before.forEach(function (id) { if (!after.has(id)) removed.push(id); });
        if (!added.length && !removed.length) return;
        drawSelection(m);
        var adding = mods.ctrl || mods.shift;
        if (!added.length && (!adding || removed.every(function (id) { return m.where.get(id) !== key; }))) return;
        var picked = [];
        LISTS.forEach(function (k) {
            if (!adding && k !== key) return;
            m.order[k].forEach(function (r) {
                if (adding ? m.sel[k].has(r.$id) : added.indexOf(r.$id) >= 0) picked.push(r);
            });
        });
        askPick(m, picked);
        if (!adding) {
            LISTS.forEach(function (k) { if (k !== key) m.sel[k] = new Set(); });
            drawSelection(m);
        }
    }

    // WPF's ListBox in its Extended mode (wpf ListBox.cs 691-753 and
    // 773-930 at 3cff265): the anchor, a single pick, a toggle and a range.
    function anchorOf(m, key) {
        var order = m.order[key], want = view.anchor[key];
        for (var i = 0; i < order.length; i++) if (order[i].InstanceGuid === want) return i;
        return -1;
    }

    function setAnchor(m, key, row) {
        view.anchor[key] = row.InstanceGuid;
        view.active[key] = row.InstanceGuid;
        drawTabStops(m);
    }

    function single(m, key, row) {
        m.sel[key] = new Set([row.$id]);
        setAnchor(m, key, row);
    }

    function toggle(m, key, row) {
        var set = new Set(m.sel[key]);
        if (set.has(row.$id)) set.delete(row.$id);
        else set.add(row.$id);
        m.sel[key] = set;
        setAnchor(m, key, row);
    }

    // MakeAnchorSelection (793-874): the rows from the anchor to this one.
    // With no anchor it is the last row picked, else the first row.
    function range(m, key, row, clearCurrent) {
        var order = m.order[key];
        var at = anchorOf(m, key);
        if (at < 0) {
            var last = null;
            m.sel[key].forEach(function (id) { last = id; });
            at = 0;
            for (var i = 0; i < order.length; i++) if (order[i].$id === last) at = i;
            if (!order.length) return;
            view.anchor[key] = order[at].InstanceGuid;
        }
        var here = order.indexOf(row);
        var start = Math.min(here, at), end = Math.max(here, at);
        var set = new Set();
        if (!clearCurrent) m.sel[key].forEach(function (id) { set.add(id); });
        for (var j = start; j <= end; j++) set.add(order[j].$id);
        m.sel[key] = set;
    }

    function modsOf(e) { return { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey }; }

    // NotifyListItemClicked (691-753): what a press on a row does.
    function pressed(m, key, row, button, mods) {
        var before = new Set(m.sel[key]);
        if (button === 0) {
            if (mods.ctrl && mods.shift) range(m, key, row, false);
            else if (mods.ctrl) toggle(m, key, row);
            else if (mods.shift) range(m, key, row, true);
            else single(m, key, row);
        } else if (button === 2) {
            if (mods.ctrl || mods.shift) return;
            if (m.sel[key].has(row.$id)) setAnchor(m, key, row);
            else single(m, key, row);
        }
        selectionChanged(m, key, before, mods);
    }

    // MakeKeyboardSelection (898-931): Shift takes the range, clearing the
    // rest unless Ctrl is down too. Ctrl alone moves the focus only.
    function keyboardPick(m, key, row, mods) {
        var before = new Set(m.sel[key]);
        view.active[key] = row.InstanceGuid;
        if (mods.shift) range(m, key, row, !mods.ctrl);
        else if (!mods.ctrl) single(m, key, row);
        drawTabStops(m);
        selectionChanged(m, key, before, mods);
    }

    // FocusItem by the keyboard: the row takes the focus and comes into
    // view the least way, as BringIntoView brings it.
    function focusRow(m, row) {
        var el = m.rows.get(row.$id).el;
        el.focus({ preventScroll: true });
        el.scrollIntoView({ block: "nearest", inline: "nearest" });
    }

    // OnKeyDown (wpf ListBox.cs 305-500) on a list, and Esc on any list
    // (DeviceList_PreviewKeyDown, xaml.cs 271-277).
    function listKey(m, e) {
        var listEl = e.target.closest(".dv-list");
        if (!listEl || !m.vm) return;
        var key = listEl.boxList;
        if (e.key === "Escape") {
            if (!picksAnything(m)) return;
            askPick(m, null);
            LISTS.forEach(function (k) { m.sel[k] = new Set(); });
            drawSelection(m);
            e.preventDefault();
            return;
        }
        var rowEl = e.target.closest(".dv-row");
        if (!rowEl || e.altKey) return;
        var v = rowEl.boxRowView, order = m.order[key], at = order.indexOf(v.row);
        if (at < 0) return;
        var mods = modsOf(e), onRow = e.target === rowEl, to = null;
        switch (e.key) {
            case "ArrowUp": to = order[at - 1]; break;
            case "ArrowDown": to = order[at + 1]; break;
            case "Home": to = order[0]; break;
            case "End": to = order[order.length - 1]; break;
            case " ":
                if (!onRow) return;
                var before = new Set(m.sel[key]);
                if (mods.ctrl && !mods.shift) toggle(m, key, v.row);
                else if (mods.shift && !mods.ctrl) range(m, key, v.row, true);
                else if (!mods.shift) single(m, key, v.row);
                else return;
                e.preventDefault();
                selectionChanged(m, key, before, mods);
                return;
            case "a": case "A": case "/":
                if (!(mods.ctrl && !mods.shift) || !onRow) return;
                var all = new Set(m.sel[key]);
                order.forEach(function (r) { all.add(r.$id); });
                var was = m.sel[key];
                m.sel[key] = all;
                e.preventDefault();
                selectionChanged(m, key, was, mods);
                return;
            case "\\":
                if (!(mods.ctrl && !mods.shift) || !onRow) return;
                var prior = new Set(m.sel[key]);
                single(m, key, v.row);
                e.preventDefault();
                selectionChanged(m, key, prior, mods);
                return;
            default:
                return;
        }
        e.preventDefault();
        if (!to) return;
        focusRow(m, to);
        keyboardPick(m, key, to, mods);
    }

    // A press on a row (ListBoxItem.OnMouseLeftButtonDown and
    // OnMouseRightButtonDown, wpf ListBoxItem.cs 241-274), and the drag's
    // start (DeviceCard_MouseDown, xaml.cs 1171-1192). A left press on one
    // of the row's buttons is the button's. Any other left press arms the
    // drag. A plain left press on a row that is one of several picked
    // waits for the release, so the pick stays whole for a drag.
    function rowPress(m, e) {
        m.arm = null;
        var rowEl = e.target.closest(".dv-row");
        if (!rowEl || !m.vm || (e.button !== 0 && e.button !== 2)) return;
        var v = rowEl.boxRowView, key = v.key;
        if (!key) return;
        var inButton = !!e.target.closest("button");
        m.release = null;
        if (e.button === 0 && inButton) return;
        var mods = modsOf(e);
        if (e.button === 0) m.arm = { el: rowEl, row: v.row, x: e.clientX, y: e.clientY };
        var picked = pickNow(m);
        if (e.button === 0 && picked.length > 1 && picked.indexOf(v.row) >= 0 && !mods.ctrl && !mods.shift) {
            // The press is the row's own (e.Handled, 1182), so the row
            // takes no focus. A browser starts no drag from a press whose
            // default is stopped, so while a drag can start the row takes
            // the focus and the drag gives it back (giveFocusBack).
            m.release = { row: v.row, focus: document.activeElement, active: view.active[key] };
            if (!m.drops) e.preventDefault();
            return;
        }
        view.active[key] = v.row.InstanceGuid;
        pressed(m, key, v.row, e.button, mods);
    }

    // DeviceCard_MouseMove (1200-1222): an armed press that moves past
    // the drag distance starts the drag, which lets the wait go. While a
    // drag can land, the browser starts it (rowDragStart), and the
    // pointer's last place is where the card first stands (1258). While
    // none can, the press lets the wait go there and nothing more comes
    // of it.
    function rowMove(m, e) {
        var a = m.arm;
        if (!a || !(e.buttons & 1)) return;
        a.at = { x: e.clientX, y: e.clientY };
        if (m.drops) return;
        if (Math.abs(e.clientX - a.x) <= DRAG_DISTANCE && Math.abs(e.clientY - a.y) <= DRAG_DISTANCE) return;
        m.arm = null;
        m.release = null;
    }

    // DeviceCard_MouseLeave (1186-1198): leaving the row before the drag
    // has begun ends it.
    function rowOut(m, e) {
        var a = m.arm;
        if (a && a.el.contains(e.target) && !(e.relatedTarget && a.el.contains(e.relatedTarget))) m.arm = null;
    }

    // DeviceCard_MouseUp (1224-1236): the release disarms the drag, and
    // on the row that waited it makes that row the only pick and gives it
    // the focus.
    function rowRelease(m, e) {
        var r = m.release;
        m.release = null;
        m.arm = null;
        if (!r || e.button !== 0) return;
        var rowEl = e.target.closest(".dv-row");
        if (!rowEl || rowEl.boxRowView.row !== r.row || !m.vm) return;
        var key = rowEl.boxRowView.key;
        askPick(m, [r.row]);
        LISTS.forEach(function (k) { m.sel[k] = k === key ? new Set([r.row.$id]) : new Set(); });
        drawSelection(m);
        view.active[key] = r.row.InstanceGuid;
        drawTabStops(m);
        rowEl.focus({ preventScroll: true });
    }

    // -- A row's drag onto a controller in the sidebar (xaml.cs 1159-1287) --

    // The browser starts the drag once the armed press has moved past its
    // drag distance. A drag nothing armed, or that left its row first,
    // does not start. The drag carries the device, and a picked device
    // carries every picked device, itself first (1212-1216), in the two
    // formats (1217-1219), offered as a link (1264).
    function rowDragStart(m, e) {
        var a = m.arm;
        var rowEl = e.target && e.target.closest ? e.target.closest(".dv-row") : null;
        m.arm = null;
        if (!a || a.el !== rowEl || !m.drops || !m.vm || m.drag) {
            e.preventDefault();
            return;
        }
        var hold = m.release;
        m.release = null;
        if (hold) giveFocusBack(m, rowEl, hold);
        var device = a.row, rows = [device], picked = pickNow(m);
        if (picked.indexOf(device) >= 0) picked.forEach(function (r) { if (r && r !== device) rows.push(r); });
        var data = e.dataTransfer;
        data.effectAllowed = "link";
        data.setData(DEVICE_GUID, str(device.InstanceGuid));
        data.setData(DEVICE_GUIDS, JSON.stringify(rows.map(function (r) { return str(r.InstanceGuid); })));
        if (blank) data.setDragImage(blank, 0, 0);
        var at = a.at || { x: e.clientX, y: e.clientY };
        startCard(m, rowEl, device, rows.length, at.x, at.y);
    }

    // The held-back press left the focus where it was in PadForge. Here
    // the press gave it to the row, and the drag puts it back.
    function giveFocusBack(m, rowEl, hold) {
        if (document.activeElement !== rowEl) return;
        var to = hold.focus;
        if (to && to !== rowEl && to !== document.body && to.isConnected && typeof to.focus === "function") to.focus({ preventScroll: true });
        else rowEl.blur();
        var key = rowEl.boxRowView.key;
        if (!key) return;
        if (hold.active === undefined) delete view.active[key];
        else view.active[key] = hold.active;
        drawTabStops(m);
    }

    // DragDevices (1244-1271): the card goes on the window at the pointer,
    // moves with each drag event as GiveFeedback moves it (1260), and goes
    // when the drag ends (1266-1270). The source row hears the drag, since
    // the row can leave the list while it runs.
    function startCard(m, rowEl, device, count, x, y) {
        var card = dragCard(device, count);
        document.body.appendChild(card);
        var d = m.drag = { card: card, source: rowEl };
        d.follow = function (e) {
            // A drag event with no place, as a browser sends at the drop.
            if (e.screenX === 0 && e.screenY === 0 && e.clientX === 0 && e.clientY === 0) return;
            moveCard(card, e.clientX, e.clientY);
        };
        d.end = function () { endCard(m); };
        rowEl.addEventListener("drag", d.follow);
        rowEl.addEventListener("dragend", d.end);
        moveCard(card, x, y);
    }

    function moveCard(card, x, y) {
        card.style.left = (x + CARD_X) + "px";
        card.style.top = (y + CARD_Y) + "px";
    }

    function endCard(m) {
        var d = m.drag;
        if (!d) return;
        m.drag = null;
        d.source.removeEventListener("drag", d.follow);
        d.source.removeEventListener("dragend", d.end);
        if (d.card.parentNode) d.card.parentNode.removeChild(d.card);
    }

    // DeviceDragCard.Build (DeviceDragCard.cs 55-149): the first device's
    // tile and name, and while the drag carries several, a stack behind it
    // and the count at its corner.
    function dragCard(device, count) {
        var card = S.h("div", "dv-dragcard");
        card.setAttribute("aria-hidden", "true");
        for (var behind = Math.min(2, count - 1); behind >= 1; behind--) {
            card.appendChild(S.h("div", "dv-dragback " + (behind === 1 ? "near" : "far")));
        }
        var front = S.h("div", "dv-dragfront");
        var tile = S.h("span", "dv-dragtile");
        tile.appendChild(UI.kindIcon(str(device.KindGlyph), str(device.DeviceTypeKey), 18));
        front.appendChild(tile);
        front.appendChild(S.h("span", "dv-dragname", str(device.DeviceName)));
        card.appendChild(front);
        if (count > 1) card.appendChild(S.h("span", "dv-dragcount", String(count)));
        return card;
    }

    // Whether the sidebar takes a dropped device: the hint and the rows'
    // drag follow the shell's word.
    function drawDrops(m) {
        m.dragHint.hidden = !m.drops;
        m.rows.forEach(function (v) { v.el.draggable = m.drops; });
    }

    // Use It and the X (UseIt_Click 355-360, RemoveDevice_Click 571-588).
    function rowClick(m, e) {
        var rowEl = e.target.closest(".dv-row");
        if (!rowEl || !m.vm) return;
        var row = rowEl.boxRowView.row;
        var use = e.target.closest(".dv-use");
        if (use) {
            S.openAddController(use, str(row.InstanceGuid));
            return;
        }
        if (e.target.closest(".dv-x")) confirmRemove(m, row);
    }

    // The shared confirm (Views/ConfirmDialog.xaml 9-23, .cs 47): the
    // question as its title, what happens under it, Cancel first with the
    // first focus, so Enter and Esc both land on it. Then RemoveDevice for
    // the row's device. The pairing clears that follow a DualShock 3's or
    // a PS Move's removal (RemoveRows, 622-672) are Windows' own.
    function confirmRemove(m, row) {
        var vm = m.vm;
        var asked = UI.ContentDialog.show({
            title: W.Devices_RemoveConfirmTitle,
            content: S.format(W.Devices_RemoveConfirm_Format, str(row.DeviceName)),
            primaryButtonText: W.Common_Remove,
            primaryAppearance: "ember-destructive",
            closeButtonText: W.Common_Cancel
        });
        var smokes = document.querySelectorAll(".ui-dialog-smoke");
        var foot = smokes.length ? smokes[smokes.length - 1].querySelector(".ui-dialog-foot") : null;
        if (foot && foot.children.length > 1) {
            var cancel = foot.lastElementChild;
            foot.insertBefore(cancel, foot.firstElementChild);
            cancel.focus();
        }
        asked.then(function (result) {
            if (result !== "primary" || mounted !== m || m.vm !== vm || arr(vm.Devices).indexOf(row) < 0) return;
            model().invoke(vm, "RemoveDevice", row);
        });
    }

    // -- The selected device's card (IdentityCard, 908-1279) --

    // The one device picked, which the panel's cards show (SelectedPanel,
    // 905-906), or null.
    function selectedRow(m) {
        var r = m.vm && m.vm.HasSelectedDevice === true ? m.vm.SelectedDevice : null;
        return r && typeof r === "object" ? r : null;
    }

    // IdentityCard (913): a CardBorder with no padding, 12 over the card
    // after it. The stage, then the body, 20 in at its sides, 16 over and
    // 18 under (1024): the device's name, the type line, what PadForge
    // says about the device, its link and battery on tiles, and the
    // controllers that use it.
    function identityCard(m) {
        var c = m.ident = {};
        c.el = S.h("div", "card-border dv-identity");
        c.el.appendChild(stage(m));
        var body = S.h("div", "dv-idbody");
        // DeviceNameHeading (1025-1030): 20 SemiBold in the display face on
        // lines of 29, wrapping, a heading of the second level.
        c.heading = S.h("h2", "dv-heading");
        body.appendChild(c.heading);
        body.appendChild(typeLine(m));
        notices(m, body);
        body.appendChild(tiles(m));
        body.appendChild(usedBy(m));
        c.el.appendChild(body);
        return c.el;
    }

    // DeviceStage (923-1016): 150 tall with the card's top corners, the
    // ground's fill over a hairline in the pane line, and what stands in it
    // drawn in order: the light on its floor (928-949), ember from below
    // while the device is connected and a controller uses it, the cool
    // light behind the picture (953-960), the picture's box, 206 by 115 in
    // the middle (969-997), and the device's kind at 60 in the middle while
    // the box says it has no picture (1000-1014).
    function stage(m) {
        var c = m.ident;
        var st = S.h("div", "dv-stage");
        c.floor = S.h("div", "dv-stage-floor");
        st.appendChild(c.floor);
        st.appendChild(S.h("div", "dv-stage-cool"));
        c.room = S.h("div", "dv-stage-picture");
        st.appendChild(c.room);
        c.kindWrap = S.h("div", "dv-stage-kind");
        c.kind = UI.kindIcon(null, null, 60);
        c.kindWrap.appendChild(c.kind);
        st.appendChild(c.kindWrap);
        st.appendChild(grayFilter());
        c.kindKey = null;
        return st;
    }

    // The offline picture (982-996): the gray copy under the colors at 0.1.
    // MakeGray (StagePictures.cs 397-421) weighs red, green and blue by 77,
    // 150 and 29 in 256ths, and where the picture is opaque the two copies
    // make one color matrix (pages/home.js, grayMix). The filter lives in
    // the stage and leaves with the page.
    function grayFilter() {
        var NS = "http://www.w3.org/2000/svg";
        var svg = document.createElementNS(NS, "svg");
        svg.setAttribute("class", "dv-graydefs");
        svg.setAttribute("width", "0");
        svg.setAttribute("height", "0");
        svg.setAttribute("aria-hidden", "true");
        var filter = document.createElementNS(NS, "filter");
        filter.setAttribute("id", "dv-gray-offline");
        filter.setAttribute("color-interpolation-filters", "sRGB");
        var matrix = document.createElementNS(NS, "feColorMatrix");
        matrix.setAttribute("type", "matrix");
        var weights = [77 / 256, 150 / 256, 29 / 256], rows = [];
        for (var r = 0; r < 3; r++) {
            rows.push(weights.map(function (w, k) { return (0.9 * w + (k === r ? 0.1 : 0)).toFixed(5); }).join(" ") + " 0 0");
        }
        rows.push("0 0 0 1 0");
        matrix.setAttribute("values", rows.join(" "));
        filter.appendChild(matrix);
        svg.appendChild(filter);
        return svg;
    }

    // The type line (1031-1076): the type in the star column, wrapping, in
    // the line's middle, then Test Rumble, then Hide from List or Show in
    // List in the last column. Each button: 30 tall at least, 11 at its
    // sides, 13, corners 8, 10 after what stands before it, in the line's
    // middle.
    function typeLine(m) {
        var c = m.ident;
        var row = S.h("div", "dv-typeline-id");
        c.type = S.h("div", "dv-small dv-idtype");
        row.appendChild(c.type);
        // TestRumbleButton (1040-1050): the rumble line at 14 on a stroke of
        // 1.8, then its words. It rumbles the selected device
        // (IdentifyDevice_Click, xaml.cs 559-565).
        c.rumble = cardButton(m, "dv-rumble", UI.strokeIcon(RUMBLE_LINE, 14, 1.8), W.Pad_TestRumble, W.Devices_IdentifyTooltip, function () {
            var r = selectedRow(m);
            if (r) model().invoke(m.vm, "IdentifyDevice", str(r.InstanceGuid));
        });
        row.appendChild(c.rumble);
        // HideFromListButton and ShowInListButton (1055-1075): the closed
        // eye and the open eye at 16, each its command.
        c.hide = cardButton(m, "dv-hide", UI.symbol("EyeOff24", 16), W.Devices_HideFromList, W.Devices_HideFromListTooltip, function () {
            if (m.vm) model().invoke(m.vm, "HideFromListCommand");
        });
        row.appendChild(c.hide);
        c.show = cardButton(m, "dv-show", UI.symbol("Eye24", 16), W.Devices_ShowInList, null, function () {
            if (m.vm) model().invoke(m.vm, "ShowInListCommand");
        });
        row.appendChild(c.show);
        return row;
    }

    // A button with its icon 8 before its words, which stand in an element
    // of their own: the shared button takes the 8 away from an icon that
    // is its only element (controls/controls.css, .ui-button).
    function cardButton(m, cls, icon, words, tip, click) {
        var b = S.h("button", "ui-button " + cls);
        b.type = "button";
        if (icon) b.appendChild(icon);
        b.appendChild(S.h("span", null, words));
        if (tip) b.title = tip;
        listen(m, b, "click", click);
        return b;
    }

    // What PadForge says about the device (1078-1131), each line while it
    // has words: the board's small text, wrapping, secondary, 8 under what
    // stands before it (DeviceNotice, 104-108). The row's lines, then the
    // view model's three status lines, which a screen reader hears as they
    // change (Common/LiveText.cs), then the game mod's line and Clear Mod
    // Effects.
    // Left out, since
    // each speaks of a program running on the Windows PC, and with them
    // DeviceWarning (109-111), the text-safe ember only they wear: the
    // Razer board's line that asks for Razer Synapse (1094-1097, parity
    // list Read Analog Keyboards, whose note says a box cannot run
    // Synapse), the handheld maker's tool that still reacts to its buttons
    // (1098-1102, Handheld PC hidden buttons), and Flydigi's
    // software on the interface the pad is read through (1103-1109, parity
    // list Flydigi Enhanced Protocol, whose note names that software on
    // Windows).
    var NOTICES = [
        { on: "row", text: "BlissBoxLine" },                                         // 1080-1081
        { on: "row", text: "KeyboardScreenLine" },                                   // 1089-1090
        { on: "row", text: "FalconLine" },                                           // 1092-1093
        { on: "vm", text: "HeadTrackerStatus", polite: true },                       // 1116-1117
        { on: "vm", text: "GameTelemetryStatus", polite: true },                     // 1118-1119
        { on: "vm", text: "TwitchChatStatus", polite: true },                        // 1120-1121
        { on: "row", text: "GameModLine" }                                           // 1125-1126
    ];

    function notices(m, body) {
        var c = m.ident;
        c.notices = NOTICES.map(function (n) {
            var el = S.h("div", "dv-small dv-notice");
            if (n.polite) el.setAttribute("aria-live", "polite");
            el.hidden = true;
            body.appendChild(el);
            return { spec: n, el: el };
        });
        // Clear Mod Effects (1127-1131): the board's plain button (DeviceButton,
        // 57-62), 36 tall at least, 14 at its sides, corners 8, 8 under the
        // line, at the start. It runs ClearModEffects (ClearModEffects_Click,
        // xaml.cs 1060-1061).
        c.clearMods = S.h("button", "ui-button dv-clearmods", W.Devices_ClearModEffects);
        c.clearMods.type = "button";
        c.clearMods.title = W.Devices_ClearModEffects_Tooltip;
        c.clearMods.hidden = true;
        listen(m, c.clearMods, "click", function () { if (m.vm) model().invoke(m.vm, "ClearModEffects"); });
        body.appendChild(c.clearMods);
    }

    // DeviceTiles (1137-1211): two columns of one width, which the tiles
    // that show fill in order, 12 under what stands before them and 5 past
    // the body at each side, which the tiles' own 5 give back. A tile
    // (DeviceTile, 563-570): the ground's fill inside the pane line,
    // corners 10, 12 in at its sides and 10 over and under, its label
    // (DeviceLabel, 556-561) over its fact, 4 under it.
    function tiles(m) {
        var c = m.ident;
        var grid = c.tiles = S.h("div", "dv-tiles");
        // LinkTile (1139-1171): the link's mark at 17 on a stroke of 2 in
        // the cold blue, 8 before its word, 14 SemiBold.
        c.linkTile = S.h("div", "dv-devtile");
        c.linkTile.appendChild(S.h("div", "dv-tilelabel", W.Devices_Detail_Link));
        var linkRow = S.h("div", "dv-tilefact");
        c.linkMark = S.h("span", "dv-tilemark");
        c.linkText = S.h("span", "dv-tilelink");
        linkRow.appendChild(c.linkMark);
        linkRow.appendChild(c.linkText);
        c.linkTile.appendChild(linkRow);
        c.linkD = null;
        grid.appendChild(c.linkTile);
        // BatteryTile (1172-1210), its edge gold while the charge is low:
        // the meter at 14 tall in the line's middle, the percentage 8 after
        // it at the line's foot, 16 SemiBold in tabular figures, cold or
        // gold while low, spoken as BatterySpoken, then Low 8 after it and 1
        // over the foot, 13 SemiBold, gold, while low.
        c.batteryTile = S.h("div", "dv-devtile");
        c.batteryTile.appendChild(S.h("div", "dv-tilelabel", W.Devices_Detail_Battery));
        var batteryRow = S.h("div", "dv-tilefact dv-tilebatteryrow");
        c.meter = S.h("span");
        c.meter.setAttribute("data-ui", "BatteryMeter");
        c.meter.setAttribute("data-height", "14");
        c.batteryText = S.h("span", "dv-tilebattery");
        c.batteryText.setAttribute("aria-hidden", "true");
        c.batterySpoken = S.h("span", "dv-spoken");
        c.batteryLow = S.h("span", "dv-tilelow", W.Pad_Battery_Low);
        batteryRow.appendChild(c.meter);
        batteryRow.appendChild(c.batteryText);
        batteryRow.appendChild(c.batterySpoken);
        batteryRow.appendChild(c.batteryLow);
        c.batteryTile.appendChild(batteryRow);
        grid.appendChild(c.batteryTile);
        return grid;
    }

    // UsedByChips (1222-1276): a list on a WrapPanel, 14 under the tiles,
    // that takes back the 8 under its last line. Its label leads the
    // chips on their line (UsedByLabel, 1226-1228): the board's small
    // label, 10 before the first chip, 26 tall at least with 5 over its
    // words. A screen reader passes over the label, and the list takes its
    // words as its name (Controls/ListLabel.cs). A chip for each
    // controller follows, then New Controller while a slot is free
    // (1235-1241), each 8 before the next and 8 over the next line. The
    // entries are numbered for a screen reader, the label left out
    // (NumberUsedBy, xaml.cs 59-69; Common/ListItemPeers.cs 111-134).
    function usedBy(m) {
        var c = m.ident;
        var list = c.chips = S.h("div", "dv-chips");
        list.setAttribute("role", "list");
        list.setAttribute("aria-label", W.Devices_UsedBy);
        var label = c.chipsLabel = S.h("div", "dv-chipslabel", W.Devices_UsedBy);
        label.setAttribute("aria-hidden", "true");
        list.appendChild(label);
        // NewControllerChip (174-195, 1237-1240) in its holder, which a
        // screen reader hears by the button's words: a dashed edge, 4 on and
        // 3 off, round at 13, that fills under the pointer, and the words 11
        // in from it, 12 in the secondary color. It opens Add a Controller
        // for the selected device (NewController_Click, xaml.cs 364-368).
        c.newItem = S.h("div", "dv-chipitem");
        c.newItem.setAttribute("role", "listitem");
        c.newItem.setAttribute("aria-label", W.Devices_UsedBy_New);
        c.newItem.hidden = true;
        var b = c.newChip = S.h("button", "dv-newchip");
        b.type = "button";
        var NS = "http://www.w3.org/2000/svg";
        var edge = document.createElementNS(NS, "svg");
        edge.setAttribute("class", "dv-dash");
        edge.setAttribute("aria-hidden", "true");
        edge.appendChild(document.createElementNS(NS, "rect"));
        b.appendChild(edge);
        c.newWords = S.h("span", null, W.Devices_UsedBy_New);
        b.appendChild(c.newWords);
        listen(m, b, "click", function () {
            var r = selectedRow(m);
            if (r) S.openAddController(b, str(r.InstanceGuid));
        });
        c.newItem.appendChild(b);
        list.appendChild(c.newItem);
        listen(m, list, "click", function (e) { chipClick(m, e); });
        return list;
    }

    // A controller's chip (UsedByChip, 133-169; its template 1255-1274): a
    // toggle 26 tall at least, round at 13, 8 before its mark and 10 after
    // its name, the type's mark in 13 square and the controller's name 6
    // after it, 12. Not in use, it is raised steel in the steel line with
    // the sub-row text, lifting under the pointer. In use, it is ember with
    // dark words in SemiBold, a lighter ember under the pointer. Its name
    // for a screen reader is the controller's.
    function makeChip(item) {
        var v = { item: item, checked: item.IsAssigned === true, typeKey: undefined };
        v.wrap = S.h("div", "dv-chipitem");
        v.wrap.setAttribute("role", "listitem");
        var b = v.button = S.h("button", "dv-chip");
        b.type = "button";
        b.title = W.Devices_ToggleAssignment;
        b.boxChip = v;
        v.icon = S.h("span", "dv-chipicon");
        v.label = S.h("span", "dv-chipname");
        b.appendChild(v.icon);
        b.appendChild(v.label);
        v.wrap.appendChild(b);
        return v;
    }

    function drawChip(m, v) {
        var item = v.item, k = typeKey(item.VcType);
        if (k !== v.typeKey) {
            v.typeKey = k;
            v.icon.textContent = "";
            if (k) v.icon.appendChild(Icons.type(k, 13));
        }
        // A type's geometry stretches to the mark's rounded box (1265). A
        // glyph keeps its font's size whatever the box rounds to (1267), so
        // its stand-in keeps the 13 it was drawn at.
        v.icon.classList.toggle("fills", !item.TypeGlyph);
        setText(v.label, str(item.Label));
        v.button.setAttribute("aria-label", str(item.Label));
        v.button.classList.toggle("checked", v.checked);
        v.button.setAttribute("aria-pressed", v.checked ? "true" : "false");
        // The command's CanExecute (HasSelectedDevice, DevicesViewModel.cs
        // 1328) holds while the card shows. A box that does not take the
        // command leaves the chip unable to act.
        v.button.disabled = !hasCommand(m.vm, "ToggleSlotCommand");
    }

    // The chips follow ActiveSlotItems (DevicesViewModel.cs 1316). The
    // same items keep their chips, so a chip pressed from the keyboard
    // keeps the focus (RefreshSlotButtons, 1403-1407).
    function drawChips(m) {
        var c = m.ident, vm = m.vm;
        var items = arr(vm.ActiveSlotItems).filter(function (item) { return item && typeof item === "object"; });
        var keep = new Set(items);
        m.chips.forEach(function (v, item) { if (!keep.has(item)) m.chips.delete(item); });
        var entries = items.map(function (item) {
            var v = m.chips.get(item);
            if (!v) {
                v = makeChip(item);
                m.chips.set(item, v);
            }
            drawChip(m, v);
            return v.wrap;
        });
        var canAdd = vm.CanAddController === true;
        c.newItem.hidden = !canAdd;
        arrange(c.chips, entries.concat([c.newItem]), 1);
        var count = entries.length + (canAdd ? 1 : 0);
        entries.concat(canAdd ? [c.newItem] : []).forEach(function (el, i) {
            el.setAttribute("aria-posinset", String(i + 1));
            el.setAttribute("aria-setsize", String(count));
        });
        if (!canAdd) {
            c.newItem.removeAttribute("aria-posinset");
            c.newItem.removeAttribute("aria-setsize");
        }
    }

    // ToggleButton.OnClick: the chip turns before its command runs and
    // shows what it turned to until its item's IsAssigned changes, to which
    // it is bound one way (1257). The command takes the controller's pad
    // index (1258-1259).
    function chipClick(m, e) {
        var b = e.target.closest(".dv-chip");
        if (!b || b.disabled || !m.vm) return;
        var v = b.boxChip;
        v.checked = !v.checked;
        drawChip(m, v);
        schedule(m);
        model().invoke(m.vm, "ToggleSlotCommand", v.item.PadIndex);
    }

    // Listens to each controller's item, once for each list the box sends.
    function hearSlots(m) {
        m.slotSubs.forEach(function (stop) { stop(); });
        m.slotSubs = [];
        var md = model();
        arr(m.vm.ActiveSlotItems).forEach(function (item) {
            if (!item || typeof item !== "object" || item.$id === undefined) return;
            m.slotSubs.push(md.on(item, "*", function (value, prop) {
                var v = m.chips.get(item);
                if (v && prop === "IsAssigned") v.checked = item.IsAssigned === true;
                m.dirty.panel = true;
                schedule(m);
            }));
        });
    }

    function drawPanel(m) {
        var vm = m.vm, c = m.ident, r = selectedRow(m);
        m.selected.hidden = !r;
        // With no device picked the stage keeps its picture for the next
        // one (UpdateSelectedDevicePicture, InputService.cs 4488-4489).
        if (!r) return;
        var online = r.IsOnline === true;
        c.el.classList.toggle("offline", !online);
        // StageFloorLight (928-949).
        c.floor.classList.toggle("lit", online && r.IsAssigned === true);
        // StageKind (1000-1014): the row's kind, by its glyph and its
        // shape, secondary, the steel mark while not connected.
        var kindKey = str(r.KindGlyph) + "|" + str(r.DeviceTypeKey);
        if (kindKey !== c.kindKey) {
            c.kindKey = kindKey;
            if (r.KindGlyph) c.kind.setAttribute("data-glyph", r.KindGlyph);
            else c.kind.removeAttribute("data-glyph");
            if (r.DeviceTypeKey) c.kind.setAttribute("data-kind", r.DeviceTypeKey);
            else c.kind.removeAttribute("data-kind");
            UI.refresh(c.kind);
        }
        c.kindWrap.hidden = vm.ShowSelectedKind !== true;
        drawPicture(m);
        setText(c.heading, str(r.DeviceName));
        setText(c.type, str(r.DeviceType));
        c.rumble.hidden = r.HasRumble !== true;
        c.hide.hidden = !(vm.CanHidePicked === true && hasCommand(vm, "HideFromListCommand"));
        c.show.hidden = !(vm.CanShowPicked === true && hasCommand(vm, "ShowInListCommand"));
        c.notices.forEach(function (n) {
            var from = n.spec.on === "vm" ? vm : r, text = str(from[n.spec.text]);
            n.el.hidden = text === "";
            setText(n.el, text);
        });
        // Clear Mod Effects shows with the game mod's line (1131).
        c.clearMods.hidden = !(str(r.GameModLine) !== "" && hasCommand(vm, "ClearModEffects"));
        drawTiles(c, r);
        drawChips(m);
    }

    function drawTiles(c, r) {
        c.tiles.hidden = r.HasLinkOrBattery !== true;
        c.linkTile.hidden = r.HasLink !== true;
        // StageLinkMark (1146-1166): the mark of the row's link.
        var d = Object.prototype.hasOwnProperty.call(LINK_MARKS, r.Link) ? LINK_MARKS[r.Link] : null;
        if (c.linkD !== d) {
            c.linkD = d;
            c.linkMark.textContent = "";
            if (d) c.linkMark.appendChild(UI.strokeIcon(d, 17, 2));
        }
        setText(c.linkText, str(r.LinkText));
        var low = r.BatteryLow === true;
        c.batteryTile.hidden = r.HasBattery !== true;
        c.batteryTile.classList.toggle("low", low);
        var percent = typeof r.BatteryPercent === "number" ? String(r.BatteryPercent) : "-1";
        var charging = r.BatteryCharging === true ? "true" : "false";
        if (c.meter.getAttribute("data-percent") !== percent || c.meter.getAttribute("data-charging") !== charging
            || c.meter.getAttribute("data-low") !== String(low)) {
            c.meter.setAttribute("data-percent", percent);
            c.meter.setAttribute("data-charging", charging);
            c.meter.setAttribute("data-low", String(low));
            UI.refresh(c.meter);
        }
        setText(c.batteryText, str(r.BatteryText));
        c.batteryText.classList.toggle("low", low);
        setText(c.batterySpoken, str(r.BatterySpoken));
        c.batteryLow.hidden = !low;
    }

    // A TextBlock on a set line height (BlockLineHeight) is its lines times
    // the line height, rounded to the device pixel as a whole, a half to the
    // even one (FrameworkElement.cs 4456-4461 in dotnet/wpf 3cff265), a
    // hair over so that Chrome's 1/64 pixel units land on it. The card's
    // name is on lines of 29 (1027), its type and its notices on the small
    // text's 18.85 (92-96).
    function roundEven(x) {
        var r = Math.round(x);
        return Math.abs(x - Math.trunc(x)) === 0.5 && r % 2 !== 0 ? r - 1 : r;
    }

    // An element out of the layout has nothing to measure, so it waits
    // until it shows.
    function fitLines(el, lineHeight) {
        var px = window.devicePixelRatio || 1;
        var key = el.textContent + "|" + el.clientWidth + "|" + px;
        if (el.boxFit === key || !el.getClientRects().length) return;
        el.boxFit = key;
        el.style.height = "";
        var lines = Math.max(1, Math.round(el.getBoundingClientRect().height / lineHeight));
        el.style.height = (roundEven(lines * lineHeight * px) / px + 0.0001) + "px";
    }

    // WPF rounds an element's desired width the same way, its margins
    // included (FrameworkElement.cs 4330-4336 in dotnet/wpf 3cff265), and
    // in the Used By list that decides where the chips wrap: a chip's name
    // with the 6 before it (1271), the label with the 10 after it (1226)
    // and New Controller's words with the 11 at each side (185) each take
    // whole device pixels, as a row pill's name does with its 6 (428-429).
    // The marks' 13 squares round in devices.css (--dv-typemark).
    function fitWidth(el, extra, more) {
        var px = window.devicePixelRatio || 1;
        var key = el.textContent + "|" + px + "|" + (more || "");
        if (el.boxFitW === key || !el.getClientRects().length) return;
        el.boxFitW = key;
        el.style.width = "";
        var w = el.getBoundingClientRect().width;
        el.style.width = (roundEven((w + extra) * px) / px - extra + 0.0001) + "px";
    }

    function fitCard(m) {
        var c = m.ident, px = window.devicePixelRatio || 1;
        fitLines(c.heading, 29);
        fitLines(c.type, 18.85);
        c.notices.forEach(function (n) { if (!n.el.hidden) fitLines(n.el, 18.85); });
        fitWidth(c.chipsLabel, 10);
        m.chips.forEach(function (v) {
            // A chip in use sets its name in SemiBold.
            fitWidth(v.label, 6, v.checked);
        });
        if (!c.newItem.hidden) fitWidth(c.newWords, 22);
    }

    // -- The stage's picture (961-997) --

    // The picture is the device's own controller where PadForge has art
    // for it (StagePictures.ForDevice, StagePictures.cs 84-110), whose
    // folder and family the box sends as SelectedPictureArt. As
    // UpdateSelectedDevicePicture gives it (InputService.cs 4482-4518), it
    // is the still of the 3D model while the pad page shows the 3D view,
    // and the 2D art while it shows the 2D view or the model cannot be
    // drawn. The page draws it as Home draws a card's (pages/home.js,
    // pictureChoice and makePicture), and finds the box's files by the
    // folder's and the family's names in lowercase.
    //
    // It fades in when the stage goes from no picture to one (Appear.When,
    // 971; Controls/Appear.cs), and a picture made once since the page
    // loaded comes back at once, as PadForge keeps a still or a piece of
    // art once made (StagePictures.TryGetStill and Color): a picked device
    // whose picture is made takes the stage from the one before with no
    // fade, and one whose picture is still to be made leaves the stage
    // empty until it is.
    var noModel = {}, noLayout = {}, layouts = {};
    var made = new Set();

    // The 2D/3D choice of the pad page (pages/home.js, pictureMode).
    function pictureMode() {
        try { return localStorage.getItem("padforge.mode") === "2d" ? "2d" : "3d"; } catch (e) { return "3d"; }
    }

    function can3D() { return !!(window.BoxModel3D && BoxModel3D.supported()); }

    function pictureChoice(art) {
        if (!art || typeof art !== "object") return null;
        var layout = str(art.Folder).toLowerCase(), family = str(art.Family).toLowerCase();
        var has2D = !!layout && !noLayout[layout];
        var has3D = !!family && !noModel[family] && can3D();
        if (has3D && (pictureMode() !== "2d" || !has2D)) return { kind: "3d", key: family };
        if (has2D) return { kind: "2d", key: layout };
        return null;
    }

    // m.pic is the picture the box's art asks for, m.picShown the one on
    // the stage. They differ while a picture is being made.
    function drawPicture(m) {
        var choice = pictureChoice(m.vm.SelectedPictureArt);
        var id = choice ? choice.kind + "|" + choice.key : null;
        if (m.pic && m.pic.id === id) return;
        if (m.pic && m.pic !== m.picShown) dropPicture(m.pic);
        m.pic = null;
        if (!choice) {
            if (m.picShown) dropPicture(m.picShown);
            m.picShown = null;
            view.picture = null;
            return;
        }
        if (!made.has(id)) {
            if (m.picShown) dropPicture(m.picShown);
            m.picShown = null;
            view.picture = null;
        }
        m.pic = makePicture(m, choice, id);
    }

    function makePicture(m, choice, id) {
        var p = { id: id, el: S.h("div", "dv-picture-art"), img: null, art: null, drawing: null,
            observer: null, dropped: false, shown: false };
        // Hidden until it is drawn, so it never shows half made.
        p.el.style.visibility = "hidden";
        m.ident.room.appendChild(p.el);
        if (choice.kind === "3d") {
            p.img = S.h("img", "dv-still");
            p.img.alt = "";
            p.img.draggable = false;
            p.el.appendChild(p.img);
            BoxModel3D.still(choice.key, function (s) {
                if (p.dropped) return;
                p.img.src = s.url;
                var decoded = p.img.decode ? p.img.decode().catch(function () { }) : Promise.resolve();
                decoded.then(function () { if (!p.dropped) arrive(m, p); });
            }, function () {
                if (p.dropped) return;
                noModel[choice.key] = true;
                pictureFailed(m, p);
            });
        } else {
            p.el.classList.add("flat");
            p.art = S.h("div");
            p.el.appendChild(p.art);
            withLayout(choice.key, function (layout) {
                if (p.dropped) return;
                p.drawing = PadForgeLayoutView.draw(p.art, layout);
                fit2D(p);
                var waits = Array.prototype.map.call(p.art.querySelectorAll("img"), function (img) {
                    return img.decode ? img.decode().catch(function () { }) : null;
                });
                Promise.all(waits).then(function () { if (!p.dropped) arrive(m, p); });
            }, function () {
                if (p.dropped) return;
                noLayout[choice.key] = true;
                pictureFailed(m, p);
            });
            // The drawing takes the box's size, which it has only while the
            // card shows.
            p.observer = new ResizeObserver(function () { if (!p.dropped) fit2D(p); });
            p.observer.observe(p.el);
        }
        return p;
    }

    function withLayout(key, done, failed) {
        if (layouts[key]) { done(layouts[key]); return; }
        PadForgeLayoutView.fetchLayout(key, "", function (layout) { layouts[key] = layout; done(layout); }, failed);
    }

    function fit2D(p) {
        var w = p.el.clientWidth, hgt = p.el.clientHeight;
        if (!p.drawing || w <= 0 || hgt <= 0) return;
        PadForgeLayoutView.fit(p.art, p.drawing.layout, w, hgt);
    }

    // A model that cannot be drawn leaves the 2D art, and art that cannot
    // be had leaves no picture (UpdateSelectedDevicePicture, 4505-4517).
    function pictureFailed(m, p) {
        if (m.pic !== p) return;
        dropPicture(p);
        m.pic = null;
        if (mounted === m) drawPicture(m);
    }

    // Appear (Controls/Appear.cs 31-46): from no picture to one, the box
    // rises from clear to its own opacity over 200 ms on QuadraticEase's
    // ease out, cubic-bezier(1/3, 2/3, 2/3, 1). Not with motion reduced.
    function arrive(m, p) {
        if (m.pic !== p || p.shown) return;
        p.shown = true;
        var fade = view.picture === null;
        if (m.picShown && m.picShown !== p) dropPicture(m.picShown);
        m.picShown = p;
        p.el.style.visibility = "";
        view.picture = p.id;
        made.add(p.id);
        var room = m.ident.room;
        if (fade && room.isConnected && room.animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches)
            room.animate([{ opacity: 0 }], { duration: 200, easing: "cubic-bezier(0.3333, 0.6667, 0.6667, 1)" });
    }

    function dropPicture(p) {
        p.dropped = true;
        if (p.observer) p.observer.disconnect();
        if (p.el.parentNode) p.el.parentNode.removeChild(p.el);
    }

    function dropPictures(m) {
        if (m.pic) dropPicture(m.pic);
        if (m.picShown) dropPicture(m.picShown);
        m.pic = m.picShown = null;
    }

    // -- The model --

    function stopSubs(m) {
        m.subs.forEach(function (stop) { stop(); });
        m.subs = [];
        m.rowSubs.forEach(function (stops) { stops.forEach(function (stop) { stop(); }); });
        m.rowSubs = new Map();
        m.slotSubs.forEach(function (stop) { stop(); });
        m.slotSubs = [];
    }

    // Listens to each row and its badges, once.
    function hearRows(m) {
        var md = model(), keep = new Set();
        arr(m.vm.Devices).forEach(function (r) {
            if (!r || typeof r !== "object" || r.$id === undefined) return;
            keep.add(r.$id);
            var held = m.rowSubs.get(r.$id);
            if (held && held.row === r && held.badges === r.SlotBadges) return;
            if (held) held.forEach(function (stop) { stop(); });
            var stops = [md.on(r, "*", function (value, prop) {
                var v = m.rows.get(r.$id);
                if (prop === "SlotBadges") hearRows(m);
                // The selected device's card follows its row whether or not
                // a list shows the row.
                if (m.vm && r === m.vm.SelectedDevice) {
                    m.dirty.panel = true;
                    schedule(m);
                }
                if (v && v.row === r) {
                    m.dirtyRows.add(v);
                    schedule(m);
                }
            })];
            arr(r.SlotBadges).forEach(function (b) {
                if (!b || typeof b !== "object" || b.$id === undefined) return;
                stops.push(md.on(b, "*", function () {
                    var v = m.rows.get(r.$id);
                    if (!v || v.row !== r) return;
                    v.pillsKey = null;
                    m.dirtyRows.add(v);
                    schedule(m);
                }));
            });
            stops.row = r;
            stops.badges = r.SlotBadges;
            m.rowSubs.set(r.$id, stops);
        });
        m.rowSubs.forEach(function (stops, id) {
            if (keep.has(id)) return;
            stops.forEach(function (stop) { stop(); });
            m.rowSubs.delete(id);
        });
    }

    var LIST_PROPS = { MainView: 1, NotConnectedView: 1, HiddenView: 1 };
    // What the selected device's card reads from the view model.
    var PANEL_PROPS = { HasSelectedDevice: 1, SelectedDevice: 1, ShowSelectedKind: 1, SelectedPictureArt: 1,
        CanHidePicked: 1, CanShowPicked: 1, HeadTrackerStatus: 1, GameTelemetryStatus: 1, TwitchChatStatus: 1,
        ActiveSlotItems: 1, CanAddController: 1, $commands: 1 };

    function attach(m, root) {
        stopSubs(m);
        m.rows.forEach(function (v) { if (v.el.parentNode) v.el.parentNode.removeChild(v.el); });
        m.rows = new Map();
        m.groups.forEach(function (g) { if (g.el.parentNode) g.el.parentNode.removeChild(g.el); });
        m.groups = new Map();
        m.order = { main: [], nc: [], hidden: [] };
        m.where = new Map();
        m.sel = { main: new Set(), nc: new Set(), hidden: new Set() };
        m.picked = null;
        m.arm = null;
        m.release = null;
        m.chips.forEach(function (v) { if (v.wrap.parentNode) v.wrap.parentNode.removeChild(v.wrap); });
        m.chips = new Map();
        var vm = root && root.Devices && typeof root.Devices === "object" ? root.Devices : null;
        m.vm = vm;
        m.dirty = { vm: true, lists: true, pick: true, panel: true };
        if (vm) {
            m.subs.push(model().on(vm, "*", function (value, prop) {
                // The box's pick is newer than the one the page asked for.
                if (prop === "PickedDevices") m.picked = null;
                if (LIST_PROPS[prop]) m.dirty.lists = true;
                else if (prop === "PickedDevices" || prop === "SelectedDevice") m.dirty.pick = true;
                else if (prop === "Devices") hearRows(m);
                else if (prop === "CanAddController") m.dirty.useIt = true;
                else if (prop === "ActiveSlotItems") hearSlots(m);
                if (PANEL_PROPS[prop]) m.dirty.panel = true;
                m.dirty.vm = true;
                schedule(m);
            }));
            hearRows(m);
            hearSlots(m);
        }
        schedule(m);
    }

    // -- Mount --

    function mount(root) {
        var m = {
            root: root, undo: [], subs: [], rowSubs: new Map(), rows: new Map(), groups: new Map(),
            dirtyRows: new Set(), fit: new Set(), dirty: {}, frame: 0, vm: null,
            order: { main: [], nc: [], hidden: [] }, where: new Map(),
            sel: { main: new Set(), nc: new Set(), hidden: new Set() },
            keys: false, release: null, arm: null, picked: null, drag: null,
            drops: S.takesDeviceDrops === true,
            stacked: null, wide: null, searchWidth: null, restored: false,
            ident: null, chips: new Map(), slotSubs: [], pic: null, picShown: null
        };
        mounted = m;
        root.classList.add("dv-page");
        root.appendChild(headRow(m));
        m.filters = filterRow(m);
        m.filters.hidden = true;
        root.appendChild(m.filters);

        // BodyScroll (739-905): the list's scroller and the panel's, side
        // by side while the page is wide.
        m.body = S.h("div", "dv-body");
        m.body.hidden = true;
        m.listScroll = S.h("div", "dv-listscroll");
        m.card = listCard(m);
        m.listScroll.appendChild(m.card);
        m.panelScroll = S.h("div", "dv-panelscroll");
        var panel = S.h("div", "dv-panel");
        m.empty = S.h("div", "card-border dv-empty");
        m.empty.appendChild(S.h("div", "dv-small", W.Devices_EmptyHint));
        m.empty.hidden = true;
        panel.appendChild(m.empty);
        // SelectedPanel (905-906): the selected device's cards.
        m.selected = S.h("div", "dv-selected");
        m.selected.hidden = true;
        m.selected.appendChild(identityCard(m));
        panel.appendChild(m.selected);
        m.panelScroll.appendChild(panel);
        m.body.appendChild(m.listScroll);
        m.body.appendChild(m.panelScroll);
        root.appendChild(m.body);
        UI.upgrade(root);

        // The lists' presses, drags, keys and clicks.
        listen(m, m.card, "mousedown", function (e) { rowPress(m, e); });
        listen(m, m.card, "mousemove", function (e) { rowMove(m, e); });
        listen(m, m.card, "mouseout", function (e) { rowOut(m, e); });
        listen(m, m.card, "mouseup", function (e) { rowRelease(m, e); });
        listen(m, m.card, "dragstart", function (e) { rowDragStart(m, e); });
        listen(m, m.card, "click", function (e) { rowClick(m, e); });
        // A fold that opens shows rows whose pills had no layout to fit.
        listen(m, m.card, "toggle", function (e) {
            if (!e.detail || !e.detail.expanded) return;
            m.rows.forEach(function (v) { if (e.target.contains(v.el)) m.fit.add(v); });
            schedule(m);
        });
        m.undo.push(S.on("deviceDrops", function () {
            var drops = S.takesDeviceDrops === true;
            if (mounted !== m || drops === m.drops) return;
            m.drops = drops;
            drawDrops(m);
        }));
        listen(m, m.card, "keydown", function (e) { listKey(m, e); });
        listen(m, m.card, "focusin", function (e) {
            var rowEl = e.target.closest && e.target.closest(".dv-row");
            if (!rowEl || e.target !== rowEl || !rowEl.boxRowView.key) return;
            view.active[rowEl.boxRowView.key] = rowEl.boxRowView.row.InstanceGuid;
            drawTabStops(m);
        });

        // Whether a key was the input used last (KeyboardNavigation.cs
        // 832-847), for the search box's ring (EmberFocusVisual, App.xaml
        // 1537-1553), as pages/pad-formula.js reads it.
        var capture = { capture: true, passive: true };
        listen(m, document, "keydown", function (e) {
            m.keys = true;
            if (e.key === "Alt" && document.activeElement === m.search.input) m.search.input.classList.add("kb");
        }, capture);
        listen(m, document, "keyup", function () { m.keys = true; }, capture);
        ["pointerdown", "pointerup", "wheel"].forEach(function (type) {
            listen(m, document, type, function () { m.keys = false; }, capture);
        });

        [["list", m.listScroll], ["panel", m.panelScroll], ["body", m.body]].forEach(function (s) {
            listen(m, s[1], "scroll", function () { view.scroll[s[0]] = s[1].scrollTop; }, { passive: true });
        });

        var watch = new ResizeObserver(function () { if (mounted === m) measure(m); });
        [root, m.filters, m.show.el, m.conn.el, m.card].forEach(function (el) { watch.observe(el); });
        m.undo.push(function () { watch.disconnect(); });

        var md = model();
        if (md) m.undo.push(md.onGraph(function (r) { if (mounted === m) attach(m, r); }));
        measure(m);
    }

    function unmount() {
        var m = mounted;
        if (!m) return;
        mounted = null;
        if (m.frame) window.cancelAnimationFrame(m.frame);
        m.frame = 0;
        window.clearTimeout(m.search.timer);
        window.clearTimeout(m.search.caret);
        endCard(m);
        dropPictures(m);
        stopSubs(m);
        m.undo.forEach(function (undo) { undo(); });
        m.undo = [];
        m.root.classList.remove("dv-page", "dv-stacked");
        ["--dv-gutter-list", "--dv-gutter-panel", "--dv-gutter-body"].forEach(function (p) { m.root.style.removeProperty(p); });
        while (m.root.firstChild) m.root.removeChild(m.root.firstChild);
    }

    S.page("devices", {
        build: function (root) {
            root.style.setProperty("--dv-halo", HALO);
            if (!blank) {
                blank = new Image();
                blank.src = BLANK_GIF;
            }
        },
        show: function (root) {
            unmount();
            mount(root);
        },
        hide: function () {
            unmount();
        }
    });
})();
