// Checks the controller preview over What Comes Across on Get Profiles'
// Community tab (Views/WorkshopControllerPreview.xaml and its code): the pad
// a config was made for, its bound controls lit, and the words beside them.
//
// The box needs no internet. page-check/workshop-cache.py fills PadForge's
// cache with a made-up game first, whose configs are the files it was given,
// and the run searches for that game. Any files do. A Steam Deck's, a
// DualSense's and one with two layers or more show the most.
//
// Each config is picked by a press, and the picture is held against what the
// box sends for it (ControllerPreviewPicture):
// - The frame shows while there is a picture, 200 tall, with the counts 12
//   under it, also when it does not show.
// - The pad at rest is the triggers, the body over them, and the sticks and
//   the printed marks over that, each where the box places it, dimmed as one.
// - Each lit control's art stands where the box places it, in the callout tone
//   of the look, and the box serves each file.
// - Each callout has its words at 12, on the side its control is nearest, in
//   the order from the top, inside the frame and at least 12 apart, with its
//   tick on the control's edge. The words are what the pane's rows name.
// - A layer's chip and a Becomes choice draw the picture again, and a config
//   with no layer on has nothing to light and no frame.
// - In a light look, at 800 and at 390 wide, the same holds, and the pad
//   keeps a width there that shows it. The words keep a room of 80 beside it,
//   and the layers' chips stay inside the pane.
//
// The script reads no words of a language, so it runs under any. The notes
// give counts and sizes.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {}, out = B.result("Views/WorkshopControllerPreview.xaml");
    var GAME = "page-check pads", was = null, theme = null, seen = 0, empty = 0, sized = false;

    function list(v) { return Array.isArray(v) ? v : []; }
    function q(sel) { return document.querySelector(".pr-dialog.gp-dialog " + sel); }
    function qa(sel) { return Array.prototype.slice.call(document.querySelectorAll(".pr-dialog.gp-dialog " + sel)); }
    function shown(n) { return !!n && n.getClientRects().length > 0; }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function dialog() { return settings().GetProfilesDialog; }
    function panel() { var d = dialog(); return d && d.CommunityPanelControl; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function near(a, b, what, by) { check(Math.abs(a - b) <= (by || 0.75), what + " is " + a.toFixed(2) + ", not " + b.toFixed(2)); }
    function picture(name) { if (args.shots && typeof window.cdpShot === "function") window.cdpShot(JSON.stringify({ name: (args.name || "") + name })); return B.sleep(args.shots ? 400 : 0); }
    function type(box, words) {
        for (var i = 0; i < words.length; i++) {
            box.value += words[i];
            box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: words[i] }));
        }
    }
    async function served(path) {
        var r = await fetch(path);
        return r.ok && /^image\//.test(r.headers.get("content-type") || "");
    }

    // The pane's bar comes and goes with its rows, and the picture is laid
    // out again for the width that leaves, so a read waits for it to stand.
    async function stands() {
        var last = "", since = Date.now();
        await B.waitFor(function () {
            var e = q(".gp-preview-body"), now = q(".gp-preview").getBoundingClientRect().width + " " + (e ? e.getAttribute("transform") : "");
            if (now !== last) { last = now; since = Date.now(); }
            return Date.now() - since > 250;
        }, 5000, "the picture to stand");
    }

    // The picture on the page against the box's.
    async function holds(what) {
        await stands();
        var p = panel(), pic = p.ControllerPreviewPicture, frame = q(".gp-preview"), stats = q(".gp-stats").getBoundingClientRect();
        if (!pic) {
            check(!shown(frame), what + ": the frame shows with nothing to light");
            near(stats.top - q(".gp-result").getBoundingClientRect().top + q(".gp-result").scrollTop, 12, what + ": the counts' place with no picture");
            empty++;
            return null;
        }
        check(shown(frame), what + ": no picture shows");
        var f = frame.getBoundingClientRect(), stage = q(".gp-preview-stage").getBoundingClientRect(), calls = list(pic.Callouts);
        near(f.height, 200, what + ": the frame's height");
        near(stats.top - f.bottom, 12, what + ": the room over the counts");
        check(calls.length > 0, what + ": the box sends a picture with no control");
        var under = list(pic.Under), over = list(pic.Over), rest = qa(".gp-preview-body image"), body = rest[under.length];
        check(rest.length === under.length + 1 + over.length, what + ": the pad at rest has " + rest.length + " pictures, not " + (under.length + 1 + over.length));
        check(over.length >= 2, what + ": the pad at rest has no sticks");
        check(body.getAttribute("href") === "/img/" + pic.Image, what + ": the body is another's");
        check(await served(body.getAttribute("href")), what + ": the box does not serve the body");
        var pad = body.getBoundingClientRect(), scale = pad.width / pic.Width, parts = under.concat([null], over);
        for (var k = 0; k < parts.length; k++) {
            if (!parts[k]) continue;
            var part = rest[k].getBoundingClientRect(), at = parts[k];
            check(rest[k].getAttribute("href") === "/img/" + at.Image && await served("/img/" + at.Image), what + ": a part at rest is missing, " + at.Image);
            near(part.left, pad.left + at.X * scale, what + ": the left of " + at.Image);
            near(part.top, pad.top + at.Y * scale, what + ": the top of " + at.Image);
            near(part.width, at.Width * scale, what + ": the width of " + at.Image);
        }
        near(pad.height, pic.Height * scale, what + ": the pad's height");
        near(pad.left - stage.left, stage.right - pad.right, what + ": the pad's middle");
        check(scale <= 1.001 && pad.top >= stage.top + 3 && pad.bottom <= stage.bottom - 7, what + ": the pad leaves the frame");
        check(pad.width > 40, what + ": the pad is " + pad.width.toFixed(0) + " wide");
        check(getComputedStyle(q(".gp-preview-body")).opacity === "0.5", what + ": the body is not at half strength");

        var lit = qa(".gp-lit rect"), masks = qa(".gp-preview-art mask image"), drawn = calls.filter(function (c) { return c.Image; });
        check(lit.length === drawn.length && masks.length === drawn.length, what + ": " + lit.length + " controls are lit, not " + drawn.length);
        var tone = getComputedStyle(document.documentElement).getPropertyValue("--EmberCalloutColor").trim();
        var probe = document.createElement("span");
        probe.style.color = tone;
        document.body.appendChild(probe);
        var rgb = getComputedStyle(probe).color;
        probe.remove();
        for (var i = 0; i < drawn.length; i++) {
            var r = lit[i].getBoundingClientRect(), c = drawn[i];
            near(r.left, pad.left + c.X * scale, what + ": the left of lit control " + i + ", " + c.Image);
            near(r.top, pad.top + c.Y * scale, what + ": a lit control's top");
            near(r.width, c.Width * scale, what + ": a lit control's width");
            check(getComputedStyle(lit[i]).fill === rgb, what + ": a lit control is " + getComputedStyle(lit[i]).fill + ", not " + rgb);
            check(masks[i].getAttribute("href") === "/img/" + c.Image && await served("/img/" + c.Image), what + ": a lit control's art is missing");
        }

        var words = qa(".gp-callout"), ticks = qa(".gp-tick").map(function (t) { return t.getBoundingClientRect(); });
        check(words.length === calls.length && ticks.length === calls.length, what + ": " + words.length + " callouts for " + calls.length);
        check(qa(".gp-leader").length === 2 * calls.length, what + ": a leader is missing");
        // The page draws the left side and then the right, each from the top.
        function left(c) { return c.X + c.Width / 2 < pic.Width / 2; }
        var order = [];
        [true, false].forEach(function (side) {
            order = order.concat(calls.filter(function (c) { return left(c) === side; }).sort(function (a, b) { return a.Y + a.Height / 2 - b.Y - b.Height / 2; }));
        });
        var targets = {};
        list(p.ManifestRows).forEach(function (row) { if (row && row.Target) targets[row.Target] = true; });
        var cut = 0, last = null;
        order.forEach(function (c, n) {
            var e = words[n], r = e.getBoundingClientRect(), t = ticks[n], mid = (r.top + r.bottom) / 2;
            check(e.textContent === c.Text, what + ": callout " + n + " has other words");
            check(!c.Text || c.Text.split(", ").every(function (w) { return targets[w]; }) || targets[c.Text] || Object.keys(targets).some(function (w) { return w.indexOf(", ") > 0 && c.Text.indexOf(w) >= 0; }), what + ": callout " + n + " names nothing of the rows");
            check(getComputedStyle(e).fontSize === "12px", what + ": the words are not at 12");
            if (left(c)) check(r.right <= pad.left - 13, what + ": words on the left reach the pad");
            else check(r.left >= pad.right + 13, what + ": words on the right reach the pad");
            check(r.left >= stage.left - 0.5 && r.right <= stage.right + 0.5, what + ": words leave the frame at a side");
            check(mid >= stage.top + 5.5 && mid <= stage.bottom - 5.5, what + ": words leave the frame at " + (mid - stage.top).toFixed(1));
            if (last !== null && left(order[n - 1]) === left(c)) check(mid - last >= 11.9, what + ": two lines are " + (mid - last).toFixed(1) + " apart");
            last = mid;
            near((t.left + t.right) / 2, pad.left + (left(c) ? c.X : c.X + c.Width) * scale, what + ": a tick's place across");
            near((t.top + t.bottom) / 2, pad.top + (c.Y + c.Height / 2) * scale, what + ": a tick's place down");
            if (e.scrollWidth > e.clientWidth + 1) cut++;
        });
        seen++;
        return { pic: pic, note: pic.Image.split("/")[1] + " " + pad.width.toFixed(0) + " by " + pad.height.toFixed(0) + ", " + calls.length + " callouts (" + order.filter(left).length + " left), " + cut + " cut" };
    }

    // Get Profiles on Community, with the made-up game's configs.
    async function open() {
        B.click(await B.waitFor(function () { return document.querySelector(".pr-head .pr-get"); }, 15000, "Get Profiles"), "Get Profiles");
        await B.waitFor(function () { return qa(".gp-tabs .segment").length > 1; }, 10000, "the dialog");
        B.click(qa(".gp-tabs .segment")[1], "Community");
        await B.waitFor(function () { return panel() && dialog().CommunityPanelVisible === true && document.querySelector(".pr-dialog.gp-dialog").getAnimations().length === 0; }, 5000, "the Community tab");
        if (panel().ColdPanelVisible === true) B.click(await B.waitFor(function () { var b = q(".gp-enable"); return shown(b) && b; }, 5000, "Enable Community Configs"), "Enable Community Configs");
        type(await B.waitFor(function () { var i = q(".gp-search-games input"); return shown(i) && i; }, 5000, "the search box"), GAME);
        await B.waitFor(function () { return list(panel().Games).length === 1 && qa(".gp-game")[0]; }, 25000, "the made-up game, which workshop-cache.py puts in the cache");
        B.click(qa(".gp-game")[0], "the game");
        await B.waitFor(function () { return list(panel().Configs).length > 0 && panel().ConfigsLoadingPanelVisible !== true && qa(".gp-config").length === list(panel().Configs).length; }, 25000, "the configs");
    }

    async function pick(at) {
        var row = qa(".gp-config")[at];
        row.scrollIntoView({ block: "nearest" });
        row.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
        await B.waitFor(function () { return panel().ConfigListSelectedIndex === at; }, 5000, "config " + (at + 1) + " to be picked");
        await B.waitFor(function () { return panel().ManifestResultPanelVisible === true || panel().ManifestErrorPanelVisible === true; }, 30000, "the pane of config " + (at + 1));
        check(panel().ManifestErrorPanelVisible !== true, "config " + (at + 1) + ": " + panel().ManifestErrorBodyText);
        await B.sleep(150);
    }
    async function redrawn(before, what) {
        await B.waitFor(function () { return panel().ControllerPreviewPicture !== before; }, 8000, what + " to draw the picture again");
        await B.sleep(100);
    }

    try {
        if (!B || !M) throw new Error("no kit or no model");
        B.deadline(args.limitMs || 110000);
        await B.waitFor(function () { return settings(); }, 15000, "the box's settings");
        was = settings().EnableCommunityConfigLookup === true;
        await open();
        check(!shown(q(".gp-preview")), "a picture shows with no config picked");

        var layered = -1, played = -1, got, i;
        for (i = 0; i < list(panel().Configs).length; i++) {
            B.step("config " + (i + 1));
            await pick(i);
            got = await holds("config " + (i + 1));
            out.notes.push((i + 1) + ": " + (got ? got.note : "nothing to light"));
            await picture("preview-" + (i + 1));
            if (got && layered < 0 && list(panel().PresetChips).length > 1) layered = i;
            if (got && played < 0 && panel().Becomes_PlayStationIsEnabled === true) played = i;
        }
        check(seen > 0, "no config had a control to light");

        if (played >= 0) {
            await pick(played);
            var one = panel().ControllerPreviewPicture;
            B.click(qa(".gp-across .segment")[1], "PlayStation");
            await redrawn(one, "Becomes");
            check(await holds("PlayStation"), "Becomes took the picture away");
            one = panel().ControllerPreviewPicture;
            B.click(qa(".gp-across .segment")[0], "Xbox");
            await redrawn(one, "Becomes");
        }
        if (layered >= 0) {
            await pick(layered);
            var chips = qa(".gp-layers .gp-chip").length, before = panel().ControllerPreviewPicture;
            for (i = 0; i < chips; i++) {
                var last = panel().ControllerPreviewPicture;
                B.click(qa(".gp-layers .gp-chip")[i], "a layer's chip");
                if (last) await redrawn(last, "a layer's chip");
                got = await holds("with " + (i + 1) + " layers off");
            }
            check(!got, "a config with every layer off still has a picture");
            for (i = 0; i < chips; i++) {
                B.click(qa(".gp-layers .gp-chip")[i], "a layer's chip again");
                await B.sleep(500);
            }
            got = await holds("with every layer on again");
            check(got && list(got.pic.Callouts).length === list(before.Callouts).length, "the layers did not bring the picture back");
            out.notes.push("a config with " + chips + " layers lost its picture with the last one off and has it back");
        }

        // The other look, which is picked with the dialog shut, since the
        // window behind an open one takes nothing. Then a phone's width.
        M.invoke(dialog(), "Cancel");
        await B.waitFor(function () { return !dialog(); }, 5000, "the dialog to close");
        theme = settings().SelectedThemeIndex;
        M.set(settings(), "SelectedThemeIndex", theme === 1 ? 0 : 1);
        await B.waitFor(function () { return M.root().Look.Theme === (theme === 1 ? "Dark" : "Light"); }, 10000, "the other look");
        await open();
        await pick(Math.max(0, layered));
        await holds("the other look");
        await picture("preview-look");
        sized = true;
        for (var wide of [800, 390]) {
            await B.viewSize(wide, 844);
            await B.sleep(600);
            q(".gp-preview").scrollIntoView({ block: "center" });
            await B.sleep(200);
            got = await holds(wide + " wide");
            out.notes.push(wide + " wide: " + (got ? got.note : "nothing"));
            var room = Math.min.apply(null, qa(".gp-callout").map(function (e) { return parseFloat(e.style.maxWidth); }));
            check(room >= 80, wide + " wide: the words have " + room.toFixed(0) + " beside the pad");
            var pane = q(".gp-across").getBoundingClientRect();
            qa(".gp-layers .gp-chip").forEach(function (e) {
                var r = e.getBoundingClientRect();
                check(r.left >= pane.left && r.right <= pane.right, wide + " wide: a layer's chip leaves the pane");
            });
            await picture("preview-" + wide);
        }
        out.notes.push(seen + " pictures read, " + empty + " times none");
        out.records.push({ line: 5, check: "The pad a config was made for, its bound controls lit in the callout tone, and beside it what each does, on the side and level each control has, inside the frame. A layer and Becomes draw it again. With nothing to light there is no frame. It holds in the other look, and at 800 and 390 wide, where the words keep their room and the layers' chips wrap inside the pane" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
        await picture("preview-fault");
    }
    try {
        if (sized) await B.viewSize();
        if (dialog()) M.invoke(dialog(), "Cancel");
        await B.waitFor(function () { return !dialog(); }, 5000, "the dialog to close");
        if (theme !== null) M.set(settings(), "SelectedThemeIndex", theme);
        if (was !== null) {
            M.set(settings(), "EnableCommunityConfigLookup", was);
            await B.waitFor(function () { return (settings().EnableCommunityConfigLookup === true) === was; }, 5000, "the switch to go back");
        }
    } catch (e2) {
        out.ok = false;
        out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e2 && e2.message || e2);
    }
    if (!out.ok) out.records = [];
    return out;
})()
