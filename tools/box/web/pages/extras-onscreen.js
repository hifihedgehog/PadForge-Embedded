// The Extras page's Screen Overlay and Crosshair (PadForge's
// Views/ExtrasPage.xaml, ScreenOverlayTile and ScreenOverlayPage,
// CrosshairTile and CrosshairPage): their tiles under On Screen, and each
// page with its head and a card for each overlay and each crosshair. The box
// shows both on its own display (model/shims/BoxScreenOverlay.cs and
// BoxOverlays.cs), where PadForge shows them over the windows of its PC.
//
// On Windows a mouse moves and sizes an overlay. The box's display has none,
// so the Screen Overlay's page draws the display with every overlay on it. An
// overlay moves as it is dragged there, and its corner sizes it. Its card has
// its place and its size as numbers too.
//
// pages/extras.js holds the catalog both extras join and the parts every
// extra's page shares (BoxShell.extrasParts).
(function (window) {
    "use strict";

    var S = window.BoxShell, UI = window.BoxUI, Icons = window.BoxIcons, P = S.extrasParts;

    // PadForge's words (Strings.resx). Where PadForge's speak of the windows
    // of a PC or of its mouse, the box's own come with /words.js
    // (model/PlatformWords.cs).
    var W = BoxWords({
        Common_Browse: "Browse\u2026",
        Common_Pixels: "px",
        Common_Remove: "Remove",
        Dashboard_EnableScreenOverlay: "Enable Screen Overlay",
        Dashboard_ScreenOverlay: "Screen Overlay",
        Dashboard_ScreenOverlayAdd: "Add Overlay",
        Dashboard_ScreenOverlayChoose: "Choose What It Shows\u2026",
        Dashboard_ScreenOverlayDescription: "A picture, a timer, the time or a lightbar\u2019s color above other " +
            "windows, with no keyboard screen needed.",
        Dashboard_TouchpadOverlayOpacity: "Opacity",
        Dashboard_TouchpadOverlayResetPosition: "Reset Position",
        Extras_PlaceOnScreen: "Place on Screen",
        Extras_ScreenOverlay_Footer: "While another program is in front, clicks pass through the overlay. While " +
            "PadForge is in front, drag it with the right mouse button and size it from its corner. A macro can " +
            "show or hide an overlay by its number.",
        Extras_ScreenOverlay_Shows: "Shows",
        Extras_Tile_Crosshair: "Your own crosshair over a game.",
        Extras_Tile_ScreenOverlay: "A picture, timer or clock above other windows.",
        Extras_Crosshair_Add: "Add Crosshair",
        Extras_Crosshair_CenterDot: "Center Dot",
        Extras_Crosshair_Color: "Color",
        Extras_Crosshair_Description: "Crosshairs over other windows, centered on a display: a cross, a circle, a " +
            "dot or a picture of your own.",
        Extras_Crosshair_DotSize: "Size",
        Extras_Crosshair_Footer: "Crosshairs show over windowed and borderless games, and clicks pass through " +
            "them. A game in exclusive full screen hides them, so run it windowed or borderless. A macro can show " +
            "or hide a crosshair by its number.",
        Extras_Crosshair_Gap: "Gap",
        Extras_Crosshair_Height: "Height",
        Extras_Crosshair_KeepProportions: "Keep Proportions",
        Extras_Crosshair_KeepProportionsHint: "Off, the picture stretches to the width and the height.",
        Extras_Crosshair_Length: "Arm Length",
        Extras_Crosshair_Offset: "Offset From Center",
        Extras_Crosshair_OffsetX: "Horizontal Offset",
        Extras_Crosshair_OffsetY: "Vertical Offset",
        Extras_Crosshair_Outline: "Outline",
        Extras_Crosshair_OutlineColor: "Outline Color",
        Extras_Crosshair_OutlineWidth: "Outline Width",
        Extras_Crosshair_OwnSize: "Picture\u2019s Own Size",
        Extras_Crosshair_PickColor: "Show or hide the color picker",
        Extras_Crosshair_Picture: "Picture",
        Extras_Crosshair_PictureFilter: "Pictures (*.png, *.gif, *.bmp, *.ico, *.tif, *.jpg, *.webp)|" +
            "*.png;*.gif;*.bmp;*.ico;*.tif;*.tiff;*.jpg;*.jpeg;*.webp|All Files (*.*)|*.*",
        Extras_Crosshair_PictureSize: "Size",
        Extras_Crosshair_Preview: "Preview",
        Extras_Crosshair_Radius: "Radius",
        Extras_Crosshair_Rotation: "Rotation",
        Extras_Crosshair_Show: "Show Crosshair",
        Extras_Crosshair_Sides: "Sides",
        Extras_Crosshair_SidesHint: "At 64 the ring is round.",
        Extras_Crosshair_SmoothEdges: "Smooth Edges",
        Extras_Crosshair_SmoothEdgesHint: "Off, every edge lands on whole pixels and stays sharp.",
        Extras_Crosshair_Style: "Style",
        Extras_Crosshair_Thickness: "Thickness",
        Extras_Crosshair_Title: "Crosshair",
        Extras_Crosshair_TShape: "T Shape",
        Extras_Crosshair_TShapeHint: "No top arm.",
        Extras_Crosshair_Width: "Width",
        Box_Overlays_NoDisplay: "PadForge is not on a display now, so no overlay shows.",
        Box_Display_Own: "This device\u2019s own display",
        Pad_ConstantForce_X: "X",
        Pad_ConstantForce_Y: "Y",
        Pad_Lighting_HexTooltip: "Enter a six-digit hex color (RRGGBB or #RRGGBB) and press Enter or click away to apply.",
        Pad_Lighting_ScreenDisplay: "Display",
        Pad_ResetSection_Format: "Reset {0}",
        ResetLabel_PositionX: "Screen Position X",
        ResetLabel_PositionY: "Screen Position Y"
    });

    function str(v) { return typeof v === "string" ? v : ""; }
    function list(v) { return Array.isArray(v) ? v.filter(Boolean) : []; }

    // ScreenOverlayTile and CrosshairTile. Tv24 stands in for MDL2's E7F4,
    // TVMonitor, and MyLocation20 for E81D, a ring with four ticks. The On
    // Screen group stands before With Other Programs, and both extras stand
    // before the Magnifier in it, so they go in before whichever of the two
    // comes first. Home's tiles follow the same list.
    var catalog = S.extrasCatalog, at = 0;
    while (at < catalog.length && catalog[at].group !== "Programs" && catalog[at].key !== "Magnifier") at++;
    catalog.splice(at, 0, {
        key: "ScreenOverlay", group: "Screen", symbol: "Tv24", title: W.Dashboard_ScreenOverlay,
        line: W.Extras_Tile_ScreenOverlay, switchLabel: W.Dashboard_ScreenOverlay, on: "ScreenOverlaysAnyEnabled",
        page: screenOverlayPage
    }, {
        key: "Crosshair", group: "Screen", symbol: "MyLocation20", title: W.Extras_Crosshair_Title,
        line: W.Extras_Tile_Crosshair, switchLabel: W.Extras_Crosshair_Title, on: "CrosshairsAnyEnabled",
        page: crosshairPage
    });

    // -- What both pages share --

    // The page's section: the crumb, then the head, whose switch both leave
    // out, since each overlay and each crosshair has its own. The button that
    // adds one stands in its place, live while another fits. The cards go
    // into o.cards, one for each entry of the list, and the note under them.
    // o: { line, add, addCommand, canAdd, items, card, note, over }: over is
    // what stands between the head and the cards.
    function listPage(m, x, o) {
        var page = S.h("section", "ex-extra-page"), vm = m.vm;
        page.setAttribute("data-key", x.key);
        page.appendChild(P.crumb(m, x.title));
        var head = S.h("div", "ex-page-head"), lead = S.h("div", "ex-page-lead"), titles = S.h("div", "ex-page-titles");
        lead.appendChild(P.badge(m, x));
        titles.appendChild(S.h("h1", "ex-title", x.title));
        titles.appendChild(S.h("div", "ex-line", o.line));
        lead.appendChild(titles);
        head.appendChild(lead);
        var add = S.h("button", "ui-button ex-button ex-os-add");
        add.type = "button";
        add.appendChild(Icons.shape(Icons.LINES.plus, 14, { stroke: 2, cls: "line-shape" }));
        add.appendChild(S.h("span", null, o.add));
        m.kit.commandButton(m.src, add, vm, o.addCommand);
        function canAdd() { add.setEnabled(vm[o.canAdd] === true); }
        m.src.watch(vm, o.canAdd, canAdd);
        canAdd();
        head.appendChild(add);
        page.appendChild(head);
        if (o.over) page.appendChild(o.over);
        // Every setting raises the whole list, so a card is made anew only
        // when its entry is. A card whose entry left takes its bindings along.
        var cards = S.h("div", "ex-os-cards"), made = {};
        page.appendChild(cards);
        function listed() {
            var items = list(vm[o.items]), keep = {};
            items.forEach(function (item) { keep[item.$id] = true; });
            Object.keys(made).forEach(function (id) {
                if (keep[id]) return;
                made[id].src.close();
                cards.removeChild(made[id].card);
                delete made[id];
            });
            items.forEach(function (item, i) {
                var c = made[item.$id];
                if (!c) {
                    var own = Object.create(m);
                    own.src = new m.kit.Source();
                    own.vm = item;
                    c = made[item.$id] = { src: own.src, card: o.card(own, item) };
                    if (UI && UI.upgrade) UI.upgrade(c.card);
                }
                if (cards.children[i] !== c.card) cards.insertBefore(c.card, cards.children[i] || null);
            });
        }
        m.src.watch(vm, o.items, listed);
        m.src.offs.push(function () { Object.keys(made).forEach(function (id) { made[id].src.close(); }); });
        listed();
        page.appendChild(S.h("div", "ex-small ex-note", o.note));
        tellOpen(m, page, x.key);
        return page;
    }

    // A card's head: the title, the status after it, and at its end Remove,
    // there while there are several, and Reset All. resets: what Reset All
    // runs, a command of the entry's.
    function cardHead(m, item, resets) {
        var kit = m.kit, head = S.h("div", "ex-card-head");
        var titles = S.h("div", "ex-os-titles"), title = S.h("h2", "ex-card-title"), status = S.h("span", "ex-os-status");
        status.setAttribute("aria-live", "polite");
        titles.appendChild(title);
        titles.appendChild(status);
        head.appendChild(titles);
        var actions = S.h("div", "ex-os-actions");
        var remove = S.h("button", "ui-button quiet-reset reset-all", W.Common_Remove);
        remove.type = "button";
        kit.commandButton(m.src, remove, item, "RemoveCommand");
        actions.appendChild(remove);
        var all = kit.resetAllButton(m.src, item, resets);
        actions.appendChild(all);
        head.appendChild(actions);
        function said() {
            title.textContent = str(item.Title);
            status.textContent = str(item.Status);
            remove.hidden = item.OneOfSeveral !== true;
            all.setTip(W.Pad_ResetSection_Format.replace("{0}", function () { return str(item.Title); }));
        }
        m.src.watch(item, ["Title", "Status", "OneOfSeveral"], said);
        said();
        return head;
    }

    // While one of the two pages is open, the box's display shows what the
    // page sets: each overlay its outline, and a crosshair without a PC's
    // picture under it. The box hears it every few seconds, so it stops by
    // itself once a browser goes without a word.
    var AGAIN_MS = 5000;
    function tellOpen(m, page, key) {
        var M = window.padforge.model, root = M.root(), told = false;
        function tell(again) {
            var open = !page.hidden && !m.root.hidden && !document.hidden;
            if (open ? told && !again : !told) return;
            told = open;
            if (m.src.has(root, "OverlayPageOpen")) M.invoke(root, "OverlayPageOpen", { key: key, open: open, page: S.ownName });
        }
        function changed() { tell(false); }
        var seen = new MutationObserver(changed);
        seen.observe(page, { attributes: true, attributeFilter: ["hidden"] });
        seen.observe(m.root, { attributes: true, attributeFilter: ["hidden"] });
        m.src.offs.push(function () { seen.disconnect(); });
        m.src.listen(document, "visibilitychange", changed);
        m.src.every(AGAIN_MS, function () { tell(true); });
    }

    function showWhile(m, part, prop) {
        function shown() { part.hidden = m.vm[prop] !== true; }
        m.src.watch(m.vm, prop, shown);
        shown();
        return part;
    }

    // A row's switch and its reset.
    function switchRow(m, prop, label) {
        var r = P.row(m, label);
        return r.add(m.kit.switchCheck(m.src, m.vm, prop, label), P.reset(m, prop, label));
    }

    // A number on a slider at most 240 wide, the number typed in place, its
    // unit and its reset. o: { min, max, small, large, unit, tip, own }: own
    // is the member of the box when it is not the slider's.
    function sliderRow(m, prop, label, o) {
        var r = P.row(m, label, o.tip), kit = m.kit;
        var whole = o.whole !== false;
        var slider = kit.uiSlider(m.src, m.vm, prop, {
            min: o.min, max: o.max, tick: whole ? 1 : undefined, snap: whole, small: o.small || 1, large: o.large, int: whole,
            label: label, tip: o.tip, cls: "ex-os-slider"
        });
        var edit = numberBox(m, m.src, m.vm, o.own || prop, label, o.tip);
        return rowOf(r, [slider, edit, o.unit ? kit.unit(o.unit) : null, P.reset(m, o.own || prop, label)]);
    }

    // DzValueEdit at 12: a whole number typed in place.
    function numberBox(m, src, obj, prop, label, tip) {
        return m.kit.valueEdit(src, obj, prop, { int: true, label: label, tip: tip, box: "dz-value-edit", cls: "ex-os-edit" });
    }

    // Puts the parts in a row that can rest: its label in the disabled color
    // and every part of it that takes input disabled.
    function rowOf(r, parts) {
        r.add.apply(r, parts);
        r.setEnabled = function (on) {
            r.querySelector(".ex-label").classList.toggle("disabled", !on);
            parts.forEach(function (p) { if (p && p.setEnabled) p.setEnabled(on); });
        };
        return r;
    }

    // Two numbers on one row, as Offset From Center has them: X and Y before
    // their boxes.
    function letter(words, second) { return S.h("span", "ex-os-letter" + (second ? " ex-os-second" : ""), words); }

    // -- Screen Overlay --

    // ScreenOverlayPage, with the display's picture over the cards.
    function screenOverlayPage(m, x) {
        var stage = window.padforge.model.root().OverlayStage;
        return listPage(m, x, {
            line: W.Dashboard_ScreenOverlayDescription, add: W.Dashboard_ScreenOverlayAdd, addCommand: "AddScreenOverlayCommand",
            canAdd: "CanAddScreenOverlay", items: "ScreenOverlays", note: W.Extras_ScreenOverlay_Footer,
            over: stage ? displayMap(m, stage) : null,
            card: function (own, item) { return screenOverlayCard(own, item, stage); }
        });
    }

    // An overlay's card: its switch, what it shows with the button that opens
    // Choose What It Shows, its opacity, its place with Reset Position, and
    // its size, which PadForge leaves to the mouse.
    function screenOverlayCard(m, item, stage) {
        var kit = m.kit, card = S.h("div", "card-border ex-extra-card");
        card.appendChild(cardHead(m, item, m.src.has(item, "ResetAllAndSize") ? "ResetAllAndSize" : "ResetAllCommand"));
        var on = P.row(m, W.Dashboard_EnableScreenOverlay);
        on.add(kit.switchCheck(m.src, item, "Enabled", W.Dashboard_EnableScreenOverlay),
            kit.settingReset(m.src, item, "ResetEnabledCommand", W.Dashboard_EnableScreenOverlay));
        card.appendChild(on);
        // The button goes under the words where the row has no room for it.
        var shows = P.row(m, W.Extras_ScreenOverlay_Shows), what = S.h("span", "ex-os-shows"), choice = S.h("div", "ex-os-place");
        choice.appendChild(what);
        choice.appendChild(pressButton(m, W.Dashboard_ScreenOverlayChoose, item, "ChooseCommand", true));
        card.appendChild(shows.add(choice));
        function shown() { what.textContent = str(item.ShowsText); }
        m.src.watch(item, "ShowsText", shown);
        shown();
        var opacity = P.row(m, W.Dashboard_TouchpadOverlayOpacity);
        opacity.add(kit.uiSlider(m.src, item, "Opacity",
            { min: 0, max: 1, small: 0.05, large: 0.1, label: W.Dashboard_TouchpadOverlayOpacity, cls: "ex-os-slider" }),
        numberBox(m, m.src, item, "OpacityPercent", W.Dashboard_TouchpadOverlayOpacity), kit.unit("%"),
        kit.settingReset(m.src, item, "ResetOpacityCommand", W.Dashboard_TouchpadOverlayOpacity));
        card.appendChild(opacity);
        var place = P.row(m, W.Extras_PlaceOnScreen), back = pressButton(m, W.Dashboard_TouchpadOverlayResetPosition, item, "ResetPositionCommand", true);
        if (!stage) {
            back.classList.remove("ex-os-after");
            card.appendChild(place.add(back));
            return card;
        }
        // The boxes bind the place the overlay stands at. What is typed goes
        // to the box as the whole place, which holds it on the display.
        var spot = spotOf(m, item, stage), here = Object.create(m.src);
        here.watch = function (obj, prop, fn) { spot.heard.push(function () { fn(spot.at[prop]); }); };
        here.set = function (obj, prop, v) {
            var to = { Left: spot.at.Left, Top: spot.at.Top, Width: spot.at.Width, Height: spot.at.Height };
            to[prop] = v;
            spot.send(to);
        };
        here.settle = function () { m.src.settle(stage, "Spots", function () { spot.tell(); }); };
        function box(prop, label) { return numberBox(m, here, spot.at, prop, label); }
        // The button goes under the boxes where the row has no room for it.
        var parts = S.h("div", "ex-os-place");
        [letter(W.Pad_ConstantForce_X), box("Left", W.ResetLabel_PositionX), letter(W.Pad_ConstantForce_Y, true),
            box("Top", W.ResetLabel_PositionY), kit.unit(W.Common_Pixels), back].forEach(function (part) { parts.appendChild(part); });
        card.appendChild(place.add(parts));
        var size = P.row(m, W.Extras_Crosshair_PictureSize);
        size.classList.add("ex-os-size");
        size.add(box("Width", W.Extras_Crosshair_Width), S.h("span", "ex-os-times", "\u00d7"), box("Height", W.Extras_Crosshair_Height),
            kit.unit(W.Common_Pixels), kit.settingReset(m.src, item, "ResetSize", W.Extras_Crosshair_PictureSize));
        card.appendChild(size);
        return card;
    }

    // ExtraButton, 12 after the part before it.
    function pressButton(m, words, obj, command, after) {
        var b = S.h("button", "ui-button ex-button" + (after ? " ex-os-after" : ""), words);
        b.type = "button";
        return m.kit.commandButton(m.src, b, obj, command);
    }

    // Where an overlay stands: OverlayStage.Spots' entry of its number, and
    // those that follow it. send puts it somewhere else. While it is held by
    // the pointer or moved by the keys, the box's place waits.
    function spotOf(m, item, stage) {
        var s = { at: { $id: "spot", Left: 0, Top: 0, Width: 0, Height: 0 }, heard: [], held: false, keyed: false };
        s.read = function () {
            var now = list(stage.Spots).filter(function (o) { return o.Number === item.Number; })[0];
            if (now) ["Left", "Top", "Width", "Height"].forEach(function (p) { s.at[p] = now[p]; });
        };
        s.tell = function () {
            s.read();
            s.heard.forEach(function (fn) { fn(); });
        };
        s.send = function (to) {
            m.src.invoke(item, "PlaceOnDisplay", { left: to.Left, top: to.Top, width: to.Width, height: to.Height });
        };
        m.src.watch(stage, "Spots", function () { if (!s.held && !s.keyed) s.tell(); });
        s.read();
        return s;
    }

    // The display's picture, in its own shape: each overlay at its place with
    // its number and what it shows, faint while it is off. A drag moves one,
    // and a drag at its corner sizes it. The arrow keys move the one with the
    // focus by a pixel, and by ten with Shift. It keeps its left on the left
    // in every language, as the display does.
    function displayMap(m, stage) {
        var vm = m.vm, card = S.h("div", "card-border ex-extra-card ex-os-map-card");
        var head = S.h("div", "ex-card-head"), title = S.h("h2", "ex-card-title", W.Pad_Lighting_ScreenDisplay);
        var size = S.h("span", "ex-os-status");
        size.dir = "ltr";
        var titles = S.h("div", "ex-os-titles");
        titles.appendChild(title);
        titles.appendChild(size);
        head.appendChild(titles);
        card.appendChild(head);
        var none = S.h("div", "ex-small ex-os-none", W.Box_Overlays_NoDisplay);
        card.appendChild(none);
        var map = S.h("div", "ex-os-map"), made = {};
        map.setAttribute("role", "group");
        map.setAttribute("aria-label", W.Pad_Lighting_ScreenDisplay);
        card.appendChild(map);
        function sized() {
            map.style.aspectRatio = stage.Width + " / " + stage.Height;
            size.textContent = stage.Width + " \u00d7 " + stage.Height;
            none.hidden = stage.HasDisplay === true;
            Object.keys(made).forEach(function (id) { made[id].draw(); });
        }
        function listed() {
            var items = list(vm.ScreenOverlays), keep = {};
            items.forEach(function (item) { keep[item.$id] = true; });
            Object.keys(made).forEach(function (id) {
                if (keep[id]) return;
                made[id].src.close();
                map.removeChild(made[id].box);
                delete made[id];
            });
            items.forEach(function (item) {
                if (made[item.$id]) return;
                var own = Object.create(m);
                own.src = new m.kit.Source();
                made[item.$id] = mapBox(own, item, stage, map);
                map.appendChild(made[item.$id].box);
            });
        }
        m.src.watch(stage, ["Width", "Height", "HasDisplay"], sized);
        m.src.watch(vm, "ScreenOverlays", listed);
        m.src.offs.push(function () { Object.keys(made).forEach(function (id) { made[id].src.close(); }); });
        listed();
        sized();
        return card;
    }

    // ScreenOverlayItem.MinWidth and MinHeight, the least PadForge's window
    // sizes to. The box holds an overlay to them too.
    var LEAST_WIDE = 80, LEAST_HIGH = 60;
    // A drag sends the place ten times a second at the most, and the last one
    // as it ends.
    var DRAG_MS = 100;

    function mapBox(m, item, stage, map) {
        var box = S.h("div", "ex-os-spot"), number = S.h("span", "ex-os-spot-number", String(item.Number));
        var what = S.h("span", "ex-os-spot-shows"), corner = S.h("span", "ex-os-corner");
        box.tabIndex = 0;
        box.setAttribute("role", "group");
        corner.setAttribute("aria-hidden", "true");
        box.appendChild(number);
        box.appendChild(what);
        box.appendChild(corner);
        var spot = spotOf(m, item, stage), at = spot.at;
        function share(v, of) { return 100 * v / of + "%"; }
        function draw() {
            box.style.left = share(at.Left, stage.Width);
            box.style.top = share(at.Top, stage.Height);
            box.style.width = share(at.Width, stage.Width);
            box.style.height = share(at.Height, stage.Height);
        }
        spot.heard.push(draw);
        draw();
        function said() {
            what.textContent = str(item.ShowsText);
            box.classList.toggle("on", item.Enabled === true);
            box.setAttribute("aria-label", str(item.Title) + ", " + str(item.ShowsText));
        }
        m.src.watch(item, ["Title", "ShowsText", "Enabled"], said);
        said();

        function within(v, most) { return Math.min(Math.max(0, Math.round(v)), Math.max(0, most)); }
        function moved(left, top) {
            at.Left = within(left, stage.Width - at.Width);
            at.Top = within(top, stage.Height - at.Height);
        }
        // How long ago the last place went, and the one that waits.
        var sent = 0, waits = false;
        function send() {
            sent = Date.now();
            spot.send(at);
        }
        function soon() {
            if (waits) return;
            var left = sent + DRAG_MS - Date.now();
            if (left <= 0) {
                send();
                return;
            }
            waits = true;
            m.src.later(left, function () {
                waits = false;
                if (spot.held) send();
            });
        }
        var from = null;
        box.addEventListener("pointerdown", function (e) {
            if (e.button !== 0 || from) return;
            from = { id: e.pointerId, x: e.clientX, y: e.clientY, sizes: e.target === corner, scale: stage.Width / (map.clientWidth || 1),
                left: at.Left, top: at.Top, width: at.Width, height: at.Height };
            spot.held = true;
            box.setPointerCapture(e.pointerId);
            box.classList.add("held");
            box.focus({ preventScroll: true });
            e.preventDefault();
        });
        box.addEventListener("pointermove", function (e) {
            if (!from || e.pointerId !== from.id) return;
            var x = (e.clientX - from.x) * from.scale, y = (e.clientY - from.y) * from.scale;
            if (!from.moves && Math.abs(e.clientX - from.x) + Math.abs(e.clientY - from.y) < 3) return;
            from.moves = true;
            if (from.sizes) {
                at.Width = Math.max(Math.min(LEAST_WIDE, stage.Width), Math.min(Math.round(from.width + x), stage.Width - at.Left));
                at.Height = Math.max(Math.min(LEAST_HIGH, stage.Height), Math.min(Math.round(from.height + y), stage.Height - at.Top));
            } else moved(from.left + x, from.top + y);
            draw();
            soon();
        });
        function ended(e) {
            if (!from || e.pointerId !== from.id) return;
            var moves = from.moves;
            from = null;
            spot.held = false;
            box.classList.remove("held");
            if (moves) send();
            m.src.settle(stage, "Spots", function () { if (!spot.held && !spot.keyed) spot.tell(); });
        }
        box.addEventListener("lostpointercapture", ended);
        var keys = [];   // whose latest settle alone acts
        box.addEventListener("keydown", function (e) {
            var step = e.shiftKey ? 10 : 1;
            var way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
            if (!way || e.altKey || e.ctrlKey || e.metaKey || from) return;
            e.preventDefault();
            moved(at.Left + way[0] * step, at.Top + way[1] * step);
            draw();
            // Each press of a held key steps from the place of the one before
            // it, which the box has not answered yet.
            spot.keyed = true;
            m.src.settle(stage, "Spots", function () {
                spot.keyed = false;
                if (!spot.held) spot.tell();
            }, keys);
            spot.send(at);
        });
        return { src: m.src, box: box, draw: draw };
    }

    // -- Crosshair --

    // CrosshairPage.
    function crosshairPage(m, x) {
        var stage = window.padforge.model.root().OverlayStage, over = null;
        if (stage) {
            over = S.h("div", "ex-small ex-os-none ex-os-over", W.Box_Overlays_NoDisplay);
            var there = function () { over.hidden = stage.HasDisplay === true; };
            m.src.watch(stage, "HasDisplay", there);
            there();
        }
        return listPage(m, x, {
            line: W.Extras_Crosshair_Description, add: W.Extras_Crosshair_Add, addCommand: "AddCrosshairCommand",
            canAdd: "CanAddCrosshair", items: "Crosshairs", note: W.Extras_Crosshair_Footer, over: over, card: crosshairCard
        });
    }

    // A crosshair's card, its rows in PadForge's order. The rows of one style
    // are there while the crosshair has it.
    function crosshairCard(m, item) {
        var kit = m.kit, card = S.h("div", "card-border ex-extra-card"), px = W.Common_Pixels;
        function put(row, prop) {
            if (prop) showWhile(m, row, prop);
            card.appendChild(row);
            return row;
        }
        function note(words, prop) { return put(S.h("div", "ex-small ex-os-note", words), prop); }
        card.appendChild(cardHead(m, item, "ResetAllCommand"));
        put(switchRow(m, "Enabled", W.Extras_Crosshair_Show));
        put(previewRow(m, item));
        var style = P.row(m, W.Extras_Crosshair_Style);
        var styles = kit.comboBox(m.src, item, "StyleIndex", list(item.StyleNames).map(function (n) { return { text: n }; }),
            { label: W.Extras_Crosshair_Style, byIndex: true });
        put(style.add(kit.fillsSlot(styles, 300), P.reset(m, "StyleIndex", W.Extras_Crosshair_Style)));
        // PadForge lists the displays here. The box has one of its own.
        put(P.row(m, W.Pad_Lighting_ScreenDisplay).add(S.h("span", "ex-os-shows", W.Box_Display_Own)));
        put(P.row(m, W.Extras_Crosshair_Offset).add(
            letter(W.Pad_ConstantForce_X), numberBox(m, m.src, item, "OffsetX", W.Extras_Crosshair_OffsetX),
            letter(W.Pad_ConstantForce_Y, true), numberBox(m, m.src, item, "OffsetY", W.Extras_Crosshair_OffsetY),
            kit.unit(px), P.reset(m, "OffsetX", W.Extras_Crosshair_Offset)));

        put(sliderRow(m, "Length", W.Extras_Crosshair_Length, { min: 0, max: 200, large: 10, unit: px }), "IsCross");
        put(sliderRow(m, "Radius", W.Extras_Crosshair_Radius, { min: 2, max: 400, large: 10, unit: px }), "IsCircle");
        put(sliderRow(m, "Sides", W.Extras_Crosshair_Sides, { min: 3, max: 64, large: 4, tip: W.Extras_Crosshair_SidesHint }), "IsCircle");
        put(sliderRow(m, "Thickness", W.Extras_Crosshair_Thickness, { min: 1, max: 40, large: 4, unit: px }), "HasThickness");
        put(sliderRow(m, "Gap", W.Extras_Crosshair_Gap, { min: -20, max: 200, large: 10, unit: px }), "IsCross");
        put(switchRow(m, "CenterDot", W.Extras_Crosshair_CenterDot), "HasThickness");
        put(switchRow(m, "TShape", W.Extras_Crosshair_TShape), "IsCross");
        note(W.Extras_Crosshair_TShapeHint, "IsCross");
        put(sliderRow(m, "DotSize", W.Extras_Crosshair_DotSize, { min: 1, max: 100, large: 5, unit: px }), "IsDot");

        put(pictureRow(m, item), "IsImage");
        var size = P.row(m, W.Extras_Crosshair_PictureSize);
        size.classList.add("ex-os-size");
        put(size.add(
            numberBox(m, m.src, item, "ImageWidth", W.Extras_Crosshair_Width), S.h("span", "ex-os-times", "\u00d7"),
            numberBox(m, m.src, item, "ImageHeight", W.Extras_Crosshair_Height), kit.unit(px),
            pressButton(m, W.Extras_Crosshair_OwnSize, item, "OwnSizeCommand", true),
            P.reset(m, "ImageWidth", W.Extras_Crosshair_PictureSize)), "IsImage");
        put(switchRow(m, "KeepProportions", W.Extras_Crosshair_KeepProportions), "IsImage");
        note(W.Extras_Crosshair_KeepProportionsHint, "IsImage");

        var color = put(colorRow(m, ["ColorR", "ColorG", "ColorB"], "ColorHex", W.Extras_Crosshair_Color), "IsDrawn");
        card.appendChild(color.picker);
        put(sliderRow(m, "Opacity", W.Dashboard_TouchpadOverlayOpacity,
            { min: 0, max: 1, small: 0.05, large: 0.1, unit: "%", whole: false, own: "OpacityPercent" }));
        put(switchRow(m, "Outline", W.Extras_Crosshair_Outline), "IsDrawn");
        var wide = put(sliderRow(m, "OutlineThickness", W.Extras_Crosshair_OutlineWidth, { min: 1, max: 10, large: 2, unit: px }), "IsDrawn");
        var line = put(colorRow(m, ["OutlineR", "OutlineG", "OutlineB"], "OutlineHex", W.Extras_Crosshair_OutlineColor), "IsDrawn");
        card.appendChild(line.picker);
        function outlined() {
            [wide, line].forEach(function (r) { r.setEnabled(item.Outline === true); });
        }
        m.src.watch(item, "Outline", outlined);
        outlined();
        put(sliderRow(m, "Rotation", W.Extras_Crosshair_Rotation, { min: 0, max: 359, large: 15, unit: "\u00b0" }));
        put(switchRow(m, "SmoothEdges", W.Extras_Crosshair_SmoothEdges));
        note(W.Extras_Crosshair_SmoothEdgesHint);
        // A picture has no color, so the pickers go with their rows.
        m.src.watch(item, "IsDrawn", function () {
            if (item.IsDrawn !== true) [color, line].forEach(function (r) { r.open(false); });
        });
        return card;
    }

    // The preview: PadForge's drawing of the crosshair at its size in the
    // display's pixels, smaller only when it is larger than the field. The
    // box draws it (CrosshairPreview) and Look is its address. Without smooth
    // edges every pixel stays square.
    function previewRow(m, item) {
        var r = P.row(m, W.Extras_Crosshair_Preview), well = S.h("div", "ex-os-well"), look = S.h("img", "ex-os-look");
        look.alt = W.Extras_Crosshair_Preview;
        look.draggable = false;
        well.appendChild(look);
        function drawn() {
            var url = str(item.Look);
            look.hidden = !url;
            look.classList.toggle("ex-os-sharp", item.SmoothEdges !== true);
            if (url && look.getAttribute("src") !== url) look.src = url;
        }
        m.src.watch(item, ["Look", "SmoothEdges"], drawn);
        drawn();
        return r.add(well);
    }

    // The picture's name, its whole path in the tooltip, and Browse, which
    // opens the computer's own file picker. The box keeps the file that was
    // picked.
    function pictureRow(m, item) {
        var r = P.row(m, W.Extras_Crosshair_Picture), name = S.h("span", "ex-os-file"), posting = false;
        function named() {
            name.textContent = str(item.ImageName);
            name.title = str(item.ImagePath);
        }
        m.src.watch(item, ["ImageName", "ImagePath"], named);
        named();
        var browse = S.h("button", "ui-button ex-button ex-os-after", W.Common_Browse);
        browse.type = "button";
        browse.setAttribute("aria-description", W.Extras_Crosshair_Picture);
        browse.addEventListener("click", function () {
            var files = window.BoxBlissBox;
            if (posting || !files) return;
            files.pickFile(W.Extras_Crosshair_PictureFilter, false, function (picked) {
                if (!picked.length) return;
                posting = true;
                files.postFiles(picked, W.Extras_Crosshair_Picture).then(function (tokens) {
                    posting = false;
                    if (tokens.length) m.src.invoke(item, "CrosshairPicture_Click", { tokens: tokens });
                });
            });
        });
        return r.add(name, browse, P.reset(m, "ImagePath", W.Extras_Crosshair_Picture));
    }

    // A color: a button in that color that shows and hides the picker under
    // the row, the color as RRGGBB, and its reset.
    function colorRow(m, parts, hexProp, label) {
        var r = P.row(m, label), kit = m.kit;
        var swatch = S.h("button", "ui-button ex-os-swatch"), chip = S.h("span", "ex-os-chip");
        swatch.type = "button";
        swatch.title = W.Extras_Crosshair_PickColor;
        swatch.setAttribute("aria-label", label);
        chip.setAttribute("aria-hidden", "true");
        swatch.appendChild(chip);
        function painted() {
            chip.style.backgroundColor = "rgb(" + parts.map(function (p) { return kit.toByte(m.vm[p]); }).join(", ") + ")";
        }
        m.src.watch(m.vm, parts, painted);
        painted();
        var picker = kit.colorPicker(m.src, m.vm, parts);
        picker.classList.add("ex-os-picker");
        r.open = function (on) {
            picker.hidden = !on;
            swatch.setAttribute("aria-pressed", on ? "true" : "false");
        };
        swatch.addEventListener("click", function () { r.open(picker.hidden); });
        swatch.setEnabled = function (on) { swatch.disabled = !on; };
        r.open(false);
        var hex = kit.textEdit(m.src, m.vm, hexProp, { cls: "dz-value-edit ex-os-edit ex-os-hex", number: true, label: label, tip: W.Pad_Lighting_HexTooltip });
        hex.addEventListener("keydown", function (e) { if (e.key === "Enter") hex.commit(); });
        rowOf(r, [swatch, hex, P.reset(m, hexProp, label)]);
        r.picker = picker;
        return r;
    }
})(window);
