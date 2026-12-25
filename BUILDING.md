# Building PadForge Embedded

The program is compiled with .NET. The native libraries and the image are built on Linux. GitHub runs the commands below for every push to `v7-dev`, on machines of its own (`.github/workflows/build.yml`), and puts what they make under the tag [latest-v7-dev](https://github.com/hifihedgehog/PadForge-Embedded/releases/tag/latest-v7-dev).

The build reads and writes three folders beside this one:

- `sources/`: clones of the projects it is built from. `SOURCES` names another place.
- `inputs/`: the native libraries, the speech model and the controller art. `INPUTS` names another place.
- `work/`: what the build writes. `CORE` names another place.

Run every command from the root of this repository.

## Tools

The program needs git, bash, Python 3 and the .NET SDK that `global.json` names. It builds on Windows, in Git Bash, as well as on Linux. An SDK of another release may bring another .NET 10 runtime, and the program's HTTP listener is compiled from the source of the runtime it ships with.

The native libraries need Debian 13 on an x64 machine with these packages:

    sudo apt install git make cmake automake autoconf libtool python3-brotli \
        gcc-aarch64-linux-gnu g++-aarch64-linux-gnu gfortran-aarch64-linux-gnu

The image needs the packages that rpi-image-gen's own `install_deps.sh` installs, and these:

    sudo apt install debhelper dpkg-dev zstd

On an x64 machine it also needs `qemu-user-binfmt`, which runs the Pi's programs there.

## Sources

    bash tools/sources.sh

This clones the projects the build reads, each at the one commit it is built from. The list is in the script, and the commit of PadForge itself in `tools/box/padforge.source`. With the word `program`, `inputs` or `image` it takes only what that step reads. A clone you have already can stand in `sources/` under the name the script gives it, as long as it holds the commit.

NuGet's packages come from nuget.org as the project files name them.

## Files made beforehand

    bash tools/inputs.sh

This makes four things in `inputs/`, each with its SHA-256 beside it:

- SDL, from PadForge's fork of it (`tools/box-install/sdl-build.sh`).
- The decoders of AAC, M4A and WMA sound files, from FFmpeg (`tools/libboxsound`).
- The speech recognizer, and PadForge's English model packed (`tools/libvosk`).
- The controller art: PadForge's 2D pictures as they are, and its 3D models packed for the browser (`tools/box/pack3d.py`).

The speech recognizer takes the longest, five minutes on 32 cores and half an hour on GitHub's machine. Run again, the script makes only what has changed.

## The program

    bash tools/box/build.sh
    UPDATEFEED=https://api.github.com/repos/OWNER/NAME bash tools/box-install/payload.sh ../out

`build.sh` puts PadForge's source in `work/pf`, at the commit that `tools/box/padforge.source` names, and stops when the files are not the ones named there. It then compiles PadForge's engine and HIDMaestro's core for plain .NET. `payload.sh` compiles the program for arm64 and packs it with the page, the art, the libraries, the installer and the notices as `padforge-embedded-COMMIT-arm64.tar.gz`. Its file `VERSIONS` names what went in. `UPDATEFEED` is the address where an installed box looks for updates, the base of a repository's releases in GitHub's API. A package made without it gives a box none. It refuses to run while `tools/` has changes that are not committed. `install.sh` compiles `tools/libboxscreen`, which shows a picture on the Pi's HDMI port, on the Pi itself, so nothing has to be made beforehand for it. One commit built in two folders of one machine gave the same files, byte for byte. Built on Windows and on Linux it gave the same texts, and files that differ in their line ends and in how the art is packed.

## The image and the release

On Debian or Ubuntu, with this repository on a Linux file system, as an ordinary user:

    RPI_IMAGE_GEN=$PWD/../sources/rpi-image-gen RPI_PRESEED=$PWD/../sources/rpi-preseed \
        bash tools/box-image/release.sh ../out/padforge-embedded-COMMIT-arm64.tar.gz \
        ../sources ../work-image ../release

`release.sh` builds the image, compresses it, writes its manifest for Raspberry Pi Imager, and puts the program and `SHA256SUMS` beside it. It also gathers the source that licenses ask for: FFmpeg's, SteamKit2's, and that of every package in the image, which is more than 2 GB from Debian's and Raspberry Pi's archives. The image takes the update address from the package. `REPO` names the repository that holds the release, hifihedgehog/PadForge-Embedded unless you give another, and `release.sh` refuses a package with another address.

`tools/box-image/build.sh` makes the image alone. It takes the update address from the package too, and an image from a package without one looks for no updates.

## Versions

The version is in `tools/box/model/SharedVersion.cs`. A build's number is the count of the commits it was built from, so it takes a clone with the whole history.

A release has the tag `v7.0.0` and is made from a development build. `main` takes the commit of that build, and the workflow Release (`.github/workflows/release.yml`), started by hand on `main`, fills a draft with the build's files and the source of the image's packages. So the image of a release is byte for byte the one that was tried before. Publishing the draft sets the tag.

A development build goes under the tag `latest-v7-dev` with the title `PadForge rN@COMMIT`, which is how the program's update check reads it. Every build also stays in the release [archive-v7-dev](https://github.com/hifihedgehog/PadForge-Embedded/releases/tag/archive-v7-dev). Its file `padforge-embedded-rN-COMMIT-sources.txt` names the release with the source of the packages in its image, which builds with the same packages share.
