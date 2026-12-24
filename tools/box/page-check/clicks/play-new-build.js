// Checks that Remote Play's page loads again after its program became another
// build, and only while no picture runs (shell/play-build.js). The page under
// test is /play in a window of its own, since it refuses a frame. The run
// changes the build that page thinks it came from, which is what an update
// changes on the other side, and names the states of js/play_client.js on its
// body, since a copy with no paired PC has no picture. The dropped line itself
// is the client's part and is not checked here.
//
// It loads again as well when the box asks for the access code, which is the
// answer to a browser that a new code signed out. The run gives that answer in
// the box's place, so no code changes.
(async function () {
    "use strict";
    var B = window.BoxClick, args = window.__boxClick || {}, out = B.result("WebAssets/play.html");
    var other = null, loads = 0;

    function doc() { return other.document; }
    function tag() { return doc().querySelector('script[src="/shell/play-build.js"]'); }
    function state() { return doc().body.getAttribute("data-state"); }
    function put(s) { doc().body.setAttribute("data-state", s); }
    function ready() { return other.document && doc().readyState === "complete" && !!tag() && state(); }
    function older() { other.pageCheckMark = true; tag().setAttribute("data-build", "0123456789ab"); }
    function check(ok, what) { if (!ok) throw new Error(what); }
    // A copy with no paired PC ends the talk by itself.
    async function stop() {
        if (["idle", "ended"].indexOf(state()) < 0) doc().getElementById("playButton").click();
        await B.waitFor(function () { return ["idle", "ended"].indexOf(state()) >= 0; }, 5000, "Stop to stop");
    }
    async function loaded(what, ms) {
        await B.waitFor(function () { return other.pageCheckMark !== true && ready(); }, ms, what + ": the page to load again");
        check(tag().getAttribute("data-build") === window.BoxWords.build, what + ": the page names another build");
        loads++;
        other.sessionStorage.removeItem("padforge-play-load");
    }
    async function stays(what, ms) {
        await B.sleep(ms);
        check(other.pageCheckMark === true, what + ": the page loaded again");
    }

    try {
        B.deadline(args.limitMs || 120000);
        var r = await fetch("/play", { credentials: "same-origin", cache: "no-store" });
        check(r.status === 200 && r.headers.get("X-PadForge-Build") === window.BoxWords.build, "the answer does not name the program's build");
        // The browser opens a window for a real press alone.
        var b = document.createElement("button");
        b.style.cssText = "position:fixed;left:0;top:0;width:60px;height:60px;z-index:100000";
        b.onclick = function () { other = window.open("/play", "_blank"); };
        document.body.appendChild(b);
        await B.mouse("mouseMoved", 30, 30, 0);
        await B.mouse("mousePressed", 30, 30, 1);
        await B.mouse("mouseReleased", 30, 30, 0);
        b.remove();
        check(other, "the browser opened no window");
        await B.waitFor(ready, 20000, "Remote Play's page");
        check(tag().getAttribute("data-build") === window.BoxWords.build, "the page names another build");
        await stop();

        B.step("the same build");
        other.pageCheckMark = true;
        await stays("the same build", 8000);

        B.step("a picture that runs");
        older();
        for (var s of ["playing", "held", "starting", "waiting", "tap", "asking"]) {
            put(s);
            await stays("while " + s, s === "playing" ? 7000 : 2000);
        }
        put("lost");
        await loaded("a line that dropped", 5000);
        check(state() !== "idle", "the page does not ask for the picture again");
        out.notes.push("after a dropped line the page loads again and asks for the picture, state " + state());

        B.step("a page with nothing started");
        await stop();
        doc().getElementById("menuButton").click();
        check(!doc().getElementById("menu").hidden, "the menu is not open");
        older();
        await stays("an open menu", 7000);
        doc().getElementById("scrim").click();
        await B.waitFor(function () { return doc().getElementById("menu").hidden; }, 3000, "the menu to close");
        await loaded("a closed menu", 9000);
        check(state() === "idle", "a page with nothing started is " + state());

        B.step("a dropped line with Play When This Page Opens off");
        doc().getElementById("playOnOpen").click();
        check(doc().getElementById("playOnOpen").getAttribute("aria-checked") === "false", "the switch is not off");
        older();
        put("lost");
        await loaded("the switch off", 5000);
        check(state() !== "idle", "the page does not ask for the picture again with the switch off");
        await stop();

        B.step("a finger on the pad");
        older();
        doc().body.dispatchEvent(new other.PointerEvent("pointerdown", { bubbles: true, isPrimary: true }));
        await stays("a finger on the pad", 7000);
        doc().body.dispatchEvent(new other.PointerEvent("pointerup", { bubbles: true, isPrimary: true }));
        await loaded("a finger that left", 9000);

        B.step("one load for one build");
        other.sessionStorage.setItem("padforge-play-load", window.BoxWords.build);
        older();
        await stays("a second load for the same build", 7000);

        B.step("a new access code");
        other.sessionStorage.removeItem("padforge-play-load");
        other.pageCheckMark = true;
        other.fetch = function () { return Promise.resolve(new other.Response(null, { status: 401 })); };
        put("playing");
        await stays("a picture that runs when the code is replaced", 3000);
        put("lost");
        await loaded("a browser that was signed out", 5000);
        await stop();
        other.pageCheckMark = true;
        other.fetch = function () { return Promise.resolve(new other.Response(null, { status: 401 })); };
        put("asking");
        await loaded("a browser that was signed out as it asked for the picture", 5000);
        await stop();

        out.records.push({ line: 0, check: "Remote Play's page loads again when another build answers, " + loads
            + " times in the run, once the picture is over, the menu is closed and no finger is down" });
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        if (other) other.close();
    }
    return out;
})()
