<p align="center">
  <a href="https://padforge.org/embedded/"><img src="screenshots/header.png" alt="PadForge Embedded. PadForge on a Pi. Nothing on your PC. Your controllers go in, one cable comes out." width="100%"></a>
</p>

*"And we talk of Christ, we rejoice in Christ, we preach of Christ, we prophesy of Christ, and we write according to our prophecies, that our children may know to what source they may look for a remission of their sins."* — 2 Nephi 25:26

*Glory, honor, and praise to the Lord Jesus Christ, the source of all joy, truth, and salvation, forever and ever.*

*You are warmly invited to visit [ComeUntoChrist.org](https://www.comeuntochrist.org) and learn more about The Church of Jesus Christ of Latter-day Saints.*

---

<p align="center">
  <a href="https://github.com/hifihedgehog/PadForge-Embedded/releases/latest"><img src="https://img.shields.io/github/v/release/hifihedgehog/PadForge-Embedded?label=version&labelColor=18202e&color=263142" alt="Newest version"></a>
  <a href="https://github.com/hifihedgehog/PadForge-Embedded/actions/workflows/build.yml"><img src="https://img.shields.io/github/actions/workflow/status/hifihedgehog/PadForge-Embedded/build.yml?branch=v7-dev&label=build&labelColor=18202e" alt="State of the newest build"></a>
  <a href="https://discord.gg/qawTZHVhNH"><img src="https://img.shields.io/discord/1507059039844962425?label=Discord&logo=discord&logoColor=white&labelColor=18202e&color=5865F2" alt="People on the PadForge Discord"></a>
</p>

<h3 align="center">Your controllers go into a Raspberry Pi.<br>Your PC finds the controller you picked.</h3>

<p align="center">Plug in a DualSense and Windows finds an Xbox controller. Pair an Xbox controller over Bluetooth and it finds a DualSense. The Pi runs the code of <a href="https://github.com/hifihedgehog/PadForge">PadForge 7</a>, one USB-C cable goes to the PC, and nothing is installed there.</p>

<p align="center"><b>5</b> boards, one card · up to <b>7</b> controllers on one cable · more than <b>2,000</b> devices known by name · <b>112</b> languages · <b>$0</b></p>

<p align="center">
  <a href="https://github.com/hifihedgehog/PadForge-Embedded/releases/latest"><img src="screenshots/download.png" alt="Download PadForge Embedded" width="376"></a>
  <br>
  Free, for the Raspberry Pi 4 Model B, 400, 5, 500 and 500+.
  <br>
  No account, no ads, no telemetry.
</p>

<p align="center"><a href="#get-started">Get started</a> · <a href="https://padforge.org/docs/embedded/">Documentation</a> · <a href="https://padforge.org/press/#film-e-h">Watch the film</a> · <a href="https://padforge.org/embedded/education/">Lessons</a> · <a href="https://padforge.org/embedded/">padforge.org/embedded</a></p>

---

## Your controllers go in. One cable comes out.

<a href="https://padforge.org/docs/embedded/start/first-controller/"><img src="screenshots/cable.jpg" alt="A DualSense and an Xbox controller plugged into a Raspberry Pi 400. One glowing USB-C cable runs from the Pi to a laptop with a racing game on its screen." width="100%"></a>

Gamepads, wheels, flight sticks, arcade sticks, light guns, keyboards, mice and MIDI keyboards go into the Pi, by cable or over Bluetooth. On the Pi's page you pick what comes out:

| You pick | Windows 11 finds |
|:---|:---|
| Xbox | An Xbox 360 or Xbox Series controller, with rumble |
| PlayStation | A DualSense, with rumble, adaptive triggers, lights, speaker and microphone |
| Nintendo | A Switch Pro Controller, with rumble |
| Extended | A wheel, a flight stick or a controller you lay out yourself, with force feedback |
| Keyboard + Mouse | A keyboard and a mouse |
| MIDI | A USB MIDI device |

<a href="https://padforge.org/docs/embedded/features/virtual-controllers/"><img src="screenshots/page.jpg" alt="PadForge's page in a browser. A PlayStation controller is open with its picture and the name of each button, and the list Preset shows five DualSense models to pick from." width="100%"></a>

An Xbox controller has the cable to itself. Up to three DualSense controllers with their speakers share it. Everything else shares seven places, and a keyboard with its mouse takes two. [Which ones go together](https://padforge.org/docs/embedded/guides/several-controllers/)

## Your PC, on the TV in the other room.

<a href="https://padforge.org/docs/embedded/guides/play-on-a-tv/"><img src="screenshots/tv.jpg" alt="A dark living room with a racing game on the TV. A Raspberry Pi 400 on the sideboard is connected to the TV, and a DualSense lies on the table." width="100%"></a>

**Remote Play** streams your PC's screen and sound to a display at the Pi. The game runs on the PC, and you hold the controllers at the Pi. PadForge 7 on the PC encodes the picture as HEVC or H.264. The Pi decodes it in hardware, at up to 1920x1080 and 75 pictures a second. A browser on your network can show the same stream.

<a href="https://padforge.org/docs/embedded/features/remote-play/"><img src="screenshots/stream-menu.jpg" alt="The racing game on the Pi's display with a small menu over it: Keep Playing, Quality, Sound, Pointer Size and Stop" width="100%"></a>

[Play your PC on a TV](https://padforge.org/docs/embedded/guides/play-on-a-tv/) · [Play it in a browser](https://padforge.org/docs/embedded/guides/play-in-a-browser/)

## Set up from your phone, or with the controller in your hands.

<a href="https://padforge.org/docs/embedded/guides/set-up-at-the-display/"><img src="screenshots/display.jpg" alt="The first page on the Pi's display. It lists two PCs, Pair Another Device, Wi-Fi, Show the Access Code and Settings, with a QR code for a phone beside them." width="100%"></a>

The Pi opens a Wi-Fi network for its setup, your phone joins it, and a page asks which network the Pi should use. From then on PadForge's page opens in any browser at home, behind an access code. With a display at the Pi you need no phone: a controller picks the Wi-Fi, types its password and links the Pi with your PC.

[First start](https://padforge.org/docs/embedded/start/first-start/) · [Set up at the display](https://padforge.org/docs/embedded/guides/set-up-at-the-display/) · [The page](https://padforge.org/docs/embedded/features/the-page/)

## Everything PadForge does with a controller.

<a href="https://padforge.org/docs/embedded/features/magnifier/"><img src="screenshots/magnifier.jpg" alt="A crosshair inside a round magnifier over the racing game, and the name of a shift layer at the bottom of the picture" width="100%"></a>

Any button, stick, trigger, touchpad, gyro, key or MIDI note can drive any other. Macros, shift layers, menus, curves, gyro aiming, force feedback and lights work as they do on Windows, because it is the same code. Setups from Steam, reWASD, DS4Windows and DSX open with a preview. Over your PC's picture the Pi draws your crosshairs, your magnifier and your menus.

<details>
<summary><b>Everything it does, page by page</b></summary>

#### Controllers

- [Virtual controllers](https://padforge.org/docs/embedded/features/virtual-controllers/): what your PC gets from each type, preset by preset.
- [Mappings](https://padforge.org/docs/embedded/features/mappings/): one output from any number of inputs on any number of devices.
- [Macros](https://padforge.org/docs/embedded/guides/macros/), [shift layers](https://padforge.org/docs/embedded/guides/shift-layers/) and [menus](https://padforge.org/docs/embedded/guides/menus/).
- [Profiles](https://padforge.org/docs/embedded/guides/profiles/), thirteen [starter profiles](https://padforge.org/docs/embedded/guides/starter-profiles/), and setups from the [Steam Workshop](https://padforge.org/docs/embedded/guides/steam-workshop-import/) and from [reWASD, DS4Windows and DSX](https://padforge.org/docs/embedded/guides/profile-import/).
- [Sticks](https://padforge.org/docs/embedded/features/stick-deadzones/), [triggers](https://padforge.org/docs/embedded/features/trigger-deadzones/), [touchpad](https://padforge.org/docs/embedded/features/touchpad/) and [gyro](https://padforge.org/docs/embedded/guides/gyro/).
- [Steering](https://padforge.org/docs/embedded/guides/steering/) with a stick or by tilting the controller, and [with a mouse](https://padforge.org/docs/embedded/features/mouse-steering/).

#### Feel, light and sound

- [Rumble and force feedback](https://padforge.org/docs/embedded/features/force-feedback/), [wheels](https://padforge.org/docs/embedded/features/wheel/) and their [centering](https://padforge.org/docs/embedded/features/wheel-centering/).
- [Adaptive triggers](https://padforge.org/docs/embedded/features/adaptive-triggers/), [impulse triggers](https://padforge.org/docs/embedded/features/impulse-triggers/) and [bass shakers](https://padforge.org/docs/embedded/features/bass-shakers/).
- [Lighting](https://padforge.org/docs/embedded/features/lighting/), also on [keyboards, mice and light strips](https://padforge.org/docs/embedded/features/peripherals/) at the Pi, and [sound on the controller](https://padforge.org/docs/embedded/features/controller-audio/).

#### At the Pi's display

- [Remote Play](https://padforge.org/docs/embedded/features/remote-play/) and [the display's own pages](https://padforge.org/docs/embedded/features/the-display/).
- [Crosshair](https://padforge.org/docs/embedded/features/crosshair/), [magnifier](https://padforge.org/docs/embedded/features/magnifier/), [screen overlay](https://padforge.org/docs/embedded/features/screen-overlay/) and a [touch controller](https://padforge.org/docs/embedded/features/touch-controller/) you build yourself.

#### On your network

- [Remote Link](https://padforge.org/docs/embedded/guides/remote-link/): the Pi's controllers on a PC with PadForge, or a PC's controllers on the Pi.
- [Web Controller](https://padforge.org/docs/embedded/guides/web-controller/): a phone as a controller, in its browser.
- [Head tracking](https://padforge.org/docs/embedded/features/head-tracking/), [game telemetry](https://padforge.org/docs/embedded/features/game-telemetry/), [Twitch chat](https://padforge.org/docs/embedded/features/twitch-chat/) and a [motion server](https://padforge.org/docs/embedded/features/motion-server/) for emulators.

#### Devices

- [Supported devices](https://padforge.org/docs/embedded/devices/supported/), [Wii controllers](https://padforge.org/docs/embedded/devices/wii-controllers/), the [DualShock 3](https://padforge.org/docs/embedded/devices/dualshock-3/) and the [SpaceMouse](https://padforge.org/docs/embedded/devices/spacemouse/).
- [Analog keyboards](https://padforge.org/docs/embedded/features/analog-keyboards/), [MIDI input](https://padforge.org/docs/embedded/features/midi-input/), [NFC tags](https://padforge.org/docs/embedded/features/nfc-tags/) and [voice macros](https://padforge.org/docs/embedded/features/voice-macros/).

The [technical reference](https://padforge.org/docs/embedded/reference/) says how each part works inside.

</details>

---

## What you need

<a href="https://padforge.org/docs/embedded/devices/raspberry-pi/"><img src="screenshots/boards.jpg" alt="Five computers PadForge Embedded runs on: a Raspberry Pi 4 Model B, a Raspberry Pi 500, a Raspberry Pi 400 in front, a Raspberry Pi 500+ and a Raspberry Pi 5." width="100%"></a>

- A Raspberry Pi 4 Model B, 400, 5, 500 or 500+ with 2 GB of memory or more. One card is made for all of them. Development and tests run on the 400.
- A microSD card of 16 GB or more.
- A USB-C cable that carries data, and a USB-C port on the PC. The Pi takes its power from it too.
- For more than two controllers on cables, or more than one at a 5, 500 or 500+, a USB hub with its own power supply.
- For Remote Play, PadForge 7 on the PC. For a display, an HDMI cable with a micro HDMI plug at the Pi's end.
- For a display at a 5, 500 or 500+, a graphics card in the PC that encodes HEVC: NVIDIA from the GTX 900 series on, AMD from the RX 400 series on, Intel from the sixth Core generation on. These three boards decode HEVC alone.

## Known limits

- It is made for PCs. The Xbox consoles and the PlayStation 4 and 5 accept only controllers with a licensed chip.
- Drawing over a game on the PC's own screen, loading a profile with its game, hiding a controller from games and VR hands need [PadForge on the PC](https://padforge.org/docs/embedded/guides/from-windows/).
- The Pi's Wi-Fi chip can stop answering under heavy use. The controllers keep working. Switch the Pi off and on, or wait: it restarts by itself when nobody has touched a controller for 15 minutes.
- The setup network has no password, so somebody nearby could read what you type there. If that worries you, give Raspberry Pi Imager your Wi-Fi.

> [!IMPORTANT]
> **Something not working? Tell us. New issues and discussions are open from January 18, 2027.** Open **Settings** on the Pi's page, press **Save a Snapshot…** on the **Diagnostics** card and attach the file. It shows what PadForge, the Pi and your devices did.

---

## Get started

<p align="center">
  <img src="screenshots/step-cable.jpg" alt="A USB-C cable going into the power port of a Raspberry Pi 400" width="32%">
  <img src="screenshots/step-controller.jpg" alt="A DualSense on a cable in one of the Pi's USB ports" width="32%">
  <img src="screenshots/step-play.jpg" alt="An Xbox controller in front of a laptop with the racing game" width="32%">
</p>

1. Install [Raspberry Pi Imager](https://www.raspberrypi.com/software/) 2.0.11 or newer. Download `padforge-embedded.rpi-imager-manifest` from the [latest release](https://github.com/hifihedgehog/PadForge-Embedded/releases/latest) and open it.
2. In Imager, pick your board, **PadForge Embedded** and your card. Fill in your Wi-Fi on the way if you like, and press **Write**.
3. Put the card in the Pi and run the cable from its USB-C port to the PC. The first start takes a minute or two.
4. If you gave Imager no Wi-Fi, join the network `PadForge-Setup-` and its four digits with your phone. The page **Set Up Wi-Fi** opens. Write down the access code at its top, pick your network and press **Connect**. The page then shows the address of PadForge's page.
5. Plug in a controller and open that address. PadForge asks **What should games see?** Click **Xbox**, **PlayStation** or **Keyboard + Mouse**, and play.

If the address does not open, look for the Pi in your router's list of devices. [The same steps with pictures](https://padforge.org/docs/embedded/start/) · [Troubleshooting](https://padforge.org/docs/embedded/troubleshooting/) · [Questions and answers](https://padforge.org/docs/embedded/faq/)

**Settings** finds new versions and installs them, and your setup stays. It can also follow the [development builds](https://github.com/hifihedgehog/PadForge-Embedded/releases/tag/latest-v7-dev), which GitHub makes from every change to the branch `v7-dev`.

---

## For school and home

<a href="https://padforge.org/embedded/education/"><img src="screenshots/lessons.jpg" alt="A game controller cut out of cardboard, with pads of foil for buttons. Wires lead from it to a Raspberry Pi, and the pad named A glows." width="100%"></a>

Two pieces of foil, two wires and eleven lines of Python make a button, and the PC takes them for a game controller. [Twelve free lessons and two projects](https://padforge.org/embedded/education/) go on from there, from grade 6 to the first years of college. Students put a thumbstick on a breadboard, write what a USB controller tells a PC byte by byte, and build an arcade panel for two players.

Each lesson has a plan, slides, a student sheet, a quiz, the answers and a guide for a family at home. Most have a lab that runs in the browser, so a class can begin without a Raspberry Pi. Nobody needs an account.

[The lessons](https://padforge.org/embedded/education/) · [PadForge Embedded in a classroom](https://padforge.org/docs/embedded/guides/classroom/) · [Lessons in math, science and more](https://padforge.org/education/)

---

## Your own Raspberry Pi OS or Debian

PadForge Embedded also installs on the 64-bit Raspberry Pi OS based on Debian 13 (trixie), and on Debian 13 itself. The installer changes the USB-C port, the text login on the display and more, and there is no uninstaller. [Read what it changes](https://padforge.org/docs/embedded/start/installation/#raspberry-pi-os-or-debian) before you run it.

## Build from source

[BUILDING.md](BUILDING.md) has the sources and the commands. The program compiles PadForge's own source together with what is here: the page, the bridge to the USB port, the pages of the Pi's display, and the layer that stands in for Windows.

## License

PadForge Embedded is under [CC BY-NC-SA 4.0](LICENSE), as PadForge is, and some of its parts are under licenses of their own. [NOTICES](tools/box-install/NOTICES) and the page's own notices name them and the projects they come from.

PadForge&trade; is a trademark of its developer, hifihedgehog. A U.S. trademark application is pending. The license covers the code and content and does not cover the PadForge name or logo. A modified version distributed to others must use a different name, and it may say it is based on PadForge.

<sub>Raspberry Pi is a trademark of Raspberry Pi Ltd.</sub>
