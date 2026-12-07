// Profiles, from PadForge's Views/ProfilesPage.xaml (bb59658c8), where the page
// holds the saved profiles and the programs that switch them.
// The box has no state for this page yet, so the page shows its frame and
// its title: the column at 36 from the sides and 26 from the top
// (Views/ProfilesPage.xaml 198-208). The port of the page replaces this
// file and pages/profiles.css.
(function () {
    "use strict";

    var S = window.BoxShell;

    S.page("profiles", {
        build: function (root) {
            var column = S.h("div", "page-column wide");
            column.appendChild(S.h("h1", "page-title", S.words.Profiles_Title));
            root.appendChild(column);
        }
    });
})();
