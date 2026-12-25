// Checks what the page gives a screen reader to say (Common/LiveText.cs at
// bb59658c8) on a box: the shell's own line, live-said, takes the text of a
// line that comes out of hiding with it (shell.js, watchLive), the message
// line's among them, and takes nothing as a page opens. On Home with a
// controller, the engine's button and the card's power pill carry
// PadForge's names (HomePage.xaml 656, 1014-1015), the card's picture is
// named for its controller, and the card's state word stays one element
// while its text changes. With no controller the run makes one with no
// device and deletes it at the end.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var out = B.result("Views/HomePage.xaml"), made = -1, heard = [], was = null, startHash = location.hash;
    function q(sel) { return document.querySelector(sel); }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    try {
        B.deadline(60000);
        var said = await B.waitFor(function () { return document.getElementById("live-said"); }, 10000, "the shell's spoken line");
        await B.waitFor(function () { return settings() && S.navItems; }, 20000, "the graph");
        new MutationObserver(function () { if (said.textContent) heard.push(said.textContent); }).observe(said, { childList: true, characterData: true, subtree: true });
        check(!said.closest("[hidden]") && getComputedStyle(said).display !== "none" && said.getAttribute("aria-live") === "polite", "the spoken line does not stand");

        // The message line: the check for updates with the lookup off.
        was = settings().EnableCommunityConfigLookup === true;
        M.set(settings(), "EnableCommunityConfigLookup", false);
        await B.waitFor(function () { return settings().EnableCommunityConfigLookup === false && document.getElementById("message-line").hidden; }, 15000, "a quiet message line");
        heard.length = 0;
        M.invoke(settings(), "CheckWorkshopUpdatesCommand");
        await B.waitFor(function () { return heard.length > 0; }, 5000, "the message to be spoken");
        check(heard[0] === document.getElementById("message-line").textContent, "it said " + JSON.stringify(heard[0]));
        out.notes.push("the message line was spoken: " + heard[0]);

        // Home with a controller.
        if (S.navItems().length === 0) {
            M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
            await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller");
            made = S.navItems()[0].PadIndex;
        }
        await B.sleep(6500);
        heard.length = 0;
        location.hash = "#/home";
        var flame = await B.waitFor(function () { return q("#page-home .home-engine-flame"); }, 8000, "Home's engine button");
        check(flame.getAttribute("aria-label") === "Input Engine" && flame.getAttribute("aria-pressed") === "true", "the engine's button is not Input Engine, on");
        check(q("#page-home .home-engine-status").getAttribute("aria-live") === "polite", "the engine's state is not announced");
        var pill = q("#page-home .home-power"), word = q("#page-home .home-power-word");
        check(pill.getAttribute("aria-label") === "Enabled" && pill.getAttribute("aria-description") === word.textContent, "the power pill is not Enabled with its state");
        document.querySelectorAll("#page-home .home-card").forEach(function (c) {
            var stage = c.querySelector(".home-stage"), name = c.querySelector(".home-type-name");
            if (!stage || !name) return;
            var want = "Configure this controller: " + name.textContent + " " + c.querySelector(".home-type-num").textContent;
            check(stage.getAttribute("aria-label") === want, "a card's picture is named " + stage.getAttribute("aria-label"));
        });
        out.notes.push("the picture is named " + q("#page-home .home-stage").getAttribute("aria-label"));
        await B.sleep(700);
        check(!heard.some(function (t) { return t.indexOf(word.textContent) >= 0; }), "Home's opening was spoken: " + JSON.stringify(heard));

        // The controller off and on: the same word element changes its text.
        var first = word.textContent;
        B.click(pill, "the power pill");
        await B.waitFor(function () { return q("#page-home .home-power").getAttribute("aria-pressed") === "false"; }, 8000, "the controller off");
        check(q("#page-home .home-power-word") === word && word.isConnected, "the state word is another element");
        out.notes.push("the state word went from " + first + " to " + word.textContent + " in place");
        B.click(q("#page-home .home-power"), "the power pill again");
        await B.waitFor(function () { return q("#page-home .home-power").getAttribute("aria-pressed") === "true"; }, 8000, "the controller on");
        out.records.push({ line: 749, check: "Home's engine line, state words and message line are announced as they change, and Home's opening is not" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e).replace(/[^\x20-\x7e]/g, "?");
        out.records = [];
    }
    try {
        if (was !== null) M.set(settings(), "EnableCommunityConfigLookup", was);
        if (made >= 0) {
            M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made });
            await B.waitFor(function () { return S.navItems().length === 0; }, 10000, "the controller's delete");
        }
        location.hash = startHash;
    } catch (e2) { out.ok = false; out.error = (out.error || "") + " clean-up: " + String(e2 && e2.message || e2); }
    return out;
})()
