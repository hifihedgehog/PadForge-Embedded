// Presses a slider's thumb with the real mouse where the value stays as it is,
// and lets go off the slider and on it. A value from elsewhere waits while the
// thumb is held and shows once it is let go. So does the next one. Such a press
// raises no change, and Firefox and Safari's engine tell of its end with the
// release alone (pages/pad-kit.js, uiSlider). A drag back to where it began
// raises none either. Let go with its last move, it still sends its last value,
// though the box's answer to the one before comes first. The slider is the
// run's own, over a value the run holds itself, and nothing on the box changes.
(async function () {
    "use strict";
    var B = window.BoxClick, K = window.BoxPadKit, M = window.padforge && window.padforge.model;
    var out = B.result("pages/pad-kit.js"), src = null, host = null;

    function check(ok, why) { if (!ok) throw new Error(why); }

    try {
        await B.waitFor(function () { return M.root() && M.root().Main; }, 20000, "the page's data");
        var member = { Value: 50 }, hear = null, wrote = [];
        src = new K.Source();
        src.watch = function (obj, prop, fn) { hear = fn; };
        src.set = function (obj, prop, v) { wrote.push(v); };
        function tell(v) { member.Value = v; hear(v); }

        host = document.createElement("div");
        host.style.cssText = "position:fixed;z-index:9999;left:300px;top:300px;padding:20px;background:#345";
        document.body.appendChild(host);
        var slider = K.uiSlider(src, member, "Value", { min: 0, max: 100, tick: 50, snap: true, label: "Stand-in" });
        slider.style.width = "240px";
        host.appendChild(slider);
        window.BoxUI.upgrade(host);

        var ends = [["off the slider", 200], ["on the slider", 0]];
        for (var i = 0; i < ends.length; i++) {
            var where = "a press let go " + ends[i][0], down = ends[i][1];
            tell(50);
            var r = slider.getBoundingClientRect(), x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
            await B.mouse("mouseMoved", x, y, 0);
            await B.mouse("mousePressed", x, y, 1);
            tell(100);
            check(slider.value === "50", "a value from elsewhere moved the thumb in the hand to " + slider.value);
            if (down) await B.mouse("mouseMoved", x, y + down, 1);
            await B.mouse("mouseReleased", x, y + down, 0);
            await B.sleep(700);
            check(slider.value === "100", "after " + where + " the slider stands at " + slider.value + " for 100");
            tell(0);
            check(slider.value === "0", "after " + where + " the slider stands at " + slider.value + " for 0");
            check(!wrote.length, where + " wrote " + wrote.join(", "));
        }
        out.records.push({ line: 1284, check: "A slider shows a value from elsewhere after a press on its thumb that moved nothing" });

        // The frame in which the slider sends is the run's here, so that the
        // answer comes between the release and the frame.
        var frame = null;
        src.frame = function (fn) { frame = fn; };
        tell(50);
        r = slider.getBoundingClientRect();
        x = Math.round(r.left + r.width / 2);
        y = Math.round(r.top + r.height / 2);
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseMoved", Math.round(r.right) - 3, y, 1);
        check(slider.value === "100" && frame, "the drag took the slider to " + slider.value);
        frame();
        await B.mouse("mouseMoved", x, y, 1);
        check(slider.value === "50", "the drag back took the slider to " + slider.value);
        await B.mouse("mouseReleased", x, y, 0);
        tell(100);
        frame();
        check(wrote.join(", ") === "100, 50", "a drag back to where it began wrote " + wrote.join(", "));
        check(slider.value === "50", "after a drag back the slider stands at " + slider.value + " for 50");
        out.records.push({ line: 1284, check: "A slider dragged away and back sends the value it is let go at, though the box answers the one before it first" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        if (src) src.close();
        if (host) host.remove();
    }
    if (!out.ok) out.records = [];
    return out;
})()
