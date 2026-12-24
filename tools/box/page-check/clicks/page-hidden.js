// Checks that the box sends a hidden page nothing and that the page has
// everything once it shows again (shell/shell.js tellHidden, model/CoreHost.cs
// PageHidden). The page in a frame stands for one behind another tab: its
// document says that it is hidden, as a browser's does. The run turns a switch
// of Extras and puts it back.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {}, out = B.result("shell/shell.js");
    var frame = null, faults = [], state = "visible", was;

    function there() { return frame.contentWindow; }
    function mine() { return M.root().Live.Engine; }
    function its() { return there().padforge.model.root().Live.Engine; }
    async function turn(on) {
        M.set(mine(), "EnableProfileOverlay", on);
        await B.waitFor(function () { return mine().EnableProfileOverlay === on; }, 5000, "the switch on the page in front");
        await B.sleep(400);
    }
    function becomes(next) {
        state = next;
        there().document.dispatchEvent(new (there().Event)("visibilitychange", { bubbles: true }));
    }

    try {
        B.deadline(args.limitMs || 60000);
        await B.waitFor(function () { var r = M.root(); return r && r.Live && r.Live.Engine && S.link; }, 20000, "the graph");
        was = mine().EnableProfileOverlay;
        frame = document.createElement("iframe");
        frame.style.cssText = "position:fixed;right:0;bottom:0;width:900px;height:300px;border:0;z-index:1";
        frame.src = "/#/home";
        document.body.appendChild(frame);
        await B.waitFor(function () { var w = there(); return w && w.BoxShell && w.BoxShell.link && w.padforge.model.root(); }, 20000, "the page in the frame");
        Object.defineProperty(there().document, "visibilityState", { configurable: true, get: function () { return state; } });

        B.step("both show");
        await turn(!was);
        if (its().EnableProfileOverlay !== !was) faults.push("a page that shows did not hear of the switch");

        B.step("one is hidden");
        becomes("hidden");
        await B.sleep(300);
        await turn(was);
        if (its().EnableProfileOverlay !== !was) faults.push("a hidden page was sent the change of the switch");

        B.step("it shows again");
        becomes("visible");
        await B.waitFor(function () { return its().EnableProfileOverlay === was; }, 2000, "the hidden page's change").catch(function (e) { faults.push(e.message); });
        await turn(!was);
        if (its().EnableProfileOverlay !== !was) faults.push("a page that shows again did not hear of the next change");

        B.step("a word is missed");
        state = "hidden";
        there().dispatchEvent(new (there().Event)("focus"));
        await B.sleep(300);
        await turn(was);
        if (its().EnableProfileOverlay !== !was) faults.push("a page hidden without its event was sent the change");
        state = "visible";
        there().dispatchEvent(new (there().Event)("pageshow"));
        await B.waitFor(function () { return its().EnableProfileOverlay === was; }, 2000, "the change after pageshow").catch(function (e) { faults.push(e.message); });

        if (faults.length) throw new Error(faults.join(" || "));
        out.records.push({ line: 0, check: "a hidden page is sent nothing, and has everything once it shows again" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        if (frame) frame.remove();
        try { if (was !== undefined) M.set(mine(), "EnableProfileOverlay", was); } catch (e) { out.ok = false; }
    }
    return out;
})()
