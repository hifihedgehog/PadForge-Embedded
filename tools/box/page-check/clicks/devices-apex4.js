// Clicks a Flydigi Apex 4's Controller Screen on a box that reads the
// stand-in tools/linux-probe/apex4-pad.c, a pad on its cable that switches to
// Xbox mode for the send and takes the picture there. The picture goes out,
// and apex4-picture.py beside the stand-in reads what the pad took. The
// computer's file picker is stood in for, as in devices-flydigi.js. Without
// --set the run checks:
// - The dialog's note is the box's for an Apex 4: it names Linux's driver.
// - Choose Picture takes a PNG of the screen's size, and Send asks the
//   box's question before it starts. Cancel there sends nothing.
// - Send again and Send on the question: the status line goes through
//   PadForge's steps in their order, and ends with its words for a picture
//   that is on the screen, and Close and Send read as before.
// - Once the pad's session is back, a GIF of two frames goes the same way.
// With --set '{"end":"NAME"}' one PNG's send ends another way:
// - cancel: Cancel while the picture goes out asks PadForge's question, and
//   Stop closes the dialog (run the stand-in as it is).
// - pull: the pad is pulled out while the picture goes out (leave 300).
// - mute: the pad stops answering (mute 300).
// - gone: the pad does not come back in Xbox mode (gone 1).
// - other: the pad answers as another model (type 85).
// The run changes no setting, and it ends with the dialog closed and the
// page where it started.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {}, end = args.end || "";
    var out = B.result("Views/FlydigiScreenDialog.xaml");
    // PadForge's words (Resources/Strings/Strings.resx at bb59658c8, by
    // line): 1588, 1589, 1623, 1634, 1669 and 1670, the sent line 1650, the
    // steps 1641, 1642, 1646 and 1647, the failures 1655 and 1657, and Close
    // 4674, Cancel 63 and Stop 105. The box's own stand where PadForge's
    // name Windows or WinUSB (model/PlatformWords.cs): the note 1639, the
    // question 1640, the steps 1644 and 1648 and the failure 1659.
    var TOOL = "Controller Screen\u2026", TIP = "Sends a picture to the controller\u2019s screen: a picture or GIF you choose, or the active profile\u2019s picture, name or number. The controller keeps it until the next one.", TITLE = "Controller Screen";
    var SEND = "Send", KEEP = "Keep Sending", CLOSE = "Close", CANCEL = "Cancel", STOP = "Stop", LEAVE = "A picture is still going to the controller. Stop the send?";
    var NOTE = "Connect the controller by cable. For the send, PadForge switches it to Xbox mode and takes it from Linux\u2019s Xbox driver, then puts both back.";
    var ASK = "PadForge will switch the controller to Xbox mode, take it from Linux\u2019s Xbox driver for the send, then give it back and switch it back to DInput mode. Unplug every other Xbox 360 controller first. Send now?";
    var STEPS = ["Starting\u2026", "Switching the controller\u2026", "Taking the controller from Linux\u2026", /^Sending the picture\u2026 \d+%$/, "Finishing\u2026", "Giving the controller back to Linux\u2026"];
    var DONE = "Sent. The controller shows the picture.";
    var ENDS = {
        pull: "The screen stopped answering. Switch the controller off and on with its own switch and send again.",
        mute: "The screen stopped answering. Switch the controller off and on with its own switch and send again.",
        gone: "The controller did not come back as an Xbox 360 controller, so nothing was sent. Switch it back to DInput mode with its own switch and send again.",
        other: "The controller in Xbox mode did not answer as an Apex 4, so nothing was sent and Linux has it back. Switch it back to DInput mode with its own switch."
    };
    // An Apex 4 in DInput mode (SDL_hidapi_flydigi.c 139-154).
    var VID = 0x04B4, PID = 0x2412;
    var startHash = location.hash;

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { return !!el && !el.hidden && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function settings() { var r = M.root(); return r && r.Main ? known(r.Main.Settings) : null; }
    function devices() { return M.root().Devices; }
    function dlg() { var s = settings(); return s ? known(s.FlydigiScreenDialog) : null; }
    function asked() { var s = settings(); return s ? known(s.ConfirmDialog) : null; }
    function dialogEl() { var d = q(".pr-dialog.fs-dialog"); return shown(d) ? d : null; }
    function confirmEl() { var d = q(".cf-dialog"); return shown(d) ? d : null; }
    function foot(d) { return Array.prototype.slice.call(d.querySelectorAll(".pr-dlg-foot > button")); }
    function words(d, sel) { var t = q(sel, d); return t ? t.textContent : null; }
    function lists(d) { return d.querySelectorAll("select.fs-select"); }
    function items(sel) { return Array.prototype.map.call(sel.options, function (o) { return o.textContent; }); }
    function same(a, b) { return a.length === b.length && a.every(function (x, i) { return x === b[i]; }); }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function rowElOf(row) {
        var rows = document.querySelectorAll("#page-devices .dv-row");
        for (var i = 0; i < rows.length; i++) if (rows[i].boxRowView && rows[i].boxRowView.row === row) return rows[i];
        return null;
    }
    async function press(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    function tool() {
        return Array.prototype.filter.call(document.querySelectorAll("#page-devices .dv-settings .dv-tools .dv-device-button"),
            function (b) { return shown(b) && b.textContent === TOOL; })[0] || null;
    }
    function stepOf(t) {
        for (var i = 0; i < STEPS.length; i++) if (typeof STEPS[i] === "string" ? STEPS[i] === t : STEPS[i].test(t)) return i;
        return -1;
    }
    function status(d) { var t = words(d, ".fs-status"); return t === null ? "nothing" : JSON.stringify(t); }

    // The stand-in's row picked and Controller Screen pressed.
    async function open(vm, row) {
        if (vm.SelectedDevice !== row || vm.PickedCount !== 1) {
            await press(rowElOf(row).querySelector(".dv-namecell") || rowElOf(row), "the stand-in's row");
            await B.waitFor(function () { return vm.SelectedDevice === row && vm.PickedCount === 1; }, 8000, "the stand-in's pick");
        }
        await B.waitFor(function () { return vm.ShowDeviceTools === true && row.ShowFlydigiScreen === true && tool(); }, 8000, "Controller Screen");
        // The card is made again as the pick's members arrive, so the
        // button is read again once it has settled.
        await B.sleep(600);
        var b = await B.waitFor(tool, 4000, "Controller Screen after the card settled");
        check(b.title === TIP, "Controller Screen is not tipped with PadForge's tooltip");
        var heard = B.asks(["FlydigiScreen_Click"]);
        try {
            await press(b, "Controller Screen");
            await B.waitFor(function () { return dlg() && dialogEl(); }, 8000, "the Controller Screen dialog");
        } finally {
            heard.stop();
        }
        check(heard.got.length === 1 && heard.got[0].id === vm.$id, "Controller Screen sent " + heard.got.length + " calls");
        return dialogEl();
    }

    // The pictures apex4-picture.py makes again by the same rules: a color of
    // its own at every place, and two frames of blocks.
    function many() {
        var rgb = new Uint8Array(160 * 80 * 3);
        for (var y = 0; y < 80; y++)
            for (var x = 0; x < 160; x++) {
                var at = (y * 160 + x) * 3;
                rgb[at] = (x * 13 + y * 5) & 255;
                rgb[at + 1] = (x * 3 + y * 29) & 255;
                rgb[at + 2] = (x * 7) ^ (y * 11);
            }
        return { w: 160, h: 80, rgb: rgb };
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
    // The GIF's colors: 0 black, then five more.
    var COLORS = [[0, 0, 0], [255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0], [200, 100, 50]];
    var GIF = [
        { x: 0, y: 0, w: 160, h: 80, wait: 30, after: 1, clear: -1, at: function (x, y) { return 1 + ((x >> 4) + (y >> 4)) % 5; } },
        { x: 0, y: 0, w: 160, h: 80, wait: 30, after: 1, clear: -1, at: function (x, y) { return 1 + ((x >> 3) + (y >> 2) + 2) % 5; } }
    ];
    function gifFile(name) {
        var b = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61];
        function two(v) { b.push(v & 255, v >> 8); }
        two(160);
        two(80);
        b.push(0xF6, 0, 0);
        for (var i = 0; i < 128; i++) b.push.apply(b, COLORS[i] || [0, 0, 0]);
        GIF.forEach(function (f) {
            b.push(0x21, 0xF9, 4, (f.after << 2) | (f.clear >= 0 ? 1 : 0));
            two(f.wait);
            b.push(Math.max(0, f.clear), 0, 0x2C);
            two(f.x);
            two(f.y);
            two(f.w);
            two(f.h);
            // Codes of 8 bits, a byte each: 0x80 clears the table, before it
            // grows past them, and 0x81 ends.
            b.push(0, 7);
            var codes = [];
            for (var n = 0; n < f.w * f.h; n++) {
                if (n % 120 === 0) codes.push(0x80);
                codes.push(f.at(n % f.w, Math.floor(n / f.w)));
            }
            codes.push(0x81);
            for (var c = 0; c < codes.length; c += 255) {
                var part = codes.slice(c, c + 255);
                b.push(part.length);
                b.push.apply(b, part);
            }
            b.push(0);
        });
        b.push(0x3B);
        return new File([new Uint8Array(b)], name, { type: "image/gif" });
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
    async function choose(d, o, file, frames) {
        answerPicker(file);
        await press(d.querySelectorAll(".fs-column > .fs-button")[0], "Choose Picture");
        await B.waitFor(function () { return list(o.PreviewPngs).length === frames && foot(d)[1].disabled === false; }, 8000, "the picture");
    }

    // Send pressed and the question over the dialog answered with the button
    // that reads as given.
    async function send(d, answer) {
        await press(foot(d)[1], SEND);
        var c = await B.waitFor(confirmEl, 8000, "the question before the send");
        check(words(c, ".pr-dlg-title") === TITLE && words(c, ".pr-dlg-subtitle") === ASK, "the question before the send is not the box's");
        var b = foot(c).filter(function (x) { return x.textContent === answer; })[0];
        check(!!b && foot(c).length === 2, "the question's foot is not Cancel then Send");
        await press(b, answer + " on the question");
        await B.waitFor(function () { return !confirmEl() && !asked(); }, 5000, "the question to close");
    }

    // One picture sent whole, its steps heard in PadForge's order.
    async function whole(d, o, what) {
        var heard = B.tap(o.$id, ["StatusTextText"]), seen, t0 = Date.now();
        try {
            await send(d, SEND);
            // The words of the send before stay until this one starts.
            await B.waitFor(function () { return stepOf(words(d, ".fs-status")) > 0; }, 8000, "the start of " + what);
            await B.waitFor(function () { return words(d, ".fs-status") === DONE; }, 90000, "the end of " + what);
        } catch (err) {
            throw new Error(String(err && err.message || err) + ", the status line holds " + status(d));
        } finally {
            seen = heard.stop().map(function (c) { return c.value; });
        }
        var order = seen.filter(function (t) { return t !== DONE; }).map(stepOf);
        check(order.every(function (n, i) { return n >= 0 && (i === 0 || n >= order[i - 1]); }), "the steps of " + what + " came out of PadForge's order");
        // A step shorter than the box's flush can pass unheard.
        check([1, 3].every(function (n) { return order.indexOf(n) >= 0; }), "a long step of " + what + " was not heard");
        out.notes.push(what + " took " + ((Date.now() - t0) / 1000).toFixed(1) + " s, " + seen.length + " status lines, steps "
            + order.filter(function (n, i) { return i === 0 || n !== order[i - 1]; }).join(" "));
        await B.waitFor(function () { return foot(d)[0].textContent === CLOSE; }, 4000, "Close after " + what);
        var fr = await B.fresh();
        check(fr.get(o.$id, "StatusTextText") === DONE && fr.get(o.$id, "CloseButtonContent") === CLOSE && fr.get(o.$id, "SendProgressValue") === 1,
            "the box's dialog differs after " + what + " on a fresh connection");
    }

    async function sends(vm, row) {
        var d = await open(vm, row), o = dlg();
        check(words(d, ".fs-model") === NOTE, "the note is not the box's for an Apex 4");
        await choose(d, o, pngFile("box-click-one.png", many()), 1);
        await send(d, CANCEL);
        await B.sleep(500);
        check(words(d, ".fs-status") === "" && foot(d)[0].textContent === CLOSE, "Cancel on the question started a send");
        await whole(d, o, "the PNG");
        // A pad that left keeps its session for 3 s (FlydigiApexService.cs
        // 39), so Send can read on for the pad that is on its way back.
        await B.sleep(8000);
        await B.waitFor(function () { return dlg() === o && o.SendButtonIsEnabled === true && foot(d)[1].disabled === false; }, 30000,
            "Send again, once the pad is back in DInput mode");
        await choose(d, o, gifFile("box-click-two.gif"), 2);
        await whole(d, o, "the GIF");
        await press(foot(d)[0], CLOSE);
        await B.waitFor(function () { return !dlg() && !dialogEl(); }, 8000, "the dialog to close");
        out.records.push({ line: 20, check: "Send on a Flydigi Apex 4 asks the box's question first, and Cancel there sends nothing. Send there sends "
            + "the picture, the status line goes through PadForge's steps for an Apex 4 and ends with its words for a picture on the screen, and "
            + "Send is on again once the pad is back, read on a fresh connection. The stand-in took a PNG and a GIF of two frames" });
        out.records.push({ line: 79, check: "the note under the size line reads the box's words for an Apex 4" });
    }

    async function ends(vm, row) {
        var d = await open(vm, row), o = dlg();
        await choose(d, o, pngFile("box-click-one.png", many()), 1);
        await send(d, SEND);
        if (end === "cancel") {
            await B.waitFor(function () { return stepOf(words(d, ".fs-status")) === 3 && o.SendProgressValue > 0.2; }, 60000, "the picture on its way");
            await press(foot(d)[0], CANCEL);
            var c = await B.waitFor(confirmEl, 5000, "the question after Cancel");
            check(words(c, ".pr-dlg-subtitle") === LEAVE, "the question after Cancel is not PadForge's");
            await press(foot(c)[1], STOP);
            await B.waitFor(function () { return !confirmEl() && !dlg() && !dialogEl(); }, 8000, "Stop to close the dialog");
            await B.sleep(6000);
        } else {
            await B.waitFor(function () { return words(d, ".fs-status") === ENDS[end]; }, 60000, "PadForge's words for the send's end").catch(function (err) {
                throw new Error(String(err && err.message || err) + ", the status line holds " + status(d));
            });
            check(foot(d)[0].textContent === CLOSE, "the foot does not read Close after the send's end");
            await press(foot(d)[0], CLOSE);
            await B.waitFor(function () { return !dlg() && !dialogEl(); }, 8000, "the dialog to close");
        }
        out.records.push({ line: 82, check: "a Flydigi Apex 4's send that ends early (" + end + ") ends with PadForge's words" });
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 180000);
        check(end === "" || end === "cancel" || ENDS[end], "no such end: " + end);
        await B.waitFor(function () { var r = M.root(); return r && r.Devices && Array.isArray(r.Devices.Devices) && settings(); }, 20000, "the graph");
        check(!dlg() && !asked(), "the run starts with a dialog open");
        location.hash = "#/devices";
        var vm = devices();
        var row = await B.waitFor(function () {
            return list(vm.Devices).filter(function (r) {
                return r && r.IsOnline === true && r.VendorId === VID && r.ProductId === PID && rowElOf(r);
            })[0];
        }, 20000, "the stand-in's row drawn");
        if (end) await ends(vm, row);
        else await sends(vm, row);
        out.ok = true;
    } catch (err) {
        out.ok = false;
        out.error = String(err && err.message || err);
    } finally {
        HTMLInputElement.prototype.click = ownClick;
        try {
            // The question may be the one before a send, whose other button
            // sends.
            if (dlg() && asked()) {
                M.invoke(asked(), "Cancel");
                await B.waitFor(function () { return !asked(); }, 8000, "the question to close in the clean-up");
            }
            if (dlg()) {
                M.invoke(dlg(), "Cancel");
                await B.sleep(500);
                if (asked()) M.invoke(asked(), "ActionButton_Click");
                await B.waitFor(function () { return !dlg(); }, 8000, "the dialog to close in the clean-up");
            }
            location.hash = startHash;
        } catch (err2) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(err2 && err2.message || err2);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
