// Checks the page at the width of a phone held upright: 360, 390 and 430
// pixels, and 320 for the pane alone. Below 900 the pane folds as WinUI's
// NavigationView does in its Minimal form (setPane, shell/shell.js, and the
// narrow part of shell/shell.css), and the page has the whole width.
// - The pane takes no room and no press while it is folded, and its button
//   opens it over the page with every entry in reach.
// - An entry closes it, the entry of the page that shows included, and so do
//   a press beside it, which reaches nothing under it, Escape, Search and
//   Add a Controller. Opened from the keyboard, it takes the focus and gives
//   it back to its button.
// - A controller's type bar opens under its entry and inside the window, and
//   the pane stays open for it.
// - A device dragged from the Devices page opens the pane, and its drop on a
//   controller assigns it. A controller dragged out of the pane over the
//   Devices page folds it, and its drop on a device assigns that.
// - From 900 up the pane stands beside the page, without its button.
// - At each width, each page's controls stand inside the page or inside a
//   part that scrolls sideways, and no page scrolls sideways as a whole:
//   Home, Devices, Profiles, Extras, each group of Settings, About, and each
//   section of a controller's page with its folds open, Mappings once with a
//   row of its list open and once with that control picked in the picture.
//   Under another language than English, no words show in English that the
//   box has a translation for.
//   No words are cut off without an ellipsis, and no two parts stand on each
//   other.
//   So do each extra's own page and four windows: New Profile, Get Profiles,
//   Custom Formats and Chat Commands. No sentence stands in a column so
//   narrow that it breaks after each word.
// - The head of a controller's page scrolls away and the sections' line stays,
//   and a picked section starts at its top with the head where it was.
//   A page too short to scroll its head away skips that.
// A phone's device drives the controller, with the motion sensors and the
// touchpad a phone has, so each section shows its cards for both. The run
// joins the box's Web Controller for it as webcontroller-slot.js does, on
// the port --set gives as "port" (8081 unless given), so it needs
// box-click's --ignore-certificate-errors.
// With "kinds" in --set, a list of controller types as CreateController
// names them, the run then makes a controller of each and walks its sections
// at each width. "only": "kinds" leaves the rest out, and "pages"
// the pane's part. With "scan", a list of widths, each place is measured at
// each of them too: a layout that changes at one width can fail for a few
// pixels beside it. With "device", a part of the name of a device that is
// there, the controllers of "kinds" and the Devices page get that device in
// place of the phone.
// Some rows have parts that only a choice brings, so for the run Settings
// keeps the last 60 seconds, which shows Save the Last 60 Seconds, has a
// custom polling rate, and drives a Novint Falcon, whose row then says that
// there is no library. New Profile stands with More open and Custom Rate
// picked.
// The run makes its controllers and deletes them, and puts the Web
// Controller back. The notes give widths, counts and the page's own class
// names only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("shell/shell.js");
    var startHash = location.hash, made = -1, asked = null, holding = false, chosen = [];
    var phone = null, phoneRow = null, playing = null, phoneBeat = 0, web0 = null, PORT = args.port || 8081;

    // PadForge's words for the buttons that open the windows and leave them,
    // in the page's language.
    var W = window.BoxWords({
        Common_Cancel: "Cancel",
        Common_Close: "Close",
        Profiles_New: "New Profile",
        GetProfiles_Title: "Get Profiles",
        Dashboard_GameTelemetryFormats: "Custom Formats" + String.fromCharCode(0x2026),
        TwitchChat_ManageButton: "Manage Chat Commands"
    });

    function $(id) { return document.getElementById(id); }
    function box(el) { return el.getBoundingClientRect(); }
    function each(sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }
    // The parts that scroll a page's own rows. They scroll down only.
    var ROWS = ".page, .shell-dialog, .pad-section-host, .pv-scroll, .dv-body";
    function shot(name) { if (typeof window.cdpShot === "function") window.cdpShot(JSON.stringify({ name: name })); }
    function open() { return $("tb-pane").getAttribute("aria-expanded") === "true"; }
    function name(el) {
        var c = typeof el.className === "string" ? el.className.trim().split(/\s+/).slice(0, 3).join(".") : "";
        var said = "";
        // A scan names the part it stands in as well, and the words.
        if (args.scan && !el.matches(ROWS)) {
            for (var p = el.parentElement, n = 0; p && n < 2 && !p.matches(ROWS); p = p.parentElement) {
                var of = typeof p.className === "string" ? p.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
                if (of) { said += " in " + of; n++; }
            }
            said += " (" + el.textContent.trim().slice(0, 24) + ")";
        }
        return el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (c ? "." + c : "") + said;
    }

    // A phone joins the Web Controller, turned a little and with a finger on
    // its touchpad, and stays until the run ends.
    function engine() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function devices() { var r = M.root(); return r && r.Devices && Array.isArray(r.Devices.Devices) ? r.Devices.Devices : []; }
    async function joinPhone() {
        await B.waitFor(engine, 20000, "the engine's card");
        web0 = { on: engine().EnableWebController, port: engine().WebControllerPort };
        if (web0.port !== PORT) M.set(engine(), "WebControllerPort", PORT);
        if (web0.on !== true) M.set(engine(), "EnableWebController", true);
        await B.waitFor(function () { return engine().IsWebControllerRunning === true && engine().WebControllerPort === PORT; }, 20000, "the Web Controller to serve on " + PORT);
        var url = String(engine().WebControllerUrl || ""), before = devices().map(function (d) { return String(d.InstanceGuid); });
        if (/^https:/.test(url)) await fetch(url + "/controller.html?layout=ds4", { mode: "no-cors" });
        phone = new WebSocket(url.replace(/^http/, "ws") + "/ws?id=boxclicknarrow&layout=ds4&touchpad=1");
        await new Promise(function (ok, no) { phone.onopen = ok; phone.onerror = function () { no(new Error("the phone's socket failed")); }; });
        function say(o) { if (phone && phone.readyState === 1) phone.send(JSON.stringify(o)); }
        say({ type: "caps", vibrate: true });
        phoneBeat = setInterval(function () {
            say({ type: "motion", gx: -0.52, gy: 1.05, gz: -1.57, ax: -4.61, ay: 7.95, az: -3.34 });
            say({ type: "touchpad", finger: 0, x: 0.3, y: 0.6, down: true });
        }, 100);
        phoneRow = await B.waitFor(function () {
            return devices().filter(function (d) { return d && d.IsOnline === true && before.indexOf(String(d.InstanceGuid)) < 0; })[0];
        }, 15000, "the phone's device");
    }
    async function leavePhone() {
        clearInterval(phoneBeat);
        if (phone) phone.close();
        phone = null;
        if (phoneRow) {
            var guid = String(phoneRow.InstanceGuid), of = function () { return devices().filter(function (d) { return String(d.InstanceGuid) === guid; }); };
            await B.waitFor(function () { return !of().length || of()[0].IsOnline !== true; }, 15000, "the phone's device to go offline");
            of().forEach(function (d) { M.invoke(M.root().Devices, "RemoveDevice", d); });
            await B.waitFor(function () { return !of().length; }, 10000, "the phone's row to go");
        }
        if (web0) {
            if (engine().EnableWebController !== web0.on) M.set(engine(), "EnableWebController", web0.on);
            if (engine().WebControllerPort !== web0.port) M.set(engine(), "WebControllerPort", web0.port);
        }
    }
    async function create(type) {
        M.invoke(M.root(), "CreateController", { Type: type, Device: String((playing || phoneRow).InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the " + type + " controller in the pane");
        made = S.navItems()[0].PadIndex;
    }
    async function remove() {
        if (made < 0) return;
        var pad = made;
        M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: pad });
        await B.waitFor(function () { return !S.navItemOf(pad); }, 10000, "the controller's delete");
        made = -1;
    }
    // The controller's page, each section with its folds open. A device that
    // has just come to the controller changes its sections, and their buttons
    // are drawn anew then, so each is looked up by its words.
    async function walkSections(what) {
        await to("#/pad/" + (made + 1));
        var sections = function () {
            return Array.from(document.querySelectorAll("#page-pad .section-strip-button")).filter(function (b) { return b.getClientRects().length; });
        };
        var walked = [], next = function () { return sections().filter(function (b) { return walked.indexOf(b.textContent) < 0; })[0]; };
        await B.waitFor(next, 5000, "the controller's sections");
        while (next()) {
            var words = next().textContent, now = function () { return sections().filter(function (b) { return b.textContent === words; })[0]; };
            walked.push(words);
            now().click();
            await B.waitFor(function () { return !now() || now().getAttribute("aria-checked") === "true"; }, 3000, "the section " + words);
            await fits(what + "section " + words);
            if (!now()) continue;
            var strip = box(now().parentElement), at = box(now());
            if (at.left < strip.left - 1 || at.right > strip.right + 1) faults.push(what + "the picked section's button " + words + " is cut off at " + innerWidth);
        }
        return sections();
    }

    // A key on a part, wherever it stands: Escape goes to what has the focus.
    async function key(el, k) {
        ["keydown", "keyup"].forEach(function (t) {
            el.dispatchEvent(new KeyboardEvent(t, { key: k, code: k, bubbles: true, cancelable: true, composed: true }));
        });
        await B.sleep(0);
    }

    async function folded(what) {
        await B.waitFor(function () { return !open() && getComputedStyle($("pane")).visibility === "hidden"; }, 3000, "the pane to fold after " + what);
        var c = box($("content"));
        if (c.left !== 0 || c.width !== innerWidth) throw new Error("after " + what + " the page takes " + c.width + " of " + innerWidth);
        var at = document.elementFromPoint(100, 300);
        if (at && $("frame").contains(at) && !$("content").contains(at)) throw new Error("after " + what + " the folded pane or its ground still takes a press");
    }
    async function unfold(what) {
        B.click($("tb-pane"), "the pane's button");
        await unfolded(what);
    }
    async function unfolded(what) {
        await B.waitFor(function () {
            var r = box($("pane"));
            return open() && getComputedStyle($("pane")).visibility === "visible" && r.left === 0 && r.width === 264;
        }, 3000, "the pane to open " + what);
        if (box($("content")).width !== innerWidth) throw new Error("the open pane takes room from the page");
    }
    async function to(hash) {
        if (location.hash !== hash) location.hash = hash;
        var id = "page-" + hash.split("/")[1];
        await B.waitFor(function () { var p = document.querySelector(".page:not([hidden])"); return p && p.id === id && location.hash === hash; }, 5000, hash);
    }
    function pill() { return document.querySelector('#slot-list > .slot-entry[data-pad="' + made + '"] > .slot-pill'); }
    function inWindow(el, what) {
        var r = box(el);
        if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight)
            throw new Error(what + " runs out of the window: " + [r.left, r.top, r.right, r.bottom].map(Math.round).join(",") + " in " + innerWidth + " by " + innerHeight);
        return r;
    }

    // Every control that shows and whose place a person cannot reach: past
    // the page's sides, with nothing around it that scrolls sideways.
    function lost() {
        var found = [], seen = {};
        each(".page:not([hidden]) *, .shell-dialog *, #titlebar *, [role=dialog] *", function (el) {
            if (!el.matches("button, input, select, textarea, a[href], [tabindex], [role=button], [role=switch], [role=radio], [role=tab]")) return;
            var r = box(el);
            if (r.width < 2 || r.height < 2 || getComputedStyle(el).visibility === "hidden") return;
            // Add Field stands 16 past its column's side with nothing but
            // padding there, as in PadForge.
            if (el.matches(".tf-add-field")) r = { left: r.left + 16, right: r.right, width: r.width, height: r.height };
            var left = 0, right = innerWidth;
            for (var p = el.parentElement; p && p !== document.body; p = p.parentElement) {
                var o = getComputedStyle(p).overflowX;
                if (o === "visible") continue;
                if ((o === "auto" || o === "scroll") && !p.matches(ROWS)) return;
                var pr = box(p);
                left = Math.max(left, pr.left);
                right = Math.min(right, pr.right);
            }
            if (r.left >= left - 1 && r.right <= right + 1) return;
            var n = name(el);
            if (!seen[n]) found.push(n + " " + Math.round(r.left) + ".." + Math.round(r.right));
            seen[n] = true;
        });
        return found;
    }
    // What makes a page scroll sideways as a whole.
    function wide() {
        var found = [];
        each(ROWS, function (p) {
            if (!p.getClientRects().length || p.scrollWidth <= p.clientWidth + 1) return;
            // The part that reaches furthest past a side, for the note. One
            // in a box that scrolls or cuts by itself makes nothing wider.
            var pr = box(p), far = 1, last = null;
            Array.prototype.forEach.call(p.querySelectorAll("*"), function (el) {
                var r = box(el), by = Math.max(r.right - pr.right, pr.left - r.left);
                if (!r.width || by <= far) return;
                for (var q = el.parentElement; q && q !== p; q = q.parentElement) if (getComputedStyle(q).overflowX !== "visible") return;
                far = by;
                last = el;
            });
            found.push(name(p) + " is " + p.scrollWidth + " wide in " + p.clientWidth + (last ? " by " + name(last) : ""));
        });
        return found;
    }
    // A switch that fell under its label. A row with nothing else but a reset
    // is one line at any width.
    function fallen() {
        var found = [];
        each(".page:not([hidden]) .setting-row:not(.folded, .label-over)", function (row) {
            var shown = Array.from(row.children).filter(function (el) { return el.getClientRects().length; });
            if (shown.length < 2 || shown.length > 3 || !shown[1].matches(".switch-check-box")) return;
            if (box(shown[1]).top >= box(shown[0]).bottom - 1) found.push("the switch of " + shown[0].textContent.trim().slice(0, 40) + " stands under it");
        });
        return found;
    }
    // A row's report, given a long sentence for the moment. In a row with no
    // room for it, it goes to a line under the others. The polling rate's
    // shares that line with the custom rate.
    var REPORT = "This report is long enough to need more than one line beside the others on a narrow page, as a translated one can be.";
    function reports() {
        var found = [];
        each(".page:not([hidden]) .st-row-status", function (el) {
            var row = el.closest(".setting-row"), words = el.textContent, hidden = el.hidden;
            if (!row || !row.getClientRects().length || row.querySelectorAll("[data-folds]").length > 1) return;
            el.hidden = false;
            el.textContent = REPORT;
            row.dispatchEvent(new Event("input"));
            var wide = box(el).width;
            if (wide < 159) found.push("a long report has " + Math.round(wide) + " pixels beside " + row.firstElementChild.textContent.trim().slice(0, 40));
            el.textContent = words;
            el.hidden = hidden;
            row.dispatchEvent(new Event("input"));
        });
        return found;
    }
    // A sentence whose column is a word wide, or two with many lines.
    function squeezed(list) {
        var found = [], seen = {};
        each(".page:not([hidden]) *, [role=dialog] *", function (el) {
            if (el.children.length || el.textContent.trim().length < 30 || el.closest("svg, select, [aria-hidden=true]")) return;
            var r = box(el), s = getComputedStyle(el);
            if (r.width < 2 || r.width >= 150 || s.visibility === "hidden" || r.height < (r.width < 90 ? 5 : 9) * (parseFloat(s.lineHeight) || 1.3 * parseFloat(s.fontSize))) return;
            var n = name(el);
            if (!seen[n]) found.push(n + " has " + Math.round(r.width) + " pixels");
            seen[n] = true;
        });
        // A word that breaks into three pieces or more, each a few letters. A
        // hyphen or a slash is a place to break at. Thai, Lao, Burmese and
        // Khmer have no spaces between words, and a browser knows by itself
        // where theirs end. Japanese and Chinese break between any two signs,
        // which reads well until a line holds a single one.
        list.forEach(function (p) {
            var node = Array.from(p.el.childNodes).filter(function (c) { return c.nodeType === 3 && c.nodeValue.trim(); })[0];
            if (!node || p.style.visibility === "hidden") return;
            var words = /[^\s\-\u2010-\u2015\/\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF\u3040-\u30FF\u3400-\u9FFF]{4,}|[\u3040-\u30FF\u3400-\u9FFF]{3,}/g, m, range = document.createRange(), em = parseFloat(p.style.fontSize);
            while ((m = words.exec(node.nodeValue))) {
                var signs = /[\u3040-\u30FF\u3400-\u9FFF]/.test(m[0]);
                range.setStart(node, m.index);
                range.setEnd(node, m.index + m[0].length);
                var rows = {}, widest = 0;
                Array.from(range.getClientRects()).forEach(function (l) { rows[Math.round(l.top)] = true; widest = Math.max(widest, l.width); });
                if (Object.keys(rows).length < 3 || widest > 4 * em || signs && m[0].length / Object.keys(rows).length >= 2) continue;
                var w = name(p.el) + " breaks a word into " + Object.keys(rows).length;
                if (!seen[name(p.el)]) found.push(w);
                seen[name(p.el)] = true;
            }
        });
        return found;
    }
    // Each part with words of its own or a control, and where it shows.
    function parts() {
        var list = [];
        each(".page:not([hidden]) *, .shell-dialog *, [role=dialog] *, #titlebar *", function (el) {
            if (el.closest("svg, option, script, style, .drag-ghost") || !el.getClientRects().length) return;
            var s = getComputedStyle(el);
            if (s.visibility === "hidden" || s.opacity === "0") return;
            var own = Array.from(el.childNodes).filter(function (n) { return n.nodeType === 3 && n.nodeValue.trim(); });
            var control = el.matches("button, input, textarea, .ui-combo");
            if (!own.length && !control) return;
            var r = box(el), t = null, lines = [r];
            if (own.length) {
                var range = document.createRange();
                range.setStart(own[0], 0);
                range.setEnd(own[own.length - 1], own[own.length - 1].length);
                t = range.getBoundingClientRect();
                // Words with an ellipsis end where their part does.
                // Firefox gives a line the whole height of its font, which in
                // some scripts is far more than its letters take.
                var most = 1.5 * parseFloat(s.fontSize), cuts = s.overflowX !== "visible";
                if (!control) lines = Array.from(range.getClientRects()).map(function (l) {
                    var more = Math.max(0, l.bottom - l.top - most) / 2;
                    return { left: cuts ? Math.max(r.left, l.left) : l.left, right: cuts ? Math.min(r.right, l.right) : l.right, top: l.top + more, bottom: l.bottom - more };
                });
            }
            if (r.width < 3 || r.height < 3) return;
            list.push({ el: el, style: s, text: t, lines: lines });
        });
        return list;
    }
    // Words whose end a part around them hides, without the ellipsis that
    // says so. The mapping list moves its cells sideways by a bar of its own.
    function cut(list) {
        var found = [], seen = {};
        list.forEach(function (p) {
            if (!p.text || p.style.textOverflow === "ellipsis" || p.style.webkitLineClamp !== "none") return;
            var x = true, y = true;
            for (var e = p.el; e && e !== document.body && (x || y); e = e.parentElement) {
                if (e.matches(ROWS)) break;
                var s = getComputedStyle(e), r = box(e);
                if (s.display === "inline") continue;
                if (s.textOverflow === "ellipsis" || s.overflowX === "auto" || s.overflowX === "scroll" || e.matches(".pm-cells")) x = false;
                if (s.overflowY === "auto" || s.overflowY === "scroll") y = false;
                var side = x && s.overflowX !== "visible" && (p.text.left < r.left - 1.5 || p.text.right > r.right + 1.5);
                var down = y && s.overflowY !== "visible" && (p.text.top < r.top - 4 || p.text.bottom > r.bottom + 4);
                if (!side && !down) continue;
                var n = name(p.el);
                if (!seen[n]) found.push(n + " is cut by " + name(e) + (side ? " at its side" : " under or over"));
                seen[n] = true;
                break;
            }
        });
        return found;
    }
    // Under another language than English, the words that show in English
    // though the box has a translation for them (web/data/words.js). One word
    // alone may be the language's own, as Start on a German pad is. The texts
    // that PadForge's own file for the language leaves in English under one
    // name and translates under another are "kept" in --set.
    var english = null;
    function untranslated(list) {
        var given = window.BoxStrings && window.BoxStrings.words, kept = args.kept || [], found = [], seen = {};
        if (!given || /^en/.test(window.BoxStrings.tag)) return found;
        if (!english) {
            english = {};
            var taken = {};
            Object.keys(given).forEach(function (k) { taken[given[k][1]] = true; });
            Object.keys(given).forEach(function (k) { english[given[k][0]] = k; });
            english.taken = taken;
        }
        // A device's own name in its details is in no language, and the box
        // names the merged keyboards and mice in English there.
        var picked = (M.root().Devices || {}).SelectedDevice || {};
        list.forEach(function (p) {
            if (!p.text) return;
            var words = p.el.textContent.trim(), key = english[window.BoxWords.mark(words)];
            if (words === picked.ProductName && p.el.matches(".dv-detail-value")) return;
            if (key && words.indexOf(" ") > 0 && !english.taken[words] && kept.indexOf(words) < 0 && !seen[key]) found.push(key + " reads English in " + name(p.el));
            seen[key] = true;
        });
        return found;
    }
    // Two parts that stand on each other, neither inside the other. A fold's
    // head lies under the whole of its line, the line's reset and switch
    // included, an extra's face under its tile, a search box's hint stands in its
    // box, Add from List's face over its own, and the space over and under a
    // line of words may meet the next line's.
    function over(list) {
        // What a part that scrolls or cuts shows of each line, and the
        // layer it stands in: a window, a message or a line that stays may
        // cover what scrolls under it.
        var found = [], seen = {}, on = list.filter(function (p) {
            if (p.el.matches(".fold-head, .ex-open, [class*=search-hint], .macros-addlist-face *")) return false;
            p.layer = null;
            for (var e = p.el; e && e !== document.body; e = e.parentElement) {
                var s = getComputedStyle(e), r = box(e);
                if (!p.layer && (s.position === "fixed" || s.position === "sticky" || e.matches("[role=dialog], .shell-dialog"))) p.layer = e;
                if (s.display === "inline" || (s.overflowX === "visible" && s.overflowY === "visible")) continue;
                p.lines = p.lines.map(function (l) {
                    return { left: Math.max(r.left, l.left), right: Math.min(r.right, l.right), top: Math.max(r.top, l.top), bottom: Math.min(r.bottom, l.bottom) };
                }).filter(function (l) { return l.right > l.left && l.bottom > l.top; });
            }
            return p.lines.length > 0;
        });
        function meet(a, b) {
            return Math.min(a.right, b.right) - Math.max(a.left, b.left) >= 3
                && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) >= 0.3 * Math.min(a.bottom - a.top, b.bottom - b.top);
        }
        for (var i = 0; i < on.length; i++) {
            for (var j = i + 1; j < on.length; j++) {
                if (on[i].layer !== on[j].layer || on[i].el.contains(on[j].el) || on[j].el.contains(on[i].el)) continue;
                if (!on[i].lines.some(function (a) { return on[j].lines.some(function (b) { return meet(a, b); }); })) continue;
                var n = name(on[i].el) + " stands on " + name(on[j].el);
                if (!seen[n]) found.push(n);
                seen[n] = true;
            }
        }
        return found;
    }
    // Opens the page's folds, and those inside them after them.
    async function unfoldParts() {
        for (var turn = 0; turn < 3; turn++) {
            var shut = [];
            each(".page:not([hidden]) .fold-part:not(.expanded) > .fold-line > .fold-head", function (h) { if (h.getClientRects().length) shut.push(h); });
            if (!shut.length) return;
            shut.forEach(function (h) { h.click(); });
            await B.sleep(350);
        }
    }
    var faults = [], places = 0, pictures = 0, scanned = {};
    function look() { var shown = parts(); return wide().concat(lost(), fallen(), reports(), squeezed(shown), cut(shown), over(shown), untranslated(shown)); }
    async function fits(what) {
        await B.sleep(500);
        await unfoldParts();
        var bad = look();
        places++;
        if (bad.length) faults.push(what + " at " + innerWidth + ": " + bad.slice(0, 6).join(", "));
        if (args.shots) { shot((++pictures + 1000) + "-" + innerWidth + "-" + what.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 28)); await B.sleep(400); }
        if (!args.scan) return;
        var at = innerWidth, tall = innerHeight;
        for (var w of args.scan) {
            await B.viewSize(w, tall);
            await B.sleep(120);
            // The picture of a controller may need a moment to follow the
            // new width: only what stays counts.
            var found = look();
            if (found.length) {
                await B.sleep(500);
                var still = look();
                found = found.filter(function (f) { return still.indexOf(f) >= 0; });
            }
            found.forEach(function (f) { var k = what + ": " + f; (scanned[k] = scanned[k] || []).push(w); });
        }
        await B.viewSize(at, tall);
        await B.sleep(200);
    }

    // A window by the button that opens it. It fits, and Cancel or Close
    // leaves no change.
    // Settings on the box, and a choice there for the run.
    function settings() { return M.root().Main.Settings; }
    async function choose(what, value) {
        if (settings()[what] === value) return;
        chosen.push([what, settings()[what]]);
        M.set(settings(), what, value);
        await B.waitFor(function () { return settings()[what] === value; }, 8000, what + " to be taken");
    }
    // New Profile with More open and the last entry of its polling list,
    // Custom Rate, picked.
    async function ownRate(w) {
        var more = w.querySelector(".pr-dlg-more-toggle"), list = w.querySelector("select.pr-rate-select");
        if (more.getAttribute("aria-expanded") !== "true") B.click(more, "More of New Profile");
        await B.comboPick(list, function (o) { return o.index === list.options.length - 1; }, "the polling list");
        await B.waitFor(function () { return w.querySelector(".pr-rate-custom").getClientRects().length; }, 3000, "the custom rate");
    }
    async function windowFits(opener, cls, what, first) {
        B.click(await B.waitFor(opener, 5000, "the button of " + what), what);
        var w = await B.waitFor(function () { return document.querySelector(".pr-dialog" + cls); }, 5000, what);
        if (first) await first(w);
        await fits(what);
        var r = box(w);
        if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) faults.push(what + " runs out of the window at " + innerWidth);
        B.click(Array.from(w.querySelectorAll(".pr-dlg-foot button")).filter(function (b) { return b.textContent === W.Common_Cancel || b.textContent === W.Common_Close; })[0], "the way out of " + what);
        await B.waitFor(function () { return !document.querySelector(".pr-dialog" + cls); }, 5000, what + " to close");
    }
    function button(root, words) {
        return function () {
            return Array.from(document.querySelectorAll(root + " button")).filter(function (b) { return b.getClientRects().length && b.textContent.trim().indexOf(words) === 0; })[0];
        };
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 300000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices; }, 20000, "the graph");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        await B.focusPage(true);
        if (args.only !== "kinds") {
            var own = settings().PollingRateChoices.filter(function (c) { return c && c.IsCustom === true; })[0];
            await choose("ProblemRecordingKeepLastMinute", true);
            await choose("SelectedPollingRateChoice", own);
            await choose("NovintFalconEnabled", true);
        }
        if (args.device) {
            var there = function () { return devices().filter(function (d) { return d && d.IsOnline === true; }); };
            // Lights that no other device brings get a row of their own, more
            // than a minute after they came.
            for (var t0 = Date.now(); !playing && Date.now() - t0 < 80000; await B.sleep(200))
                playing = there().filter(function (d) { return String(d.DeviceName).indexOf(args.device) >= 0; })[0];
            if (!playing) throw new Error("no device is named " + args.device + ", only " + there().map(function (d) { return d.DeviceName; }).join(", "));
        } else await joinPhone();
        if (args.only !== "kinds") await create("Xbox");

        if (!args.only) {
        B.step("the pane at a phone's width");
        await B.viewSize(360, 740);
        await to("#/home");
        await folded("the window got narrow");
        inWindow($("tb-pane"), "the pane's button");
        inWindow($("tb-search"), "Search");
        inWindow($("tb-profile"), "the profile");
        inWindow($("tb-full"), "Full Screen");
        await unfold("by its button");
        var entries = Array.prototype.slice.call(document.querySelectorAll("#pane .nav-item, #pane .slot-pill, #add-controller, #engine"));
        entries.forEach(function (e) { B.reachable(e, "the pane's " + name(e)); });
        if (entries.length !== 9) throw new Error("the pane shows " + entries.length + " entries, not 9");
        shot("open");
        await B.sleep(400);

        B.step("picks");
        B.click(document.querySelector('#pane [data-page="extras"]'), "Extras");
        await folded("a pick");
        if (location.hash !== "#/extras") throw new Error("the pick opened " + location.hash);
        await unfold("again");
        B.click(document.querySelector('#pane [data-page="extras"]'), "Extras again");
        await folded("a pick of the page that shows");
        await unfold("for the controller");
        B.click(pill().querySelector(".slot-name"), "the controller's entry");
        await folded("the controller's pick");
        if (location.hash !== "#/pad/" + (made + 1)) throw new Error("the controller's pick opened " + location.hash);
        await unfold("for Add Controller");
        B.click($("add-controller"), "Add Controller");
        await folded("Add Controller");
        if (!document.querySelector(".shell-dialog-frame")) throw new Error("Add Controller opened no dialog");
        inWindow(document.querySelector(".addc-head"), "the dialog's head");
        await unfold("over the dialog");
        await key(document.activeElement, "Escape");
        await folded("Escape over a dialog");
        if (!document.querySelector(".shell-dialog-frame")) throw new Error("the Escape that closed the pane closed the dialog too");
        await key(document.querySelector(".shell-dialog-frame"), "Escape");
        await B.waitFor(function () { return !document.querySelector(".shell-dialog-frame"); }, 3000, "the dialog to close");
        if (document.activeElement !== $("tb-pane")) throw new Error("the closed dialog left the focus on " + name(document.activeElement));
        await unfold("for Search");
        B.click($("tb-search"), "Search");
        await folded("Search");
        await key(document.activeElement, "Escape");
        out.notes.push("an entry, the entry of the page that shows, a controller, Add Controller, Escape and Search each closed the pane");

        B.step("a press beside it");
        await to("#/extras");
        await unfold("for the press beside it");
        var under = 0, count = function () { under++; };
        $("content").addEventListener("pointerdown", count, true);
        $("content").addEventListener("click", count, true);
        await B.mouse("mouseMoved", 320, 300, 0);
        await B.mouse("mousePressed", 320, 300, 1);
        await B.mouse("mouseReleased", 320, 300, 0);
        await folded("a press beside it");
        $("content").removeEventListener("pointerdown", count, true);
        $("content").removeEventListener("click", count, true);
        if (under || location.hash !== "#/extras") throw new Error("the press beside the pane reached the page");

        B.step("the keyboard");
        $("tb-pane").focus();
        await key($("tb-pane"), "Enter");
        $("tb-pane").click();
        await unfolded("from the keyboard");
        if (document.activeElement !== document.querySelector('#pane [data-page="extras"]')) throw new Error("the pane opened from the keyboard with the focus on " + name(document.activeElement));
        await key(document.activeElement, "Escape");
        await folded("Escape");
        if (document.activeElement !== $("tb-pane")) throw new Error("Escape left the focus on " + name(document.activeElement));
        out.notes.push("a press beside the pane reached nothing under it, and from the keyboard the pane took the focus and gave it back");

        B.step("the type bar");
        for (var w of [360, 320]) {
            await B.viewSize(w, 740);
            await unfold("for the type bar at " + w);
            B.click(pill().querySelector(".type-chip"), "the type chip");
            var bar = await B.waitFor(function () { var b = document.querySelector(".type-bar"); return b && !b.hidden && b.children.length && b; }, 5000, "the type bar");
            var b = inWindow(bar, "the type bar at " + w);
            Array.prototype.forEach.call(bar.children, function (c) { inWindow(c, "a type at " + w); });
            if (b.top < box(pill()).bottom) throw new Error("the type bar covers its entry at " + w);
            if (!open()) throw new Error("the type bar closed the pane");
            B.click(bar.querySelector(".active"), "the controller's own type");
            if (document.querySelector(".type-bar") || !open()) throw new Error("the picked type left the bar open or closed the pane");
            await key(document.body, "Escape");
            await folded("the type bar");
        }
        await B.viewSize(360, 740);

        // The browser's own drag, held for the page as device-drops.js does.
        B.step("a device onto the controller");
        asked = B.asks(["OnSidebarCardDrop", "TryAssignDeviceFromSidebarDrop"]);
        await to("#/devices");
        // One that is not picked, which the press picks: the page then brings
        // the device's card into view, and may do so only after the release.
        var row = await B.waitFor(function () { return S.takesDeviceDrops && document.querySelector("#page-devices .dv-row:not(.selected)"); }, 8000, "a device's row");
        var cell = row.querySelector(".dv-namecell") || row;
        B.reachable(cell, "the device's row");
        var c = box(cell), x = c.left + 20, y = c.top + c.height / 2;
        await B.dragHold(true);
        holding = true;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        for (var d = 8; d <= 16; d += 8) {
            window.cdpMouse(JSON.stringify({ type: "mouseMoved", x: x + d, y: y, button: "left", buttons: 1, clickCount: 0 }));
            await B.sleep(60);
        }
        await unfolded("for the device's drag");
        var p = box(pill());
        await B.dragEvent("dragEnter", p.left + 120, p.top + p.height / 2);
        await B.dragEvent("dragOver", p.left + 120, p.top + p.height / 2);
        await B.dragEvent("drop", p.left + 120, p.top + p.height / 2);
        window.cdpMouse(JSON.stringify({ type: "mouseReleased", x: x, y: y, button: "left", buttons: 0, clickCount: 1 }));
        await B.dragHold(false);
        holding = false;
        await B.waitFor(function () { return asked.got.filter(function (g) { return g.command === "OnSidebarCardDrop" && g.arg.PadIndex === made; }).length === 1; }, 5000, "the drop's call");
        await folded("the device's drag");

        B.step("the controller onto a device");
        // The press on the first device picked it, and a pick brings the
        // device's own cards into view, past the rows.
        await B.sleep(500);
        // Rows of a closed fold take no room, and no controller goes there.
        var target = Array.prototype.filter.call(document.querySelectorAll("#page-devices .dv-row"), function (r) { return r.getClientRects().length; }).pop();
        target.scrollIntoView({ block: "center" });
        await B.sleep(200);
        B.reachable(target.querySelector(".dv-namecell"), "the last device's row");
        await unfold("for the controller's drag");
        p = box(pill());
        var from = [p.left + 130, p.top + p.height / 2];
        var t = [box(target).left + box(target).width / 2, box(target).top + box(target).height / 2];
        await B.mouse("mouseMoved", from[0], from[1], 0);
        await B.mouse("mousePressed", from[0], from[1], 1);
        await B.mouse("mouseMoved", from[0], from[1] + 8, 1);
        await B.mouse("mouseMoved", 300, from[1] + 8, 1);
        await folded("a controller left the pane");
        await B.mouse("mouseMoved", t[0], t[1], 1);
        await B.mouse("mouseReleased", t[0], t[1], 0);
        await B.waitFor(function () { return asked.got.filter(function (g) { return g.command === "TryAssignDeviceFromSidebarDrop" && g.arg.PadIndex === made; }).length === 1; }, 5000, "the assignment's call");
        out.notes.push("a device dropped on the controller and the controller dropped on a device were both sent, with the pane opening and folding for them");

        B.step("the wide form");
        for (var wideAt of [900, 1600]) {
            await B.viewSize(wideAt, 740);
            var r = box($("pane")), at = box($("content"));
            if (r.left !== 0 || r.width !== 264 || at.left !== 264 || getComputedStyle($("pane")).visibility !== "visible" || box($("tb-pane")).width) throw new Error("at " + wideAt + " the pane does not stand beside the page");
        }
        await B.viewSize(899, 740);
        await folded("899");

        }
        B.step("the pages");
        var widths = args.widths || [360, 390, 430, 768];
        for (var i = 0; args.only !== "kinds" && i < widths.length; i++) {
            await B.viewSize(widths[i], args.tall || 800);
            for (var page of ["home", "devices", "profiles", "extras", "about"]) {
                await to("#/" + page);
                await fits(page);
            }
            await to("#/profiles");
            await windowFits(button("#page-profiles", W.Profiles_New), "", "New Profile", ownRate);
            await windowFits(button("#page-profiles", W.GetProfiles_Title), ".gp-dialog", "Get Profiles");
            await to("#/extras");
            for (var extra of Array.from(document.querySelectorAll("#page-extras .ex-tile")).map(function (t) { return t.getAttribute("data-key"); })) {
                document.querySelector('#page-extras .ex-tile[data-key="' + extra + '"] .ex-open').click();
                await B.waitFor(function () { return document.querySelector('#page-extras .ex-extra-page[data-key="' + extra + '"]'); }, 5000, "the page of " + extra);
                await fits("the extra " + extra);
                if (extra === "GameTelemetry") await windowFits(button("#page-extras", W.Dashboard_GameTelemetryFormats), ".tf-dialog", "Custom Formats");
                if (extra === "TwitchChat") await windowFits(button("#page-extras", W.TwitchChat_ManageButton), ".cc-dialog", "Chat Commands");
                document.querySelector("#page-extras .ex-link").click();
                await B.waitFor(function () { return document.querySelector("#page-extras .ex-tile"); }, 5000, "the extras");
            }
            await to("#/settings");
            var groups = await B.waitFor(function () { var g = document.querySelectorAll("#page-settings .st-group-button"); return g.length && Array.from(g); }, 5000, "the groups of Settings");
            for (var g of groups) {
                B.click(g, "a group of Settings");
                await fits("settings " + g.textContent);
            }
            var sections = await walkSections("");
            var page = $("page-pad"), band = page.querySelector(".section-band"), host = $("pad-section-host");
            sections[1].click();
            await B.sleep(500);
            page.scrollTop = 0;
            var scrolls = page.scrollHeight - page.clientHeight >= box(band).top - box(page).top;
            page.scrollTop = 2000;
            await B.sleep(100);
            if (scrolls && Math.abs(box(band).top - box(page).top) > 1)
                throw new Error("at " + widths[i] + " the page scrolled by " + page.scrollTop + " and the sections' line stands " + Math.round(box(band).top - box(page).top) + " under its top");
            sections[0].click();
            await B.sleep(500);
            if (scrolls && Math.abs(box(band).top - box(page).top) > 1 || Math.abs(box(host).top - box(band).bottom) > 1)
                throw new Error("the picked section does not start under the sections' line at " + widths[i]);
            var view = function (words) { return Array.from(page.querySelectorAll(".pv-card-head .segment")).filter(function (v) { return v.textContent === words; })[0]; };
            var words = Array.from(page.querySelectorAll(".pv-card-head .segment")).map(function (v) { return v.textContent; });
            view(words[1]).click();
            var row = await B.waitFor(function () { return page.querySelector(".pm-row"); }, 3000, "the mapping list");
            if (!row.classList.contains("open")) row.querySelector(".pm-chevron").click();
            await B.waitFor(function () { return page.querySelector(".pm-row.open .pm-details"); }, 3000, "the open row");
            await fits("the list");
            var cells = page.querySelector(".pm-row .pm-cells");
            if (cells.firstElementChild.children.length && box(cells).width < 180) faults.push("the list's cells have " + Math.round(box(cells).width) + " pixels at " + widths[i]);
            view(words[0]).click();
            await B.waitFor(function () { return page.querySelector(".pv-bar .pm-details"); }, 3000, "the picked control's bar");
            await fits("the picture");
            // The page opens at its top each time.
            page.scrollTop = 200;
            var back = location.hash;
            location.hash = "#/home";
            await B.waitFor(function () { return !page.getClientRects().length; }, 3000, "Home");
            location.hash = back;
            await B.waitFor(function () { return page.getClientRects().length && host.firstElementChild; }, 3000, "the controller's page");
            await B.sleep(300);
            if (page.scrollTop) faults.push("the controller's page opened " + Math.round(page.scrollTop) + " down at " + widths[i]);
        }
        var whose = args.device || String(phoneRow.DeviceName);
        for (var dw of widths) {
            B.step("the device's page");
            await B.viewSize(dw, args.tall || 800);
            await to("#/devices");
            var ofIt = function (more) {
                return Array.from(document.querySelectorAll("#page-devices .dv-row" + more)).filter(function (r) { return r.getClientRects().length && r.textContent.indexOf(whose) >= 0; })[0];
            };
            await B.waitFor(function () { return ofIt(""); }, 8000, "the device's row");
            if (!ofIt(".selected")) {
                ofIt("").scrollIntoView({ block: "center" });
                await B.sleep(200);
                B.reachable(ofIt("").querySelector(".dv-namecell"), "the device's row");
                var on = box(ofIt("").querySelector(".dv-namecell"));
                await B.mouse("mouseMoved", on.left + 20, on.top + on.height / 2, 0);
                await B.mouse("mousePressed", on.left + 20, on.top + on.height / 2, 1);
                await B.mouse("mouseReleased", on.left + 20, on.top + on.height / 2, 0);
            }
            await B.waitFor(function () { return ofIt(".selected"); }, 5000, "the picked device");
            await B.sleep(600);
            await fits("the device");
        }
        for (var kind of args.kinds || []) {
            B.step("a " + kind + " controller");
            await remove();
            await create(kind);
            for (var kw of widths) {
                await B.viewSize(kw, args.tall || 800);
                await walkSections(kind + " ");
            }
        }
        Object.keys(scanned).forEach(function (k) { faults.push(k + " at " + scanned[k].join(" ")); });
        if (faults.length) throw new Error(faults.join(" || "));
        out.notes.push(places + " places looked at, " + places / widths.length + " at each width");
        out.records.push({ line: 0, check: "under 900 pixels the pane folds behind its button and each way of closing it works, and at "
            + widths.join(", ") + " pixels the pages' controls are all in reach" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (holding) {
                try { window.cdpDrag(JSON.stringify({ type: "dragCancel", x: 0, y: 0 })); } catch (err) { /* no drag held */ }
                await B.dragHold(false);
            }
            if (asked) asked.stop();
            // The box keeps the pick for the next page.
            if (M.root() && M.root().Devices) M.invoke(M.root().Devices, "SetPicked", null);
            await remove();
            await leavePhone();
            chosen.forEach(function (was) { M.set(settings(), was[0], was[1]); });
            await B.viewSize();
            location.hash = startHash;
            await B.focusPage(false);
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
