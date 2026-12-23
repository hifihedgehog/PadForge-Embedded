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
//   So do each extra's own page and four windows: New Profile, Get Profiles,
//   Custom Formats and Chat Commands. No sentence stands in a column so
//   narrow that it breaks after each word.
// - The head of a controller's page scrolls away and the sections' line stays,
//   and a picked section starts at its top with the head where it was.
// The run makes one Xbox controller and deletes it. The notes give widths,
// counts and the page's own class names only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("shell/shell.js");
    var startHash = location.hash, made = -1, asked = null, holding = false;

    function $(id) { return document.getElementById(id); }
    function box(el) { return el.getBoundingClientRect(); }
    function each(sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }
    // The parts that scroll a page's own rows. They scroll down only.
    var ROWS = ".page, .shell-dialog, .pad-section-host, .pv-scroll, .dv-body";
    function shot(name) { if (typeof window.cdpShot === "function") window.cdpShot(JSON.stringify({ name: name })); }
    function open() { return $("tb-pane").getAttribute("aria-expanded") === "true"; }
    function name(el) {
        var c = typeof el.className === "string" ? el.className.trim().split(/\s+/).slice(0, 3).join(".") : "";
        return el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (c ? "." + c : "");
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
            if (p.getClientRects().length && p.scrollWidth > p.clientWidth + 1) found.push(name(p) + " is " + p.scrollWidth + " wide in " + p.clientWidth);
        });
        return found;
    }
    // A sentence whose column is a word wide.
    function squeezed() {
        var found = [], seen = {};
        each(".page:not([hidden]) *, [role=dialog] *", function (el) {
            if (el.children.length || el.textContent.trim().length < 30 || el.closest("svg, select, [aria-hidden=true]")) return;
            var r = box(el), s = getComputedStyle(el);
            if (r.width < 2 || r.width >= 90 || s.visibility === "hidden" || r.height < 5 * (parseFloat(s.lineHeight) || 1.3 * parseFloat(s.fontSize))) return;
            var n = name(el);
            if (!seen[n]) found.push(n + " has " + Math.round(r.width) + " pixels");
            seen[n] = true;
        });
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
    var faults = [], places = 0;
    async function fits(what) {
        await B.sleep(500);
        await unfoldParts();
        var bad = wide().concat(lost(), squeezed());
        places++;
        if (bad.length) faults.push(what + " at " + innerWidth + ": " + bad.slice(0, 6).join(", "));
        if (args.shots) { shot(innerWidth + "-" + what.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32)); await B.sleep(400); }
    }

    // A window by the button that opens it. It fits, and Cancel or Close
    // leaves no change.
    async function windowFits(opener, cls, what) {
        B.click(await B.waitFor(opener, 5000, "the button of " + what), what);
        var w = await B.waitFor(function () { return document.querySelector(".pr-dialog" + cls); }, 5000, what);
        await fits(what);
        var r = box(w);
        if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) faults.push(what + " runs out of the window at " + innerWidth);
        B.click(Array.from(w.querySelectorAll(".pr-dlg-foot button")).filter(function (b) { return b.textContent === "Cancel" || b.textContent === "Close"; })[0], "the way out of " + what);
        await B.waitFor(function () { return !document.querySelector(".pr-dialog" + cls); }, 5000, what + " to close");
    }
    function button(root, words) {
        return function () {
            return Array.from(document.querySelectorAll(root + " button")).filter(function (b) { return b.getClientRects().length && b.textContent.trim().indexOf(words) === 0; })[0];
        };
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices; }, 20000, "the graph");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        await B.focusPage(true);
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the pane");
        made = S.navItems()[0].PadIndex;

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

        B.step("the pages");
        var widths = args.widths || [360, 390, 430];
        for (var i = 0; i < widths.length; i++) {
            await B.viewSize(widths[i], args.tall || 800);
            for (var page of ["home", "devices", "profiles", "extras", "about"]) {
                await to("#/" + page);
                await fits(page);
            }
            await to("#/profiles");
            await windowFits(button("#page-profiles", "New Profile"), "", "New Profile");
            await windowFits(button("#page-profiles", "Get Profiles"), ".gp-dialog", "Get Profiles");
            await to("#/extras");
            for (var extra of Array.from(document.querySelectorAll("#page-extras .ex-tile")).map(function (t) { return t.getAttribute("data-key"); })) {
                document.querySelector('#page-extras .ex-tile[data-key="' + extra + '"] .ex-open').click();
                await B.waitFor(function () { return document.querySelector('#page-extras .ex-extra-page[data-key="' + extra + '"]'); }, 5000, "the page of " + extra);
                await fits("the extra " + extra);
                if (extra === "GameTelemetry") await windowFits(button("#page-extras", "Custom Formats"), ".tf-dialog", "Custom Formats");
                if (extra === "TwitchChat") await windowFits(button("#page-extras", "Manage Chat Commands"), ".cc-dialog", "Chat Commands");
                document.querySelector("#page-extras .ex-link").click();
                await B.waitFor(function () { return document.querySelector("#page-extras .ex-tile"); }, 5000, "the extras");
            }
            await to("#/settings");
            var groups = await B.waitFor(function () { var g = document.querySelectorAll("#page-settings .st-group-button"); return g.length && Array.from(g); }, 5000, "the groups of Settings");
            for (var g of groups) {
                B.click(g, "a group of Settings");
                await fits("settings " + g.textContent);
            }
            await to("#/pad/" + (made + 1));
            var sections = await B.waitFor(function () {
                var s = Array.from(document.querySelectorAll("#page-pad .section-strip-button")).filter(function (b) { return b.getClientRects().length; });
                return s.length && s;
            }, 5000, "the controller's sections");
            for (var s of sections) {
                s.click();
                await B.waitFor(function () { return s.getAttribute("aria-checked") === "true"; }, 3000, "a section");
                var strip = box(s.parentElement), at = box(s);
                if (at.left < strip.left - 1 || at.right > strip.right + 1) faults.push("the picked section's button is cut off at " + widths[i]);
                await fits("section " + s.textContent);
            }
            var page = $("page-pad"), band = page.querySelector(".section-band"), host = $("pad-section-host");
            sections[1].click();
            await B.sleep(500);
            page.scrollTop = 2000;
            await B.sleep(100);
            if (!page.scrollTop || Math.abs(box(band).top - box(page).top) > 1)
                throw new Error("at " + widths[i] + " the page scrolled by " + page.scrollTop + " and the sections' line stands " + Math.round(box(band).top - box(page).top) + " under its top");
            sections[0].click();
            await B.sleep(500);
            if (Math.abs(box(band).top - box(page).top) > 1 || Math.abs(box(host).top - box(band).bottom) > 1)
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
            if (made >= 0) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made });
                await B.waitFor(function () { return !S.navItemOf(made); }, 10000, "the controller's delete");
            }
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
