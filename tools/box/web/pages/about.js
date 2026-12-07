// About, from PadForge's Views/AboutPage.xaml (bb59658c8), where the page
// holds the version, the credits and the licenses.
// The box has no state for this page yet, so the page shows its frame and
// its title: the column at 36 from the sides and 26 from the top
// (Views/AboutPage.xaml 63-69). The code that ports the page replaces this
// file and pages/about.css.
(function () {
    "use strict";

    var S = window.BoxShell;

    S.page("about", {
        build: function (root) {
            var column = S.h("div", "page-column");
            column.appendChild(S.h("h1", "page-title", S.words.About_Title));
            // The sources of the drawings, models and icons on these pages,
            // and their licenses.
            var notices = S.h("p", "about-notices");
            var link = S.h("a", null, "Notices");
            link.href = "/notices.html";
            link.target = "_blank";
            link.rel = "noopener";
            notices.appendChild(link);
            column.appendChild(notices);
            root.appendChild(column);
        }
    });
})();
