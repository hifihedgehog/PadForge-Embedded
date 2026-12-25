// Checks the button of the Wi-Fi setup view (setup.html) for somebody who stands
// at the box and presses the keys that the view shows on a controller there
// (at-box.js). The view stands in a frame of its own, with the run's answers in
// place of the box's: /setup is served on the box's own access point alone.
// - A box in use says where its code is and has the button. A new box shows its
//   code, and one that shows it after the join names the address. Neither has the
//   button.
// - A press asks once with the browser's name, and the view goes on asking with
//   that name twice a second. It shows one line for what the box answers.
// - The keys stand from left to right in every language. An arrow has a word for a
//   screen reader, and the keys that were pressed are marked.
// - The code comes with a button that opens the page, and it stands in the
//   hand-over with the address that carries it. A join that fails brings it back.
// - An ask that is over, too many asks, a box that says nothing and a join end the
//   asking, and the button works again.
(async function () {
    "use strict";
    var B = window.BoxClick;
    var args = window.__boxClick || {};
    var out = B.result("setup.html");
    var KEY = "padforge-at-box", CODE = "12345678", WITH = "http://box.local:8088/?code=" + CODE;
    var frame = null, html = "", kept = localStorage.getItem(KEY);
    // What the box answers: its state, and what it says to an ask, or null for a
    // box that says nothing. late has an answer that the run gives by hand.
    var state = null, says = null, late = null, asks = [];
    var USED = { state: "hotspot", error: null, reason: null, tried: null, givesCode: false, code: null, codeAfter: false, address: "http://box.local:8088/" };
    var FAILED = Object.assign({}, USED, { error: "could not join", reason: "gone", tried: "Attic" });
    var ARROWS = { left: 8592, up: 8593, right: 8594, down: 8595 };
    var WORDS = { view: "View", up: "Up", right: "Right", down: "Down", left: "Left", menu: "Menu" };

    // The box's answer while somebody may press the keys.
    function press(ways, done) {
        var keys = ["view"].concat(ways.split(" "), "menu");
        return { state: "press", keys: keys, words: keys.map(function (k) { return WORDS[k]; }), done: done, code: null, address: null };
    }
    function json(a) { return new Response(JSON.stringify(a), { status: 200 }); }
    function answer(path, options) {
        var a = path === "/setup/state" ? state
            : path === "/setup/networks" ? { networks: [{ id: "41", ssid: "Attic", signal: 80, security: "none" }] }
            : path === "/setup/join" ? { accepted: true, codeAfter: false, address: "http://box.local:8088/" } : says;
        if (path === "/at-box") {
            asks.push({ method: options.method, name: options.headers["X-PadForge-AtBox"], at: performance.now() });
            if (late && !late.give) return new Promise(function (r) { late.give = function () { r(json(late.says)); }; });
        }
        return a ? Promise.resolve(json(a)) : Promise.reject(new Error("no answer"));
    }
    async function open(first) {
        state = first;
        asks = [];
        if (frame) frame.remove();
        frame = document.createElement("iframe");
        frame.style.cssText = "position: fixed; inset: 0; width: 500px; height: 900px; z-index: 1000; background: #000";
        window.setupAnswer = answer;
        frame.srcdoc = html.replace("<head>", "<head><script>window.fetch = function (path, options) { return parent.setupAnswer(path, options); };</scr" + "ipt>");
        document.body.appendChild(frame);
        await B.waitFor(function () { return frame.contentDocument && frame.contentDocument.querySelectorAll("#networks button").length === 2; }, 8000, "the networks");
        await B.waitFor(function () { return !el("at-box").hidden; }, 5000, "the button's script");
    }
    async function join() {
        state = Object.assign({}, USED, { state: "joining" });
        frame.contentDocument.querySelector("#networks button").click();
        el("connect").click();
        await B.waitFor(function () { return seen(el("handover")); }, 5000, "the hand-over");
    }
    function el(id) { return frame.contentDocument.getElementById(id); }
    function seen(e) { return !!e && e.getClientRects().length > 0; }
    function button() { return el("at-box").querySelector("button"); }
    function row() { return frame.contentDocument.querySelector("ol[data-state]"); }
    function caps() { return Array.from(row().children); }
    // The lines that show, each by the states it names, and with them the row.
    function lines() {
        return Array.from(frame.contentDocument.querySelectorAll("div[data-state]")).filter(seen).map(function (e) { return e.getAttribute("data-state"); }).join(", ")
            + (seen(row()) ? " and the keys" : "");
    }
    // The keys as a person reads them, and as a screen reader does.
    function drawn() { return caps().map(function (c) { return c.textContent; }).join(" "); }
    function read() {
        return caps().map(function (c) {
            var arrow = c.querySelector("[role=img]");
            return arrow ? arrow.getAttribute("aria-label") : c.textContent;
        }).join(" ");
    }
    function marks() { return caps().map(function (c) { return c.classList.contains("done") ? "x" : "-"; }).join(""); }
    function inOrder() {
        return caps().every(function (c, i, all) {
            return !i || c.getBoundingClientRect().left > all[i - 1].getBoundingClientRect().left && c.getBoundingClientRect().top === all[0].getBoundingClientRect().top;
        });
    }
    function is(what, got, wanted) { if (got !== wanted) throw new Error(what + ": " + got + ", and not " + wanted); }
    // Waits for a line. The button is off while the view asks.
    async function line(what, wanted, asking) {
        await B.waitFor(function () { return lines() === wanted; }, 4000, what);
        is(what + ", the button is off", button().disabled, asking);
    }

    try {
        B.deadline(args.limitMs || 90000);
        html = await (await fetch("/setup.html")).text();
        if (html.indexOf("<head>") < 0) throw new Error("the view has no head to add to");
        localStorage.removeItem(KEY);

        await open(Object.assign({}, USED, { givesCode: true, code: CODE }));
        is("a new box shows its code", seen(el("code-first")) && el("code-now").textContent, CODE);
        is("a new box has the button", seen(button()), false);
        is("a new box has the button that opens the page", seen(el("code-open")), false);
        await open(Object.assign({}, USED, { codeAfter: true }));
        is("a box that shows its code after the join has the button", seen(button()), false);
        out.records.push({ line: 1, check: "a new box, and one that shows its code after the join, have no button for it" });

        await open(USED);
        await line("a box in use says where the code is", "over display engine", false);
        is("and has the button", seen(button()), true);
        is("which nobody has pressed", asks.length, 0);
        says = press("up right down left", 0);
        button().click();
        await line("the press shows the keys", "press and the keys", true);
        await B.waitFor(function () { return asks.length === 4; }, 6000, "three more asks");
        is("the first is the press, and the others wait", asks.map(function (a) { return a.method; }).join(" "), "POST GET GET GET");
        is("they have one name of 32 hex digits", /^[0-9a-f]{32}$/.test(asks[0].name) && asks.every(function (a) { return a.name === asks[0].name; }), true);
        is("they come twice a second", asks[3].at - asks[1].at > 500 && asks[3].at - asks[1].at < 3000, true);
        out.records.push({ line: 1, check: "a press asks once by a POST and then twice a second by a GET, with one name" });

        is("the keys", drawn(), "View " + ["up", "right", "down", "left"].map(function (k) { return String.fromCharCode(ARROWS[k]); }).join(" ") + " Menu");
        is("the keys for a screen reader", read(), "View Up Right Down Left Menu");
        is("they stand in one row from left to right", inOrder(), true);
        frame.contentDocument.documentElement.dir = "rtl";
        is("and in a language that reads from the right", inOrder(), true);
        frame.contentDocument.documentElement.dir = "";
        is("none is marked before a press", marks(), "------");
        var first = caps()[0];
        says = press("up right down left", 3);
        await B.waitFor(function () { return marks() === "xxx---"; }, 2000, "three marked keys");
        is("the row is the same one, so it is not read again", caps()[0] === first, true);
        says = press("up right down left", 0);
        await B.waitFor(function () { return marks() === "------"; }, 2000, "no marked key after a wrong press");
        says = press("down up left up", 1);
        await B.waitFor(function () { return read() === "View Down Up Left Up Menu"; }, 2000, "another row");
        is("another row is marked too", marks(), "x-----");
        out.records.push({ line: 1, check: "the keys stand from left to right in every language, have words, and are marked once they were pressed" });

        late = { says: { state: "others" } };
        await B.waitFor(function () { return late.give; }, 3000, "an ask whose answer the run keeps back");
        var count = asks.length;
        await B.waitFor(function () { return asks.length >= count + 2; }, 3000, "two later asks");
        late.give();
        late = null;
        await B.sleep(300);
        await line("an answer that comes after a later one changes nothing", "press and the keys", true);
        for (var other of [["display", "over display engine"], ["engine", "over display engine, engine"], ["press", "press and the keys"]]) {
            says = other[0] === "press" ? press("down up left up", 0) : { state: other[0] };
            await line("the box says " + other[0], other[1], true);
        }
        for (var last of [["over", "over display engine"], ["others", "others"]]) {
            says = { state: last[0] };
            if (!button().disabled) button().click();
            await line("the box says " + last[0], last[1], false);
            count = asks.length;
            await B.sleep(1200);
            is("and the view asks no more", asks.length, count);
        }
        out.records.push({ line: 1, check: "each answer has its line, and the button works again once the ask is over or was not taken" });

        var name = asks[0].name;
        says = null;
        button().click();
        await B.waitFor(function () { return asks.length === count + 3; }, 5000, "a press that the box does not answer");
        is("the press is told until it is answered", asks[count + 2].method, "POST");
        await B.waitFor(function () { return lines() === "lost"; }, 14000, "a box that says nothing");
        is("the button works again then", button().disabled, false);
        out.records.push({ line: 1, check: "a press is repeated until it is answered, and after ten seconds the view says that nothing came" });

        says = press("left right up right", 0);
        button().click();
        await line("another press", "press and the keys", true);
        is("the browser keeps its name", asks[asks.length - 1].name, name);
        says = { state: "code", code: CODE, address: WITH };
        await B.waitFor(function () { return seen(el("code-first")); }, 4000, "the code");
        is("the code", el("code-now").textContent, CODE);
        is("the line that says where it is", seen(el("no-code")), false);
        is("a button opens the page with it", seen(el("code-open")) && el("code-open").getAttribute("href"), "/?code=" + CODE);
        is("which has the focus", frame.contentDocument.activeElement === el("code-open"), true);
        count = asks.length;
        await B.sleep(1200);
        is("the view asks no more once it has the code", asks.length, count);
        out.records.push({ line: 1, check: "the code comes with a button that opens the page" });

        await join();
        is("the hand-over has the code", seen(el("code-line")) && el("code").textContent, CODE);
        is("and the address with it", el("address").textContent, WITH);
        is("and does not say where else it is", seen(el("code-kept")) || seen(el("code-there")), false);
        state = FAILED;
        await B.waitFor(function () { return seen(el("pick")) && seen(el("code-first")); }, 8000, "the view after a join that failed");
        await B.sleep(500);
        is("the code is still there", el("code-now").textContent, CODE);
        is("and nothing says where else it is", seen(el("no-code")), false);
        out.records.push({ line: 1, check: "the code and its address stand in the hand-over, and the code comes back when the join fails" });

        await open(USED);
        says = press("up down up down", 0);
        button().click();
        await line("a press before a join", "press and the keys", true);
        await join();
        is("without the code it says where that is", seen(el("code-kept")), true);
        await B.sleep(1200);
        count = asks.length;
        await B.sleep(1200);
        is("the join ends the asking", asks.length, count);
        state = FAILED;
        await B.waitFor(function () { return seen(el("pick")); }, 8000, "the view after the second join");
        await line("the button is ready again", "over display engine", false);
        out.records.push({ line: 1, check: "a join ends an ask, and the button is ready when the join fails" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        if (frame) frame.remove();
        delete window.setupAnswer;
        if (kept === null) localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, kept);
    }
    return out;
})()
