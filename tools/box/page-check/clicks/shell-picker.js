// Checks the colorway picker over a controller's picture and the menu beside
// it (shell-picker.js, ControllerModelView.xaml 67-94, ColorwayMenu.xaml) on a
// box whose first controller draws PadForge's Xbox Series model. The
// computer's file picker is stood in for: the page gets the run's own files.
// What it checks:
// - The picker lists the family's colorways as the box sends them
//   (root.Shells, ColorwayChoices.cs), every one the model brings among
//   them, under their headings: Colors, Special Editions, Your Colorways.
//   Under each they run from A to Z, and one of them is the controller's own
//   look.
// - Add Colorway asks for .pfshell files, posts them, and the box lists one
//   as a file under Your Colorways, picks it on this pad and writes it
//   beside its program. A file dropped on the picture is added the same way.
// - A line of the open list tells the colorway's story in its tooltip, and
//   a file's line its author and what the author wrote about it. The closed
//   picker's tooltip is its name.
// - The pick stands in the pad's store on a fresh connection. The key the
//   page draws by names the colorway's look, and the controller on the page,
//   its small picture in the open list, Home's card and the profile's card
//   all show the colorway's color.
// - A pick of another file through the list sends one call. The reset picks
//   the controller's own look.
// - The keyboard: End and Home in the closed picker pick the last and the
//   first, and typed letters go to the colorway that has a word with them.
//   The menu opens with Enter, the arrows step through it, and Escape closes
//   it and gives the focus back. On a colorway of the model's own the menu
//   offers New Colorway and Add Colorway, and the other entries are off. Add
//   Colorway's tooltip says that PadForge keeps a copy.
// - A right click opens the menu at the pointer, and Shift+F10 in the middle
//   of its button.
// - Delete asks before it takes one of the user's files off the list: the
//   picked one with the list closed, and the lit one with it open, which
//   closes the list and leaves the pick. On a colorway of the model's own,
//   and with Ctrl held, it does nothing.
// - A colorway of another controller is listed there alone, a notice says
//   so, and this pad's pick stays.
// - A file that holds no colorway opens one notice, lists nothing and leaves
//   the pick alone. Beside a good file it is named, and the good one goes on
//   the list.
// - Save a Copy saves one .pfshell file that holds the colorway's colors.
// - Remove asks first. Cancel keeps the colorway. Delete takes it off the
//   list, and the controller falls back to its own look.
// - The 2D view lists the colorways it has pictures for, and the one the pad
//   wears with the note that only the 3D view shows it. The reset there
//   picks the one its art has without a choice.
// - A colorway whose file is gone keeps its place in the list with
//   PadForge's words for it under its name and in the line of text under the
//   picture's buttons, has no copy to save, and the controller shows the
//   family's own look. The line goes once the file is back.
// - On a page as narrow as a phone the picker, its reset and the menu's
//   button stand inside the picture, and the open menu inside the page.
// The run takes off every file it added. The store keeps its last pick, so
// copy the box's settings first and put them back after.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell, M3 = window.BoxModel3D;
    var args = window.__boxClick || {};
    var out = B.result("Views/ControllerModelView.xaml");
    var ownClick = HTMLInputElement.prototype.click, ownLink = HTMLAnchorElement.prototype.click;
    var RUN = "PadForge Shell Check", GREEN = RUN + " Green", BLUE = RUN + " Blue", RED = RUN + " Red", OTHER = RUN + " Other";
    var asked = null, narrow = false, switched = false, putBack = null;
    var DOTS = String.fromCharCode(0x2026);
    var NEW = "New Colorway" + DOTS, ADD = "Add Colorway" + DOTS, EDIT = "Edit Colorway", RENAME = "Rename", COPY = "Save a Copy" + DOTS, REMOVE = "Remove";

    function list(v) { return Array.isArray(v) ? v : []; }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function seen(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function rec(line, what) { out.records.push({ line: line, check: what }); }
    function pad() { return S.padOf(0); }
    function store() { var p = pad(); return p && typeof p.Model3DAppearances === "string" ? p.Model3DAppearances : ""; }
    function pickOf(family) { return M3.modelAppearanceIn(store(), family); }
    function shells(family) {
        var root = M.root(), f = root && root.Shells ? list(root.Shells.Families).filter(function (x) { return x && x.Family === family; })[0] : null;
        return f ? list(f.Choices) : [];
    }
    function shell(family, name) { return shells(family).filter(function (i) { return i.Name === name; })[0] || null; }
    function ours() {
        return ["XboxSeries", "DualSense"].reduce(function (all, f) {
            return all.concat(shells(f).filter(function (i) { return i.IsFile === true && i.Name.indexOf(RUN) === 0; }).map(function (i) { return { family: f, id: i.Id }; }));
        }, []);
    }
    // The 3D view's picker, or with flat the 2D view's.
    function picker(flat) { var p = q((flat ? ".pv-corner-tools" : ".model-corner-tools") + " .model-colorway select"); return p && p.boxCombo ? p : null; }
    function names(p) { return Array.prototype.map.call(p.options, function (o) { return o.textContent; }); }
    function groups(p) {
        return qa("optgroup", p).map(function (g) { return g.label + ": " + g.children.length; }).join(", ");
    }
    // The headings of a list of the box's, which one kind alone goes without.
    function headings(of) {
        var heads = [], kind = null;
        of.forEach(function (c) {
            if (c.Kind !== kind) heads.push([c.Group, 0]);
            kind = c.Kind;
            heads[heads.length - 1][1]++;
        });
        return heads.length < 2 ? "" : heads.map(function (h) { return h.join(": "); }).join(", ");
    }
    // Whether a list runs as PadForge's does: by its headings, and under each
    // from A to Z, where signs do not count and a number counts as a number.
    function inOrder(of) {
        var kinds = ["Colors", "Editions", "Yours"], letters = new Intl.Collator("en", { numeric: true, sensitivity: "accent" });
        function bare(c) { return c.Name.replace(/\p{P}/gu, ""); }
        return of.every(function (c, i) {
            var was = of[i - 1];
            return !was || (kinds.indexOf(was.Kind) - kinds.indexOf(c.Kind) || letters.compare(bare(was), bare(c))) <= 0;
        });
    }
    function sameList(p, of) { return names(p).join("|") === of.map(function (c) { return c.Name; }).join("|") && groups(p) === headings(of); }
    function more() { return q(".model-corner-tools .model-shell-more"); }
    function notice() { var d = q(".cf-dialog"); return seen(d) ? d : null; }
    // The line of text under the 3D view's buttons, or with flat under the 2D
    // view's, or null when there is none.
    function saidUnder(flat) { var n = q((flat ? ".pv-corner-tools" : ".model-corner-tools") + " .model-colorway-note"); return seen(n) ? n.textContent : null; }
    function said1(d) { return q(".pr-dlg-subtitle", d).textContent; }
    async function dismiss(d) {
        var foot = qa(".pr-dlg-foot button", d);
        check(foot.length === 1, "the notice has " + foot.length + " buttons");
        B.click(foot[0], "the notice's button");
        await B.waitFor(function () { return !notice(); }, 6000, "the notice to go");
    }
    function footButton(d, words) { return qa(".pr-dlg-foot button", d).filter(function (b) { return b.textContent === words; })[0] || null; }

    // -- The run's files --

    function shellFile(family, name, colors, about) {
        return new File([JSON.stringify({ padforgeShell: 1, family: family, name: name, author: "PadForge", about: about, colors: colors })], name + ".pfshell");
    }
    function handFiles(files) {
        asked = null;
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownClick.apply(this, arguments);
            HTMLInputElement.prototype.click = ownClick;
            asked = { accept: this.accept, multiple: this.multiple };
            var input = this, dt = new DataTransfer();
            files.forEach(function (f) { dt.items.add(f); });
            input.files = dt.files;
            setTimeout(function () { input.dispatchEvent(new Event("change")); }, 0);
        };
    }

    // -- The menu --

    function entries() { return qa(".kit-menu .kit-menu-item"); }
    // The menu slides in, so its first entry is waited for in its place.
    async function openMenu() {
        B.click(more(), "the colorway menu's button");
        await B.waitFor(function () { return atRest(entries()[0]); }, 8000, "the colorway menu");
    }
    function atRest(e) {
        if (!e) return false;
        var r = e.getBoundingClientRect(), menu = e.closest(".kit-menu");
        return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
            && !(menu.getAnimations && menu.getAnimations().length);
    }
    async function choose(words) {
        await openMenu();
        var it = entries().filter(function (e) { return e.textContent === words; })[0];
        check(it, "the menu has no " + words + ", only " + entries().map(function (e) { return e.textContent; }).join(", "));
        check(it.getAttribute("aria-disabled") !== "true", words + " is off");
        B.click(it, words);
    }
    async function add() {
        handFiles(Array.prototype.slice.call(arguments));
        await choose(ADD);
    }
    function words() { return entries().map(function (e) { return e.textContent; }).join("|"); }
    function off() { return entries().filter(function (e) { return e.getAttribute("aria-disabled") === "true"; }).map(function (e) { return e.textContent; }).join("|"); }
    async function closeMenu() {
        await B.press(q(".kit-menu"), "Escape", "the menu");
        await B.waitFor(function () { return !entries().length; }, 5000, "the menu to close");
    }
    // The menu asked for by the right button, or with byKey by Shift+F10, and
    // where it stands once its slide is done. The pointer is 4 in from the
    // button's top left, so that the two places differ.
    async function askMenu(byKey) {
        var b = more(), r = b.getBoundingClientRect(), x = Math.round(r.left + 4), y = Math.round(r.top + 4);
        var o = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 2 }, p = { pointerId: 1, pointerType: "mouse", isPrimary: true };
        if (byKey) {
            b.focus();
            b.dispatchEvent(new KeyboardEvent("keydown", { key: "F10", code: "F10", shiftKey: true, bubbles: true, cancelable: true, composed: true }));
        } else {
            b.dispatchEvent(new PointerEvent("pointerdown", Object.assign({ buttons: 2 }, o, p)));
            b.dispatchEvent(new MouseEvent("mousedown", Object.assign({ buttons: 2 }, o)));
            b.dispatchEvent(new PointerEvent("pointerup", Object.assign({ buttons: 0 }, o, p)));
            b.dispatchEvent(new MouseEvent("mouseup", Object.assign({ buttons: 0 }, o)));
        }
        var ask = new MouseEvent("contextmenu", Object.assign({ buttons: 0 }, o));
        b.dispatchEvent(ask);
        check(ask.defaultPrevented, "the browser's own menu opens over the colorway menu");
        await B.waitFor(function () { return atRest(entries()[0]); }, 5000, "the menu after " + (byKey ? "Shift+F10" : "a right click"));
        var m = q(".kit-menu").getBoundingClientRect();
        return byKey ? [m.left + m.width / 2 - (r.left + r.width / 2), m.top + m.height / 2 - (r.top + r.height / 2)] : [m.left - x, m.top - y];
    }
    // Letters typed on the closed picker, as a person types them.
    async function type(box, letters) {
        box.focus();
        for (var i = 0; i < letters.length; i++) {
            box.dispatchEvent(new KeyboardEvent("keydown", { key: letters[i], bubbles: true, cancelable: true, composed: true }));
            await B.sleep(60);
        }
    }

    // -- What is drawn --

    // The mean color of the pixels a picture covers.
    function meanOf(source, w, h) {
        var c = document.createElement("canvas");
        c.width = 240;
        c.height = Math.max(1, Math.round(240 * h / w));
        var g = c.getContext("2d", { willReadFrequently: true });
        g.drawImage(source, 0, 0, c.width, c.height);
        var d = g.getImageData(0, 0, c.width, c.height).data, sum = [0, 0, 0], n = 0;
        for (var i = 0; i < d.length; i += 4) {
            if (d[i + 3] < 250) continue;
            n++;
            for (var k = 0; k < 3; k++) sum[k] += d[i + k];
        }
        return n ? sum.map(function (v) { return v / n; }) : null;
    }
    // By how much one of a color's parts leads the other two: 0 for gray.
    function leads(rgb, k) { return rgb ? rgb[k] - Math.max(rgb[(k + 1) % 3], rgb[(k + 2) % 3]) : -1; }
    // The page's own picture: Reset View draws a frame, and the read comes
    // in the same frame after it, while the graphics card still holds it.
    async function drawnColor() {
        B.click(qa(".model-corner-tools button").filter(function (b) { return b.textContent === "Reset View"; })[0], "Reset View");
        var canvas = q(".pv-stage canvas");
        return new Promise(function (done) {
            requestAnimationFrame(function () { done(canvas && canvas.width ? meanOf(canvas, canvas.width, canvas.height) : null); });
        });
    }
    async function drawnIn(k, what) {
        var got = null, end = Date.now() + 25000;
        for (;;) {
            got = await drawnColor();
            if (k < 0 ? got && Math.abs(leads(got, 0)) < 12 && Math.abs(leads(got, 1)) < 12 && Math.abs(leads(got, 2)) < 12 : leads(got, k) > 12) return got;
            if (Date.now() > end) throw new Error(what + " is drawn in " + (got ? got.map(Math.round).join(", ") : "nothing"));
            await B.sleep(250);
        }
    }
    async function pictureIn(sel, k, what) {
        var got = null;
        await B.waitFor(function () {
            return qa(sel).some(function (img) {
                if (!img.complete || !img.naturalWidth) return false;
                got = meanOf(img, img.naturalWidth, img.naturalHeight);
                return leads(got, k) > 12;
            });
        }, 25000, what + " in the colorway's color").catch(function (e) { throw new Error(e.message + ", its mean is " + (got ? got.map(Math.round).join(", ") : "none")); });
        return got;
    }

    async function toController() {
        location.hash = "#/pad/1";
        var toggle = await B.waitFor(function () { return q(".pv-toggle"); }, 20000, "the 2D/3D button");
        if (M.root().Main.Settings.Use2DControllerView === true) {
            B.click(toggle, "the 2D/3D button");
            switched = true;
        }
        await B.waitFor(function () { return picker() && seen(picker().boxCombo.box); }, 30000, "the colorway picker");
        await B.waitFor(function () { return seen(more()); }, 20000, "the colorway menu's button");
    }

    // Takes one of the run's colorways off the list. The question comes
    // before a file goes, and none for a colorway whose file is gone.
    async function drop(one, what) {
        var count = ours().length;
        M.invoke(pad(), "RemoveShell_Click", one);
        await B.waitFor(function () { return notice() || ours().length < count; }, 6000, "the question before " + what + " goes");
        if (ours().length === count) B.click(footButton(notice(), "Delete"), "Delete");
        await B.waitFor(function () { return ours().length < count; }, 6000, what + " to go");
    }

    async function takeOff(name) {
        await choose(REMOVE);
        var d = await B.waitFor(notice, 6000, "the question before " + name + " goes");
        check(q(".pr-dlg-title", d).textContent === "Delete " + name + "?", "the question reads " + q(".pr-dlg-title", d).textContent);
        return d;
    }

    async function test() {
        var looks = await (await fetch("/models/appearances.json", { cache: "no-store", credentials: "same-origin" })).json(), xs = looks.XboxSeries;
        check(pad(), "the box has no first controller");
        await toController();
        // A run that was cut off may have left some of its files.
        for (var old = ours(); old.length; old = ours()) await drop(old[0], "an old colorway");

        // The list, as the box sends it.
        var own = shells("XboxSeries");
        check(own.length >= 21 && xs.ids.every(function (id) { return own.some(function (c) { return c.Id === id && !c.IsFile; }); }), "the box lists " + own.length + " colorways, not all " + xs.ids.length + " of the model's");
        check(inOrder(own), "the box's list does not run from A to Z under its headings");
        var standard = own.filter(function (c) { return c.IsOwn === true; });
        check(standard.length === 1 && standard[0].Id === xs.ids[0], "the controller's own look is " + standard.map(function (c) { return c.Id; }).join());
        check(sameList(picker(), own), "the picker lists " + names(picker()).length + " colorways under " + groups(picker()) + ", not " + own.length + " under " + headings(own));
        out.notes.push("before the run: " + (headings(own) || own.length + " of one kind"));

        // Add Colorway.
        await add(shellFile("XboxSeries", GREEN, { shell: "#1FA35C", back: "#1FA35C" }, "Green all over."));
        var green = await B.waitFor(function () { return shell("XboxSeries", GREEN); }, 10000, "the added colorway in the box's list");
        check(asked.accept === ".pfshell" && asked.multiple, "the file picker takes " + JSON.stringify(asked));
        check(green.IsFile === true && green.Kind === "Yours" && green.Group === "Your Colorways" && green.Id.indexOf("file:") === 0 && !green.Note && green.Look, "the added colorway reads " + JSON.stringify([green.IsFile, green.Kind, green.Group, green.Id, green.Note]));
        await B.waitFor(function () { return pickOf("XboxSeries") === green.Id; }, 6000, "the pad to pick the added colorway");
        await B.waitFor(function () { return B.comboShows(picker()) === GREEN; }, 6000, "the picker to show the added colorway");
        check(sameList(picker(), shells("XboxSeries")) && qa("optgroup", picker()).slice(-1)[0].label === "Your Colorways", "with a file the picker lists " + groups(picker()));
        var fresh = await B.fresh();
        check(M3.modelAppearanceIn(fresh.get(pad().$id, "Model3DAppearances"), "XboxSeries") === green.Id, "a fresh connection reads another pick");
        var key = M3.colorwayKey("XboxSeries", store());
        check(key === "xboxseries|" + green.Look.Key, "the page draws by " + key);
        var got = await drawnIn(1, "the controller in the green colorway");
        out.notes.push("the controller's mean color in the green colorway: " + got.map(Math.round).join(", "));
        await B.openList(picker().boxCombo.box, "the colorway picker");
        var small = await pictureIn(".ui-combo-item.selected .model-look-picture img", 1, "the small picture in the open list");
        out.notes.push("the small picture's mean color: " + small.map(Math.round).join(", "));
        var now = shells("XboxSeries"), lines = qa(".ui-combo-list .ui-combo-item"), odd = now.filter(function (c, i) { return !lines[i] || lines[i].title !== (c.Tip || ""); });
        check(lines.length === now.length && !odd.length, lines.length + " lines for " + now.length + " colorways, " + odd.length + " of them with another tooltip, the first " + (odd[0] && odd[0].Name));
        check(green.Tip === "PadForge\nGreen all over.", "the file's tooltip is " + JSON.stringify(green.Tip) + ", not its author and the line about it");
        check(picker().boxCombo.box.title === "Colorway", "the closed picker's tooltip is " + picker().boxCombo.box.title);
        await B.press(picker().boxCombo.box, "Escape", "the colorway picker");
        await B.waitFor(function () { return !q(".ui-combo-list"); }, 5000, "the list to close");
        rec(67, "the Colorway picker over the 3D picture lists the family's colorways as PadForge orders them, under their headings, and a file's line has its author for a tooltip. Add Colorway in the menu beside it "
            + "asks for .pfshell files, the box lists one under Your Colorways and picks it on the pad, read on a fresh connection, and the controller and its small picture in the open list are drawn in its color");

        // The same colorway on Home and on a profile's card.
        location.hash = "#/home";
        await pictureIn(".home-picture-art .home-still", 1, "Home's card");
        location.hash = "#/profiles";
        await pictureIn(".pr-picture", 1, "the profile's card");
        await toController();

        // A second file, dropped on the picture, then a pick through the
        // list. A dropped file that is no colorway's leaves everything.
        var dt = new DataTransfer(), host = q(".pv-stage canvas");
        dt.items.add(new File(["no colorway"], "note.txt"));
        dt.items.add(shellFile("XboxSeries", BLUE, { shell: "#2C54D8", back: "#2C54D8" }));
        ["dragenter", "dragover", "drop"].forEach(function (type) {
            var e = new DragEvent(type, { bubbles: true, cancelable: true, composed: true, dataTransfer: dt });
            host.dispatchEvent(e);
            check(e.defaultPrevented, "the picture does not take a file's " + type);
        });
        await B.waitFor(function () { var b = shell("XboxSeries", BLUE); return b && pickOf("XboxSeries") === b.Id && B.comboShows(picker()) === BLUE; }, 10000, "the second colorway");
        await drawnIn(2, "the controller in the blue colorway");
        var heard = B.asks(["AppearancePicker_SelectionChanged"]);
        await B.comboPick(picker(), function (o) { return o.textContent === GREEN; }, "the colorway picker");
        await B.waitFor(function () { return pickOf("XboxSeries") === green.Id; }, 6000, "the pad to pick the green colorway again");
        await drawnIn(1, "the controller in the green colorway again");
        heard.stop();
        check(heard.got.length === 1 && JSON.stringify(heard.got[0].arg) === JSON.stringify({ family: "XboxSeries", id: green.Id }),
            "the pick sent " + JSON.stringify(heard.got.map(function (g) { return g.arg; })));

        // The reset.
        B.click(q(".model-corner-tools .model-colorway button.quiet-reset"), "the colorway's reset");
        await B.waitFor(function () { return pickOf("XboxSeries") === xs.ids[0] && B.comboShows(picker()) === standard[0].Name; }, 6000, "the controller's own look");
        await drawnIn(-1, "the controller in its own look");

        // The keyboard.
        var box = picker().boxCombo.box, last = names(picker()).length - 1;
        await B.press(box, "End", "the colorway picker");
        await B.waitFor(function () { return picker().selectedIndex === last && pickOf("XboxSeries") === shells("XboxSeries").slice(-1)[0].Id; }, 6000, "End to pick the last colorway");
        await B.press(box, "Home", "the colorway picker");
        await B.waitFor(function () { return picker().selectedIndex === 0 && pickOf("XboxSeries") === own[0].Id; }, 6000, "Home to pick the first colorway");
        await type(box, "fett");
        await B.waitFor(function () { return B.comboShows(picker()) === "Star Wars: Boba Fett" && pickOf("XboxSeries") === "BobaFett"; }, 8000, "the letters fett to pick Boba Fett");
        await B.press(box, "Home", "the colorway picker");
        await B.waitFor(function () { return pickOf("XboxSeries") === own[0].Id; }, 6000, "Home to pick the first colorway again");
        // Delete does nothing on a look of the model's own.
        await B.comboPick(picker(), function (o) { return o.textContent === standard[0].Name; }, "the colorway picker");
        await B.waitFor(function () { return pickOf("XboxSeries") === xs.ids[0]; }, 6000, "the controller's own look again");
        var m = more();
        check(m.getAttribute("aria-haspopup") === "menu" && m.getAttribute("aria-label") === "More, Colorway", "the menu button is read as " + m.getAttribute("aria-label"));
        m.focus();
        await B.key("down", "Enter");
        await B.key("up", "Enter");
        await B.waitFor(function () { return atRest(entries()[0]); }, 5000, "the menu after Enter");
        check(m.getAttribute("aria-expanded") === "true", "the menu button does not say that its menu is open");
        check(q(".kit-menu").contains(document.activeElement), "the open menu does not have the focus");
        await B.press(document.activeElement, "ArrowDown", "the menu");
        check(document.activeElement.textContent === NEW || document.activeElement.textContent === ADD, "ArrowDown goes to " + document.activeElement.textContent);
        await B.press(document.activeElement, "Escape", "the menu's entry");
        check(!entries().length && document.activeElement === m && m.getAttribute("aria-expanded") === "false", "Escape does not give the focus back to the menu button");
        // On a colorway of the model's own there is no file.
        await openMenu();
        check(words() === [NEW, ADD, EDIT, RENAME, COPY, REMOVE].join("|"), "the menu holds " + words());
        check(off() === [EDIT, RENAME, COPY, REMOVE].join("|"), "on a colorway of the model's own the menu has off " + off());
        check(/PadForge keeps a copy of it\.$/.test(entries()[1].title), "Add Colorway's tooltip reads " + entries()[1].title);
        await closeMenu();
        var there = await askMenu();
        check(Math.abs(there[0]) <= 1 && Math.abs(there[1]) <= 1 || q(".kit-menu").getBoundingClientRect().right >= innerWidth - 1, "a right click opens the menu " + there.map(Math.round).join(" and ") + " from the pointer");
        await closeMenu();
        there = await askMenu(true);
        check(Math.abs(there[1]) <= 1 || q(".kit-menu").getBoundingClientRect().top <= 1, "Shift+F10 opens the menu " + there.map(Math.round).join(" and ") + " from the middle of its button");
        await closeMenu();
        rec(76, "the picker and the menu beside it work by keyboard: End and Home pick the last and the first colorway, the letters fett go to Boba Fett, Enter opens the menu, the arrows step through it, and Escape closes it and gives the focus back. "
            + "On a colorway of the model's own the menu offers New Colorway and Add Colorway, with Edit Colorway, Rename, Save a Copy and Remove off. A right click and Shift+F10 open it too");

        // Delete on the model's own colorway, and then on the user's files.
        var gone0 = B.asks(["RemoveShell_Click"]);
        await B.press(box, "Delete", "the colorway picker");
        await B.sleep(300);
        check(!gone0.got.length && !notice(), "Delete on a colorway of the model's own asked for something");
        await B.press(box, "End", "the colorway picker");
        var mine = shells("XboxSeries").slice(-1)[0];
        check(mine.IsFile === true, "the last colorway is no file of the user's");
        await B.waitFor(function () { return pickOf("XboxSeries") === mine.Id; }, 6000, "End to pick the last colorway again");
        box.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", code: "Delete", ctrlKey: true, bubbles: true, cancelable: true, composed: true }));
        await B.sleep(300);
        check(!gone0.got.length && !notice(), "Ctrl+Delete asked for something");
        await B.press(box, "Delete", "the colorway picker");
        var ask = await B.waitFor(notice, 6000, "the question after Delete");
        check(q(".pr-dlg-title", ask).textContent === "Delete " + mine.Name + "?", "the question after Delete reads " + q(".pr-dlg-title", ask).textContent);
        B.click(footButton(ask, "Cancel"), "Cancel");
        await B.waitFor(function () { return !notice(); }, 6000, "the question after Delete to go");
        await B.press(box, "Home", "the colorway picker");
        await B.waitFor(function () { return pickOf("XboxSeries") === own[0].Id; }, 6000, "Home to pick the first colorway once more");
        await B.openList(box, "the colorway picker");
        await B.press(box, "End", "the open colorway list");
        await B.press(box, "Delete", "the open colorway list");
        ask = await B.waitFor(notice, 6000, "the question after Delete in the open list");
        gone0.stop();
        check(!q(".ui-combo-list"), "Delete leaves the list open under its question");
        check(q(".pr-dlg-title", ask).textContent === "Delete " + mine.Name + "?" && pickOf("XboxSeries") === own[0].Id, "Delete in the open list asks " + q(".pr-dlg-title", ask).textContent + " with " + pickOf("XboxSeries") + " picked");
        check(gone0.got.length === 2 && gone0.got.every(function (g) { return JSON.stringify(g.arg) === JSON.stringify({ family: "XboxSeries", id: mine.Id }); }), "Delete sent " + JSON.stringify(gone0.got.map(function (g) { return g.arg; })));
        B.click(footButton(ask, "Cancel"), "Cancel");
        await B.waitFor(function () { return !notice(); }, 6000, "the question after Delete in the open list to go");
        check(shells("XboxSeries").some(function (c) { return c.Id === mine.Id; }) && B.comboShows(picker()) === own[0].Name, "a colorway went, or the pick changed, with Cancel");
        rec(67, "Delete on one of the user's files asks before it goes, on the picked one with the list closed and on the lit one with it open, which closes the list and leaves the pick. On a colorway of the model's own and with Ctrl held it does nothing");

        // A colorway of another controller.
        await add(shellFile("DualSense", OTHER, { shell: "#C03030" }));
        var n = await B.waitFor(notice, 10000, "a notice for a colorway of another controller"), said = said1(n);
        check(q(".pr-dlg-title", n).textContent === "Colorway" && said.indexOf(OTHER) === 1 && /is a colorway for the DualSense\. PadForge lists it there\.$/.test(said), "the notice reads " + JSON.stringify(said));
        await dismiss(n);
        check(shell("DualSense", OTHER) && !shell("XboxSeries", OTHER) && names(picker()).indexOf(OTHER) < 0, "a DualSense colorway is not listed there alone");
        check(pickOf("XboxSeries") === own[0].Id && pickOf("DualSense") !== shell("DualSense", OTHER).Id, "a colorway of another controller changed a pick");

        // A file that holds no colorway, alone and beside a good one.
        var before = ours().length;
        await add(new File(["no colorway"], RUN + " Broken.pfshell"));
        n = await B.waitFor(notice, 10000, "a notice for a file that holds no colorway");
        said = said1(n);
        check(said === "That file is not a PadForge colorway.", "the notice reads " + JSON.stringify(said));
        await dismiss(n);
        check(ours().length === before && pickOf("XboxSeries") === own[0].Id, "a file that holds no colorway changed the list or the pick");
        await add(new File(["no colorway"], RUN + " Broken.pfshell"), shellFile("XboxSeries", RED, { shell: "#C03030", back: "#C03030" }));
        n = await B.waitFor(notice, 10000, "a notice for the one of two files that holds no colorway");
        said = said1(n);
        check(said.indexOf(RUN + " Broken.pfshell") === 0, "the notice for one of two files reads " + JSON.stringify(said));
        out.notes.push("one of two files refused: " + said);
        await dismiss(n);
        var red = await B.waitFor(function () { return shell("XboxSeries", RED); }, 6000, "the good one of the two files in the list");
        await B.waitFor(function () { return pickOf("XboxSeries") === red.Id; }, 6000, "the pad to pick the good one of the two files");
        rec(76, "a colorway of another controller is listed there and a notice says so, a file that holds no colorway opens one notice and changes nothing, and beside a good file it is named while the good one is listed and picked");

        // Save a Copy.
        await B.comboPick(picker(), function (o) { return o.textContent === GREEN; }, "the colorway picker");
        await B.waitFor(function () { return pickOf("XboxSeries") === green.Id; }, 6000, "the green colorway");
        var caught = [];
        HTMLAnchorElement.prototype.click = function () {
            if (!this.download) return ownLink.apply(this, arguments);
            caught.push({ name: this.download, url: this.getAttribute("href") });
        };
        await choose(COPY);
        await B.waitFor(function () { return caught.length; }, 8000, "the copy's link");
        HTMLAnchorElement.prototype.click = ownLink;
        check(caught.length === 1 && caught[0].name === GREEN + ".pfshell", "the copy is offered as " + JSON.stringify(caught));
        var copy = await (await fetch(caught[0].url, { credentials: "same-origin" })).json();
        check(copy.padforgeShell === 1 && copy.family === "XboxSeries" && copy.name === GREEN && String(copy.colors.shell).toUpperCase() === "#1FA35C", "the copy holds " + JSON.stringify(copy));
        rec(76, "Save a Copy saves one file named after the colorway with .pfshell at its end, which holds its controller, its name and its colors");

        // Remove, first kept and then done.
        var q1 = await takeOff(GREEN);
        B.click(footButton(q1, "Cancel"), "Cancel");
        await B.waitFor(function () { return !notice(); }, 6000, "the question to go");
        await B.sleep(500);
        check(shell("XboxSeries", GREEN) && pickOf("XboxSeries") === green.Id, "Cancel took the colorway away");
        var q2 = await takeOff(GREEN);
        B.click(footButton(q2, "Delete"), "Delete");
        await B.waitFor(function () { return !shell("XboxSeries", GREEN); }, 6000, "the colorway to go");
        await B.waitFor(function () { return B.comboShows(picker()) === standard[0].Name && names(picker()).indexOf(GREEN) < 0; }, 6000, "the picker to fall back to the controller's own look");
        await drawnIn(-1, "the controller after its colorway went");
        rec(76, "Remove asks before the file goes. Cancel keeps the colorway, Delete takes it off the list, and the controller falls back to its own look");

        // A colorway whose file is gone: the box's list with that one's
        // fault, put in the place of the box's own.
        await B.comboPick(picker(), function (o) { return o.textContent === BLUE; }, "the colorway picker");
        await drawnIn(2, "the controller in the blue colorway");
        var root = M.root(), whole = root.Shells, gone = "File not found", next = 1900000000, at = picker().selectedIndex;
        var bad = { $id: next++, $type: "ShellsShown", Drawn: whole.Drawn, Families: list(whole.Families).map(function (f) {
            return { $id: next++, $type: "ShellFamily", Family: f.Family, Choices: list(f.Choices).map(function (c) {
                var it = c.Name === BLUE;
                return { $id: next++, $type: "ShellChoice", Id: c.Id, Name: c.Name, Kind: c.Kind, Group: c.Group, Note: it ? gone : c.Note, Tip: c.Tip, IsFile: c.IsFile, IsOwn: c.IsOwn, Look: it ? null : c.Look };
            }) };
        }) };
        putBack = function () { M.receive({ op: "change", id: root.$id, prop: "Shells", value: whole }); };
        M.receive({ op: "change", id: root.$id, prop: "Shells", value: bad });
        await drawnIn(-1, "the controller whose colorway's file is gone");
        check(picker().selectedIndex === at && names(picker())[at] === BLUE, "the colorway whose file is gone lost its place");
        var box2 = picker().boxCombo.box;
        var told = saidUnder() || "";
        check(B.comboShows(picker()) === BLUE && box2.title === "Colorway", "the picker shows " + B.comboShows(picker()) + " for a file that is gone, its tooltip " + box2.title);
        check(told.indexOf("\u201C" + BLUE + "\u201D can\u2019t be shown now.") === 0 && told.slice(-gone.length) === gone, "under the buttons stands " + JSON.stringify(told));
        await B.openList(box2, "the colorway picker");
        await B.waitFor(function () { return q(".ui-combo-list .model-look-note"); }, 5000, "the words under the name of a file that is gone");
        var line = q(".ui-combo-list .model-look-note");
        check(line.textContent === gone && line.previousSibling.textContent === BLUE, "under the name of a file that is gone stands " + line.textContent);
        await B.press(box2, "Escape", "the colorway picker");
        await B.waitFor(function () { return !q(".ui-combo-list"); }, 5000, "the list to close");
        await openMenu();
        check(off() === [EDIT, RENAME, COPY].join("|"), "on a file that is gone the menu has off " + off());
        await closeMenu();
        putBack();
        putBack = null;
        await drawnIn(2, "the controller once the file is back");
        check(saidUnder() === null, "with the file back there still stands " + JSON.stringify(saidUnder()));
        rec(92, "a colorway whose file is gone keeps its place in the picker with PadForge's words for it under its name and in the line of text under the picture's buttons, can only be removed, and the controller shows the family's own look until the file is back, when the line goes");

        // The 2D view, which has pictures of some colorways and of no file.
        B.click(q(".pv-toggle"), "the 2D/3D button");
        switched = !switched;
        var flat = await B.waitFor(function () { var p = picker(true); return p && seen(p.boxCombo.box) && B.comboShows(p) === BLUE && p; }, 20000, "the 2D view's picker with the pad's colorway");
        var drawn = names(flat).filter(function (x) { return x !== BLUE; }), art = list(M.root().Shells.Drawn).filter(function (f) { return f.Folder === "XBOXSERIES"; })[0];
        check(art && inOrder(list(art.Choices)) && drawn.join("|") === art.Choices.map(function (c) { return c.Name; }).join("|"), "the 2D view lists " + drawn.join(", ") + ", not the box's colorways of its art");
        check(drawn.length > 1 && drawn.every(function (x) { return own.some(function (c) { return c.Name === x && !c.IsFile; }); }), "the 2D view lists " + drawn.join(", "));
        await B.openList(flat.boxCombo.box, "the 2D view's colorway picker");
        line = await B.waitFor(function () { return q(".ui-combo-list .model-look-note"); }, 5000, "the note under the colorway that only the 3D view shows");
        check(line.textContent === "3D view only" && line.previousSibling.textContent === BLUE && qa(".ui-combo-list .model-look-note").length === 1, "under the pad's colorway stands " + line.textContent);
        check(saidUnder(true) === "3D view only", "under the 2D view's buttons stands " + JSON.stringify(saidUnder(true)));
        await B.press(flat.boxCombo.box, "Escape", "the 2D view's colorway picker");
        await B.waitFor(function () { return !q(".ui-combo-list"); }, 5000, "the 2D view's list to close");
        B.click(q(".pv-corner-tools .model-colorway button.quiet-reset"), "the 2D view's reset");
        var first = art.Choices.filter(function (c) { return c.IsOwn === true; })[0];
        await B.waitFor(function () { var p = picker(true); return p && names(p).join("|") === drawn.join("|") && B.comboShows(p) === first.Name; }, 8000, "the look that the 2D view's art has without a choice");
        check(pickOf("XboxSeries") === first.Id, "the 2D view's reset picks " + pickOf("XboxSeries"));
        check(saidUnder(true) === null, "under the 2D view's buttons still stands " + JSON.stringify(saidUnder(true)));
        B.click(q(".pv-toggle"), "the 2D/3D button");
        switched = !switched;
        await B.waitFor(function () { return picker() && seen(picker().boxCombo.box) && B.comboShows(picker()) === first.Name; }, 20000, "the 3D view with the colorway that the 2D view picked");
        rec(67, "the 2D view lists the colorways it has pictures for and the pad's own file with the note 3D view only, which stands under its buttons too, and its reset picks the one its art has without a choice, which the 3D view shows as well");

        // As narrow as a phone.
        await B.viewSize(390, 844);
        narrow = true;
        await B.sleep(600);
        var stage = q(".pv-stage").getBoundingClientRect();
        [picker().boxCombo.box, q(".model-corner-tools .model-colorway button.quiet-reset"), more()].forEach(function (e) {
            var r = e.getBoundingClientRect();
            check(r.width > 0 && r.left >= stage.left - 0.5 && r.right <= stage.right + 0.5 && r.top >= stage.top - 0.5, "at 390 wide " + (e.className || e.tagName) + " stands at " + Math.round(r.left) + " to " + Math.round(r.right));
        });
        await openMenu();
        var mr = q(".kit-menu").getBoundingClientRect();
        check(mr.left >= 0 && mr.right <= innerWidth && mr.bottom <= innerHeight, "at 390 wide the menu runs out of the page, " + Math.round(mr.left) + " to " + Math.round(mr.right));
        await closeMenu();
        await B.viewSize();
        narrow = false;
    }

    try {
        if (!B || !M || !S || !M3) throw new Error("the kit, the page's model, the shell or the 3D view is missing");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && r.Shells && Array.isArray(r.Main.NavControllerItems) && pad(); }, 20000, "the graph");
        await test();
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        HTMLInputElement.prototype.click = ownClick;
        HTMLAnchorElement.prototype.click = ownLink;
        try {
            if (narrow) await B.viewSize();
            if (putBack) putBack();
            for (var left = ours(), i = 0; left.length && i < 8; left = ours(), i++) {
                if (notice()) B.click(qa(".pr-dlg-foot button", notice())[0], "a question left open");
                await B.sleep(300);
                await drop(left[0], "a colorway of the run");
            }
            if (switched) M.set(M.root().Main.Settings, "Use2DControllerView", M.root().Main.Settings.Use2DControllerView !== true);
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
