#!/bin/sh
# Builds the box's image with Raspberry Pi's image builder, rpi-image-gen, on
# Debian or Ubuntu with the builder's dependencies (its install_deps.sh). The
# machine is arm64, or x64 with qemu-user-binfmt.
#
#   build.sh PAYLOAD [WORK_DIR [IGconf_NAME=VALUE ...]]
#
# PAYLOAD is the archive payload.sh makes. WORK_DIR, ~/box-image-work by
# default, holds the build and the image. Settings after WORK_DIR go to the
# builder as they are, for a development build that names its first user
# (IGconf_device_user1=NAME) or its time zone (IGconf_locale_timezone=ZONE).
# RPI_IMAGE_GEN names the builder's checkout, ~/rpi-image-gen by default.
# RPI_PRESEED names a clone of rpi-preseed, ~/rpi-preseed by default, from
# which rpi-preseed-deb.sh builds the package the image carries. That build
# needs dpkg-dev and debhelper.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
[ $# -ge 1 ] || { echo "usage: build.sh PAYLOAD [WORK_DIR [IGconf_NAME=VALUE ...]]"; exit 2; }
payload=$(realpath -e "$1")
work=${2:-$HOME/box-image-work}
shift
if [ $# -ge 1 ]; then shift; fi
for a; do
    case $a in
        IGconf_*=*) ;;
        *)
            echo "build.sh: $a is not an IGconf_NAME=VALUE setting"
            exit 2
            ;;
    esac
done
ig=${RPI_IMAGE_GEN:-$HOME/rpi-image-gen}/rpi-image-gen
# The builder looks for mkdosfs and fdisk, which Debian keeps in /usr/sbin,
# outside an ordinary user's path.
PATH=$PATH:/usr/sbin:/sbin
export PATH
mkdir -p "$work"
preseed=$(sh "$here/rpi-preseed-deb.sh" "${RPI_PRESEED:-$HOME/rpi-preseed}" "$work/rpi-preseed")
exec "$ig" build -S "$here" -c raspberry-pi.yaml -B "$work" -- IGconf_box_payload="$payload" IGconf_box_preseed="$preseed" IGconf_sbom_enable=n "$@"
