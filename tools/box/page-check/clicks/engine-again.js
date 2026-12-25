// A start asked for while the engine still stops (MainWindow.Automation.cs 371-415,
// model/CoreHost.cs, StartEngine):
// - Home's flame pressed twice, one press right after the other, stops the
//   engine and starts it again.
// - The question for the code at the box, asked right after a press of the
//   flame, starts the engine again too, since no key reaches the box without
//   it (model/AtBox.cs).
// The engine is left as the run found it. The notes hold the states it went
// through.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/HomePage.xaml");
    var startHash = location.hash, went = [], own = M && M.receive, wasOn = null;

    function engine() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function on() { return !!engine() && engine().IsEngineOn === true && engine().EngineStateKey !== "Stopping"; }
    function flame() { var f = document.querySelector("#page-home button.home-engine-flame.can"); return f && f.getClientRects().length ? f : null; }
    async function runs(what) {
        await B.waitFor(on, 20000, what + " (the engine went " + went.join(", ") + ")");
        await B.sleep(2500);
        if (!on()) throw new Error(what + ": the engine is off again after it went " + went.join(", "));
    }
    async function started() {
        if (on()) return;
        B.click(await B.waitFor(flame, 5000, "the flame"), "the flame");
        await runs("the engine to start");
    }
    function passedAStop(what) {
        if (went.indexOf("Stopping") < 0 && went.indexOf("Stopped") < 0) throw new Error(what + ": the engine never stopped, it went " + went.join(", "));
        out.notes.push(what + ": " + went.join(", "));
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 120000);
        await B.waitFor(function () { return engine() && typeof engine().EngineStateKey === "string"; }, 20000, "the engine's state");
        M.receive = function (m) {
            if (m && m.op === "change" && m.prop === "EngineStateKey" && m.value !== went[went.length - 1]) went.push(m.value);
            return own.apply(this, arguments);
        };
        location.hash = "#/home";
        await B.waitFor(flame, 15000, "the flame on Home");
        wasOn = on();
        await started();

        B.step("the flame twice");
        went = [];
        B.click(flame(), "the flame");
        B.click(flame(), "the flame again");
        await B.sleep(300);
        await runs("the engine to run after the second press");
        passedAStop("two presses");
        out.records.push({ line: 640, check: "a second press of the flame while the engine stops starts it again" });

        B.step("the question for the code at the box");
        went = [];
        B.click(flame(), "the flame");
        // The press goes over the page's connection and the question does
        // not, so the question waits for the first word of the stop.
        await B.waitFor(function () { return went.length > 0; }, 5000, "the engine to begin its stop");
        var name = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(16)), function (b) { return (b + 256).toString(16).slice(1); }).join("");
        var answer = await fetch("/at-box", { method: "POST", headers: { "X-PadForge-AtBox": name }, cache: "no-store" });
        if (answer.status !== 200) throw new Error("the question for the code got " + answer.status);
        await B.sleep(300);
        await runs("the engine to run after the question");
        passedAStop("a press and the question");
        out.records.push({ line: 640, check: "the question for the code at the box, asked while the engine stops, starts it again" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        if (own) M.receive = own;
        try {
            if (wasOn !== null && wasOn !== on()) {
                location.hash = "#/home";
                B.click(await B.waitFor(flame, 5000, "the flame"), "the flame");
                await B.waitFor(function () { return on() === wasOn; }, 15000, "the engine as it was");
            }
        } catch (e) { out.notes.push("the engine is not as it was: " + String(e && e.message || e)); }
        location.hash = startHash;
    }
    if (!out.ok) out.records = [];
    return out;
})()
