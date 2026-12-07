// Section 2, Rumble & Haptics, of the controller page: PadForge's section
// 2 (Views/PadPage.xaml 6602-8714, bb59658c8), which holds force feedback, impulse triggers, adaptive triggers, a wheel's forces
// and bass shakers.
// The code that ports it registers the section from this file:
//
//   padforge.pad.section(2, {
//       mount: function (el, pad) { ... },
//       unmount: function () { ... }
//   });
//
// web/README.md gives the contract. Until then the page shows the
// section's frame and title (pages/pad.js).
