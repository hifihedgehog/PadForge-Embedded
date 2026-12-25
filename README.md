# PadForge Embedded

*"And we talk of Christ, we rejoice in Christ, we preach of Christ, we prophesy of Christ, and we write according to our prophecies, that our children may know to what source they may look for a remission of their sins."* 2 Nephi 25:26

*Glory, honor, and praise to the Lord Jesus Christ, the source of all truth and salvation, forever and ever.*

*You are warmly invited to visit [ComeUntoChrist.org](https://www.comeuntochrist.org) and learn more about Him and The Church of Jesus Christ of Latter-day Saints.*

---

**PadForge Embedded turns a Raspberry Pi into whatever controller your PC expects.** Plug your controllers into the Pi, or pair them over Bluetooth, and run one USB cable from the Pi to the computer. The computer finds an Xbox, PlayStation or Nintendo controller, a keyboard and mouse, or a MIDI device. You install nothing on the computer for that.

It runs the code of [PadForge](https://github.com/hifihedgehog/PadForge) 7 on the Pi, with its mapping, dead zones, macros, shift layers, gyro, force feedback, lighting and profiles. You set it up on a web page the Pi serves, from a phone or from any browser on your network.

![PadForge's page in a browser. The sidebar has the pages and two PlayStation controllers, and the first controller is open on Mappings with its picture](screenshots/the-page-mappings.jpg)

**Remote Play** brings the screen of a PC that runs PadForge 7 to a display at the Pi or to a browser. The game runs on that PC, and you play it in another room with the controllers on the Pi.

Free. No subscription. No account. No telemetry.

The [guide](https://padforge.org/docs/embedded/) goes through every step and names every device that has been tried.

## What you need

- A Raspberry Pi 4 Model B, 400, 5, 500 or 500+. One card is made for them all. It has run on the 400. The 4 Model B has the same chip, and the other three have a newer one. Nobody has tried any of those four yet.
- A microSD card of 16 GB or more.
- A USB-C cable that carries data.
- A port on the computer that can power the Pi, because power and controllers share that cable. One of the two Raspberry Pi 400 boards it was built on falls below the Pi's voltage limit at times on a laptop's USB-C port. It keeps running, and it runs slower while the voltage is low.
- For more than one controller on a cable at a Raspberry Pi 5 or 500, a USB hub with a power supply of its own. On a computer's port, a 5 and a 500 give all their USB ports together 600 mA, and a DualSense alone may take 500. A 4 and a 400 give 1,200 mA.

Remote Play needs PadForge 7 on the PC. For the picture at the Pi you also need a display with HDMI, and a cable with a micro HDMI plug at the Pi's end. A Raspberry Pi 5 or 500 shows the picture only if the PC's graphics card can make HEVC video.

## Install

1. Install [Raspberry Pi Imager](https://www.raspberrypi.com/software/), 2.0.11 or newer.
2. Download `padforge-embedded.rpi-imager-manifest` from the [latest release](https://github.com/hifihedgehog/PadForge-Embedded/releases/latest) and open it. Imager opens with PadForge Embedded as the system to pick, and downloads it by itself.
3. Pick your board, then PadForge Embedded, then your card, and write it. A Raspberry Pi 400 belongs to **Raspberry Pi 4** there, and a 500 or 500+ to **Raspberry Pi 5**. Imager offers to set the Pi's name, a user name and your Wi-Fi first. You can skip them all.
4. Put the card in the Pi and connect the Pi's USB-C port to the computer.

Do not pick a user name that Linux keeps for itself, such as `daemon`, `users` or `video`. The account is not set up properly then.

A card from Imager with these settings skipped has been set up from a phone. No card has had them filled in by Imager yet.

## First start

The first start takes a few minutes, while the card's file system grows to fill the card. A Raspberry Pi 5 with an older bootloader gets a new one then, and restarts once by itself.

Without a network, the Pi opens a Wi-Fi network of its own, named `PadForge-Setup-` and a number:

1. Join that network with your phone. The setup page opens by itself. If it does not, open `http://10.42.0.1`.
2. Pick your own Wi-Fi network and type its password.
3. The page shows the Pi's address and its access code. Put the phone back on your own network and open the address.

The setup network stays open for as long as the Pi has no network. While no phone is on it, it drops out briefly every three minutes, when the Pi looks for a network it knows. A Pi that knows one also looks with a phone on it, every 15 minutes.

The setup network has no password, so someone nearby could read what you type on it, or set the Pi up before you do. Give Imager your Wi-Fi in step 3 above if that worries you.

With a display on the Pi's HDMI port you need no phone. A controller or a keyboard picks the Wi-Fi there, types its password and links the Pi with your PC. The display cannot pair a Bluetooth controller, so start with one on a cable. Nobody has used these pages on a real display yet.

![The first page on the Pi's display, with two PCs in the list and the rows Pair Another Device, Wi-Fi, Show the Access Code and Settings](screenshots/on-display-first-page.png)

If you gave Imager your Wi-Fi, the Pi joins it when it starts and opens no network of its own. It is made to take a network cable the same way, which has not been tried with a router yet. Open `http://NAME.local` with the name you gave the Pi. A Pi without a name of yours calls itself `padforge-embedded-` and the last four characters of its serial number, and your router's list of devices shows it. The first browser to visit gets the access code.

The access code keeps other people on your network out. A browser that has used it stays signed in, and Settings shows the address with its code for the next one. **New Code** beside it makes another code and signs every other browser out.

A Pi that you carry to another place and switch on there looks for its known networks for two minutes, then opens its setup network again. It does not show the code by itself on the new network. Look it up in Settings before the move, or ask for it there with a controller plugged into the Pi.

If you lose the code, a browser that is still signed in shows it in Settings, and a display at the Pi shows it under **Show the Access Code**. Without either, plug a controller into the Pi and press **Show the Access Code** on the page that asks for the code, or on the setup page. It shows six buttons. Press them on the controller one after the other, and the page gets the code. That has not been tried on a Pi yet. If you turned on SSH in Imager, `sudo cat /var/lib/padforge-embedded/box.json` on the Pi has it after `"Code"`. Without any of these, write the card again. That makes a new code and erases everything you set up.

## What the computer sees

Windows 11 has found each of these at the end of the cable:

| Output | What Windows found |
|---|---|
| Xbox | An Xbox 360 or an Xbox Series controller, in XInput, with rumble |
| PlayStation | A DualSense, with rumble, trigger effects and lights, and with its speaker and microphone |
| Nintendo | A Switch Pro Controller, with rumble |
| Extended | A game controller with the sticks, buttons and force feedback you give it |
| Keyboard + Mouse | A keyboard and a mouse |
| MIDI | A USB MIDI device |

For the keyboard and mouse, Windows loaded its drivers for two models picked from the lists. The plain pair that PadForge takes by itself has not been on a Windows computer yet, and no key press or pointer move has been sent to one. Those have run with the Pi's own Linux in the computer's place, and so has a computer's sound to a DualSense.

What the computer reads about each controller, such as its name and its buttons, comes from the device profiles of [HIDMaestro](https://github.com/hifihedgehog/HIDMaestro), the driver behind PadForge for Windows. You can pick another profile for each one. Only a few of them have been tried on Windows.

What shares one cable depends on the USB speed of each device:

- Nintendo, Extended, Keyboard + Mouse and MIDI go together in any mix, up to seven devices. A keyboard and a mouse count as two. A DualShock 4 goes with these.
- Up to three DualSense controllers go together, and no other kind of controller beside them. The keyboard and the mouse that macros type with fit beside two of them.
- An Xbox controller has the cable to itself.

Two DualSense and two Switch Pro Controllers have each worked together on Windows.

## Your PC's screen

[Link the PC and the Pi](https://padforge.org/docs/embedded/with-padforge-on-a-pc/#remote-link) over Remote Link, and turn on **Enable Remote Play** in PadForge 7 on the PC. Then pick where you watch:

- On a display at the Pi's HDMI port, pick the PC with a controller. Hold **View** and **Menu** for a second to change the quality, the sound or the pointer, or to stop.
- In a browser, open **Extras** and then **Remote Play** on the Pi's page, and press **Watch**. It has a pad for a touchscreen too.

![A PC's picture on the Pi's display, with the menu for the quality, the sound and the pointer at the right](screenshots/remote-play-menu.png)

The first time, somebody at the PC has to press **Allow**. With **Let It Control This PC Too** checked there, you can also touch, click and type on the PC, at the Pi's display and in the browser. PadForge on the PC then makes an Xbox 360 controller for each of the Pi's controllers by itself, unless a computer or a console has them over the Pi's USB cable.

![A magnifier, a crosshair and the name of a shift layer that the Pi has drawn over a PC's picture](screenshots/on-screen-magnifier.png)

On its own display the Pi draws PadForge's overlays, crosshairs, magnifier and Screen Overlays over that picture, and the Touch Controller and the Touchpad Overlay on a touch screen. Each has its page under **Extras**. On the screen of the computer at the cable, and in a browser, the Pi draws none of them.

The picture is 1920x1080 at most on the Pi's display. A display with 60 or 75 Hz can get a picture for each refresh, and a faster one gets half of its rate or less. The PC sends HEVC video if its graphics card can make it, and H.264 video if it cannot. A Raspberry Pi 4 Model B and a 400 show both. A 5 and a 500 have hardware for HEVC alone. In a test with a saved video on a Raspberry Pi 400, half of the pictures in HEVC took 16 milliseconds or less from their arrival to the next refresh of a display with 60 Hz. In H.264 it was 36. The PC, the network and the display each add to that. The PC, the Pi and the browser have to be on the same network.

So far a test program has stood in for PadForge 7 on the PC, and the Pi was made to believe that a display was there. HEVC has run from a saved video alone, and nobody has tried a Raspberry Pi 5. Nobody has watched it on a real display, on a phone or from a PC with PadForge 7, and nobody has used the display's pages on a real display or a real touch screen. The guide has every step: [Remote Play](https://padforge.org/docs/embedded/remote-play/), [the display](https://padforge.org/docs/embedded/on-display/) and [what is drawn on it](https://padforge.org/docs/embedded/on-screen/).

## Known limits

- Beside an Xbox controller there is no room for a keyboard or a mouse, so a macro that types does nothing on the computer while one is connected.
- Windows shows an Xbox controller as untouched after you connect it, until a stick or a button on it changes.
- When one DualSense takes the place of another on the same port, it takes over that one's settings. Check them after you swap.
- No game console has been tried. The Xbox consoles and the PlayStation 4 and 5 check that a controller is licensed, and PadForge Embedded has no answer to that check.
- VR hands for SteamVR need PadForge on the PC, because SteamVR takes a controller only from a driver there.
- The Pi does not read these yet, and PadForge on Windows does: Windows Mixed Reality controllers, and older Bluetooth controllers with a serial link, which are the MOGA in Mode A, the Zeemote JS1, the Chainpus BGP100 and the Phonejoy pads of 2011.
- Typed keys follow a US keyboard until you pick the computer's own layout in Settings, which lists 76. A character the picked layout has no key for is left out. Only the US layout has typed from a Pi so far.
- The Pi's Wi-Fi chip can stop answering under heavy use. It happened twice in our tests. Controllers work on, the page is gone, and only a restart brings the chip back. Switch the Pi off and on, or wait: PadForge restarts the Pi by itself once it has run for half an hour and nobody has touched a controller for 15 minutes, unless a network cable is plugged in. The second time it did, and the page was back 18 minutes after the chip had stopped.
- A phone's browser can be a controller, with the Web Controller. Only browsers on a computer have opened it on a Pi so far.
- Controllers on the Pi can play on a PC that runs PadForge, over Remote Link. Two Pis have been paired this way, and controllers have gone over the link between two copies of PadForge on one Pi. Nobody has linked a Pi with PadForge on a PC yet.
- What PadForge does with the screen and the programs of a PC needs PadForge on that PC. Drawing over a game on the PC's own screen, loading a profile together with its game and hiding a controller from games belong to it.
- More than 360 of PadForge's features have run on a Pi, most of them with a stand-in that sends what the real device is documented to send. An Xbox Series X controller and a DualSense are the real ones that have been on a Pi, so yours may be the first of its kind.
- The page speaks PadForge's 112 languages. The words that only the Pi's page has were translated without a native speaker's check. The pages on the Pi's own display follow the same language. The page with a PC's picture is in English.

Something not working? Tell us from January 18, 2027, when issues open here.

## Updates

The page checks this repository's releases and offers a new version in Settings, on the card's system and on one of your own alike. Your settings, profiles and access code stay, and a page that is open loads itself again. Downloading an update needs the internet. The installer then asks Debian's and Raspberry Pi's package servers too, and goes on without them when every package it needs is there. Settings can also follow the development builds. Every change to the branch `v7-dev` becomes one within the hour, with an image for a new card. The newest is always at [latest-v7-dev](https://github.com/hifihedgehog/PadForge-Embedded/releases/tag/latest-v7-dev).

## Raspberry Pi OS or Debian

The program also installs on a system you already run, if it is Debian 13 (trixie) or the 64-bit Raspberry Pi OS based on it. Older ones do not work. Unpack `padforge-embedded-*-arm64.tar.gz` from the release and run `sudo ./install.sh` in its folder. It asks for a restart when it is done.

It changes the system, and there is no uninstaller:

- The Pi's USB-C port becomes the one that faces the computer.
- A display at the Pi no longer shows a text login. On a Pi without a desktop it shows PadForge's pages, so turn SSH on first.
- Linux's own drivers for PlayStation, Switch and Wii controllers stay off, since PadForge drives those controllers itself.

The [guide](https://padforge.org/docs/embedded/install/#raspberry-pi-os-or-debian) lists the rest. The installer has set up clean Debian systems and the image for the card. It has not run on a Raspberry Pi OS that somebody had been using.

## Build it

[BUILDING.md](BUILDING.md) lists the sources and the commands. The program compiles PadForge's own source together with what is here: the page, the bridge to the USB port, the pages of the Pi's display and the layer that stands in for Windows. Most of the files it takes from PadForge go in whole. From those that need Windows it takes the parts that run on the Pi.

## License

PadForge Embedded is under [CC BY-NC-SA 4.0](LICENSE), as PadForge is, and some of its parts are under licenses of their own. [NOTICES](tools/box-install/NOTICES) and the page's own notices list them.

PadForge&trade; is a trademark of its developer, hifihedgehog. A U.S. trademark application is pending. The license covers the code and content and does not cover the PadForge name or logo. A modified version distributed to others must use a different name, and it may say it is based on PadForge.
