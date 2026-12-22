// Checks the picture part of the theme builder (Views/ThemeBuilderDialog.xaml
// 46-124 and .xaml.cs 286-556, pages/theme-builder.js) on a box, whose
// model/ThemeBuilder.cs runs PadForge's lines and whose
// model/shims/BoxPictures.cs draws the picture. The computer's file picker is
// stood in for: the page gets the run's own files when it opens one. What it
// checks:
// - New Theme opens with no picture, with No Picture and Match the Picture
//   off and the picture's rows hidden.
// - From a File with a PNG of 800 by 1200 in three bands, red over green over
//   blue. The dialog draws a picture of 2352 by 480 whose pixel at 1742, 200
//   is the middle band's green toned toward the theme's background, clear at
//   the left of the photo's box and half clear in the middle of each fade, as
//   ThemePicture.Compose works them out (ThemePicture.cs 51-125). The theme
//   takes its four colors from the picture (TakePicture, 361-389). The page's
//   backdrop draws the same address.
// - Position at 0 shows the red and at 100 the blue. An arrow key moves it by
//   1 and Page Down by 10. A drag of the mouse leaves the picture of the last
//   place, and the reset puts back 50 and the first picture, every pixel of
//   it.
// - A typed Accent and Background, whose tone the picture takes, go back to
//   the first colors with Match the Picture.
// - A file that holds no picture opens PadForge's notice, under which the box
//   takes nothing for the dialog, and the picture stays.
// - A second file, a JPEG, starts at 50 and leaves the colors. So does one
//   that comes just after a place the slider has not taken yet.
// - The other base tones the picture as that ground does (ToneDark and
//   ToneLight, ThemePicture.cs 37).
// - No Picture clears the picture and its rows.
// - Save lists the theme with its picture, whose pixels are the dialog's. Edit
//   opens it with the picture the file keeps and with no Position, and Match
//   the Picture takes its colors.
// - Cancel puts the look back with its picture, and it holds, also when a new
//   place of Position comes just before it.
// - From a Steam Game with Community Configs off says so and offers the
//   switch, which turns the setting on and puts the focus in the search box.
//   Enter there searches and leaves the builder open. With a query in the
//   run's settings, as --set '{"query": "..."}', a search for a word of no
//   game says so, the search lists games, Enter on one leaves the builder
//   open and gets its picture, its name goes into the name box, and its
//   logo's switch changes the picture's logo alone. Page Down, Space and Home
//   pick rows of the list, and of three games picked in a row the last one's
//   picture and name stand.
//
// The clean-up cancels a builder still open, takes the file's tile off the
// list and puts back the theme, the group and Community Configs. The file
// stays beside the program, as PadForge leaves a removed file where it is,
// and is deleted by hand after the run, by its name. The notes name no game.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/ThemeBuilderDialog.xaml");
    var NAME = "PadForge Picture Check";
    var HAND = String.fromCharCode(0x2026), APOS = String.fromCharCode(0x2019);
    var ACCENT = "#3366CC", GROUND = "#203040";
    var RED = [208, 48, 48], GREEN = [48, 160, 80], BLUE = [48, 80, 208];
    // The picture's size (ThemeDefinition.cs, PictureWidth and
    // PictureHeight) and the point the bands are read at, where the photo
    // is whole.
    var WIDTH = 2352, HEIGHT = 480, X = 1742, Y = 200;
    var ownClick = HTMLInputElement.prototype.click, accept = null;

    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        Save: "Save", // 62
        Cancel: "Cancel", // 63
        Light: "Light", // 1100
        Dark: "Dark", // 1101
        NewTheme: "New Theme" + HAND, // 1102
        EditTheme: "Edit Theme", // 1108
        NewTitle: "New Theme", // 1121
        DefaultName: "My Theme", // 1124
        Picture: "Picture", // 1127
        FromGame: "From a Steam Game" + HAND, // 1128
        FromFile: "From a File" + HAND, // 1129
        NoPicture: "No Picture", // 1130
        Position: "Position", // 1135
        PositionTip: "Moves the picture up or down in its window.", // 1136
        ShowLogo: "Show the Game" + APOS + "s Logo", // 1137
        Match: "Match the Picture", // 1139
        MatchTip: "Takes the four colors from the picture.", // 1140
        Fetching: "Getting the picture from Steam" + HAND, // 1131
        Failed: "PadForge can" + APOS + "t read that file as a picture.", // 1151
        ConfigsLine: "PadForge connects to Steam" + APOS + "s servers only when you search, open a config, check imported configs for updates or get a game" + APOS + "s picture. No telemetry, no Steam account.", // 4939
        Enable: "Enable Community Configs", // 4956
        Search: "Search Games", // 4957
        Games: "Games", // 4958
        NoGames: "No games found on the Steam store.", // 4959
        Searching: "Searching Steam" + HAND // 4960
    };

    var s0 = null, g0 = null, configs0 = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function seen(el) { return !!el && el.getClientRects().length > 0; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function rec(line, what) { out.records.push({ line: line, check: what }); }
    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function look() { var r = M.root(); return (r && r.Look) || {}; }
    function gallery() { var s = vm(); return s && s.ThemeGallery; }
    function tiles() { var g = gallery(), sh = g && g.Shown; return sh && Array.isArray(sh.Tiles) ? sh.Tiles : []; }
    function files() { return tiles().filter(function (t) { return t && t.IsFile === true; }); }
    function ours() { return files().filter(function (t) { return str(t.Id).indexOf("File:" + NAME) === 0; }); }
    function state() { var s = vm(); return { index: s.SelectedThemeIndex, id: str(s.SelectedThemeId) }; }
    function builder() { return known(vm() && vm().ThemeBuilderDialog); }
    function frame() { return q(".pr-dialog.tb-dialog"); }
    function noticeEl() { var d = q(".cf-dialog"); return seen(d) ? d : null; }
    function hexes(d) { return list(d.ColorRowsRows).map(function (r) { return r ? str(r.HexText) : ""; }); }
    function dark(d) { return d.BaseBoxSelectedIndex !== 1; }
    // The look the page wears, as its theme, its colors and its picture's
    // address: each new look comes as new objects, whose $id and $type the
    // text leaves out.
    function sig() {
        var l = look();
        return JSON.stringify([l.Theme, list(l.Colors), str(l.Picture)], function (k, v) { return k === "$id" || k === "$type" ? undefined : v; }) +
            "|" + document.documentElement.getAttribute("data-theme");
    }
    function tileEl(id) {
        return qa("#page-settings .tg-item").filter(function (el) { return el.boxTile && el.boxTile.Id === id; })[0] || null;
    }
    function newThemeButton() {
        return qa('#page-settings .st-card[data-card="Appearance"] .st-theme-buttons button')
            .filter(function (b) { return b.textContent === W.NewTheme; })[0] || null;
    }
    function footButton(f, words) { return qa(".pr-dlg-foot button", f).filter(function (b) { return b.textContent === words; })[0] || null; }

    // Runs test until it throws nothing, and with the time gone throws what
    // it threw last.
    async function until(test, ms, what) {
        var end = Date.now() + ms, last;
        for (;;) {
            try { return test(); } catch (e) { last = e; }
            if (Date.now() > end) throw new Error(what + ": " + last.message);
            await B.sleep(50);
        }
    }

    // -- The run's files --

    // The page's file picker gets these files when it opens.
    function handFiles(picked) {
        accept = null;
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownClick.apply(this, arguments);
            HTMLInputElement.prototype.click = ownClick;
            accept = this.accept;
            var input = this, dt = new DataTransfer();
            picked.forEach(function (f) { dt.items.add(f); });
            input.files = dt.files;
            setTimeout(function () { input.dispatchEvent(new Event("change")); }, 0);
        };
    }
    // Three bands of 800 by 400, one over the other.
    function banded(name, colors, type) {
        var c = document.createElement("canvas");
        c.width = 800;
        c.height = 1200;
        var g = c.getContext("2d");
        colors.forEach(function (rgb, i) {
            g.fillStyle = "rgb(" + rgb.join(",") + ")";
            g.fillRect(0, i * 400, 800, 400);
        });
        var bin = atob(c.toDataURL(type, 1).split(",")[1]), b = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
        return new File([b], name, { type: type });
    }

    // -- The picture --

    // Every pixel of a picture the page has drawn.
    function pixelsOf(img) {
        var c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        var g = c.getContext("2d", { willReadFrequently: true });
        g.drawImage(img, 0, 0);
        return g.getImageData(0, 0, c.width, c.height);
    }
    function at(px, x, y) { var i = (y * px.width + x) * 4; return Array.prototype.slice.call(px.data, i, i + 4); }
    function near(got, want, room) { return want.every(function (v, i) { return Math.abs(got[i] - v) <= room; }); }
    // How many pixels differ, and the box they lie in.
    function differ(a, b) {
        var n = 0, left = a.width, right = -1, top = a.height, bottom = -1;
        if (a.width !== b.width || a.height !== b.height) return { n: -1 };
        for (var i = 0; i < a.data.length; i += 4) {
            if (a.data[i] === b.data[i] && a.data[i + 1] === b.data[i + 1] && a.data[i + 2] === b.data[i + 2] && a.data[i + 3] === b.data[i + 3]) continue;
            var x = (i / 4) % a.width, y = Math.floor(i / 4 / a.width);
            n++;
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
        }
        return { n: n, left: left, right: right, top: top, bottom: bottom };
    }
    function same(a, b, what) { var d = differ(a, b); check(d.n === 0, what + ": " + d.n + " pixels differ"); }
    // A band's color under the theme's background at 40 of 255 on a dark
    // ground and 150 of 255 on a light one (ThemePicture.cs 37 and 87).
    function toned(rgb, d) {
        var a = (dark(d) ? 40 : 150) / 255, hex = hexes(d)[0];
        return rgb.map(function (c, i) { return Math.round(c * (1 - a) + parseInt(hex.substr(1 + i * 2, 2), 16) * a); });
    }
    // The picture the dialog draws, once it is the one the box has, is
    // another than the one at the address old, where one is given, and shows
    // the band at the point. Gives its address and its pixels.
    async function shows(o, band, what, room, old) {
        return until(function () {
            var url = str(o.d.PictureViewSource), img = o.p.img;
            check(url && img.getAttribute("src") === url && img.complete && img.naturalWidth > 0, "the box's picture is not drawn");
            check(url !== old, "the picture is still the one before it");
            var px = pixelsOf(img), want = toned(band, o.d).concat(255), got = at(px, X, Y);
            check(px.width === WIDTH && px.height === HEIGHT, "the picture is " + px.width + " by " + px.height);
            check(near(got, want, room || 2), "the pixel at " + X + ", " + Y + " reads " + got + " and not " + want);
            return { url: url, px: px, got: got };
        }, 12000, what);
    }
    // The page's backdrop drawing the picture at an address, or none.
    async function backdrop(url, what) {
        await until(function () {
            var b = q(".theme-backdrop");
            check(str(look().Picture) === url, "the look's picture is another");
            check(url ? !!b && !b.hidden && b.style.backgroundImage.indexOf(url) >= 0 : !b || b.hidden, "the backdrop draws another");
        }, 10000, what);
    }

    // -- The dialog --

    function rowOf(f, words) {
        var l = qa(".pr-dlg-label", f).filter(function (x) { return x.textContent === words; })[0];
        return l ? l.closest(".setting-row") : null;
    }
    function parts(f) {
        var bs = qa(".tb-sources button", f), place = rowOf(f, W.Position), logo = rowOf(f, W.ShowLogo);
        var p = {
            sources: q(".tb-sources", f), game: bs[0], file: bs[1], none: bs[2],
            panel: q(".tb-game", f), off: q(".tb-off", f), enable: q(".tb-off button", f),
            find: q(".tb-search-panel", f), search: q("input.tb-search", f), games: q(".tb-games", f), status: q(".tb-status", f),
            frame: q(".tb-frame", f), ground: q(".tb-ground", f), img: q("img.tb-picture", f),
            place: place, slider: place && q("input.ui-slider", place), placeReset: place && q('button[data-ui="SettingResetButton"]', place),
            logo: logo, logoSwitch: logo && q(".switch-check-box input", logo), logoReset: logo && q('button[data-ui="SettingResetButton"]', logo),
            colors: q(".tb-colors-line", f), match: q(".tb-colors-line button", f), name: q("input.tb-name", f), base: q("select.tb-base", f),
            boxes: qa("input.tb-hex", f), save: footButton(f, W.Save), cancel: footButton(f, W.Cancel)
        };
        Object.keys(p).forEach(function (k) { check(p[k], "the builder draws no " + k); });
        return p;
    }
    async function opened(title, what) {
        var d = await B.waitFor(builder, 15000, what + ": the box's builder");
        var f = await B.waitFor(frame, 5000, what + ": the page's window");
        await B.waitFor(function () { return hexes(d).length === 4 && qa("input.tb-hex", f).length === 4; }, 5000, what + ": the four colors");
        check(d.Title === title && q(".pr-dlg-title", f).textContent === title, what + ": the title is not " + title);
        await B.waitFor(function () { return f.getAnimations({ subtree: true }).length === 0; }, 3000, what + ": the window's opening");
        return { d: d, f: f, p: parts(f) };
    }
    async function newTheme(what) {
        B.click(newThemeButton(), W.NewTheme);
        return opened(W.NewTitle, what);
    }
    async function closed(what) { await B.waitFor(function () { return !builder() && !frame(); }, 15000, what); }
    // What the box holds of the picture part, and what the page draws of it.
    async function stands(o, want, what) {
        await until(function () {
            var d = o.d, p = o.p;
            var box = {
                none: d.NoPictureButtonEnabled, match: d.MatchButtonEnabled, panel: d.GamePanelVisible,
                frame: d.PictureFrameVisible, place: d.PositionRowVisible, logo: d.LogoRowVisible
            };
            var page = {
                none: !p.none.disabled, match: !p.match.disabled, panel: seen(p.panel),
                frame: seen(p.frame), place: seen(p.place), logo: seen(p.logo)
            };
            Object.keys(want).forEach(function (k) {
                check(box[k] === want[k], "the box has " + k + " " + box[k]);
                check(page[k] === want[k], "the page has " + k + " " + page[k]);
            });
        }, 8000, what);
    }
    var EMPTY = { none: false, match: false, panel: false, frame: false, place: false, logo: false };
    var PHOTO = { none: true, match: true, panel: false, frame: true, place: true, logo: false };

    async function freshReads(o, want, what) {
        var fr = await B.fresh();
        Object.keys(want).forEach(function (k) {
            var got = fr.get(o.d.$id, k);
            check(got === want[k], what + ": a fresh connection reads " + k + " as " + JSON.stringify(got));
        });
    }
    async function place(o, v, what) {
        await until(function () {
            check(o.d.PositionSliderValue === v, "the box has Position " + o.d.PositionSliderValue);
            check(Math.abs(+o.p.slider.value - v) < 0.001, "the slider stands at " + o.p.slider.value);
        }, 8000, what);
    }
    async function colorsAre(o, want, what) {
        await until(function () {
            var got = hexes(o.d);
            check(got.join() === want.join(), "the colors are " + got.join(" "));
            check(o.p.boxes.map(function (b) { return b.value; }).join() === want.join(), "the boxes read otherwise");
        }, 8000, what);
    }
    async function pick(o, file) {
        handFiles([file]);
        B.click(o.p.file, W.FromFile);
        await B.waitFor(function () { return accept !== null; }, 3000, "the computer's file picker");
    }

    // The look once it has held still for 600 ms.
    async function settled(what) {
        var last = sig(), since = Date.now();
        await B.waitFor(function () {
            var now = sig();
            if (now !== last) { last = now; since = Date.now(); }
            return Date.now() - since >= 600;
        }, 10000, what);
        return last;
    }
    // Waits for the look to be what sig gave as want. When it is not, the
    // notes get the parts that differ, a color by its key and its two values.
    async function looks(want, what) {
        try {
            await B.waitFor(function () { return sig() === want; }, 8000, what);
        } catch (e) {
            var a = JSON.parse(want.slice(0, want.lastIndexOf("|"))), b = JSON.parse(sig().slice(0, sig().lastIndexOf("|"))), was = {}, found = [];
            a[1].forEach(function (c) { was[c.Key] = JSON.stringify([c.Value, c.Stops]); });
            b[1].forEach(function (c) {
                var v = JSON.stringify([c.Value, c.Stops]);
                if (was[c.Key] !== v) found.push(c.Key + " " + was[c.Key] + " then " + v);
                delete was[c.Key];
            });
            Object.keys(was).forEach(function (k) { found.push(k + " gone"); });
            out.notes.push(what + ": themes " + a[0] + " and " + b[0] + ", pictures " + !!a[2] + " and " + !!b[2] + ", " + found.length + " colors differ: " + found.slice(0, 8).join(", "));
            throw e;
        }
    }
    // The look back as it was, and still so 1.5 s later: the builder's own
    // look comes 120 ms after a change (107), so one that a closed builder
    // put on would show by then.
    async function lookBack(want, what) {
        await looks(want, what);
        var end = Date.now() + 1500;
        while (Date.now() < end) {
            check(sig() === want, what + ": the look changed again");
            await B.sleep(40);
        }
        check(!builder(), what + ": a builder is open");
    }

    function box(el) { return el.getBoundingClientRect(); }
    function is(got, want, what) { check(Math.abs(got - want) <= 0.6, what + " is " + got.toFixed(1) + " and not " + want.toFixed(1)); }

    try {
        if (!B || !M || !window.BoxBlissBox) throw new Error("the kit, the page's model or its file picker is missing");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () { return vm() && list(look().Colors).length; }, 20000, "the box's Settings and look");
        check(!builder(), "a builder is open already, so nothing was changed");
        check(!ours().length, "a theme file named for this run is listed already, so nothing was changed");
        s0 = state();
        g0 = vm().SelectedSettingsGroup;
        configs0 = vm().EnableCommunityConfigLookup === true;
        if (g0 !== "General") {
            B.click(qa("#page-settings .st-group-list .st-group-button")[0], "General");
            await B.waitFor(function () { return vm().SelectedSettingsGroup === "General"; }, 5000, "the General group");
        }
        // The box takes nothing outside the builder while it is open, so
        // Community Configs is turned off first.
        if (configs0) {
            M.set(vm(), "EnableCommunityConfigLookup", false);
            await B.waitFor(function () { return vm().EnableCommunityConfigLookup === false; }, 5000, "Community Configs off");
        }
        await B.waitFor(newThemeButton, 10000, W.NewTheme);
        var files0 = files().length;
        var before = await settled("the look before New Theme"), beforePicture = str(look().Picture);

        B.step("New Theme");
        var o = await newTheme("New Theme"), d = o.d, p = o.p;
        check([p.game, p.file, p.none].map(function (b) { return b.textContent; }).join("|") === [W.FromGame, W.FromFile, W.NoPicture].join("|"), "the picture's buttons read otherwise");
        check(p.match.textContent === W.Match && p.match.title === W.MatchTip, "Match the Picture or its tip reads otherwise");
        await stands(o, EMPTY, "New Theme");
        await freshReads(o, { NoPictureButtonEnabled: false, MatchButtonEnabled: false, PictureFrameVisible: false, PositionRowVisible: false, LogoRowVisible: false, GamePanelVisible: false }, "New Theme");
        check(!d.PictureViewSource && !p.img.getAttribute("src"), "New Theme holds a picture");
        var opening = hexes(d);
        out.notes.push("New Theme opened with No Picture and Match the Picture off and no picture, read on a fresh connection, on the base " + (dark(d) ? W.Dark : W.Light));

        B.step("From a File");
        var bands = banded("padforge-bands.png", [RED, GREEN, BLUE], "image/png");
        await pick(o, bands);
        check(accept === ".png,.jpg,.jpeg,.bmp,.gif,.webp", "the file picker offers " + accept);
        await stands(o, PHOTO, "From a File");
        var first = await shows(o, GREEN, "From a File");
        check(/^\/picture\/[0-9a-f]{32}$/.test(first.url), "the picture's address is of another kind");
        // The fades (ThemePicture.cs 34 and 65-85): across, over 0.28 of the
        // photo's box from its left edge at 658.56, and down, from 384 to 480.
        [[600, Y, 0], [896, Y, 128], [1140, Y, 255], [X, 383, 255], [X, 432, 126], [X, 479, 1]].forEach(function (a) {
            var got = at(first.px, a[0], a[1])[3];
            check(Math.abs(got - a[2]) <= 2, "the picture's alpha at " + a[0] + ", " + a[1] + " is " + got + " and not " + a[2]);
        });
        var colors = hexes(d);
        check(colors.join() !== opening.join(), "the theme took no colors from the picture");
        check(d.NameBoxText === W.DefaultName, "a file changed the name");
        await place(o, 50, "From a File");
        await freshReads(o, { PictureFrameVisible: true, PositionRowVisible: true, PositionSliderValue: 50, LogoRowVisible: false, NoPictureButtonEnabled: true, MatchButtonEnabled: true, PictureViewSource: first.url }, "From a File");
        check(getComputedStyle(p.ground).backgroundColor.replace(/[^0-9,]/g, "") === [1, 3, 5].map(function (i) { return parseInt(str(d.PictureGroundFill).substr(i, 2), 16); }).join(), "the picture's ground is not the box's");
        out.notes.push("the banded PNG drew 2352 by 480, its pixel at 1742, 200 reading " + first.got.join(" ") + " for the green band toned to " + toned(GREEN, d).join(" ") + ", with both fades half clear at their middles, and gave the colors " + colors.join(" "));

        // The markup's rooms and sizes (47-124, Dialogs.xaml 68-71).
        is(box(p.file).left - box(p.game).right, 8, "the room after From a Steam Game");
        is(box(p.none).left - box(p.file).right, 8, "the room after From a File");
        is(box(p.sources).height, 30, "the buttons' line");
        is(box(p.frame).top - box(p.sources).bottom, 12, "the room over the picture");
        is(box(p.frame).width, box(p.sources).width, "the picture's width");
        is(box(p.ground).height, box(p.ground).width * 240 / 1176, "the picture's height");
        is(box(p.place).top - box(p.frame).bottom, 0, "the room over Position");
        is(box(p.place).height, 44, "Position's row");
        is(box(p.colors).top - box(p.place).bottom, 4, "the room over Colors");
        is(box(p.colors).right - box(p.match).right, 0, "the room after Match the Picture");
        check(p.img.alt === W.Picture && p.slider.getAttribute("aria-label") === W.Position && rowOf(o.f, W.Position).querySelector(".pr-dlg-label").title === W.PositionTip, "the picture or Position is named otherwise");

        await backdrop(first.url, "the backdrop after From a File");
        out.notes.push("the page's backdrop draws the dialog's picture from the same address");

        B.step("Position");
        await B.slide(p.slider, 0, W.Position);
        var top = await shows(o, RED, "Position at 0");
        await place(o, 0, "Position at 0");
        await freshReads(o, { PositionSliderValue: 0, PictureViewSource: top.url }, "Position at 0");
        await B.slide(p.slider, 100, W.Position);
        var foot = await shows(o, BLUE, "Position at 100");
        await place(o, 100, "Position at 100");
        await freshReads(o, { PositionSliderValue: 100, PictureViewSource: foot.url }, "Position at 100");
        check(first.url !== top.url && top.url !== foot.url && first.url !== foot.url, "two places have one address");
        await backdrop(foot.url, "the backdrop at 100");
        out.notes.push("Position at 0 read " + top.got.join(" ") + " and at 100 " + foot.got.join(" ") + ", the red and the blue band under the same tone");
        await B.press(p.slider, "ArrowLeft", W.Position);
        await place(o, 99, "the left arrow");
        await B.press(p.slider, "PageDown", W.Position);
        await place(o, 89, "Page Down");
        await freshReads(o, { PositionSliderValue: 89 }, "Page Down");
        // From the thumb to near the left end in many small moves.
        var r = box(p.slider), y = r.top + r.height / 2, x = r.left + 10 + (r.width - 20) * 0.89, path = [];
        for (var i = 0; i <= 24; i++) path.push([x + (r.left + r.width * 0.12 - x) * i / 24, y]);
        await B.mouseDrag(path);
        var end = await until(function () {
            var v = +p.slider.value;
            check(v > 2 && v < 25 && Math.abs(d.PositionSliderValue - v) < 0.001, "the box has " + d.PositionSliderValue + " and the slider " + v);
            return v;
        }, 8000, "the drag's end");
        var dragged = await shows(o, RED, "the picture after the drag");
        await B.sleep(700);
        check(str(d.PictureViewSource) === dragged.url && p.img.getAttribute("src") === dragged.url, "the picture changed again after the drag");
        await backdrop(dragged.url, "the backdrop after the drag");
        out.notes.push("the left arrow moved Position by 1 and Page Down by 10, and a drag of 24 moves left the picture of its last place, " + end.toFixed(1));

        B.click(p.placeReset, "Position's reset");
        await place(o, 50, "Position's reset");
        var back = await shows(o, GREEN, "Position's reset");
        same(back.px, first.px, "the picture after the reset");
        await freshReads(o, { PositionSliderValue: 50 }, "Position's reset");
        out.notes.push("Position's reset put back 50 and every pixel of the first picture");

        B.step("Match the Picture");
        await B.typeThenLeave(p.boxes[1], ACCENT, "Accent's box");
        await B.typeThenLeave(p.boxes[0], GROUND, "Background's box");
        await colorsAre(o, [GROUND, ACCENT, colors[2], colors[3]], "the typed colors");
        var typed = await shows(o, GREEN, "the picture under the typed Background");
        check(differ(typed.px, first.px).n > 0, "the typed Background left the picture's tone");
        B.click(p.match, W.Match);
        await colorsAre(o, colors, W.Match);
        back = await shows(o, GREEN, W.Match);
        same(back.px, first.px, "the picture after Match the Picture");
        var fr = await B.fresh(), rowsNow = list(fr.get(d.$id, "ColorRowsRows")).map(function (w) { return w && w.$ref !== undefined ? fr.obj(w.$ref) : w; });
        check(rowsNow.map(function (w) { return w.HexText; }).join() === colors.join(), "a fresh connection reads other colors after Match the Picture");
        out.notes.push("Match the Picture put back the four colors after a typed Accent and Background, read on a fresh connection, and the picture's tone followed both");

        B.step("a file that holds no picture");
        await pick(o, new File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])], "padforge-broken.png", { type: "image/png" }));
        var notice = await B.waitFor(noticeEl, 8000, "PadForge's notice");
        check(q(".pr-dlg-title", notice).textContent === W.NewTitle && q(".pr-dlg-subtitle", notice).textContent === W.Failed, "the notice reads otherwise");
        var ok = qa(".pr-dlg-foot > button", notice);
        check(ok.length === 1, "the notice has " + ok.length + " buttons");
        M.invoke(d, "NoPicture_Click");
        await B.sleep(500);
        check(d.PictureFrameVisible === true && str(d.PictureViewSource) === back.url, "the dialog took a call under the notice");
        B.click(ok[0], "the notice's button");
        await B.waitFor(function () { return !noticeEl() && !known(vm().ConfirmDialog); }, 5000, "the notice closed");
        await stands(o, PHOTO, "after the notice");
        check(str(d.PictureViewSource) === back.url && p.img.getAttribute("src") === back.url, "the file that holds no picture changed the picture");
        out.notes.push("a file that holds no picture opened PadForge's notice, the box took no call under it, and the picture stayed");

        B.step("a second file");
        await B.slide(p.slider, 20, W.Position);
        await shows(o, RED, "Position at 20");
        await pick(o, banded("padforge-bands.jpg", [BLUE, RED, GREEN], "image/jpeg"));
        await place(o, 50, "the second file");
        // Red over the first file's red, so the band after it is read as
        // well: at 100 the second file shows its green.
        await shows(o, RED, "the second file", 5);
        await colorsAre(o, colors, "the second file");
        await B.slide(p.slider, 100, W.Position);
        var second = await shows(o, GREEN, "the second file at 100", 5);
        // A place the slider has not taken, then the first file again.
        var token = (await window.BoxBlissBox.postFiles([bands]))[0];
        check(token, "the box took no file");
        M.set(d, "PositionSliderValue", 10);
        M.invoke(d, "FromFile_Click", { token: token });
        back = await shows(o, GREEN, "the first file again", 2, second.url);
        await B.sleep(500);
        await place(o, 50, "the first file again");
        check(str(d.PictureViewSource) === back.url, "the first file's picture changed again");
        same(back.px, first.px, "the first file again");
        out.notes.push("a second file, a JPEG, started at 50 and left the colors set by Match the Picture, and so did a file sent right after a new place of Position");

        B.step("the other base");
        var base0 = d.BaseBoxSelectedIndex, other = dark(d) ? W.Light : W.Dark;
        await B.comboPick(p.base, function (x) { return x.textContent === other; }, "Base");
        await B.waitFor(function () { return d.BaseBoxSelectedIndex === 1 - base0; }, 8000, other + " picked");
        var toneOther = await shows(o, GREEN, "the picture on " + other);
        // Under the light look the dialog's card lets its window's ground
        // through (Dialogs.xaml 595-597), which hides the page behind it.
        await until(function () { check(/^rgb\(/.test(getComputedStyle(o.f).backgroundColor), "the dialog's ground is clear"); }, 5000, other);
        await colorsAre(o, colors, other);
        await B.comboPick(p.base, function (x) { return x.textContent !== other; }, "Base");
        await B.waitFor(function () { return d.BaseBoxSelectedIndex === base0; }, 8000, "the first base picked");
        back = await shows(o, GREEN, "the picture on the first base");
        same(back.px, first.px, "the picture on the first base");
        out.notes.push("on " + other + " the pixel read " + toneOther.got.join(" ") + ", toned as that ground tones it");

        B.step("No Picture");
        B.click(p.none, W.NoPicture);
        await stands(o, EMPTY, W.NoPicture);
        await freshReads(o, { NoPictureButtonEnabled: false, MatchButtonEnabled: false, PictureFrameVisible: false, PositionRowVisible: false, PictureViewSource: null }, W.NoPicture);
        await colorsAre(o, colors, W.NoPicture);
        await backdrop("", W.NoPicture);
        out.notes.push("No Picture cleared the picture, its rows and the backdrop and left the colors, read on a fresh connection");

        B.step("Save");
        await pick(o, bands);
        await stands(o, PHOTO, "the file before Save");
        await shows(o, GREEN, "the file before Save");
        await B.slide(p.slider, 100, W.Position);
        var saved = await shows(o, BLUE, "Position before Save");
        await B.typeThenLeave(p.name, NAME, "the name box");
        await B.waitFor(function () { return d.NameBoxText === NAME && d.SaveButtonEnabled === true && !p.save.disabled; }, 8000, "Save on");
        B.click(p.save, W.Save);
        await closed("the builder closed after Save");
        var tile = await B.waitFor(function () { var t = ours(); return t.length === 1 && state().id === t[0].Id ? t[0] : null; }, 15000, "the saved theme listed and picked");
        check(files().length === files0 + 1, "Save listed " + (files().length - files0) + " files");
        var kept = await until(function () {
            var u = str(look().Picture);
            check(/^\/theme-picture\/[0-9a-f]+$/.test(u), "the look's picture is no theme file's");
            return u;
        }, 8000, "the saved theme's picture");
        await backdrop(kept, "the saved theme's backdrop");
        var img = new Image();
        img.src = kept;
        await img.decode();
        same(pixelsOf(img), saved.px, "the saved theme's picture");
        check(tile.Face && tile.Face.Picture && tile.Face.Picture.Url === kept, "the tile has another picture");
        var el = await B.waitFor(function () { var e = tileEl(tile.Id); return e && q(".tg-picture", e) ? e : null; }, 8000, "the tile's picture");
        out.notes.push("Save listed the theme, picked, and its file's picture has every pixel the dialog showed, on the backdrop and on its tile");

        B.step("Edit");
        var beforeEdit = await settled("the look before Edit");
        B.click(q(".tg-file-button.tg-edit", el), "the file's Edit");
        o = await opened(W.EditTheme, "Edit");
        d = o.d;
        p = o.p;
        await stands(o, { none: true, match: true, panel: false, frame: true, place: false, logo: false }, "Edit");
        await until(function () { check(str(d.PictureViewSource) === kept && p.img.getAttribute("src") === kept && p.img.complete && p.img.naturalWidth === WIDTH, "another picture is drawn"); }, 8000, "Edit's picture");
        await freshReads(o, { PictureViewSource: kept, PictureFrameVisible: true, PositionRowVisible: false, NoPictureButtonEnabled: true, MatchButtonEnabled: true }, "Edit");
        await colorsAre(o, colors, "Edit");
        await backdrop(kept, "Edit's backdrop");
        await B.typeThenLeave(p.boxes[1], ACCENT, "Accent's box");
        await colorsAre(o, [colors[0], ACCENT, colors[2], colors[3]], "Edit's typed Accent");
        B.click(p.match, W.Match);
        await until(function () { check(hexes(d)[1] !== ACCENT, "Accent stays"); }, 8000, "Edit's Match the Picture");
        check(str(d.PictureViewSource) === kept, "Match the Picture changed Edit's picture");
        B.click(p.cancel, W.Cancel);
        await closed("the builder closed after Edit's Cancel");
        await lookBack(beforeEdit, "the look back after Edit's Cancel");
        check(ours().length === 1 && state().id === tile.Id, "Cancel changed the list or the pick");
        out.notes.push("Edit opened the file with its own picture, no Position and no logo, Match the Picture took colors from it, and Cancel put the look back with its picture");

        B.step("a new place and Cancel at once");
        o = await newTheme("New Theme again");
        d = o.d;
        p = o.p;
        await pick(o, bands);
        await shows(o, GREEN, "the file before Cancel");
        await backdrop(str(d.PictureViewSource), "the backdrop before Cancel");
        p.slider.value = "80";
        p.slider.dispatchEvent(new Event("input", { bubbles: true }));
        p.slider.dispatchEvent(new Event("change", { bubbles: true }));
        p.cancel.click();
        await closed("the builder closed after Cancel");
        await lookBack(beforeEdit, "the look back after a new place and Cancel");
        out.notes.push("Cancel right after a new place of Position put the look back, and it held for 1.5 s");

        B.step("From a Steam Game");
        o = await newTheme("New Theme for a game");
        d = o.d;
        p = o.p;
        B.click(p.game, W.FromGame);
        await until(function () {
            check(d.GamePanelVisible === true && d.LookupOffPanelVisible === true && d.SearchPanelVisible === false, "the box shows another panel");
            check(seen(p.off) && !seen(p.find), "the page shows another panel");
        }, 8000, "Community Configs off");
        check(q(".tb-note", p.off).textContent === W.ConfigsLine && p.enable.textContent === W.Enable, "the line or the switch reads otherwise");
        is(box(p.panel).top - box(p.sources).bottom, 10, "the room over the search");
        is(box(p.enable).top - box(q(".tb-note", p.off)).bottom, 8, "the room over Enable Community Configs");
        is(box(p.enable).left - box(p.off).left, 0, "the room before Enable Community Configs");
        B.click(p.enable, W.Enable);
        await until(function () {
            check(d.SearchPanelVisible === true && d.LookupOffPanelVisible === false, "the box shows another panel");
            check(seen(p.find) && !seen(p.off) && !seen(p.games) && !seen(p.status), "the page shows another panel");
            check(document.activeElement === p.search, "the search box has no focus");
        }, 8000, "Community Configs on");
        fr = await B.fresh();
        check(fr.get(vm().$id, "EnableCommunityConfigLookup") === true, "a fresh connection reads Community Configs off");
        check(p.search.placeholder === W.Search && p.search.getAttribute("aria-label") === W.Search && p.games.getAttribute("aria-label") === W.Games, "the search box or the list is named otherwise");
        var heard = B.asks(["SaveButton_Click", "GameSearchBox_KeyDown", "GameList_SelectionChanged"]);
        await B.press(p.search, "Enter", "the search box");
        await B.sleep(700);
        check(builder() === d && seen(o.f), "Enter in the search box closed the builder");
        check(heard.got.map(function (h) { return h.command; }).join() === "GameSearchBox_KeyDown", "Enter in the search box sent " + heard.got.map(function (h) { return h.command; }).join());
        out.notes.push("From a Steam Game with Community Configs off showed its line and its switch, the switch turned it on, read on a fresh connection, with the focus in the search box, and Enter there left the builder open");

        var query = str(args.query).trim(), reached = false, logoSeen = false, keyed = false, none = false;
        // What the status shows, each time it changes.
        var said = [], watcher = new MutationObserver(function () { if (!p.status.hidden) said.push(p.status.textContent); });
        watcher.observe(p.status, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
        async function searchFor(words) {
            said.length = 0;
            p.search.focus();
            p.search.value = words;
            p.search.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: words }));
            await B.waitFor(function () { return said.indexOf(W.Searching) >= 0; }, 5000, "the status of the search under way");
            await B.waitFor(function () { return d.GameStatusText !== W.Searching; }, 40000, "the search's end");
        }
        if (query) {
            B.step("the search");
            await searchFor("zqxjkvzqxjkv");
            none = d.GameStatusText === W.NoGames;
            if (none) await until(function () { check(!seen(p.games) && seen(p.status) && p.status.textContent === W.NoGames, "the page says otherwise"); }, 5000, "a search that finds no game");
            out.notes.push("the search for a word of no game ended with " + JSON.stringify(d.GameStatusText));
            await searchFor(query);
            var found = list(d.GameListItems).length;
            reached = d.GameListVisible === true && found > 0;
            if (!reached) out.notes.push("the search ended with " + JSON.stringify(d.GameStatusText) + " and " + found + " games");
        }
        if (reached) {
            var rows = await until(function () {
                var rs = qa(".tb-game-row", p.games);
                check(seen(p.games) && rs.length === found && rs.every(function (w, i) { return w.textContent === d.GameListItems[i]; }), "the list shows other rows");
                return rs;
            }, 5000, "the games listed");
            is(box(p.games).top - box(p.search).bottom, 8, "the room over the games");
            check(box(p.games).height <= 176.5, "the games are " + box(p.games).height + " tall");
            check(rows.every(function (w) { return Math.abs(box(w).height - 40) <= 0.6; }), "a game's row is not 40 tall");
            out.notes.push("the search listed " + found + " games");
            heard.got.length = 0;
            said.length = 0;
            var picked = -1;
            for (var n = 0; n < rows.length && n < 6 && picked < 0; n++) {
                await B.press(rows[n], "Enter", "a game's row");
                await B.waitFor(function () { return d.GameListSelectedIndex === n; }, 5000, "the game picked");
                await B.waitFor(function () { return d.PictureFrameVisible === true || (d.GameStatusVisible === true && d.GameStatusText.indexOf(HAND) < 0); }, 60000, "the game's picture");
                check(builder() === d && seen(o.f), "Enter on a game closed the builder");
                if (d.PictureFrameVisible === true) picked = n;
                else out.notes.push("game " + (n + 1) + " gave " + JSON.stringify(d.GameStatusText));
            }
            check(heard.got.every(function (h) { return h.command === "GameList_SelectionChanged"; }), "Enter on a game sent something else");
            check(picked >= 0, "no game listed gave a picture");
            logoSeen = d.LogoRowVisible === true;
            await stands(o, { none: true, match: true, panel: true, frame: true, place: true, logo: logoSeen }, "the game's picture");
            check(said.indexOf(W.Fetching) >= 0, "the status under the fetch said " + JSON.stringify(said));
            await until(function () { check(d.GameStatusVisible === false && !seen(p.status), "the status still shows"); }, 5000, "the game's picture");
            await until(function () { check(d.NameBoxText === d.GameListItems[picked].slice(0, 80) && p.name.value === d.NameBoxText, "the name is another"); }, 5000, "the game's name");
            var game = await until(function () {
                var u = str(d.PictureViewSource);
                check(u && p.img.getAttribute("src") === u && p.img.complete && p.img.naturalWidth === WIDTH && p.img.naturalHeight === HEIGHT, "the box's picture is not drawn");
                return { url: u, px: pixelsOf(p.img) };
            }, 15000, "the game's picture");
            await backdrop(game.url, "the backdrop of the game's picture");
            out.notes.push("Enter on game " + (picked + 1) + " left the builder open and drew its picture, 2352 by 480, on the backdrop too, its name went into the name box, and it came with a logo: " + logoSeen);
            if (logoSeen) {
                check(d.LogoSwitchChecked === true && p.logoSwitch.checked, "the logo's switch starts off");
                B.click(p.logoSwitch.closest("label"), W.ShowLogo);
                await B.waitFor(function () { return d.LogoSwitchChecked === false && !p.logoSwitch.checked; }, 8000, "the logo's switch off");
                var bare = await until(function () {
                    var u = str(d.PictureViewSource);
                    check(u !== game.url && p.img.getAttribute("src") === u && p.img.complete, "the box's picture is not drawn");
                    return pixelsOf(p.img);
                }, 12000, "the picture without its logo");
                await freshReads(o, { LogoSwitchChecked: false, LogoRowVisible: true }, "the logo's switch off");
                // The logo's box, 300 by 116 around 940, 84, and its shadow,
                // which reaches 28 past it (ThemePicture.cs 40 and 107-117).
                var parted = differ(game.px, bare);
                check(parted.n > 0 && parted.left >= 790 - 29 && parted.right <= 1090 + 29 && parted.bottom <= 142 + 29, "the switch changed pixels from " + [parted.left, parted.top, parted.right, parted.bottom].join(" "));
                B.click(p.logoReset, "the logo's reset");
                await B.waitFor(function () { return d.LogoSwitchChecked === true && p.logoSwitch.checked; }, 8000, "the logo's reset");
                await until(function () {
                    check(p.img.getAttribute("src") === str(d.PictureViewSource) && p.img.complete, "the box's picture is not drawn");
                    same(pixelsOf(p.img), game.px, "after the logo's reset");
                }, 12000, "the picture with its logo again");
                out.notes.push("the logo's switch changed " + parted.n + " pixels, all inside " + [parted.left, parted.top, parted.right, parted.bottom].join(" ") + ", and its reset put every one back");
            }
            if (picked === 0 && rows.length > 4) {
                B.step("the list's keys");
                rows = qa(".tb-game-row", p.games);
                await B.press(rows[0], "PageDown", "the first game's row");
                await B.waitFor(function () { return d.GameListSelectedIndex === 3 && document.activeElement === rows[3]; }, 5000, "Page Down on the first game");
                rows[1].focus();
                await B.press(rows[1], " ", "the second game's row");
                await B.waitFor(function () { return d.GameListSelectedIndex === 1; }, 5000, "Space on the second game");
                await B.press(rows[1], "Home", "the second game's row");
                await B.waitFor(function () { return d.GameListSelectedIndex === 0 && document.activeElement === rows[0]; }, 5000, "Home");
                await until(function () {
                    check(d.GameStatusVisible === false, "the status says " + JSON.stringify(d.GameStatusText));
                    check(d.NameBoxText === d.GameListItems[0].slice(0, 80) && p.name.value === d.NameBoxText, "the name is another");
                    check(p.img.getAttribute("src") === str(d.PictureViewSource) && p.img.complete, "the box's picture is not drawn");
                    same(pixelsOf(p.img), game.px, "after the keys");
                }, 60000, "the first game's picture again");
                await B.sleep(4000);
                check(d.NameBoxText === d.GameListItems[0].slice(0, 80), "a game picked before the last gave its name");
                same(pixelsOf(p.img), game.px, "4 s after the keys");
                keyed = true;
                out.notes.push("Page Down, Space and Home picked games 4, 2 and 1 one after the other, and the last one's picture and name stood 4 s later");
            }
        }
        watcher.disconnect();
        heard.stop();
        B.click(p.cancel, W.Cancel);
        await closed("the builder closed after the game's Cancel");
        await lookBack(beforeEdit, "the look back after the game's Cancel");

        rec(50, "From a Steam Game sends FromGame_Click, which opens the search under the buttons. With Community Configs off it shows PadForge's line and the switch");
        rec(53, "From a File opens the computer's file picker for .png, .jpg, .jpeg, .bmp, .gif and .webp, posts the file and sends FromFile_Click. The box draws a banded PNG of 800 by 1200 as ThemePicture.Compose works it out, read pixel by pixel on the page, takes the theme's colors from it, and the page's backdrop draws the same address. A second file starts at 50 and leaves the colors, and one that holds no picture opens PadForge's notice and leaves the picture");
        rec(56, "No Picture is off with no picture and on with one. It sends NoPicture_Click, which clears the picture, its rows and the backdrop and leaves the colors, read on a fresh connection");
        rec(67, "Enable Community Configs sends EnableLookup_Click, which turns the setting on, read on a fresh connection, and shows the search with the focus in its box");
        rec(72, "Enter in the search box sends GameSearchBox_KeyDown and leaves the builder open" + (reached ? ". A typed query lists Steam's games" : ""));
        rec(92, "The dialog draws the box's picture, 2352 by 480, at its width on the theme's ground, and again for each change. Save writes it with every pixel the dialog showed, the theme's tile draws it, and Edit draws the picture the file keeps");
        rec(101, "Position writes PositionSliderValue: 0 shows the picture's top and 100 its foot, read on a fresh connection, the arrow keys move it by 1 and Page Down by 10, and a drag leaves the picture of its last place. A new place just before Cancel leaves the look as it was");
        rec(104, "Position's reset puts back 50, read on a fresh connection, and every pixel of the first picture");
        rec(120, "Match the Picture is off with no picture and on with one. It sends Match_Click, which puts back the four colors the picture gives after a typed Accent and Background, read on a fresh connection, and takes colors from the picture an edited theme's file keeps");
        if (reached) {
            rec(76, "The games the search found, " + found + " rows of 40. Enter on a row sends GameList_SelectionChanged and leaves the builder open, and the box gets the game's picture from Steam and puts its name into the name box" + (keyed ? ". Page Down, Space and Home pick a row, and of three games picked one after the other the last one's picture and name stand" : ""));
            rec(80, "The status says that the search and then the fetch is under way" + (none ? ", says that no game was found after a search that finds none," : "") + " and hides once the picture is here");
        } else {
            [76, 80].forEach(function (l) { out.skipped.push({ line: l, why: query ? "the search listed no game" : "the run was given no query" }); });
        }
        if (logoSeen) {
            rec(109, "Show the Game's Logo writes LogoSwitchChecked, read on a fresh connection, and changes the picture inside the logo's box and its shadow alone");
            rec(112, "The logo's reset turns the switch back on and puts back every pixel");
        } else {
            [109, 112].forEach(function (l) { out.skipped.push({ line: l, why: "no picture came with a logo" }); });
        }
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        HTMLInputElement.prototype.click = ownClick;
        try {
            if (noticeEl()) {
                qa(".pr-dlg-foot > button", noticeEl())[0].click();
                await B.waitFor(function () { return !noticeEl(); }, 5000, "the clean-up's notice");
            }
            if (builder()) {
                M.invoke(builder(), "Cancel");
                await closed("the clean-up's Cancel");
            }
            var left = ours();
            left.forEach(function (t) { M.invoke(gallery(), "RemoveTile_Click", { Id: t.Id }); });
            await B.waitFor(function () { return ours().length === 0; }, 15000, "the run's file off the list");
            if (configs0 !== null && vm().EnableCommunityConfigLookup !== configs0) {
                M.set(vm(), "EnableCommunityConfigLookup", configs0);
                await B.waitFor(function () { return vm().EnableCommunityConfigLookup === configs0; }, 5000, "Community Configs put back");
            }
            if (s0) {
                var now = state();
                if (now.id !== s0.id) M.set(vm(), "SelectedThemeId", s0.id);
                if (now.index !== s0.index) M.set(vm(), "SelectedThemeIndex", s0.index);
                await B.waitFor(function () { var s = state(); return s.index === s0.index && s.id === s0.id; }, 8000, "the theme put back");
            }
            if (typeof g0 === "string" && g0 && vm().SelectedSettingsGroup !== g0) {
                M.set(vm(), "SelectedSettingsGroup", g0);
                await B.waitFor(function () { return vm().SelectedSettingsGroup === g0; }, 8000, "the group put back");
            }
            if (typeof before === "string") {
                await looks(before, "the look the run started with");
                check(str(look().Picture) === beforePicture, "the backdrop is another");
            }
            var fc = await B.fresh();
            if (s0) check(fc.get(vm().$id, "SelectedThemeId") === s0.id && fc.get(vm().$id, "SelectedThemeIndex") === s0.index, "a fresh connection reads another theme");
            if (configs0 !== null) check((fc.get(vm().$id, "EnableCommunityConfigLookup") === true) === configs0, "a fresh connection reads Community Configs otherwise");
            check(fc.get(vm().$id, "ThemeBuilderDialog") == null, "a fresh connection reads a builder");
            out.notes.push("clean-up: " + left.length + " of the run's files taken off the list, and the theme, its look, the group and Community Configs put back, read on a fresh connection");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + ". " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
