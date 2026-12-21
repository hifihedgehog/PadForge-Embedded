// Checks the Settings page's Hardware Support card (Views/SettingsPage.xaml
// 1120-1308, pages/settings.js) on a box: its title, which has no tooltip,
// its Reset All and its Read Bliss-Box Adapters row (1191-1206).
//
// The first part only reads the card against the box's Settings view
// model. With "writes": true in --set the run turns the switch on and reads
// BlissBoxStatus, which with no port found holds PadForge's words that none
// was (InputService.BlissBox.cs 53-67). With "port": true as well, a test
// port is plugged in, so the status stays empty, and the run opens the
// Devices page, picks the port's row and reads its Bliss-Box line, which
// PadForge writes from the port's info report once the port's channel
// opens, while the Devices page is the one shown (InputService.BlissBox.cs
// 79-106, InputService.cs 3370-3378). With "raw": true too, the port holds
// two buttons and two axes away from rest, and the run reads which raw
// slots they land on. "late": true waits for a port plugged in after the
// switch. "gamepad": true with no writes notes the slots a held port lights
// through SDL's mapping with the switch off. Back on Settings, the row's reset,
// then the card's Reset All, each put the switch
// back off. The clean-up puts back the card's settings, the group and the
// pick the box held at the start, and reads them on a fresh connection.
// The notes give values, counts and PadForge's words only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/SettingsPage.xaml");

    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        Hardware: "Hardware Support",                                      // 1155
        BlissBox: "Read Bliss-Box Adapters",                               // 1033
        None: "No Bliss-Box port found.",                                  // 1035
        NoController: "no controller",                                     // 1036
        LineFormat: "Bliss-Box port {0} \u00B7 {1} \u00B7 firmware {2}",   // 1582
        ResetAll: "Reset All",                                             // 2400
        ResetSection: "Reset {0}"                                          // 2087
    };
    // The card's settings in the card's order (SettingResetCommands.cs 33),
    // put back in the clean-up.
    var KEPT = ["FlydigiEnhancedProtocol", "GKeysEnabled", "AnalogKeyboardsEnabled", "BlissBoxEnabled",
        "HandheldButtonsEnabled", "KeyboardScreensEnabled", "NovintFalconEnabled"];
    // The group buttons in their order, Drivers left out (pages/settings.js).
    var GROUPS = ["General", "Input", "Hardware", "Data"];
    // A Bliss-Box port's IDs (BlissBoxProtocol.cs), player 1's product.
    var VENDOR = 0x16D0, PRODUCT = 0x0D04;

    var start = null, g0 = null, q0 = null, pick0 = null, picked = false, ownSet = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return typeof v === "string" ? JSON.stringify(v) : String(v); }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function devices() { var r = M.root(); return r && r.Devices; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function panel(key) { return qa(".st-groups > section.st-group")[GROUPS.indexOf(key)]; }
    function button(key) { return qa(".st-group-list .st-group-button")[GROUPS.indexOf(key)]; }
    function card() { return q('.st-card[data-card="' + W.Hardware + '"]'); }
    function switchOf() { var i = q('input[type="checkbox"][aria-label="' + W.BlissBox + '"]'); return i && i.closest("label"); }
    function item() { var s = switchOf(); return s && s.closest(".st-item"); }
    function status() { var it = item(); return it && q(".st-row-status", it); }
    function resetOf() { return q('button[data-setting-label="' + W.BlissBox + '"]'); }
    function resetAll() { var c = card(); return c && q(".st-card-head .reset-all", c); }
    function format(f, a) { return f.replace(/\{(\d)\}/g, function (_, n) { return String(a[+n]); }); }

    // The box's value of a member after a write: the page's model first,
    // then a fresh connection.
    async function boxReads(prop, want, what) {
        await B.waitFor(function () { return vm()[prop] === want; }, 8000, prop + " " + text(want) + " on the page's model " + what);
        var f = await B.fresh();
        var got = f.get(vm().$id, prop);
        if (got !== want) throw new Error("a fresh connection reads " + prop + " " + text(got) + ", not " + text(want) + ", " + what);
        return f;
    }

    // The status line against BlissBoxStatus: its words, shown while it has
    // words, polite, in the wait color's class and before the reset.
    function statusMatches() {
        var st = status(), words = typeof vm().BlissBoxStatus === "string" ? vm().BlissBoxStatus : "";
        if (!st) throw new Error("the row has no status line");
        if (st.getAttribute("aria-live") !== "polite" || !st.classList.contains("st-wait")) throw new Error("the status line is not the polite wait-colored RowStatus");
        if (st.textContent !== words) throw new Error("the status line reads " + text(st.textContent) + " while BlissBoxStatus is " + text(words));
        if (st.hidden !== !words) throw new Error("the status line is " + (st.hidden ? "hidden" : "shown") + " while BlissBoxStatus is " + text(words));
        return words;
    }

    async function pressSwitch(want) {
        B.step("the switch " + (want ? "on" : "off"));
        if (vm().BlissBoxEnabled === want) throw new Error("BlissBoxEnabled is already " + want);
        B.click(switchOf(), W.BlissBox + "'s switch");
        await boxReads("BlissBoxEnabled", want, "after the switch");
        if (q("input", switchOf()).checked !== want) throw new Error("the switch does not show " + want);
    }

    async function statusReads(want, what) {
        await B.waitFor(function () { return vm().BlissBoxStatus === want; }, 10000, "BlissBoxStatus " + text(want) + " " + what);
        await B.sleep(100);
        statusMatches();
    }

    // With "raw": true the test port holds HID buttons 1 and 17 down, X at
    // its top, Dial at its bottom and the other six axes at center.
    // PadForge names a port's objects by their raw index (BlissBoxRuntime.cs
    // 665-700) from tables that count buttons from 0, put X on axis 0, the
    // triggers on Z and Rz, axes 2 and 5, and Dial on axis 7
    // (BlissBoxControllers.cs 330-340 and 411-415). So on the box button 1
    // has to read on raw button 0, button 17 on 16, X on the first axis,
    // Dial on the eighth and the six between at center. The Devices page
    // shows the port, which is when PadForge fills the raw lists.
    async function rawOrder(dv) {
        B.step("the port's raw order");
        var seen = null;
        var got = await B.waitFor(function () {
            var b = list(dv.RawButtons), a = list(dv.RawAxes);
            seen = {
                held: b.filter(function (x) { return x && x.IsPressed === true; }).map(function (x) { return x.Index; }),
                axes: a.map(function (x) { return [x && x.Index, x && x.RawValue]; }),
                buttons: b.length
            };
            return seen.held.length === 2 && a.length ? seen : null;
        }, 10000, "two held buttons on the port's raw list").catch(function (e) {
            throw new Error(e.message + ", read " + JSON.stringify(seen));
        });
        var vals = got.axes.map(function (p) { return p[1]; });
        var top = vals.indexOf(Math.max.apply(null, vals)), bottom = vals.indexOf(Math.min.apply(null, vals));
        var said = "held buttons " + got.held.join(" and ") + " of " + got.buttons + ", " + got.axes.length + " axes at slots "
            + got.axes.map(function (p) { return p[0]; }).join(" ") + " reading " + vals.join(" ") + ", top at slot " + got.axes[top][0] + " and bottom at slot " + got.axes[bottom][0];
        out.notes.push("the port's raw lists read " + said);
        if (got.held[0] !== 0 || got.held[1] !== 16) throw new Error("HID buttons 1 and 17 read as " + said);
        if (got.axes.length !== 8) throw new Error("the port's axes read as " + said);
        if (vals[0] !== 65535 || vals[7] !== 0) throw new Error("X and Dial read as " + said);
        var off = [1, 2, 3, 4, 5, 6].filter(function (i) { return Math.abs(vals[i] - 32768) > 512; });
        if (off.length) throw new Error("axes " + off.join(" and ") + " read away from center, as " + said);
    }

    try {
        B.deadline(args.port ? 120000 : 80000);
        location.hash = "#/settings";
        var s = await B.waitFor(function () { return vm(); }, 20000, "Main.Settings");
        await B.waitFor(function () { return card(); }, 8000, "the Hardware Support card");
        if (typeof s.BlissBoxEnabled !== "boolean") throw new Error("BlissBoxEnabled is not a bool on the box");
        g0 = s.SelectedSettingsGroup;
        q0 = s.SettingsSearchText;
        if (q0) throw new Error("the box holds search words, so a row may be filtered out");

        // -- The card, read only --
        var c = card(), title = q(".st-card-title", c), ra = resetAll();
        if (c.hasAttribute("data-terms")) throw new Error("the card carries Terms");
        if (!title || title.textContent !== W.Hardware || title.hasAttribute("title")) throw new Error("the card's title is not Hardware Support with no tooltip");
        if (!ra || ra.textContent !== W.ResetAll || ra.title !== format(W.ResetSection, [W.Hardware])) throw new Error("Reset All does not read Reset All, tipped Reset Hardware Support");
        var label = q(".st-label", item());
        if (!label || label.textContent !== W.BlissBox) throw new Error("the row's label is not Read Bliss-Box Adapters");
        if (!switchOf().title || switchOf().title.indexOf("Talks to Bliss-Box adapters") !== 0) throw new Error("the switch has not PadForge's tooltip");
        if (q("input", switchOf()).checked !== s.BlissBoxEnabled) throw new Error("the switch does not show BlissBoxEnabled");
        if (!resetOf()) throw new Error("the row has no reset");
        var words0 = statusMatches();
        out.notes.push("read only: the card's title and Reset All, the row's label, switch and status match the box, with BlissBoxEnabled "
            + s.BlissBoxEnabled + ", status " + text(words0) + ", the Hardware panel is " + (panel("Hardware").hidden ? "hidden" : "shown"));

        // With "gamepad": true and the switch off, the held-button port is
        // read through SDL's mapping, and the run notes which slots light.
        if (args.gamepad && !args.writes) {
            if (s.BlissBoxEnabled) throw new Error("the switch is on, so the port reads raw");
            location.hash = "#/devices";
            var dg = await B.waitFor(function () { return devices(); }, 20000, "Root.Devices");
            await B.waitFor(function () { return shows(document.getElementById("page-devices")); }, 8000, "the Devices page");
            var gp0 = dg.SelectedDevice || null;
            var gr = list(dg.Devices).filter(function (r) { return r && r.IsOnline === true && r.VendorId === VENDOR && r.ProductId === PRODUCT; });
            if (gr.length !== 1) throw new Error(gr.length + " online rows of a player 1 port");
            M.invoke(dg, "SetPicked", [gr[0]]);
            try {
                var gs = null;
                await B.waitFor(function () {
                    var b = list(dg.RawButtons), a = list(dg.RawAxes);
                    gs = { held: b.filter(function (x) { return x && x.IsPressed === true; }).map(function (x) { return x.Index; }),
                        axes: a.map(function (x) { return x && x.RawValue; }), buttons: b.length };
                    return gs.held.length && a.length ? gs : null;
                }, 10000, "a held button on the port's list");
                out.notes.push("through SDL's mapping the port's lists read held buttons " + gs.held.join(" and ") + " of " + gs.buttons
                    + ", axes " + gs.axes.join(" "));
            } finally {
                M.invoke(dg, "SetPicked", gp0 ? [gp0] : []);
                await B.waitFor(function () { return (dg.SelectedDevice || null) === gp0; }, 8000, "the pick put back");
            }
            location.hash = "#/settings";
        }

        if (args.writes) {
            start = {};
            KEPT.forEach(function (k) { start[k] = s[k]; });
            ownSet = M.set;
            if (s.BlissBoxEnabled) throw new Error("the switch is on at the start, and the run starts it off");
            if (panel("Hardware").hidden) {
                B.click(button("Hardware"), "Hardware's button");
                await boxReads("SelectedSettingsGroup", "Hardware", "after Hardware's button");
            }
            if (!shows(switchOf())) throw new Error("the switch does not show under the Hardware group");

            await pressSwitch(true);
            if (!args.port) {
                await statusReads(W.None, "with the switch on and no port");
                out.records.push({ line: 1193, check: "Read Bliss-Box Adapters' switch sets BlissBoxEnabled false to true, read on a fresh connection, "
                    + "and with no port plugged in the status line before it reads " + text(W.None) + " in the wait color, as BlissBoxStatus does" });
            } else {
                // A port is listed, so the status stays empty. The port's row
                // shows its line once the channel opens and its info reads.
                // With "late": true the port is plugged in after the switch
                // went on, so it opens raw and never through SDL's mapping.
                if (args.late) {
                    await B.waitFor(function () { return vm().BlissBoxStatus === W.None; }, 15000, "the none-found words before the late port");
                    await B.waitFor(function () { return vm().BlissBoxStatus === ""; }, 60000, "the late port");
                }
                await B.sleep(3000);
                await statusReads("", "with the switch on and a port plugged in");
                location.hash = "#/devices";
                var dv = await B.waitFor(function () { return devices(); }, 20000, "Root.Devices");
                await B.waitFor(function () { return shows(document.getElementById("page-devices")); }, 8000, "the Devices page");
                pick0 = dv.SelectedDevice || null;
                var rows = list(dv.Devices).filter(function (r) { return r && r.IsOnline === true && r.VendorId === VENDOR && r.ProductId === PRODUCT; });
                if (rows.length !== 1) throw new Error(rows.length + " online rows of a player 1 port");
                var port = rows[0];
                M.invoke(dv, "SetPicked", [port]);
                picked = true;
                await B.waitFor(function () { return dv.SelectedDevice === port; }, 8000, "the port's pick");
                var seen = null;
                var line = await B.waitFor(function () {
                    var l = seen = port.BlissBoxLine;
                    return typeof l === "string" && l.indexOf(" \u00B7 firmware ") > 0 ? l : null;
                }, 20000, "the port's Bliss-Box line with its firmware").catch(function (e) {
                    throw new Error(e.message + ", the line read " + text(seen));
                });
                var head = "Bliss-Box port 1 \u00B7 ", tail = " \u00B7 firmware 4.86";
                if (line.indexOf(head) !== 0 || line.slice(-tail.length) !== tail) throw new Error("the port's line reads " + text(line));
                var name = line.slice(head.length, line.length - tail.length);
                if (name === W.NoController) throw new Error("the port's line names no controller");
                // The line as the page draws it under the device's card
                // (pages/devices.js NOTICES, DevicesPage.xaml 1080-1081), and
                // the tools row, which holds Player Number alone while
                // ShowBlissBoxPlayer is true and the port's controller takes
                // no screen and no pak (DevicesPage.xaml 2790-2809).
                var drawn = await B.waitFor(function () {
                    return qa("#page-devices .dv-notice").filter(function (el) { return shows(el) && el.textContent === line; })[0] || null;
                }, 8000, "the port's line drawn under its card");
                var tools = qa("#page-devices .dv-tools .dv-device-button").filter(shows).map(function (b) { return b.textContent; });
                var player = "Player Number" + String.fromCharCode(0x2026);
                if (port.ShowBlissBoxPlayer !== true || port.ShowDreamcastScreen === true || port.ShowControllerPak === true
                    || tools.join("|") !== player) throw new Error("the port's tools row shows " + text(tools));
                if (args.raw) await rawOrder(dv);
                out.notes.push("the port's line reads " + text(line) + " on the model and under the card, ShowBlissBoxPlayer " + (port.ShowBlissBoxPlayer === true)
                    + ", idle " + (port.BlissBoxIdle === true) + ", and its tools row holds Player Number alone");
                out.records.push({ line: 1193, check: "Read Bliss-Box Adapters' switch sets BlissBoxEnabled false to true with a port plugged in: the status "
                    + "line stays hidden, and the port's row reads Devices_BlissBoxLine_Format with port 1, " + name + " and firmware 4.86, from the "
                    + "port's info report, read over the box's hidraw channel, and the Devices page draws that line under the port's card" });
                location.hash = "#/settings";
                await B.waitFor(function () { return shows(switchOf()); }, 8000, "the switch back on Settings");
            }

            B.step("the row's reset");
            B.click(resetOf(), W.BlissBox + "'s reset");
            await boxReads("BlissBoxEnabled", false, "after the row's reset");
            await statusReads("", "after the row's reset");

            await pressSwitch(true);
            B.step("Reset All");
            B.click(resetAll(), "Hardware Support's Reset All");
            var fr = await boxReads("BlissBoxEnabled", false, "after Reset All");
            var off = KEPT.filter(function (k) { return k !== "BlissBoxEnabled" && fr.get(vm().$id, k) !== (k === "FlydigiEnhancedProtocol"); });
            if (off.length) throw new Error("after Reset All these do not read their defaults: " + off.join(", "));
            await statusReads("", "after Reset All");
            out.records.push({ line: 1127, check: "Hardware Support's Reset All, with Read Bliss-Box Adapters on, sends ResetCardCommand Hardware: "
                + "BlissBoxEnabled false and the card's other settings at their defaults, Flydigi's on and the rest off, read on a fresh connection, "
                + "and the switch and its status line show it" });
        }
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (start && vm()) {
                var put = [];
                KEPT.forEach(function (k) {
                    if (vm()[k] !== start[k] && start[k] !== undefined) { put.push(k); ownSet.call(M, vm(), k, start[k]); }
                });
                if (typeof g0 === "string" && g0 && vm().SelectedSettingsGroup !== g0) { put.push("SelectedSettingsGroup"); ownSet.call(M, vm(), "SelectedSettingsGroup", g0); }
                if (picked && devices()) {
                    put.push("the pick");
                    M.invoke(devices(), "SetPicked", pick0 ? [pick0] : []);
                }
                await B.sleep(1500);
                var f3 = await B.fresh(), id = vm().$id, left = [];
                KEPT.forEach(function (k) { if (f3.get(id, k) !== start[k]) left.push(k); });
                if (g0 && f3.get(id, "SelectedSettingsGroup") !== g0) left.push("SelectedSettingsGroup");
                if (picked && (devices().SelectedDevice || null) !== pick0) left.push("the pick");
                out.notes.push("clean-up: put back " + (put.length ? put.join(", ") : "nothing") + ". A fresh connection reads "
                    + (left.length ? "these still changed: " + left.join(", ") : "every start value"));
                if (left.length) throw new Error("the clean-up left " + left.join(", ") + " changed");
            }
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
