// Devices, from PadForge's Views/DevicesPage.xaml (bb59658c8), where the page
// holds every input device, its state and which controller it drives.
// The box has no state for this page yet, so the page shows its frame and
// its title: the column at 36 from the sides and 26 from the top
// (Views/DevicesPage.xaml 616-620). The code that ports the page replaces this
// file and pages/devices.css.
(function () {
    "use strict";

    var S = window.BoxShell;

    S.page("devices", {
        build: function (root) {
            var column = S.h("div", "page-column wide");
            column.appendChild(S.h("h1", "page-title", S.words.Devices_Title));
            root.appendChild(column);
        }
    });
})();
