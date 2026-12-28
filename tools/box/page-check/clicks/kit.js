// The click scripts' shared parts. box-click.py loads this file into the
// page, then a section's script, which drives the page's controls as a
// person does and reads the box's own values back.
//
// A control is clicked only where a person could click it: shown, with
// room, not disabled, and the topmost thing at its center (reachable).
//
// BoxClick.fresh() reads the box's state on a connection of its own: it
// opens a second socket, takes the first message, the whole graph, and
// closes it. It sends nothing, so it never moves the box's page.
// Every connection takes its ids from the
// host's one ObjectIds (model/CoreHost.cs), which keeps an object's id for
// the object's life (model/Graph.cs), so the page's id names the same
// object in that graph.
(function (global) {
    "use strict";

    function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

    // A time after which no step starts, so the script's own clean-up runs
    // before box-click.py's limit on the run ends it.
    var end = Infinity;
    function deadline(ms) { end = Date.now() + ms; }
    function step(what) {
        if (Date.now() > end) throw new Error("the run's time ran out before " + what);
    }

    async function waitFor(fn, ms, what) {
        var until = Date.now() + (ms || 5000);
        for (;;) {
            var v;
            try { v = fn(); } catch (e) { v = undefined; }
            if (v) return v;
            if (Date.now() > until) throw new Error("timed out waiting for " + (what || "a condition"));
            await sleep(40);
        }
    }

    function describe(node) {
        if (!node) return "nothing";
        var s = node.tagName ? node.tagName.toLowerCase() : String(node.nodeName);
        if (node.className && typeof node.className === "string") s += "." + node.className.trim().split(/\s+/).join(".");
        return s;
    }

    // A control a person can click. It is scrolled to the middle of the view
    // first, unless o.noScroll: a list's item, whose list a scroll outside
    // it closes (controls/controls.js, kinds.ComboBox scrolled).
    function reachable(el, what, o) {
        if (!el) throw new Error("no " + what);
        if (el.disabled) throw new Error(what + " is disabled");
        var r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) throw new Error(what + " takes no room");
        if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) {
            if (o && o.noScroll) throw new Error(what + " is outside the view");
            el.scrollIntoView({ block: "center", inline: "nearest" });
            r = el.getBoundingClientRect();
        }
        var top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        // A part inside the view can still sit outside the visible area of
        // a box that scrolls, such as a window's body under its buttons. A
        // user scrolls that box to the part, so the run does too, once.
        if ((!top || (top !== el && !el.contains(top))) && !(o && o.noScroll)) {
            el.scrollIntoView({ block: "center", inline: "nearest" });
            r = el.getBoundingClientRect();
            top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        }
        if (!top || (top !== el && !el.contains(top))) throw new Error(what + " is covered at its center by " + describe(top));
        return el;
    }

    // Two animation frames, past the events of a scroll made before them,
    // or 200 ms where the page draws no frames.
    function frames() {
        return new Promise(function (resolve) {
            var timer = setTimeout(resolve, 200);
            requestAnimationFrame(function () {
                requestAnimationFrame(function () { clearTimeout(timer); resolve(); });
            });
        });
    }

    function click(el, what, o) {
        reachable(el, what, o);
        el.click();
    }

    // A box that leaves its text to the box when the focus leaves it
    // (pages/pad-kit.js, textEdit and valueEdit). A blur the browser does
    // not raise, as for a page that is not the active window, is raised
    // here.
    async function leave(input) {
        var left = false;
        function seen() { left = true; }
        input.addEventListener("blur", seen);
        input.blur();
        await sleep(0);
        input.removeEventListener("blur", seen);
        if (!left) input.dispatchEvent(new FocusEvent("blur"));
    }

    // Types a text over a box's text and leaves the box.
    async function typeThenLeave(input, text, what) {
        reachable(input, what);
        input.focus();
        input.value = text;
        input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
        await leave(input);
    }

    // Types a text one letter at a time at the end of a box's text, as a
    // box bound with UpdateSourceTrigger=PropertyChanged takes it
    // (pages/pad-macro-actions.js, liveText), then leaves the box.
    async function typeLive(input, text, what, gapMs) {
        reachable(input, what);
        input.focus();
        for (var i = 0; i < text.length; i++) {
            var ch = text[i];
            input.value += ch;
            input.dispatchEvent(new InputEvent("input", {
                bubbles: true, inputType: ch === "\n" ? "insertLineBreak" : "insertText", data: ch === "\n" ? null : ch
            }));
            await sleep(gapMs || 60);
        }
        await leave(input);
    }

    // A click() on a list's box that opens it (controls/controls.js,
    // kinds.ComboBox). A person's press opens the list as it goes down, and
    // a click that no press raised, as click() raises, opens it as well. A
    // box outside the view is scrolled to first. The
    // scroll's event comes in a later frame, and a scroll outside an open
    // list closes it (kinds.ComboBox and kinds.EditableComboBox,
    // scrolled), so the click waits for it to pass, as a person scrolls to
    // a box before pressing it. Clicked at once, the list it opened closed
    // under the next step. A banner that comes meanwhile can push the box
    // out of the view again, so the click itself never scrolls: a box out
    // of the view is scrolled to once more, and that scroll passes too.
    async function openList(box, what) {
        for (var i = 0; i < 5; i++) {
            reachable(box, what);
            await frames();
            if (inSight(box)) break;
        }
        click(box, what, { noScroll: true });
    }

    // Whether a click reaches a control where it stands, without a scroll.
    function inSight(el) {
        try { return !!reachable(el, "it", { noScroll: true }); } catch (e) { return false; }
    }

    // The open list once its opening has run, its slide down from behind
    // its top edge or its fade (controls.css ui-drop and
    // ui-combo-fade-in), so its items stand where a person sees them come
    // to rest. While the list slides, an item's center can lie over the
    // edge, where nothing of the list shows and a click lands on what is
    // under it. A list that fades out is passed over.
    async function listAtRest(what) {
        var popup = await waitFor(function () { return document.querySelector(".ui-combo-popup:not(.closing)"); }, 2000, what + "'s list");
        await waitFor(function () { return popup.getAnimations().length === 0; }, 2000, what + "'s list's opening");
        return popup;
    }

    // The shared ComboBox (controls/controls.js, kinds.ComboBox): a
    // click() on its box opens its list, and a click() on an item picks
    // it, as a person's press on the box and release over the item do.
    // match picks the select's option. Returns the item's words.
    async function comboPick(select, match, what) {
        var api = select && select.boxCombo;
        if (!api) throw new Error(what + " is no shared ComboBox");
        var at = -1;
        for (var i = 0; i < select.options.length; i++) {
            if (match(select.options[i])) { at = i; break; }
        }
        if (at < 0) throw new Error(what + " has no such item");
        await openList(api.box, what);
        var popup = await listAtRest(what);
        var list = popup.querySelector(".ui-combo-list");
        var item = popup.querySelector('.ui-combo-item[data-index="' + at + '"]');
        if (!list || !item) throw new Error(what + "'s list has no item " + at);
        if (item.offsetTop < list.scrollTop || item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) {
            list.scrollTop = item.offsetTop - (list.clientHeight - item.offsetHeight) / 2;
            await sleep(30);
        }
        click(item, what + "'s item", { noScroll: true });
        return select.options[at].textContent;
    }

    // The editable ComboBox (controls/controls.js, kinds.EditableComboBox),
    // whose words the page writes when the focus leaves them
    // (pages/pad-kit.js, editCombo). editComboType types a text over the
    // words a letter at a time, as the browser edits a box at its
    // selection, so typing at the end completes the words to an item they
    // start, and then leaves the box. The words take the focus all
    // selected (the kind's focus handler), and a page that is not the
    // active window raises no focus, so they are selected here.
    async function editComboType(input, text, what, gapMs) {
        if (!input || !input.boxCombo) throw new Error(what + " is no editable ComboBox");
        reachable(input, what);
        input.focus();
        input.select();
        for (var i = 0; i < text.length; i++) {
            if (!document.execCommand("insertText", false, text[i])) throw new Error(what + " took no typing");
            await sleep(gapMs || 40);
        }
        await leave(input);
    }

    // A press on an editable ComboBox's chevron opens its list, as the
    // kind opens it on the press, not the click. A chevron outside the view
    // is scrolled to first, and the press waits for the scroll's event to
    // pass, as openList does.
    async function pressChevron(input, what) {
        var api = input && input.boxCombo;
        if (!api) throw new Error(what + " is no editable ComboBox");
        var chevron = reachable(api.box.querySelector(".ui-combo-chevron"), what + "'s chevron");
        await frames();
        var r = chevron.getBoundingClientRect();
        chevron.dispatchEvent(new MouseEvent("mousedown", {
            bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2
        }));
    }

    // The chevron's press opens the list (pressChevron). A click on the
    // item at a place picks it, and then the box is left. Returns the
    // item's words.
    async function editComboPick(input, at, what) {
        await pressChevron(input, what);
        var popup = await listAtRest(what);
        var list = popup.querySelector(".ui-combo-list");
        var item = popup.querySelector('.ui-combo-item[data-index="' + at + '"]');
        if (!list || !item) throw new Error(what + "'s list has no item " + at);
        if (item.offsetTop < list.scrollTop || item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) {
            list.scrollTop = item.offsetTop - (list.clientHeight - item.offsetHeight) / 2;
            await sleep(30);
        }
        var words = item.textContent;
        click(item, what + "'s item", { noScroll: true });
        await leave(input);
        return words;
    }

    // Moves a Slider (pages/pad-kit.js, uiSlider, an input of type range)
    // to a value with the events the browser raises when a person moves
    // it: the value, then input, then change, which a drag raises as it
    // ends and a key with each step.
    async function slide(input, value, what) {
        reachable(input, what);
        input.focus();
        input.value = String(value);
        if (+input.value !== value) throw new Error(what + " cannot take " + value + ", and holds " + input.value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        await sleep(0);
    }

    // Presses a key on a control and lets it go: the control takes the
    // focus, as a click or Tab gives it, then gets keydown and keyup. The
    // keys are those cdp.py's key step presses, each named as its code. A
    // key a script raises does not run the browser's own action for it,
    // such as a range input's own step, so what the key does here is what
    // the page's handlers do (web/controls/controls.js, the Slider's keys).
    // Gives back whether a handler took the key from the browser
    // (preventDefault on keydown).
    var PRESSED = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End", "Tab", "Enter", "Escape", "Delete"];
    async function press(el, key, what) {
        if (PRESSED.indexOf(key) < 0) throw new Error("the kit presses no key named " + key);
        reachable(el, what);
        el.focus();
        if (document.activeElement !== el) throw new Error(what + " did not take the focus");
        var o = { key: key, code: key, bubbles: true, cancelable: true, composed: true };
        var down = new KeyboardEvent("keydown", o);
        el.dispatchEvent(down);
        el.dispatchEvent(new KeyboardEvent("keyup", o));
        await sleep(0);
        return down.defaultPrevented;
    }

    // Drags across a part with the left button, as the browser reports a
    // mouse drag: pointerdown at the first point, pointermove at each point
    // after it with the button held, and pointerup at the last. Each point
    // is in the part's own pixels from its top left. The events go to the
    // element at the first point, as a drag's capture sends them there
    // wherever the pointer goes. A press with one point is a click.
    async function drag(part, points, what) {
        reachable(part, what);
        var r = part.getBoundingClientRect();
        var kx = part.clientWidth ? r.width / part.clientWidth : 1, ky = part.clientHeight ? r.height / part.clientHeight : 1;
        var at = points.map(function (p) { return [r.left + p[0] * kx, r.top + p[1] * ky]; });
        var target = document.elementFromPoint(at[0][0], at[0][1]);
        if (!target || (target !== part && !part.contains(target))) throw new Error(what + " is covered at the drag's start by " + describe(target));
        function send(type, p, button, buttons) {
            target.dispatchEvent(new PointerEvent(type, {
                bubbles: true, cancelable: true, composed: true, pointerId: 1, pointerType: "mouse", isPrimary: true,
                clientX: p[0], clientY: p[1], button: button, buttons: buttons
            }));
        }
        send("pointerdown", at[0], 0, 1);
        for (var i = 1; i < at.length; i++) {
            await sleep(16);
            send("pointermove", at[i], -1, 1);
        }
        await sleep(16);
        send("pointerup", at[at.length - 1], 0, 0);
        await sleep(0);
    }

    // How long the browser may take to hand the page an event of the mouse or
    // of a drag. A busy computer took longer than a second. One that took
    // that long is named in the run's notes, since a page that stands still
    // looks the same from here.
    var HEARD_MS = 5000, running = null;
    function late(name, sent) {
        var ms = performance.now() - sent;
        if (ms > 1000 && running) running.notes.push("slow: " + name + " came " + (ms / 1000).toFixed(1) + " s after it was sent");
    }

    // The real mouse, through cdp.py's cdpMouse binding: the browser takes
    // each event as input, as a mouse gives it, so pointer capture, the
    // click a release raises and the pointer's hover all run as they do
    // under a hand. type is mouseMoved, mousePressed or mouseReleased, at
    // x and y in the page's pixels, with the left button held while
    // buttons is 1, and the keys held that modifiers names (Alt 1, Ctrl
    // 2, Meta 4, Shift 8). which names the button pressed or let go,
    // "left" unless it is "middle" or "right", whose buttons are 4 and 2.
    // Each waits until the page has the event.
    async function mouse(type, x, y, buttons, modifiers, which) {
        if (typeof global.cdpMouse !== "function") throw new Error("cdp.py's mouse binding is not on the page");
        var name = type === "mousePressed" ? "pointerdown" : type === "mouseReleased" ? "pointerup" : "pointermove", sent = performance.now();
        // Safari's engine tells of the first press after a drag with
        // mousedown alone, for which the page raises the pointerdown itself
        // and marks it as the person's (shell/shell.js, pressAfterDrag).
        var names = type === "mousePressed" ? [name, "mousedown"] : [name];
        var seen = new Promise(function (resolve) {
            var timer = setTimeout(function () { done(false); }, HEARD_MS);
            function on(e) { if (e.isTrusted || e.person) done(true); }
            function done(heard) {
                clearTimeout(timer);
                names.forEach(function (n) { global.removeEventListener(n, on, true); });
                resolve(heard);
            }
            names.forEach(function (n) { global.addEventListener(n, on, true); });
        });
        global.cdpMouse(JSON.stringify({
            type: type, x: x, y: y, button: type === "mouseMoved" && !buttons ? "none" : which || "left",
            buttons: buttons, clickCount: type === "mouseMoved" ? 0 : 1, modifiers: modifiers || 0
        }));
        if (!(await seen)) throw new Error("the page had no " + name + " " + HEARD_MS / 1000 + " seconds after the mouse's " + type);
        late(name, sent);
        await sleep(16);
    }

    // A drag with the real mouse along points in the page's pixels: to
    // the first, pressed there, through the rest with the button held, and
    // let go at the last.
    async function mouseDrag(at) {
        await mouse("mouseMoved", at[0][0], at[0][1], 0);
        await mouse("mousePressed", at[0][0], at[0][1], 1);
        for (var i = 1; i < at.length; i++) await mouse("mouseMoved", at[i][0], at[i][1], 1);
        await mouse("mouseReleased", at[at.length - 1][0], at[at.length - 1][1], 0);
    }

    // The browser's own drag and drop, through cdp.py's cdpDrag binding.
    // dragHold(true) has the browser hand cdp.py each drag the page starts
    // with the real mouse, which a headless browser cannot carry itself,
    // and dragHold(false) stops that. dragEvent gives the browser the held
    // drag's dragEnter, dragOver, drop or dragCancel at x and y in the
    // page's pixels, as the system's drag loop would, and waits until the
    // page has the event that answers it: dragenter, dragover, drop, or
    // the source's dragend for a cancel.
    var DRAG_EVENTS = { dragEnter: "dragenter", dragOver: "dragover", drop: "drop", dragCancel: "dragend" };

    async function dragHold(on) {
        if (typeof global.cdpDrag !== "function") throw new Error("cdp.py's drag binding is not on the page");
        global.cdpDrag(JSON.stringify({ type: "intercept", enabled: !!on }));
        await sleep(100);
    }

    async function dragEvent(type, x, y) {
        if (typeof global.cdpDrag !== "function") throw new Error("cdp.py's drag binding is not on the page");
        var name = DRAG_EVENTS[type];
        if (!name) throw new Error("no drag event " + type);
        // A dragOver that takes the drag onto another element is answered
        // with dragenter there and dragleave where it was, and dragover
        // comes only with the next dragOver, as the system's drag loop
        // sends one on each move and on its timer (seen on a board's
        // page). So that dragOver is followed by a second one.
        var names = type === "dragOver" ? [name, "dragenter"] : [name];
        var got = await dragSend(type, x, y, names);
        if (got === "dragenter" && type === "dragOver") got = await dragSend(type, x, y, [name]);
        if (!got) throw new Error("the page had no " + name + " " + HEARD_MS / 1000 + " seconds after the drag's " + type + " at " + Math.round(x) + "," + Math.round(y)
            + " over " + describe(document.elementFromPoint(x, y)));
        await sleep(16);
    }

    // Sends one drag event and resolves to the name of the first of names
    // the page gets from the browser within HEARD_MS, or null. One that tells
    // of another place is not the answer: Firefox repeats the last one while
    // a drag rests. A place is sent again until it is answered, since WebKit
    // begins the drag a moment after its dragstart and tells of no move
    // before.
    function dragSend(type, x, y, names) {
        var sent = performance.now(), text = JSON.stringify({ type: type, x: x, y: y });
        var seen = new Promise(function (resolve) {
            var timer = setTimeout(function () { stop(); resolve(null); }, HEARD_MS);
            var again = type === "dragEnter" || type === "dragOver" ? setInterval(function () { global.cdpDrag(text); }, 700) : 0;
            function on(e) {
                if (!e.isTrusted) return;
                if (/enter$|over$/.test(e.type) && (Math.abs(e.clientX - x) > 1.5 || Math.abs(e.clientY - y) > 1.5)) return;
                clearTimeout(timer);
                stop();
                late(e.type, sent);
                resolve(e.type);
            }
            function stop() {
                clearInterval(again);
                names.forEach(function (n) { global.removeEventListener(n, on, true); });
            }
            names.forEach(function (n) { global.addEventListener(n, on, true); });
        });
        global.cdpDrag(text);
        return seen;
    }

    // The page as the focused window, through cdp.py's cdpFocus binding,
    // or not. A headless page is never the focused window, so focus() and
    // blur() move the focus with no focus or blur event, and leave raises
    // the blur by hand. With the page focused, the browser raises them as
    // a person's browser does: a script that checks what a blur does
    // within a page's own handlers, which a script cannot reach, turns it
    // on, and waits here until document.hasFocus() says so. Turned off,
    // the page went on reporting the focus (seen on a board's page),
    // so nothing is waited for then.
    async function focusPage(on) {
        if (typeof global.cdpFocus !== "function") throw new Error("cdp.py's focus binding is not on the page");
        global.cdpFocus(JSON.stringify({ enabled: !!on }));
        if (on) await waitFor(function () { return document.hasFocus(); }, 3000, "the page to take the focus");
        else await sleep(100);
    }

    // Sizes the page's window to w by h, as a person's smaller window
    // does, or with no sizes back to the 1600 by 1000 every run starts at
    // (cdp.py viewcall), and waits for the view to take that size.
    async function viewSize(w, h) {
        if (typeof global.cdpView !== "function") throw new Error("cdp.py's view binding is not on the page");
        global.cdpView(JSON.stringify(w ? { width: w, height: h } : {}));
        var W = w || 1600, H = h || 1000;
        await waitFor(function () { return innerWidth === W && innerHeight === H; }, 3000, "the view to stand " + W + " by " + H);
        await sleep(100);
    }

    // Holds a dialog's button whose words do not wrap to its room on a page
    // as narrow as a phone's: it ends within the dialog's body, and its words,
    // in SPAN, are cut short with an ellipsis.
    async function cutOnPhone(button, span, what) {
        await viewSize(360, 780);
        var body = button.closest(".pr-dlg-body"), end = body.getBoundingClientRect().right - (parseFloat(getComputedStyle(body).paddingRight) || 0);
        var at = button.getBoundingClientRect().right;
        var cut = span.scrollWidth > span.clientWidth && getComputedStyle(span).textOverflow === "ellipsis";
        await viewSize();
        if (at > end + 0.5 || !cut) throw new Error(what + " ends at " + Math.round(at) + " where its dialog has room to " + Math.round(end)
            + (cut ? "" : ", and its words are not cut short"));
    }

    // Holds a row that folds when its parts have no room on one line
    // (pages/pad-kit.js, foldingRow), once the page has drawn its width: each
    // part stands inside the row and clear of the others, and a fresh look of
    // the row, which an input event starts, leaves them where they are.
    async function rowHolds(row, parts, what) {
        await new Promise(function (resolve, reject) {
            var left = 4, timer = setTimeout(function () { reject(new Error("the page draws no frames for " + what)); }, 5000);
            (function next() {
                if (left-- > 0) requestAnimationFrame(next);
                else { clearTimeout(timer); resolve(); }
            })();
        });
        function places() {
            return parts.map(function (p) {
                var r = p.getBoundingClientRect();
                return [r.left, r.right, r.top, r.bottom].map(Math.round);
            });
        }
        var room = row.getBoundingClientRect(), now = places();
        now.forEach(function (r, i) {
            var name = parts[i].className;
            if (r[1] <= r[0] || r[0] < room.left - 1 || r[1] > room.right + 1 || r[2] < room.top - 1 || r[3] > room.bottom + 1)
                throw new Error(what + ": " + name + " stands outside the row, " + r[0] + " to " + r[1] + " in " + Math.round(room.left) + " to " + Math.round(room.right));
            now.slice(i + 1).forEach(function (q, k) {
                if (Math.min(r[1], q[1]) - Math.max(r[0], q[0]) > 1 && Math.min(r[3], q[3]) - Math.max(r[2], q[2]) > 1)
                    throw new Error(what + ": " + name + " stands on " + parts[i + 1 + k].className);
            });
        });
        row.dispatchEvent(new Event("input"));
        var then = places();
        if (String(then) !== String(now)) throw new Error(what + " did not fold anew by itself, its parts stood at " + now.join(" | ") + " and belong at " + then.join(" | "));
    }

    // Has the browser behave as one on a touch screen, or ends that (cdp.py
    // touchcall).
    async function touchScreen(on) {
        if (typeof global.cdpTouch !== "function") throw new Error("cdp.py's touch binding is not on the page");
        global.cdpTouch(JSON.stringify({ type: "emulate", enabled: !!on }));
        await sleep(100);
    }

    function sendTouch(type, x, y) { global.cdpTouch(JSON.stringify({ type: type, x: x, y: y })); }

    // What the page hears of one finger until stop(): when it came down,
    // first moved and went up, by the page's clock, where it was last, and how
    // often the browser took it away. A busy computer hands the steps over
    // late and several moves as one, so a test goes by what was heard, never
    // by the time since it sent a step. A finger that scrolls ends in a
    // touchend.
    function hearFinger() {
        var heard = { down: 0, moved: 0, up: 0, cancels: 0, at: null }, on = { capture: true, passive: true };
        var kinds = ["pointerdown", "pointermove", "pointerup", "pointercancel", "touchend", "touchcancel"];
        function hear(e) {
            if (!e.isTrusted || (e.pointerType !== undefined && e.pointerType !== "touch")) return;
            var now = performance.now();
            if (e.type === "pointerdown") heard.down = heard.down || now;
            else if (e.type === "pointercancel") heard.cancels++;
            else if (e.type === "pointermove") {
                heard.moved = heard.moved || now;
                heard.at = [e.clientX, e.clientY];
            } else heard.up = heard.up || now;
        }
        kinds.forEach(function (k) { global.addEventListener(k, hear, on); });
        heard.stop = function () {
            kinds.forEach(function (k) { global.removeEventListener(k, hear, on); });
            return heard;
        };
        return heard;
    }

    // One finger along points in the page's pixels: down at the first,
    // through the rest in short steps, and up at the last. One point alone
    // is a tap. Returns what the page heard of it (hearFinger).
    async function touchDrag(at) {
        var heard = hearFinger();
        try {
            sendTouch("touchStart", at[0][0], at[0][1]);
            await waitFor(function () { return heard.down; }, HEARD_MS, "the page to hear the finger");
            for (var i = 1; i < at.length; i++) {
                for (var k = 1; k <= 10; k++) {
                    sendTouch("touchMove", at[i - 1][0] + (at[i][0] - at[i - 1][0]) * k / 10, at[i - 1][1] + (at[i][1] - at[i - 1][1]) * k / 10);
                    await sleep(16);
                }
            }
            sendTouch("touchEnd", 0, 0);
            await waitFor(function () { return heard.up; }, HEARD_MS, "the page to hear the finger lift");
        } finally {
            heard.stop();
        }
        await sleep(300);
        return heard;
    }

    // Types a text into the element with the focus as a keyboard does,
    // through cdp.py's cdpType binding, so the browser puts each character
    // in and raises its own events, and waits until the box reads want.
    async function typeKeys(input, text, want, what) {
        if (typeof global.cdpType !== "function") throw new Error("cdp.py's typing binding is not on the page");
        if (document.activeElement !== input) throw new Error(what + " does not have the focus");
        global.cdpType(JSON.stringify({ text: text }));
        try { await waitFor(function () { return input.value === want; }, HEARD_MS); }
        catch (e) { throw new Error(what + " reads " + JSON.stringify(input.value) + " after " + JSON.stringify(text) + " was typed, not " + JSON.stringify(want)); }
    }

    // The real keyboard, through cdp.py's cdpType binding: the browser takes
    // the key as input and does for it what it does under a hand, such as the
    // click that Enter and Space give the button with the focus. how is
    // "down" or "up", and name one of cdp.py's KEYS. Waits until the page has
    // the event. A key that is an input of a recording ends at the page's
    // first listener (shell/recording.js), and is heard as it ends.
    async function key(how, name) {
        if (typeof global.cdpType !== "function") throw new Error("cdp.py's typing binding is not on the page");
        var type = how === "up" ? "keyup" : "keydown", stop = Event.prototype.stopImmediatePropagation, heard = false;
        function on(e) { if (e.type === type && e.isTrusted && e.code === name) heard = true; }
        Event.prototype.stopImmediatePropagation = function () { on(this); return stop.call(this); };
        global.addEventListener(type, on, true);
        try {
            global.cdpType(JSON.stringify({ key: name, how: how }));
            await waitFor(function () { return heard; }, HEARD_MS, "the page to hear " + name + " go " + how);
        } finally {
            global.removeEventListener(type, on, true);
            Event.prototype.stopImmediatePropagation = stop;
        }
        await sleep(0);
    }

    // The words a shared ComboBox's box shows.
    function comboShows(select) {
        var t = select && select.boxCombo && select.boxCombo.box.querySelector(".ui-combo-text");
        return t ? t.textContent : null;
    }

    function fresh() {
        return new Promise(function (resolve, reject) {
            var ws = new WebSocket((location.protocol === "https:" ? "wss:" : "ws:") + "//" + location.host + "/ws");
            var timer = setTimeout(function () {
                try { ws.close(); } catch (e) { }
                reject(new Error("no graph came on a fresh connection in 30 s"));
            }, 30000);
            ws.onmessage = function (ev) {
                var m;
                try { m = JSON.parse(ev.data); } catch (e) { return; }
                if (!m || m.op !== "graph") return;
                clearTimeout(timer);
                try { ws.close(); } catch (e) { }
                var byId = new Map();
                (function index(v) {
                    if (v === null || typeof v !== "object") return;
                    if (Array.isArray(v)) { v.forEach(index); return; }
                    if (v.$ref !== undefined) return;
                    if (v.$id !== undefined) byId.set(v.$id, v);
                    for (var k in v) if (k !== "$id" && k !== "$type") index(v[k]);
                })(m.root);
                resolve({
                    obj: function (id) { return byId.get(id); },
                    get: function (id, prop) {
                        var o = byId.get(id);
                        if (!o) throw new Error("the box's graph holds no object " + id);
                        return o[prop];
                    }
                });
            };
            ws.onerror = function () {
                clearTimeout(timer);
                reject(new Error("the fresh connection failed"));
            };
        });
    }

    // A second connection that keeps the change messages for some members
    // of one object, each with the time it came (performance.now()), until
    // stop() closes it. Its graph comes first and is passed over. The ids
    // are the page's, since the box keeps one ObjectIds for every
    // connection (CoreHost.cs).
    function listen(id, members) {
        return new Promise(function (resolve, reject) {
            var ws = new WebSocket((location.protocol === "https:" ? "wss:" : "ws:") + "//" + location.host + "/ws");
            var got = [], ready = false;
            var timer = setTimeout(function () {
                try { ws.close(); } catch (e) { }
                reject(new Error("no graph came on the listening connection in 30 s"));
            }, 30000);
            ws.onmessage = function (ev) {
                var m;
                try { m = JSON.parse(ev.data); } catch (e) { return; }
                if (!m) return;
                if (m.op === "graph" && !ready) {
                    ready = true;
                    clearTimeout(timer);
                    resolve({ stop: function () { try { ws.close(); } catch (e) { } return got; } });
                } else if (m.op === "change" && m.id === id && members.indexOf(m.prop) >= 0) {
                    got.push({ t: performance.now(), prop: m.prop, value: m.value });
                }
            };
            ws.onerror = function () {
                clearTimeout(timer);
                reject(new Error("the listening connection failed"));
            };
        });
    }

    // The page's own connection, heard the same way: the change messages
    // the shell hands to padforge.model.receive, which it looks up on each
    // message (web/shell/shell.js, connect), in got as they come,
    // until stop() puts the page's function back.
    function tap(id, members) {
        var model = global.padforge && global.padforge.model;
        if (!model || typeof model.receive !== "function") throw new Error("the page's model has no receive");
        var own = model.receive, got = [];
        model.receive = function (m) {
            if (m && m.op === "change" && m.id === id && members.indexOf(m.prop) >= 0)
                got.push({ t: performance.now(), prop: m.prop, value: m.value });
            return own.apply(this, arguments);
        };
        return { got: got, stop: function () { model.receive = own; return got; } };
    }

    // The calls and commands the page sends, heard the same way: each
    // invoke that goes through padforge.model.invoke, which the page's
    // sections look up on each call (web/pages/pad-kit.js, Source's
    // invoke), whose command is one of names, with the object's id and the
    // arg as the page gave it, until stop() puts the page's function back.
    function asks(names) {
        var model = global.padforge && global.padforge.model;
        if (!model || typeof model.invoke !== "function") throw new Error("the page's model has no invoke");
        var own = model.invoke, got = [];
        model.invoke = function (obj, command, arg) {
            if (names.indexOf(command) >= 0) got.push({ t: performance.now(), id: obj && obj.$id, command: command, arg: arg });
            return own.apply(this, arguments);
        };
        return { got: got, stop: function () { model.invoke = own; return got; } };
    }

    // Presses key on el times times, as a held key does. The box hears all
    // that the page sends meanwhile 100 ms late, as over a slow Wi-Fi.
    async function holdKey(el, key, times) {
        var own = WebSocket.prototype.send;
        WebSocket.prototype.send = function (data) {
            var line = this;
            setTimeout(function () { own.call(line, data); }, 100);
        };
        try {
            for (var n = 0; n < times; n++) {
                el.dispatchEvent(new KeyboardEvent("keydown", { key: key, bubbles: true, cancelable: true, repeat: n > 0 }));
                await sleep(33);
            }
            await sleep(900);
        } finally {
            WebSocket.prototype.send = own;
        }
    }

    // The fade of a picture as it comes (Controls/Appear.cs): waits for the
    // one animation of the part find() gives, holds it, and reads the part's
    // opacity at eleven moments of it. It has to begin at 0, never fall and
    // end at the opacity the part has at rest, 1 or a cold controller's 0.52.
    // An animation of one keyframe with no offset runs the other way, from
    // the part as it stands to clear, and then jumps back.
    async function fadesIn(find, what) {
        var a = await waitFor(function () {
            var part = find(), all = part && part.getAnimations ? part.getAnimations() : [];
            return all.length === 1 && all[0];
        }, 20000, "the fade of " + what);
        var part = a.effect.target, length = a.effect.getTiming().duration, seen = [];
        a.pause();
        for (var i = 0; i <= 10; i++) {
            a.currentTime = Math.min(length * i / 10, length - 0.01);
            seen.push(+(+getComputedStyle(part).opacity).toFixed(3));
        }
        a.finish();
        var rest = +getComputedStyle(part).opacity, falls = seen.some(function (o, n) { return n > 0 && o < seen[n - 1]; });
        if (seen[0] > 0.01 || seen[10] < rest * 0.99 || falls || !(rest > 0)) throw new Error("the fade of " + what + " goes " + seen.join(", ") + " and rests at " + rest);
        return "the fade of " + what + " goes from " + seen[0] + " over " + seen[5] + " to " + seen[10] + " in " + length + " ms";
    }

    // What a script hands back: the records of units whose writes the box
    // read back, the units it passed over and why, and notes.
    // Puts el's bottom 8 over the bottom of what its scroll box shows, so a
    // list it opens has no room under it: by a scroll, and where the
    // scroll cannot reach so far, with room added over the box's content.
    // Returns what puts the scroll box back.
    function toViewBottom(el, what) {
        var s = el.parentElement;
        while (s && !/(auto|scroll)/.test(getComputedStyle(s).overflowY)) s = s.parentElement;
        if (!s) throw new Error("no scroll box holds " + what);
        var keep = s.style.paddingTop, top0 = s.scrollTop;
        var floor = Math.min(s.getBoundingClientRect().bottom, innerHeight) - 8;
        var want = s.scrollTop + el.getBoundingClientRect().bottom - floor;
        if (want < 0) {
            s.style.paddingTop = (parseFloat(getComputedStyle(s).paddingTop) - want) + "px";
            want = 0;
        }
        s.scrollTop = want;
        var at = el.getBoundingClientRect().bottom;
        function back() {
            s.style.paddingTop = keep;
            s.scrollTop = top0;
        }
        if (Math.abs(at - floor) >= 2) {
            back();
            throw new Error(what + "'s bottom went to " + at.toFixed(1) + ", not " + floor.toFixed(1));
        }
        return back;
    }

    function result(file) {
        running = { file: file, ok: false, records: [], skipped: [], notes: [], error: null };
        return running;
    }

    // Presses a section's button on the pad page of the controller at pi,
    // found by its name, once a person could press it. The shell shows a
    // page on the address's change event (shell.js, route), so the buttons
    // of a page kept hidden since an earlier visit exist and take no room
    // until then. The press waits for the button to take room, then for the
    // controller's tab to rest for a second with no write of the page's
    // unanswered (pages/pad.js, followsBox and padforge.pad.sentTab), since the
    // box's answer to a write takes back a press made before it, and then
    // for the button to read checked.
    async function section(pi, name) {
        var shell = global.BoxShell;
        var b = await waitFor(function () {
            var all = Array.prototype.filter.call(document.querySelectorAll("#page-pad .section-strip-button"), function (x) {
                var n = x.querySelector(".section-name"), r = x.getBoundingClientRect();
                return !!n && n.textContent === name && r.width >= 1 && r.height >= 1;
            });
            return all.length === 1 && all[0];
        }, 10000, "the " + name + " button");
        var pad = shell.padOf(pi), restFrom = Date.now(), lastTab = pad ? pad.SelectedConfigTab : undefined;
        await waitFor(function () {
            pad = shell.padOf(pi);
            if (!pad) return false;
            if (pad.SelectedConfigTab !== lastTab) { lastTab = pad.SelectedConfigTab; restFrom = Date.now(); }
            return global.padforge.pad.sentTab(pad) === -1 && Date.now() - restFrom >= 1000;
        }, 10000, "the controller's tab at rest");
        click(b, name);
        await waitFor(function () { return b.getAttribute("aria-checked") === "true"; }, 5000, "the " + name + " button pressed");
        return b;
    }

    // A board whose USB port is wired to its own USB host gets the pad it
    // presents back as one more controller, some seconds after a run has made
    // it. The open pad page then shows that pad's offer under its head and
    // moves everything below it, also in the middle of a press or under an
    // open list. A run that works down there waits for that offer first, for
    // up to 8 seconds, and turns it down. On a box at a PC none comes.
    async function ownOffer() {
        function band() { return document.querySelector(".pad-offer:not([hidden])"); }
        for (var i = 0; i < 40 && !band(); i++) await sleep(200);
        if (!band()) return false;
        click(band().querySelector(".pad-offer-dismiss"), "Not Now");
        await waitFor(function () { return !band(); }, 3000, "the offer of the made controller's own pad to go");
        return true;
    }

    // Deletes the problem recording a run made, for a run that ends before
    // it saved or deleted it. The box holds the review: it stands over every
    // page, in every browser, until someone closes it, and a recording whose
    // review is closed waits on Home. A recording that still runs is stopped,
    // which opens its review. home is true for a run that began with nothing
    // waiting on Home, so what waits there is its own.
    // A run calls this from its press on, before the box has answered, so a
    // recording can still start or stop here.
    async function dropRecording(home) {
        var model = global.padforge.model, alone = 0, running = 0, stopped = false;
        function main() { return model.root().Main; }
        function engine() { return model.root().Live.Engine; }
        function review() { return main().RecordingReview || null; }
        function waits() { return home === true && engine().HasWaitingRecording === true; }
        // A finished recording can wait on Home for a moment before its
        // review opens, so one is taken from there after a second alone. A
        // run that ended right after its recording was saved left none. The
        // stop goes out once, and only where the recording runs on for a
        // second, since a stop the run sent itself can still be on its way
        // and a second press would start another recording.
        var left = await waitFor(function () {
            running = main().Settings.IsProblemRecording === true ? running + 1 : 0;
            if (running > 25 && !stopped) { stopped = true; model.invoke(main().Settings, "RecordProblem_Click", null); }
            alone = waits() ? alone + 1 : 0;
            return review() || alone > 25;
        }, 25000).catch(function () { return false; });
        if (!left) return;
        if (review()) {
            // Delete rests while the recording is saved, which closes the
            // review too.
            await waitFor(function () { return !review() || review().CanDelete === true; }, 30000, "the review's Delete to be on");
            if (review()) model.invoke(review(), "Delete_Click", null);
            await waitFor(function () { return !review(); }, 15000, "the review to go");
        } else model.invoke(engine(), "RecordingDelete_Click", null);
        if (home === true) await waitFor(function () { return !waits(); }, 8000, "the run's recording to leave Home");
    }

    global.BoxClick = {
        sleep: sleep, deadline: deadline, step: step, waitFor: waitFor, reachable: reachable, click: click,
        leave: leave, typeThenLeave: typeThenLeave, typeLive: typeLive, slide: slide, press: press, key: key, drag: drag, mouse: mouse, mouseDrag: mouseDrag,
        dragHold: dragHold, dragEvent: dragEvent, focusPage: focusPage, comboPick: comboPick,
        openList: openList, listAtRest: listAtRest, pressChevron: pressChevron, editComboType: editComboType, editComboPick: editComboPick, comboShows: comboShows, toViewBottom: toViewBottom, viewSize: viewSize, cutOnPhone: cutOnPhone, rowHolds: rowHolds, touchScreen: touchScreen, touchDrag: touchDrag, hearFinger: hearFinger, typeKeys: typeKeys, fresh: fresh, listen: listen, tap: tap, holdKey: holdKey, asks: asks, result: result, fadesIn: fadesIn, section: section, ownOffer: ownOffer, dropRecording: dropRecording
    };
})(window);
