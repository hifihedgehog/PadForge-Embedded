// Checks what the Wi-Fi setup view (setup.html) says after a join that failed.
// The view stands in a frame of its own, with the run's answers in place of the
// box's: /setup is served on the box's own access point alone.
// - A phone that comes back loads the view anew, and it names the network and
//   the reason the box gives: the password, a network out of reach, no address.
// - With no reason it says that the join failed and names no password.
// - It says nothing of a join it has no name for (the box's own display made
//   it), while the box is joining, or when none failed.
// - In a view that stayed open, a failure with no reason names the password for
//   a locked network and not for an open one.
// - A network that hides its name is joined by the name that is typed, with a
//   password or without one, and a failure says to check the name.
(async function () {
    "use strict";
    var B = window.BoxClick;
    var args = window.__boxClick || {};
    var out = B.result("setup.html");
    var frame = null, html = "", asked = null;
    var state = null, NETWORKS = [{ id: "41", ssid: "Attic", signal: 80, security: "wpa-psk" }, { id: "42", ssid: "Cafe", signal: 60, security: "none" }];
    var GONE = "no longer sees", ADDRESS = "got no address", PLAIN = "could not join", CHECK = "Check the password";

    // Loads the view with its requests answered here.
    async function open(first) {
        state = first;
        if (frame) frame.remove();
        frame = document.createElement("iframe");
        frame.style.cssText = "position: fixed; inset: 0; width: 500px; height: 900px; z-index: 1000; background: #000";
        window.setupAnswer = function (path, init) {
            if (path === "/setup/join") asked = JSON.parse(init.body);
            var a = path === "/setup/state" ? state : path === "/setup/networks" ? { networks: NETWORKS } : { accepted: true, address: "http://box.local/" };
            return Promise.resolve(new Response(JSON.stringify(a), { status: 200 }));
        };
        frame.srcdoc = html.replace("<head>", "<head><script>window.fetch = function (path, init) { return parent.setupAnswer(path, init); };</scr" + "ipt>");
        document.body.appendChild(frame);
        await B.waitFor(function () { return frame.contentDocument && frame.contentDocument.querySelectorAll("#networks button").length === 3; }, 8000, "the networks");
    }
    function said() {
        var p = frame.contentDocument.getElementById("problem");
        return p.hidden ? "" : frame.contentDocument.getElementById("problem-text").textContent;
    }
    function failed(reason, tried, error) { return { state: "hotspot", error: error || "could not join", reason: reason, tried: tried, givesCode: true, code: "" }; }
    function expect(what, text, parts, without) {
        var bad = parts.filter(function (p) { return text.indexOf(p) < 0; });
        if (bad.length || (!parts.length && text) || (without && text.indexOf(without) >= 0)) throw new Error(what + ": the view says \"" + text + "\"");
    }

    try {
        B.deadline(args.limitMs || 90000);
        html = await (await fetch("/setup.html")).text();
        if (html.indexOf("<head>") < 0) throw new Error("the view has no head to add to");

        await open(failed("password", "Attic"));
        // The display's sentence for this one speaks of "this device", the box.
        // Here that would be the phone.
        expect("a wrong password", said(), ["Attic", PLAIN, CHECK], "this device");
        await open(failed("gone", "Attic"));
        expect("a network out of reach", said(), ["Attic", GONE]);
        await open(failed("address", "Cafe"));
        expect("no address", said(), ["Cafe", ADDRESS]);
        await open(failed(null, "Cafe"));
        expect("no reason", said(), ["Cafe", PLAIN], CHECK);
        await open(failed(null, "Cafe", "could not save"));
        expect("a profile not saved", said(), ["Cafe", "could not save"]);
        out.records.push({ line: 1, check: "a setup view loaded after a failed join names the network and the box's reason" });

        await open(failed("password", null));
        expect("a join from the box's own display", said(), []);
        await open({ state: "joining", error: "could not join", reason: null, tried: "Attic", givesCode: true });
        expect("a box that is joining", said(), []);
        await open({ state: "hotspot", error: null, reason: null, tried: null, givesCode: true });
        expect("no failure", said(), []);
        out.records.push({ line: 1, check: "it says nothing of a join without a name, while the box joins, or with no failure" });

        for (var i = 0; i < 2; i++) {
            await open({ state: "hotspot", error: null, reason: null, tried: null, givesCode: true });
            var d = frame.contentDocument;
            d.querySelectorAll("#networks button")[i].click();
            d.getElementById("password").value = "12345678";
            d.getElementById("connect").click();
            await B.waitFor(function () { return !d.getElementById("handover").hidden; }, 5000, "the hand-over");
            state = failed(null, NETWORKS[i].ssid);
            await B.waitFor(function () { return !!said(); }, 8000, "the failure");
            // The view asks the state once more as it draws the list again.
            await B.sleep(500);
            expect("a view that stayed open, " + NETWORKS[i].ssid, said(), [NETWORKS[i].ssid, PLAIN].concat(i === 0 ? [CHECK] : []), i === 0 ? null : CHECK);
        }
        out.records.push({ line: 1, check: "a view that stayed open names the password for a locked network alone" });

        for (var k = 0; k < 2; k++) {
            await open({ state: "hotspot", error: null, reason: null, tried: null, givesCode: true });
            var v = frame.contentDocument, el = function (id) { return v.getElementById(id); };
            if (el("name-field").getClientRects().length) throw new Error("the name's field shows before another network is picked");
            el("other-network").click();
            if (!el("name-field").getClientRects().length || !el("password-field").getClientRects().length || !el("password-hint").getClientRects().length)
                throw new Error("another network asks for no name, no password or says nothing about one that has none");
            asked = null;
            el("connect").click();
            await B.sleep(100);
            if (asked) throw new Error("a join without a name was sent");
            el("name").value = " Cellar ";
            el("password").value = k ? "" : "12345678";
            el("connect").click();
            await B.waitFor(function () { return !el("handover").hidden; }, 5000, "the hand-over to a typed network");
            if (JSON.stringify(asked) !== JSON.stringify({ name: "Cellar", password: k ? "" : "12345678" })) throw new Error("the join of a typed network is " + JSON.stringify(asked));
            state = failed("gone", null);
            await B.waitFor(function () { return !!said(); }, 8000, "the failure of a typed network");
            await B.sleep(500);
            expect("a typed network that is not there", said(), ["Cellar", "Check the name"]);
            v.querySelectorAll("#networks button")[0].click();
            if (el("name-field").getClientRects().length || el("password-hint").getClientRects().length) throw new Error("a network of the list asks for a name");
        }
        out.records.push({ line: 1, check: "a network that hides its name is joined by the name typed, and a failure says to check the name" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        if (frame) frame.remove();
        delete window.setupAnswer;
    }
    return out;
})()
