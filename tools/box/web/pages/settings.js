// Settings, from PadForge's Views/SettingsPage.xaml (bb59658c8), where the page
// holds the app's settings in groups.
// The box has no state for this page yet, so the page shows its frame and
// its title: the column at 36 from the sides and 26 from the top
// (Views/SettingsPage.xaml 254-259). The port of the page replaces this
// file and pages/settings.css.
(function () {
    "use strict";

    var S = window.BoxShell;

    S.page("settings", {
        build: function (root) {
            var column = S.h("div", "page-column");
            column.appendChild(S.h("h1", "page-title", S.words.Settings_Title));
            root.appendChild(column);
        }
    });
})();
