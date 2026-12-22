// Checks a menu cell's picture on a phone's Web Menus page, which PadForge
// serves at /api/menuicon under a token once the picture reads
// (WebMenusService.cs 200-210, WebControllerServer.cs 991-995). The run
// joins the box's Web Controller as WebAssets/menus.html does (197), has
// PadForge make an Xbox controller for the phone, makes a menu there with
// New Menu's command, sets it to Touch Grid, the one kind Web Menus lists
// (MenuEditorItem.cs 284-292), shown on the web controller, and gives its
// first cell a picture through the icon picker's Browse Files. Then the
// phone's feed names an address for the cell, a picture loaded from there
// has the file's own size, and an address with another token gives none. A
// second cell with an emoji comes as text. The controller, the phone's row
// and any Web Controller value the run set are put back at the end. The
// file the box kept stays beside its program: delete IconRunWeb*.png there
// after the run. Copy the settings first and put them back after.
//
// The Web Controller serves HTTPS and its listener asks every client for a
// certificate, so run it with box-click's --ignore-certificate-errors and
// --browser with Chromium's headless shell (webcontroller-slot.js says why).
// The notes give booleans, counts and sizes, never an address.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var PORT = 8081, ws = null, set0 = null, row = null, made = null, feeds = [], startHash = location.hash;
    var COLOR = "rgb(20,160,90)", W = 200, H = 100;
    function list(v) { return Array.isArray(v) ? v : []; }
    function idOf(v) { return v && typeof v === "object" ? (v.$id !== undefined ? v.$id : v.$ref) : undefined; }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function devices() { var r = M.root(); return list(r && r.Devices && r.Devices.Devices); }
    function padOf() { return list(M.root().Pads).filter(function (p) { return p && p.PadIndex === made; })[0] || null; }
    // The picture's own size as the browser reads it, or null when the
    // address gives none.
    function sizeOf(url) {
        return new Promise(function (ok) {
            var img = new Image();
            img.onload = function () { ok([img.naturalWidth, img.naturalHeight]); };
            img.onerror = function () { ok(null); };
            img.src = url;
        });
    }
    function cellOf(menuId, index) {
        for (var i = feeds.length - 1; i >= 0; i--) {
            var p = list(feeds[i].pages).filter(function (p) { return p.slot === made && p.menu === menuId; })[0];
            if (p) return list(p.cells).filter(function (c) { return c.i === index; })[0] || null;
        }
        return null;
    }
    try {
        if (!B || !M || !S || !window.BoxBlissBox) throw new Error("the kit, the page's model, the shell or the file picker is missing");
        B.deadline(args.limitMs || 100000);
        await B.waitFor(function () { var r = M.root(); return e() && r.Main && Array.isArray(r.Pads) && r.Devices && Array.isArray(r.Devices.Devices); }, 20000, "the box's graph");
        set0 = { enabled: e().EnableWebController, port: e().WebControllerPort };
        if (set0.port !== PORT) M.set(e(), "WebControllerPort", PORT);
        if (set0.enabled !== true) M.set(e(), "EnableWebController", true);
        await B.waitFor(function () { return e().IsWebControllerRunning === true && e().WebControllerPort === PORT; }, 20000, "the Web Controller to serve on " + PORT);
        var url = String(e().WebControllerUrl || "").replace(/\/+$/, "");
        if (!/^https?:\/\//.test(url)) throw new Error("the Web Controller's address is neither HTTP nor HTTPS");
        var page = await fetch(url + "/menus.html", { mode: "no-cors" }).then(function () { return true; }, function () { return false; });
        if (!page) throw new Error("the Web Menus page did not load from the Web Controller");

        B.step("the phone joins");
        var before = devices().map(function (r) { return String(r.InstanceGuid); });
        ws = new WebSocket(url.replace(/^http/, "ws") + "/ws?type=menus&id=boxclickwebmenus");
        ws.onmessage = function (m) {
            var d;
            try { d = JSON.parse(m.data); } catch (x) { return; }
            if (d.type === "hb") ws.send(JSON.stringify({ type: "hb", n: d.n }));
            else if (Array.isArray(d.pages)) feeds.push(d);
        };
        await new Promise(function (ok, no) { ws.onopen = ok; ws.onerror = function () { no(new Error("the socket failed")); }; });
        row = await B.waitFor(function () {
            return devices().filter(function (r) { return r && r.IsOnline === true && before.indexOf(String(r.InstanceGuid)) < 0; })[0];
        }, 15000, "the phone's device in the list");

        B.step("the phone's controller and its menu");
        var pads = list(M.root().Pads).map(function (p) { return p.PadIndex; });
        S.expectMove(false);
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(row.InstanceGuid) });
        made = (await B.waitFor(function () { return list(M.root().Pads).filter(function (p) { return pads.indexOf(p.PadIndex) < 0; })[0]; }, 10000, "the new controller")).PadIndex;
        await B.waitFor(function () { return location.hash === "#/pad/" + (made + 1); }, 10000, "the new controller's page");
        M.invoke(padOf(), "AddMenuCommand");
        var menu = idOf(await B.waitFor(function () { return padOf().SelectedMenu; }, 8000, "the new menu"));
        M.set(M.byId(menu), "KindIndex", 1);
        await B.waitFor(function () { return M.byId(menu).IsGrid === true; }, 8000, "the menu to be a Touch Grid");
        if (M.byId(menu).ShowOnWebController !== true) M.set(M.byId(menu), "ShowOnWebController", true);
        await B.waitFor(function () { return M.byId(menu).ShowOnWebController === true && list(M.byId(menu).Cells).length > 1; }, 8000, "the menu to show on the web controller");
        var cells = list(M.byId(menu).Cells).map(idOf);

        B.step("the cell's picture");
        async function picker(cell) {
            M.invoke(M.byId(cell), "MenuCellChooseIcon_Click");
            return B.waitFor(function () { return deref(padOf().IconPicker); }, 15000, "the icon picker");
        }
        var cv = document.createElement("canvas");
        cv.width = W; cv.height = H;
        var g = cv.getContext("2d");
        g.fillStyle = COLOR;
        g.fillRect(0, 0, W, H);
        var file = new File([await new Promise(function (r) { cv.toBlob(r, "image/png"); })], "IconRunWeb.png", { type: "image/png" });
        var pk = await picker(cells[0]);
        var tokens = await window.BoxBlissBox.postFiles([file]);
        M.invoke(pk, "Browse_Click", { tokens: tokens });
        await B.waitFor(function () { return /IconRunWeb( \(\d+\))?\.png$/.test(M.byId(cells[0]).IconName) && typeof M.byId(cells[0]).IconImage === "string"; }, 15000, "the cell's picture");
        await B.waitFor(function () { return !deref(padOf().IconPicker); }, 8000, "the picker to close");
        pk = await picker(cells[1]);
        var glyph = deref(list(pk.EmojiGridItems)[0]);
        glyph = typeof glyph === "string" ? glyph : glyph && (glyph.Glyph || glyph.glyph);
        M.invoke(pk, "Emoji_Click", { glyph: glyph });
        await B.waitFor(function () { return M.byId(cells[1]).IsGlyphIcon === true; }, 8000, "the second cell's emoji");

        B.step("the phone's feed");
        var menuId = M.byId(menu).MenuId, got = null;
        await B.waitFor(function () {
            if (menuId === undefined) {
                // The channel sends no id: the menu is the one page this run's slot has.
                var p = feeds.length ? list(feeds[feeds.length - 1].pages).filter(function (p) { return p.slot === made; }) : [];
                if (p.length === 1) menuId = p[0].menu;
                else return false;
            }
            got = cellOf(menuId, 0);
            var second = cellOf(menuId, 1);
            return got && got.img && second && second.glyph;
        }, 15000, "the picture's address in the phone's feed");
        if (!/^\/api\/menuicon\?t=[0-9a-f]{16}$/.test(got.img)) throw new Error("the feed names another address");
        if (got.glyph) throw new Error("the picture's cell carries an emoji too");
        var size = await sizeOf(url + got.img);
        if (!size) throw new Error("the phone's address gives no picture");
        if (size[0] !== W || size[1] !== H) throw new Error("the phone's picture is " + size.join(" by ") + ", not " + W + " by " + H);
        var other = await sizeOf(url + "/api/menuicon?t=0000000000000000");
        if (other) throw new Error("an address with an unknown token gives a picture");
        if (cellOf(menuId, 1).glyph !== glyph || cellOf(menuId, 1).img) throw new Error("the emoji's cell does not come as text alone");
        out.notes.push("the phone's feed names the picture by a token, the Web Controller serves it at " + size.join(" by ") + ", its own size, an unknown token gives none, and the emoji's cell comes as text. Feeds read: " + feeds.length);
        out.ok = true;
    } catch (err) {
        out.ok = false;
        out.error = String(err && err.message || err);
    } finally {
        try {
            if (ws) { try { ws.close(); } catch (x) { } }
            if (made !== null) {
                S.expectMove(false);
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made });
                await B.waitFor(function () { return !padOf(); }, 10000, "the controller's delete");
            }
            if (row) {
                await B.waitFor(function () {
                    var r = devices().filter(function (d) { return String(d.InstanceGuid) === String(row.InstanceGuid); })[0];
                    return !r || r.IsOnline !== true;
                }, 15000, "the phone's device to go offline");
                devices().filter(function (d) { return String(d.InstanceGuid) === String(row.InstanceGuid); }).forEach(function (d) { M.invoke(M.root().Devices, "RemoveDevice", d); });
                await B.waitFor(function () { return devices().every(function (d) { return String(d.InstanceGuid) !== String(row.InstanceGuid); }); }, 10000, "the phone's row to go");
            }
            if (set0) {
                if (e().EnableWebController !== set0.enabled) M.set(e(), "EnableWebController", set0.enabled);
                if (e().WebControllerPort !== set0.port) M.set(e(), "WebControllerPort", set0.port);
                await B.sleep(1500);
            }
            location.hash = startHash;
        } catch (err2) {
            out.ok = false;
            out.error = (out.error ? out.error + ", " : "") + "clean-up: " + String(err2 && err2.message || err2);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
