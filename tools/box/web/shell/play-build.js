// Remote Play's page after an update. The page is PadForge's (play.html and
// its scripts), and the box adds this file to it (model/WebLayouts.cs,
// ServePlayPage) with the build of the program the page came from. A page that
// stayed open while the box was updated would go on with the old scripts. So it
// asks the box for its build, and loads again when another one answers.
//
// It does so only while no picture runs: when nothing was started, when the
// picture is over, or when the line dropped, which is what an update does to a
// page that was playing. That page asks for the picture again once it is loaded,
// and one where nothing was started stays as it is, whatever Play When This
// Page Opens says. An open menu or a finger on the pad holds it back.
//
// A new access code signs this browser out and cuts its lines. The page would
// take that for a PC that is away, since no socket says why it was refused. The
// box's answer here does, and the page loads again, which asks for the code. A
// page that has just asked for the picture does so too.
(function () {
    "use strict";
    var tag = document.currentScript;
    var LOAD = "padforge-play-load";       // the build this tab loaded again for, so that it does so once
    var AGAIN = "padforge-play-again";     // "play" when the page was playing, else "rest"
    var pressed = false, asking = false, askedAt = Date.now();

    // js/play_client.js names its state on the body (show).
    function state() { return document.body.getAttribute("data-state"); }

    function free(also) {
        return ["idle", "ended", "lost", also].indexOf(state()) >= 0
            && !pressed && !document.hidden && document.getElementById("menu").hidden;
    }

    // A page that has no line and wants one asks once a second, since the
    // client opens a new line as soon as the box is back.
    function look() {
        var wants = ["lost", "asking"].indexOf(state()) >= 0;
        if (asking || !free("asking") || Date.now() - askedAt < (wants ? 900 : 5000)) return;
        asking = true;
        fetch("/play" + location.search, { method: "HEAD", credentials: "same-origin", cache: "no-store" }).then(function (r) {
            if (r.status !== 401) comesFrom(r.headers.get("X-PadForge-Build"));
            else if (free("asking")) location.reload();
        }).catch(function () { }).then(function () {
            asking = false;
            askedAt = Date.now();
        });
    }

    function comesFrom(build) {
        var own = tag.getAttribute("data-build");
        if (!own || !build || build === own || !free()) return;
        try {
            if (sessionStorage.getItem(LOAD) === build) return;
            sessionStorage.setItem(LOAD, build);
            sessionStorage.setItem(AGAIN, state() === "lost" ? "play" : "rest");
        } catch (e) { return; }
        location.reload();
    }

    window.addEventListener("pointerdown", function () { pressed = true; }, true);
    ["pointerup", "pointercancel"].forEach(function (kind) {
        window.addEventListener(kind, function (e) { if (e.isPrimary !== false) pressed = false; }, true);
    });

    // The client's own start comes first, since its script stands before this one.
    document.addEventListener("DOMContentLoaded", function () {
        var again = null;
        try { again = sessionStorage.getItem(AGAIN); sessionStorage.removeItem(AGAIN); } catch (e) { }
        // The menu's button is Play in the one case and Stop in the other.
        if (again === "play" && state() === "idle" || again === "rest" && state() === "asking") document.getElementById("playButton").click();
        setInterval(look, 1000);
    });
})();
