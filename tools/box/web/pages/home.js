// Home, from PadForge's Views/HomePage.xaml (bb59658c8), where the page
// holds the engine's card, the controllers' cards and the devices.
// The box has no state for this page yet, so the page shows its frame and
// its title: the column at 36 from the sides and 26 from the top
// (Views/HomePage.xaml 575-581). The code that ports the page replaces this
// file and pages/home.css.
(function () {
    "use strict";

    var S = window.BoxShell;

    S.page("home", {
        build: function (root) {
            var column = S.h("div", "page-column wide");
            column.appendChild(S.h("h1", "page-title", S.words.Home_Title));
            root.appendChild(column);
        }
    });
})();
