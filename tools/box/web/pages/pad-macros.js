// Section 5, Macros & Menus, of the controller page: PadForge's section 5
// (Views/PadPage.xaml 13450-17437, bb59658c8). This file ports the
// section's frame and the looks of its rows (13450-13482), the card of the
// slot's macros (13485-13548 and 13592-13593), the editor's card
// (13594-13613) with its empty state (13614-13634) and the macro editor's
// head (13635-13694), with the code behind them (Views/PadPage.xaml.cs
// 2226-2243 and 2326-2365) and the members they bind
// (ViewModels/PadViewModel.cs 6311-6375, PadViewModel.Sections.cs 181-207,
// ViewModels/MacroItem.cs 84-175). The editor's Do part (14243-16203) is
// pages/pad-macro-actions.js, which the editor mounts where PadForge
// puts it.
//
// Not here yet: the editor's When block (13695-14242) and its More fold
// (16204-16361). Left out by order: the menus' part (13549-13591 and the
// menus' editor), and Copy, Paste and Copy From, which are the list's More
// button (13500-13516) and the head menu's Copy (13656). Those wait for
// the box to run MainWindow's handlers for them.
//
// The box runs PadForge's PadViewModel and MacroItem. The page shows their
// members as the box sends them, writes the ones the markup binds two
// ways, and runs a command while the box offers it ($commands).
(function (global) {
    "use strict";

    var S = global.BoxShell, UI = global.BoxUI, K = global.BoxPadKit;
    var h = S.h, el = K.el, svg = K.svg, Source = K.Source;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key).
    var SW = {
        Common_Remove: "Remove", // 66
        Common_Duplicate: "Duplicate", // 73
        Common_Rename: "Rename", // 74
        Common_Enabled: "Enabled", // 75
        Common_More: "More", // 79
        Macro_EmptyHint: "Pick a macro in the list, or press + beside Macros to make one.", // 429
        Pad_Macros: "Macros", // 1899
        Macro_Name: "Name", // 2603
        Macro_Layer: "Layer", // 2632
        Macro_NewMacro: "New Macro", // 2694
        Macro_ClearTrigger: "Clear Trigger", // 3776
        Pad_Section_Macros: "Macros & Menus" // 5295
    };

    // The markup's Paths: New Macro's plus (13496), the pencil (13689) and
    // More's three dots (13650-13652).
    var PLUS = "M 8,3 L 8,13 M 3,8 L 13,8";
    var PENCIL = "M 3,13 L 3.6,10.2 L 10.8,3 L 13,5.2 L 5.8,12.4 Z M 9.4,4.4 L 11.6,6.6";
    var DOTS = "M0,2 a2,2 0 1 0 4,0 a2,2 0 1 0 -4,0 M7,2 a2,2 0 1 0 4,0 a2,2 0 1 0 -4,0 M14,2 a2,2 0 1 0 4,0 a2,2 0 1 0 -4,0";

    // Plumbing

    // The same value as the box sends it: a name, a number, a flag, or an
    // object the graph gives one identity.
    function same(a, b) {
        if (a === b) return true;
        return !!a && !!b && typeof a === "object" && typeof b === "object" && a.$id !== undefined && a.$id === b.$id;
    }

    // Every ComboBox in a part closes its list before the part goes, so no
    // list stays open over the page with its listeners on the document.
    function closeLists(node) {
        var selects = node.querySelectorAll("select");
        for (var i = 0; i < selects.length; i++) if (selects[i].boxCombo) selects[i].boxCombo.close();
    }

    // A Path with no Stretch, 16 by 16 at its own coordinates, stroked in
    // the button's Foreground with round caps, and round joins where the
    // markup sets them.
    function strokeIcon(d, width, roundJoin) {
        var s = svg("svg", { width: 16, height: 16, viewBox: "0 0 16 16", "class": "macros-path", "aria-hidden": "true", focusable: "false" });
        var a = { d: d, fill: "none", stroke: "currentColor", "stroke-width": width, "stroke-linecap": "round" };
        if (roundJoin) a["stroke-linejoin"] = "round";
        svg("path", a, s);
        return s;
    }

    // More's dots, Stretch Uniform into 16 by 4 and filled in the button's
    // Foreground. The geometry spans 18 by 4, so Uniform draws it 16 by
    // 3.56, centered, as the view box does.
    function dotsIcon() {
        var s = svg("svg", { width: 16, height: 4, viewBox: "0 0 18 4", "class": "macros-path", "aria-hidden": "true", focusable: "false" });
        svg("path", { d: DOTS, fill: "currentColor" }, s);
        return s;
    }

    // MacrosPartIndex (PadViewModel.Sections.cs 181-184): 0 while the
    // macros' part shows and 1 while the menus' does. The head's switch is
    // checked at first (13518) and follows it after (PadPage.xaml.cs
    // 2463-2484).
    function macrosPart(pad) {
        return pad.MacrosPartIndex === 0 || typeof pad.MacrosPartIndex !== "number";
    }

    // UiContextMenu
    // The head's More opens its ContextMenu under itself (MoreMenu_Click,
    // PadPage.xaml.cs 2226-2233): Placement Bottom puts the popup's top
    // left at the button's bottom left, above the button where the screen
    // has no room under it, and moves it left where it would pass the
    // screen's right edge (Popup's placement). The popup is the menu with
    // 30 around it (EffectThicknessDecorator.cs), so the menu stands 30
    // right of and under that corner. Here the page's viewport is the
    // screen.
    //
    // As WPF's menu does: the focus goes to the menu itself with no item
    // current (ContextMenu.cs 510-530 and 592-622).
    // Down then goes to the first item and Up to the last
    // (ContextMenu.cs 407-440), and Tab and the arrows go round its
    // enabled items (ContextMenu.xaml 41-43). Enter runs the current item
    // (MenuItem.cs 1915-1921). Space, Home and End do nothing. The pointer
    // over an enabled item makes it current, and leaving it lets it go.
    // Escape closes the menu (MenuBase.cs 438-455). A press of the left or
    // right button outside it closes it and goes no further, since the
    // menu holds the mouse (MenuBase.cs 151-181), and so the wheel scrolls
    // nothing under it while it is open. Closed, the focus goes back to
    // where it was.

    var SEPARATOR = {};
    var openMenu = null;   // { close } of the menu that is open
    var swallow = null;    // the rest of the press that closed one

    function endSwallow() {
        if (!swallow) return;
        var s = swallow;
        swallow = null;
        s.types.forEach(function (type) { global.removeEventListener(type, s.eat, true); });
        global.removeEventListener("pointerdown", s.next, true);
        global.removeEventListener("keydown", s.next, true);
    }

    // The release, click and context menu of the press that closed a menu
    // reach nothing, as the menu's capture took them. They end with the
    // left button's click or the right button's context menu, with the
    // next press or key, or when the section goes.
    function swallowRest(button) {
        endSwallow();
        var last = button === 2 ? "contextmenu" : "click";
        var s = swallow = {
            types: ["pointerup", "mouseup", "click", "auxclick", "contextmenu"],
            eat: function (e) {
                e.stopPropagation();
                e.preventDefault();
                if (e.type === last && swallow === s) endSwallow();
            },
            next: function () { if (swallow === s) endSwallow(); }
        };
        s.types.forEach(function (type) { global.addEventListener(type, s.eat, true); });
        global.addEventListener("pointerdown", s.next, true);
        global.addEventListener("keydown", s.next, true);
    }

    function contextMenu(button, items) {
        if (openMenu) openMenu.close();
        var ms = new Source(), before = document.activeElement;
        var popup = h("div", "macros-menu-popup");
        var menu = el("div", "macros-menu", null, popup);
        menu.setAttribute("role", "menu");
        menu.tabIndex = -1;
        var entries = [], current = null;
        items.forEach(function (it) {
            if (it === SEPARATOR) {
                el("div", "macros-menu-separator", null, menu).setAttribute("role", "separator");
                return;
            }
            if (it.hidden) return;
            var node = el("div", "macros-menu-item" + (it.danger ? " danger" : ""), null, menu);
            node.setAttribute("role", "menuitem");
            node.tabIndex = -1;
            el("span", null, it.words, node);
            if (!it.enabled) node.setAttribute("aria-disabled", "true");
            entries.push({ node: node, it: it });
        });
        document.body.appendChild(popup);

        var r = button.getBoundingClientRect();
        var vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
        var x = r.left, y = r.bottom;
        if (y + popup.offsetHeight > vh) y = Math.max(0, r.top - popup.offsetHeight);
        if (x + popup.offsetWidth > vw) x = Math.max(0, vw - popup.offsetWidth);
        popup.style.left = x + "px";
        popup.style.top = y + "px";
        if (K.animationsOn()) menu.classList.add("opening");

        function enabled() { return entries.filter(function (e) { return e.it.enabled; }); }

        function setCurrent(e) {
            if (current) current.node.classList.remove("current");
            current = e;
            if (e) {
                e.node.classList.add("current");
                e.node.focus({ preventScroll: true });
            } else {
                menu.focus({ preventScroll: true });
            }
        }

        function step(by) {
            var list = enabled();
            if (!list.length) return;
            var i = current ? list.indexOf(current) : -1;
            if (i < 0) setCurrent(by > 0 ? list[0] : list[list.length - 1]);
            else setCurrent(list[(i + by + list.length) % list.length]);
        }

        function run(e) {
            close();
            e.it.run();
        }

        function close() {
            if (openMenu !== api) return;
            openMenu = null;
            var had = popup.contains(document.activeElement);
            ms.close();
            popup.remove();
            button.setAttribute("aria-expanded", "false");
            if (had && before && before.isConnected && typeof before.focus === "function") before.focus({ preventScroll: true });
        }

        ms.listen(menu, "keydown", function (e) {
            switch (e.key) {
                case "ArrowDown": step(1); break;
                case "ArrowUp": step(-1); break;
                case "Tab": step(e.shiftKey ? -1 : 1); break;
                case "Enter": if (current) run(current); break;
                case "Escape": close(); break;
                case " ": case "Home": case "End": case "ArrowLeft": case "ArrowRight": case "PageUp": case "PageDown": break;
                default: return;
            }
            e.preventDefault();
            e.stopPropagation();
        });
        entries.forEach(function (e) {
            ms.listen(e.node, "mouseenter", function () { if (e.it.enabled) setCurrent(e); });
            ms.listen(e.node, "mouseleave", function () { if (current === e) setCurrent(null); });
            ms.listen(e.node, "mousedown", function (ev) { ev.preventDefault(); });
            ms.listen(e.node, "click", function () { if (e.it.enabled) run(e); });
        });
        ms.listen(global, "pointerdown", function (e) {
            if (menu.contains(e.target)) return;
            e.stopPropagation();
            e.preventDefault();
            if (e.button !== 0 && e.button !== 2) return;
            close();
            swallowRest(e.button);
        }, true);
        ms.listen(global, "wheel", function (e) {
            if (!menu.contains(e.target)) e.preventDefault();
        }, { capture: true, passive: false });

        var api = { close: close };
        openMenu = api;
        button.setAttribute("aria-expanded", "true");
        menu.focus({ preventScroll: true });
        return api;
    }

    // The list of the slot's macros

    // MacrosListCard (13485-13548 and 13592-13593): the head, the part's
    // switch and New Macro, over the list. The list shows the pad's
    // Macros and picks ListedMacro (13524-13525), which is SelectedMacro
    // while the macros' part shows and takes a picked one as SelectedMacro,
    // showing the macros' part (PadViewModel.Sections.cs 192-207).
    function listCard(src, pad, board) {
        var card = el("div", "card-border macros-list-card", null, board);

        // The head (13489-13522): TabNavigation Local, the switch first
        // (TabIndex 0) and New Macro after it (TabIndex 2).
        var head = el("div", "macros-list-head", null, card);

        // TabMacros (13517-13521): a RadioButton with ListHeadSwitch, named
        // by its words. A click, and a check by any other means, go to the
        // part: GoToTab with its Tag, 1, MacrosTabIndex, which sets
        // SelectedConfigTab (TabBtn_Click and TabBtn_Checked, PadPage.xaml.cs
        // 2326-2365, GoToTab 2441-2462, PadViewModel.Sections.cs 187). A
        // RadioButton takes Space and not Enter (ButtonBase.cs 27,
        // RadioButton.cs 29).
        var part = el("div", "macros-list-switch", SW.Pad_Macros, head);
        part.setAttribute("role", "radio");
        part.tabIndex = 0;
        K.keyboardRing(src, part);
        function partShown() { part.setAttribute("aria-checked", macrosPart(pad) ? "true" : "false"); }
        function goToPart() {
            part.setAttribute("aria-checked", "true");
            if (K.sent(pad, "SelectedConfigTab")) src.set(pad, "SelectedConfigTab", 1);
        }
        var spaceDown = false;
        part.addEventListener("click", goToPart);
        part.addEventListener("keydown", function (e) {
            if (e.key !== " " || e.ctrlKey || e.altKey || e.metaKey) return;
            e.preventDefault();
            spaceDown = true;
        });
        part.addEventListener("keyup", function (e) {
            if (e.key !== " " || !spaceDown) return;
            e.preventDefault();
            spaceDown = false;
            goToPart();
        });
        part.addEventListener("blur", function () { spaceDown = false; });
        src.watch(pad, "MacrosPartIndex", partShown);
        partShown();

        // New Macro (13490-13499): ListHeadButton in ember, AddMacroCommand
        // (PadViewModel.cs 6331-6345), named and tipped New Macro.
        var add = h("button", "ui-button quiet-reset macros-path-button macros-list-add");
        add.type = "button";
        add.title = SW.Macro_NewMacro;
        add.setAttribute("aria-label", SW.Macro_NewMacro);
        add.appendChild(strokeIcon(PLUS, 1.6, false));
        K.commandButton(src, add, pad, "AddMacroCommand");
        head.appendChild(add);

        // The ListBox (13523-13548), named Macros, which tabs in once to its
        // item with the focus (KeyboardNavigation.TabNavigation Once).
        var list = el("div", "macros-list", null, card);
        list.setAttribute("role", "listbox");
        list.setAttribute("aria-label", SW.Pad_Macros);

        var rows = new Map(), order = [], stop = null, pressing = false;

        // An item (13528-13545, PartListItem App.xaml 1014-1047), read by
        // its name (1017), each with its own Source for its members.
        function makeRow(macro) {
            var row = { macro: macro, src: new Source(), node: h("div", "macros-list-item") };
            var node = row.node;
            node.setAttribute("role", "option");
            node.tabIndex = -1;
            var dot = el("span", "macros-list-dot", null, node);
            var name = el("span", "macros-list-name", null, node);
            var layer = el("span", "macros-list-layer", SW.Macro_Layer, node);
            function draw() {
                var words = macro.Name == null ? "" : String(macro.Name);
                name.textContent = words;
                node.setAttribute("aria-label", words);
                dot.classList.toggle("off", macro.IsEnabled === false);
                K.show(layer, macro.HasLayerScope === true);
            }
            draw();
            row.src.watch(macro, ["Name", "IsEnabled", "HasLayerScope"], draw);
            K.keyboardRing(src, node);
            return row;
        }

        function dropRow(row) {
            row.src.close();
            row.node.remove();
            if (stop === row) stop = null;
        }

        // The one tab stop: the item that had the focus last, the picked
        // one, or the first.
        function setStop(row) {
            stop = row;
            order.forEach(function (r) { r.node.tabIndex = r === row ? 0 : -1; });
        }

        function highlight() {
            var picked = null;
            order.forEach(function (r) {
                var on = same(r.macro, pad.ListedMacro);
                r.node.classList.toggle("selected", on);
                r.node.setAttribute("aria-selected", on ? "true" : "false");
                if (on) picked = r;
            });
            var next = stop && order.indexOf(stop) >= 0 ? stop : picked || order[0] || null;
            if (next) setStop(next);
        }

        function fill() {
            var keep = new Map();
            order = [];
            K.list(pad.Macros).forEach(function (m) {
                if (!m || typeof m !== "object") return;
                var key = m.$id !== undefined ? m.$id : m;
                if (keep.has(key)) return;
                var row = rows.get(key);
                if (row && row.macro !== m) {
                    dropRow(row);
                    row = null;
                }
                if (!row) row = makeRow(m);
                keep.set(key, row);
                order.push(row);
            });
            rows.forEach(function (row, key) { if (keep.get(key) !== row) dropRow(row); });
            rows = keep;
            order.forEach(function (row) { list.appendChild(row.node); });
            if (search.matched >= order.length) searchReset();
            highlight();
        }

        // Picking writes the item to ListedMacro, as the two-way
        // SelectedItem binding does, and shows the box's answer
        // (BindingExpressionBase.cs 1300-1326). The item is picked here at
        // once, as the ListBox picks it before its binding writes.
        function pick(row) {
            if (same(row.macro, pad.ListedMacro)) return;
            order.forEach(function (r) {
                r.node.classList.toggle("selected", r === row);
                r.node.setAttribute("aria-selected", r === row ? "true" : "false");
            });
            src.set(pad, "ListedMacro", row.macro);
            src.settle(pad, "ListedMacro", highlight);
        }

        // A picked item let go writes null, which ListedMacro's setter
        // passes over (PadViewModel.Sections.cs 201-203), and the box's
        // answer picks the macro again.
        function unpick(row) {
            row.node.classList.remove("selected");
            row.node.setAttribute("aria-selected", "false");
            src.set(pad, "ListedMacro", null);
            src.settle(pad, "ListedMacro", highlight);
        }

        // NavigateToItem (ItemsControl.cs 2506-2524, ListBox.cs 898-930):
        // the focus to the item, brought into view, and with Single
        // selection the item picked, unless Control is down.
        function navigate(row, ctrl) {
            setStop(row);
            row.node.focus({ preventScroll: true });
            row.node.scrollIntoView({ block: "nearest", inline: "nearest" });
            if (!ctrl) pick(row);
        }

        function rowOf(target) {
            for (var i = 0; i < order.length; i++) if (order[i].node.contains(target)) return order[i];
            return null;
        }

        // TextSearch (TextSearch.cs 179-290, 360-500 and 640-700), which a
        // ListBox runs (ListBox.cs 65) on its items' Name (13526): a typed
        // character goes to the first item, from the one it matched last
        // while a search runs, whose name starts with what was typed, in
        // any case. The same character again goes on to the next item that
        // starts with what was typed before it. Backspace takes the last
        // character off. A search ends a second, two double-click times,
        // after its last key.
        var search = { prefix: "", chars: [], active: false, matched: -1, round: 0 };

        function searchReset() {
            search.prefix = "";
            search.chars = [];
            search.active = false;
            search.matched = -1;
            search.round++;
        }

        function searchTimeout() {
            var round = ++search.round;
            src.later(1000, function () { if (round === search.round) searchReset(); });
        }

        function lower(s) { return String(s).toLocaleLowerCase(); }

        function doSearch(ch) {
            var count = order.length;
            if (!count) return false;
            var repeated = search.chars.length > 0 && lower(search.chars[search.chars.length - 1]) === lower(ch);
            var start = search.active ? Math.max(0, search.matched) : 0;
            var prefix = lower(search.prefix), wanted = lower(search.prefix + ch);
            var match = -1, fallback = -1, used = false, first = true;
            for (var i = start; i < count;) {
                var name = order[i].macro.Name, text = typeof name === "string" ? lower(name) : null;
                if (text !== null && text.indexOf(wanted) === 0) {
                    used = true;
                    match = i;
                    break;
                }
                if (repeated) {
                    if (!first && prefix !== "") {
                        if (text !== null && fallback < 0 && text.indexOf(prefix) === 0) fallback = i;
                    } else {
                        first = false;
                    }
                }
                i++;
                if (i >= count) i = 0;
                if (i === start) break;
            }
            if (match < 0 && fallback >= 0) match = fallback;
            if (match >= 0) {
                if (!search.active || match !== start) {
                    navigate(order[match], false);
                    search.matched = match;
                }
                if (used) {
                    search.prefix += ch;
                    search.chars.push(ch);
                }
                search.active = true;
            }
            if (search.active) searchTimeout();
            return match >= 0;
        }

        // The ListBox's keys (OnKeyDown, ListBox.cs 305). Up and Down go a
        // line, and past the first or the last item they go to the page.
        // Home, End, Page Up and Page Down go to the first or the last, as
        // the list has no scroll view of its own. Space picks the item with
        // the focus, or with Control lets a picked one go, unless a search
        // has typed something. With Control the keys move the focus alone.
        list.addEventListener("keydown", function (e) {
            var row = rowOf(e.target);
            if (!row || e.altKey || e.metaKey) return;
            var i = order.indexOf(row), next = -1;
            switch (e.key) {
                case "ArrowUp":
                    if (i <= 0) return;
                    next = i - 1;
                    break;
                case "ArrowDown":
                    if (i >= order.length - 1) return;
                    next = i + 1;
                    break;
                case "Home": case "PageUp": next = 0; break;
                case "End": case "PageDown": next = order.length - 1; break;
                case "Backspace":
                    if (search.active && search.chars.length) {
                        var last = search.chars.pop();
                        search.prefix = search.prefix.slice(0, search.prefix.length - last.length);
                        searchTimeout();
                    }
                    e.preventDefault();
                    return;
                case " ":
                    e.preventDefault();
                    if (search.prefix) {
                        if (!e.ctrlKey) doSearch(" ");
                    } else if (e.ctrlKey && same(row.macro, pad.ListedMacro)) {
                        unpick(row);
                    } else {
                        pick(row);
                    }
                    return;
                default:
                    if (e.key.length === 1 && !e.ctrlKey) {
                        doSearch(e.key);
                        e.preventDefault();
                    }
                    return;
            }
            e.preventDefault();
            if (next >= 0) navigate(order[next], e.ctrlKey);
        });

        // A press of the left or right button (ListBoxItem.cs 241-274): the
        // item takes the focus and is picked, or with Control let go when
        // it was picked. Held, the left button picks each item it passes
        // over, as the ListBox holds the mouse (OnMouseMove, ListBox.cs 543).
        list.addEventListener("mousedown", function (e) {
            var row = rowOf(e.target);
            if (!row || (e.button !== 0 && e.button !== 2)) return;
            e.preventDefault();
            setStop(row);
            row.node.focus({ preventScroll: true });
            if (same(row.macro, pad.ListedMacro)) {
                if (e.ctrlKey) unpick(row);
            } else {
                pick(row);
            }
            if (e.button === 0) pressing = true;
        });
        list.addEventListener("mouseover", function (e) {
            if (!pressing) return;
            var row = rowOf(e.target);
            if (!row || document.activeElement === row.node) return;
            setStop(row);
            row.node.focus({ preventScroll: true });
            pick(row);
        });
        src.listen(document, "mouseup", function (e) { if (e.button === 0) pressing = false; }, true);
        list.addEventListener("focusin", function (e) {
            var row = rowOf(e.target);
            if (row) setStop(row);
        });

        src.watch(pad, "Macros", function () { src.frame(fill); });
        src.watch(pad, "ListedMacro", highlight);
        fill();

        return {
            close: function () {
                rows.forEach(dropRow);
                rows.clear();
                order = [];
                searchReset();
            }
        };
    }

    // The editor's card

    // MacrosEditorColumn and MacrosEditorCard (13598-13613): a
    // ContentTabControl that shows the part MacrosPartIndex names and
    // loads only that one (13594-13597). The macros' part (13611-13613)
    // holds the empty state and the editor of SelectedMacro, the one shown
    // while HasSelectedMacro is true (13620-13621 and 13635-13638). The
    // menus' part is not ported, so its card stays empty.
    function editorCard(src, pad, board) {
        var column = el("div", "macros-editor-column", null, board);
        var card = el("div", "card-border macros-editor-card", null, column);
        var part = el("div", "macros-part", null, card);

        // The empty state (13614-13634): the cold flame (FlameOuterGeometry,
        // 34, stroke 1.2 in the tertiary color) over the hint.
        var empty = el("div", "macros-empty", null, part);
        var stack = el("div", "macros-empty-stack", null, empty);
        stack.appendChild(global.BoxIcons.flame(34, "cold", 1.2));
        el("div", "macros-empty-hint", SW.Macro_EmptyHint, stack);

        // MacroEditorHost (13635-13638), whose DataContext is SelectedMacro.
        var host = el("div", "macros-editor-host", null, part);
        var ed = { macro: null, src: null, actions: null };

        function tear() {
            if (openMenu) openMenu.close();
            if (ed.actions) {
                ed.actions.unmount();
                ed.actions = null;
            }
            if (ed.src) {
                ed.src.close();
                ed.src = null;
            }
            closeLists(host);
            host.textContent = "";
            ed.macro = null;
        }

        function build(macro) {
            var es = ed.src = new Source();
            ed.macro = macro;
            host.appendChild(editorHead(es, pad, macro));
            if (UI && UI.upgrade) UI.upgrade(host);
            // The Do part (14243-16203), mounted bare where PadForge puts it.
            var doHost = el("div", "macros-do-host", null, host);
            ed.actions = global.BoxMacroActions ? global.BoxMacroActions.mount(doHost, macro, pad) : null;
        }

        // A control of the head that had the focus has it again in the
        // head drawn for the next macro, as WPF keeps the same controls and
        // gives them the new DataContext.
        function sync() {
            var on = macrosPart(pad);
            K.show(part, on);
            var shows = pad.HasSelectedMacro === true;
            K.show(empty, !shows);
            K.show(host, shows);
            var macro = on && pad.SelectedMacro && typeof pad.SelectedMacro === "object" ? pad.SelectedMacro : null;
            if (macro === ed.macro) return;
            var active = document.activeElement;
            var key = active && host.contains(active) ? active.getAttribute("data-focus-key") : null;
            tear();
            if (macro) build(macro);
            if (key) {
                var again = host.querySelector('[data-focus-key="' + key + '"]');
                if (again) again.focus({ preventScroll: true });
            }
        }

        src.watch(pad, ["MacrosPartIndex", "HasSelectedMacro", "SelectedMacro"], sync);
        sync();
        return { close: tear };
    }

    // The macro editor's head

    // MacroNameBox (13682-13684): HeadNameEdit, bound two ways with
    // UpdateSourceTrigger=PropertyChanged, so each change of the text
    // writes Name, which MacroItem keeps as written (MacroItem.cs 84-92).
    // The box answers each write with Name. An answer to a write still
    // waiting leaves the text alone, the last one puts the caret where WPF
    // puts it after reading Name back (pad-kit.js, textSelection), and a
    // Name nobody here wrote replaces the text.
    function nameBox(es, macro) {
        var input = h("input", "macros-name");
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.setAttribute("aria-label", SW.Macro_Name);
        input.setAttribute("data-focus-key", "name");
        var put = K.textSelection(es, input), waiting = [], typed = 0;
        function words(v) { return v == null ? "" : String(v); }
        put(words(macro.Name), false);
        input.addEventListener("input", function () {
            var t = input.value, round = ++typed;
            waiting.push(t);
            es.set(macro, "Name", t);
            es.settle(macro, "Name", function (now) {
                if (round !== typed) return;
                waiting = [];
                put(words(now), true);
            });
        });
        es.watch(macro, "Name", function (v) {
            var t = words(v), i = waiting.indexOf(t);
            if (i >= 0) {
                waiting.splice(0, i + 1);
                if (!waiting.length) put(t, true);
                return;
            }
            waiting = [];
            put(t, false);
        });
        return input;
    }

    // The head (13639-13694): the name and its pencil, then Enabled, its
    // switch, the switch's reset and More. Tab goes name, pencil, switch,
    // reset, More (TabNavigation Local, TabIndex 0 to 3).
    function editorHead(es, pad, macro) {
        var head = h("div", "macros-head");

        var line = el("div", "macros-name-line", null, head);
        var name = nameBox(es, macro);
        line.appendChild(name);

        // The pencil (13685-13692): QuietResetButton, named and tipped
        // Rename. RenameName_Click (PadPage.xaml.cs 2238-2243) focuses the
        // name and selects all of it. A focus the keyboard brought puts
        // back the selection the box had a moment later (pad-kit.js,
        // textSelection), so the whole name is selected once more after it.
        var pencil = h("button", "ui-button quiet-reset macros-path-button macros-rename");
        pencil.type = "button";
        pencil.title = SW.Common_Rename;
        pencil.setAttribute("aria-label", SW.Common_Rename);
        pencil.setAttribute("data-focus-key", "rename");
        pencil.appendChild(strokeIcon(PENCIL, 1.3, true));
        pencil.addEventListener("click", function () {
            name.focus();
            name.select();
            es.later(0, function () { if (document.activeElement === name) name.select(); });
        });
        line.appendChild(pencil);

        // Enabled (13677-13678), the switch (13674-13676) and its reset
        // (13673), ResetSettingCommand with IsEnabled.
        el("span", "macros-head-enabled", SW.Common_Enabled, head);
        var sw = K.switchCheck(es, macro, "IsEnabled", SW.Common_Enabled);
        sw.querySelector("input").setAttribute("data-focus-key", "enabled");
        head.appendChild(sw);
        var reset = K.settingReset(es, macro, "ResetSettingCommand", SW.Common_Enabled, "IsEnabled");
        reset.classList.add("macros-head-reset");
        reset.setAttribute("data-focus-key", "reset");
        head.appendChild(reset);

        // More (13645-13670): CardIconButton, named and tipped More, which
        // opens its menu. Copy (13656) is left out with the list's More.
        var more = h("button", "ui-button quiet-reset macros-path-button macros-head-more");
        more.type = "button";
        more.title = SW.Common_More;
        more.setAttribute("aria-label", SW.Common_More);
        more.setAttribute("aria-haspopup", "menu");
        more.setAttribute("aria-expanded", "false");
        more.setAttribute("data-focus-key", "more");
        more.appendChild(dotsIcon());
        more.addEventListener("click", function () {
            // Each item runs its command while the box offers it. Clear
            // Trigger shows for a macro fired by a recorded trigger
            // (13657-13663). Remove is in the danger ink (13666).
            contextMenu(more, [
                {
                    words: SW.Common_Duplicate,
                    enabled: es.has(pad, "DuplicateMacroCommand"),
                    run: function () { es.invoke(pad, "DuplicateMacroCommand"); }
                },
                {
                    words: SW.Macro_ClearTrigger,
                    hidden: macro.ShowsTriggerComboEditor !== true,
                    enabled: es.has(macro, "ClearTriggerCommand"),
                    run: function () { es.invoke(macro, "ClearTriggerCommand"); }
                },
                SEPARATOR,
                {
                    words: SW.Common_Remove,
                    danger: true,
                    enabled: es.has(pad, "RemoveMacroCommand"),
                    run: function () { es.invoke(pad, "RemoveMacroCommand"); }
                }
            ]);
        });
        head.appendChild(more);
        return head;
    }

    // The section

    // The section shown: its host, the pad, the Source that waits for the
    // pad's macros, and, once they came, the root with its parts.
    var shown = null;

    function frame(host) {
        var f = h("div", "pad-section-frame");
        f.appendChild(h("h2", "pad-section-title", SW.Pad_Section_Macros));
        host.appendChild(f);
        return f;
    }

    // Until the box sends the pad's Macros, the section shows its frame and
    // title, as pages/pad.js draws a section with none, and draws itself
    // when they come.
    function draw() {
        var s = shown;
        if (!s || s.root) return;
        if (!K.sent(s.pad, "Macros")) {
            if (!s.frame) s.frame = frame(s.host);
            return;
        }
        if (s.frame) {
            s.frame.remove();
            s.frame = null;
        }
        // The section's ScrollViewer (13457), named Macros & Menus, and its
        // FlexLinePanel (13482). pad-kit marks the root the kit's styles
        // draw under (pages/pad-kit.css).
        var src = s.src = new Source();
        var root = s.root = h("div", "pad-kit macros-section");
        root.setAttribute("role", "region");
        root.setAttribute("aria-label", SW.Pad_Section_Macros);
        s.host.appendChild(root);
        var board = el("div", "macros-board", null, root);
        s.list = listCard(src, s.pad, board);
        s.editor = editorCard(src, s.pad, board);
        if (UI && UI.upgrade) UI.upgrade(root);
    }

    function unmount() {
        if (!shown) return;
        var s = shown;
        shown = null;
        if (openMenu) openMenu.close();
        endSwallow();
        if (s.editor) s.editor.close();
        if (s.list) s.list.close();
        if (s.root) closeLists(s.root);
        if (s.src) s.src.close();
        s.watch.close();
        if (s.root) s.root.remove();
        if (s.frame) s.frame.remove();
    }

    function mount(host, pad) {
        unmount();
        if (!pad || typeof pad !== "object") {
            frame(host);
            return;
        }
        shown = { host: host, pad: pad, watch: new Source(), src: null, root: null, frame: null, list: null, editor: null };
        shown.watch.watch(pad, "Macros", function () { if (shown) shown.watch.frame(draw); });
        draw();
    }

    global.padforge = global.padforge || {};
    if (global.padforge.pad && global.padforge.pad.section) global.padforge.pad.section(5, { mount: mount, unmount: unmount });
})(window);
