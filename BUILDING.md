# Building PadForge Embedded

The program is compiled with .NET. The native libraries and the image are built on Debian. Release 7.0.0 was made with the commands below on Windows 11 with Git Bash and, in WSL 2, on Debian 13. Nobody has run them on another machine yet.

The build reads and writes three folders beside this one:

- `sources/`: clones of the projects in the table below. `SOURCES` names another place.
- `inputs/`: the native libraries, the speech model and the controller art. `INPUTS` names another place.
- `work/`: what the build writes. `CORE` names another place.

Run every command from the root of this repository.

## Tools

The program needs git, bash, Python 3 and the .NET SDK 11.0.101. An SDK of another release may bring another .NET 10 runtime, and `payload.sh` stops then, because the program's HTTP listener is compiled from the source of the runtime it ships with.

The native libraries need Debian 13 on an x64 machine with these packages:

    sudo apt install git make cmake automake autoconf libtool python3-brotli \
        gcc-aarch64-linux-gnu g++-aarch64-linux-gnu gfortran-aarch64-linux-gnu

The image needs the packages that rpi-image-gen's own `install_deps.sh` installs, and these:

    sudo apt install debhelper dpkg-dev zstd qemu-user-binfmt

## Sources

| Folder in `sources/` | Repository | Commit |
|---|---|---|
| `PadForge` | https://github.com/hifihedgehog/PadForge | 5571ed113, on the branch v7-dev |
| `HIDMaestro` | https://github.com/hifihedgehog/HIDMaestro | 9866baf60 |
| `SDL-hifihedgehog` | https://github.com/hifihedgehog/SDL | a322fcfced, on the branch feat/hidmaestro-filter |
| `raw-gadget` | https://github.com/xairy/raw-gadget | 8c6de54 |
| `Tmds.DBus` | https://github.com/tmds/Tmds.DBus | the tag rel/0.95.2 |
| `Selawik` | https://github.com/microsoft/Selawik | its default branch |
| `FFmpeg` | https://github.com/FFmpeg/FFmpeg | bfc1195a2b, release 7.1.6 |
| `SteamKit` | https://github.com/SteamRE/SteamKit | 49387aec |
| `SteamTracking-Protobufs` | https://github.com/SteamTracking/Protobufs | 89b77382ed |
| `dotnet-dotnet-v10.0.16` | https://github.com/dotnet/dotnet | the tag v10.0.16 |
| `rpi-image-gen` | https://github.com/raspberrypi/rpi-image-gen | bb0ac52 |
| `rpi-preseed` | https://github.com/raspberrypi/rpi-preseed | 01a35de |
| `vosk-api` | https://github.com/alphacep/vosk-api | f73088da |
| `kaldi-vosk` | https://github.com/alphacep/kaldi | 8b7fecf92b |
| `openfst-vosk` | https://github.com/alphacep/openfst | 18e94e6387 |
| `clapack-vosk` | https://github.com/alphacep/clapack | f4e1647de9 |
| `OpenBLAS` | https://github.com/OpenMathLib/OpenBLAS | 0b678b19dc |

The scripts read each clone at the commit named here, whatever it has checked out. Three are read as they stand: Selawik, rpi-image-gen, which has to be checked out at its commit, and dotnet's. Make that one with these commands, since the whole repository is large:

    git clone --depth 1 --branch v10.0.16 --filter=blob:none --sparse \
        https://github.com/dotnet/dotnet ../sources/dotnet-dotnet-v10.0.16
    git -C ../sources/dotnet-dotnet-v10.0.16 sparse-checkout set \
        src/runtime/src/libraries/System.Net.HttpListener/src \
        src/runtime/src/libraries/Common/src/System/Net

NuGet's packages come from nuget.org as the project files name them.

## Files made beforehand

`inputs/` holds four things, each with its SHA-256 beside it. Three are built on Debian:

    bash tools/box-install/sdl-build.sh ../sources/SDL-hifihedgehog ../work-sdl
    mkdir -p ../inputs/sdl
    cp ../work-sdl/box/* ../inputs/sdl/

    bash tools/libvosk/build-libvosk.sh ../sources ../work-vosk ../inputs/vosk
    python3 -I -B tools/libvosk/pack-model.py \
        ../sources/PadForge/PadForge.App/VoiceModels/vosk-model-small-en-us-0.15.zip ../inputs/vosk

    bash tools/libboxsound/build-libboxsound.sh ../sources/FFmpeg ../work-sound ../inputs/ffmpeg

The fourth is the controller art: PadForge's 2D pictures as they are, and its 3D models packed for the browser. It comes from the PadForge source that `build.sh` puts in `work/pf`, so run `bash tools/box/build.sh` once before it:

    mkdir -p ../inputs/assets/img
    cp -r ../work/pf/PadForge.App/2DModels ../inputs/assets/img/
    python3 -I -B tools/box/pack3d.py ../work/pf/PadForge.App/3DModels ../inputs/assets/models
    (cd ../inputs && find assets -type f | LC_ALL=C sort | xargs -d '\n' sha256sum > assets.sha256)

## The program

    bash tools/box/build.sh
    UPDATEFEED=https://api.github.com/repos/OWNER/NAME bash tools/box-install/payload.sh ../out

`build.sh` puts PadForge's source in `work/pf`: the commit 5571ed113 of its branch v7-dev. It is what these commands make, and `build.sh` stops when the tree they give is another one:

    git clone --shared --no-checkout ../sources/PadForge ../work/pf
    git -C ../work/pf checkout --detach 5571ed1131abf8d0de8ed387af7059a62b4b3575
    git -C ../work/pf write-tree    # 60ff56c304024dbdbf120ac2e27ea7845c75f56a

It then compiles PadForge's engine and HIDMaestro's core for plain .NET. `payload.sh` compiles the program for arm64 and packs it with the page, the art, the libraries, the installer and the notices as `padforge-embedded-COMMIT-arm64.tar.gz`. Its file `VERSIONS` names what went in. `UPDATEFEED` is the address where an installed box looks for updates, the base of a repository's releases in GitHub's API. A package made without it gives a box none. It refuses to run while `tools/` has changes that are not committed. `install.sh` compiles `tools/libboxscreen`, which shows a picture on the Pi's HDMI port, on the Pi itself, so nothing has to be made beforehand for it. One commit built in two folders gave the same files, byte for byte.

## The image and the release

On Debian, with this repository on a Linux file system, as an ordinary user:

    RPI_IMAGE_GEN=../sources/rpi-image-gen RPI_PRESEED=../sources/rpi-preseed \
        bash tools/box-image/release.sh ../out/padforge-embedded-COMMIT-arm64.tar.gz \
        ../sources ../work-image ../release

`release.sh` builds the image, compresses it, writes its manifest for Raspberry Pi Imager, and puts the program and `SHA256SUMS` beside it. It also gathers the source that licenses ask for: FFmpeg's, SteamKit2's, and that of every package in the image, which is 2.3 GB from Debian's and Raspberry Pi's archives. The image takes the update address from the package. `REPO` names the repository that holds the release, hifihedgehog/PadForge-Embedded unless you give another, and `release.sh` refuses a package with another address.

`tools/box-image/build.sh` makes the image alone. Without an address of its own that image looks for no updates.

## Versions

The version is in `tools/box/model/SharedVersion.cs`. A build's number is the count of the commits it was built from, so it takes a clone with the whole history. A release has the tag `v7.0.0`. A development build goes under the tag `latest-v7-dev` with the title `PadForge rN@COMMIT`, which is how the program's update check reads it.
