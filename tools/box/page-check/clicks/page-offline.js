// Checks what a page shows once the box is gone without a word, as one that
// lost its power or its network (shell/shell.js, speak and setLink, and
// pages/home.js, fromModel). The page under test is a second one in a frame as
// wide as a phone.
// - The box answers a page's empty message with an empty one.
// - The frame's connection then falls silent, and its requests fail. Within
//   45 seconds Home says Offline, its engine card shows nothing running, and
//   the power, delete and engine buttons are gone, since a press on them would
//   reach nothing. The title bar says Offline too, as the pane is folded.
// - When the box answers again, Home shows its state and its buttons again.
// The run makes a controller where the box has none, and deletes it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {}, out = B.result("shell/shell.js");
    var frame = null, made = false;
    var OFFLINE = window.BoxWords({ Common_Offline: "Offline" }).Common_Offline;

    function there() { return frame.contentWindow; }
    function q(sel) { return frame.contentDocument.querySelector(sel); }
    function shows(el) { return !!el && el.getClientRects().length > 0; }
    function status() { var e = q(".home-engine-status"); return e ? e.textContent : ""; }

    try {
        B.deadline(args.limitMs || 150000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && r.Live && r.Live.Engine; }, 20000, "the graph");

        B.step("the empty message");
        await new Promise(function (ok, no) {
            var ws = new WebSocket(location.origin.replace("http", "ws") + "/ws?page=offline"), timer = setTimeout(function () { no(new Error("the box did not answer an empty message")); }, 5000);
            ws.onopen = function () { ws.send(new Uint8Array(0)); };
            ws.onmessage = function (e) {
                if (e.data !== "") return;
                clearTimeout(timer);
                ws.close();
                ok();
            };
        });
        out.records.push({ line: 0, check: "the box answers a page's empty message with an empty one" });

        if (!S.navItems().length) {
            made = true;
            M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
            await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller");
        }
        frame = document.createElement("iframe");
        frame.style.cssText = "position: fixed; right: 0; top: 0; width: 400px; height: 900px; border: 0; z-index: 1000";
        frame.src = "/#/home";
        document.body.appendChild(frame);
        await B.waitFor(function () { return there().BoxShell && there().BoxShell.link && q(".home-power.can") && status(); }, 20000, "the frame's Home");
        var live = status();
        if (live === OFFLINE || shows(q(".tb-offline"))) throw new Error("the page says Offline while it is connected");

        B.step("a box that falls silent");
        var w = there(), send = w.WebSocket.prototype.send, line = null, ownFetch = w.fetch;
        w.WebSocket.prototype.send = function () { line = this; return send.apply(this, arguments); };
        w.dispatchEvent(new w.Event("focus"));
        await B.waitFor(function () { return line; }, 15000, "the frame's next message");
        line.onmessage = function () { };
        w.fetch = function () { return w.Promise.reject(new w.TypeError("no box")); };
        var t0 = Date.now();
        await B.waitFor(function () { return status() === OFFLINE; }, 50000, "Offline on Home");
        out.notes.push("Home said Offline " + Math.round((Date.now() - t0) / 1000) + " s after the last answer");
        if (Date.now() - t0 > 45000) throw new Error("Offline took longer than 45 s");
        if (!q(".home-engine.stopped") || q(".home-engine-hero")) throw new Error("the engine card shows a state beside Offline");
        ["button.home-engine-flame", ".home-power.can", ".home-power.forging", ".home-chip.hot", ".home-light.sending", ".home-cards-choice"].forEach(function (sel) {
            if (q(sel)) throw new Error("Home still has " + sel);
        });
        if (q(".home-power-word") && q(".home-power-word").textContent !== OFFLINE) throw new Error("the card says " + q(".home-power-word").textContent);
        if (!shows(q(".tb-offline")) || q(".tb-offline").textContent !== OFFLINE) throw new Error("the title bar does not say Offline");
        out.records.push({ line: 0, check: "a page whose box falls silent says Offline on Home and in its folded pane's title bar, and shows nothing running and no button that would reach nothing" });

        B.step("the box again");
        w.fetch = ownFetch;
        await B.waitFor(function () { return there().BoxShell.link && status() && status() !== OFFLINE && q(".home-power.can") && q("button.home-engine-flame"); }, 20000, "Home's live state again");
        if (shows(q(".tb-offline"))) throw new Error("the title bar still says Offline");
        out.records.push({ line: 0, check: "Home shows the box's state and its buttons again once the box answers" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        if (frame) frame.remove();
        if (made && S.navItems().length) M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: S.navItems()[0].PadIndex });
    }
    return out;
})()
