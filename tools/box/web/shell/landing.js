// Takes a result of Search to its place and never runs it, as PadForge's
// SearchNavigator does (Search/SearchNavigator.cs): the page opens on it, the
// More rows and folded cards over it open, it is scrolled to 96 under the top of
// its column and ringed for a moment, and its input takes the focus.
//
// The box names a place in words (model/PageRoot.Search.cs): the page, the
// section or group, the card's title, the label, the words after the label, and
// which of several labels that read the same. Each page draws PadForge's words,
// so the label is found by them (SearchLocator), in whatever language is picked.
(function (global) {
    "use strict";
    var S = global.BoxShell;

    function model() { return global.padforge && global.padforge.model; }
    function root() { var m = model(); return m && m.root(); }
    function byId(id) { var m = model(); return m && id !== undefined ? m.byId(id) : null; }

    // -- Finding a label --

    // PadForge's words write an ampersand as one, and a picture font's
    // characters stand beside some of them.
    function clean(s) { return (s || "").replace(/\s+/g, " ").trim(); }

    // The text an element holds itself, not its children's.
    function ownText(el) {
        var s = "";
        for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3) s += n.nodeValue;
        return clean(s);
    }

    // Whether an element is laid out, or would be once the folds over it
    // open.
    function stands(el, top) {
        if (el.getClientRects().length) return true;
        var folded = false;
        for (var at = el; at && at !== top; at = at.parentElement) {
            if (global.getComputedStyle(at).display !== "none") continue;
            var fold = at.parentElement && at.parentElement.closest(".fold-part");
            if (!fold || !fold.boxFold || fold.boxFold.expanded || !at.classList.contains("fold-body")) return false;
            folded = true;
        }
        return folded || !!(el.parentElement && el.closest(".fold-body"));
    }

    // Every element under one that reads the words, in the page's order. A
    // list's own choices are values and no labels.
    function reads(scope, words) {
        var out = [], walk = document.createTreeWalker(scope, 1, {
            acceptNode: function (el) {
                return /^(SELECT|OPTION|svg|SCRIPT|STYLE)$/.test(el.tagName) || el.getAttribute("role") === "listbox" ? 2 : 1;
            }
        });
        for (var el = walk.currentNode; el; el = walk.nextNode()) {
            var own = ownText(el);
            if (own === words) out.push(el);
            else if (own && own.length < words.length && words.indexOf(own) >= 0 && el.childElementCount && clean(el.textContent) === words) out.push(el);
        }
        return out;
    }

    var BUTTON = "button, a[href], [role=button], [role=menuitem], [role=link]";

    // The card an element sits in: a fold card, or a box with PadForge's rim
    // and corners, which is what SearchLocator.TargetOf looks for.
    function cardOf(el, top) {
        for (var at = el; at && at !== top; at = at.parentElement) {
            if (at.classList.contains("fold-card")) return at;
            if (at === el || at.matches(BUTTON)) continue;
            var style = global.getComputedStyle(at);
            if (parseFloat(style.borderTopLeftRadius) >= 8 && parseFloat(style.borderTopWidth) > 0) return at;
        }
        return null;
    }

    function inCard(scope, found, title) {
        if (!title) return found;
        var cards = reads(scope, title).map(function (t) { return cardOf(t, scope); }).filter(Boolean);
        return found.filter(function (el) { return cards.some(function (c) { return c.contains(el); }); });
    }

    // How far up from an element the words stand beside it.
    function apart(el, words, top) {
        var n = 0;
        for (var at = el.parentElement; at && at !== top; at = at.parentElement, n++)
            if (reads(at, words).some(function (t) { return t !== el && !t.contains(el); })) return n;
        return 1e6;
    }

    function find(scope, go) {
        var words = clean(go.label);
        if (!scope || !words) return null;
        var found = reads(scope, words).filter(function (el) { return stands(el, scope); });
        var buttons = found.map(function (el) { return el.closest(BUTTON); })
            .filter(function (b, i, all) { return b && scope.contains(b) && all.indexOf(b) === i; });
        if (go.button) found = buttons;
        else {
            // A picked segment or a tab reads a setting's words too.
            var plain = found.filter(function (el) { return !el.closest(BUTTON) || el.closest(".fold-head"); });
            if (plain.length) found = plain;
        }
        // A picture button and a row with no label of its own have their words
        // as their name.
        if (!found.length) {
            var named = Array.prototype.filter.call(scope.querySelectorAll("[aria-label]"), function (el) { return stands(el, scope); });
            found = named.filter(function (el) { return clean(el.getAttribute("aria-label")) === words; });
            if (!found.length) found = named.filter(function (el) { return clean(el.getAttribute("aria-label")).indexOf(words) >= 0; });
        }
        if (go.kind === "Card") {
            var titles = found.filter(function (el) { return cardOf(el, scope); });
            if (titles.length) found = titles;
        }
        var narrowed = inCard(scope, found, clean(go.card));
        if (narrowed.length) found = narrowed;
        // A setting can read the same words as the title of its card, which
        // stands over it (SearchLocator.Find counts the two together).
        if (go.kind !== "Card" && !go.button && clean(go.card) === words) {
            var labels = found.filter(function (el) {
                var card = cardOf(el, scope);
                return !card || found.filter(function (o) { return card.contains(o); })[0] !== el;
            });
            if (labels.length) found = labels;
        }
        if (go.qualifier && found.length > 1) {
            var beside = found.map(function (el) { return apart(el, clean(go.qualifier), scope); }), least = Math.min.apply(null, beside);
            if (least < 1e6) found = found.filter(function (_, i) { return beside[i] === least; });
        }
        return found.length ? found[Math.min(go.nth || 0, found.length - 1)] : null;
    }

    // What opens the menu a menu item stands in (MenuOwnerOf): the button that
    // has it, by PadForge's name for the button, and for a menu each item of a
    // list has of its own, the first item. A menu is in the page only while it
    // is open.
    var MENUS = {
        PadMoreButton: ".pad-more", ListMoreButton: ".pm-more", MacroListMoreButton: ".macros-list-more",
        MacroMoreButton: ".macros-head-more", MenuMoreButton: ".macros-head-more",
        ProfileListBox: ".pr-more", ShiftLayerTabStrip: ".pm-layertabs .segment"
    };
    function menuButton(scope, go) {
        var name = MENUS[go.list || go.owner];
        return name && Array.prototype.filter.call(scope.querySelectorAll(name), function (el) { return el.getClientRects().length; })[0] || null;
    }

    // -- Landing --

    var INPUT = "input, select, textarea, [role=slider], [role=switch], [role=combobox], [role=checkbox], [role=spinbutton], [role=radiogroup]";
    function resets(el) { return el.classList.contains("setting-reset") || el.classList.contains("quiet-reset"); }

    // The row a label belongs to, the card for a card, the button for an
    // action (SearchLocator.TargetOf).
    function targetOf(el, go, scope) {
        if (go.kind === "Card") return cardOf(el, scope) || el;
        if (go.button) return el;
        var row = el.closest(".setting-row");
        if (row && scope.contains(row)) return row;
        var card = cardOf(el, scope);
        for (var at = el; at && at !== scope && at !== card; at = at.parentElement)
            if (at.matches(INPUT) || at.querySelector(INPUT)) return at;
        return el.parentElement && el.parentElement !== scope ? el.parentElement : el;
    }

    // Opens every More row and folded card over the target, as a press on
    // each would (OpenFolds).
    function openFolds(target, top) {
        for (var at = target.parentElement; at && at !== top; at = at.parentElement)
            if (at.boxFold && !at.boxFold.expanded) at.boxFold.expand(true);
    }

    function scrollerOf(el) {
        for (var at = el.parentElement; at; at = at.parentElement)
            if (at.scrollHeight > at.clientHeight + 1 && /auto|scroll/.test(global.getComputedStyle(at).overflowY)) return at;
        return null;
    }

    // ScrollTo: the target's top 96 under the top of its column.
    function scrollTo(target) {
        var scroll = scrollerOf(target);
        if (scroll) scroll.scrollTop += target.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 96;
    }

    // SearchLandingAdorner: 2 of ember, corners of 8, 4 outside the target.
    // It holds 1.2 s and fades over 0.4 s, or shows 1.6 s and goes where the
    // visitor asked for no motion (landing.css).
    var ring = null;
    function dropRing() {
        if (ring) ring.remove();
        ring = null;
    }
    function ringOn(target) {
        dropRing();
        var mine = ring = S.h("div", "landing-ring");
        mine.setAttribute("aria-hidden", "true");
        document.body.appendChild(mine);
        var until = performance.now() + 1600;
        (function follow() {
            if (ring !== mine) return;
            if (performance.now() >= until || !target.isConnected) { dropRing(); return; }
            var r = target.getBoundingClientRect();
            mine.style.left = r.left - 5 + "px";
            mine.style.top = r.top - 5 + "px";
            mine.style.width = r.width + 10 + "px";
            mine.style.height = r.height + 10 + "px";
            global.requestAnimationFrame(follow);
        })();
    }

    // FocusIn: a card takes no focus, an action's button takes it itself,
    // and a row gives it to its input. A controller's Preset and Layout stand
    // in one row, so there the input after the label takes it.
    function focusIn(target, go, label) {
        if (go.kind === "Card") return;
        var inputs = Array.prototype.filter.call(target.querySelectorAll(INPUT + ", button"), function (el) {
            return !el.disabled && !resets(el) && !el.classList.contains("fold-head") && el.getClientRects().length;
        });
        var after = target.classList.contains("setting-row") ? [] : inputs.filter(function (el) {
            return el.matches(INPUT) && label.compareDocumentPosition(el) & 4;
        });
        var input = go.button || go.kind === "MenuItem" || target.matches(INPUT) ? target : after[0] || inputs[0];
        if (input && input.getAttribute("role") === "radiogroup") input = input.querySelector("[aria-checked=true]") || input.querySelector(BUTTON) || input;
        if (input && !input.disabled) input.focus({ preventScroll: true });
    }

    // A page draws itself over some frames, and a controller's page waits for
    // the box's answer to its tab. So the landing looks again each frame until
    // the place is there and holds still, for three seconds at most. A press,
    // a wheel's turn, a key or another landing ends it.
    var current = 0;
    ["pointerdown", "wheel", "keydown"].forEach(function (t) {
        global.addEventListener(t, function (e) { if (!e.repeat) current++; }, { capture: true, passive: true });
    });
    function whenFound(look, then, missed) {
        var mine = ++current, until = performance.now() + 3000, last = null, still = 0;
        (function again() {
            if (mine !== current) return;
            var el = null;
            try { el = look(); } catch (e) { console.error("a landing's look failed", e); }
            var place = el && el.getBoundingClientRect(), now = el ? [place.top, place.left, place.height].join() : null;
            still = el && el === (last && last.el) && now === last.now ? still + 1 : 0;
            last = { el: el, now: now };
            if (el && still >= 2) { then(el); return; }
            if (performance.now() > until) { if (missed) missed(); return; }
            global.requestAnimationFrame(again);
        })();
    }

    // The part of the page a place is looked for in, once it shows.
    function scopeOf(go) {
        var page = document.getElementById("page-" + go.page.toLowerCase());
        if (!page || page.hidden) return null;
        if (go.page === "Pad") {
            var P = global.padforge.pad;
            if (S.padIndex() !== go.pad || (go.section !== undefined && P.picked !== go.section)) return null;
            return go.tab !== undefined && P.groupOfTab(go.tab) || page;
        }
        if (go.page === "Settings") return go.group ? global.padforge.settings.group(go.group) : page;
        if (go.page === "Extras") return go.extra ? global.padforge.extras.page(go.extra) : page;
        return page;
    }

    function land(go, focus) {
        var opened = false;
        whenFound(function () {
            // The group opens once, as the page shows (SettingsPage.Reveal).
            if (go.page === "Settings" && go.group && !opened) {
                var shown = document.getElementById("page-settings");
                if (!shown || shown.hidden) return null;
                opened = global.padforge.settings.open(go.group);
            }
            var scope = scopeOf(go);
            if (!scope) return null;
            if (go.option) scope = global.padforge.mappings.openRow(byId(go.row));
            if (!scope) return null;
            return go.kind === "MenuItem" ? menuButton(scope, go) : find(scope, go);
        }, function (el) {
            var scope = scopeOf(go) || document.body;
            var target = go.kind === "MenuItem" ? el : targetOf(el, go, scope);
            openFolds(target, scope);
            // The folds take a frame to lay out what they open.
            var mine = current;
            global.requestAnimationFrame(function () {
                if (mine !== current || !target.isConnected) return;
                scrollTo(target);
                ringOn(target);
                focusIn(target, go, el);
                S.landed = { go: go, target: target, label: el };
            });
        }, function () {
            S.landed = { go: go, target: null };
            if (go.page === "Pad" && focus) global.padforge.pad.focusSection();
        });
    }

    function padAt(index) {
        var r = root();
        return ((r && r.Pads) || []).filter(function (p) { return p && p.PadIndex === index; })[0] || null;
    }

    // A controller's page on a section or a tab. A section opened from the
    // keyboard gives its first control the focus (TakeSectionFocus).
    function openPad(index, focus, then) {
        S.go("#/pad/" + (index + 1));
        whenFound(function () {
            var page = document.getElementById("page-pad"), pad = padAt(index);
            return page && !page.hidden && S.padIndex() === index && pad && global.padforge.pad.followsBox(pad) ? page : null;
        }, function () { then(padAt(index)); });
    }

    // Opens a result (SearchNavigator.Open). focus says the keyboard opened
    // it, not the pointer.
    S.land = function (go, focus) {
        S.landed = null;
        switch (go.to) {
            case "Page":
                S.go("#/" + go.tag.toLowerCase());
                return;
            case "Controller":
                S.go("#/pad/" + (go.pad + 1), focus);
                return;
            case "AddController":
                S.openAddController(document.getElementById("tb-search"));
                return;
            case "Device":
                S.go("#/devices");
                var picked = false;
                whenFound(function () {
                    var device = byId(go.id), shown = document.getElementById("page-devices");
                    if (!device || !shown || shown.hidden) return null;
                    picked = picked || global.padforge.devices.pick(device);
                    return picked ? global.padforge.devices.show(device) : null;
                }, function (row) {
                    row.scrollIntoView({ block: "nearest" });
                    S.landed = { go: go, target: row };
                });
                return;
            case "Profile":
                S.go("#/profiles");
                whenFound(function () { return byId(go.id) && global.padforge.profiles.show(byId(go.id)); }, function (card) {
                    card.scrollIntoView({ block: "nearest" });
                    S.landed = { go: go, target: card };
                });
                return;
            case "Macro":
                openPad(go.pad, focus, function (pad) {
                    global.padforge.pad.goToSection(pad, 5);
                    var macro = byId(go.id);
                    if (macro) model().set(pad, "SelectedMacro", macro);
                    if (focus) global.padforge.pad.focusSection();
                    S.landed = { go: go, target: document.getElementById("page-pad") };
                });
                return;
            case "Plugin":
                S.extrasOpenKey = "Plugins";
                S.go("#/extras");
                return;
            case "Docs":
                global.open("https://padforge.org/docs/embedded/?q=" + encodeURIComponent((go.query || "").trim()), "_blank", "noopener");
                return;
        }
        switch (go.page) {
            case "Pad":
                openPad(go.pad, focus, function (pad) {
                    var P = global.padforge.pad;
                    // What names no tab, such as an item of a macro's menu, is
                    // on the section that shows it.
                    if (go.tab !== undefined && go.kind !== "Section") P.goToTab(pad, go.tab);
                    else if (go.section !== undefined) P.goToSection(pad, go.section);
                    if (go.kind === "Section" || go.kind === "Part") {
                        if (focus) P.focusSection();
                        S.landed = { go: go, target: document.getElementById("page-pad") };
                    } else land(go, focus);
                });
                return;
            case "Settings":
                S.go("#/settings");
                break;
            case "Extras":
                if (go.extra) S.extrasOpenKey = go.extra;
                S.go("#/extras");
                if (go.kind === "Extra") return;
                break;
            default:
                S.go("#/" + go.page.toLowerCase());
        }
        land(go, focus);
    };
    // The page-check scripts look a place up without going to it.
    S.landing = { find: find, scopeOf: scopeOf, menuButton: menuButton };
})(window);
