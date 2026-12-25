// The button that asks for the access code for somebody who stands at the device
// PadForge runs on. It is on the page that asks for the code (model/PageServer.cs,
// AtBoxButton) and in the setup view (setup.html). Once it is pressed, the page
// shows six keys. Pressed one after the other on a controller that a cable connects
// to the device, they bring this browser the code (model/AtBox.cs).
//
// Both pages open without the code, and the page server gives this file out
// without it as well. The button stays hidden until this script shows it, so
// neither page has one where scripts are off.
//
// What a page marks with data-state shows while the ask is in one of the states
// named there. They are the box's own (AtBoxSays), and "lost" when it stops
// answering. The list among them takes the keys. The code goes into the page's
// field for it, whose button opens the page. The setup view has no such field and
// hears of the code by the event "code" at #at-box.
(function () {
    "use strict";
    var box = document.getElementById("at-box");
    if (!box || !window.fetch) return;
    var button = box.querySelector("button"), row = document.querySelector("ol[data-state]");
    var KEY = "padforge-at-box", EVERY_MS = 500, LOST_AFTER = 20;
    var ARROWS = { left: 8592, up: 8593, right: 8594, down: 8595 };
    // silent counts the requests since the last answer. A clock would count the
    // time a phone slept as well. sent and got number the requests: one that is
    // answered after a later one, or after the ask has ended, changes nothing.
    var name = "", timer = 0, silent = 0, heard = false, sent = 0, got = 0;

    // The box tells browsers apart by a name that each makes up for itself. The
    // browser keeps it, so its tabs are one.
    function takeName() {
        try { name = localStorage.getItem(KEY) || name; } catch (e) { }
        if (!name) {
            name = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(16)), function (b) {
                return (b + 256).toString(16).slice(1);
            }).join("");
        }
        try { localStorage.setItem(KEY, name); } catch (e) { }
    }

    function show(state) {
        Array.prototype.forEach.call(document.querySelectorAll("[data-state]"), function (line) {
            line.hidden = line.getAttribute("data-state").split(" ").indexOf(state) < 0;
        });
    }

    // An arrow has a word for a screen reader. The row is built once, so that one
    // does not read it all again after each press. The marks show that the device
    // hears the controller.
    function draw(keys, words, done) {
        if (row.getAttribute("data-keys") !== keys.join(" ")) {
            row.setAttribute("data-keys", keys.join(" "));
            row.textContent = "";
            keys.forEach(function (key, i) {
                var cap = row.appendChild(document.createElement("li"));
                if (!ARROWS[key]) {
                    cap.textContent = words[i];
                    return;
                }
                var arrow = cap.appendChild(document.createElement("span"));
                arrow.setAttribute("role", "img");
                arrow.setAttribute("aria-label", words[i]);
                arrow.textContent = String.fromCharCode(ARROWS[key]);
            });
        }
        Array.prototype.forEach.call(row.children, function (cap, i) {
            cap.className = i < done ? "done" : "";
        });
    }

    function end(state) {
        clearInterval(timer);
        got = sent;
        button.disabled = false;
        show(state);
    }

    // The press is told until the box has answered it, and after that the page
    // goes on asking. The box ends the ask of a page that does not.
    function ask() {
        var mine = ++sent;
        fetch("/at-box", {
            method: heard ? "GET" : "POST",
            cache: "no-store",
            headers: { "X-PadForge-AtBox": name }
        }).then(function (r) {
            return r.ok ? r.json() : null;
        }).then(function (a) {
            if (!a || mine <= got) return;
            got = mine;
            heard = true;
            silent = 0;
            if (a.state === "code") {
                take(a);
            } else if (a.state === "over" || a.state === "others") {
                end(a.state);
            } else {
                if (a.state === "press") draw(a.keys, a.words, a.done);
                show(a.state);
            }
        }).then(null, function () { });
    }

    function take(a) {
        end("code");
        box.hidden = true;
        var field = document.querySelector("form input[name=code]");
        if (field) {
            field.value = a.code;
            field.form.querySelector("button").focus();
        }
        box.dispatchEvent(new CustomEvent("code", { detail: a }));
    }

    button.addEventListener("click", function () {
        takeName();
        button.disabled = true;
        silent = 0;
        heard = false;
        timer = setInterval(function () {
            // The setup view takes the button away when it goes on to the join.
            if (!box.offsetParent) end("over");
            else if (++silent > LOST_AFTER) end("lost");
            else ask();
        }, EVERY_MS);
        ask();
    });

    box.hidden = false;
})();
