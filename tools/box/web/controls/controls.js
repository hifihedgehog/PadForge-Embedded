// The shared controls: WPF-UI 4.3.0's controls as PadForge's pages use them
// (PadForge bb59658c8), and PadForge's own (PadForge.App/Controls), each
// named after its class, so a page can port its XAML element by element.
// A page writes a control's HTML, which
// web/README.md gives for each one, and calls BoxUI.upgrade(root) once
// that HTML is in the document. Button, CardControl, the plain
// ToggleSwitch, and PadForge's CardBorder, SettingRow and FoldList are CSS
// alone (controls.css). A Slider takes its fill here. The others take
// their behavior here, from the element's data-ui attribute.
(function (global) {
    "use strict";

    var NS = "http://www.w3.org/2000/svg";
    var UI = {};
    var kinds = {};

    function h(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    function fire(el, name, detail) {
        el.dispatchEvent(new CustomEvent(name, { bubbles: true, detail: detail }));
    }

    // SymbolIcon (wpfui Controls/SymbolIcon/SymbolIcon.cs): one glyph of
    // the Fluent icon font, as wide and tall as its font size. The glyphs
    // come as outlines from controls/symbols.js, whose box is the font's
    // em, so an icon with no size of its own follows the text around it.
    function symbol(name, size, filled) {
        var set = global.BoxSymbols;
        var d = set && (filled ? set.filled : set.regular)[name];
        var s = document.createElementNS(NS, "svg");
        var box = set ? set.box : [500, 500];
        s.setAttribute("width", size ? size : "1em");
        s.setAttribute("height", size ? size : "1em");
        s.setAttribute("viewBox", "0 0 " + box[0] + " " + box[1]);
        s.setAttribute("class", "ui-symbol");
        s.setAttribute("aria-hidden", "true");
        s.setAttribute("focusable", "false");
        if (d) {
            var p = document.createElementNS(NS, "path");
            p.setAttribute("d", d);
            s.appendChild(p);
        } else if (global.console) {
            console.warn("No outline for " + name + (filled ? " (filled)" : "") + ": add it with web/tools/symbols.py.");
        }
        return s;
    }
    UI.symbol = symbol;

    // An icon takes the place of the element that asked for it, with its
    // classes, its id and its tooltip.
    function replace(el, s) {
        for (var i = 0; i < el.classList.length; i++) s.classList.add(el.classList[i]);
        if (el.id) s.id = el.id;
        if (el.title) {
            var t = document.createElementNS(NS, "title");
            t.textContent = el.title;
            s.insertBefore(t, s.firstChild);
        }
        el.parentNode.replaceChild(s, el);
    }

    kinds.SymbolIcon = function (el) {
        replace(el, symbol(el.getAttribute("data-symbol"), el.getAttribute("data-size"), el.hasAttribute("data-filled")));
    };

    // DecorativeSymbolIcon (PadForge Controls/DecorativeIcons.cs 28-40): a
    // SymbolIcon that only decorates. Every icon here is hidden from screen
    // readers already, so the two draw alike.
    kinds.DecorativeSymbolIcon = kinds.SymbolIcon;

    // DecorativeStrokeIcon (PadForge Controls/DecorativeIcons.cs 42-112):
    // one geometry on a 24 by 24 grid, scaled to a square of data-size (18
    // unless set), with a round stroke data-width wide on the grid (1.7
    // unless set) in the text's color. The geometry is data-d, as path
    // markup, or data-icon, the name of one of the shell's geometries
    // (BoxIcons.LINES, from Resources/Shell.xaml).
    function strokeIcon(d, size, width) {
        var s = document.createElementNS(NS, "svg");
        s.setAttribute("width", size || 18);
        s.setAttribute("height", size || 18);
        s.setAttribute("viewBox", "0 0 24 24");
        s.setAttribute("class", "stroke-icon");
        s.setAttribute("stroke-width", width == null || width === "" ? 1.7 : width);
        s.setAttribute("aria-hidden", "true");
        s.setAttribute("focusable", "false");
        var p = document.createElementNS(NS, "path");
        p.setAttribute("d", d || "");
        s.appendChild(p);
        return s;
    }
    UI.strokeIcon = strokeIcon;

    kinds.DecorativeStrokeIcon = function (el) {
        var name = el.getAttribute("data-icon");
        var lines = global.BoxIcons && global.BoxIcons.LINES;
        var d = el.getAttribute("data-d") || (name && lines && lines[name]);
        if (!d && global.console) console.warn("No geometry for " + (name || "a DecorativeStrokeIcon"));
        replace(el, strokeIcon(d, el.getAttribute("data-size"), el.getAttribute("data-width")));
    };

    // CardExpander (wpfui Controls/CardExpander/CardExpander.xaml): a card's
    // head that opens the content under it. A click or Enter or Space on
    // the head turns it, and the expander says "toggle" with
    // detail.expanded.
    kinds.CardExpander = function (el) {
        var head = el.querySelector(".ui-card");
        var body = el.querySelector(".ui-expander-body");
        if (!head || !body) return;
        head.setAttribute("role", "button");
        if (!head.hasAttribute("tabindex")) head.tabIndex = 0;
        if (!head.querySelector(".ui-expander-chevron")) {
            var chevron = h("span", "ui-expander-chevron");
            chevron.appendChild(symbol("ChevronDown24", 16));
            head.appendChild(chevron);
        }
        function set(open) {
            open = !!open;
            el.classList.toggle("expanded", open);
            head.setAttribute("aria-expanded", open ? "true" : "false");
            body.hidden = !open;
        }
        el.boxExpander = {
            expand: function (open) {
                var was = el.classList.contains("expanded");
                set(open);
                if (was !== !!open) fire(el, "toggle", { expanded: !!open });
            },
            get expanded() { return el.classList.contains("expanded"); }
        };
        set(el.hasAttribute("data-expanded"));
        head.addEventListener("click", function (e) {
            // A control inside the head keeps its own click.
            if (e.target.closest("button, a, input, select, .ui-combo, .ui-toggle") && e.target.closest(".ui-card-content")) return;
            el.boxExpander.expand(!el.boxExpander.expanded);
        });
        head.addEventListener("keydown", function (e) {
            if (e.target !== head || (e.key !== "Enter" && e.key !== " ")) return;
            e.preventDefault();
            el.boxExpander.expand(!el.boxExpander.expanded);
        });
    };

    // ToggleSwitch (wpfui Controls/ToggleSwitch/ToggleSwitch.xaml) with its
    // OnContent and OffContent: the words after the switch follow it.
    kinds.ToggleSwitch = function (el) {
        var input = el.querySelector("input");
        var text = el.querySelector(".ui-toggle-text");
        if (!input || !text) return;
        function sync() {
            var w = el.getAttribute(input.checked ? "data-on" : "data-off");
            if (w != null) text.textContent = w;
        }
        input.addEventListener("change", sync);
        el.boxToggle = { sync: sync };
        sync();
    };

    // NumberBox (wpfui Controls/NumberBox/NumberBox.xaml 17-24, 128-196):
    // a field with the up and down buttons inline, each 24 square with a 14
    // chevron, 4 from the edge. The arrow keys step it and Page Up and Page
    // Down step it ten times. A value leaves the box clamped to data-min and
    // data-max and rounded to data-decimals, and the input says "change".
    kinds.NumberBox = function (el) {
        var input = el.querySelector("input");
        if (!input) return;
        var min = parseFloat(el.getAttribute("data-min"));
        var max = parseFloat(el.getAttribute("data-max"));
        var step = parseFloat(el.getAttribute("data-step")) || 1;
        var decimals = parseInt(el.getAttribute("data-decimals") || "0", 10);
        var last = null;
        function clamp(v) {
            if (!isFinite(v)) return last;
            if (isFinite(min)) v = Math.max(min, v);
            if (isFinite(max)) v = Math.min(max, v);
            return parseFloat(v.toFixed(decimals));
        }
        function commit(v) {
            v = clamp(v);
            input.value = v == null ? "" : v.toFixed(decimals);
            if (v !== last) {
                last = v;
                input.dispatchEvent(new Event("change", { bubbles: true }));
            }
        }
        function stepBy(n) { commit((clamp(parseFloat(input.value)) || 0) + n * step); }
        last = clamp(parseFloat(input.value));
        input.value = last == null ? "" : last.toFixed(decimals);
        input.setAttribute("inputmode", decimals ? "decimal" : "numeric");
        input.setAttribute("role", "spinbutton");
        if (!el.querySelector(".ui-spin")) {
            [["ChevronUp24", 1], ["ChevronDown24", -1]].forEach(function (b) {
                var btn = h("button", "ui-spin");
                btn.type = "button";
                btn.tabIndex = -1;
                btn.setAttribute("aria-hidden", "true");
                btn.appendChild(symbol(b[0], 14));
                btn.addEventListener("mousedown", function (e) { e.preventDefault(); });
                btn.addEventListener("click", function () { stepBy(b[1]); });
                el.appendChild(btn);
            });
        }
        input.addEventListener("keydown", function (e) {
            var n = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
            if (n) { e.preventDefault(); stepBy(n); }
            else if (e.key === "Enter") commit(parseFloat(input.value));
        });
        input.addEventListener("blur", function () { commit(parseFloat(input.value)); });
        // The change event the browser raises for typing is replaced by the
        // one commit raises.
        input.addEventListener("change", function (e) { if (!e.isTrusted) return; e.stopImmediatePropagation(); }, true);
        el.boxNumber = {
            get value() { return last; },
            set: function (v) { last = clamp(v); input.value = last == null ? "" : last.toFixed(decimals); }
        };
    };

    // ComboBox (wpfui Controls/ComboBox/ComboBox.xaml; App.xaml 305-318).
    // The page writes a <select>, which keeps the value: the select hides
    // and a box drawn as WPF-UI draws one takes its place. A pick sets the
    // select's value and the select says "change". After the page changes
    // the options or the value itself, it calls BoxUI.refresh(select).
    // With data-closed-keys="ignore" the arrow, Page, Home and End keys do
    // nothing while the list is closed, as PadForge's Preset picker does
    // (PadPage.xaml.cs 5662-5672), so a stray key cannot change the pick.
    var openCombo = null;

    kinds.ComboBox = function (select) {
        var box = h("button", "ui-combo");
        box.type = "button";
        for (var i = 0; i < select.classList.length; i++) box.classList.add(select.classList[i]);
        box.style.cssText = select.style.cssText;
        box.setAttribute("aria-haspopup", "listbox");
        box.setAttribute("aria-expanded", "false");
        var label = select.getAttribute("aria-label");
        if (label) box.setAttribute("aria-label", label);
        var text = h("span", "ui-combo-text");
        var chevron = h("span", "ui-combo-chevron");
        chevron.appendChild(symbol("ChevronDown24", 11));
        box.appendChild(text);
        box.appendChild(chevron);
        select.hidden = true;
        select.tabIndex = -1;
        select.parentNode.insertBefore(box, select.nextSibling);

        var popup = null, list = null, items = [], hi = -1, typed = "", typedAt = 0;
        var ignoreClosedKeys = select.getAttribute("data-closed-keys") === "ignore";

        function refresh() {
            var o = select.options[select.selectedIndex];
            text.textContent = o ? o.textContent : (select.getAttribute("data-placeholder") || "");
            text.classList.toggle("placeholder", !o);
            box.disabled = select.disabled;
            box.title = o ? o.textContent : "";
        }

        function pick(index) {
            if (index < 0 || index >= select.options.length) return;
            var changed = select.selectedIndex !== index;
            select.selectedIndex = index;
            refresh();
            if (changed) select.dispatchEvent(new Event("change", { bubbles: true }));
        }

        function highlight(index) {
            if (!items.length) return;
            index = Math.max(0, Math.min(items.length - 1, index));
            if (items[hi]) items[hi].classList.remove("highlight");
            hi = index;
            items[hi].classList.add("highlight");
            var top = items[hi].offsetTop, bottom = top + items[hi].offsetHeight;
            if (top < list.scrollTop) list.scrollTop = top - 4;
            else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight + 4;
        }

        function place() {
            var r = box.getBoundingClientRect();
            popup.style.minWidth = r.width + "px";
            popup.style.left = r.left + "px";
            var below = window.innerHeight - r.bottom - 1;
            var tall = popup.offsetHeight;
            if (tall > below && r.top > below) {
                popup.classList.add("above");
                popup.style.top = Math.max(4, r.top - 1 - tall) + "px";
            } else {
                popup.style.top = (r.bottom + 1) + "px";
            }
            var right = r.left + popup.offsetWidth;
            if (right > window.innerWidth - 4) popup.style.left = Math.max(4, window.innerWidth - 4 - popup.offsetWidth) + "px";
        }

        function open() {
            if (popup || box.disabled) return;
            if (openCombo) openCombo.close();
            popup = h("div", "ui-combo-popup");
            list = h("div", "ui-combo-list");
            list.setAttribute("role", "listbox");
            popup.appendChild(list);
            items = [];
            for (var i = 0; i < select.options.length; i++) {
                var o = select.options[i];
                var item = h("div", "ui-combo-item", o.textContent);
                item.setAttribute("role", "option");
                item.dataset.index = i;
                if (i === select.selectedIndex) {
                    item.classList.add("selected");
                    item.setAttribute("aria-selected", "true");
                }
                if (o.disabled) item.setAttribute("aria-disabled", "true");
                list.appendChild(item);
                items.push(item);
            }
            list.addEventListener("mousemove", function (e) {
                var it = e.target.closest(".ui-combo-item");
                if (it) highlight(+it.dataset.index);
            });
            list.addEventListener("mousedown", function (e) { e.preventDefault(); });
            list.addEventListener("click", function (e) {
                var it = e.target.closest(".ui-combo-item");
                if (!it || it.getAttribute("aria-disabled")) return;
                close();
                pick(+it.dataset.index);
            });
            document.body.appendChild(popup);
            place();
            hi = -1;
            highlight(Math.max(0, select.selectedIndex));
            if (select.selectedIndex >= 0) list.scrollTop = Math.max(0, items[hi].offsetTop - (list.clientHeight - items[hi].offsetHeight) / 2);
            box.classList.add("open");
            box.setAttribute("aria-expanded", "true");
            openCombo = api;
            document.addEventListener("mousedown", outside, true);
            window.addEventListener("resize", close);
            document.addEventListener("scroll", scrolled, true);
        }

        function close() {
            if (!popup) return;
            popup.remove();
            popup = list = null;
            items = [];
            hi = -1;
            box.classList.remove("open");
            box.setAttribute("aria-expanded", "false");
            if (openCombo === api) openCombo = null;
            document.removeEventListener("mousedown", outside, true);
            window.removeEventListener("resize", close);
            document.removeEventListener("scroll", scrolled, true);
        }

        function outside(e) {
            if (popup && !popup.contains(e.target) && !box.contains(e.target)) close();
        }

        function scrolled(e) {
            if (popup && !popup.contains(e.target)) close();
        }

        // Type-ahead: the first item that starts with what was typed in the
        // last second.
        function seek(ch) {
            var now = Date.now();
            typed = (now - typedAt < 1000 ? typed : "") + ch.toLowerCase();
            typedAt = now;
            for (var i = 0; i < items.length; i++) {
                if (items[i].textContent.toLowerCase().indexOf(typed) === 0) { highlight(i); return; }
            }
        }

        box.addEventListener("click", function () { if (popup) close(); else open(); });
        box.addEventListener("keydown", function (e) {
            var k = e.key;
            if (!popup) {
                if (k === "Enter" || k === " " || k === "F4" || (e.altKey && k === "ArrowDown")) {
                    e.preventDefault();
                    open();
                } else if (/^(ArrowUp|ArrowDown|ArrowLeft|ArrowRight|PageUp|PageDown|Home|End)$/.test(k)) {
                    e.preventDefault();
                    if (ignoreClosedKeys) return;
                    var at = select.selectedIndex;
                    var n = { ArrowUp: at - 1, ArrowLeft: at - 1, ArrowDown: at + 1, ArrowRight: at + 1,
                        PageUp: at - 10, PageDown: at + 10, Home: 0, End: select.options.length - 1 }[k];
                    pick(Math.max(0, Math.min(select.options.length - 1, n)));
                } else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && k !== " ") {
                    // A letter opens the list at the first match, and Enter
                    // or a click makes the pick.
                    open();
                    seek(k);
                }
                return;
            }
            if (k === "Escape" || k === "Tab" || (e.altKey && k === "ArrowUp")) {
                if (k !== "Tab") e.preventDefault();
                close();
            } else if (k === "Enter" || k === " ") {
                e.preventDefault();
                var index = hi;
                close();
                pick(index);
            } else if (k === "ArrowDown") { e.preventDefault(); highlight(hi + 1); }
            else if (k === "ArrowUp") { e.preventDefault(); highlight(hi - 1); }
            else if (k === "PageDown") { e.preventDefault(); highlight(hi + 8); }
            else if (k === "PageUp") { e.preventDefault(); highlight(hi - 8); }
            else if (k === "Home") { e.preventDefault(); highlight(0); }
            else if (k === "End") { e.preventDefault(); highlight(items.length - 1); }
            else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); seek(k); }
        });
        box.addEventListener("blur", function () { setTimeout(function () { if (document.activeElement !== box) close(); }, 0); });

        var api = { refresh: refresh, open: open, close: close, box: box };
        select.boxCombo = api;
        refresh();
    };

    // InfoBar (wpfui Controls/InfoBar/InfoBar.xaml 39-150): the severity's
    // filled icon goes in front unless the page put one there, and the
    // dismiss button hides the bar and says "close".
    var SEVERITY = { "": "Info24", success: "CheckmarkCircle24", warning: "ErrorCircle24", error: "DismissCircle24" };

    kinds.InfoBar = function (el) {
        var sev = el.classList.contains("success") ? "success" : el.classList.contains("warning") ? "warning"
            : el.classList.contains("error") ? "error" : "";
        if (!el.querySelector(":scope > .ui-symbol")) el.insertBefore(symbol(SEVERITY[sev], 16, true), el.firstChild);
        var close = el.querySelector(".ui-infobar-close");
        if (close && !close.firstChild) close.appendChild(symbol("Dismiss24", 14));
        if (close) close.addEventListener("click", function () {
            el.hidden = true;
            fire(el, "close");
        });
    };

    // Flyout (wpfui Controls/Flyout/Flyout.xaml): a popup over its target,
    // which data-target names by id. A click on the target opens or closes
    // it, and a click elsewhere or Escape closes it.
    kinds.Flyout = function (el) {
        var target = document.getElementById(el.getAttribute("data-target"));
        el.hidden = true;
        el.setAttribute("role", "dialog");
        if (target) target.addEventListener("click", function () {
            if (el.hidden) UI.Flyout.show(el, target, el.getAttribute("data-placement"));
            else UI.Flyout.hide(el);
        });
    };

    UI.Flyout = {
        // Shows el by target: above it unless placement is "bottom", or
        // there is no room above.
        show: function (el, target, placement) {
            if (el.parentNode !== document.body) document.body.appendChild(el);
            el.classList.add("ui-flyout");
            el.hidden = false;
            var r = target.getBoundingClientRect();
            var w = el.offsetWidth, t = el.offsetHeight;
            var left = Math.min(Math.max(4, r.left + (r.width - w) / 2), window.innerWidth - 4 - w);
            var top = placement === "bottom" || r.top - t - 4 < 4 ? r.bottom + 4 : r.top - t - 4;
            el.style.left = left + "px";
            el.style.top = top + "px";
            function away(e) { if (!el.contains(e.target) && !target.contains(e.target)) UI.Flyout.hide(el); }
            function key(e) { if (e.key === "Escape") { UI.Flyout.hide(el); target.focus(); } }
            el._boxOff = function () {
                document.removeEventListener("mousedown", away, true);
                document.removeEventListener("keydown", key, true);
            };
            document.addEventListener("mousedown", away, true);
            document.addEventListener("keydown", key, true);
            fire(el, "open");
        },
        hide: function (el) {
            if (el.hidden) return;
            el.hidden = true;
            if (el._boxOff) el._boxOff();
            fire(el, "close");
        }
    };

    // ContentDialog (wpfui Controls/ContentDialog/ContentDialog.xaml): a box
    // over the smoke with a title, the content and up to three buttons.
    // show() resolves to "primary", "secondary" or "none" (the close button,
    // Escape or a click on the smoke).
    UI.ContentDialog = {
        show: function (o) {
            return new Promise(function (resolve) {
                var smoke = h("div", "ui-dialog-smoke");
                var box = h("div", "ui-dialog");
                box.setAttribute("role", "dialog");
                box.setAttribute("aria-modal", "true");
                var top = h("div", "ui-dialog-top");
                if (o.title) {
                    var title = h("div", "ui-dialog-title", o.title);
                    title.id = "ui-dialog-title";
                    box.setAttribute("aria-labelledby", title.id);
                    top.appendChild(title);
                }
                var content = h("div", "ui-dialog-content");
                if (o.content instanceof Node) content.appendChild(o.content);
                else if (o.content != null) content.textContent = o.content;
                top.appendChild(content);
                box.appendChild(top);
                var foot = h("div", "ui-dialog-foot");
                var first = null;
                function done(result) {
                    document.removeEventListener("keydown", key, true);
                    smoke.remove();
                    resolve(result);
                }
                [["primary", o.primaryButtonText, o.primaryAppearance || "primary"],
                    ["secondary", o.secondaryButtonText, ""],
                    ["none", o.closeButtonText, ""]].forEach(function (b) {
                    if (!b[1]) return;
                    var btn = h("button", "ui-button" + (b[2] ? " " + b[2] : ""), b[1]);
                    btn.type = "button";
                    btn.addEventListener("click", function () { done(b[0]); });
                    foot.appendChild(btn);
                    if (!first) first = btn;
                });
                if (foot.firstChild) box.appendChild(foot);
                smoke.appendChild(box);
                smoke.addEventListener("mousedown", function (e) { if (e.target === smoke) done("none"); });
                function key(e) {
                    if (e.key === "Escape") { e.preventDefault(); done("none"); }
                }
                document.addEventListener("keydown", key, true);
                document.body.appendChild(smoke);
                if (first) first.focus();
            });
        }
    };

    // CardFoldState (PadForge Common/CardFoldState.cs): the keys of the fold
    // parts that are open, one set for the whole page and apart from any
    // profile. PadForge saves it with its own settings. Here it is kept in
    // the browser's storage under padforge.cardFoldState, so a part opened
    // once is open at the next visit. set() stores a real change only
    // (48-56). snapshot() lists the keys in ordinal order (58-63). load()
    // replaces the set, and every part on the page reads its key again
    // (65-79). Storage is the set's file here, so load() also writes the
    // set it was given there. A change made in another tab reaches this
    // one the way a load does.
    var FOLD_STORE = "padforge.cardFoldState";

    function keySet(keys) {
        var set = new Set();
        if (Array.isArray(keys)) keys.forEach(function (k) { if (typeof k === "string" && k) set.add(k); });
        return set;
    }

    function storedKeys() {
        try { return keySet(JSON.parse(global.localStorage.getItem(FOLD_STORE) || "[]")); }
        catch (e) { return new Set(); }
    }

    var openKeys = storedKeys();

    function saveKeys() {
        try { global.localStorage.setItem(FOLD_STORE, JSON.stringify(UI.CardFoldState.snapshot())); }
        catch (e) { /* Storage refused: the set lasts as long as the page. */ }
    }

    function rereadParts() {
        var parts = document.querySelectorAll(".fold-part");
        for (var i = 0; i < parts.length; i++) if (parts[i].boxFold) parts[i].boxFold.read();
    }

    UI.CardFoldState = {
        isOpen: function (key) { return !!key && openKeys.has(key); },
        set: function (key, open) {
            if (!key || openKeys.has(key) === !!open) return;
            if (open) openKeys.add(key);
            else openKeys.delete(key);
            saveKeys();
        },
        snapshot: function () { return Array.from(openKeys).sort(); },
        load: function (keys) {
            openKeys = keySet(keys);
            saveKeys();
            rereadParts();
        }
    };

    global.addEventListener("storage", function (e) {
        if (e.key !== null && e.key !== FOLD_STORE) return;
        openKeys = storedKeys();
        rereadParts();
    });

    // The chevron of a fold part (ControllerIcons.xaml 552-557): a 10 by 10
    // path, stroked 1.4 with round ends.
    function foldChevron() {
        var s = document.createElementNS(NS, "svg");
        s.setAttribute("class", "fold-chevron");
        s.setAttribute("viewBox", "0 0 10 10");
        s.setAttribute("aria-hidden", "true");
        s.setAttribute("focusable", "false");
        var p = document.createElementNS(NS, "path");
        p.setAttribute("d", "M 3,1 L 7,5 L 3,9");
        s.appendChild(p);
        return s;
    }

    // A geometry as WPF's Path draws one with Stretch="Uniform" in a square
    // (wpf src/.../System/Windows/Shapes/Shape.cs 574-673): the geometry's
    // bounds scaled to the square less the stroke, set at its top left in
    // by half the stroke, and the stroke not scaled. A shape with no stroke
    // fills the square.
    var boundsSeen = {};

    function pathBounds(d) {
        if (boundsSeen[d]) return boundsSeen[d];
        var s = document.createElementNS(NS, "svg");
        s.setAttribute("style", "position:absolute;left:-10000px;top:0;width:1px;height:1px;visibility:hidden");
        var p = document.createElementNS(NS, "path");
        p.setAttribute("d", d);
        s.appendChild(p);
        document.body.appendChild(s);
        var b = p.getBBox();
        s.remove();
        return (boundsSeen[d] = { x: b.x, y: b.y, width: b.width, height: b.height });
    }

    function shapeIcon(d, size, stroke) {
        var b = pathBounds(d);
        var room = Math.max(size - stroke, 0);
        var sx = b.width > 0 ? room / b.width : Infinity, sy = b.height > 0 ? room / b.height : Infinity;
        var scale = Math.min(sx, sy);
        if (!isFinite(scale) || scale <= 0) scale = 1;
        var unit = 1 / scale;
        var s = document.createElementNS(NS, "svg");
        s.setAttribute("width", size);
        s.setAttribute("height", size);
        s.setAttribute("viewBox", [b.x - stroke / 2 * unit, b.y - stroke / 2 * unit, size * unit, size * unit].join(" "));
        s.setAttribute("aria-hidden", "true");
        s.setAttribute("focusable", "false");
        var p = document.createElementNS(NS, "path");
        p.setAttribute("d", d);
        if (stroke) {
            p.setAttribute("fill", "none");
            p.setAttribute("stroke", "currentColor");
            p.setAttribute("stroke-width", stroke);
            p.setAttribute("stroke-linecap", "round");
            p.setAttribute("stroke-linejoin", "round");
            p.setAttribute("vector-effect", "non-scaling-stroke");
        } else {
            p.setAttribute("fill", "currentColor");
        }
        s.appendChild(p);
        return s;
    }
    UI.shapeIcon = shapeIcon;

    // FoldPart (PadForge Controls/FoldPart.cs 11-146): a part that opens in
    // place. With data-state-key it opens as CardFoldState holds and stores
    // what the user does. With none it opens closed and is not stored
    // (20-22). Reading the stored state stores nothing (33-35, 64-71).
    // showForSearch() opens or closes it without storing, and endSearch()
    // puts it back (73-88). A closed part's settings are hidden from screen
    // readers too (110-145). The part says "toggle" with detail.expanded.
    var foldCount = 0;

    function foldPart(el, head, body, sync) {
        var reading = false;
        el.classList.add("fold-part");
        body.id = body.id || "fold-body-" + (++foldCount);
        head.setAttribute("aria-controls", body.id);

        function show(open) {
            open = !!open;
            var was = el.classList.contains("expanded");
            el.classList.toggle("expanded", open);
            head.setAttribute("aria-expanded", open ? "true" : "false");
            body.hidden = !open;
            if (was === open) return;
            if (!reading) UI.CardFoldState.set(el.getAttribute("data-state-key"), open);
            fire(el, "toggle", { expanded: open });
        }

        function quietly(open) {
            reading = true;
            try { show(open); } finally { reading = false; }
        }

        function read() {
            var key = el.getAttribute("data-state-key");
            if (key) quietly(UI.CardFoldState.isOpen(key));
        }

        el.boxFold = {
            expand: show,
            get expanded() { return el.classList.contains("expanded"); },
            read: read,
            showForSearch: quietly,
            endSearch: function () {
                if (el.getAttribute("data-state-key")) read();
                else quietly(false);
            },
            sync: sync
        };
        head.addEventListener("click", function () {
            if (el.getAttribute("data-can-open") === "false") return;
            show(!el.classList.contains("expanded"));
        });
        sync();
        quietly(false);
        read();
    }

    // What the page wrote inside a part: its Reset All (data-part="action"),
    // its switch (data-part="switch") and the rest, its settings.
    function foldPieces(el) {
        var pieces = { action: null, sw: null, body: h("div", "fold-body") };
        while (el.firstChild) {
            var c = el.firstChild;
            var part = c.nodeType === 1 ? c.getAttribute("data-part") : null;
            if (part === "action" && !pieces.action) pieces.action = el.removeChild(c);
            else if (part === "switch" && !pieces.sw) pieces.sw = el.removeChild(c);
            else pieces.body.appendChild(c);
        }
        return pieces;
    }

    function foldLine() {
        var line = h("div", "fold-line");
        var head = h("button", "fold-head");
        head.type = "button";
        line.appendChild(head);
        return { line: line, head: head };
    }

    // The words of a part's line and its button's names for a screen
    // reader: the title as its name, the hint as its help and the
    // description as its tooltip (ControllerIcons.xaml 537-543).
    function foldWords(el, head, header, hint, summary) {
        var title = el.getAttribute("data-header") || "";
        header.textContent = title;
        hint.textContent = el.getAttribute("data-hint") || "";
        if (summary) summary.textContent = el.getAttribute("data-summary") || "";
        head.setAttribute("aria-label", title);
        var help = el.getAttribute("data-hint");
        if (help) head.setAttribute("aria-description", help);
        else head.removeAttribute("aria-description");
        var tip = el.getAttribute("data-description");
        if (tip) head.title = tip;
        else head.removeAttribute("title");
    }

    // Who reads the line to a screen reader: its button, which carries the
    // title and the hint, or, on a line that cannot open, the words
    // themselves, since that line offers no way to open it (FoldPart.cs
    // 129-134) and its name still stands.
    function foldVoice(head, words, byHead) {
        if (byHead) head.removeAttribute("aria-hidden");
        else head.setAttribute("aria-hidden", "true");
        words.forEach(function (w) {
            if (byHead) w.setAttribute("aria-hidden", "true");
            else w.removeAttribute("aria-hidden");
        });
    }

    // FoldCard (FoldPart.cs 148-317; ControllerIcons.xaml 507-609, and
    // PartLine, 849-987, with the part-line class).
    kinds.FoldCard = function (el) {
        var pieces = foldPieces(el);
        var parts = foldLine();
        var line = parts.line, head = parts.head;
        var partLine = el.classList.contains("part-line");
        var icon = partLine ? h("span", "fold-icon") : null;
        var chevron = foldChevron();
        var header = h("span", "fold-header");
        var hint = h("span", "fold-hint");
        var summary = h("span", "fold-summary");
        var end = h("span", "fold-end");
        if (pieces.action) end.appendChild(pieces.action);
        if (pieces.sw) end.appendChild(pieces.sw);
        if (icon) line.appendChild(icon);
        if (!partLine) line.appendChild(chevron);
        [header, hint, summary, end].forEach(function (e) { line.appendChild(e); });
        if (partLine) line.appendChild(chevron);
        el.appendChild(line);
        el.appendChild(pieces.body);
        el.classList.add("fold-card");

        // The icon of a feature line (884-894): a Fluent symbol 18 high in
        // the glyph's place (data-symbol), or a geometry 17 square
        // (data-d), filled, or stroked 1.5 with data-stroked.
        var drawn = null;
        function drawIcon() {
            if (!icon) return;
            var want = [el.getAttribute("data-symbol") || "", el.getAttribute("data-d") || "", el.hasAttribute("data-stroked")].join("|");
            if (want === drawn) return;
            drawn = want;
            icon.textContent = "";
            var name = el.getAttribute("data-symbol"), d = el.getAttribute("data-d");
            if (name) icon.appendChild(symbol(name, 18));
            if (d) icon.appendChild(shapeIcon(d, 17, el.hasAttribute("data-stroked") ? 1.5 : 0));
            icon.hidden = !name && !d;
        }

        // data-can-open="false" is a line with nothing to open: no
        // chevron, no settings under it, and its name takes no click and
        // no Tab stop (973-982).
        function sync() {
            foldWords(el, head, header, hint, summary);
            drawIcon();
            var canOpen = el.getAttribute("data-can-open") !== "false";
            head.tabIndex = canOpen ? 0 : -1;
            foldVoice(head, [header, hint], canOpen);
        }

        foldPart(el, head, pieces.body, sync);
    };

    // MoreRow (FoldPart.cs 319-338; ControllerIcons.xaml 611-678): the row
    // at a card's foot that opens the rest of its settings under itself.
    // The more-card-row class gives MoreCardRow (680-737). data-foot="false"
    // is IsFoot off.
    kinds.MoreRow = function (el) {
        var body = h("div", "fold-body");
        while (el.firstChild) body.appendChild(el.firstChild);
        var parts = foldLine();
        var header = h("span", "fold-header");
        var hint = h("span", "fold-hint");
        parts.line.appendChild(foldChevron());
        parts.line.appendChild(header);
        parts.line.appendChild(hint);
        el.appendChild(parts.line);
        el.appendChild(body);
        el.classList.add("more-row");
        foldPart(el, parts.head, body, function () {
            foldWords(el, parts.head, header, hint, null);
            foldVoice(parts.head, [header, hint], true);
        });
    };

    // PadForge's words by their Strings.resx key, from the shell when it is
    // there, else the English ones.
    var ENGLISH = {
        Common_Reset: "Reset",                      // Strings.resx 4446
        Pad_ResetSection_Format: "Reset {0}",       // 2087
        Pad_ResetAll: "Reset All"                   // 2400
    };
    function word(key) {
        var w = global.BoxShell && global.BoxShell.words;
        return (w && w[key]) || ENGLISH[key];
    }

    // The glyph E72C (Segoe MDL2 Assets, which cannot ship) drawn at 12 is
    // 12 across. ArrowClockwise24 stands in, its ink 0.76 of its box, so 16.
    var RESET_GLYPH = 16;

    // SettingResetButton.cs 38-45: "Reset" and the setting's label, its
    // closing colon or ellipsis taken off, or "Reset" alone.
    function resetTip(label) {
        label = (label || "").trim();
        if (!label) return word("Common_Reset");
        label = label.replace(/[:\uff1a\u2026]+$/, "").trim();
        if (label.slice(-3) === "...") label = label.slice(0, -3).trim();
        return word("Pad_ResetSection_Format").replace("{0}", function () { return label; });
    }

    // ResetButton (PadPage.xaml 277-290) and SettingResetButton (App.xaml
    // 753-764, Controls/SettingResetButton.cs): a quiet reset holding the
    // reset glyph. Its tooltip is "Reset", or "Reset" and data-setting-label
    // (SettingLabel), or the title the page wrote. A screen reader reads the
    // tooltip (App.xaml 756). Write it as a button.ui-button.quiet-reset.
    function resetButton(el) {
        if (!el.querySelector(".ui-symbol")) el.appendChild(symbol("ArrowClockwise24", RESET_GLYPH));
        // boxResetTip is the tooltip this code last wrote, so a title the
        // page wrote is never taken for one and replaced.
        function sync() {
            if (el.hasAttribute("data-setting-label")) el.title = el.boxResetTip = resetTip(el.getAttribute("data-setting-label"));
            else if (!el.title || el.boxResetTip === el.title) el.title = el.boxResetTip = resetTip("");
            el.setAttribute("aria-label", el.title);
        }
        el.boxReset = { sync: sync };
        sync();
    }
    kinds.ResetButton = resetButton;
    kinds.SettingResetButton = resetButton;

    // ResetAllNameConverter.cs 33-53: the section a tooltip names where the
    // format holds {0}, or the tooltip whole when the format does not fit.
    function resetSection(tip, format) {
        var at = format.indexOf("{0}");
        if (at < 0) return tip;
        var lead = format.slice(0, at), tail = format.slice(at + 3);
        if (tip.length > lead.length + tail.length && tip.indexOf(lead) === 0 && tip.slice(tip.length - tail.length) === tail)
            return tip.slice(lead.length, tip.length - tail.length);
        return tip;
    }

    // AccessibleNames.cs 480-483, 814-815, 871-877: readable words of at
    // most 48 characters with no sentence end in them.
    function isPhrase(text) {
        return !!text && !!text.trim() && text !== "%" && !/[\ue000-\uf8ff]/.test(text) &&
            text.length <= 48 && !/[.!?\u3002\uff01\uff1f\u061f\u0964]/.test(text);
    }

    // ResetAllButton (App.xaml 765-796): the quiet look in words. A screen
    // reader reads its words and then the section its tooltip names,
    // "Reset All, Left Thumbstick", so one card's from the next
    // (ResetAllNameConverter.cs 27-39). With other words, or a tooltip that
    // is a sentence or missing, it reads its words. Write it as a
    // button.ui-button.quiet-reset.reset-all, its tooltip in its title.
    kinds.ResetAllButton = function (el) {
        function sync() {
            var words = el.textContent.trim(), tip = el.title;
            var name = "";
            if (words && tip && tip.trim() && words === word("Pad_ResetAll")) {
                var section = resetSection(tip, word("Pad_ResetSection_Format"));
                if (section !== tip || isPhrase(tip)) name = words + ", " + section;
            }
            if (name) el.setAttribute("aria-label", name);
            else el.removeAttribute("aria-label");
        }
        el.boxReset = { sync: sync };
        sync();
    };

    // Slider (EmberSlider, PadForge App.xaml 1277-1367): the side before
    // the thumb is filled to the value. --fill is the value's place from 0
    // to 1. It follows the user's drag and keys through the input event,
    // and a value set in script through the slider's value and
    // valueAsNumber, which upgrade wraps. After changing min or max, call
    // BoxUI.refresh(slider).
    var inputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    var inputNumber = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "valueAsNumber");

    function sliderFill(el) {
        var min = parseFloat(el.min), max = parseFloat(el.max), v = parseFloat(inputValue.get.call(el));
        if (isNaN(min)) min = 0;
        if (isNaN(max)) max = 100;
        var f = max > min ? (v - min) / (max - min) : 0;
        el.style.setProperty("--fill", String(isNaN(f) ? 0 : Math.min(1, Math.max(0, f))));
    }

    function slider(el) {
        if (!el.boxSlider) {
            el.boxSlider = true;
            Object.defineProperty(el, "value", {
                configurable: true,
                get: function () { return inputValue.get.call(this); },
                set: function (v) { inputValue.set.call(this, v); sliderFill(this); }
            });
            Object.defineProperty(el, "valueAsNumber", {
                configurable: true,
                get: function () { return inputNumber.get.call(this); },
                set: function (v) { inputNumber.set.call(this, v); sliderFill(this); }
            });
        }
        sliderFill(el);
    }

    document.addEventListener("input", function (e) {
        var t = e.target;
        if (t && t.classList && t.classList.contains("ui-slider")) sliderFill(t);
    }, true);

    // Upgrades every control under root, root itself included, that has
    // not been upgraded yet, and every slider.
    UI.upgrade = function (root) {
        root = root || document;
        var els = Array.prototype.slice.call(root.querySelectorAll("[data-ui]"));
        if (root.matches && root.matches("[data-ui]")) els.unshift(root);
        for (var i = 0; i < els.length; i++) {
            var el = els[i];
            if (el.hasAttribute("data-ui-done")) continue;
            var kind = kinds[el.getAttribute("data-ui")];
            el.setAttribute("data-ui-done", "");
            if (kind) kind(el);
            else if (global.console) console.warn("No control named " + el.getAttribute("data-ui"));
        }
        if (root.matches && root.matches("input.ui-slider")) slider(root);
        var sliders = root.querySelectorAll("input.ui-slider");
        for (var k = 0; k < sliders.length; k++) slider(sliders[k]);
    };

    // Redraws a control from what the page set on it: a Slider after its
    // min or max changed, a ComboBox's select after its options or value
    // changed, a ToggleSwitch after its box was checked in code, a
    // FoldCard or MoreRow after its data attributes changed, a reset
    // button after its label, title or words changed.
    UI.refresh = function (el) {
        if (el.classList && el.classList.contains("ui-slider") && el.tagName === "INPUT") slider(el);
        else if (el.boxReset) el.boxReset.sync();
        else if (el.boxFold) el.boxFold.sync();
        else if (el.boxCombo) el.boxCombo.refresh();
        else if (el.closest && el.closest(".ui-toggle") && el.closest(".ui-toggle").boxToggle) el.closest(".ui-toggle").boxToggle.sync();
        else if (el.boxToggle) el.boxToggle.sync();
    };

    UI.kinds = kinds;
    global.BoxUI = UI;
})(window);
