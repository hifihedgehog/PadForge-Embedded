// Removes the offline rows a test Bliss-Box port left on the Devices page
// (VendorId 0x16D0, ProductId 0x0D04), with the page's own RemoveDevice
// (pages/devices.js, confirmRemove), and reads the list back. The notes give counts.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("Views/DevicesPage.xaml");
    function list(v) { return Array.isArray(v) ? v : []; }
    try {
        B.deadline(40000);
        location.hash = "#/devices";
        var vm = await B.waitFor(function () { var r = M.root(); return r && r.Devices; }, 20000, "Root.Devices");
        function ports() {
            return list(vm.Devices).filter(function (r) { return r && r.VendorId === 0x16D0 && r.ProductId === 0x0D04; });
        }
        var all = ports(), online = all.filter(function (r) { return r.IsOnline === true; });
        if (online.length) throw new Error(online.length + " test port rows are online, so the port is still plugged in");
        all.forEach(function (r) { M.invoke(vm, "RemoveDevice", r); });
        await B.waitFor(function () { return ports().length === 0; }, 10000, "the rows to go");
        var f = await B.fresh();
        out.notes.push("removed " + all.length + " offline test port rows, and the list holds " + list(vm.Devices).length + " rows");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    }
    return out;
})()
