#!/bin/sh
# Prints the facts about the machine that the first runs on Linux
# rely on and that no other log records. Run from ~/probe as a normal user.
# It prints no network details.
echo "DATE $(date -Is)"
echo "MODEL $(tr -d '\0' < /proc/device-tree/model)"
echo "CORES $(nproc)"
echo "MEMORY $(grep MemTotal /proc/meminfo)"
echo "OS $(. /etc/os-release && echo "$PRETTY_NAME"), kernel $(uname -r) $(uname -m)"
echo "BOOTED $(uptime -s)"
echo "THROTTLED $(vcgencmd get_throttled)"
echo "TEMPERATURE $(vcgencmd measure_temp)"
for p in gcc-14 cmake ninja-build clang-19 libicu76 libudev-dev libusb-1.0-0-dev zlib1g-dev; do
    echo "PACKAGE $(dpkg-query -W -f='${Package} ${Version} ${db:Status-Status}' "$p" 2>&1)"
done
grep -h -E '^(Start-Date|Commandline):' /var/log/apt/history.log | sed 's/^/APT /'
for f in "$HOME/opt/sdl/lib/libSDL3.so.0.5.0" "$HOME/probe/engine/PadForge.Engine.dll" \
         "$HOME/probe/probe-sc/PadForge.Engine.dll" "$HOME/probe/aot/LinuxProbe" \
         "$HOME/probe/aot/LinuxProbe.dbg" "$HOME/probe/aot-rooted/LinuxProbe"; do
    echo "SIZE $(stat -c '%s %n' "$f")"
done
echo "SDL_TREE_FILES $(find "$HOME/src/SDL" -type f | wc -l)"
# Compiler flags of the fork test builds (warnings their CMakeLists make fatal, turned back).
for d in protocols t-ble t-serial-joystick t-community-mappings; do
    echo "TESTFLAGS $d $(grep -E '^CMAKE_C_FLAGS:' "$HOME/build/$d/CMakeCache.txt" | cut -d= -f2-)"
done
ls -l /dev/hidraw* /dev/uinput /dev/input/event* | sed 's/^/NODE /'
ls -l /dev/bus/usb/*/* | sed 's/^/NODE /'
echo "GROUPS $(id -nG)"
# USB device-mode support in the running kernel: built in, or a module file.
grep -E '/(dwc2|libcomposite|usb_f_hid|usb_f_fs|gadgetfs|raw_gadget)\.ko' "/lib/modules/$(uname -r)/modules.builtin" | sed 's/^/BUILTIN /'
find "/lib/modules/$(uname -r)" \( -name 'dwc2.ko*' -o -name 'libcomposite.ko*' -o -name 'usb_f_hid.ko*' \
     -o -name 'usb_f_fs.ko*' -o -name 'gadgetfs.ko*' -o -name 'raw_gadget.ko*' \) | sed 's/^/MODULE /'
grep -E '(CONFIG_USB_RAW_GADGET|CONFIG_USB_GADGETFS|CONFIG_USB_CONFIGFS_F_HID|CONFIG_USB_CONFIGFS_F_FS)[ =]' \
     "/boot/config-$(uname -r)" | sed 's/^/KCONFIG /'
echo "UDC [$(ls /sys/class/udc 2>&1 | tr '\n' ' ')]"
echo "HIDLAYOUT $(./hidlayout | tr '\n' ' ')"
