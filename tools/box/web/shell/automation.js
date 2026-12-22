// Automation over every page: the card that asks the user about a program
// (Views/AutomationRequestCard.xaml and .xaml.cs at bb59658c8) and the title
// bar's connected mark (MainWindow.xaml 132-168, ShowConnectedMark and
// ConnectedMark_Click, MainWindow.Automation.cs 238-256). The box holds what
// both show: Live.Engine.AutomationRequestCard, whose Shown is the question
// or null, and the root's ConnectedMark. The Automation page itself is
// pages/extras-automation.js's.
(function (global) {
    "use strict";

    var S = global.BoxShell, UI = global.BoxUI, M = global.padforge && global.padforge.model;
    var h = S.h;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key).
    var W = BoxWords({
        Common_PadForge: "PadForge", // 127
        Extras_Automation_Card_Waiting: "Waiting for You" // 671
    });

    function known(o) { return o && typeof o === "object" ? o : null; }
    function str(x) { return typeof x === "string" ? x : ""; }

    // Extras on Automation's page, which the mark's click and Profiles'
    // Open Automation show (OpenExtra, MainWindow.xaml.cs 405 and
    // MainWindow.Automation.cs 256).
    S.openAutomation = function () {
        S.extrasOpenKey = "Automation";
        S.go("#/extras");
    };

    // The card
    // It stands at the bottom right over every page, 8 in from the corner
    // past the room its shadow takes (AutomationRequestCard.xaml 35,
    // CornerGap, .xaml.cs 43), and asks the oldest question that waits. It
    // never takes the focus, nor do its buttons, so what the person types
    // goes on where it went. The Automation page's Waiting for You card is
    // where a keyboard answers (AutomationRequestCard.xaml 28-30). While a
    // modal dialog is open the card is hidden and its time runs on
    // (.xaml.cs 176-183): a dialog turns off all else on the page
    // (pages/profiles.js, mountWindow), so the card stays on the page from
    // the start, and its style hides it while it is turned off.
    //
    // Its two buttons, and the page's, refuse no click PadForge itself sent
    // (OwnOutputGuard.Refuses, 108 and 112). PadForge knows its own clicks
    // by the stamp Windows carries on each message (OwnOutputGuard.cs 8-19),
    // and a browser's event carries none.

    var card = null, itemSrc = null;

    function buildCard() {
        card = h("div", "request-card");
        card.setAttribute("role", "dialog");
        card.setAttribute("aria-label", W.Extras_Automation_Card_Waiting);
        card.hidden = true;
        // A press on it moves no focus (WM_MOUSEACTIVATE, .xaml.cs 145-149).
        card.addEventListener("mousedown", function (e) { e.preventDefault(); });
        document.body.appendChild(card);
    }

    // A code drawn a character at a time, each 6 before the next (62-76).
    // Its name is the code as text.
    S.codeDigits = function (cls) {
        var box = h("div", cls);
        box.setAttribute("role", "img");
        box.show = function (code) {
            box.textContent = "";
            box.setAttribute("aria-label", str(code));
            Array.from(str(code)).forEach(function (c) { box.appendChild(h("span", null, c)); });
        };
        return box;
    };

    // One question (41-118), drawn anew for each.
    function drawCard(model, item) {
        var Kit = global.BoxPadKit;
        if (itemSrc) itemSrc.close();
        itemSrc = null;
        card.textContent = "";
        card.hidden = !item;
        if (!item) return;
        var src = itemSrc = new Kit.Source();

        var head = h("div", "request-head");
        head.appendChild(h("span", "request-app", W.Common_PadForge));
        var position = h("span", "request-place");
        head.appendChild(position);
        card.appendChild(head);
        var title = h("div", "request-title");
        title.setAttribute("role", "heading");
        title.setAttribute("aria-level", "2");
        card.appendChild(title);
        var from = card.appendChild(h("div", "request-from"));

        // A web sign-in's code and its two lines, in place of the details
        // (54-97).
        var code = card.appendChild(h("div", "request-code"));
        var lead = code.appendChild(h("div", "request-line"));
        var digits = code.appendChild(S.codeDigits("request-digits"));
        var after = code.appendChild(h("div", "request-line request-after"));
        var detail = card.appendChild(h("div", "request-detail"));
        var rest = card.appendChild(h("div", "request-rest"));
        var time = card.appendChild(h("div", "request-time"));

        // Don't Allow first and Allow after it, in the words and the look of
        // the question's kind (104-116, WordAnswers, .xaml.cs 197-206).
        var foot = card.appendChild(h("div", "request-foot"));
        function answer(command) {
            var b = h("button", "ui-button request-button");
            b.type = "button";
            b.tabIndex = -1;
            foot.appendChild(b);
            return Kit.commandButton(src, b, item, command);
        }
        var deny = answer("DenyCommand"), allow = answer("AllowCommand");

        function facts() {
            title.textContent = str(item.Title);
            from.textContent = str(item.From);
            var coded = item.HasCode === true;
            code.hidden = !coded;
            lead.textContent = str(item.CodeLead);
            digits.show(item.Code);
            after.textContent = str(item.CodeAfter);
            detail.hidden = coded;
            detail.textContent = "";
            Kit.list(item.CardDetail).forEach(function (line) { detail.appendChild(h("div", "request-line", str(line))); });
            rest.textContent = str(item.CardDetailRest);
            rest.hidden = !item.CardDetailRest;
        }
        function state() {
            position.textContent = str(model.PositionTextText);
            time.textContent = str(model.TimeTextText);
            deny.textContent = str(model.DenyButtonContent);
            allow.textContent = str(model.AllowButtonContent);
            allow.classList.toggle("ember-primary", model.AllowButtonStyle === "DialogPrimaryButton");
        }
        facts();
        state();
        src.watch(item, ["Title", "From", "HasCode", "CodeLead", "Code", "CodeAfter", "CardDetail", "CardDetailRest"], facts);
        src.watch(model, ["PositionTextText", "TimeTextText", "DenyButtonContent", "AllowButtonContent", "AllowButtonStyle"], state);
    }

    // The mark
    // While a program is connected through Automation, its count, after a
    // plug, a globe while one came from the web, or the network's glyph
    // while one came from the network. Hover names the programs, and a
    // click opens Automation. The box says when it shows (ConnectedMarkState,
    // MainWindow.Automation.cs). PlugConnected24, Globe24 and Router24 stand
    // in for E839, E774 and EC27 (tools/symbols.py).

    var GLYPHS = { e839: "PlugConnected24", e774: "Globe24", ec27: "Router24" };
    var mark = null;

    function buildMark() {
        mark = h("button", "tb-connected");
        mark.type = "button";
        mark.id = "tb-connected";
        mark.hidden = true;
        mark.appendChild(h("span", "tb-connected-glyph"));
        mark.appendChild(h("span", "tb-connected-count"));
        mark.addEventListener("click", S.openAutomation);
        var full = document.getElementById("tb-full");
        full.parentNode.insertBefore(mark, full);
    }

    function drawMark(m) {
        mark.hidden = !m || m.Visible !== true;
        if (!m) return;
        var glyph = mark.querySelector(".tb-connected-glyph");
        var key = str(m.GlyphText) ? m.GlyphText.charCodeAt(0).toString(16) : "";
        if (glyph.getAttribute("data-glyph") !== key) {
            glyph.setAttribute("data-glyph", key);
            glyph.textContent = "";
            glyph.appendChild(UI.symbol(GLYPHS[key] || GLYPHS.e839, 14));
        }
        mark.querySelector(".tb-connected-count").textContent = m.CountText == null ? "" : String(m.CountText);
        mark.title = str(m.ToolTip);
        mark.setAttribute("aria-label", str(m.ToolTip));
    }

    // The objects as the box sends them

    var rootSrc = null, markSrc = null, liveSrc = null, engineSrc = null, cardSrc = null;

    function closeAll() {
        [rootSrc, markSrc, liveSrc, engineSrc, cardSrc].forEach(function (s) { if (s) s.close(); });
        rootSrc = markSrc = liveSrc = engineSrc = cardSrc = null;
    }

    function fresh(old) {
        if (old) old.close();
        return new global.BoxPadKit.Source();
    }

    function follow(root) {
        closeAll();
        drawCard(null, null);
        drawMark(null);
        if (!global.BoxPadKit) return;

        function followCard(engine) {
            cardSrc = fresh(cardSrc);
            var model = engine && known(engine.AutomationRequestCard);
            function shown() { drawCard(model, model && known(model.Shown)); }
            if (model) cardSrc.watch(model, "Shown", shown);
            shown();
        }
        function followEngine(live) {
            engineSrc = fresh(engineSrc);
            var engine = live && known(live.Engine);
            if (engine) engineSrc.watch(engine, "AutomationRequestCard", function () { followCard(engine); });
            followCard(engine);
        }
        function followLive() {
            liveSrc = fresh(liveSrc);
            var live = known(root.Live);
            if (live) liveSrc.watch(live, "Engine", function () { followEngine(live); });
            followEngine(live);
        }
        function followMark() {
            markSrc = fresh(markSrc);
            var m = known(root.ConnectedMark);
            if (m) markSrc.watch(m, ["Visible", "GlyphText", "CountText", "ToolTip"], function () { drawMark(m); });
            drawMark(m);
        }
        rootSrc = fresh(rootSrc);
        rootSrc.watch(root, "Live", followLive);
        rootSrc.watch(root, "ConnectedMark", followMark);
        followLive();
        followMark();
    }

    function start() {
        buildCard();
        buildMark();
        if (M && M.onGraph) M.onGraph(follow);
    }

    // After the shell's own start, which builds the title bar's buttons
    // (shell/shell.js).
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else setTimeout(start, 0);
})(window);
