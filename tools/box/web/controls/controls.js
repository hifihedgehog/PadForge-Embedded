// The shared controls: WPF-UI 4.3.0's controls as PadForge's pages use them
// (PadForge bb59658c8), each named after its WPF-UI class, so a page can
// port its XAML element by element. A page writes a control's HTML, which
// web/README.md gives for each one, and calls BoxUI.upgrade(root) once
// that HTML is in the document. Button, CardControl, Slider and the plain
// ToggleSwitch are CSS alone (controls.css). The others take their
// behavior here, from the element's data-ui attribute.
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

    // Upgrades every control under root that has not been upgraded yet.
    UI.upgrade = function (root) {
        var els = (root || document).querySelectorAll("[data-ui]");
        for (var i = 0; i < els.length; i++) {
            var el = els[i];
            if (el.hasAttribute("data-ui-done")) continue;
            var kind = kinds[el.getAttribute("data-ui")];
            el.setAttribute("data-ui-done", "");
            if (kind) kind(el);
            else if (global.console) console.warn("No control named " + el.getAttribute("data-ui"));
        }
    };

    // Redraws a control from what the page set on it: a ComboBox's select
    // after its options or value changed, a ToggleSwitch after its box was
    // checked in code.
    UI.refresh = function (el) {
        if (el.boxCombo) el.boxCombo.refresh();
        else if (el.closest && el.closest(".ui-toggle") && el.closest(".ui-toggle").boxToggle) el.closest(".ui-toggle").boxToggle.sync();
        else if (el.boxToggle) el.boxToggle.sync();
    };

    UI.kinds = kinds;
    global.BoxUI = UI;
})(window);
