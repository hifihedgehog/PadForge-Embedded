// Checks the Settings page's Read Analog Keyboards row (Views/SettingsPage.xaml
// 1175-1190, pages/settings.js) on a box, and the Devices page's Key Depth
// (Views/DevicesPage.xaml 1771-1810, pages/devices.js) for a keyboard the row
// reads.
//
// The first part only reads the row against the box's Settings view model.
// With "writes": true in --set the run turns the switch on and reads
// AnalogKeyboardsStatus, which with no analog keyboard open holds PadForge's
// words that none was found (InputService.cs 6451-6463), and the row's reset
// turns it off. With "late": true as well, a Wooting stand-in is plugged in
// after the switch went on: a uhid device at 0x31E3:0x1312 whose one
// collection is on usage page 0xFF53 with a 64-byte report, as the Wooting
// analog SDK reads a v2 keyboard (wooting-analog-sdk plugin/wooting.rs
// 28-38). Its report holds A at 512 of 1023, and D at 1020 every other half
// second. The status empties once the analog sweep opens it
// (InputManager.Step1.UpdateDevices.cs 2238), its row shows online on the
// Devices page, picked, with Key Depth: the hint gone and a chip for A at
// half depth and for D going down and up. The row's reset then takes the
// row offline (UpdateDevices.cs 4217-4244).
//
// The clean-up puts back the setting, the group and the pick the box held at
// the start, and reads them on a fresh connection. The notes give values,
// counts, key names and PadForge's words only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/SettingsPage.xaml");

    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        Analog: "Read Analog Keyboards",                                  // 1029
        TipHead: "Reads how far every key is pressed on analog keyboards", // 1030
        None: "No supported analog keyboard found.",                      // 1031
        KeyDepth: "Key Depth",                                            // 1867
        KeyDepthHint: "Press a key to see how far down it goes."          // 1868
    };
    var GROUPS = ["General", "Input", "Hardware", "Data"];
    // The stand-in's IDs (wooting.rs 38, WOOTING_VID), and the depths its
    // report holds: 512 and 1020 of 1023 (AnalogKeyboardParsers.cs 56-75).
    var VENDOR = 0x31E3, PRODUCT = 0x1312, HALF = 512 / 1023, DEEP = 1020 / 1023;

    var start = null, g0 = null, pick0 = null, picked = false, ownSet = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return typeof v === "string" ? JSON.stringify(v) : String(v); }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function devices() { var r = M.root(); return r && r.Devices; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function panel(key) { return qa(".st-groups > section.st-group")[GROUPS.indexOf(key)]; }
    function button(key) { return qa(".st-group-list .st-group-button")[GROUPS.indexOf(key)]; }
    function switchOf() { var i = q('input[type="checkbox"][aria-label="' + W.Analog + '"]'); return i && i.closest("label"); }
    function item() { var s = switchOf(); return s && s.closest(".st-item"); }
    function status() { var it = item(); return it && q(".st-row-status", it); }
    function resetOf() { return q('button[data-setting-label="' + W.Analog + '"]'); }
    function standIns() {
        return list(devices() && devices().Devices).filter(function (r) { return r && r.VendorId === VENDOR && r.ProductId === PRODUCT; });
    }

    async function boxReads(prop, want, what) {
        await B.waitFor(function () { return vm()[prop] === want; }, 8000, prop + " " + text(want) + " on the page's model " + what);
        var f = await B.fresh();
        var got = f.get(vm().$id, prop);
        if (got !== want) throw new Error("a fresh connection reads " + prop + " " + text(got) + ", not " + text(want) + ", " + what);
        return f;
    }

    // The status line against AnalogKeyboardsStatus: its words, shown while
    // it has words, polite, in the wait color's class.
    function statusMatches() {
        var st = status(), words = typeof vm().AnalogKeyboardsStatus === "string" ? vm().AnalogKeyboardsStatus : "";
        if (!st) throw new Error("the row has no status line");
        if (st.getAttribute("aria-live") !== "polite" || !st.classList.contains("st-wait")) throw new Error("the status line is not the polite wait-colored RowStatus");
        if (st.textContent !== words) throw new Error("the status line reads " + text(st.textContent) + " while AnalogKeyboardsStatus is " + text(words));
        if (st.hidden !== !words) throw new Error("the status line is " + (st.hidden ? "hidden" : "shown") + " while AnalogKeyboardsStatus is " + text(words));
        return words;
    }

    async function statusReads(want, ms, what) {
        await B.waitFor(function () { return vm().AnalogKeyboardsStatus === want; }, ms, "AnalogKeyboardsStatus " + text(want) + " " + what);
        await B.sleep(100);
        statusMatches();
    }

    async function pressSwitch(want) {
        B.step("the switch " + (want ? "on" : "off"));
        if (vm().AnalogKeyboardsEnabled === want) throw new Error("AnalogKeyboardsEnabled is already " + want);
        B.click(switchOf(), W.Analog + "'s switch");
        await boxReads("AnalogKeyboardsEnabled", want, "after the switch");
        if (q("input", switchOf()).checked !== want) throw new Error("the switch does not show " + want);
    }

    // Key Depth for the picked stand-in: the part and its label shown, the
    // hint gone once a key was seen, A's chip at half depth, and D's chip
    // seen both down and up, each chip drawn with the box's Name and
    // DepthText.
    async function keyDepth(dv) {
        B.step("Key Depth");
        await B.waitFor(function () { return dv.IsAnalogKeyboardDevice === true; }, 10000, "IsAnalogKeyboardDevice for the picked device");
        var part = await B.waitFor(function () {
            return qa("#page-devices .dv-rawpart").filter(function (p) {
                var l = q(".dv-rawlabel", p);
                return shows(p) && l && l.textContent === W.KeyDepth;
            })[0] || null;
        }, 8000, "the Key Depth part");
        var half = null, downSeen = null, upSeen = null, seen = "";
        await B.waitFor(function () {
            var keys = list(dv.AnalogKeys);
            seen = keys.map(function (k) { return str(k.Name) + " " + (+k.Depth).toFixed(4); }).join(", ");
            keys.forEach(function (k) {
                if (Math.abs(k.Depth - HALF) < 0.001) half = k;
            });
            var others = keys.filter(function (k) { return k !== half; });
            others.forEach(function (k) {
                if (Math.abs(k.Depth - DEEP) < 0.001 && k.IsPressed === true) downSeen = { name: str(k.Name), text: str(k.DepthText) };
                if (downSeen && k.Name === downSeen.name && k.Depth === 0 && k.IsPressed === false) upSeen = { name: str(k.Name), text: str(k.DepthText) };
            });
            return half && downSeen && upSeen;
        }, 12000, "A at half depth and D seen down and up").catch(function (e) {
            throw new Error(e.message + ", the keys read " + seen);
        });
        if (dv.HasAnalogKeys !== true) throw new Error("HasAnalogKeys is not true with keys seen");
        if (shows(q(".dv-analoghint", part))) throw new Error("the hint still shows with keys seen");
        var chips = qa(".dv-depthchip", part);
        var aChip = chips.filter(function (c) { return q(".dv-depthname", c).textContent === str(half.Name); })[0];
        if (!aChip || q(".dv-depthtext", aChip).textContent !== str(half.DepthText)) throw new Error("A's chip does not show the box's name and depth");
        var dChip = chips.filter(function (c) { return q(".dv-depthname", c).textContent === downSeen.name; })[0];
        if (!dChip) throw new Error("the page draws no chip for " + downSeen.name);
        out.notes.push("Key Depth: " + chips.length + " chips, " + str(half.Name) + " at " + str(half.DepthText) + ", " + downSeen.name
            + " seen at " + downSeen.text + " held and at " + upSeen.text + " let go, the hint hidden");
        return { a: str(half.Name), aText: str(half.DepthText), d: downSeen.name, dText: downSeen.text };
    }
    function str(v) { return typeof v === "string" ? v : (v == null ? "" : String(v)); }

    try {
        B.deadline(args.late ? 200000 : 80000);
        location.hash = "#/settings";
        var s = await B.waitFor(function () { return vm(); }, 20000, "Main.Settings");
        await B.waitFor(function () { return switchOf(); }, 8000, "Read Analog Keyboards' switch");
        if (typeof s.AnalogKeyboardsEnabled !== "boolean") throw new Error("AnalogKeyboardsEnabled is not a bool on the box");
        if (s.SettingsSearchText) throw new Error("the box holds search words, so a row may be filtered out");
        g0 = s.SelectedSettingsGroup;

        // -- The row, read only --
        var label = q(".st-label", item());
        if (!label || label.textContent !== W.Analog) throw new Error("the row's label is not Read Analog Keyboards");
        if (!switchOf().title || switchOf().title.indexOf(W.TipHead) !== 0) throw new Error("the switch has not PadForge's tooltip");
        if (q("input", switchOf()).checked !== s.AnalogKeyboardsEnabled) throw new Error("the switch does not show AnalogKeyboardsEnabled");
        if (!resetOf()) throw new Error("the row has no reset");
        var words0 = statusMatches();
        out.notes.push("read only: the row's label, switch, tooltip, status and reset match the box, with AnalogKeyboardsEnabled "
            + s.AnalogKeyboardsEnabled + ", status " + text(words0) + ", " + standIns().length + " stand-in rows listed");

        if (args.writes) {
            start = { AnalogKeyboardsEnabled: s.AnalogKeyboardsEnabled };
            ownSet = M.set;
            if (s.AnalogKeyboardsEnabled) throw new Error("the switch is on at the start, and the run starts it off");
            if (panel("Hardware").hidden) {
                B.click(button("Hardware"), "Hardware's button");
                await boxReads("SelectedSettingsGroup", "Hardware", "after Hardware's button");
            }
            if (!shows(switchOf())) throw new Error("the switch does not show under the Hardware group");
            if (standIns().some(function (r) { return r.IsOnline === true; })) throw new Error("a stand-in row is online before the switch");

            await pressSwitch(true);
            await statusReads(W.None, 15000, "with the switch on and no analog keyboard");
            out.notes.push("with the switch on and no analog keyboard, the status line reads " + text(W.None));
            if (!args.late) {
                out.records.push({ line: 1177, check: "Read Analog Keyboards' switch sets AnalogKeyboardsEnabled false to true, read on a fresh connection, "
                    + "and with no analog keyboard plugged in the status line after it reads " + text(W.None) + " in the wait color, as AnalogKeyboardsStatus does. "
                    + "The row's reset puts it back to false and the status line goes" });
            } else {
                B.step("the late keyboard");
                await B.waitFor(function () { return vm().AnalogKeyboardsStatus === ""; }, 120000, "the stand-in found, the status empty");
                await statusReads("", 3000, "with the stand-in plugged in");
                location.hash = "#/devices";
                var dv = await B.waitFor(function () { return devices(); }, 20000, "Root.Devices");
                await B.waitFor(function () { return shows(document.getElementById("page-devices")); }, 8000, "the Devices page");
                pick0 = dv.SelectedDevice || null;
                var rows = await B.waitFor(function () {
                    var r = standIns().filter(function (x) { return x.IsOnline === true; });
                    return r.length ? r : null;
                }, 10000, "the stand-in's row online");
                if (rows.length !== 1) throw new Error(rows.length + " online stand-in rows");
                var row = rows[0];
                M.invoke(dv, "SetPicked", [row]);
                picked = true;
                await B.waitFor(function () { return dv.SelectedDevice === row; }, 8000, "the stand-in's pick");
                var kd = await keyDepth(dv);
                location.hash = "#/settings";
                await B.waitFor(function () { return shows(switchOf()); }, 8000, "the switch back on Settings");
                out.records.push({ line: 1177, check: "stand-in run: Read Analog Keyboards' switch sets AnalogKeyboardsEnabled false to true, read on a fresh "
                    + "connection, and the status line reads " + text(W.None) + " in the wait color until a Wooting v2 stand-in (uhid, 0x31E3:0x1312, usage "
                    + "page 0xFF53) is plugged in after it. Then the status line goes, the stand-in's row shows online as an analog keyboard, and its Key "
                    + "Depth on the Devices page shows " + kd.a + " at " + kd.aText + " and " + kd.d + " going down to " + kd.dText + " and back up. "
                    + "The row's reset puts the switch back off and takes the stand-in's row offline" });
            }

            B.step("the row's reset");
            B.click(resetOf(), W.Analog + "'s reset");
            await boxReads("AnalogKeyboardsEnabled", false, "after the row's reset");
            await statusReads("", 15000, "after the row's reset");
            if (args.late) {
                await B.waitFor(function () { return !standIns().some(function (r) { return r.IsOnline === true; }); }, 15000, "the stand-in's row offline after the reset");
                out.notes.push("after the row's reset the stand-in's row reads offline");
            }
        }
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (start && vm()) {
                var put = [];
                if (vm().AnalogKeyboardsEnabled !== start.AnalogKeyboardsEnabled) { put.push("AnalogKeyboardsEnabled"); ownSet.call(M, vm(), "AnalogKeyboardsEnabled", start.AnalogKeyboardsEnabled); }
                if (typeof g0 === "string" && g0 && vm().SelectedSettingsGroup !== g0) { put.push("SelectedSettingsGroup"); ownSet.call(M, vm(), "SelectedSettingsGroup", g0); }
                if (picked && devices()) {
                    put.push("the pick");
                    M.invoke(devices(), "SetPicked", pick0 ? [pick0] : []);
                }
                await B.sleep(1500);
                var f3 = await B.fresh(), id = vm().$id, left = [];
                if (f3.get(id, "AnalogKeyboardsEnabled") !== start.AnalogKeyboardsEnabled) left.push("AnalogKeyboardsEnabled");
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
