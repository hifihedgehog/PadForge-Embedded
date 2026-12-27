// What the mouse and the keyboard of the computer this page is open on do while
// an input is recorded.
//
// They are inputs of the box only when that computer is a PC linked through
// Remote Link that shares them, and they work the page as well. The box says when
// a recording takes them (model/PageRoot.Recording.cs): RecordsClicks for the
// mouse, RecordsKeys for the keyboard. With no such PC it says neither, and
// nothing here does anything.
(function (global) {
    "use strict";
    var M = global.padforge && global.padforge.model;
    if (!M) return;
    var root = null;

    // -- The mouse --
    //
    // A click on what works the recording, such as Stop, is none of the inputs
    // to record (RecordedClick, Common/Input/RecordedCombo.cs 106-164). The box
    // hears the click from the linked PC, not from the page, so the page tells
    // it beforehand each time the mouse comes onto such a part or leaves it
    // (model/RowsButton.cs). PadForge takes the parts whose row records, on a
    // controller's page nearly all of them. The page takes every one of its
    // parts: a click that works another part of the page is no input either. A
    // finger and a pen are no input of that PC's.

    // ButtonBase and ComboBox, and what an open list or menu holds.
    var WORKS = "button, select, a[href], input[type=checkbox], input[type=radio], [role=button], [role=switch], " +
        "[role=menu], .ui-combo, .ui-combo-popup";
    // How often a still mouse is looked at again, in milliseconds: a picture
    // changes its pointer, and a list opens, with no word from the mouse.
    var LOOK_MS = 50;
    var over = null, told = null, looks = 0;

    function works(el) {
        return !!el && el.nodeType === 1 && el.isConnected
            && (!!el.closest(WORKS) || global.getComputedStyle(el).cursor === "pointer");
    }

    function tell() {
        var on = works(over);
        if (on !== told && global.BoxShell.invoke(root, "RowsButtonPointed", { on: on })) told = on;
    }

    function clicks() {
        var now = !!root && root.RecordsClicks === true;
        if (now === !!looks) return;
        if (looks) global.clearInterval(looks);
        // The box forgets the page's word as a recording ends, so each one
        // begins with a word of its own.
        told = null;
        looks = now ? global.setInterval(tell, LOOK_MS) : 0;
        if (now) tell();
    }

    global.addEventListener("pointerover", function (e) {
        over = e.pointerType === "mouse" ? e.target : null;
        if (looks) tell();
    }, true);
    // Out of the page, into nothing of its own.
    global.addEventListener("pointerout", function (e) {
        if (e.relatedTarget) return;
        over = null;
        if (looks) tell();
    }, true);

    // -- The keyboard --
    //
    // Space, Enter and Escape are inputs while a recording hears the keys of a
    // keyboard, and click nothing (Common/RecordedKeys.cs). A click on Record
    // leaves the focus there, so Enter would end the recording, Space, let go
    // after it was recorded, would start it again, and Escape would close the
    // dialog. PadForge's buttons that record are marked for it, and the dialog
    // with two of them, here with data-records. The focus is on the page itself
    // after a click beside the button, and in Safari after one on it.

    // How late a press can arrive, in milliseconds: the box can take it and end
    // the recording before the page hears of the key (LateMs).
    var LATE_MS = 1000;
    var hears = false, ended = -Infinity, input = false, taken = {};

    // Whether a press is an input: a recording that hears the keys runs, or
    // ended by this press (IsInput). A held key repeats, and a repeat is what
    // its press was.
    function isInput(e) {
        var before = ended - e.timeStamp;
        input = hears || (e.repeat ? input : before >= 0 && before < LATE_MS);
        return input;
    }

    function keys() {
        var now = !!root && root.RecordsKeys === true;
        if (hears && !now) ended = global.performance.now();
        hears = now;
    }

    function take(e) {
        e.preventDefault();
        e.stopImmediatePropagation();
    }

    global.addEventListener("keydown", function (e) {
        if (e.key !== " " && e.key !== "Enter" && e.key !== "Escape") return;
        var t = e.target;
        if (t !== document.body && !(t && t.closest && t.closest("[data-records]"))) return;
        taken[e.code] = isInput(e);
        if (taken[e.code]) take(e);
    }, true);
    // A browser clicks a button as Space is let go.
    global.addEventListener("keyup", function (e) {
        if (!taken[e.code]) return;
        taken[e.code] = false;
        take(e);
    }, true);

    M.onGraph(function (now) {
        root = now;
        M.on(root, "RecordsClicks", clicks);
        M.on(root, "RecordsKeys", keys);
        clicks();
        keys();
    });

    global.BoxRecording = { isInput: isInput };
})(window);
