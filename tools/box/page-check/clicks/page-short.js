// Checks the pages on a phone turned on its side: wide, and as low as 330
// pixels under the browser's own bars. Devices and a controller's page have a
// head over a part that scrolls by itself, and there the head would leave that
// part almost no height. So the page scrolls as a whole (pages/pad.css,
// pages/devices.css and pages/pad-mappings.css).
// - At 844 by 330 and 932 by 380, and in a tablet's 1024 by 480: each section
//   of a controller's page, Mappings as the picture and as the list, and
//   Devices, scroll in no less than the page area's height, and to their end.
// - The sections' line stays at the top of a page that is scrolled.
// - A taller window keeps the head in its place.
// - Get Profiles, opened on a phone held upright and then turned, and the
//   other way round, keeps its foot's buttons on the page.
// - A controller's More menu and a profile's close as the phone is turned.
// - Get Profiles' Community tab scrolls to its last part, under the tabs.
// - Where the panel of the picked device stands beside the list, it stays in
//   sight as the last row is picked.
// - In a page 250 pixels high, the Pair window keeps its foot's buttons on it.
// The run makes one Xbox controller and deletes it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {}, out = B.result("shell/shell.js");
    var startHash = location.hash, made = -1, faults = [], places = 0;

    function box(el) { return el.getBoundingClientRect(); }
    function name(el) { return el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + "." + String(el.className).split(" ")[0]; }
    // Everything the page has stands in parts that show at least the page
    // area's height, or in ones too small to hold a row.
    async function look(what) {
        await B.sleep(500);
        places++;
        var page = document.querySelector(".page:not([hidden])"), room = page.clientHeight;
        Array.prototype.forEach.call(page.querySelectorAll("*"), function (el) {
            var o = getComputedStyle(el).overflowY;
            if (o === "visible" || o === "clip" || el.clientWidth < 200 || el.closest(".ui-combo, svg")) return;
            if (el.scrollHeight > el.clientHeight + 40 && el.clientHeight < room - 60)
                faults.push(what + ": " + name(el) + " shows " + el.clientHeight + " of " + el.scrollHeight + " pixels");
        });
        if (page.scrollWidth > page.clientWidth + 1) faults.push(what + ": the page is " + page.scrollWidth + " wide in " + page.clientWidth);
        page.scrollTop = 0;
        var band = page.querySelector(".section-band"), under = band ? box(band).top - box(page).top : 0;
        page.scrollTop = 1e6;
        await B.sleep(100);
        // A section too short to scroll the head away leaves its line under it.
        if (band && page.scrollTop > under && Math.abs(box(band).top - box(page).top) > 1) faults.push(what + ": the sections' line left the top");
        if (typeof window.cdpShot === "function" && args.shots) {
            window.cdpShot(JSON.stringify({ name: what.toLowerCase().replace(/[^a-z0-9]+/g, "-") }));
            await B.sleep(400);
        }
        page.scrollTop = 0;
    }

    try {
        B.deadline(args.limitMs || 120000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices; }, 20000, "the graph");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the pane");
        made = S.navItems()[0].PadIndex;
        for (var v of args.views || [[667, 330], [844, 330], [932, 380], [1024, 480], [1300, 480]]) {
            var at = v.join(" by ") + ", ";
            await B.viewSize(v[0], v[1]);
            location.hash = "#/devices";
            await look(at + "Devices");
            // A row in a folded group is in the page and has no place on it.
            var shownRows = function () { return Array.from(document.querySelectorAll("#page-devices .dv-row")).filter(function (r) { return r.getClientRects().length; }); };
            var rows = shownRows(), last = rows[rows.length - 1];
            if (last && !document.querySelector("#page-devices.dv-stacked")) {
                // The box can send the list anew meanwhile, and a press that
                // comes at that moment may meet another row or none. So the
                // press is made once more, and the result says so.
                var picked = function () { return shownRows().pop().classList.contains("selected"); };
                for (var press = 0; press < 2 && !picked(); press++) {
                    last = shownRows().pop();
                    last.scrollIntoView({ block: "center" });
                    await B.sleep(200);
                    var hit = box(last.querySelector(".dv-namecell")), under = document.elementFromPoint(hit.left + 15, hit.top + hit.height / 2);
                    ["mousePressed", "mouseReleased"].forEach(function (t) {
                        window.cdpMouse(JSON.stringify({ type: t, x: hit.left + 15, y: hit.top + hit.height / 2, button: "left", buttons: t === "mousePressed" ? 1 : 0, clickCount: 1 }));
                    });
                    try { await B.waitFor(picked, 3000, "the last row picked"); }
                    catch (e) {
                        var now = shownRows();
                        var line = at + "a press on row " + rows.length + " of " + rows.length + " met " + (under ? name(under) : "nothing") + ", and afterward row " +
                            (now.findIndex(function (r) { return r.classList.contains("selected"); }) + 1) + " of " + now.length + " was picked, the pressed one " + (last.isConnected ? "row " + (now.indexOf(last) + 1) : "gone");
                        if (press) throw new Error(line);
                        out.notes.push(line);
                    }
                }
                await B.sleep(700);
                var above = box(document.getElementById("page-devices")).top - box(document.querySelector("#page-devices .dv-panelscroll")).top;
                if (above > 20) faults.push(at + "the last device's panel starts " + Math.round(above) + " pixels over the page");
            }
            location.hash = "#/pad/" + (made + 1);
            var sections = await B.waitFor(function () {
                var s = Array.from(document.querySelectorAll("#page-pad .section-strip-button")).filter(function (b) { return b.getClientRects().length; });
                return s.length && s;
            }, 5000, "the controller's sections");
            for (var i = sections.length - 1; i >= 0; i--) {
                sections[i].click();
                await look(at + "section " + (i + 1));
            }
            // A section picked from the end of another starts at its top.
            sections[1].click();
            await B.sleep(500);
            var pad = document.getElementById("page-pad");
            pad.scrollTop = 1e6;
            await B.sleep(100);
            sections[2].click();
            await B.sleep(500);
            var head = box(pad.querySelector(".section-band")), first = box(document.getElementById("pad-section-host"));
            if (Math.abs(first.top - head.bottom) > 40) faults.push(at + "section 3 opened " + Math.round(head.bottom - first.top) + " pixels down");
            sections[0].click();
            var views = await B.waitFor(function () { var w = document.querySelectorAll("#page-pad .pv-card-head .segment"); return w.length > 1 && w; }, 5000, "Picture and List");
            views[1].click();
            await B.waitFor(function () { return document.querySelector("#page-pad .pm-row"); }, 5000, "the mapping list");
            await look(at + "the list");
            document.querySelector("#page-pad .pv-card-head .segment").click();
        }
        await B.viewSize(1100, 700);
        await B.sleep(500);
        if (getComputedStyle(document.getElementById("pad-section-host")).overflowY === "visible") faults.push("a window 700 high scrolls its head away");
        document.querySelector(".pad-more").click();
        await B.waitFor(function () { return document.querySelector(".kit-menu"); }, 3000, "the More menu");
        await B.viewSize(390, 700);
        await B.sleep(500);
        if (document.querySelector(".kit-menu")) faults.push("the More menu stayed open where the wide window had it");
        await B.viewSize(1100, 700);
        location.hash = "#/profiles";
        (await B.waitFor(function () { return document.querySelector("#page-profiles [aria-haspopup=menu]"); }, 5000, "a profile's More button")).click();
        await B.waitFor(function () { return document.querySelector(".pr-menu"); }, 3000, "a profile's menu");
        await B.viewSize(390, 700);
        await B.sleep(500);
        if (document.querySelector(".pr-menu")) faults.push("a profile's menu stayed open where the wide window had it");
        for (var turn of [[[390, 760], [760, 330]], [[844, 330], [390, 700]]]) {
            await B.viewSize(turn[0][0], turn[0][1]);
            location.hash = "#/profiles";
            var open = await B.waitFor(function () {
                return Array.from(document.querySelectorAll("#page-profiles button")).filter(function (b) {
                    return b.getClientRects().length && b.textContent.trim().indexOf("Get Profiles") === 0;
                })[0];
            }, 5000, "Get Profiles");
            open.click();
            var foot = await B.waitFor(function () { var f = document.querySelectorAll(".pr-dialog .pr-dlg-foot .pr-dlg-button"); return f.length && f; }, 5000, "the window's buttons");
            await B.viewSize(turn[1][0], turn[1][1]);
            await B.sleep(700);
            Array.prototype.forEach.call(foot, function (b) {
                var r = box(b);
                if (r.width && (r.bottom > innerHeight || r.right > innerWidth || r.left < 0 || r.top < 0))
                    faults.push("Get Profiles turned to " + turn[1].join(" by ") + ": " + b.textContent.trim() + " stands off the page at " + Math.round(r.left) + ", " + Math.round(r.top));
            });
            var tabs = document.querySelectorAll(".gp-tabs .segment");
            tabs[1].click();
            var pane = document.querySelector(".gp-community");
            await B.waitFor(function () { return pane.getClientRects().length; }, 5000, "Community");
            await B.sleep(500);
            var top = box(pane.firstElementChild).top, over = box(tabs[1].parentNode).bottom;
            if (top < over) faults.push("Get Profiles turned to " + turn[1].join(" by ") + ": Community starts " + Math.round(over - top) + " pixels over the tabs' lower edge");
            var end = pane.querySelector(".gp-enable") || pane.lastElementChild, body = document.querySelector(".gp-dialog .pr-dlg-body");
            end.scrollIntoView({ block: "nearest" });
            await B.sleep(100);
            if (box(end).bottom > box(body).bottom + 1) faults.push("Get Profiles turned to " + turn[1].join(" by ") + ": Community's last part stays under the foot");
            tabs[0].click();
            await B.sleep(500);
            foot[0].dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
            await B.waitFor(function () { return !document.querySelector(".pr-dialog"); }, 5000, "the window gone");
        }
        // A small phone on its side, whose browser leaves 250 pixels.
        await B.viewSize(667, 250);
        location.hash = "#/devices";
        (await B.waitFor(function () {
            return Array.from(document.querySelectorAll("#page-devices button")).filter(function (b) {
                return b.getClientRects().length && b.textContent.trim().indexOf("Pair a Controller") === 0;
            })[0];
        }, 5000, "the button that opens the Pair window")).click();
        var ends = await B.waitFor(function () { var f = document.querySelectorAll(".pr-dialog .pr-dlg-foot .pr-dlg-button"); return f.length && f; }, 5000, "the Pair window's buttons");
        await B.sleep(500);
        Array.prototype.forEach.call(ends, function (b) {
            var r = box(b);
            if (r.width && (r.bottom > innerHeight || r.top < 0)) faults.push("the Pair window at 667 by 250: " + b.textContent.trim() + " stands off the page at " + Math.round(r.top));
        });
        ends[0].dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
        await B.waitFor(function () { return !document.querySelector(".pr-dialog"); }, 5000, "the Pair window gone");
        if (faults.length) throw new Error(faults.join(" || "));
        out.records.push({ line: 0, check: places + " places on a phone turned on its side scroll with their page, whose sections' line stays at the top" });
        out.records.push({ line: 0, check: "Get Profiles keeps its buttons on the page as a phone is turned, Community scrolls whole, and the menus close" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (made >= 0) M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made });
            await B.viewSize();
            location.hash = startHash;
        } catch (e) { out.ok = false; }
    }
    return out;
})()
