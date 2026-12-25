// The page of a controller goes along when another controller is deleted. The
// address names a controller by its number, and those behind a deleted one move
// up by one (goAlong in shell/shell.js, SlotMoves in model/PageRoot.Shell.cs):
// - The third controller's page is the second's once the first is deleted, in
//   this page and in a second one, and both show the controller they showed.
// - The page stays where it is when a controller after it goes.
// - The page of a deleted controller gives way to Home.
// - A page that opens after a delete goes nowhere by it.
// The run makes four controllers with no device, on a box that lists none, and
// deletes what is left at the end. It hands back counts and types only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("MainWindow.xaml");
    var startHash = location.hash, frame = null;
    var TYPES = ["Xbox", "PlayStation", "Nintendo", "KeyboardMouse"];

    function rec(line, check) { out.records.push({ line: line, check: check }); }
    function types(shell) { return shell.navItems().map(function (n) { return shell.padOf(n.PadIndex).OutputType; }).join(); }
    function at(w) {
        var m = /^#\/pad\/(\d+)$/.exec(w.location.hash);
        return m ? +m[1] : w.location.hash;
    }
    // The type of the controller whose page a window shows, from its address
    // and from the button that stands lit in its sidebar.
    function shows(w) {
        var shell = w.BoxShell, n = at(w), pad = typeof n === "number" && shell.padOf(n - 1);
        return pad && w.document.getElementById("page-pad") && !w.document.getElementById("page-pad").hidden ? pad.OutputType : null;
    }
    async function remove(index, left) {
        M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: index });
        await B.waitFor(function () { return types(S) === left; }, 15000, "the controllers " + (left || "none") + " to be left");
        await B.sleep(700);
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 150000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems) && Array.isArray(r.SlotMoves); }, 20000, "the graph");
        if (S.navItems().length) throw new Error("the box lists a controller: run this where it lists none");
        for (var i = 0; i < TYPES.length; i++) {
            M.invoke(M.root(), "CreateController", { Type: TYPES[i], Device: null });
            await B.waitFor(function () { return S.navItems().length === i + 1 && types(S) === TYPES.slice(0, i + 1).join(); }, 30000, "the " + TYPES[i] + " controller");
        }

        B.step("two pages of the third controller");
        location.hash = "#/pad/3";
        await B.waitFor(function () { return shows(window) === TYPES[2]; }, 15000, "the third controller's page");
        frame = document.createElement("iframe");
        frame.style.cssText = "position:fixed;left:0;top:0;width:1200px;height:800px;opacity:0;pointer-events:none";
        frame.src = "/#/pad/3";
        document.body.appendChild(frame);
        var other = frame.contentWindow;
        await B.waitFor(function () {
            try { return other.BoxShell && other.padforge && other.padforge.model.root() && other.BoxShell.navItems().length === 4 && shows(other) === TYPES[2]; }
            catch (e) { return false; }
        }, 30000, "the third controller's page in a second page");
        await B.sleep(1000);

        B.step("the first controller goes");
        await remove(0, TYPES.slice(1).join());
        await B.waitFor(function () { return at(window) === 2 && shows(window) === TYPES[2]; }, 5000, "this page to go along to number 2 (it is at " + at(window) + ")");
        await B.waitFor(function () { return at(other) === 2 && shows(other) === TYPES[2]; }, 5000, "the second page to go along to number 2 (it is at " + at(other) + ")");
        rec(4887, "a controller's page goes along to its new number when one before it is deleted, in both open pages");

        B.step("the last controller goes");
        await remove(2, TYPES.slice(1, 3).join());
        if (at(window) !== 2 || at(other) !== 2 || shows(window) !== TYPES[2]) throw new Error("a delete after it moved a page: to " + at(window) + " and " + at(other));
        rec(4887, "a controller's page stays when one after it is deleted");

        B.step("the open one goes");
        await remove(1, TYPES[1]);
        await B.waitFor(function () { return at(window) === "#/home" && at(other) === "#/home"; }, 5000, "both pages to be on Home (they are at " + at(window) + " and " + at(other) + ")");
        rec(5009, "the page of a deleted controller gives way to Home, in both open pages");

        B.step("a page that opens after the deletes");
        frame.remove();
        frame = document.createElement("iframe");
        frame.style.cssText = "position:fixed;left:0;top:0;width:1200px;height:800px;opacity:0;pointer-events:none";
        frame.src = "/#/pad/1";
        document.body.appendChild(frame);
        other = frame.contentWindow;
        await B.waitFor(function () {
            try { return other.BoxShell && other.padforge && other.padforge.model.root() && shows(other) === TYPES[1]; }
            catch (e) { return false; }
        }, 30000, "the controller that is left in a new page");
        await B.sleep(1500);
        if (shows(other) !== TYPES[1] || at(other) !== 1) throw new Error("the new page went to " + at(other));
        rec(4887, "a page that opens after deletes takes none of them for its own");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (frame) frame.remove();
            var left = S.navItems().map(function (n) { return n.PadIndex; }).reverse();
            left.forEach(function (p) { M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: p }); });
            await B.waitFor(function () { return !S.navItems().length; }, 15000, "the controllers' delete");
        } catch (e) {
            out.ok = false;
            out.notes.push("the clean-up: " + String(e && e.message || e));
        }
        location.hash = startHash;
    }
    if (!out.ok) out.records = [];
    return out;
})()
