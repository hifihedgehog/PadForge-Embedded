// The "Do" part of the macro editor in section 5 of the controller page:
// PadForge's Views/PadPage.xaml 14243-16203 (bb59658c8), a macro's numbered
// actions and the editor of the one picked.
// The code that ports it defines BoxMacroActions in this file, the way
// pages/pad-formula.js defines BoxFormula:
//
//   BoxMacroActions.mount(host, macro, pad) returns { unmount }
//
// pages/pad-macros.js mounts it in the macro editor. web/README.md gives the
// contract. Until then the macro editor leaves the part empty.
