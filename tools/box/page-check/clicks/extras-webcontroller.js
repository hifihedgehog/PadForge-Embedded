// Checks the Extras page's catalog head and the Web Controller's tile and
// page (Views/ExtrasPage.xaml 382-423 and 537-793 at bb59658c8) through the
// page on a box whose Web Controller serves on a port of its own. The box's
// page holds its own port, 8088 since it moved off 8080, so
// PadForge's says that port is in use there.
//
// - The catalog's head and count, the group, and the tile: its words, its
//   switch, its foot and its light read the box's Dashboard. Its switch
//   pressed with the mouse turns the Web Controller off and on.
// - The tile's face opens the page, and the crumb and Alt+Left go back to
//   the catalog, the focus on the tile.
// - The page's switch shows On or Off and turns the server off and on, and
//   its reset turns it off.
// - Connect a Phone: the box's QR code drawn from its PNG, the address and
//   Copy Address, which the script catches, and the HTTPS warning. With the
//   port typed as the page's own the server stops, the address goes and the
//   status with its gold flame says why. The port's reset gives 8080, which
//   serves unless the page holds it.
// - Phones: none, then the phone a frame on the Web Controller's address
//   makes, with its lit flame and its name, then none again.
// - Under More: plain HTTP on, its address and Copy Address, its port,
//   This PC Only, the access code and New Code, and plain HTTP off.
//
// The box serves the main address over HTTPS
// with PadForge's certificate, and the HTTPS warning is empty. The phone
// frame loads that address, so run the script with box-click's
// --ignore-certificate-errors. args.port names the Web Controller's port, 8081
// unless given.
//
// The notes give booleans, numbers, ports and PadForge's words, never an
// address. The script puts back each value it changed. Restore the board's
// settings after the run all the same.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    // The words the box serves for a key of PadForge's (data/words.js): the
    // box's own where PlatformWords.cs gives them, PadForge's otherwise.
    function served(key, english) {
        var w = window.BoxStrings && window.BoxStrings.words && window.BoxStrings.words[key];
        return w ? w[1] : english;
    }
    var out = B.result("Views/ExtrasPage.xaml");
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        on: "On", // 77
        off: "Off", // 78
        title: "Extras", // 438
        subtitle: "Optional features. Each one stays out of the way until you turn it on.", // 439
        count: "{0} of {1} on", // 440
        play: "More Ways to Play", // 441
        line: "Use a phone or tablet as a controller.", // 445
        copy: "Copy Address", // 500
        none: "No phones connected.", // 507
        port: "Web Controller Port", // 803
        name: "Web Controller", // 1038
        enable: "Enable Web Controller Server", // 1040
        plain: "Also Serve Plain HTTP", // 1043
        plainPort: "Plain HTTP Port", // 1044
        local: served("Dashboard_WebPlainLocalOnly", "This PC Only"), // 1045
        code: "Access Code", // 1047
        renew: "New Code" // 1049
    };
    var PORT = args.port || 8081;
    var copies = [], frame = null;
    var ownExec = document.execCommand, clip = navigator.clipboard, ownWrite = clip && clip.writeText, ownRead = clip && clip.readText;
    var e0 = null;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function tile() { return q('#page-extras .ex-tile[data-key="WebController"]'); }
    function page() { return q('#page-extras .ex-extra-page[data-key="WebController"]'); }
    function catalog() { return q("#page-extras .ex-catalog"); }
    function inPage(sel) { return q(sel, page()); }
    function more() { return q(".ex-more", page()); }
    function switchIn(root, words) { return q('input[aria-label="' + words + '"]', root); }
    function resetOf(words) { return q('button[data-setting-label="' + words + '"]', page()); }
    function portBox(words) { return q('input[aria-label="' + words + '"]', more()); }

    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function fresh(prop) { var f = await B.fresh(); return f.get(e().$id, prop); }
    // The server serving or stopped, and the Connect card drawn for it, so
    // a press below the card does not span its growing or shrinking.
    async function running(on) {
        await B.waitFor(function () { return e().IsWebControllerRunning === on; }, 20000, "the server " + (on ? "to serve" : "to stop"));
        if (!page() || !shows(page())) return;
        await B.waitFor(function () {
            var qr = inPage(".ex-connect .ex-qr"), img = qr && q("img", qr);
            return on ? e().HasWebControllerQr === true && shows(qr) && img.complete && img.naturalWidth > 0
                      : !shows(qr) && shows(inPage(".ex-connect .ex-why"));
        }, 10000, "the Connect card drawn for the server " + (on ? "serving" : "stopped"));
        await B.sleep(300);
    }
    async function typePort(box, value) {
        box.focus();
        box.value = String(value);
        box.dispatchEvent(new Event("input", { bubbles: true }));
        box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true }));
        box.dispatchEvent(new Event("change", { bubbles: true }));
        box.blur();
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 300000);
        document.execCommand = function (cmd) {
            if (String(cmd).toLowerCase() === "copy") { var s = window.getSelection(); copies.push(s ? String(s) : ""); return true; }
            return ownExec.apply(document, arguments);
        };
        if (clip) {
            clip.writeText = function (t) { copies.push(String(t)); return Promise.resolve(); };
            clip.readText = function () { return Promise.resolve(""); };
        }
        await B.waitFor(function () { return e() && e().$id !== undefined && tile(); }, 20000, "the box's Dashboard and the tile");
        e0 = { enabled: e().EnableWebController, port: e().WebControllerPort, plain: e().EnableWebControllerPlainHttp,
               plainPort: e().WebControllerPlainHttpPort, local: e().WebControllerPlainHttpLocalOnly };
        // With "turnOn": true in --set the run turns the Web Controller on at
        // PORT first, and the clean-up puts back what it found.
        if ((e0.enabled !== true || e0.port !== PORT) && args.turnOn === true) {
            if (e().WebControllerPort !== PORT) M.set(e(), "WebControllerPort", PORT);
            if (e().EnableWebController !== true) M.set(e(), "EnableWebController", true);
            await B.waitFor(function () { return e().EnableWebController === true && e().WebControllerPort === PORT; }, 8000,
                "the Web Controller on at port " + PORT);
            out.notes.push("the run turned the Web Controller on at port " + PORT + " first");
        } else if (e0.enabled !== true || e0.port !== PORT) throw new Error("the run starts with the Web Controller on at port " + PORT);
        await running(true);

        // -- The catalog --
        B.step("the catalog");
        if (q("#page-extras .ex-catalog .ex-title").textContent !== W.title || q("#page-extras .ex-subtitle").textContent !== W.subtitle)
            throw new Error("the catalog's head differs from PadForge's words");
        // The count is the catalog's (pages/extras.js, counted): how many of
        // its extras are on, of how many it shows, in Extras_OnCount_Format.
        // One with no switch (x.of) is in neither number.
        var cat = window.BoxShell.extrasOffered().filter(function (x) { return !x.of; });
        var catOn = cat.filter(function (x) { return e()[x.on] === true; }).length;
        if (q("#page-extras .ex-count").textContent !== W.count.replace("{0}", String(catOn)).replace("{1}", String(cat.length)))
            throw new Error("the count differs from the catalog's");
        out.notes.push("the count reads " + JSON.stringify(q("#page-extras .ex-count").textContent) + ", the box's own " + str(e().ExtrasOnNumber) + " of 15");
        if (q("#page-extras .ex-section-title").textContent !== W.play) throw new Error("the group's title differs from PadForge's");
        var t = tile();
        if (q(".ex-tile-title", t).textContent !== W.name || q(".ex-tile-line", t).textContent !== W.line) throw new Error("the tile's words differ");
        function tileReads() {
            var on = e().EnableWebController === true, lit = on && e().IsEngineOn === true, s = str(e().WebControllerStatus);
            var sw = switchIn(t, W.enable);
            return sw.checked === on && t.classList.contains("lit") === lit && shows(q(".ex-action", t)) === lit
                && (on && s ? shows(q(".ex-status", t)) && q(".ex-status", t).textContent === s : q(".ex-state", t).textContent === (on ? W.on : W.off));
        }
        if (!tileReads()) throw new Error("the tile does not read the box's Dashboard");
        await realClick(switchIn(t, W.enable).closest("label"), "the tile's switch");
        await B.waitFor(function () { return e().EnableWebController === false && tileReads(); }, 8000, "the tile's switch to turn the server off");
        if (await fresh("EnableWebController") !== false) throw new Error("a fresh connection reads the server on");
        await realClick(switchIn(t, W.enable).closest("label"), "the tile's switch");
        await B.waitFor(function () { return e().EnableWebController === true; }, 8000, "the tile's switch to turn the server on");
        await running(true);
        await B.waitFor(tileReads, 5000, "the tile to read the server on");
        out.notes.push("the tile reads the box: its switch, its foot, lit " + t.classList.contains("lit") + " and Show QR while lit");
        out.records.push({ line: 416, check: "the tile shows PadForge's words, its switch, its foot with the box's WebControllerStatus, and is lit with Show QR while the server is on and the engine runs. Its switch pressed with the mouse sets EnableWebController false and true, read on a fresh connection" });

        // -- Open and back --
        B.step("open and back");
        await realClick(q(".ex-open", t), "the tile's face");
        await B.waitFor(function () { return shows(page()) && !shows(catalog()); }, 5000, "the Web Controller's page");
        await realClick(q(".ex-crumb-link", page()), "the crumb");
        await B.waitFor(function () { return shows(catalog()) && !shows(page()); }, 5000, "the catalog again");
        if (document.activeElement !== q(".ex-open", tile())) throw new Error("the focus did not go back to the tile");
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()); }, 5000, "the page again");
        page().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", code: "ArrowLeft", altKey: true, bubbles: true, cancelable: true }));
        await B.waitFor(function () { return shows(catalog()); }, 5000, "Alt+Left to show the catalog");
        out.records.push({ line: 550, check: "the tile's face opens the page, and the crumb pressed with the mouse, and Alt+Left, show the catalog again with the focus on the tile" });
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()); }, 5000, "the page");

        // -- The page's switch and its reset --
        B.step("the page's switch");
        var psw = switchIn(q(".ex-page-switch", page()), W.enable), state = q(".ex-sw-state", page());
        if (!psw.checked || state.textContent !== W.on) throw new Error("the page's switch does not show On");
        await realClick(psw.closest("label"), "the page's switch");
        await B.waitFor(function () { return e().EnableWebController === false && state.textContent === W.off; }, 8000, "the page's switch to turn the server off");
        await running(false);
        await realClick(psw.closest("label"), "the page's switch");
        await B.waitFor(function () { return e().EnableWebController === true && state.textContent === W.on; }, 8000, "the page's switch to turn the server on");
        await running(true);
        out.records.push({ line: 569, check: "the page's switch shows On or Off and, pressed with the mouse, sets EnableWebController false and true, and the server stops and serves" });
        await realClick(resetOf(W.enable), "the switch's reset");
        await B.waitFor(function () { return e().EnableWebController === false; }, 8000, "the reset to turn the server off");
        if (await fresh("EnableWebController") !== false) throw new Error("a fresh connection reads the server on after the reset");
        M.set(e(), "EnableWebController", true);
        await running(true);
        out.records.push({ line: 573, check: "the switch's reset sends ResetSettingCommand EnableWebController: false, read on a fresh connection" });

        // -- Connect a Phone --
        B.step("Connect a Phone");
        await B.waitFor(function () { return e().HasWebControllerQr === true && shows(inPage(".ex-connect .ex-qr")); }, 10000, "the QR code");
        var img = inPage(".ex-connect .ex-qr img");
        await B.waitFor(function () { return img.complete && img.naturalWidth > 0; }, 5000, "the QR code's picture");
        if (img.getAttribute("src") !== str(e().WebControllerQrPng)) throw new Error("the QR code is not the box's PNG");
        if (inPage(".ex-connect .ex-address").textContent !== str(e().WebControllerUrl)) throw new Error("the address differs from the box's");
        var warn = inPage(".ex-connect .ex-warn");
        if (shows(warn) !== (str(e().WebControllerHttpsWarning) !== "") || q(".ex-warn-text", warn).textContent !== str(e().WebControllerHttpsWarning))
            throw new Error("the HTTPS warning differs from the box's");
        copies.length = 0;
        await realClick(q(".ex-copy", inPage(".ex-connect")), W.copy);
        await B.waitFor(function () { return copies.length > 0; }, 5000, "Copy Address to put the address on the clipboard");
        if (copies.length !== 1 || copies[0] !== str(e().WebControllerUrl)) throw new Error("Copy Address put other text on the clipboard");
        var warning = str(e().WebControllerHttpsWarning);
        out.notes.push("the QR code drew " + img.naturalWidth + " pixels square, the address and Copy Address read the box, and the HTTPS warning " +
            (warning === "" ? "is empty and hidden" : /Linux/.test(warning) ? "names Linux" : "names something else"));
        out.records.push({ line: 624, check: "Copy Address sends CopyWebControllerUrlCommand: the page's clipboard gets the box's WebControllerUrl, shown beside the box's QR code, with the box's HTTPS warning over it when the box has one" });

        // -- The port, and why there is no address --
        B.step("the port");
        if (!more().classList.contains("expanded")) {
            B.click(q(".fold-head", more()), "More");
            await B.waitFor(function () { return more().classList.contains("expanded"); }, 3000, "More to open");
        }
        var pb = portBox(W.port);
        if (pb.value !== String(PORT)) throw new Error("the port box reads " + pb.value);
        // The port the box's own page holds (corecheck/Program.cs, pagePort).
        var HELD = Number(location.port) || 80;
        await typePort(pb, HELD);
        await B.waitFor(function () { return e().WebControllerPort === HELD; }, 8000, "the port typed to reach the box");
        await running(false);
        var why = inPage(".ex-connect .ex-why");
        await B.waitFor(function () {
            return shows(why) && !shows(inPage(".ex-connect .ex-address-line")) && !shows(inPage(".ex-connect .ex-qr"))
                && str(e().WebControllerStatus).indexOf(String(HELD)) >= 0 && q(".ex-status-text", why).textContent === str(e().WebControllerStatus);
        }, 10000, "the address to give way to why, with the box's status on the port");
        if (!q(".ex-flame", why).classList.contains("wait")) throw new Error("the flame is not gold while the server waits");
        out.records.push({ line: 632, check: "with the server on and not serving, the status flame is gold beside the box's WebControllerStatus, in the address's place" });
        await typePort(pb, PORT + 1);
        await B.waitFor(function () { return e().WebControllerPort === PORT + 1; }, 8000, "the second port");
        await running(true);
        await realClick(resetOf(W.port), "the port's reset");
        await B.waitFor(function () { return e().WebControllerPort === 8080; }, 8000, "the port's reset");
        await running(HELD !== 8080);
        if (await fresh("WebControllerPort") !== 8080) throw new Error("a fresh connection reads another port after the reset");
        await typePort(pb, PORT);
        await B.waitFor(function () { return e().WebControllerPort === PORT; }, 8000, "the port back");
        await running(true);
        out.notes.push("port " + HELD + ", the page's own, stopped the server and the status said so, " + (PORT + 1) + " and " + PORT
            + " served, and the reset gave 8080, which " + (HELD !== 8080 ? "served" : "stopped the server"));
        out.records.push({ line: 699, check: "Web Controller Port typed and entered sets WebControllerPort, and the server moves to that port or stops where the box's page holds it. The reset sends ResetWebPortCommand: 8080, read on a fresh connection" });

        // -- Phones --
        B.step("Phones");
        var none = q(".ex-phones .ex-status-text", page());
        if (!shows(none) || none.textContent !== W.none) throw new Error("no phone reads other words than No phones connected");
        frame = document.createElement("iframe");
        frame.style.cssText = "position:fixed;left:-2000px;top:0;width:400px;height:800px;border:0";
        frame.src = str(e().WebControllerUrl) + "/controller.html?layout=xbox360";
        document.body.appendChild(frame);
        await B.waitFor(function () { var p = e().WebControllerPhones || []; return p.length === 1 && qa(".ex-phone", page()).length === 1; }, 20000, "the phone in the list");
        var row = qa(".ex-phone", page())[0];
        if (q(".ex-phone-name", row).textContent !== str(e().WebControllerPhones[0].Name) || !q(".ex-flame .flame", row).classList.contains("lit") || shows(none))
            throw new Error("the phone's row differs from the box's");
        frame.remove();
        frame = null;
        await B.waitFor(function () { return (e().WebControllerPhones || []).length === 0 && shows(none); }, 20000, "the phone to go");
        out.records.push({ line: 668, check: "a phone that connects shows with a lit flame and the box's name for it, and No phones connected comes back when it goes" });

        // -- Plain HTTP --
        B.step("plain HTTP");
        await realClick(switchIn(more(), W.plain).closest("label"), W.plain);
        await B.waitFor(function () { return e().EnableWebControllerPlainHttp === true && str(e().WebControllerPlainStatus) !== ""; }, 20000, "plain HTTP's status");
        var plainPart = q(".ex-plain", more());
        await B.waitFor(function () { return shows(plainPart); }, 5000, "the plain address's row");
        var pu = e().WebControllerPlainUrl;
        if (pu) {
            if (q(".ex-address", plainPart).textContent !== pu) throw new Error("the plain address differs from the box's");
            copies.length = 0;
            await realClick(q(".ex-copy", plainPart), "the plain Copy Address");
            await B.waitFor(function () { return copies.length > 0; }, 5000, "the plain Copy Address");
            if (copies[0] !== pu) throw new Error("the plain Copy Address put other text on the clipboard");
        } else if (q(".ex-warn-text", plainPart).textContent !== str(e().WebControllerPlainStatus)) throw new Error("why the plain address is missing differs from the box's");
        if (shows(q(".ex-plain-qr", plainPart)) !== (e().HasWebControllerPlainQr === true)) throw new Error("the plain code shows against the box's");
        out.records.push({ line: 708, check: "Also Serve Plain HTTP pressed with the mouse sets EnableWebControllerPlainHttp true, and the plain address's row shows" });
        out.records.push({ line: 751, check: "the plain address's row shows the box's WebControllerPlainUrl with Copy Address, which puts it on the page's clipboard, or why there is none, and the plain code while the box has one" });
        if (portBox(W.plainPort).value !== String(e().WebControllerPlainHttpPort)) throw new Error("the plain port box differs from the box's");
        out.records.push({ line: 717, check: "Plain HTTP Port shows the box's WebControllerPlainHttpPort" });
        var local0 = e().WebControllerPlainHttpLocalOnly === true;
        await realClick(switchIn(more(), W.local).closest("label"), W.local);
        await B.waitFor(function () { return e().WebControllerPlainHttpLocalOnly === !local0; }, 8000, "This PC Only to turn");
        // The switch restarts the server, which the second press waits out.
        await running(true);
        await B.sleep(2000);
        await realClick(switchIn(more(), W.local).closest("label"), W.local);
        await B.waitFor(function () { return e().WebControllerPlainHttpLocalOnly === local0; }, 8000, "This PC Only back");
        await running(true);
        out.records.push({ line: 724, check: "This PC Only pressed with the mouse turns WebControllerPlainHttpLocalOnly and back" });
        var code0 = str(e().WebControllerAccessCode), field = q('input[aria-label="' + W.code + '"]', more());
        if (field.value !== code0 || !field.readOnly) throw new Error("the access code's box differs from the box's");
        await realClick(q(".ex-renew", more()), W.renew);
        await B.waitFor(function () { return str(e().WebControllerAccessCode) !== code0 && field.value === str(e().WebControllerAccessCode); }, 8000, "New Code to give a new code");
        await running(true);
        out.records.push({ line: 735, check: "the access code's box shows the box's WebControllerAccessCode, read only, and New Code sends NewWebAccessCodeCommand, which gives a new code" });
        await realClick(switchIn(more(), W.plain).closest("label"), W.plain);
        await B.waitFor(function () { return e().EnableWebControllerPlainHttp === false; }, 8000, "plain HTTP off");
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        if (frame) { try { frame.remove(); } catch (e1) { } }
        document.execCommand = ownExec;
        if (clip) { clip.writeText = ownWrite; clip.readText = ownRead; }
        try {
            var d = e();
            if (d && e0) {
                if (d.EnableWebControllerPlainHttp !== e0.plain) M.set(d, "EnableWebControllerPlainHttp", e0.plain);
                if (d.WebControllerPlainHttpLocalOnly !== e0.local) M.set(d, "WebControllerPlainHttpLocalOnly", e0.local);
                if (d.WebControllerPort !== e0.port) M.set(d, "WebControllerPort", e0.port);
                if (d.EnableWebController !== e0.enabled) M.set(d, "EnableWebController", e0.enabled);
            }
        } catch (e2) { }
    }
    return out;
})()
