// Extras' Remote Play on the box: the paired PCs whose screen can be watched
// here, on /play in a new tab, or on the display at the box's HDMI port, and
// the switch for that display (model/PageRoot.RemotePlay.cs, root.RemotePlay).
// PadForge's own page of this name is for the PC that is watched. This one has
// its place, its title and the look of its cards.
//
// pages/extras.js holds the extra in its catalog and the parts every extra's
// page shares (BoxShell.extrasParts).
(function (window) {
    "use strict";

    var S = window.BoxShell, Icons = window.BoxIcons, P = S.extrasParts;

    // PadForge's words (Strings.resx). The box's own come with the object
    // (RemotePlayWords).
    var W = BoxWords({
        Common_Stop: "Stop",
        Extras_TouchController_Card_Display: "Display"
    });

    function str(v) { return typeof v === "string" ? v : ""; }
    function list(v) { return Array.isArray(v) ? v.filter(Boolean) : []; }

    // Text and state follow the object, once now and on each change.
    function follow(m, o, props, update) {
        m.src.watch(o, props, update);
        update();
    }

    function button(cls, words, press) {
        var b = S.h("button", "ui-button " + cls, words);
        b.type = "button";
        b.addEventListener("click", press);
        return b;
    }

    // Remote Link's own page, where a PC is paired and connected.
    function linkButton(m, o) {
        return button("ex-rp-link", str(o.Words.OpenRemoteLink), function () { P.open(m, "RemoteLink"); });
    }

    S.remotePlayPage = function (m, x) {
        var o = x.of();
        var page = S.h("section", "ex-extra-page");
        page.setAttribute("data-key", x.key);
        page.appendChild(P.crumb(m, x.title));
        page.appendChild(P.pageHead(m, x, str(o.Words.Description)));
        page.appendChild(statusCard(m, o));
        page.appendChild(pcsCard(m, o));
        page.appendChild(stepsCard(m, o));
        page.appendChild(displayCard(m, o));
        return page;
    };

    // The status, with the flame every extra's status has: an outline while
    // nothing can be reached, gold while a PC is waited for, ember while one
    // can be watched.
    function statusCard(m, o) {
        var card = S.h("div", "card-border ex-status-card ex-rp-status");
        var flame = S.h("span", "ex-flame");
        flame.setAttribute("aria-hidden", "true");
        card.appendChild(flame);
        var words = S.h("span", "ex-status-text");
        words.setAttribute("aria-live", "polite");
        card.appendChild(words);
        var link = linkButton(m, o);
        card.appendChild(link);
        follow(m, o, ["Status", "StatusText"], function () {
            var waits = o.Status === "NoPcs" || o.Status === "NoneReady";
            flame.textContent = "";
            flame.appendChild(Icons.flame(12, o.Status === "Ready" ? "lit" : waits ? "cooling" : "cold", 1.2));
            flame.classList.toggle("wait", waits);
            words.textContent = str(o.StatusText);
            link.hidden = o.Status !== "LinkOff" && o.Status !== "LinkDown";
        });
        return card;
    }

    // The paired PCs. A row stays while its PC is paired, and keeps the focus
    // through a change of the list. The rows that go leave before the others
    // are placed, since one that is moved loses the focus.
    function pcsCard(m, o) {
        var card = S.h("div", "card-border ex-card ex-rp-card");
        card.appendChild(S.h("h2", "ex-card-title", str(o.Words.PairedPcs)));
        var rows = S.h("div", "ex-peers");
        rows.setAttribute("role", "list");
        card.appendChild(rows);
        var made = {};
        // What a row watches goes with it.
        function ownRow(pc) {
            var own = Object.create(m);
            own.src = new m.kit.Source();
            var row = pcRow(own, o, pc);
            row.drop = function () { own.src.close(); };
            return row;
        }
        m.src.offs.push(function () { Object.keys(made).forEach(function (id) { made[id].drop(); }); });
        follow(m, o, "Pcs", function () {
            var pcs = list(o.Pcs), here = {};
            pcs.forEach(function (pc) { here[pc.$id] = made[pc.$id] || ownRow(pc); });
            Object.keys(made).forEach(function (id) {
                if (here[id]) return;
                made[id].remove();
                made[id].drop();
            });
            made = here;
            pcs.forEach(function (pc, i) {
                var row = here[pc.$id];
                row.classList.toggle("ex-rule", i > 0);
                if (rows.children[i] !== row) rows.insertBefore(row, rows.children[i] || null);
            });
            card.hidden = pcs.length === 0;
        });
        m.src.watch(o, "HasDisplay", function () { Object.keys(made).forEach(function (id) { made[id].drawAnew(); }); });
        return card;
    }

    // One of them: whether it can be watched, Watch, and Show on Display while
    // a display is on. A button that cannot be pressed says why, as its line
    // does.
    function pcRow(m, o, pc) {
        var row = S.h("div", "ex-peer ex-rp-pc");
        row.setAttribute("role", "listitem");
        var line = S.h("div", "ex-peer-line");
        row.appendChild(line);
        var flame = S.h("span", "ex-flame");
        flame.setAttribute("aria-hidden", "true");
        line.appendChild(flame);
        var who = S.h("div", "ex-peer-who");
        var name = S.h("div", "ex-rp-name"), state = S.h("div", "ex-peer-state");
        who.appendChild(name);
        who.appendChild(state);
        line.appendChild(who);
        var buttons = S.h("div", "ex-rp-buttons");
        var show = button("ex-peer-button ex-rp-show", "", function () { m.src.invoke(pc, pc.IsShown === true ? "Stop" : "Show"); });
        var watch = button("ember-primary ex-peer-button ex-rp-watch", str(o.Words.Watch), function () {
            window.open("/play?pc=" + encodeURIComponent(str(pc.Id)), "_blank");
        });
        buttons.appendChild(show);
        buttons.appendChild(watch);
        line.appendChild(buttons);
        function says(b, words) {
            b.title = words;
            b.setAttribute("aria-label", b.textContent + ", " + str(pc.Name));
            b.setAttribute("aria-description", words);
        }
        function update() {
            var ready = pc.IsReady === true, shown = pc.IsShown === true;
            flame.textContent = "";
            flame.appendChild(Icons.flame(12, ready ? "lit" : "cold", 1.2));
            name.textContent = str(pc.Name);
            state.textContent = str(pc.StateText);
            watch.disabled = !ready;
            says(watch, str(pc.WatchText));
            show.textContent = shown ? W.Common_Stop : str(o.Words.ShowOnDisplay);
            show.hidden = o.HasDisplay !== true && !shown;
            show.disabled = !shown && pc.CanShow !== true;
            says(show, str(pc.ShowText));
        }
        row.drawAnew = update;
        follow(m, pc, "*", update);
        return row;
    }

    // While no PC is paired, how to get one, as the Web Controller's Connect a
    // Phone says it for a phone.
    function stepsCard(m, o) {
        var card = S.h("div", "card-border ex-card ex-rp-card ex-rp-steps");
        card.appendChild(S.h("h2", "ex-card-title", str(o.Words.ConnectTitle)));
        var steps = S.h("div", "ex-rp-step-list");
        [o.Words.Step1, o.Words.Step2, o.Words.Step3].forEach(function (words, i) {
            var step = S.h("div", "ex-step");
            step.appendChild(S.h("span", "ex-step-number", (i + 1) + "."));
            var text = S.h("div", "ex-status-text", str(words));
            if (i === 1) text.appendChild(linkButton(m, o));
            step.appendChild(text);
            steps.appendChild(step);
        });
        card.appendChild(steps);
        follow(m, o, "Pcs", function () { card.hidden = list(o.Pcs).length > 0; });
        return card;
    }

    // The display at the HDMI port: its switch, which display is on, and where
    // its own settings are.
    function displayCard(m, o) {
        var card = S.h("div", "card-border ex-card ex-rp-card ex-rp-display");
        card.appendChild(S.h("h2", "ex-card-title", W.Extras_TouchController_Card_Display));
        var label = str(o.Words.UseDisplay), tip = str(o.Words.UseDisplayTip);
        var row = P.row(m, label, tip);
        row.add(m.kit.switchCheck(m.src, o, "UsesDisplay", label, tip));
        card.appendChild(row);
        var on = S.h("div", "ex-status-text ex-rp-on");
        on.setAttribute("aria-live", "polite");
        card.appendChild(on);
        var hint = S.h("div", "ex-small ex-rp-hint", str(o.Words.DisplayHint));
        card.appendChild(hint);
        follow(m, o, ["UsesDisplay", "DisplayText"], function () {
            on.textContent = str(o.DisplayText);
            hint.hidden = o.UsesDisplay !== true;
        });
        return card;
    }
})(window);
