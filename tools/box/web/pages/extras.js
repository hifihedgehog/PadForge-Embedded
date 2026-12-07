// Extras, from PadForge's Views/ExtrasPage.xaml (bb59658c8), where the page
// holds the optional features, each on a card of its own.
// The box has no state for this page yet, so the page shows its frame and
// its title: the column at 36 from the sides and 26 from the top
// (Views/ExtrasPage.xaml 379-399). The code that ports the page replaces this
// file and pages/extras.css.
(function () {
    "use strict";

    var S = window.BoxShell;

    S.page("extras", {
        build: function (root) {
            var column = S.h("div", "page-column wide");
            column.appendChild(S.h("h1", "page-title", S.words.Extras_Title));
            root.appendChild(column);
        }
    });
})();
