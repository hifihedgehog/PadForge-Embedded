// Clicks the Devices page's Map Key Lights (pages/devices.js, the Settings
// card's device tools, DevicesPage.xaml 2787-2789 at b09a9a31c) and its dialog
// (pages/devices-keylights.js) on a box that reads a lit stand-in whose
// light map has a light for each key: a Ducky One 2 RGB stand-in,
// 04D9:0348, served on dummy_udc.0, as for clicks/key-colors.js. PadForge's
// Ducky family finds its 132 lights and names each of its 105 key lights.
// The run checks:
// - Another row's card shows no Map Key Lights. Picking the stand-in's
//   row, found by its IDs, shows it while the row's ShowMapKeyLights and
//   the view model's ShowDeviceTools hold.
// - Its click sends MapKeyLights_Click, the box holds the dialog as the
//   Devices view model's MapKeyLightsDialog, and the page shows it 820
//   wide with PadForge's title and the line under it, the device and the
//   count from the box, the key picture with no light lit, Start on and
//   the other steps off, Skip and Forget tipped, PadForge's words on what
//   to do now, no note, and the foot's four buttons.
// - Export offers PadForge's file of the model's names, and the note
//   gives their count.
// - Start lights the first key light white, alone and picked, on the box
//   and on the page, the line reads the light and its name in ember, and
//   the steps go on. Skip lights the next key light and Back the one
//   before. A key held down names nothing.
// - A key pressed names the lit light: A, then Escape, which leaves the
//   dialog open while it listens, the Right Alt of an AltGr press, whose
//   Left Ctrl is dropped, and Print Screen on its release. Every key light
//   of the stand-in has a name, so each naming ends the listening
//   (MapKeyLightsViewModel.cs 166-176). The export after each reads the
//   name.
// - Forget removes the learned name, and the light reads the device's own
//   name again. Ctrl+Tab stops without naming. A click on a key light in
//   the picture lights it, and Stop ends the listening.
// - Forget All removes every learned name, Import puts back the first
//   export's names, and a file with no model reads PadForge's words.
// - While the dialog is open the box refuses a set outside it.
// - Close closes it, and the focus goes back to Map Key Lights. Opened
//   again, Escape closes it.
// Each step reads the box's values on a fresh connection too. The run
// leaves the model's names as the first export had them. Copy the box's
// settings before the run and restore them after. Give box-click.py
// --limit 300.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/DevicesPage.xaml");
    var DLG = "Views/MapKeyLightsDialog.xaml";
    var DOTS = String.fromCharCode(0x2026);
    // PadForge's words (Resources/Strings/Strings.resx at bb59658c8, by
    // line): 4777-4792, 4794-4801, 4804 and Close 4674.
    var TOOL = "Map Key Lights", TITLE = "Map Key Lights", INTRO = "PadForge lights one light at a time. Press the key under it.";
    var LABEL = "Device:", PROGRESS = "Keys named: {0} of {1}", READY = "Start lights the first key light without a name.";
    var ASK = "Light {0} is lit. Press the key under it.";
    var ASK_NAMED = "Light {0} is lit and named {1}. Press the key under it to name it again.";
    var STEPS = ["Start", "Back", "Skip", "Forget", "Stop"];
    var SKIP_TIP = "Leave this light without a name and light the next one.", FORGET_TIP = "Remove the name learned for the lit light.";
    var FOOT = ["Export" + DOTS, "Import" + DOTS, "Forget All", "Close"], FORGET_ALL_TIP = "Remove every name learned for this model.";
    var EXPORTED = ["Exported {0} names.", "Exported {0} name."], IMPORTED = ["Imported {0} names.", "Imported {0} name."];
    var NOT_A_FILE = "That file holds no key light names.";
    // The stand-in's IDs, and the color PadForge lights a light with
    // (MapKeyLightsViewModel.cs 53 and 211).
    var VID = 0x04D9, PID = 0x0348, WHITE = 0xFFFFFF;
    // The keys the run presses: the code, the key, the key code, and the
    // HID usage the box names a light with (data/scan-keys.js).
    var KEY_A = ["KeyA", "a", 65, "04"], KEY_B = ["KeyB", "b", 66, "05"], ESC = ["Escape", "Escape", 27, "29"];
    var CTRL = ["ControlLeft", "Control", 17, "E0"], ALTGR = ["AltRight", "AltGraph", 18, "E6"];
    var PRINT = ["PrintScreen", "PrintScreen", 44, "46"], TAB = ["Tab", "Tab", 9, "2B"], ALT = ["AltLeft", "Alt", 18, "E2"];
    var startHash = location.hash;
    var plainFetch = window.fetch, ownAnchorClick = HTMLAnchorElement.prototype.click, ownInputClick = HTMLInputElement.prototype.click;
    var offers = [], posts = [];

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { return !!el && !el.hidden && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function fill(f, a, b) { return f.replace("{0}", String(a)).replace("{1}", b === undefined ? "" : String(b)); }
    function count(forms, n) { return fill(n === 1 ? forms[1] : forms[0], n); }
    function words(root, sel) { var t = q(sel, root); return t ? t.textContent : null; }
    function devices() { var r = M.root(); return r ? known(r.Devices) : null; }
    function dlg() { var d = devices(); return d ? known(d.MapKeyLightsDialog) : null; }
    function vmOf(d) { return d ? known(d.Model) : null; }
    function picOf(d) { return d ? known(d.Picture) : null; }
    function dialogEl() { var d = q(".pr-dialog.mk-dialog"); return shown(d) ? d : null; }
    function engine() { var r = M.root(); return r && r.Live ? known(r.Live.Engine) : null; }
    function steps(el) { return qa(".mk-steps > button", el); }
    function foot(el) { return qa(".pr-dlg-foot > button", el); }
    function pageLights(el) { return qa(".key-light", el); }
    function legendOf(x) { var s = q(".key-light-legend", x); return s ? s.textContent : null; }
    function rowElOf(row) {
        var rows = document.querySelectorAll("#page-devices .dv-row");
        for (var i = 0; i < rows.length; i++) if (rows[i].boxRowView && rows[i].boxRowView.row === row) return rows[i];
        return null;
    }
    function tool() {
        return Array.prototype.filter.call(document.querySelectorAll("#page-devices .dv-settings .dv-tools .dv-device-button"),
            function (b) { return shown(b) && b.textContent === TOOL; })[0] || null;
    }
    async function press(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }

    // The line on what to do now read against PadForge's two forms: the
    // light's number, and its name or null.
    function parseStatus(t) {
        if (typeof t !== "string" || t.indexOf("Light ") !== 0) return null;
        var named = ASK_NAMED.split("{0}")[1].split("{1}"), plain = ASK.split("{0}")[1];
        var body = t.slice("Light ".length);
        if (body.length > named[1].length && body.slice(body.length - named[1].length) === named[1]) {
            body = body.slice(0, body.length - named[1].length);
            var at = body.indexOf(named[0]);
            if (at <= 0) return null;
            var a = body.slice(0, at), n = body.slice(at + named[0].length);
            return /^[0-9]+$/.test(a) && n ? { address: +a, name: n } : null;
        }
        if (body.length > plain.length && body.slice(body.length - plain.length) === plain) {
            var b = body.slice(0, body.length - plain.length);
            return /^[0-9]+$/.test(b) ? { address: +b, name: null } : null;
        }
        return null;
    }
    // The lights the box paints with a color of their own, by index.
    function boxLit(p) {
        var lit = [];
        list(p && p.Paints).forEach(function (x, i) { if (x && typeof x.Own === "number") lit.push(i); });
        return lit;
    }
    function pageLit(el) {
        var lit = [];
        pageLights(el).forEach(function (x, i) { if (x.classList.contains("own")) lit.push(i); });
        return lit;
    }
    function listening() { var m = vmOf(dlg()); return !!m && m.IsListening === true; }

    // The dialog while it listens: one light lit on the box and on the
    // page, white and picked, the line read, in ember, and the steps on.
    // Waits until it holds and good(state) holds too, the same for 300 ms,
    // since the box sends the line ahead of the picture's paints
    // (MapKeyLightsViewModel.cs 258-270).
    async function litWhen(good, what) {
        var s = null, seen = null, since = 0;
        await B.waitFor(function () {
            var d = dlg(), m = vmOf(d), p = picOf(d), el = dialogEl();
            if (!d || !m || !p || !el || m.IsListening !== true) return (seen = null, false);
            var st = parseStatus(m.Status), lit = boxLit(p), plit = pageLit(el);
            if (!st || lit.length !== 1 || plit.length !== 1 || plit[0] !== lit[0]) return (seen = null, false);
            var paint = list(p.Paints)[lit[0]];
            if (paint.Own !== WHITE || paint.Selected !== true || paint.DarkText !== true) return (seen = null, false);
            var x = pageLights(el)[lit[0]];
            if (!x.classList.contains("selected") || !x.classList.contains("dark-text")) return (seen = null, false);
            if (getComputedStyle(x).backgroundColor !== "rgb(255, 255, 255)") return (seen = null, false);
            var line = q(".mk-status", el);
            if (line.textContent !== m.Status || !line.classList.contains("listening")) return (seen = null, false);
            if (steps(el).slice(1).some(function (b) { return b.disabled; })) return (seen = null, false);
            var now = { address: st.address, name: st.name, index: lit[0], legend: list(p.Lights)[lit[0]].Legend || "" };
            if (good && !good(now)) {
                seen = null;
                return false;
            }
            var mark = now.address + "/" + now.index + "/" + now.name;
            if (seen !== mark) {
                seen = mark;
                since = performance.now();
                return false;
            }
            if (performance.now() - since < 300) return false;
            s = now;
            return true;
        }, 8000, what);
        return s;
    }
    // The dialog after the listening ended: no light lit, the Ready words
    // out of ember, and Back, Skip, Forget and Stop off.
    async function stopped(what) {
        await B.waitFor(function () {
            var d = dlg(), m = vmOf(d), p = picOf(d), el = dialogEl();
            if (!d || !m || !p || !el || m.IsListening !== false || m.Status !== READY) return false;
            if (boxLit(p).length !== 0 || pageLit(el).length !== 0) return false;
            var line = q(".mk-status", el);
            return line.textContent === READY && !line.classList.contains("listening")
                && steps(el).slice(1).every(function (b) { return b.disabled; });
        }, 8000, what);
    }
    // A step button or a foot button pressed with the mouse, heard as the
    // one call it sends.
    async function pressCall(btn, name, what) {
        var d = dlg(), heard = B.asks([name]);
        try {
            await press(btn, what);
            await B.waitFor(function () { return heard.got.length > 0; }, 4000, what + "'s call");
        } finally {
            heard.stop();
        }
        check(heard.got.length === 1 && heard.got[0].id === d.$id, what + " sent " + heard.got.length + " calls");
        return heard.got[0];
    }
    function pressStep(i, name) { return pressCall(steps(dialogEl())[i], name, STEPS[i]); }

    // A key as the browser raises one at the element with the focus.
    function key(type, k, more) {
        var o = { key: k[1], code: k[0], keyCode: k[2], which: k[2], bubbles: true, cancelable: true, composed: true };
        if (more) Object.keys(more).forEach(function (n) { o[n] = more[n]; });
        var ev = new KeyboardEvent(type, o);
        (document.activeElement || document.body).dispatchEvent(ev);
        return ev;
    }
    async function stroke(k, more) {
        var down = key("keydown", k, more);
        await B.sleep(30);
        key("keyup", k, more);
        return down;
    }

    // The files the box offers (shell.js saveTransfer), kept and not
    // saved, and the posts the page makes to /transfer/.
    function watch() {
        HTMLAnchorElement.prototype.click = function () {
            var href = this.getAttribute("href") || "";
            if (href.indexOf("/transfer/") === 0) {
                offers.push({ url: href, name: this.download });
                return;
            }
            return ownAnchorClick.apply(this, arguments);
        };
        window.fetch = function (url, init) {
            var p = plainFetch.apply(window, arguments);
            if (url === "/transfer/" && init && init.method === "POST") {
                var head = init.headers || {};
                var rec = { open: head["X-PadForge-Open"] === "1", status: 0 };
                posts.push(rec);
                p.then(function (r) { rec.status = r.status; }, function () { rec.status = -1; });
            }
            return p;
        };
    }
    function unwatch() {
        HTMLAnchorElement.prototype.click = ownAnchorClick;
        HTMLInputElement.prototype.click = ownInputClick;
        window.fetch = plainFetch;
    }
    function parseNames(text) {
        var names = {};
        String(text || "").split(",").forEach(function (pair) {
            var at = pair.indexOf("=");
            if (at > 0) names[+pair.slice(0, at).trim()] = pair.slice(at + 1).trim().toUpperCase();
        });
        return names;
    }
    function sameNames(a, b) {
        var ka = Object.keys(a).sort(), kb = Object.keys(b).sort();
        return ka.length === kb.length && ka.every(function (k, i) { return k === kb[i] && a[k] === b[k]; });
    }
    // Every name of a but the one at address is b's, and the other way.
    function othersKept(a, b, address) {
        return Object.keys(b).every(function (k) { return +k === address || a[k] === b[k]; })
            && Object.keys(a).every(function (k) { return +k === address || a[k] === b[k]; });
    }
    async function noteIs(text, what) {
        await B.waitFor(function () {
            var d = dlg(), el = dialogEl(), n = el && q(".mk-note", el);
            return d && n && d.NoteTextText === text && d.NoteTextVisible === true && shown(n) && n.textContent === text;
        }, 8000, what);
    }
    // Export pressed: the file the box offers, read once, and the note.
    async function exportNow(what) {
        var before = offers.length;
        await pressCall(foot(dialogEl())[0], "ExportButton_Click", "Export " + what);
        await B.waitFor(function () { return offers.length > before; }, 8000, "the file Export offers " + what);
        check(offers.length === before + 1, "Export " + what + " offered " + (offers.length - before) + " files");
        var o = offers[offers.length - 1];
        var r = await plainFetch(o.url, { credentials: "same-origin", cache: "no-store" });
        check(r.status === 200, "the file Export offers " + what + " answered " + r.status);
        var text = await r.text(), file = JSON.parse(text), m = vmOf(dlg());
        check(file && file.padforgeKeyLights === 1 && typeof file.product === "string" && file.product.length > 0
            && file.device === m.DeviceName && typeof file.names === "string",
            "the file Export offers " + what + " is not PadForge's Map Key Lights file for the device");
        check(typeof o.name === "string" && /-key-lights\.json$/.test(o.name) && o.name.indexOf(" ") < 0,
            "the file Export offers " + what + " is not named for the device");
        var names = parseNames(file.names), n = Object.keys(names).length;
        await noteIs(count(EXPORTED, n), "the note after Export " + what);
        return { text: text, names: names, count: n };
    }
    // Import pressed, answered with a file of text: the post marked for the
    // open dialog, its token in ImportButton_Click, and the note.
    async function importNow(name, text, note, what) {
        var before = posts.length;
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownInputClick.apply(this, arguments);
            HTMLInputElement.prototype.click = ownInputClick;
            var dt = new DataTransfer(), input = this;
            dt.items.add(new File([text], name, { type: "application/json" }));
            input.files = dt.files;
            setTimeout(function () { input.dispatchEvent(new Event("change")); }, 0);
        };
        var d = dlg(), heard = B.asks(["ImportButton_Click"]);
        try {
            await press(foot(dialogEl())[1], FOOT[1]);
            await B.waitFor(function () { return heard.got.length > 0; }, 8000, "Import's call for " + what);
            await noteIs(note, "the note after importing " + what);
        } finally {
            heard.stop();
            HTMLInputElement.prototype.click = ownInputClick;
        }
        check(heard.got.length === 1 && heard.got[0].id === d.$id && heard.got[0].arg && typeof heard.got[0].arg.token === "string",
            "Import of " + what + " sent " + heard.got.length + " calls, or one with no token");
        check(posts.length === before + 1 && posts[before].open === true && posts[before].status === 200,
            "Import of " + what + " made " + (posts.length - before) + " posts, or one not marked for the dialog");
    }

    // The stand-in's row picked and Map Key Lights pressed. With other,
    // another row is picked first, whose card shows no Map Key Lights.
    async function open(vm, row, other) {
        if (other) {
            var o = list(vm.Devices).filter(function (r) {
                return r && r !== row && r.IsOnline === true && r.ShowMapKeyLights !== true && rowElOf(r);
            })[0];
            if (o) {
                await press(rowElOf(o).querySelector(".dv-namecell") || rowElOf(o), "another row");
                await B.waitFor(function () { return vm.SelectedDevice === o && vm.PickedCount === 1; }, 8000, "the other row's pick");
                await B.sleep(500);
                check(!tool(), "Map Key Lights shows on a row whose lighting knows no key lights");
                out.notes.push("another row's card shows no Map Key Lights");
            } else {
                out.notes.push("no other online row to compare with");
            }
        }
        if (vm.SelectedDevice !== row || vm.PickedCount !== 1) {
            await press(rowElOf(row).querySelector(".dv-namecell") || rowElOf(row), "the stand-in's row");
            await B.waitFor(function () { return vm.SelectedDevice === row && vm.PickedCount === 1; }, 8000, "the stand-in's pick");
        }
        await B.waitFor(function () { return vm.ShowDeviceTools === true && row.ShowMapKeyLights === true && tool(); }, 8000, "Map Key Lights");
        // The card is made again as the pick's members arrive, so the
        // button is read again once it has settled.
        await B.sleep(600);
        var b = await B.waitFor(tool, 4000, "Map Key Lights after the card settled");
        check(!b.title, "Map Key Lights carries a tooltip PadForge's button has not");
        var heard = B.asks(["MapKeyLights_Click"]);
        try {
            await press(b, TOOL);
            await B.waitFor(function () { return dlg() && dialogEl(); }, 8000, "the Map Key Lights dialog");
        } finally {
            heard.stop();
        }
        check(heard.got.length === 1 && heard.got[0].id === vm.$id, "Map Key Lights sent " + heard.got.length + " calls");
        // The picture is drawn on the next frame.
        await B.waitFor(function () {
            var p = picOf(dlg()), el = dialogEl();
            return p && el && list(p.Lights).length > 0 && pageLights(el).length === list(p.Lights).length;
        }, 8000, "the key picture");
        return dialogEl();
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 300000);
        check(new KeyboardEvent("keydown", { keyCode: 65 }).keyCode === 65, "this browser's KeyboardEvent takes no key code");
        await B.waitFor(function () { var d = devices(); return d && Array.isArray(d.Devices); }, 20000, "the graph");
        check(!dlg(), "the run starts with Map Key Lights open");
        location.hash = "#/devices";
        var vm = devices();
        var row = await B.waitFor(function () {
            return list(vm.Devices).filter(function (r) {
                return r && r.IsOnline === true && r.VendorId === VID && r.ProductId === PID && rowElOf(r);
            })[0];
        }, 20000, "the stand-in's row drawn");
        watch();

        // -- The dialog as it opens --
        B.step("open");
        var el = await open(vm, row, true), d = dlg(), m = vmOf(d), p = picOf(d);
        check(m && p, "the dialog holds no view model or no picture");
        var named = +m.ProgressFirst, all = +m.ProgressSecond;
        check(all > 1 && named === all && m.Progress === fill(PROGRESS, named, all),
            "the stand-in's key lights are not all named, or the count is not PadForge's: " + named + " of " + all);
        check(Math.abs(el.getBoundingClientRect().width - 820) < 0.5, "the dialog is " + el.getBoundingClientRect().width + " wide, not 820");
        check(d.Title === TITLE && words(el, ".pr-dlg-title") === TITLE, "the dialog is not titled " + TITLE);
        check(words(el, ".pr-dlg-subtitle") === INTRO, "the line under the title is not PadForge's");
        check(words(el, ".mk-device-label") === LABEL, "the device's label is not PadForge's");
        var nameEl = q(".mk-device-name", el);
        check(typeof m.DeviceName === "string" && m.DeviceName.length > 0 && nameEl.textContent === m.DeviceName, "the device's name is not the box's");
        check(getComputedStyle(nameEl).fontWeight === "600", "the device's name is not in SemiBold");
        var runs = qa(".mk-progress > span", el), parts = [m.ProgressLead, m.ProgressFirst, m.ProgressMiddle, m.ProgressSecond, m.ProgressTail];
        check(runs.length === 5 && runs.every(function (r, i) { return r.textContent === (parts[i] || ""); })
            && runs.map(function (r) { return r.textContent; }).join("") === m.Progress, "the count's runs are not the box's");
        check(runs[1].classList.contains("mk-figure") && runs[3].classList.contains("mk-figure")
            && [runs[1], runs[3]].every(function (r) { return /tabular-nums/.test(getComputedStyle(r).fontVariantNumeric); })
            && [runs[0], runs[2], runs[4]].every(function (r) { return !/tabular-nums/.test(getComputedStyle(r).fontVariantNumeric); }),
            "the count's two numbers alone are not in tabular figures");
        check(q(".mk-progress", el).getBoundingClientRect().left - q(".mk-device", el).getBoundingClientRect().right >= 15.5,
            "the count stands less than 16 from the device");
        var lights = list(p.Lights), pl = pageLights(el);
        check(pl.length === lights.length && pl.every(function (x, i) { return legendOf(x) === (lights[i].Legend || ""); }),
            "the picture's lights or legends are not the box's");
        check(boxLit(p).length === 0 && pageLit(el).length === 0, "a light is lit before Start");
        var boxEl = q(".mk-picture-box", el), bs = getComputedStyle(boxEl);
        check(bs.paddingTop === "14px" && bs.borderTopLeftRadius === "8px" && bs.marginTop === "12px" && bs.borderTopWidth === "1px"
            && boxEl.contains(q(".key-lights", el)), "the picture's box is not 14 in with corners of 8, 12 under the device and an edge of 1");
        var st = steps(el);
        check(st.length === 5 && st.every(function (b, i) { return b.textContent === STEPS[i]; }), "the steps are not Start, Back, Skip, Forget and Stop");
        check(st[0].classList.contains("ember-primary") && st[0].disabled === false && st.slice(1).every(function (b) { return b.disabled; }),
            "Start is not the one step on before the listening");
        check(st[2].title === SKIP_TIP && st[3].title === FORGET_TIP && !st[0].title && !st[1].title && !st[4].title,
            "the steps' tooltips are not PadForge's");
        var gap = st[1].getBoundingClientRect().left - st[0].getBoundingClientRect().right;
        check(gap > 9.5 && gap < 10.5, "the steps stand " + gap + " apart, not 10");
        check(m.CanLearn === true && m.IsListening === false && m.Status === READY && words(el, ".mk-status") === READY
            && !q(".mk-status", el).classList.contains("listening"), "the line on what to do now is not PadForge's Ready words");
        check(d.NoteTextVisible === false && !shown(q(".mk-note", el)), "the note shows before an export");
        var f = foot(el), footEl = q(".pr-dlg-foot", el);
        check(f.length === 4 && f.every(function (b, i) { return b.textContent === FOOT[i]; }), "the foot is not Export, Import, Forget All and Close");
        check(f[2].title === FORGET_ALL_TIP && f[2].classList.contains("danger") && !f[0].title && !f[1].title && !f[3].title,
            "Forget All is not tipped in the danger ink, or another foot button is tipped");
        check(Math.abs(footEl.getBoundingClientRect().right - parseFloat(getComputedStyle(footEl).paddingRight) - f[3].getBoundingClientRect().right) < 1,
            "Close does not stand at the foot's end");
        var fr = await B.fresh();
        check(fr.get(vm.$id, "MapKeyLightsDialog") && fr.get(m.$id, "IsListening") === false && fr.get(m.$id, "CanLearn") === true
            && fr.get(m.$id, "Status") === READY && fr.get(m.$id, "Progress") === m.Progress && fr.get(d.$id, "Title") === TITLE
            && fr.get(m.$id, "DeviceName") === m.DeviceName, "the box's dialog differs on a fresh connection");
        out.records.push({ line: 2787, check: "picking a keyboard's row whose lighting knows its key lights shows the Settings card with "
            + "Map Key Lights, a DeviceButton with no tooltip, while the row's ShowMapKeyLights and the view model's ShowDeviceTools hold, "
            + "and another row's card shows none. Its click sends MapKeyLights_Click, the box holds the dialog as the Devices view model's "
            + "MapKeyLightsDialog and the page shows it, read on a fresh connection" });
        out.records.push({ line: 8, file: DLG, check: "the dialog stands 820 wide" });
        out.records.push({ line: 9, file: DLG, check: "the dialog is titled Map Key Lights, the box's Title, read on a fresh connection" });
        out.records.push({ line: 10, file: DLG, check: "the line under the title reads PadForge's words" });
        out.records.push({ line: 43, file: DLG, check: "the device's label reads PadForge's words" });
        out.records.push({ line: 45, file: DLG, check: "the device's name is the view model's DeviceName in SemiBold, read on a fresh connection" });
        out.records.push({ line: 54, file: DLG, check: "the picture stands in a box 14 in, with corners of 8 and an edge of 1, 12 under the "
            + "device's line" });

        // -- Export before any name --
        B.step("export");
        var base = await exportNow("before any name");
        out.notes.push("names learned for the model before the run: " + base.count);

        // -- Start, Skip, Back and a repeat --
        B.step("start");
        await pressStep(0, "StartButton_Click");
        var s0 = await litWhen(null, "Start to light a key light");
        check(s0.name !== null, "Start lit a light the line calls unnamed, where every key light has a name");
        check(document.activeElement === el, "Start did not put the keys on the window");
        fr = await B.fresh();
        var paints = list(fr.obj(p.$id).Paints);
        check(fr.get(m.$id, "IsListening") === true && fr.get(m.$id, "Status") === m.Status
            && paints.filter(function (x) { return x && x.Own === WHITE; }).length === 1 && paints[s0.index].Own === WHITE,
            "the box's dialog differs after Start on a fresh connection");
        out.notes.push("the line's name for the lit light and its legend in the picture agree: " + (s0.name === s0.legend));
        await pressStep(2, "SkipButton_Click");
        var s1 = await litWhen(function (s) { return s.address !== s0.address; }, "Skip to light the next key light");
        await pressStep(1, "BackButton_Click");
        var s2 = await litWhen(function (s) { return s.address === s0.address; }, "Back to light the key light before");
        check(s2.index === s0.index && s2.name === s0.name, "Back lit another light than Start");
        var was = vmOf(dlg()).Status;
        key("keydown", KEY_B, { repeat: true });
        await B.sleep(1200);
        key("keyup", KEY_B);
        await B.sleep(300);
        check(listening() && vmOf(dlg()).Status === was, "a key held down named the lit light");
        out.records.push({ line: 57, file: DLG, check: "the key picture shows the box's lights with their legends and none lit before Start. "
            + "Start lights one key light white, picked, with black text, on the box and on the page, read on a fresh connection" });
        out.records.push({ line: 62, file: DLG, check: "Start, the primary button, is on while CanLearn holds and sends StartButton_Click, which "
            + "lights the first key light, one the device names, and puts the keys on the window" });
        out.records.push({ line: 65, file: DLG, check: "Back is on while the dialog listens and lights the key light before the one lit" });
        out.records.push({ line: 67, file: DLG, check: "Skip is tipped with PadForge's tooltip, on while the dialog listens, and lights the next "
            + "key light" });

        // -- Keys that name the light --
        B.step("keys");
        var k1 = s2.name === "A" ? KEY_B : KEY_A;
        await stroke(k1);
        await stopped("the key " + k1[0] + " to name the light and end the listening");
        var e1 = await exportNow("after " + k1[0]);
        check(e1.names[s0.address] === k1[3] && othersKept(e1.names, base.names, s0.address),
            k1[0] + " did not name light " + s0.address + " alone");
        await pressStep(0, "StartButton_Click");
        var s3 = await litWhen(function (s) { return s.address === s0.address; }, "Start to light the named light again");
        check(s3.name !== s2.name, "the light's name did not change with " + k1[0]);
        await stroke(ESC);
        await stopped("Escape to name the light and end the listening");
        check(dlg() === d && dialogEl() === el, "Escape closed the dialog while it listened");
        var e2 = await exportNow("after Escape");
        check(e2.names[s0.address] === ESC[3] && othersKept(e2.names, base.names, s0.address), "Escape did not name light " + s0.address);

        // -- Forget, AltGr, Print Screen, Ctrl+Tab, Alt+Tab --
        // The light is named the first key again, which is not its own name,
        // so Forget shows a change: the first key light can be the key
        // Escape names.
        B.step("forget");
        await pressStep(0, "StartButton_Click");
        await litWhen(function (s) { return s.address === s0.address; }, "Start before the light is named again");
        await stroke(k1);
        await stopped("the key " + k1[0] + " to name the light again");
        await pressStep(0, "StartButton_Click");
        var s4 = await litWhen(function (s) { return s.address === s0.address && s.name === s3.name; }, "Start before Forget");
        await pressStep(3, "ForgetButton_Click");
        var s5 = await litWhen(function (s) { return s.address === s0.address && s.name !== s4.name; }, "Forget to give the light its earlier name");
        if (!(s0.address in base.names)) check(s5.name === s2.name, "Forget did not bring back the device's own name");
        out.records.push({ line: 70, file: DLG, check: "Forget is tipped with PadForge's tooltip, on while the dialog listens, and removes the "
            + "learned name: the light reads the device's own name again and the dialog still listens" });
        B.step("AltGr");
        key("keydown", CTRL, { ctrlKey: true, location: 1 });
        key("keydown", ALTGR, { ctrlKey: true, altKey: true, location: 2 });
        await B.sleep(30);
        key("keyup", ALTGR, { ctrlKey: true, location: 2 });
        key("keyup", CTRL, { location: 1 });
        await stopped("AltGr to name the light");
        var e3 = await exportNow("after AltGr");
        check(e3.names[s0.address] === ALTGR[3], "AltGr named light " + s0.address + " " + e3.names[s0.address] + ", not E6");
        B.step("Print Screen");
        await pressStep(0, "StartButton_Click");
        await litWhen(function (s) { return s.address === s0.address; }, "Start before Print Screen");
        key("keydown", PRINT);
        await B.sleep(600);
        check(listening(), "Print Screen's press named the light");
        key("keyup", PRINT);
        await stopped("Print Screen's release to name the light");
        var e4 = await exportNow("after Print Screen");
        check(e4.names[s0.address] === PRINT[3], "Print Screen named light " + s0.address + " " + e4.names[s0.address] + ", not 46");
        B.step("Ctrl+Tab");
        await pressStep(0, "StartButton_Click");
        await litWhen(function (s) { return s.address === s0.address; }, "Start before Ctrl+Tab");
        key("keydown", TAB, { ctrlKey: true });
        await stopped("Ctrl+Tab to end the listening");
        key("keyup", TAB, { ctrlKey: true });
        var e5 = await exportNow("after Ctrl+Tab");
        check(sameNames(e5.names, e4.names), "Ctrl+Tab named a light");
        // Alt+Tab leaves the page, which then hears no key let go. The box
        // forgets the Alt that waits, so the next key names the light.
        B.step("Alt+Tab");
        await pressStep(0, "StartButton_Click");
        await litWhen(function (s) { return s.address === s0.address; }, "Start before Alt+Tab");
        key("keydown", ALT, { altKey: true, location: 1 });
        var left = B.asks(["Deactivated"]);
        try {
            window.dispatchEvent(new Event("blur"));
        } finally {
            left.stop();
        }
        check(left.got.length === 1 && left.got[0].id === d.$id, "a page that was left told the box so " + left.got.length + " times");
        await stroke(k1);
        await stopped("the key " + k1[0] + " to name the light after Alt+Tab");
        var e8 = await exportNow("after Alt+Tab");
        check(e8.names[s0.address] === k1[3], k1[0] + " after Alt+Tab named light " + s0.address + " " + e8.names[s0.address] + ", not " + k1[3]);
        out.records.push({ line: 1, file: DLG, check: "while the dialog listens every key names the lit light: A, then Escape, which leaves the "
            + "dialog open, the Right Alt of AltGr with its Left Ctrl dropped, and Print Screen on its release, each read in the export after "
            + "it. A key held down names nothing, Ctrl+Tab ends the listening without a name, and an Alt that is down as the page is left "
            + "names nothing" });

        // -- A click on a light, and Stop --
        // The picture holds its lights in the order of their keys, so a name
        // moves a light and those after it. The place of the one to click is
        // read anew.
        B.step("a click on a light");
        await pressStep(0, "StartButton_Click");
        await litWhen(function (s) { return s.address === s0.address; }, "Start before the click");
        await pressStep(2, "SkipButton_Click");
        var s9 = await litWhen(function (s) { return s.address === s1.address; }, "Skip before the click");
        await pressStep(4, "StopButton_Click");
        await stopped("Stop before the click");
        await press(pageLights(dialogEl())[s9.index], "light " + s9.address);
        var s6 = await litWhen(function (s) { return s.address === s9.address; }, "the click to light that key light");
        check(s6.index === s9.index, "the click lit another light");
        await pressStep(4, "StopButton_Click");
        await stopped("Stop to end the listening");
        fr = await B.fresh();
        paints = list(fr.obj(p.$id).Paints);
        check(fr.get(m.$id, "IsListening") === false && fr.get(m.$id, "Status") === READY
            && paints.every(function (x) { return !x || x.Own === null || x.Own === undefined; }) && fr.get(m.$id, "Progress") === m.Progress,
            "the box's dialog differs after Stop on a fresh connection");
        check(m.Progress === fill(PROGRESS, all, all), "the count moved from every key named");
        out.records.push({ line: 57, file: DLG, check: "a click on a key light in the picture sends its Click, which lights that light" });
        out.records.push({ line: 73, file: DLG, check: "Stop is on while the dialog listens and ends it: no light lit, read on a fresh connection" });
        out.records.push({ line: 82, file: DLG, check: "the line on what to do now reads PadForge's Ready words, and while the dialog listens the "
            + "lit light's number and name in PadForge's words in ember, read on a fresh connection" });
        out.records.push({ line: 48, file: DLG, check: "the count is the view model's Progress in its five runs, its two numbers in tabular "
            + "figures 16 from the device, and every key light named stays so through the run, read on a fresh connection" });

        // -- Forget All and Import --
        B.step("forget all and import");
        await pressCall(foot(dialogEl())[2], "ForgetAllButton_Click", FOOT[2]);
        var e6 = await exportNow("after Forget All");
        check(e6.count === 0, "Forget All left " + e6.count + " names");
        await importNow("names.json", base.text, count(IMPORTED, base.count), "the first export");
        var e7 = await exportNow("after the import");
        check(sameNames(e7.names, base.names), "the import did not put back the first export's names");
        await importNow("empty.json", "{}", NOT_A_FILE, "a file with no model");
        out.records.push({ line: 21, file: DLG, check: "Export sends ExportButton_Click, the box offers PadForge's Map Key Lights file of the "
            + "model's names, named for the device, and the note reads PadForge's count" });
        out.records.push({ line: 23, file: DLG, check: "Import posts the file chosen to the box marked for the open dialog and sends "
            + "ImportButton_Click with its token: the first export's names come back with PadForge's count, and a file with no model reads "
            + "PadForge's words for it" });
        out.records.push({ line: 25, file: DLG, check: "Forget All is tipped with PadForge's tooltip in the danger ink and removes every name "
            + "learned for the model, read in the export after it" });
        out.records.push({ line: 97, file: DLG, check: "the note shows only after an export or an import, with PadForge's words" });

        // -- Refused, Close and Escape --
        B.step("close");
        var eng = engine(), refused = false;
        if (eng && eng.EnableTwitchChat === false) {
            M.set(eng, "EnableTwitchChat", true);
            await B.sleep(1500);
            check(engine().EnableTwitchChat === false && (await B.fresh()).get(eng.$id, "EnableTwitchChat") === false,
                "the box took a set outside the open dialog");
            refused = true;
        } else {
            out.notes.push("no Twitch Chat switch at false to try a set with");
        }
        await pressCall(foot(dialogEl())[3], "Cancel", FOOT[3]);
        await B.waitFor(function () { return !dlg() && !dialogEl(); }, 8000, "Close to close the dialog");
        check((await B.fresh()).get(vm.$id, "MapKeyLightsDialog") == null, "a fresh connection still reads the dialog after Close");
        check(document.activeElement && document.activeElement.textContent === TOOL, "the focus did not go back to Map Key Lights");
        el = await open(vm, row, false);
        check(await B.press(el, "Escape", "the dialog"), "Escape went past the dialog");
        await B.waitFor(function () { return !dlg() && !dialogEl(); }, 8000, "Escape to close the dialog");
        check((await B.fresh()).get(vm.$id, "MapKeyLightsDialog") == null, "a fresh connection still reads the dialog after Escape");
        out.records.push({ line: 28, file: DLG, check: "Close stands at the foot's end and sends Cancel, which closes the dialog, and the "
            + "Devices view model holds none, read on a fresh connection, and the focus goes back to Map Key Lights. Escape closes it too "
            + "while it does not listen" + (refused ? ". While it is open the box refuses a set outside it, read on a fresh connection" : "") });
        out.ok = true;
    } catch (err) {
        out.ok = false;
        out.error = String(err && err.message || err);
    } finally {
        try {
            unwatch();
            if (dlg()) {
                if (listening()) M.invoke(dlg(), "StopButton_Click");
                await B.sleep(300);
                M.invoke(dlg(), "Cancel");
                await B.waitFor(function () { return !dlg(); }, 8000, "the dialog to close in the clean-up");
            }
            location.hash = startHash;
        } catch (err2) {
            out.ok = false;
            out.error = (out.error ? out.error + ", and " : "") + "clean-up: " + String(err2 && err2.message || err2);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
