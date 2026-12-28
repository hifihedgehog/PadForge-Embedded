// Drives Logitech's keyboard screens on a box: Settings' Drive Keyboard
// Screens (Views/SettingsPage.xaml 1229-1251, pages/settings.js), a
// screen's row on the Devices page with its line and its button
// (Views/DevicesPage.xaml 1089-1090 and 2810-2812, pages/devices.js) and
// the dialog the button opens (Views/KeyboardScreenDialog.xaml,
// pages/extras.js).
//
// With no --set the board has no screen. The run finds the row by its
// title's words in the search, turns the switch on, reads PadForge's words
// that no screen was found, in the wait color, and puts the switch back with
// the row's reset.
//
// With --set '{"screens":true}' two stand-ins are up for the run's whole
// time: a G15 v2 on uhid (tools/linux-probe/uhid-persona.c, g15v2.persona,
// "pulse 2 0x02 5", which holds the first key down for half a second and lets
// it go for two) and a G19 on the loopback controller
// (tools/linux-probe/g19-board.c, given "key 08", then "key 00" half a second
// later, and the next "key 08" two seconds after that, its OK key). PadForge
// shows a key lit for 0.9 s after it is let go (NfcPreviewHoldMs,
// InputService.cs 358 and 6775-6789 at bb59658c8), so a key pressed again within that time
// never goes dark. For each the run checks:
// - The row's line says what draws the screen, its button names the kind of
//   screen, its keys carry PadForge's names, and the key the stand-in presses
//   lights alone and goes dark.
// - The button opens PadForge's dialog with its modes in PadForge's order,
//   Lightbar Color picked, the preview at PadForge's size and no other row.
// - Chosen Picture takes a PNG larger than the screen, and the preview shows
//   the window of it PadForge draws, pixel for pixel. The pan moves the
//   window as its boxes are left, stops at the picture's edge and goes back
//   with its reset. A file that holds no picture shows PadForge's notice, and
//   the picture before it stays.
// - Enter in a pan box saves with what the box holds, and the dialog opened
//   again shows the picture and the pan it saved.
// - Profile Picture shows the profile's name, takes a picture for it, lets it
//   be removed, and Save keeps it.
// - The dialog puts everything back: the profile's picture removed, the
//   chosen one reset and the mode reset. Cancel and Escape change nothing.
// The computer's file picker is stood in for: the page gets the run's own
// files when it opens one. The notes give the CRC of each frame the screen
// must have taken, for the stand-ins' own output: the G15's 992-byte report
// 3 and the G19's 154,112-byte transfer, made here from the picture as
// KeyboardScreenFormats.cs makes them.
//
// The switch must be off when the run starts, and the active profile must
// have no screen picture of its own. The run ends with the switch off, the
// dialog closed and the page where it started.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/SettingsPage.xaml");
    var DEV = "Views/DevicesPage.xaml", DLG = "Views/KeyboardScreenDialog.xaml";
    var R = String.fromCharCode(0x2019), DOTS = String.fromCharCode(0x2026);
    // PadForge's words (Strings.resx at bb59658c8, by line): 6013, 6015,
    // 6036 with 6064, 1603, 1610, 1618, 1620, 1622, 437, 6090-6093, and the
    // modes 6031, 1605-1610, 6032-6034. The label's and the switch's
    // tooltips are the box's (model/PlatformWords.cs), and so are the hints
    // of Off and Chosen Picture.
    var TITLE = "Keyboard Screens", DRIVE = "Drive Keyboard Screens";
    var LABEL_TIP = "Draws on the screens built into Logitech" + R + "s GamePanel keyboards: the profile, a clock, play time, a stopwatch, "
        + "a picture, or a DualShock 4 or DualSense lightbar" + R + "s color. Each screen gets its own row on the Devices page, where you set "
        + "what it shows. The keys beside a screen are its row" + R + "s buttons.";
    var SWITCH_TIP = "Draws on the Logitech G15, G15 v2, G510, G13, Z-10, GamePanel, and G19 screens. PadForge writes the monochrome screens "
        + "over HID and the G19" + R + "s over USB. Turning this off lets go of the G19" + R + "s screen.";
    var NONE = "Keyboard Screens: no screen found";
    var SUBTITLE = "Pick what it shows. Nothing changes until you save.", SHOW = "Show", PREVIEW = "Preview", PAN = "Pan";
    var MODES = ["Off", "Profile Name", "Profile Number", "Profile Picture", "Clock", "Play Time", "Chosen Picture", "Stopwatch",
        "Lightbar Color", "Offline Devices"];
    var OFF = 0, PROFILE = 3, CLOCK = 4, PICTURE = 6, LIGHTBAR = 8;
    // The hidden zoom's box, whose text goes with the pan's
    // (KeyboardScreenData.DefaultZoom).
    var ZOOM = "100";
    var CHOOSE = "Choose Picture" + DOTS, CHOOSE_FOR = "Choose Picture for ", REMOVE = "Remove Profile Picture";
    var HINT_PICTURE = "The screen shows a picture you choose, at its own size. A picture larger than the screen shows a window of the screen"
        + R + "s size, which the Pan Keyboard Screen Picture macro moves.";
    var HINT_OFF = "The screen shows nothing.";
    var FAILED = "That file holds no picture PadForge can read.", KINDS = ".png,.jpg,.jpeg,.bmp,.gif";
    var GROUPS = ["General", "Input", "Hardware", "Data"];
    // The two stand-ins: the product ID PadForge gives a row for its kind of
    // screen (KeyboardScreenDevice.cs 22-47), the names, sizes and the place
    // of the key each holds down half the time (KeyboardScreenFormats.cs
    // 181-190 and 215-263).
    var VENDOR = 0x4B53;
    var SCREENS = [
        { pid: 0x4B4D, name: "Logitech G15 v2 Screen", kind: "Monochrome Screen", model: "G15 v2", w: 160, h: 43, mono: true, key: 0,
            keys: ["Screen Key 1", "Screen Key 2", "Screen Key 3", "Screen Key 4", "Applet Key"] },
        { pid: 0x4B43, name: "Logitech G19 Screen", kind: "Color Screen", model: "G19", w: 320, h: 240, mono: false, key: 2,
            keys: ["Screen Left", "Screen Right", "Screen OK", "Screen Cancel", "Screen Up", "Screen Down", "Screen Menu", "Screen Settings"] }
    ];
    var startHash = location.hash, start = null, group0 = null, picked0 = null, opened = false;

    function list(v) { return Array.isArray(v) ? v : []; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function text(v) { return JSON.stringify(v); }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function shown(el) { return !!el && !el.hidden && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function vm() { var r = M.root(); return r && r.Main ? known(r.Main.Settings) : null; }
    function devices() { var r = M.root(); return r ? known(r.Devices) : null; }
    function dlg() { var s = vm(); return s ? known(s.KeyboardScreenDialog) : null; }
    function asked() { var s = vm(); return s ? known(s.ConfirmDialog) : null; }
    function dialogEl() { var d = q(".pr-dialog.ks-dialog"); return shown(d) ? d : null; }
    function confirmEl() { var d = q(".cf-dialog"); return shown(d) ? d : null; }
    function words(d, sel) { var t = q(sel, d); return t ? t.textContent : null; }
    function foot(d) { return qa(".pr-dlg-foot > button", d); }

    // The middle of el, once it has held still for 150 ms, then the mouse.
    async function press(el, what) {
        B.reachable(el, what);
        var r = null, still = 0;
        await B.waitFor(function () {
            var now = el.getBoundingClientRect();
            still = r && now.left === r.left && now.top === r.top && now.width === r.width ? still + 1 : 0;
            r = now;
            return still >= 3;
        }, 5000, what + " to hold still");
        B.reachable(el, what);
        r = el.getBoundingClientRect();
        var x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }

    // -- The Settings row --

    function panel(key) { return qa(".st-groups > section.st-group")[GROUPS.indexOf(key)]; }
    function groupButton(key) { return qa(".st-group-list .st-group-button")[GROUPS.indexOf(key)]; }
    function switchOf() { var i = q('input[type="checkbox"][aria-label="' + DRIVE + '"]'); return i && i.closest("label"); }
    function item() { var s = switchOf(); return s && s.closest(".st-item"); }
    function statusEl() { var it = item(); return it && q(".st-row-status", it); }
    function resetEl() { return q('button[data-setting-label="' + DRIVE + '"]', item()); }

    async function boxReads(prop, want, what) {
        await B.waitFor(function () { return vm()[prop] === want; }, 8000, prop + " " + text(want) + " " + what);
        var f = await B.fresh(), got = f.get(vm().$id, prop);
        check(got === want, "a fresh connection reads " + prop + " " + text(got) + " " + what);
    }
    // The status line against KeyboardScreensStatus: its words, shown while
    // it has words, polite, in the wait color while it warns.
    function statusMatches() {
        var st = statusEl(), w = str(vm().KeyboardScreensStatus);
        check(!!st && st.getAttribute("aria-live") === "polite", "the row has no polite status line");
        check(st.textContent === w && st.hidden === !w, "the status line reads " + text(st.textContent) + " for " + text(w));
        check(st.classList.contains("st-wait") === (vm().KeyboardScreensStatusIsWarning === true), "the status line's color does not follow its warning");
        return w;
    }
    async function toSettings() {
        location.hash = "#/settings";
        await B.waitFor(function () { return vm() && switchOf(); }, 20000, DRIVE + "'s row");
        if (panel("Hardware").hidden) {
            await press(groupButton("Hardware"), "Hardware's button");
            await boxReads("SelectedSettingsGroup", "Hardware", "after Hardware's button");
        }
        await B.waitFor(function () { return shown(switchOf()); }, 5000, DRIVE + "'s switch to show");
    }
    async function turn(on) {
        await press(switchOf(), DRIVE + "'s switch");
        await boxReads("KeyboardScreensEnabled", on, "after the switch");
        check(q("input", switchOf()).checked === on, "the switch does not show " + on);
    }
    async function resetSwitch() {
        await press(resetEl(), DRIVE + "'s reset");
        await boxReads("KeyboardScreensEnabled", false, "after the row's reset");
        await B.waitFor(function () { return vm().KeyboardScreensStatus === "" && !shown(statusEl()); }, 8000, "the status line to go");
    }

    async function row() {
        await toSettings();
        var label = q(".st-label", item());
        check(!!label && label.textContent === DRIVE && label.title === LABEL_TIP, "the row's label or its tooltip is not the box's");
        check(switchOf().title === SWITCH_TIP, "the switch's tooltip is not the box's");
        check(!!resetEl(), "the row has no reset");
        check(vm().KeyboardScreensEnabled === false && !q("input", switchOf()).checked, "the switch is on at the start");
        check(statusMatches() === "", "the status line has words with the switch off");
    }

    async function noScreen() {
        await row();
        // The search finds the row by its title's words, which its label
        // does not hold as they stand (SettingSearch.Terms, 1229).
        var search = q("#page-settings .st-search input") || q('#page-settings input[type="search"]');
        check(!!search, "the page has no search box");
        await B.typeLive(search, TITLE, "the search box", 20);
        await B.waitFor(function () { return shown(item()) && qa("#page-settings .st-item").filter(shown).length === 1; }, 8000,
            "the search to leave the row alone, it shows " + qa("#page-settings .st-item").filter(shown).length);
        search.focus();
        search.value = "";
        search.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward", data: null }));
        await B.waitFor(function () { return !vm().SettingsSearchText; }, 8000, "the search to clear");
        await toSettings();
        await turn(true);
        await B.waitFor(function () { return vm().KeyboardScreensStatus === NONE; }, 20000, "PadForge's words that no screen was found");
        await B.sleep(150);
        check(statusMatches() === NONE && vm().KeyboardScreensStatusIsWarning === true, "the status line does not warn that no screen was found");
        await resetSwitch();
        statusMatches();
        out.records.push({ line: 1230, check: "Drive Keyboard Screens' label and switch are tipped with the box's words, the search finds the row "
            + "under Keyboard Screens, and the switch sets KeyboardScreensEnabled, read on a fresh connection. With no screen on the box the "
            + "status line reads PadForge's words that none was found, politely and in the wait color. The row's reset puts the switch back off "
            + "and the line goes" });
    }

    // -- Pictures --

    // A picture whose pixels each have a color of their own, light and dark
    // in blocks that differ from place to place, and its PNG file.
    function many(w, h, seed) {
        var rgb = new Uint8Array(w * h * 3);
        for (var y = 0; y < h; y++)
            for (var x = 0; x < w; x++) {
                var at = (y * w + x) * 3, dark = ((x * 7 + y * 13 + seed) % 11) < 4 && ((x >> 3) + (y >> 2) + seed) % 3 !== 0;
                rgb[at] = dark ? (x * 3 + seed) % 90 : 160 + (x + y) % 96;
                rgb[at + 1] = dark ? (y * 5) % 90 : 170 + (x * 3 + y) % 86;
                rgb[at + 2] = dark ? (x ^ y) % 90 : 150 + (x + y * 7 + seed) % 106;
            }
        return { w: w, h: h, rgb: rgb };
    }
    function pngFile(name, p) {
        var c = document.createElement("canvas"), g = c.getContext("2d");
        c.width = p.w;
        c.height = p.h;
        var d = g.createImageData(p.w, p.h);
        for (var i = 0; i < p.w * p.h; i++) {
            d.data[i * 4] = p.rgb[i * 3];
            d.data[i * 4 + 1] = p.rgb[i * 3 + 1];
            d.data[i * 4 + 2] = p.rgb[i * 3 + 2];
            d.data[i * 4 + 3] = 255;
        }
        g.putImageData(d, 0, 0);
        var bin = atob(c.toDataURL("image/png").split(",")[1]), b = new Uint8Array(bin.length);
        for (var k = 0; k < bin.length; k++) b[k] = bin.charCodeAt(k);
        return new File([b], name, { type: "image/png" });
    }
    // The screen's own pixels with a picture's top left at (left, top), as
    // KeyboardScreenRenderer.cs Draw and Pixels make them: a light field
    // under a monochrome screen, cut to black and white at half luminance,
    // and a black one under a color screen.
    function screenOf(s, p, left, top) {
        var o = new Uint8Array(s.w * s.h * 3);
        if (s.mono) o.fill(255);
        if (p) for (var y = Math.max(0, top); y < Math.min(s.h, top + p.h); y++)
            for (var x = Math.max(0, left); x < Math.min(s.w, left + p.w); x++)
                for (var c = 0; c < 3; c++) o[(y * s.w + x) * 3 + c] = p.rgb[((y - top) * p.w + x - left) * 3 + c];
        if (s.mono) for (var i = 0; i < o.length; i += 3) {
            var lit = Math.floor((o[i] * 299 + o[i + 1] * 587 + o[i + 2] * 114) / 1000) < 128 ? 0 : 255;
            o[i] = o[i + 1] = o[i + 2] = lit;
        }
        return o;
    }
    function windowOf(s, p, x, y) { return screenOf(s, p, -x, -y); }
    // The frame each screen takes for its pixels (ToLgsMono and ToG15Report,
    // KeyboardScreenFormats.cs 73-79 and 101-119, and ToG19Frame, 143-161).
    function frameOf(s, px) {
        var f, i, x, y, at;
        if (s.mono) {
            f = new Uint8Array(992);
            f[0] = 3;
            for (y = 0; y < s.h; y++)
                for (x = 0; x < s.w; x++)
                    if (px[(y * s.w + x) * 3] === 0) f[32 + (y >> 3) * s.w + x] |= 1 << (y & 7);
            return f;
        }
        f = new Uint8Array(512 + s.w * s.h * 2);
        f.set([0x10, 0x0F, 0x00, 0x58, 0x02, 0, 0, 0, 0, 0, 0, 0x3F, 0x01, 0xEF, 0x00, 0x0F]);
        for (i = 16; i < 512; i++) f[i] = i & 255;
        at = 512;
        for (x = 0; x < s.w; x++)
            for (y = 0; y < s.h; y++) {
                i = (y * s.w + x) * 3;
                var g6 = px[i + 1] >> 2;
                f[at++] = ((g6 & 7) << 5) | (px[i + 2] >> 3);
                f[at++] = (px[i] & 0xF8) | (g6 >> 3);
            }
        return f;
    }
    function crc(bytes) {
        var c = 0xFFFFFFFF;
        for (var i = 0; i < bytes.length; i++) {
            c ^= bytes[i];
            for (var k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xEDB88320 : 0);
        }
        return ("0000000" + ((c ^ 0xFFFFFFFF) >>> 0).toString(16)).slice(-8);
    }
    // What the preview draws for the screen's pixels (ToBitmap): a
    // monochrome screen's dark ones on the LCD's pale field.
    function previewOf(s, px) {
        if (!s.mono) return px;
        var o = new Uint8Array(px.length);
        for (var i = 0; i < px.length; i += 3) o.set(px[i] === 0 ? [0x1F, 0x2A, 0x1C] : [0xBF, 0xD0, 0xB4], i);
        return o;
    }
    // A preview's own pixels, three bytes each.
    async function pixelsOf(src, s) {
        var img = new Image();
        img.src = src;
        await img.decode();
        check(img.naturalWidth === s.w && img.naturalHeight === s.h, "the preview's picture is " + img.naturalWidth + " by " + img.naturalHeight);
        var c = document.createElement("canvas"), g = c.getContext("2d");
        c.width = s.w;
        c.height = s.h;
        g.drawImage(img, 0, 0);
        var d = g.getImageData(0, 0, s.w, s.h).data, o = new Uint8Array(s.w * s.h * 3);
        for (var i = 0; i < s.w * s.h; i++) { o[i * 3] = d[i * 4]; o[i * 3 + 1] = d[i * 4 + 1]; o[i * 3 + 2] = d[i * 4 + 2]; }
        return o;
    }
    function unlike(a, b) { var n = 0; for (var i = 0; i < a.length; i += 3) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++; return n; }
    // The preview shows the screen's pixels px, on the page and on a fresh
    // connection.
    async function previews(s, d, px, what) {
        var want = previewOf(s, px), img = q("img.ks-preview-image", d), last = -1, tried = null;
        for (var until = Date.now() + 10000; Date.now() < until; await B.sleep(60)) {
            var png = str(dlg() && dlg().PreviewPng);
            if (!png || png === tried || img.getAttribute("src") !== png) continue;
            tried = png;
            last = unlike(await pixelsOf(png, s), want);
            if (last === 0) break;
        }
        check(last === 0, what + (last < 0 ? " never showed" : " differs from PadForge's in " + last + " pixels"));
        check(shown(img), what + " is not shown");
        var fr = await B.fresh();
        check(unlike(await pixelsOf(str(fr.get(dlg().$id, "PreviewPng")), s), want) === 0, what + " differs on a fresh connection");
    }

    var ownClick = HTMLInputElement.prototype.click, offered = null;
    // The computer's file picker answered with one file.
    function answerPicker(file) {
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownClick.apply(this, arguments);
            HTMLInputElement.prototype.click = ownClick;
            offered = this.accept;
            var input = this, dt = new DataTransfer();
            dt.items.add(file);
            input.files = dt.files;
            setTimeout(function () { input.dispatchEvent(new Event("change")); }, 0);
        };
    }

    // -- A screen's row and dialog --

    function rowElOf(r) {
        return qa("#page-devices .dv-row").filter(function (e) { return e.boxRowView && e.boxRowView.row === r; })[0] || null;
    }
    function rowOf(s) {
        return list(devices().Devices).filter(function (r) {
            return r && r.IsOnline === true && r.VendorId === VENDOR && r.ProductId === s.pid && r.DeviceName === s.name;
        })[0] || null;
    }
    function tools() { return qa("#page-devices .dv-settings .dv-tools .dv-device-button").filter(shown); }
    // The keys the row lists by name (HandheldButtons, DevicesPage.xaml
    // 2293-2316): their names, and those lit.
    function keyRows() { return qa("#page-devices .dv-handheldrows .dv-namedrow").filter(shown); }
    function litKeys(v) { return list(v.HandheldButtons).filter(function (x) { return x && x.IsActive === true; }).map(function (x) { return x.Name; }).join(", "); }
    function litRows() { return keyRows().filter(function (e) { return e.classList.contains("lit"); }).map(function (e) { return e.textContent; }).join(", "); }
    async function lit(v, want, what) {
        await B.waitFor(function () { return litKeys(v) === want && litRows() === want; }, 5000, what);
    }
    // PadForge's line for the screen (KeyboardScreenService.StatusLine).
    function lineOf(s, more) { return s.kind + ": directly on the " + s.model + (more || ""); }
    async function readsLine(s, r, more) {
        var want = lineOf(s, more);
        await B.waitFor(function () { return r.KeyboardScreenLine === want; }, 10000, "the row's line " + text(want)
            + ", it reads " + text(r.KeyboardScreenLine)).catch(function (e) { throw new Error(e.message + ", then " + text(r.KeyboardScreenLine)); });
        await B.waitFor(function () { return qa("#page-devices *").some(function (e) { return e.children.length === 0 && e.textContent === want && shown(e); }); },
            5000, "the row's line on the page");
    }

    async function open(s, r) {
        var b = await B.waitFor(function () { var t = tools(); return t.length === 1 && t[0].textContent === s.kind + DOTS ? t[0] : null; }, 10000,
            s.kind + "'s button alone among the tools");
        check(!b.title, "the button has a tooltip, which PadForge's has not");
        await B.sleep(500);
        b = tools()[0];
        var heard = B.asks(["KeyboardScreen_Click"]);
        try {
            await press(b, s.kind + "'s button");
            await B.waitFor(function () { return dlg() && dialogEl(); }, 8000, "the dialog");
        } finally {
            heard.stop();
        }
        check(heard.got.length === 1 && heard.got[0].id === devices().$id, "the button sent " + heard.got.length + " calls");
        opened = true;
        return dialogEl();
    }
    function select(d) { return q("select.ks-select", d); }
    function rows(d) {
        var r = qa(".ks-column > .setting-row", d);
        // The zoom is an overlay's alone and stays hidden for a keyboard.
        return { mode: r[0], picture: r[1], slot: r[2], zoom: r[3], pan: r[4], profile: q(".ks-profile", d) };
    }
    function showing(d) {
        var r = rows(d);
        return ["picture", "profile", "slot", "zoom", "pan"].filter(function (k) { return shown(r[k]); }).join(" ");
    }
    async function pickMode(d, n) {
        await B.comboPick(select(d), function (o) { return o.textContent === MODES[n]; }, SHOW);
        await B.waitFor(function () { return dlg() && dlg().ModeBoxSelectedIndex === n; }, 8000, MODES[n] + " picked");
        check(B.comboShows(select(d)) === MODES[n], SHOW + " does not show " + MODES[n]);
    }
    async function gone(what) {
        await B.waitFor(function () { return !dlg() && !dialogEl(); }, 8000, "the dialog to close on " + what);
        opened = false;
        var fr = await B.fresh();
        check(!fr.get(vm().$id, "KeyboardScreenDialog"), "a fresh connection still reads the dialog after " + what);
    }
    function pans(d) { return qa("input.ks-number", rows(d).pan); }
    async function panReads(d, x, y, what) {
        await B.waitFor(function () { return dlg().PanXBoxText === x && dlg().PanYBoxText === y; }, 8000, "the pan " + x + ", " + y + " " + what);
        await B.waitFor(function () { return pans(d)[0].value === x && pans(d)[1].value === y; }, 3000, "the boxes " + x + ", " + y + " " + what);
    }

    async function drive(s) {
        B.step(s.name);
        var v = devices(), S = " (" + s.model + ")";
        var r = await B.waitFor(function () { var x = rowOf(s); return x && rowElOf(x) ? x : null; }, 30000, s.name + "'s row");
        await press(q(".dv-namecell", rowElOf(r)) || rowElOf(r), s.name + "'s row");
        await B.waitFor(function () { return v.SelectedDevice === r && v.PickedCount === 1; }, 8000, "the row's pick");
        await B.waitFor(function () { return r.ShowKeyboardScreen === true && r.KeyboardScreenButtonText === s.kind + DOTS; }, 5000,
            "the row's words for " + s.kind + "'s button");
        await readsLine(s, r, ", no lightbar color");
        // The key the stand-in holds half the time, down alone and up.
        await B.waitFor(function () { return text(keyRows().map(function (e) { return e.textContent; })) === text(s.keys); }, 5000,
            "PadForge's names for the keys" + S);
        check(list(v.HandheldButtons).every(function (x, i) { return x.Button === i && x.Name === s.keys[i]; }), "the keys are not in PadForge's order" + S);
        await lit(v, "", "the keys let go" + S);
        await lit(v, s.keys[s.key], s.keys[s.key] + " lit alone" + S);
        await lit(v, "", s.keys[s.key] + " let go" + S);

        var d = await open(s, r), o = dlg(), img = q("img.ks-preview-image", d);
        check(words(d, ".pr-dlg-title") === s.name && words(d, ".pr-dlg-subtitle") === SUBTITLE, "the title or the line under it is not PadForge's" + S);
        var sel = select(d);
        check(text(qa("option", sel).map(function (x) { return x.textContent; })) === text(MODES), "Show does not list PadForge's modes" + S);
        check(sel.selectedIndex === LIGHTBAR && showing(d) === "", "a screen left alone does not show Lightbar Color alone, it shows " + showing(d) + S);
        var fit = Math.min(286 / s.w, 176 / s.h), box = img.getBoundingClientRect(), frame = q(".ks-preview", d).getBoundingClientRect();
        check(img.alt === PREVIEW && Math.abs(box.width - s.w * fit) < 0.6 && Math.abs(box.height - s.h * fit) < 0.6, "the preview is " + box.width
            + " by " + box.height + S);
        check(Math.abs(box.left + box.width / 2 - frame.left - frame.width / 2) < 1 && Math.abs(box.top + box.height / 2 - frame.top - frame.height / 2) < 1,
            "the preview is not in the middle of its frame" + S);
        check(getComputedStyle(img).imageRendering === (s.mono ? "pixelated" : "auto"), "the preview's pixels are drawn " + getComputedStyle(img).imageRendering + S);
        await previews(s, d, screenOf(s, null, 0, 0), "a screen with no lightbar color");
        out.notes.push(s.model + ": the preview is " + Math.round(box.width) + " by " + Math.round(box.height * 10) / 10);

        // Off, whose hint is the box's, then Chosen Picture.
        await pickMode(d, OFF);
        await B.waitFor(function () { return words(d, ".ks-hint") === HINT_OFF; }, 4000, "Off's hint" + S);
        await pickMode(d, PICTURE);
        await B.waitFor(function () { return words(d, ".ks-hint") === HINT_PICTURE && showing(d) === "picture"; }, 4000,
            "Chosen Picture's hint and Choose Picture alone" + S);
        var p = many(s.w + 140, s.h + 60, s.pid & 7), choose = q(".ks-button", rows(d).picture);
        check(choose.textContent === CHOOSE, "the button is not Choose Picture" + S);
        answerPicker(pngFile("box-click-one.png", p));
        await press(choose, CHOOSE);
        await previews(s, d, windowOf(s, p, 0, 0), "the chosen picture's window" + S);
        check(offered === KINDS, "the file picker offers " + offered);
        await B.waitFor(function () { return showing(d) === "picture pan"; }, 4000, "the pan" + S);
        await panReads(d, "0", "0", "at the start");
        var pan = rows(d).pan;
        check(words(pan, ".ks-pan-label") === PAN && words(pan, ".ks-pan-x") === "X" && words(pan, ".ks-pan-y") === "Y"
            && pans(d)[0].getAttribute("aria-label") === "Pan X" && pans(d)[1].getAttribute("aria-label") === "Pan Y", "the pan's words are not PadForge's" + S);
        var firstBox = q(".ui-combo", rows(d).mode).getBoundingClientRect().left, panLeft = pans(d)[0].getBoundingClientRect().left;
        check(Math.abs(firstBox - panLeft) < 1, "the pan's first box starts " + (panLeft - firstBox) + " from the rows above" + S);

        // Each box is left, and the window moves. Past the edge it stops.
        var heard = B.asks(["PanBox_LostFocus"]);
        await B.typeThenLeave(pans(d)[0], "37", "Pan X");
        await previews(s, d, windowOf(s, p, 37, 0), "the window at 37, 0" + S);
        await B.typeThenLeave(pans(d)[1], "5000", "Pan Y");
        await panReads(d, "37", "60", "at the picture's edge");
        heard.stop();
        check(heard.got.length === 2 && text(heard.got[0].arg) === text({ zoom: ZOOM, x: "37", y: "0" })
            && text(heard.got[1].arg) === text({ zoom: ZOOM, x: "37", y: "5000" }), "the boxes sent " + heard.got.length + " calls, or other texts" + S);
        await previews(s, d, windowOf(s, p, 37, 60), "the window at the picture's edge" + S);
        await press(q('button[data-ui="SettingResetButton"]', pan), PAN + "'s reset");
        await panReads(d, "0", "0", "after the reset");
        await previews(s, d, windowOf(s, p, 0, 0), "the window after the reset" + S);

        // A file that holds no picture.
        answerPicker(new File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])], "box-click-two.png", { type: "image/png" }));
        await press(choose, CHOOSE);
        var c = await B.waitFor(confirmEl, 8000, "PadForge's notice" + S);
        check(words(c, ".pr-dlg-title") === s.name && words(c, ".pr-dlg-subtitle") === FAILED && foot(c).length === 1, "the notice is not PadForge's" + S);
        // While the notice is up the box takes nothing for the dialog.
        M.invoke(o, "ResetPicture_Click");
        await B.sleep(500);
        check(dlg() === o && o.PanRowVisible === true, "the dialog took a call under the notice" + S);
        await press(foot(c)[0], "the notice's button");
        await B.waitFor(function () { return !confirmEl() && !asked(); }, 5000, "the notice to close" + S);
        await previews(s, d, windowOf(s, p, 0, 0), "the picture before the bad file" + S);

        // Enter in a box saves with what it holds.
        var x = pans(d)[0];
        x.focus();
        x.value = "52";
        x.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: "52" }));
        heard = B.asks(["SaveButton_Click"]);
        await B.press(x, "Enter", "Pan X");
        await gone("Enter");
        heard.stop();
        check(heard.got.length === 1 && text(heard.got[0].arg) === text({ zoom: ZOOM, x: "52", y: "0" }), "Enter sent " + text(heard.got.map(function (h) { return h.arg; })) + S);
        await readsLine(s, r, "");
        out.notes.push(s.model + " frame 1 crc " + crc(frameOf(s, windowOf(s, p, 52, 0))));
        await B.sleep(1200);

        // Opened again it shows what was saved. Cancel leaves it so.
        d = await open(s, r);
        o = dlg();
        check(select(d).selectedIndex === PICTURE && showing(d) === "picture pan", "the dialog does not open on what was saved" + S);
        await panReads(d, "52", "0", "as saved");
        await previews(s, d, windowOf(s, p, 52, 0), "the saved window" + S);
        await pickMode(d, CLOCK);
        check(foot(d)[0].textContent === "Cancel" && foot(d)[1].textContent === "Save", "the foot is not Cancel then Save" + S);
        await press(foot(d)[0], "Cancel");
        await gone("Cancel");

        // The active profile's picture.
        d = await open(s, r);
        o = dlg();
        check(select(d).selectedIndex === PICTURE, "Cancel did not leave the mode as it was" + S);
        var other = str(o.PreviewPng);
        await pickMode(d, PROFILE);
        await B.waitFor(function () { return showing(d) === "profile"; }, 4000, "the profile's part alone" + S);
        var own = qa(".ks-button", rows(d).profile), its = own[0].textContent;
        check(its.indexOf(CHOOSE_FOR) === 0 && its.slice(-1) === DOTS && own[0].title === its && own[0].getBoundingClientRect().width <= 330.5,
            "the profile's Choose Picture is not worded, tipped or sized as PadForge's" + S);
        var LONG = CHOOSE_FOR + "The Long Way Home: Complete Edition, Player Two" + DOTS;
        M.receive({ op: "change", id: o.$id, prop: "ChooseProfilePictureText", value: LONG });
        await B.waitFor(function () { return own[0].textContent === LONG; }, 2000, "a profile's long name" + S);
        await B.cutOnPhone(own[0], q(".ks-choose-words", own[0]), "the profile's Choose Picture" + S);
        M.receive({ op: "change", id: o.$id, prop: "ChooseProfilePictureText", value: its });
        check(!shown(own[1]), "the active profile has a picture already" + S);
        await B.waitFor(function () { return str(o.PreviewPng) && str(o.PreviewPng) !== other; }, 5000, "the profile's name in the preview" + S);
        var named = str(o.PreviewPng), blank = previewOf(s, screenOf(s, null, 0, 0));
        var name = unlike(await pixelsOf(named, s), blank);
        check(name > 30, "the profile's name shows in " + name + " pixels" + S);
        var mine = many(s.w - 60, s.mono ? 21 : s.h - 40, 5);
        var small = screenOf(s, mine, 30, (s.h - mine.h) / 2);
        answerPicker(pngFile("box-click-three.png", mine));
        await press(own[0], "the profile's Choose Picture");
        await previews(s, d, small, "the profile's picture" + S);
        await B.waitFor(function () { return shown(own[1]) && own[1].textContent === REMOVE; }, 4000, REMOVE + S);
        await press(own[1], REMOVE);
        await B.waitFor(function () { return !shown(own[1]); }, 4000, REMOVE + " to go" + S);
        await B.waitFor(function () { return str(o.PreviewPng) === named; }, 5000, "the profile's name to show again" + S);
        answerPicker(pngFile("box-click-four.png", mine));
        await press(own[0], "the profile's Choose Picture");
        await previews(s, d, small, "the profile's picture again" + S);
        await press(foot(d)[1], "Save");
        await gone("Save");
        await readsLine(s, r, "");
        out.notes.push(s.model + " frame 2 crc " + crc(frameOf(s, small)));
        await B.sleep(1200);

        // Everything back as it was.
        d = await open(s, r);
        o = dlg();
        check(select(d).selectedIndex === PROFILE, "the saved mode is not Profile Picture" + S);
        await previews(s, d, small, "the saved profile's picture" + S);
        own = qa(".ks-button", rows(d).profile);
        await press(own[1], REMOVE);
        await B.waitFor(function () { return !shown(own[1]); }, 4000, REMOVE + " to go" + S);
        await pickMode(d, PICTURE);
        await previews(s, d, windowOf(s, p, 52, 0), "the chosen picture kept beside the profile's" + S);
        await press(q('button[data-ui="SettingResetButton"]', rows(d).picture), "Choose Picture's reset");
        await B.waitFor(function () { return showing(d) === "picture"; }, 4000, "the pan to go with the picture" + S);
        await previews(s, d, screenOf(s, null, 0, 0), "a screen with no picture" + S);
        await press(q('button[data-ui="SettingResetButton"]', rows(d).mode), SHOW + "'s reset");
        await B.waitFor(function () { return dlg().ModeBoxSelectedIndex === LIGHTBAR && showing(d) === ""; }, 4000, "Lightbar Color again" + S);
        await press(foot(d)[1], "Save");
        await gone("the last Save");
        await readsLine(s, r, ", no lightbar color");
        d = await open(s, r);
        check(select(d).selectedIndex === LIGHTBAR, "the reset mode was not saved" + S);
        await B.press(q(".ui-combo", d), "Escape", SHOW);
        await gone("Escape");
        out.notes.push(s.model + ": the profile's name takes " + name + " pixels");
    }

    async function screens() {
        await row();
        picked0 = devices().SelectedDevice || null;
        await turn(true);
        await B.waitFor(function () { return SCREENS.every(rowOf); }, 30000, "both screens' rows, "
            + "found " + SCREENS.filter(rowOf).map(function (s) { return s.model; }).join(", "))
            .catch(function (e) { throw new Error(e.message + ", then " + SCREENS.filter(rowOf).map(function (s) { return s.model; }).join(", ")); });
        await B.waitFor(function () { return vm().KeyboardScreensStatus === ""; }, 8000, "the status line to stay empty with screens there");
        statusMatches();
        location.hash = "#/devices";
        await B.waitFor(function () { return shown(document.getElementById("page-devices")); }, 8000, "the Devices page");
        for (var i = 0; i < SCREENS.length; i++) await drive(SCREENS[i]);
        await toSettings();
        await resetSwitch();
        await B.waitFor(function () { return !SCREENS.some(rowOf); }, 15000, "the screens' rows to go offline");
        out.notes.push("the row's reset took both screens' rows offline");
        var both = "a G15 v2 stand-in (uhid) and a G19 stand-in (loopback controller)";
        out.records.push({ line: 1230, check: "with " + both + " up, Drive Keyboard Screens brings a row for each and no word that none was found, and the "
            + "row's reset takes both rows offline. Its label and switch are tipped with the box's words" });
        out.records.push({ line: 2810, file: DEV, check: "each stand-in's row shows one button, named for its kind of screen and with no tooltip, and "
            + "its click sends KeyboardScreen_Click, which opens PadForge's dialog titled with the screen's name. The row's line says that PadForge "
            + "draws directly on the screen, and that there is no lightbar color while none is on record. The row lists the screen's keys by "
            + "PadForge's names, and the key the stand-in presses lights alone and goes dark. Run with " + both });
        out.records.push({ line: 57, file: DLG, check: "the preview is named Preview, sits in the middle of its frame at PadForge's size, 286 by 76.9 for "
            + "the monochrome screen with square-edged pixels and 234.7 by 176 for the color one, and shows each picture as PadForge's lines draw it, "
            + "pixel for pixel, read on a fresh connection. The frames the stand-ins took carry the same pixels" });
        out.records.push({ line: 71, file: DLG, check: "Show lists PadForge's ten modes in PadForge's order with Lightbar Color picked, and each pick sets "
            + "ModeBoxSelectedIndex and changes the rows under it" });
        out.records.push({ line: 74, file: DLG, check: "Show's reset puts Lightbar Color back, which Save keeps" });
        out.records.push({ line: 76, file: DLG, check: "the hint follows the mode: the box's words for Off and for Chosen Picture" });
        out.records.push({ line: 79, file: DLG, check: "Choose Picture offers PadForge's kinds and takes a PNG larger than the screen. A file that holds no "
            + "picture shows PadForge's notice over the dialog, under which the dialog takes no call, and the picture before it stays" });
        out.records.push({ line: 82, file: DLG, check: "Choose Picture's reset takes the picture away, and the pan's row goes with it" });
        out.records.push({ line: 87, file: DLG, check: "for Profile Picture the button names the active profile, 330 wide at the most and tipped whole, and "
            + "takes a picture for it, which the preview shows in the middle of the screen at its own size and Save keeps" });
        out.records.push({ line: 89, file: DLG, check: "Remove Profile Picture shows while the profile has a picture, and the preview goes back to its name" });
        out.records.push({ line: 125, file: DLG, check: "Pan X, left with 37, sends PanBox_LostFocus with both boxes' texts, and the preview shows the window "
            + "at 37, 0, pixel for pixel. Its box starts where the rows above start theirs" });
        out.records.push({ line: 129, file: DLG, check: "Pan Y, left with 5000, stops at the picture's edge, which the box then shows" });
        out.records.push({ line: 131, file: DLG, check: "the pan's reset puts both boxes at 0 and the window back at the picture's corner" });
        out.records.push({ line: 37, file: DLG, check: "Cancel, and Escape, close the dialog and leave what the screen shows as it was" });
        out.records.push({ line: 39, file: DLG, check: "Save, and Enter in a pan box with what that box holds, keep the choice: the dialog opened again shows "
            + "the mode, the picture and the pan, and the stand-in takes that frame" });
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () { return vm() && devices(); }, 20000, "the graph");
        check(!vm().SettingsSearchText, "the box holds search words");
        group0 = vm().SelectedSettingsGroup;
        start = vm().KeyboardScreensEnabled;
        await (args.screens ? screens() : noScreen());
        out.ok = true;
    } catch (err) {
        out.ok = false;
        out.error = String(err && err.message || err);
    } finally {
        try {
            HTMLInputElement.prototype.click = ownClick;
            if (asked()) { M.invoke(asked(), "Cancel"); await B.sleep(400); }
            if (dlg()) { M.invoke(dlg(), "Cancel"); await B.sleep(400); }
            if (vm() && vm().SettingsSearchText) M.set(vm(), "SettingsSearchText", "");
            if (vm() && start === false && vm().KeyboardScreensEnabled !== false) M.set(vm(), "KeyboardScreensEnabled", false);
            if (vm() && group0 && vm().SelectedSettingsGroup !== group0) M.set(vm(), "SelectedSettingsGroup", group0);
            var dv = devices();
            if (dv && picked0 && list(dv.Devices).indexOf(picked0) >= 0) M.invoke(dv, "SetPicked", [picked0]);
            location.hash = startHash;
        } catch (err2) {
            out.ok = false;
            out.error = (out.error ? out.error + ", and " : "") + "clean-up: " + String(err2 && err2.message || err2);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
