#!/bin/sh
# Builds the box's image with Raspberry Pi's image builder, rpi-image-gen,
# on a Raspberry Pi OS or Debian 13 arm64 machine that has the builder's
# dependencies (its install_deps.sh).
#
#   build.sh PAYLOAD [WORK_DIR]
#
# PAYLOAD is the archive payload.sh makes. WORK_DIR, ~/box-image-work by
# default, holds the build and the image. RPI_IMAGE_GEN names the builder's
# checkout, ~/rpi-image-gen by default.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
[ $# -ge 1 ] || { echo "usage: build.sh PAYLOAD [WORK_DIR]"; exit 2; }
payload=$(realpath -e "$1")
work=${2:-$HOME/box-image-work}
ig=${RPI_IMAGE_GEN:-$HOME/rpi-image-gen}/rpi-image-gen
# The builder looks for mkdosfs and fdisk, which Debian keeps in /usr/sbin,
# outside an ordinary user's path.
PATH=$PATH:/usr/sbin:/sbin
export PATH
mkdir -p "$work"
exec "$ig" build -S "$here" -c pi4.yaml -B "$work" -- IGconf_box_payload="$payload" IGconf_sbom_enable=n
