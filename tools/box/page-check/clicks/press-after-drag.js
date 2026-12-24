// Drags one thing onto another with the real mouse and the browser's own
// drag and drop, and then presses the button elsewhere. What listens for a
// press hears of that first press once, with its place and its button, takes
// the mouse to itself (setPointerCapture) as a slider's thumb does, hears the
// move and the release, and gets its click. So does the second press. Safari's
// engine tells of the first one with mousedown alone (shell/shell.js,
// pressAfterDrag). A listener that takes that press hears no mousedown after
// it, and a press that closes a list, which a key opened after the drag,
// clicks nothing under it (controls/controls.js, restOfPress). The run draws
// its own boxes and changes nothing on the box.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("shell/shell.js"), made = [], heard = [], dropped = false;

    function check(ok, why) { if (!ok) throw new Error(why); }
    function box(left) {
        var d = document.createElement("div");
        d.style.cssText = "position:fixed;top:300px;width:200px;height:60px;z-index:9999;left:" + left + "px;background:#345";
        document.body.appendChild(d);
        made.push(d);
        return d;
    }
    async function carry() {
        dropped = false;
        await B.dragHold(true);
        await B.mouse("mouseMoved", 340, 320, 0);
        await B.mouse("mousePressed", 340, 320, 1);
        window.cdpMouse(JSON.stringify({ type: "mouseMoved", x: 352, y: 324, button: "left", buttons: 1, clickCount: 0 }));
        await B.sleep(100);
        window.cdpMouse(JSON.stringify({ type: "mouseMoved", x: 372, y: 326, button: "left", buttons: 1, clickCount: 0 }));
        await B.sleep(200);
        await B.dragEvent("dragEnter", 780, 330);
        await B.dragEvent("dragOver", 790, 334);
        await B.dragEvent("drop", 790, 334);
        check(dropped, "the drag dropped nothing");
        await B.dragHold(false);
        await B.sleep(300);
    }
    async function click(x, y) {
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
        await B.sleep(100);
    }
    async function press(times) {
        heard = [];
        await B.mouse("mouseMoved", 560, 500, 0);
        await B.mouse("mousePressed", 560, 500, 1);
        await B.mouse("mouseMoved", 860, 520, 1);
        await B.mouse("mouseReleased", 860, 520, 0);
        await B.sleep(100);
        check(heard.join(", ") === "pointerdown 560,500 1, pointermove 860,520 1, pointerup 860,520 0", "press " + times + " after the drag gave " + heard.join(", "));
    }

    try {
        await B.waitFor(function () { return M.root() && M.root().Main; }, 20000, "the page's data");
        var source = box(300), target = box(700), ear = box(500);
        ear.style.top = "480px";
        source.draggable = true;
        source.addEventListener("dragstart", function (e) { e.dataTransfer.effectAllowed = "link"; e.dataTransfer.setData("text/x-try", "1"); });
        target.addEventListener("dragover", function (e) { e.preventDefault(); e.dataTransfer.dropEffect = "link"; });
        target.addEventListener("drop", function (e) { e.preventDefault(); dropped = true; });
        ear.addEventListener("pointerdown", function (e) { ear.setPointerCapture(e.pointerId); });
        ["pointerdown", "pointermove", "pointerup"].forEach(function (t) {
            ear.addEventListener(t, function (e) {
                // Safari's engine gives a move at the press's place first.
                if (t !== "pointermove" || heard.length) heard.push(t + " " + Math.round(e.clientX) + "," + Math.round(e.clientY) + " " + e.buttons);
            });
        });
        for (var round = 1; round < 3; round++) {
            await carry();
            await press(1);
            await press(2);
        }
        out.records.push({ line: 1291, check: "The first press after a drag is heard once, with its place and button, and holds the mouse until its release" });

        var taker = box(500), after = [];
        taker.style.top = "560px";
        taker.addEventListener("pointerdown", function (e) { e.preventDefault(); after.push("pointerdown"); });
        taker.addEventListener("mousedown", function () { after.push("mousedown"); });
        await carry();
        await click(560, 580);
        check(after.join(", ") === "pointerdown", "a press that its listener took gave " + after.join(", "));
        out.records.push({ line: 1291, check: "The first press after a drag raises no mousedown once a listener has taken it" });

        var list = document.createElement("select"), under = document.createElement("button"), clicks = 0;
        list.setAttribute("data-ui", "ComboBox");
        ["One", "Two"].forEach(function (w) { list.appendChild(new Option(w)); });
        var host = box(900), plate = box(500);
        host.appendChild(list);
        window.BoxUI.upgrade(host);
        plate.style.top = "640px";
        plate.appendChild(under);
        under.textContent = "Under";
        under.style.cssText = "width:100%;height:100%";
        under.addEventListener("click", function () { clicks++; });
        await carry();
        var combo = list.boxCombo.box;
        combo.focus();
        combo.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", code: "ArrowDown", altKey: true, bubbles: true, cancelable: true }));
        check(combo.getAttribute("aria-expanded") === "true", "Alt and Down opened no list");
        await click(560, 660);
        check(combo.getAttribute("aria-expanded") === "false", "the press outside left the list open");
        check(!clicks, "the press that closed the list clicked the button under it");
        await click(580, 670);
        check(clicks === 1, "the press after it clicked the button " + clicks + " times");
        out.records.push({ line: 1291, check: "The first press after a drag closes an open list and clicks nothing under it" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        made.forEach(function (d) { d.remove(); });
    }
    if (!out.ok) out.records = [];
    return out;
})()
