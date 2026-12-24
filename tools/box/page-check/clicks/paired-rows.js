// Types a name into a paired PC's row on Remote Link's page while other paired
// PCs change, leave and come (pages/extras.js, pairedCard). The row stays the
// same one, with the focus and what was typed, and nothing is written, as in
// PadForge (PairedPcRowsTests.cs at 87cb34a07). The row of a PC that is
// forgotten goes, and writes nothing either. On Remote Play's page the button
// of a PC that stays keeps the focus while the PC over it leaves
// (pages/extras-remoteplay.js, pcsCard).
//
// The PCs are stand-ins in change messages handed to the page alone, so the run
// needs no second PadForge and nothing changes on the box. It starts where no
// PC is paired.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("Views/ExtrasPage.xaml"), startHash = location.hash, focused = false;
    var ownSet = M && M.set, wrote = [], told = [], last = 2000000000;

    function list(v) { return Array.isArray(v) ? v.filter(Boolean) : []; }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function shown(el) { return !!el && el.getClientRects().length > 0; }
    function check(ok, why) { if (!ok) throw new Error(why); }
    function link() { return M.root().Main.Settings; }
    function play() { return M.root().RemotePlay; }
    function pageOf(key) { return q('#page-extras .ex-extra-page[data-key="' + key + '"]'); }
    function rowsOf(key) { return qa(".ex-peers .ex-peer", pageOf(key)).filter(shown); }
    function again(pc) { return { $ref: pc.$id }; }
    function tell(obj, prop, value) {
        if (!told.some(function (t) { return t.obj === obj && t.prop === prop; })) told.push({ obj: obj, prop: prop });
        M.receive({ op: "change", id: obj.$id, prop: prop, value: value });
    }
    // A PC as either page has it.
    function pc(name) {
        return {
            $id: ++last, $type: "Stand-in", $commands: [], Name: name, HostName: name, Id: "0123456789abcdef", StateText: "Ready",
            IsOnline: true, IsReady: true, WatchText: "", ShowText: ""
        };
    }
    async function open(key) {
        location.hash = "#/extras";
        var tile = '#page-extras .ex-tile[data-key="' + key + '"] .ex-open';
        await B.waitFor(function () { return shown(q(tile)); }, 20000, "the tile of " + key);
        B.click(q(tile), "the tile of " + key);
        await B.waitFor(function () { return shown(pageOf(key)); }, 8000, "the page of " + key);
    }

    try {
        B.deadline(60000);
        await B.waitFor(function () { return M.root() && link() && play(); }, 20000, "the graph");
        check(!list(link().TrustedPeers).length && !list(play().Pcs).length, "the box has a PC paired, and this run starts with none");
        await B.focusPage(true);
        focused = true;
        M.set = function (obj, prop, value) { wrote.push(prop + " " + value); return ownSet.apply(this, arguments); };

        B.step("a name that is being typed");
        await open("RemoteLink");
        var den = pc("Den"), office = pc("Office"), study = pc("Study"), attic = pc("Attic"), laptop = pc("Laptop");
        tell(link(), "TrustedPeers", [den, office, study]);
        var row = rowsOf("RemoteLink")[1], name = row && q(".ex-peer-name", row);
        check(rowsOf("RemoteLink").length === 3 && name.value === "Office", "the page does not show the three PCs");
        check(!rowsOf("RemoteLink")[0].classList.contains("ex-rule") && row.classList.contains("ex-rule"), "the line stands over the wrong rows");
        name.focus();
        name.select();
        check(document.execCommand("insertText", false, "Works"), "the name took no typing");
        function stays(at, what) {
            check(rowsOf("RemoteLink").indexOf(row) === at, "the row is not the same one after " + what);
            check(document.activeElement === name && name.value === "Works", "the typing ended at \"" + name.value + "\" with " + what);
            check(!wrote.length, what + " wrote " + wrote.join(", "));
            check(row.classList.contains("ex-rule") === at > 0, "the line over the row is wrong after " + what);
        }
        tell(link(), "TrustedPeers", [again(den), again(office), attic]);
        stays(1, "the change of another PC");
        tell(link(), "TrustedPeers", [again(office), again(attic)]);
        stays(0, "the PC over it forgotten");
        tell(link(), "TrustedPeers", [laptop, again(office), again(attic)]);
        stays(1, "a PC paired");
        check(rowsOf("RemoteLink").map(function (r) { return q(".ex-peer-name", r).value; }).join() === "Laptop,Works,Attic", "the rows stand in another order than the box's");
        check(document.execCommand("insertText", false, "hop") && name.value === "Workshop", "the typing does not go on");
        tell(link(), "TrustedPeers", [again(laptop), again(attic)]);
        check(!row.isConnected && rowsOf("RemoteLink").length === 2, "the row of the PC that was forgotten is still there");
        check(!wrote.length, "the PC that was forgotten wrote " + wrote.join(", "));
        out.records.push({ line: 1864, check: "A paired PC's row stays, with its focus and a name half typed, while other PCs change, leave and come, and writes nothing when its own PC goes" });

        B.step("a button that has the focus");
        B.click(q(".ex-crumb-link", pageOf("RemoteLink")), "the crumb");
        await open("RemotePlay");
        var first = pc("Den"), second = pc("Office");
        tell(play(), "Pcs", [first, second]);
        check(rowsOf("RemotePlay").length === 2, "the page does not show the two PCs");
        var stay = rowsOf("RemotePlay")[1], watch = q(".ex-rp-watch", stay);
        watch.focus();
        check(document.activeElement === watch, "Watch took no focus");
        tell(play(), "Pcs", [again(second)]);
        check(rowsOf("RemotePlay").length === 1 && rowsOf("RemotePlay")[0] === stay && document.activeElement === watch, "Watch lost the focus as the PC over it left");
        out.records.push({ line: 1079, check: "On Remote Play's page, Watch keeps the focus as the PC over its own leaves" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    }
    try {
        // The page has the box's own lists again.
        told.forEach(function (t) {
            M.receive({ op: "change", id: t.obj.$id, prop: t.prop, value: [] });
            M.reread(t.obj, t.prop);
        });
        if (ownSet) M.set = ownSet;
        var crumb = qa("#page-extras .ex-crumb-link").filter(shown)[0];
        if (crumb) crumb.click();
        if (focused) await B.focusPage(false);
        location.hash = startHash;
    } catch (e) {
        out.ok = false;
        out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
    }
    if (!out.ok) out.records = [];
    return out;
})()
