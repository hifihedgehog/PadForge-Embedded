// Checks the theme backdrop (shell/look.js) on a box against PadForge's
// ThemeBackdrop (Controls/ThemeBackdrop.cs, MainWindow.xaml 443-445 at bb59658c8).
//
// With "pick" in --set, the id of a gallery tile, the run opens Settings and
// puts that theme on as a press on its tile does (Tiles_SelectionChanged,
// in the theme gallery), then opens "page" (#/home unless given) and
// leaves the theme on, so the screenshot box-click takes at the end shows
// the backdrop. With "back" in --set, a theme id or "" for none, it sets
// SelectedThemeId to it at the end instead. Either is saved, so run it on a
// board whose settings were copied first, and put them back after.
//
// The run reads the look's Picture (PageLook.cs), loads the picture as the
// page does, and checks the backdrop: its picture, its box at the page
// area's upper right, as wide as the area up to 1176 and 240 tall at that
// width (35 and 135-148), the picture as tall as the box and at its right
// (149-155), all of it on Home and the header strip elsewhere, whole down to
// 66 and gone at 86 (39 and 118-131, MainWindow.xaml.cs 6962), full opacity
// under a left-to-right language (42 and 151-152), no press (70) and its
// place under the pages. On Home it notes the engine card's fill,
// HomeEngineCardBrush (ThemeManager.cs 363-389). With no picture in the
// look it checks that no backdrop shows. The notes give ids, sizes and
// colors only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("MainWindow.xaml");

    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function look() { var r = M.root(); return r && r.Look; }
    function idOf(v) { return typeof v === "string" ? v : ""; }
    function picture() { var l = look(); return l && typeof l.Picture === "string" && l.Picture ? l.Picture : null; }
    function near(a, b) { return Math.abs(a - b) <= 0.75; }
    function r1(x) { return Math.round(x * 10) / 10; }
    function shownPage(hash) {
        var name = /^#\/([a-z]+)/.exec(hash || "");
        var el = name && document.getElementById("page-" + name[1]);
        return el && !el.hidden ? el : null;
    }
    function load(url) {
        return new Promise(function (ok, fail) {
            var img = new Image();
            img.onload = function () { ok(img); };
            img.onerror = function () { fail(new Error("the picture at the look's address did not load")); };
            img.src = url;
        });
    }

    try {
        B.deadline(60000);
        var s = await B.waitFor(function () { return settings(); }, 20000, "Main.Settings");
        out.notes.push("at the start the picked theme is " + JSON.stringify(idOf(s.SelectedThemeId))
            + " and the look's picture is " + (picture() ? "an address" : "none"));

        if (typeof args.pick === "string" && args.pick) {
            B.step("the pick");
            location.hash = "#/settings";
            var g = await B.waitFor(function () {
                var x = settings(), gy = x && x.ThemeGallery;
                return gy && gy.Shown && Array.isArray(gy.Shown.Tiles) && gy.Shown.Tiles.length ? gy : null;
            }, 15000, "the theme gallery's tiles");
            var tile = g.Shown.Tiles.filter(function (t) { return t && t.Id === args.pick; })[0];
            if (!tile) throw new Error("the gallery has no tile " + args.pick);
            if (idOf(s.SelectedThemeId) !== args.pick) {
                M.invoke(g, "Tiles_SelectionChanged", { StockIndex: tile.StockIndex, Id: tile.Id });
                await B.waitFor(function () { return idOf(settings().SelectedThemeId) === args.pick; }, 10000, "the tile's pick");
            }
            await B.waitFor(function () { return picture(); }, 10000, "a look with a picture");
        }

        var page = typeof args.page === "string" && args.page ? args.page : "#/home";
        B.step("the page " + page);
        location.hash = page;
        await B.waitFor(function () { return shownPage(page); }, 10000, "the page " + page);
        await B.sleep(500);

        var url = picture(), content = document.getElementById("content");
        var bd = content.querySelector(":scope > .theme-backdrop");
        if (!url) {
            if (bd && !bd.hidden) throw new Error("a backdrop shows while the look has no picture");
            out.notes.push("the look has no picture, and no backdrop shows");
        } else {
            if (!bd || bd.hidden) throw new Error("the look has a picture and no backdrop shows");
            if (content.firstElementChild !== bd) throw new Error("the backdrop is not the page area's first child, under the pages");
            var cs = getComputedStyle(bd);
            if (cs.backgroundImage.indexOf(url) < 0) throw new Error("the backdrop draws " + cs.backgroundImage + ", not the look's picture");
            var img = await load(url);
            var cr = content.getBoundingClientRect(), br = bd.getBoundingClientRect();
            var width = Math.min(cr.width, 1176), height = width * 240 / 1176;
            var got = [br.left - cr.left, br.top - cr.top, br.width, br.height].map(r1).join(" ");
            var want = [cr.width - width, 0, width, height].map(r1).join(" ");
            out.notes.push("the picture is " + img.naturalWidth + " by " + img.naturalHeight + ", the page area " + r1(cr.width) + " by " + r1(cr.height)
                + ", the backdrop's box " + got + " (left, top, width, height), ThemeBackdrop's " + want);
            if (!near(br.right, cr.right) || !near(br.top, cr.top) || !near(br.width, width) || !near(br.height, height))
                throw new Error("the backdrop's box is " + got + ", where ThemeBackdrop's is " + want);
            if (cs.backgroundSize !== "auto 100%" || cs.backgroundPosition !== "100% 0%" || cs.backgroundRepeat !== "no-repeat")
                throw new Error("the picture is drawn at " + cs.backgroundSize + ", " + cs.backgroundPosition + ", " + cs.backgroundRepeat
                    + ", not as tall as the box at its right");
            var drawn = height * img.naturalWidth / img.naturalHeight;
            out.notes.push("drawn " + r1(drawn) + " wide, " + (drawn > width + 0.01 ? "cut at the box's left" : "whole"));
            if (cs.pointerEvents !== "none") throw new Error("the backdrop takes presses");
            var home = page === "#/home", mask = cs.maskImage || cs.webkitMaskImage || "none";
            if (home ? mask !== "none" : mask.indexOf("66px") < 0 || mask.indexOf("86px") < 0)
                throw new Error("on " + page + " the backdrop's mask is " + mask);
            var rtl = document.documentElement.dir === "rtl";
            if (cs.opacity !== (rtl ? "0.6" : "1")) throw new Error("the backdrop's opacity is " + cs.opacity + " under " + (rtl ? "right to left" : "left to right"));
            out.notes.push((home ? "all of the picture shows" : "the header strip shows, mask " + mask) + ", opacity " + cs.opacity + ", no press");
            if (home) {
                var card = document.querySelector("#page-home .home-engine");
                var fill = (look().Colors || []).filter(function (c) { return c && c.Key === "HomeEngineCardBrush"; })[0];
                out.notes.push("Home's engine card fill: box " + (fill ? fill.Value : "none") + ", page " + (card ? getComputedStyle(card).backgroundColor : "no card"));
            }
        }
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (typeof args.back === "string" && settings() && idOf(settings().SelectedThemeId) !== args.back) {
                M.set(settings(), "SelectedThemeId", args.back);
                await B.waitFor(function () { return idOf(settings().SelectedThemeId) === args.back; }, 8000, "the theme put back");
                out.notes.push("clean-up: the picked theme is " + JSON.stringify(args.back) + " again");
            }
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
