// Search from the title bar (Views/SearchPanel.xaml, Search/SearchService.cs,
// Search/SearchNavigator.cs), typed and opened as a person does.
//
// - Words find a setting on Settings, a card and a folded setting of a
//   controller's page, an option of a mapping row, a dialog, an extra, a
//   profile, a macro, a device, a controller, a section and a part of its page,
//   a page and Add Controller. Each line is read under its group with its second
//   line and value, then opened, by Enter or by the mouse. The page goes to the
//   place, the group, section or fold over it opens, the ring stands round it,
//   and what is there keeps its value. Enter gives the setting's input the focus
//   and the mouse leaves it.
// - Words that nothing matches give PadForge's line over the documentation's
//   result, which the run does not open. What the box leaves out is not found.
// - A second page, in a frame, searches at the same time in German: each page
//   shows its own words' results. German and English words find the language
//   setting there, and opening it goes to it.
// - The time from a letter to its results is taken for each letter of a word.
//
// The run makes a profile, a macro and a controller for the option, and one more
// where the box has none, and takes them away again. The Test Controller is on
// meanwhile. It leaves the box in English as it found it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, args = window.__boxClick || {};
    var out = B.result("Views/SearchPanel.xaml"), PROFILE = "Run Search Profile", MACRO = "Run Search Macro", TRIED = "padforge-language-load";
    var start = location.hash, frame = null, madePad = false, madeMacro = false, optionPad = -1, optionGone = false, lang0 = null, pad0 = -1, tab0 = null, plugins0 = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function pads() { return list(M.root().Pads).filter(Boolean); }
    function pad() { return pads().filter(function (p) { return p.PadIndex === pad0; })[0] || null; }
    function profile() { return list(settings().ProfileItems).filter(function (p) { return p && p.Name === PROFILE; })[0] || null; }
    function q(w, sel) { return w.document.querySelector(sel); }
    function text(el) { return el ? el.textContent.replace(/[\u2066-\u2069]/g, "").trim() : ""; }
    function must(ok, what) { if (!ok) throw new Error(what); }

    // Goes to a page and waits until it shows, and then for its parts to come to
    // rest. The page's change closes Search, and a browser can tell the page of
    // its new address more than a second late.
    async function to(hash, ms) {
        var there = location.hash === hash;
        function on(e) { if (e.newURL.slice(-hash.length) === hash) there = true; }
        window.addEventListener("hashchange", on);
        try {
            location.hash = hash;
            await B.waitFor(function () { return there; }, 15000, "the page to change to " + hash);
        } finally { window.removeEventListener("hashchange", on); }
        await B.sleep(ms);
    }

    // The words of the lines Search shows, each with its group.
    function lines(w) {
        var group = "", all = [], box = q(w, ".search-results");
        Array.prototype.forEach.call(box ? box.children : [], function (el) {
            if (el.classList.contains("search-group")) group = text(el);
            else if (el.classList.contains("search-row")) all.push({
                el: el, group: group, title: text(el.querySelector(".sr-title bdi")), qualifier: text(el.querySelector(".sr-qualifier")),
                where: text(el.querySelector(".sr-where")), value: text(el.querySelector(".sr-value"))
            });
        });
        return all;
    }

    async function open(w) {
        w = w || window;
        if (!q(w, ".search-query input")) {
            var button = q(w, "#tb-search");
            // The kit looks for what covers a control in this page alone.
            if (w === window) B.click(button, "the title bar's Search");
            else button.click();
        }
        return B.waitFor(function () { return q(w, ".search-query input"); }, 5000, "Search to open");
    }

    // Types words and waits for the box's answer to them, which draws the list
    // again. Hands back the milliseconds it took.
    async function type(words, w) {
        w = w || window;
        var input = await open(w), box = q(w, ".search-results"), drawn = null;
        var seen = new w.MutationObserver(function () { drawn = performance.now(); });
        seen.observe(box, { childList: true });
        var t = performance.now();
        input.value = words;
        input.dispatchEvent(new w.InputEvent("input", { bubbles: true, inputType: "insertText", data: words }));
        try { await B.waitFor(function () { return drawn !== null; }, 5000, "an answer"); } finally { seen.disconnect(); }
        return drawn - t;
    }

    function line(w, what, want) {
        var found = lines(w).filter(function (l) {
            return Object.keys(want).every(function (k) { return want[k] instanceof RegExp ? want[k].test(l[k]) : l[k] === want[k]; });
        });
        must(found.length > 0, what + " is not among the " + lines(w).length + " results");
        return found[0];
    }

    // Opens a line with Enter, moving the pick to it by the arrow keys, or
    // with the mouse, and waits for the landing.
    async function go(l, by, w) {
        w = w || window;
        var S = w.BoxShell, input = q(w, ".search-query input");
        function key(k) {
            var e = new w.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true });
            input.dispatchEvent(e);
        }
        // The list is drawn again when the other controllers have been read,
        // so the line is looked for by its words.
        function now() {
            return lines(w).filter(function (x) { return ["group", "title", "qualifier", "where"].every(function (k) { return x[k] === l[k]; }); })[0] || l;
        }
        S.landed = null;
        if (by === "Enter") {
            for (var i = 0; i < 40 && !now().el.classList.contains("selected"); i++) key("ArrowDown");
            must(now().el.classList.contains("selected"), "the arrows did not reach the line");
            key("Enter");
        } else {
            l = now();
            l.el.scrollIntoView({ block: "nearest" });
            B.reachable(l.el, "the line", { noScroll: true });
            l.el.dispatchEvent(new w.MouseEvent("mousedown", { button: 0, bubbles: true, cancelable: true }));
            l.el.dispatchEvent(new w.MouseEvent("mouseup", { button: 0, bubbles: true }));
        }
        must(!q(w, ".search-query"), "Search did not close");
    }
    async function landed(what, w) {
        w = w || window;
        var L = await B.waitFor(function () { return w.BoxShell.landed; }, 6000, what + " to be landed on");
        must(L.target, what + " was not found on its page");
        var ring = q(w, ".landing-ring"), r = L.target.getBoundingClientRect(), g = ring && ring.getBoundingClientRect();
        must(ring && Math.abs(g.top - (r.top - 5)) < 3 && Math.abs(g.width - (r.width + 10)) < 3, what + " is not ringed");
        must(r.top >= 0 && r.top < w.innerHeight, what + " is out of the view at " + Math.round(r.top));
        return L;
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () { return M.root() && settings() && list(settings().ProfileItems); }, 20000, "the graph");
        lang0 = settings().SelectedLanguage;
        must(/^en/.test(lang0), "the box is not in English");
        if (!pads().length) {
            M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
            madePad = true;
            await B.waitFor(function () { return pads().length; }, 10000, "a controller");
        }
        pad0 = pads()[0].PadIndex;
        tab0 = pad().SelectedConfigTab;
        M.invoke(settings(), "NewProfileCommand");
        var made = await B.waitFor(function () { return settings().ProfileDialog; }, 8000, "New Profile");
        M.invoke(made, "SaveButton_Click", { NameBoxText: PROFILE, ExecutablePaths: [], PollingRateBoxSelectedIndex: 0, PollingCustomBoxText: "", CustomPollingHz: null });
        await B.waitFor(function () { return !settings().ProfileDialog && profile(); }, 8000, "the run's profile");
        var n = list(pad().Macros).length;
        M.invoke(pad(), "AddMacroCommand");
        await B.waitFor(function () { return list(pad().Macros).length === n + 1 && pad().SelectedMacro; }, 8000, "the run's macro");
        madeMacro = true;
        M.set(pad().SelectedMacro, "Name", MACRO);
        await B.sleep(600);

        B.step("a setting on Settings, by Enter");
        await to("#/home", 800);
        var rate = (settings().SelectedPollingRateChoice || {}).Name;
        must(rate, "Settings names no polling rate");
        await type("polling rate");
        var l = line(window, "Polling Rate", { title: /^Polling Rate/, where: /Settings/ });
        must(l.value.length > 0, "Polling Rate shows no value");
        await go(l, "Enter");
        var L = await landed("Polling Rate");
        must(location.hash === "#/settings", "the page went to " + location.hash);
        must(L.target.contains(document.activeElement), "Enter did not give Polling Rate's input the focus");
        must((settings().SelectedPollingRateChoice || {}).Name === rate, "the landing changed the polling rate");
        out.records.push({ line: 84, check: "\"polling rate\" gives the setting under its group with its page and value, and Enter goes to Settings, opens its group, rings its row and gives its input the focus" });

        B.step("a setting under a card's title of the same words, and the settings only the box has");
        async function rowOf(words, title, value) {
            await type(words);
            var at = line(window, title, { title: title, where: /, /, value: value });
            await go(at, "Enter");
            var on = await landed(title);
            must(on.target.classList.contains("setting-row") && text(on.target).indexOf(title) >= 0, title + " landed on " + on.target.className);
            must(on.target.contains(document.activeElement), "Enter did not give " + title + "'s input the focus");
            // The page's change closes Search, so the next words wait for it.
            await B.sleep(600);
        }
        await rowOf("language", "Language", /./);
        await rowOf("keyboard layout", "Keyboard Layout", /./);
        await rowOf("use a display", "Use a Display", /^(On|Off)$/);
        // A wired Xbox 360 controller has a layout, whose picker stands beside
        // the Preset's.
        var preset0 = pad().ProfileId;
        M.set(pad(), "ProfileId", "xbox-360-wired");
        await B.waitFor(function () { return pad().Xbox360LayoutBar && pad().Xbox360LayoutBar.Shown; }, 8000, "the layout's picker");
        await type("layout");
        await go(line(window, "Layout", { title: "Layout", where: /#/ }), "Enter");
        L = await landed("Layout");
        var picker = L.target.querySelector("select[aria-label=Layout]");
        must(picker && L.target.contains(document.activeElement) && document.activeElement.getClientRects()[0].left > L.label.getBoundingClientRect().left, "Layout's picker has no focus");
        M.set(pad(), "ProfileId", preset0);
        await B.sleep(600);
        out.records.push({ line: 84, check: "\"language\" and \"keyboard layout\" each go to the row of the setting and not to its card's title, and \"use a display\" goes to the switch on Remote Play's page" });

        B.step("a card of a controller's page, by the mouse");
        await type("left thumbstick");
        l = line(window, "the Left Thumbstick card", { title: "Left Thumbstick", where: /Sticks/ });
        var held = document.activeElement;
        await go(l, "mouse");
        L = await landed("the Left Thumbstick card");
        must(location.hash === "#/pad/" + (pad0 + 1) && L.target.classList.contains("card-border"), "the card is not what was ringed");
        must(!L.target.contains(document.activeElement) && document.activeElement !== held, "the mouse gave the card the focus");
        await B.waitFor(function () { return pad().SelectedConfigTab === 3; }, 5000, "the box to be on the sticks' tab");

        B.step("a setting under a fold");
        await type("sensitivity y");
        l = line(window, "Sensitivity Y", { title: "Sensitivity Y", qualifier: /Right/ });
        await go(l, "Enter");
        L = await landed("Sensitivity Y");
        var fold = L.target.closest(".fold-part");
        must(fold && fold.classList.contains("expanded"), "the fold over Sensitivity Y is closed");
        must(L.target.contains(document.activeElement), "Sensitivity Y's input has no focus");
        out.records.push({ line: 146, check: "\"left thumbstick\" gives the card of a controller's page, and a click goes to it. \"sensitivity y\" gives each stick's own, told apart by its stick, and Enter opens the fold over the right stick's" });

        B.step("a dialog");
        await type("get profiles");
        l = line(window, "Get Profiles", { title: /^Get Profiles/, where: /Profiles/ });
        await go(l, "Enter");
        L = await landed("the button of Get Profiles");
        must(location.hash === "#/profiles" && !settings().GetProfilesDialog, "Search ran the button");

        B.step("an extra");
        await type("crosshair");
        l = line(window, "Crosshair", { title: "Crosshair" });
        await go(l, "Enter");
        await B.waitFor(function () { return location.hash.indexOf("#/extras") === 0 && window.padforge.extras.page("Crosshair"); }, 5000, "Crosshair's page");
        out.records.push({ line: 120, check: "\"get profiles\" goes to the button that opens the dialog and does not press it, and \"crosshair\" opens the extra's page" });

        B.step("a profile");
        await type("run search");
        must(lines(window).length >= 3, "the profile and the macro are not both found");
        l = line(window, "the run's profile", { title: PROFILE });
        await go(l, "mouse");
        await B.waitFor(function () { var x = BoxShell.landed; return location.hash === "#/profiles" && x && x.target && text(x.target).indexOf(PROFILE) >= 0; }, 6000, "the profile's card");

        B.step("a macro");
        M.set(pad(), "SelectedConfigTab", 2);
        await to("#/home", 800);
        await type("run search macro");
        l = line(window, "the run's macro", { title: MACRO });
        await go(l, "Enter");
        await B.waitFor(function () {
            return location.hash === "#/pad/" + (pad0 + 1) && pad().SelectedConfigTab === 1 && pad().SelectedMacro && pad().SelectedMacro.Name === MACRO && BoxShell.landed;
        }, 6000, "the macro on its controller's page");
        out.records.push({ line: 130, check: "a profile and a macro are found by their names. The profile's card comes into view and the macro's page opens with it picked" });

        B.step("a device that the Devices page hides");
        var E = M.root().Live.Engine, D = M.root().Devices, TEST = "Test Controller";
        plugins0 = { EnablePlugins: E.EnablePlugins, TestControllerOn: E.TestControllerOn };
        must(plugins0.TestControllerOn !== true, "the Test Controller is on before the run");
        M.set(E, "EnablePlugins", true);
        M.set(E, "TestControllerOn", true);
        var row = await B.waitFor(function () { return list(D.Devices).filter(function (r) { return r && r.Name === TEST; })[0] || list(D.Devices).filter(function (r) { return r && r.ProductName === TEST; })[0]; }, 15000, "the Test Controller's row");
        await to("#/devices", 1200);
        M.set(D, "SearchText", "zzqqxx");
        M.set(D, "SelectedDevice", null);
        await B.sleep(1000);
        await type("test controller");
        l = line(window, "the device", { title: TEST, group: "Devices" });
        var asks = B.asks(["SetPicked"]);
        await go(l, "Enter");
        await B.waitFor(function () { return BoxShell.landed; }, 6000, "the device to be landed on");
        await B.sleep(500);
        var picks = asks.stop().length;
        must(location.hash === "#/devices" && BoxShell.landed.target && BoxShell.landed.target.getClientRects().length === 1, "the device's row does not show");
        must(D.SelectedDevice === row && D.SearchText === "" && picks === 1, "the device is not picked once: " + picks + " picks");
        out.records.push({ line: 130, check: "a device that the Devices page's own search hides is found by its name, and Enter empties that search and picks the device, once" });

        B.step("an option of the open row, while its group is folded");
        var had = pads().map(function (p) { return p.PadIndex; });
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(row.InstanceGuid) });
        var own = await B.waitFor(function () { return pads().filter(function (p) { return had.indexOf(p.PadIndex) < 0; })[0]; }, 10000, "the option's controller");
        optionPad = own.PadIndex;
        await B.waitFor(function () { return list(own.MappedDevices).length === 1; }, 10000, "the controller to hold the device");
        await to("#/pad/" + (optionPad + 1), 1500);
        async function option() {
            await type("invert");
            await go(line(window, "a row's Invert", { title: "Invert", where: /options$/ }), "Enter");
            return landed("a row's Invert");
        }
        L = await option();
        var details = L.target.closest(".pm-details"), band = Array.prototype.filter.call(document.querySelectorAll(".pm-band"), function (b) {
            return details && b.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING;
        }).pop();
        must(details && band && band.getAttribute("aria-expanded") === "true", "Invert is not in an open row of an open group");
        var cat = band.getAttribute("data-cat"), at = L.go.row;
        function bandNow() { return document.querySelector('.pm-band[data-cat="' + cat + '"]'); }
        B.click(band, "the group's band");
        await B.waitFor(function () { return bandNow().getAttribute("aria-expanded") === "false" && !document.querySelector(".pm-details"); }, 5000, "the group to fold");
        L = await option();
        must(L.go.row === at && L.target.closest(".pm-details") && bandNow().getAttribute("aria-expanded") === "true", "Search did not open the folded group of the open row");
        M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: optionPad });
        await B.waitFor(function () { return !pads().some(function (p) { return p.PadIndex === optionPad; }); }, 10000, "the option's controller to go");
        optionPad = -1;
        optionGone = true;
        await to("#/pad/" + (pad0 + 1), 1000);
        out.records.push({ line: 190, check: "\"invert\" gives an option of a mapping row, and Enter goes to it in the row's details, also when the group of that open row is folded" });

        B.step("a controller, a section, a part, a page and Add Controller");
        async function opens(words, what, want, shows) {
            await type(words);
            await go(line(window, what, want), "Enter");
            await B.waitFor(shows, 6000, what + " to show");
            // The page's change closes Search, so the next words wait for it.
            await B.sleep(600);
        }
        var here = "#/pad/" + (pad0 + 1), P = window.padforge.pad;
        await opens("macros", "Macros & Menus", { title: /^Macros & Menus$/, where: /#/ }, function () { return location.hash === here && P.picked === 5; });
        await opens("list", "the List part", { title: "List" }, function () { return location.hash === here && pad().SelectedConfigTab === 2; });
        await opens("profiles", "the Profiles page", { title: "Profiles", group: "Pages" }, function () { return location.hash === "#/profiles"; });
        var name = pad().OutputTypeDisplayName + " #" + pad().TypeInstanceLabel;
        await opens(name, "the controller", { group: "Controllers" }, function () { return location.hash === here; });
        await opens("add controller", "Add Controller", { title: "Add Controller" }, function () { return q(window, ".shell-dialog-frame.add") && !q(window, ".search-query"); });
        BoxShell.closeDialog(true);
        out.records.push({ line: 57, check: "a controller, a section and a part of its page, a page and Add Controller are found by their names, and Enter opens each" });

        B.step("words that find nothing");
        await type("zzqqxx");
        var none = q(window, ".search-none"), rows = lines(window);
        must(!none.hidden && text(none).indexOf("zzqqxx") >= 0, "no line says that nothing matches");
        must(rows.length === 1 && rows[0].title.indexOf("zzqqxx") >= 0, "the documentation is not the one result");
        var left = ["hidhide", "system tray", "game mods", "freetrack", "screen area", "add a plugin"];
        for (var i = 0; i < left.length; i++) {
            await type(left[i]);
            must(lines(window).length === 1, "\"" + left[i] + "\" finds " + (lines(window).length - 1) + " results");
        }
        out.records.push({ line: 100, check: "words that nothing matches give the line and the documentation's result alone, and so do the names of " + left.length + " parts the box leaves out" });

        B.step("a long text pasted by mistake");
        await type(new Array(100001).join("x"));
        must(lines(window).length === 1, "a text of 100000 letters finds " + lines(window).length + " results");

        B.step("the time a letter takes");
        var word = "controller rumble", times = [];
        await type("");
        for (i = 1; i <= word.length; i++) times.push(await type(word.slice(0, i)));
        var sum = times.reduce(function (a, b) { return a + b; }, 0), most = Math.max.apply(null, times);
        out.notes.push("a letter to its results: " + (sum / times.length).toFixed(1) + " ms on average, " + most.toFixed(1) + " at most, over " + times.length + " letters");
        must(sum / times.length < 150, "a letter takes " + Math.round(sum / times.length) + " ms");

        B.step("a second page in German");
        try { sessionStorage.setItem(TRIED, "de"); } catch (e) { }
        M.set(settings(), "SelectedLanguage", "de");
        await B.waitFor(function () { return settings().SelectedLanguage === "de"; }, 10000, "German");
        frame = document.createElement("iframe");
        frame.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100vh;border:0;z-index:100000;pointer-events:none;background:#000";
        frame.src = "/#/home";
        document.body.appendChild(frame);
        var w = frame.contentWindow;
        await B.waitFor(function () { w = frame.contentWindow; return w.BoxWords && w.BoxWords.language && w.BoxWords.language.culture === "de" && w.padforge && w.padforge.model && w.padforge.model.root(); }, 20000, "the frame's page in German");
        await B.sleep(1000);
        await type("sprache", w);
        l = line(w, "Sprache", { title: "Sprache" });
        var both = await Promise.all([type("deadzone"), type("lupe", w)]);
        must(lines(w).some(function (x) { return /lupe/i.test(x.title); }), "\"lupe\" does not find the magnifier in German");
        must(!lines(window).some(function (x) { return /lupe/i.test(x.title); }) && lines(window).length > 1, "one page shows the other's results");
        await type("language", w);
        l = line(w, "Sprache by its English word", { title: "Sprache" });
        await go(l, "Enter", w);
        L = await landed("Sprache", w);
        must(w.location.hash === "#/settings" && text(L.label) === "Sprache", "the frame landed elsewhere");
        out.records.push({ line: 60, check: "two pages search at once and each shows its own results. In German, \"sprache\" and the English \"language\" both find the language setting, and Enter goes to it" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    }
    // Everything the run made goes, and the language goes back.
    try {
        if (frame) frame.remove();
        var esc = q(window, ".search-query .key-chip");
        if (esc) esc.click();
        if (profile()) {
            M.invoke(settings(), "DeleteProfileCommand", profile());
            await B.waitFor(function () { return !profile(); }, 20000, "the run's profile to go");
        }
        if (had && optionPad === -1 && !optionGone) optionPad = (await B.waitFor(function () { return pads().filter(function (p) { return had.indexOf(p.PadIndex) < 0; })[0]; }, 30000, "the option's controller")).PadIndex;
        if (optionPad >= 0) M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: optionPad });
        if (madePad && pad0 < 0) pad0 = (await B.waitFor(function () { return pads()[0]; }, 30000, "the run's controller")).PadIndex;
        if (plugins0) ["TestControllerOn", "EnablePlugins"].forEach(function (p) { M.set(M.root().Live.Engine, p, plugins0[p]); });
        if (madePad) M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: pad0 });
        else if (madeMacro && pad()) {
            var mine = function () { return list(pad().Macros).filter(function (m) { return m && m.Name === MACRO; })[0]; };
            for (var k = 0; k < 5 && mine(); k++) {
                var gone = mine().$id;
                M.set(pad(), "SelectedMacro", mine());
                await B.waitFor(function () { return pad().SelectedMacro && pad().SelectedMacro.$id === gone; }, 5000, "the run's macro picked");
                M.invoke(pad(), "RemoveMacroCommand");
                await B.waitFor(function () { return !mine() || mine().$id !== gone; }, 20000, "the run's macro to go");
            }
            if (tab0 !== null) M.set(pad(), "SelectedConfigTab", tab0);
        }
        // The language goes last: the box writes every word again for it, and a
        // change sent then waits for that.
        if (lang0 !== null && settings().SelectedLanguage !== lang0) {
            M.invoke(settings(), "ResetSettingCommand", "SelectedLanguage");
            try { await B.waitFor(function () { return settings().SelectedLanguage === lang0; }, 15000, ""); } catch (e) { M.set(settings(), "SelectedLanguage", lang0); }
            await B.waitFor(function () { return settings().SelectedLanguage === lang0; }, 20000, "the box's own language");
        }
        try { sessionStorage.removeItem(TRIED); } catch (e) { }
        await B.sleep(800);
        location.hash = start;
    } catch (e) {
        out.ok = false;
        out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
    }
    return out;
})();
