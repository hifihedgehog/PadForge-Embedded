// Voice macros and Audio Rumble on one microphone at once, on a box. On
// Windows any number of PadForge's captures read one endpoint (NAudio's
// WasapiCapture in shared mode). An ALSA capture device takes one reader, so
// the box's captures share it (model/shims/BoundaryAudioCapture.cs).
//
// The microphone is Linux's loopback sound card with one substream to a device
// (snd-aloop pcm_substreams=1), loaded before the box starts. What plays on its
// first device is heard on its second, whose microphone voice macros listen to
// here. Audio Rumble hears the default playback device (AudioBassDetector.cs
// 461-485 at bb59658c8), and on a box where no other card opens that is the card's first
// device, whose loopback capture is that same second device. So both read one
// ALSA device.
//
// Run voice-share.sh beside it (tools/linux-probe): it says the
// phrase and plays a low burst after it, every four seconds, and prints the
// card's state each time it changes. Pass the microphone's row with
// --set '{"mic": "its name", "at": 1}'. The run needs a pad for the slot, the
// uinput copy of the Series pad (uinput-series.c), and a box with no phrase
// registered, listening off and no controller that uses Audio Rumble. It leaves
// the box so.
//
// It counts the phrases the microphone's Test card shows and the bursts the
// slot's Audio Rumble level shows, with both on, with Audio Rumble off and on
// again, with listening off and on again, and with both off at the end. The
// notes give each part's counts and its time, to be read beside the card's
// state.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/DevicesPage.xaml");
    var SAID = args.phrase || "open the map", NAMED = "PadForge map";
    var made = [], padId = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }
    function devices() { var r = M.root(); return r ? known(r.Devices) : null; }
    function dlg() { var d = devices(); return d ? known(d.RegisterVoicePhraseDialog) : null; }
    function P() { return M.byId(padId); }
    // The phrase's row on the microphone's Test card, lit while it is said.
    function row() { return list(devices().VoicePhrases).filter(function (t) { return t && t.Name === NAMED; })[0] || null; }

    // Counts phrases and bursts for a time: a phrase each time its row lights,
    // and a burst each time the level rises over a tenth after it was down.
    async function part(what, seconds, phrases, bursts) {
        B.step(what);
        var from = new Date().toISOString().slice(11, 23), heard = 0, rose = 0, top = 0, lit = true, up = true;
        var end = Date.now() + seconds * 1000;
        while (Date.now() < end) {
            var now = !!(row() || {}).IsActive, level = Number(P().AudioRumbleLevelMeter) || 0;
            if (now && !lit) heard++;
            lit = now;
            if (level > 0.1 && !up) rose++;
            if (level > 0.1) up = true;
            else if (level < 0.03) up = false;
            top = Math.max(top, level);
            await B.sleep(30);
        }
        out.notes.push(what + ", " + seconds + " s from " + from + ": the phrase " + heard + " times, " + rose
            + " bursts, the level's top " + top.toFixed(2));
        if (phrases ? heard < phrases : heard > 0) throw new Error(what + ": the phrase was heard " + heard + " times");
        if (bursts ? rose < bursts : rose > 0) throw new Error(what + ": the level rose " + rose + " times");
    }
    // The box takes no write outside a dialog while one is open, so the dialog
    // opens for each of its own and closes again.
    async function dialog(act) {
        M.invoke(devices(), "ManageVoicePhrases_Click");
        await B.waitFor(dlg, 8000, "the Voice Macros dialog");
        await act();
        M.invoke(dlg(), "Cancel");
        await B.waitFor(function () { return !dlg(); }, 8000, "the dialog to close");
    }
    async function listen(on) {
        await dialog(async function () {
            M.set(dlg(), "EnabledBoxIsChecked", on);
            await B.waitFor(function () { return dlg().EnabledBoxIsChecked === on; }, 5000, "listening " + (on ? "on" : "off"));
        });
    }
    async function rumble(on) {
        M.set(P(), "AudioRumbleEnabled", on);
        await B.waitFor(function () { return P().AudioRumbleEnabled === on; }, 5000, "Audio Rumble " + (on ? "on" : "off"));
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        var before = S.navItems().map(function (n) { return n.PadIndex; });

        B.step("the slot");
        var pads = await B.waitFor(function () {
            var d = list(devices().Devices).filter(function (r) {
                return r && r.IsOnline === true && r.IsHiddenFromList !== true && r.VendorId === 0x045E && r.ProductId === 0x0B12;
            });
            return d.length === 1 && d;
        }, 20000, "one Series pad online");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(pads[0].InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === before.length + 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (i) { return before.indexOf(i) < 0; });
        padId = (await B.waitFor(function () { var p = S.padOf(made[0]); return p && p.AudioRumbleEnabled === false && p; }, 15000, "the controller's settings")).$id;

        // The box opened the new controller's page (MainWindow.xaml.cs
        // 6298-6303), and it lights the Test card's rows only while its Devices
        // page shows (InputService.cs 3383-3388).
        B.step("the Devices page");
        await B.waitFor(function () { return /^Pad\d+$/.test(M.root().Main.SelectedNavTag); }, 10000, "the new controller's page on the box");
        M.invoke(M.root(), "NavigateToTag", "Devices");
        await B.waitFor(function () { return M.root().Main.SelectedNavTag === "Devices"; }, 8000, "the box on its Devices page");

        B.step("the dialog");
        var mic = await B.waitFor(function () {
            return list(devices().Devices).filter(function (r) {
                return r && r.IsOnline === true && r.DeviceTypeKey === "Microphone" && (!args.mic || r.DeviceName === args.mic);
            })[args.at || 0];
        }, 20000, "the microphone's row");
        M.invoke(devices(), "SetPicked", [mic]);
        await B.waitFor(function () { return devices().SelectedDevice === mic && devices().ShowDeviceTools === true; }, 10000, "the microphone's pick");
        await dialog(async function () {
            if (dlg().EnabledBoxIsChecked || list(dlg().PhraseListItems).length) throw new Error("the box listens or holds a phrase already");
            M.set(dlg(), "PhraseBoxText", SAID);
            M.set(dlg(), "NameBoxText", NAMED);
            await B.waitFor(function () { return dlg().PhraseBoxText === SAID && dlg().NameBoxText === NAMED; }, 4000, "the box to hold the phrase");
            M.invoke(dlg(), "RegisterButton_Click");
            await B.waitFor(function () { return list(dlg().PhraseListItems).length === 1; }, 6000, "the phrase on the list");
        });
        await B.waitFor(row, 6000, "the phrase's row on the Test card");

        await listen(true);
        await rumble(true);
        await B.sleep(4000);
        await part("both on", 20, 4, 4);
        await rumble(false);
        await B.sleep(1500);
        await part("Audio Rumble off", 12, 2, 0);
        await rumble(true);
        await B.sleep(1500);
        await part("Audio Rumble on again", 12, 2, 2);
        await listen(false);
        await B.sleep(1500);
        await part("listening off", 12, 0, 2);
        await listen(true);
        await B.sleep(4000);
        await part("listening on again", 16, 3, 3);
        await rumble(false);
        await listen(false);
        out.notes.push("both off at " + new Date().toISOString().slice(11, 23));
        await B.sleep(4000);
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = plain(e && e.message || e);
    } finally {
        try {
            if (dlg()) M.invoke(dlg(), "Cancel");
            await B.waitFor(function () { return !dlg(); }, 8000, "the dialog to close");
            if (row()) await dialog(async function () {
                M.set(dlg(), "EnabledBoxIsChecked", false);
                list(dlg().PhraseListItems).forEach(function (t) { if (t.Phrase === SAID) M.invoke(dlg(), "RemoveButton_Click", t); });
                await B.sleep(600);
            });
            for (var j = made.length - 1; j >= 0; j--) {
                if (!S.navItemOf(made[j])) continue;
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made[j] });
                await B.waitFor(function () { return !S.navItemOf(made[j]); }, 15000, "the controller's delete");
            }
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + plain(e && e.message || e);
        }
    }
    out.records = [];
    out.notes = out.notes.map(plain);
    return out;
})()
