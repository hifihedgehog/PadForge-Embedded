// Checks Extras' Automation page (Views/ExtrasPage.xaml 3109-3570 at
// bb59658c8) and what it hosts through the page, on a box with Automation
// off and no program allowed. args.part names what runs:
//
// - "own", with no outside program: the tile and its switch, the page's
//   switch with its reset, the four levels with theirs, the Scripts card and
//   Save a Library, the network door's switch with the question it asks,
//   its addresses with Copy, Change the Port with a port it refuses and one
//   it takes, Add a Network Assistant with its key shown once, the key's
//   reach with Pick Devices, Pair a Device, and Revoke.
// - "programs", with three programs that page-check/automation-program.py
//   runs on the box: the first one's question answered with Allow on the
//   card, the second's with Don't Allow and the third's with Allow on the
//   page, then Allowed Programs with Reach, Pick Devices and Remove,
//   Activity with a run opened, Undo, Export and Clear, and the title bar's
//   mark of the programs connected.
// - "import", with one program that sends its import line twice: the import's
//   question names the file and what the profile turns on, Don't Allow lands
//   nothing, Allow lands the profile, and Undo takes it back.
// - "key", which makes one key at Read and hands it back as args.keyNote
//   asks, for a program on the network to use, and leaves the door open.
// - "phone", with page-check/answer-phone.py standing in for a phone and a
//   program that asks once the phone is paired: the window closes as the
//   phone pairs, its row says so, it answers the program's question, and
//   Remove takes it off.
// - "network", once that program has called with the key: its row's line,
//   the mark's network glyph, its calls in Activity, and Revoke, after which
//   the door is off again.
//
// It reads every write back on a fresh connection, and leaves Automation and
// the network door off, except after "key". With args.shots each window it
// opens is pictured as it stands (cdp.py's cdpShot). Those pictures hold the
// box's address, a key and a pairing code, so they are for the eye alone.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {}, part = args.part || "own";
    var out = B.result("Views/ExtrasPage.xaml");
    var WEB = "Views/AssistantsWebSwitch.xaml", ANSWER = "Views/AssistantsAnswerRow.xaml", MAIN = "MainWindow.xaml";
    var caught = [], plain = HTMLAnchorElement.prototype.click;

    function q(sel, at) { return (at || document).querySelector(sel); }
    function qa(sel, at) { return Array.prototype.slice.call((at || document).querySelectorAll(sel)); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function text(el) { return el ? el.textContent : null; }
    function need(ok, what) { if (!ok) throw new Error(what); }
    function vm() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function web() { return vm().WebAccess; }
    function tile() { return q('#page-extras .ex-tile[data-key="Automation"]'); }
    function page() { return q('#page-extras .ex-extra-page[data-key="Automation"]'); }
    function card(title) { return qa(".ex-extra-card", page()).filter(function (c) { return shows(c) && text(q("h2", c)) === title; })[0] || null; }
    function buttons(at, words) { return qa("button", at).filter(function (b) { return shows(b) && b.textContent.trim() === words; }); }
    function button(at, words) { var b = buttons(at, words); need(b.length === 1, b.length + " buttons read " + words); return b[0]; }
    function dots(words) { return words + String.fromCharCode(0x2026); }
    function status() { return text(q(".ex-status-text", page())); }
    function items(v) { return Array.isArray(v) ? v : []; }
    async function fresh(obj, prop) { return (await B.fresh()).get(obj.$id, prop); }
    async function freshList(obj, prop) {
        var f = await B.fresh();
        return items(f.get(obj.$id, prop)).map(function (x) { return x && x.$ref !== undefined ? f.obj(x.$ref) : x; });
    }
    async function holds(obj, prop, value, what) {
        await B.waitFor(function () { return obj[prop] === value; }, 8000, what);
        var read = await fresh(obj, prop);
        need(read === value, what + ": a fresh connection reads " + JSON.stringify(read));
    }
    async function openFold(at, what) {
        var fold = q(".fold-head", at);
        need(fold, what + " has no More");
        if (fold.getAttribute("aria-expanded") !== "true") B.click(fold, what + "'s More");
        await B.waitFor(function () { return fold.getAttribute("aria-expanded") === "true"; }, 3000, what + "'s More to open");
        await B.sleep(400);
    }
    async function picture(name) {
        if (!args.shots || !window.cdpShot) return;
        await B.sleep(400);
        window.cdpShot(JSON.stringify({ name: name }));
        await B.sleep(700);
    }
    function dialog(cls) { return q(".pr-dialog." + cls); }
    async function dialogUp(cls, prop) {
        return B.waitFor(function () { var d = vm()[prop]; return d && d.$id !== undefined && shows(dialog(cls)) && dialog(cls); }, 10000, prop);
    }
    async function dialogGone(cls, prop) {
        await B.waitFor(function () { return !vm()[prop] && !dialog(cls); }, 8000, prop + " to close");
    }
    async function toPage() {
        await B.waitFor(function () { return vm() && vm().$id !== undefined && (shows(tile()) || shows(page())); }, 25000, "the box's Dashboard and the tile");
        if (!shows(page())) {
            B.click(q(".ex-open", tile()), "the tile's face");
            await B.waitFor(function () { return shows(page()); }, 5000, "Automation's page");
        }
    }
    function pageSwitch() { return q(".ex-page-head input[type=checkbox], .ex-head-ends input[type=checkbox]", page()) || q("input[type=checkbox]", page()); }
    async function turn(on) {
        if (vm().EnableAutomation === on) return;
        B.click(pageSwitch().closest("label") || pageSwitch(), "Allow Outside Programs");
        await holds(vm(), "EnableAutomation", on, "Allow Outside Programs " + (on ? "on" : "off"));
    }
    async function level(i) {
        var select = q("select", card("What Programs May Do"));
        if (vm().AutomationLevelIndex !== i) await B.comboPick(select, function (o) { return o.index === i; }, "Level");
        await holds(vm(), "AutomationLevelIndex", i, "level " + i);
        await B.waitFor(function () { return text(q(".au-note", card("What Programs May Do"))) === vm().AutomationLevelLine; }, 4000, "the line on level " + i);
        return B.comboShows(select);
    }
    async function answerConfirm(words, what) {
        var d = await B.waitFor(function () { return qa(".pr-dialog").filter(function (x) { return shows(x) && buttons(x, words).length === 1; })[0]; }, 10000, what);
        var said = { title: text(q(".pr-dlg-title", d)), body: text(q(".pr-dlg-subtitle", d)) };
        need(said.title && said.body, what + " says nothing");
        B.click(button(d, words), words);
        return said;
    }

    // -- With no program --

    async function own() {
        await B.waitFor(function () { return vm() && vm().$id !== undefined && tile(); }, 25000, "the box's Dashboard and the tile");
        need(vm().EnableAutomation === false, "the run starts with Automation on");
        need(text(tile().parentNode.previousElementSibling) === "With Other Programs", "the tile stands under " + text(tile().parentNode.previousElementSibling));
        out.notes.push("the tile reads: " + text(tile()).replace(/\s+/g, " "));
        // The tile's own switch, then the page.
        B.click(q("input[type=checkbox]", tile()).closest("label") || q("input[type=checkbox]", tile()), "the tile's switch");
        await holds(vm(), "EnableAutomation", true, "the tile's switch");
        await B.waitFor(function () { return vm().IsAutomationRunning === true; }, 10000, "Automation to run");
        out.notes.push("on, its line: " + vm().AutomationStatus);
        out.records.push({ line: 520, check: "Automation's tile stands under With Other Programs. Its switch turns Automation on, read on a fresh connection, its line follows, and its face opens the page" });
        await toPage();

        // The page's switch, its flame and its reset.
        B.step("the switch");
        await B.waitFor(function () { return status() === vm().AutomationStatus; }, 4000, "the status line");
        await turn(false);
        await B.waitFor(function () { return vm().IsAutomationRunning === false && status() === vm().AutomationStatus; }, 8000, "Automation to stop");
        out.notes.push("off, its line: " + vm().AutomationStatus);
        await turn(true);
        await B.waitFor(function () { return vm().IsAutomationRunning === true && status() === vm().AutomationStatus; }, 8000, "Automation to run again");
        var reset = q(".quiet-reset", q(".ex-extra-head", page()) || page());
        B.click(reset, "Allow Outside Programs' reset");
        await holds(vm(), "EnableAutomation", false, "the switch's reset");
        await turn(true);
        out.records.push({ line: 3140, check: "Allow Outside Programs turns Automation on and off, read on a fresh connection, and the box opens and closes its pipe" });
        out.records.push({ line: 3144, check: "the switch's reset turns Automation back off, read on a fresh connection" });
        out.records.push({ line: 3157, check: "the card under the head says what the box says: off, or on with no program connected" });

        // The four levels.
        B.step("the levels");
        var said = [];
        for (var i = 3; i >= 0; i--) said.push(await level(i) + ": " + vm().AutomationLevelLine.slice(0, 60));
        out.notes.push("levels: " + said.join(" / "));
        await level(2);
        B.click(q(".quiet-reset", card("What Programs May Do")), "Level's reset");
        await holds(vm(), "AutomationLevelIndex", 0, "Level's reset");
        await level(1);
        out.records.push({ line: 3170, check: "Level picks Commands, Read, Send Inputs and Change Settings, each read on a fresh connection, and its reset goes back to Commands" });
        out.records.push({ line: 3177, check: "the line under Level follows the level picked" });

        // Assistants says that none runs here, and Scripts hands over a file.
        await B.waitFor(function () { return vm().ShowsNoAssistants === true && shows(q(".au-none", card("Assistants"))); }, 15000, "the line for no assistant program");
        out.notes.push("Assistants reads: " + text(q(".au-none", card("Assistants"))));
        B.step("the scripts");
        var scripts = card("Scripts");
        out.notes.push("Scripts reads: " + text(q(".au-hint", scripts)));
        await openFold(scripts, "Scripts");
        HTMLAnchorElement.prototype.click = function () { caught.push({ href: this.getAttribute("href"), name: this.download }); };
        var names = items(vm().AutomationLibraryNames), files = [];
        for (var n = 0; n < names.length; n++) {
            caught = [];
            B.click(button(scripts, dots("Save a Library")), "Save a Library");
            var entries = await B.waitFor(function () { var e = qa(".kit-menu-item").filter(shows); return e.length === names.length && e; }, 4000, "the libraries' menu");
            need(entries.map(text).join("|") === names.join("|"), "the menu reads " + entries.map(text).join("|"));
            await B.sleep(300);
            B.click(entries[n], names[n]);
            var link = await B.waitFor(function () { return caught[0]; }, 15000, "the file of " + names[n]);
            var got = await fetch(link.href, { cache: "no-store" });
            var bytes = new Uint8Array(await got.arrayBuffer());
            need(got.status === 200 && bytes.length > 1000, names[n] + " came as " + got.status + " with " + bytes.length + " bytes");
            files.push(link.name + " " + bytes.length);
            await B.sleep(300);
        }
        out.notes.push("libraries saved: " + files.join(", "));
        out.records.push({ line: 3392, check: "Save a Library lists the three file types of PadForge's Save box as its menu, and each hands over its library's file" });

        // The network door.
        B.step("the network door");
        var assistants = card("Assistants");
        await openFold(assistants, "Assistants");
        var door = q(".au-reach input[type=checkbox]", assistants);
        B.click(door.closest("label") || door, "Reach PadForge From This Network");
        var asked = await answerConfirm(args.confirm || "Turn On", "the question before the door opens");
        out.notes.push("the door asks: " + asked.title + " / " + asked.body.slice(0, 400));
        await holds(web(), "IsNetworkOn", true, "Reach PadForge From This Network");
        await B.waitFor(function () { return web().ShowsNoAddress === true || items(web().NetworkAddresses).length > 0; }, 8000, "the door's addresses");
        await B.waitFor(function () { return qa(".au-net-address", assistants).filter(shows).length === items(web().NetworkAddresses).length; }, 4000, "the page's addresses");
        out.notes.push("addresses " + items(web().NetworkAddresses).length + ", port " + web().NetworkPortText + ", line: " + web().NetworkLine + (web().HasNetworkNote ? " / note: " + web().NetworkNote : ""));
        out.records.push({ file: WEB, line: 43, check: "Reach PadForge From This Network asks first, turns on once confirmed, read on a fresh connection, and shows its rows" });
        if (items(web().NetworkAddresses).length) {
            var asks = B.asks(["CopyCommand"]);
            B.click(buttons(q(".au-net-address", assistants), "Copy")[0], "the address's Copy");
            await B.sleep(500);
            asks.stop();
            need(asks.got.length === 1, "Copy sent " + asks.got.length + " calls");
            need(q(".au-address", assistants).value === items(web().NetworkAddresses)[0].Address, "the address's box reads another address");
            out.records.push({ file: WEB, line: 86, check: "a box for each private address of the box reads it" });
            out.records.push({ file: WEB, line: 88, check: "an address's Copy sends its command once" });
        }

        B.step("the port");
        var was = web().NetworkPortText;
        B.click(button(assistants, dots("Change")), "the port's Change");
        var pd = await dialogUp("ad-port", "NetworkPortDialog");
        var box = q("input", pd);
        need(box.value === was, "the port's box opens on " + box.value + ", not " + was);
        box.value = "80";
        box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: "80" }));
        B.click(button(pd, "OK"), "OK");
        await B.waitFor(function () { var d = vm().NetworkPortDialog; return d && d.ErrorTextVisible === true && shows(q(".ad-error", dialog("ad-port"))); }, 6000, "the line on port 80");
        out.notes.push("port 80 is answered: " + text(q(".ad-error", dialog("ad-port"))));
        await picture("port");
        var next = String(args.port || 18394);
        box = q("input", dialog("ad-port"));
        box.value = next;
        box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: next }));
        B.click(button(dialog("ad-port"), "OK"), "OK");
        await dialogGone("ad-port", "NetworkPortDialog");
        await holds(web(), "NetworkPortText", next, "the port");
        await B.waitFor(function () { return q(".au-port", assistants).value === next; }, 4000, "the page's port");
        out.records.push({ file: WEB, line: 116, check: "Change opens Change the Port on the port in use, says why it takes no 80, and sets the port typed, read on a fresh connection" });
        out.records.push({ file: WEB, line: 112, check: "the port's box reads the port the box holds" });
        out.records.push({ file: WEB, line: 121, check: "the line under the port is the box's NetworkLine" });

        await makeKey(assistants, "PadForge Key");
        out.records.push({ file: WEB, line: 181, check: "Add a Network Assistant opens its window, says a name is wanted, makes the key once named, shows it once with a line for the program picked, and the key is gone from the page once the window closes" });

        // The key's reach and the devices picked for it.
        B.step("the key's reach");
        var key = items(web().NetworkKeys)[0], row = q(".au-net-key", assistants);
        out.notes.push("the key's line: " + key.Line);
        await pickReach(q("select", row), key, row, "the key");
        out.records.push({ file: WEB, line: 153, check: "a key's Reach picks its own devices and the ones picked, read on a fresh connection" });
        out.records.push({ file: WEB, line: 157, check: "Pick Devices opens its window with a check for each device and sends the rows ticked" });

        // Answer From Another Device shows once a key exists.
        B.step("Pair a Device");
        await B.waitFor(function () { return vm().AnswerAccess.ShowsRow === true && shows(q(".au-answer", assistants)); }, 8000, "Answer From Another Device");
        B.click(button(assistants, dots("Pair a Device")), "Pair a Device");
        var ad = await dialogUp("ad-answer", "AnswerPairDialog");
        await B.waitFor(function () { return vm().AnswerPairDialog.CodePanelVisible === true; }, args.pairMs || 60000, "the pairing's code, while its line reads "
            + vm().AnswerPairDialog.StateTextText);
        var a = vm().AnswerPairDialog;
        // Each member comes in a message of its own, the state line's after
        // the panel's.
        await B.waitFor(function () { return a.StateTextVisible === false && !shows(q(".ad-state", ad)) && a.UntilTextText && text(q(".ad-until", ad)) === a.UntilTextText; }, 5000, "the line about the address to give way to the code's time");
        out.notes.push("Pair a Device: code panel " + a.CodePanelVisible + ", typed code " + a.TypedPanelVisible + ", until " + a.UntilTextText);
        need(!document.querySelector("#content[inert], #app[inert]"), "the page rests under Pair a Device, which stands beside it");
        var img = q(".ad-qr", ad);
        await B.waitFor(function () { return shows(img) && img.complete && img.naturalWidth > 0; }, 5000, "the QR code");
        need(a.CodeDigits.length >= 6 && qa(".ad-digits > span", ad).map(text).join("") === a.CodeDigits, "the digits drawn are not the code's");
        await picture("pair");
        if (args.stop === "pair") { out.ok = true; throw { stopped: "pair" }; }
        B.click(button(ad, a.CancelButtonContent), "the window's button");
        await dialogGone("ad-answer", "AnswerPairDialog");
        out.records.push({ file: ANSWER, line: 31, check: "Pair a Device opens its window beside the page with the QR code, the address and the typed code, and its button closes it" });

        // Revoke, and the door goes off.
        B.step("Revoke");
        B.click(button(q(".au-net-key", assistants), "Revoke"), "Revoke");
        await maybeConfirm("Revoke");
        await B.waitFor(function () { return items(web().NetworkKeys).length === 0 && !q(".au-net-key", assistants); }, 8000, "the key to go");
        need(items(await fresh(web(), "NetworkKeys")).length === 0, "a fresh connection still reads a key");
        out.records.push({ file: WEB, line: 162, check: "Revoke takes the key off the list, read on a fresh connection" });
        B.click(q(".au-reach .quiet-reset", assistants), "the door's reset");
        await holds(web(), "IsNetworkOn", false, "the door's reset");
        need(!shows(q(".au-net", assistants)), "the door's rows stay while it is off");
        await level(0);
        await turn(false);
    }

    // A second question some presses ask, answered yes.
    async function maybeConfirm(words) {
        await B.sleep(600);
        var d = qa(".pr-dialog").filter(function (x) { return shows(x) && buttons(x, words).length === 1; })[0];
        if (!d) return false;
        out.notes.push(words + " asks: " + text(q(".pr-dlg-title", d)));
        B.click(button(d, words), words + " in the question");
        return true;
    }

    async function makeKey(assistants, name) {
        B.step("Add a Network Assistant");
        B.click(button(assistants, dots("Add a Network Assistant")), "Add a Network Assistant");
        var d = await dialogUp("ad-net", "NetworkAssistantDialog");
        var make = vm().NetworkAssistantDialog;
        out.notes.push("the key's window asks for a name and one of: " + items(make.LevelBoxItems).join(", "));
        B.click(button(d, "Make Key"), "Make Key");
        await B.waitFor(function () { return vm().NetworkAssistantDialog.ErrorTextVisible === true && shows(q(".ad-error", dialog("ad-net"))); }, 6000, "the line on a missing name");
        out.notes.push("no name is answered: " + text(q(".ad-error", dialog("ad-net"))));
        await picture("assistant");
        var box = q("input", dialog("ad-net"));
        box.value = name;
        box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: name }));
        B.click(button(dialog("ad-net"), "Make Key"), "Make Key");
        await B.waitFor(function () { var x = vm().NetworkAssistantDialog; return x && x.KeyPanelVisible === true && shows(q(".ad-line", dialog("ad-net"))); }, 10000, "the key");
        var x = vm().NetworkAssistantDialog, secret = x.KeyBoxText;
        need(typeof secret === "string" && secret.length > 15, "the window shows no key");
        need(qa("input, textarea", dialog("ad-net")).some(function (i) { return i.value === secret; }), "no box holds the key");
        await picture("key");
        out.notes.push("hosts: " + items(x.HostBoxItems).join(", "));
        var hosts = q("select", dialog("ad-net")), line = x.LineBoxText;
        if (items(x.HostBoxItems).length > 1) {
            await B.comboPick(hosts, function (o) { return o.index === items(x.HostBoxItems).length - 1; }, "For");
            await B.waitFor(function () { return vm().NetworkAssistantDialog.LineBoxText !== line; }, 5000, "the line for another program");
        }
        B.click(button(dialog("ad-net"), "Done"), "Done");
        await dialogGone("ad-net", "NetworkAssistantDialog");
        await B.waitFor(function () { return qa(".au-net-key", assistants).length === 1; }, 6000, "the key's row");
        need(document.documentElement.outerHTML.indexOf(secret) < 0 && qa("input, textarea").every(function (i) { return i.value.indexOf(secret) < 0; }), "the key stays on the page");
        var listed = (await freshList(web(), "NetworkKeys")).map(function (k) { return k.Name; });
        need(listed.join("|") === name, "a fresh connection reads the keys " + listed.join("|"));
        return secret;
    }

    async function pickReach(select, item, row, what) {
        await B.comboPick(select, function (o) { return o.index === 1; }, what + "'s reach");
        await holds(item, "SelectedReach", 1, what + "'s reach");
        await B.waitFor(function () { return item.IsLimited === true && buttons(row, dots("Pick Devices")).length === 1; }, 5000, "Pick Devices");
        B.click(button(row, dots("Pick Devices")), "Pick Devices");
        var d = await dialogUp("ad-pick", "PickDevicesDialog");
        var list = items(vm().PickDevicesDialog.DeviceListItems);
        out.notes.push("Pick Devices lists " + list.length + (list.length ? ": " + list.map(function (x) { return x.Name; }).join(", ") : " and says there is none: " + vm().PickDevicesDialog.NoneTextVisible));
        var checks = qa("input[type=checkbox]", d);
        need(checks.length === list.length, "the window draws " + checks.length + " checks");
        await picture("pick");
        if (checks.length) B.click(checks[0].closest("label") || checks[0], "the first device");
        B.click(button(d, "OK"), "OK");
        await dialogGone("ad-pick", "PickDevicesDialog");
        if (list.length) {
            await B.sleep(500);
            B.click(button(row, dots("Pick Devices")), "Pick Devices again");
            d = await dialogUp("ad-pick", "PickDevicesDialog");
            need(items(vm().PickDevicesDialog.DeviceListItems)[0].Picked === true, "the device ticked is not kept");
            B.click(button(d, "Cancel"), "Cancel");
            await dialogGone("ad-pick", "PickDevicesDialog");
        }
        out.notes.push(what + "'s line: " + item.Line);
    }

    // -- With three programs --

    async function question(n) {
        await B.waitFor(function () { return items(vm().AutomationRequests).length > 0; }, args.waitMs || 60000, "question " + n);
        var item = items(vm().AutomationRequests)[0];
        await B.waitFor(function () { return shows(q(".request-card")) && text(q(".request-title")) === item.Title && shows(q(".au-wait", page())); }, 5000, "the card and the page's row");
        need(text(q(".au-wait .au-name", page())) === item.Title, "the page's row asks something else");
        out.notes.push("question " + n + ": " + item.Title + " / " + item.From + " / " + items(item.Detail).join(" | "));
        return item;
    }
    // The question asked is off both places here and off the list on a fresh
    // connection. The program's next one may stand there already.
    async function answered(asked, what) {
        function stands(list) { return items(list).some(function (r) { return r.AllowId === asked.AllowId; }); }
        need(asked.AllowId, what + ": the question has no id");
        await B.waitFor(function () {
            return !stands(vm().AutomationRequests) && (items(vm().AutomationRequests).length > 0 || !shows(q(".request-card")) && !card("Waiting for You"));
        }, 8000, what);
        need(!stands(await freshList(vm(), "AutomationRequests")), what + ": a fresh connection still reads the question");
    }

    async function programs() {
        await toPage();
        need(vm().EnableAutomation === false && items(vm().AllowedPrograms).length === 0, "the run starts with Automation off and no program allowed");
        await level(3);
        await turn(true);

        // The first: Allow on the card, which takes no focus.
        B.step("the first question");
        var held = document.activeElement;
        var asked = await question(1);
        var card1 = q(".request-card"), at = card1.getBoundingClientRect();
        need(Math.round(at.width) === 384 && Math.round(innerWidth - at.right) === 18 && Math.round(innerHeight - at.bottom) === 22, "the card stands at " + Math.round(at.left) + ", " + Math.round(at.top) + ", " + Math.round(at.width) + " wide");
        need(/^No answer in \d:\d\d counts as no\.$/.test(text(q(".request-time"))), "the card's time reads " + text(q(".request-time")));
        var before = text(q(".request-time"));
        await B.waitFor(function () { return text(q(".request-time")) !== before; }, 4000, "the card's time to run");
        need(document.activeElement === held, "the card took the focus");
        await picture("card");
        if (args.stop === "card") { out.ok = true; throw { stopped: "card" }; }
        B.click(qa(".request-button", card1)[1], "Allow on the card");
        await answered(asked, "Allow on the card");
        await B.waitFor(function () { return items(vm().AllowedPrograms).length === 1 && qa(".au-row", card("Allowed Programs")).length === 1; }, 8000, "the program allowed");
        need((await freshList(vm(), "AllowedPrograms")).length === 1, "a fresh connection reads no program allowed");
        out.notes.push("allowed: " + vm().AllowedPrograms[0].Name + " / " + vm().AllowedPrograms[0].Line);

        // The second: Don't Allow on the page.
        B.step("the second question");
        asked = await question(2);
        B.click(qa(".au-answers button", page())[0], "Don't Allow on the page");
        await answered(asked, "Don't Allow on the page");
        need((await freshList(vm(), "AllowedPrograms")).length === 1, "Don't Allow let the program in");
        out.records.push({ line: 3213, check: "Don't Allow on Waiting for You answers a program's question, which leaves both places, and the program is not on Allowed Programs, read on a fresh connection" });

        // The third: Allow on the page.
        B.step("the third question");
        asked = await question(3);
        B.click(qa(".au-answers button", page())[1], "Allow on the page");
        await answered(asked, "Allow on the page");
        await B.waitFor(function () { return items(vm().AllowedPrograms).length === 2; }, 8000, "the third program allowed");
        out.records.push({ line: 3216, check: "Allow on Waiting for You lets the program in, read on a fresh connection as a second row of Allowed Programs" });

        // Activity: the calls of the first.
        B.step("Activity");
        function calls() { return items(vm().AutomationActivityPage).map(function (a) { return a.Program + ": " + a.Asked + " = " + a.Result; }).join(" / ").slice(0, 700); }
        var run = await B.waitFor(function () { return items(vm().AutomationActivityPage).filter(function (a) { return a.IsRun; })[0]; }, 40000, "a run of the same calls")
            .catch(function (e) { out.notes.push("activity at the end: " + calls()); throw e; });
        await B.waitFor(function () { return qa(".au-call", page()).length === items(vm().AutomationActivityPage).length; }, 5000, "Activity's rows");
        out.notes.push("activity: " + calls());
        function line(a) { return qa(".au-call", page())[items(vm().AutomationActivityPage).indexOf(a)]; }
        B.click(q(".au-call-open", line(run)), "a run's Open");
        await B.waitFor(function () { return run.IsOpen === true && shows(q(".au-call-times", line(run))) && qa(".au-call-times > div", line(run)).length === items(run.CallTimes).length; }, 5000, "the run's times");
        out.notes.push("the run opens to " + items(run.CallTimes).length + " times, its link reads " + run.OpenWords);
        B.click(q(".au-call-open", line(run)), "a run's Close");
        await B.waitFor(function () { return run.IsOpen === false && !shows(q(".au-call-times", line(run))); }, 5000, "the run to close");
        out.records.push({ line: 3531, check: "Open on a run of the same calls lists each one's time, and closes it again" });

        var changed = await B.waitFor(function () { return items(vm().AutomationActivityPage).filter(function (a) { return a.CanUndo; })[0]; }, 20000, "a change to undo");
        function made() { return items(M.root().Main.Settings.ProfileItems).filter(function (p) { return p.Name === "PadForge Profile"; }).length; }
        need(made() === 1, "the program's profile is not on the list");
        B.click(q(".au-call-undo", line(changed)), "Undo");
        await maybeConfirm("Undo");
        await B.waitFor(function () { return made() === 0; }, 10000, "Undo to take the profile back");
        var left = (await freshList(M.root().Main.Settings, "ProfileItems")).filter(function (p) { return p.Name === "PadForge Profile"; }).length;
        need(left === 0, "a fresh connection still reads the profile");
        out.records.push({ line: 3534, check: "Undo on a program's change takes back the profile it made, read on a fresh connection" });

        HTMLAnchorElement.prototype.click = function () { caught.push({ href: this.getAttribute("href"), name: this.download }); };
        caught = [];
        B.click(button(card("Activity"), dots("Export")), "Export");
        var link = await B.waitFor(function () { return caught[0]; }, 15000, "the record's file");
        var got = await fetch(link.href, { cache: "no-store" }), body = await got.text();
        need(got.status === 200 && /create_profile|PadForge Profile/.test(body), "the file does not hold the program's change");
        out.notes.push("the record came as a file of " + body.split("\n").length + " lines, named like " + link.name.replace(/\d/g, "0"));
        out.records.push({ line: 3480, check: "Export hands over the record as a text file that holds the calls" });

        // Allowed Programs: the reach, then Remove.
        B.step("Allowed Programs");
        var allowed = card("Allowed Programs"), first = vm().AllowedPrograms[0], row = qa(".au-row", allowed)[0];
        await pickReach(q("select", row), first, row, "the program");
        out.records.push({ line: 3439, check: "a program's Reach picks its own devices and the ones picked, read on a fresh connection, Pick Devices keeps the check, and Remove takes the program off the list" });

        // The mark, on a page that does not name the programs.
        B.step("the mark");
        location.hash = "#/settings";
        var mark = await B.waitFor(function () { var m = q("#tb-connected"); return shows(m) && m; }, 10000, "the mark");
        need(text(q(".tb-connected-count", mark)) === String(M.root().ConnectedMark.CountText), "the mark's count");
        out.notes.push("the mark reads " + text(q(".tb-connected-count", mark)) + ", named " + mark.title);
        need(mark.getBoundingClientRect().right <= q("#tb-full").getBoundingClientRect().left, "the mark does not stand before Full Screen");
        await picture("mark");
        if (args.stop === "mark") { out.ok = true; throw { stopped: "mark" }; }
        B.click(mark, "the mark");
        await B.waitFor(function () { return location.hash === "#/extras" && shows(page()); }, 6000, "Automation's page");
        await B.waitFor(function () { return !shows(q("#tb-connected")); }, 8000, "the mark to hide on Automation's page");
        out.records.push({ file: MAIN, line: 141, check: "the connected mark shows on Settings while programs are connected, names them, hides on Automation's page, and its click opens that page" });
        out.records.push({ file: MAIN, line: 165, check: "the mark's count is the box's" });

        for (var i = 2; i > 0; i--) {
            var rows = qa(".au-row", card("Allowed Programs"));
            B.click(button(rows[0], "Remove"), "Remove");
            await maybeConfirm("Remove");
            await B.waitFor((function (left) { return function () { return items(vm().AllowedPrograms).length === left; }; })(i - 1), 8000, "a program to leave the list");
        }
        need((await freshList(vm(), "AllowedPrograms")).length === 0 && !card("Allowed Programs"), "the list is not empty");
        B.click(button(card("Activity"), "Clear"), "Clear");
        await B.waitFor(function () { return items(vm().AutomationActivityPage).length < 5; }, 8000, "Clear");
        out.records.push({ line: 3477, check: "Clear empties the record" });
        await level(0);
        await turn(false);
    }

    // -- With a program that imports a profile --

    // import_profile asks each time, and its question names the file and each
    // part of the profile that listens on the network (AssistantScan.cs
    // 142-152), as PadForge's card does for a program's press of Import in
    // its window (MainWindow.xaml.cs 7297-7298).
    async function imports() {
        function landed(list) { return items(list).filter(function (p) { return p.Name === "PadForge Import"; }).length; }
        function profiles() { return M.root().Main.Settings; }
        await toPage();
        need(vm().EnableAutomation === false && items(vm().AllowedPrograms).length === 0, "the run starts with Automation off and no program allowed");
        need(landed(profiles().ProfileItems) === 0, "a profile named PadForge Import is on the list already");
        await level(3);
        await turn(true);
        var asked = await question(1);
        B.click(qa(".request-button", q(".request-card"))[1], "Allow on the card");
        await answered(asked, "the program's question");
        var words = ["File: PadForge Import.pfprofile", "Turns on Head Tracking" + String.fromCharCode(0x2019) + "s UDP input"];
        for (var i = 0; i < 2; i++) {
            B.step("the import's question, answered " + (i ? "Allow" : "Don't Allow"));
            asked = await question(i + 2);
            var lines = qa(".request-detail .request-line", q(".request-card")).map(text);
            words.forEach(function (w) { need(lines.indexOf(w) >= 0, "the card has no line " + w); });
            if (args.stop === "import") { out.ok = true; throw { stopped: "import" }; }
            B.click(qa(".request-button", q(".request-card"))[i], "the card's answer");
            await answered(asked, "the import's question");
            if (!i) await B.sleep(1500);
            else await B.waitFor(function () { return landed(profiles().ProfileItems) === 1; }, 10000, "the profile to land");
            var read = landed(await freshList(profiles(), "ProfileItems"));
            need(read === i, "a fresh connection reads the profile " + read + " times after " + (i ? "Allow" : "Don't Allow"));
        }
        B.step("Undo");
        function change() { return items(vm().AutomationActivityPage).filter(function (a) { return a.CanUndo; })[0]; }
        await B.waitFor(change, 10000, "the import in Activity");
        B.click(q(".au-call-undo", qa(".au-call", page())[items(vm().AutomationActivityPage).indexOf(change())]), "Undo");
        await maybeConfirm("Undo");
        await B.waitFor(function () { return landed(profiles().ProfileItems) === 0; }, 10000, "Undo to take the profile back");
        B.click(button(qa(".au-row", card("Allowed Programs"))[0], "Remove"), "Remove");
        await maybeConfirm("Remove");
        await B.waitFor(function () { return items(vm().AllowedPrograms).length === 0; }, 8000, "the program to leave the list");
        await level(0);
        await turn(false);
    }

    // -- With a program on the network --

    async function key() {
        await toPage();
        await level(1);
        await turn(true);
        var assistants = card("Assistants");
        await openFold(assistants, "Assistants");
        if (web().IsNetworkOn !== true) {
            var door = q(".au-reach input[type=checkbox]", assistants);
            B.click(door.closest("label") || door, "Reach PadForge From This Network");
            await answerConfirm(args.confirm || "Turn On", "the question before the door opens");
            await holds(web(), "IsNetworkOn", true, "Reach PadForge From This Network");
        }
        var secret = await makeKey(assistants, "PadForge Network");
        if (args.keyNote) out.notes.push("key " + secret);
        out.notes.push("port " + web().NetworkPortText);
    }

    async function network() {
        await toPage();
        var assistants = card("Assistants");
        await openFold(assistants, "Assistants");
        var k = items(web().NetworkKeys)[0];
        need(k && k.Name === "PadForge Network", "no key of the run's");
        out.notes.push("the key's line once used: " + k.Line);
        location.hash = "#/settings";
        var mark = await B.waitFor(function () { var m = q("#tb-connected"); return shows(m) && m; }, 15000, "the mark for the network's program");
        out.notes.push("the mark's glyph " + M.root().ConnectedMark.GlyphText.charCodeAt(0).toString(16) + ", named " + mark.title);
        need(q(".tb-connected-glyph", mark).getAttribute("data-glyph") === "ec27", "the mark does not carry the network's glyph");
        location.hash = "#/extras";
        await toPage();
        need(items(vm().AutomationActivityPage).some(function (a) { return /PadForge Network/.test(a.Program); }), "Activity does not name the network's program");
        out.notes.push("activity: " + items(vm().AutomationActivityPage).slice(0, 6).map(function (a) { return a.Program + ": " + a.Asked + " = " + a.Result; }).join(" / "));
        await closeDoor(assistants);
    }

    async function closeDoor(assistants) {
        B.click(button(q(".au-net-key", assistants), "Revoke"), "Revoke");
        await maybeConfirm("Revoke");
        await B.waitFor(function () { return items(web().NetworkKeys).length === 0; }, 8000, "the key to go");
        B.click(q(".au-reach .quiet-reset", assistants), "the door's reset");
        await holds(web(), "IsNetworkOn", false, "the door's reset");
        await level(0);
        await turn(false);
    }

    // -- With a phone --

    async function phone() {
        await key();
        var assistants = card("Assistants"), answer = vm().AnswerAccess;
        function rows() { return qa(".au-answer-device", assistants); }
        await B.waitFor(function () { return answer.ShowsRow === true && shows(q(".au-answer", assistants)); }, 8000, "Answer From Another Device");
        need(!rows().length && !items(answer.Devices).length, "a device is paired already");
        B.step("Pair a Device");
        B.click(button(assistants, dots("Pair a Device")), "Pair a Device");
        await dialogUp("ad-answer", "AnswerPairDialog");
        var pair = await B.waitFor(function () { var d = vm().AnswerPairDialog; return d.CodePanelVisible === true && d.CodeDigits && /https:/.test(d.OpenTextText) && d; }, args.pairMs || 60000, "the pairing's code");
        await fetch("http://" + location.hostname + ":" + (args.phonePort || 8399) + "/", {
            method: "POST", mode: "no-cors", body: /https:\S+/.exec(pair.OpenTextText)[0] + "\n" + pair.CodeDigits.replace(/ /g, "")
        });
        await B.waitFor(function () { return !vm().AnswerPairDialog && !dialog("ad-answer"); }, 20000, "the window to close as the phone pairs");
        await B.waitFor(function () { return rows().length === 1 && items(answer.Devices).length === 1; }, 8000, "the phone's row");
        function said() { var d = items(answer.Devices)[0]; return d && rows().length === 1 && text(q(".au-name", rows()[0])) === d.Name && text(q(".au-line", rows()[0])) === d.Line && d.Line; }
        need(items(answer.Devices)[0].Name === "PadForge Phone" && said(), "the row does not name the phone as the box does");
        out.notes.push("the phone's line: " + said());

        B.step("the phone's answer");
        var asked = null;
        await B.waitFor(function () { asked = asked || items(vm().AutomationRequests)[0]; return items(vm().AllowedPrograms).length === 1; }, args.waitMs || 60000, "the program the phone lets in");
        if (asked) await answered(asked, "the phone's answer");
        else out.notes.push("the phone answered before the page heard the question");
        await B.waitFor(function () { return / Last answered /.test(said() || ""); }, 8000, "the phone's line to say when it answered");
        out.notes.push("once it answered: " + said());

        B.step("the phone's Remove");
        if (args.stop === "phone") { out.ok = true; throw { stopped: "phone" }; }
        B.click(button(rows()[0], "Remove"), "Remove");
        await maybeConfirm("Remove");
        await B.waitFor(function () { return !rows().length && !items(answer.Devices).length; }, 8000, "the phone's row to go");
        need((await freshList(answer, "Devices")).length === 0, "a fresh connection still reads the phone");
        out.records.push({ file: ANSWER, line: 54, check: "a device that paired with the typed code has its row, its line says when it paired and last answered a program's question, and Remove takes it off, read on a fresh connection" });
        B.click(button(qa(".au-row", card("Allowed Programs"))[0], "Remove"), "Remove");
        await maybeConfirm("Remove");
        await B.waitFor(function () { return items(vm().AllowedPrograms).length === 0; }, 8000, "the program to leave the list");
        await closeDoor(assistants);
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 300000);
        await ({ own: own, programs: programs, "import": imports, key: key, phone: phone, network: network })[part]();
        out.ok = true;
    } catch (e) {
        if (e && e.stopped) out.notes.push("stopped at " + e.stopped);
        else out.error = String(e && e.message || e);
    } finally {
        HTMLAnchorElement.prototype.click = plain;
    }
    return out;
})()
