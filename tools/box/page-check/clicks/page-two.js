// Checks two pages of one box that open the same thing at once, as a phone
// and a computer do (shell/shell.js). The box gives the type bar's choices and
// what Add a Controller shows to every page, and the second page's answer is
// not the first page's.
// - The type bar a page opened for its Xbox controller keeps Xbox marked as a
//   page in a frame opens the bar of a PlayStation controller, after it or in
//   the same moment.
// - Add a Controller keeps the tile that has the keyboard as the frame's page
//   opens its own, so Enter makes the controller that was chosen.
// - Add a Controller opened for a device has that device, and opened for none
//   it has no other page's, when both pages open theirs in the same moment.
// The run makes two controllers and deletes them.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {}, out = B.result("shell/shell.js");
    var frame = null, made = [], faults = [];

    function there() { return frame.contentWindow; }
    function marked() {
        return Array.from(document.querySelectorAll(".type-bar .type-bar-choice.active")).map(function (b) { return b.getAttribute("aria-label"); }).join(", ");
    }
    async function make(type, count) {
        M.invoke(M.root(), "CreateController", { Type: type, Device: null });
        await B.waitFor(function () { return S.navItems().length === count; }, 10000, "the " + type + " controller");
        made = S.navItems().map(function (i) { return i.PadIndex; });
    }

    try {
        B.deadline(args.limitMs || 90000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices; }, 20000, "the graph");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        await make("Xbox", 1);
        await make("PlayStation", 2);
        frame = document.createElement("iframe");
        frame.style.cssText = "position:fixed;right:0;bottom:0;width:900px;height:300px;border:0;z-index:1";
        frame.src = "/#/home";
        document.body.appendChild(frame);
        await B.waitFor(function () {
            var w = there();
            return w && w.BoxShell && w.BoxShell.link && w.padforge.model.root() && w.BoxShell.navItems().length === 2;
        }, 20000, "the page in the frame");

        B.step("two type bars");
        S.openTypeBar(document.querySelector(".addc, #add-controller"), made[0], document.getElementById("add-controller"));
        await B.waitFor(marked, 5000, "the type bar's mark");
        var was = marked();
        there().padforge.model.invoke(there().padforge.model.root(), "ShowTypeBar", { PadIndex: made[1] });
        await B.sleep(800);
        if (marked() !== was) faults.push("the Xbox controller's type bar marked " + was + ", and after the other page's it marks " + (marked() || "nothing"));
        document.querySelector(".type-bar").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
        await B.sleep(400);
        S.openTypeBar(document.querySelector(".addc, #add-controller"), made[0], document.getElementById("add-controller"));
        there().padforge.model.invoke(there().padforge.model.root(), "ShowTypeBar", { PadIndex: made[1] });
        await B.waitFor(marked, 5000, "the type bar's mark");
        await B.sleep(800);
        if (marked() !== was) faults.push("the type bar opened in the same moment as the other page's marks " + (marked() || "nothing"));
        document.querySelector(".type-bar").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));

        B.step("two Add a Controller");
        S.openAddController(document.body);
        var tiles = await B.waitFor(function () { var t = document.querySelectorAll(".type-tile.available"); return t.length > 1 && t; }, 5000, "the tiles");
        tiles[1].focus();
        var name = document.activeElement.getAttribute("aria-label");
        there().BoxShell.openAddController(there().document.body);
        await B.waitFor(function () { return there().document.querySelector(".type-tile.available"); }, 5000, "the frame's tiles");
        await B.sleep(500);
        window.focus();
        var now = document.querySelector(".type-tile.available") !== tiles[0] ? "a new set of tiles" : null;
        if (now) faults.push("Add a Controller with " + name + " chosen by the keyboard was drawn again with " + now + ", and the keyboard is on "
            + (document.activeElement.getAttribute("aria-label") || document.activeElement.tagName));
        document.querySelector(".quiet-close").click();
        // The other page asks first, so its answer comes first. The device is
        // one the box does not know, so only a question for it lists it.
        var device = "11111111-2222-3333-4444-555555555555";
        function chosen() {
            var c = document.querySelectorAll(".addc-driven input");
            return c.length + " choices under Driven By" + (c.length ? " with number " + (Array.from(c).findIndex(function (r) { return r.checked; }) + 1) + " picked" : "");
        }
        async function openBoth(theirs, mine) {
            there().padforge.model.invoke(there().padforge.model.root(), "OpenAddController", { Device: theirs });
            if (mine !== undefined) S.openAddController(document.body, mine);
            else S.openAddController(document.body);
            await B.waitFor(function () { return document.querySelector(".type-tile.available"); }, 5000, "the tiles");
            await B.sleep(800);
            var got = chosen();
            document.querySelector(".quiet-close").click();
            await B.sleep(200);
            return got;
        }
        var alone = await openBoth(null), own = await openBoth(device, device);
        if (alone === own) throw new Error("a device of its own changes nothing in Add a Controller: " + own);
        var got = await openBoth(null, device);
        if (got !== own) faults.push("Add a Controller opened for a device in the same moment as the other page's has " + got + ", and alone " + own);
        got = await openBoth(device);
        if (got !== alone) faults.push("Add a Controller opened for no device in the same moment as the other page's for one has " + got + ", and alone " + alone);
        if (faults.length) throw new Error(faults.join(" || "));
        out.records.push({ line: 0, check: "a type bar and Add a Controller keep what they show while another page opens its own" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        if (frame) frame.remove();
        try {
            for (var i = made.length - 1; i >= 0; i--) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made[i] });
                await B.sleep(700);
            }
        } catch (e) { out.ok = false; }
    }
    return out;
})()
