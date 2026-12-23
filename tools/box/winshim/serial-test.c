/* serial-test.c checks winshim.c's serial ports: the calls PadForge makes to
   list the PC's COM ports (SerialControllers.cs 176-250), and those it makes
   on an open one (FlydigiScreenSender.cs SerialOtaLink, OwnLightingChannels.cs
   OpenSerial). It builds winshim.c into itself, over a sysfs tree of its own
   making and pseudo terminals in place of the ports, so it runs anywhere and
   needs no device:

     gcc -O2 -Wall -o serial-test serial-test.c -lpthread
     ./serial-test

   It prints each check's name and result, and exits 0 when every check
   passes. */
#define SYS_CLASS_TTY "serial-test.d/sys/class/tty"
#define DEV_FOLDER "serial-test.d/dev"
#include "winshim.c"

#include <stdarg.h>

static int checks, failures;

static void check(int ok, const char *format, ...)
{
    va_list a;
    va_start(a, format);
    checks++;
    failures += !ok;
    printf("%s ", ok ? "pass" : "FAIL");
    vprintf(format, a);
    printf("\n");
    va_end(a);
}

static void put(const char *path, const char *text)
{
    char command[600];
    snprintf(command, sizeof command, "mkdir -p \"$(dirname '%s')\"", path);
    if (system(command) != 0)
        return;
    FILE *f = fopen(path, "w");
    if (f) {
        fprintf(f, "%s\n", text);
        fclose(f);
    }
}

#define ROOT "serial-test.d/sys/"
#define HOST ROOT "devices/platform/hc/"

static void usb(const char *at, const char *vid, const char *pid, const char *class, const char *sub,
                const char *protocol, const char *interfaces, const char *serial, const char *product)
{
    static const char *names[] = { "idVendor", "idProduct", "bDeviceClass", "bDeviceSubClass", "bDeviceProtocol",
                                   "bNumInterfaces", "serial", "product" };
    const char *values[] = { vid, pid, class, sub, protocol, interfaces, serial, product };
    char path[300];
    for (int i = 0; i < 8; i++) {
        if (!values[i])
            continue;
        snprintf(path, sizeof path, "%s/%s", at, names[i]);
        put(path, values[i]);
    }
    snprintf(path, sizeof path, "%s/bNumConfigurations", at);
    put(path, "1");
    const char *dash = strrchr(at, '-');
    snprintf(path, sizeof path, "%s/devpath", at);
    put(path, dash + 1);
}

static void tty(const char *node, const char *device)
{
    char path[300], target[400], cwd[200];
    snprintf(path, sizeof path, ROOT "class/tty/%s/dev", node);
    put(path, "0:0");
    if (!device || !getcwd(cwd, sizeof cwd))
        return;
    snprintf(path, sizeof path, ROOT "class/tty/%s/device", node);
    snprintf(target, sizeof target, "%.180s/%.200s", cwd, device);
    if (symlink(target, path) != 0)
        perror(path);
}

/* A pseudo terminal in place of a port's node. Returns its master. */
static int terminal(const char *node)
{
    char path[300];
    int master = posix_openpt(O_RDWR | O_NOCTTY | O_NONBLOCK);
    grantpt(master);
    unlockpt(master);
    snprintf(path, sizeof path, DEV_FOLDER "/%s", node);
    if (symlink(ptsname(master), path) != 0)
        perror(path);
    return master;
}

static const GUID com_ports = { 0x86E0D1E0, 0x8089, 0x11D0, { 0x9C, 0xE4, 0x08, 0x00, 0x3E, 0x30, 0x1F, 0x73 } };

struct found
{
    char com[32], id[256], friendly[256];
};

static void plain(char *to, const WCHAR *from, size_t size)
{
    size_t i = 0;
    for (; from[i] && i < size - 1; i++)
        to[i] = (char)from[i];
    to[i] = 0;
}

/* The list as SerialControllers.ListComPorts reads it. */
static int list(struct found *f, int max)
{
    static const WCHAR port_name[] = { 'P', 'o', 'r', 't', 'N', 'a', 'm', 'e', 0 };
    int n = 0;
    HANDLE set = SetupDiGetClassDevsW(&com_ports, NULL, NULL, 0x12);
    SP_DEVINFO_DATA d = { .cbSize = sizeof d };
    for (DWORD i = 0; n < max && SetupDiEnumDeviceInfo(set, i, &d); i++) {
        WCHAR text[512];
        DWORD type = 0, size = 64, need = 0;
        HANDLE key = SetupDiOpenDevRegKey(set, &d, 1, 0, 1, 0x20019);
        if (RegQueryValueExW(key, port_name, NULL, &type, (uint8_t *)text, &size) == 0 && type == 1)
            plain(f[n].com, text, sizeof f[n].com);
        RegCloseKey(key);
        if (SetupDiGetDeviceInstanceIdW(set, &d, text, 512, &need))
            plain(f[n].id, text, sizeof f[n].id);
        SetupDiGetDeviceRegistryPropertyW(set, &d, 0x0C, &type, NULL, 0, &need);
        if (need <= sizeof text && SetupDiGetDeviceRegistryPropertyW(set, &d, 0x0C, &type, (uint8_t *)text, need, &need))
            plain(f[n].friendly, text, sizeof f[n].friendly);
        n++;
    }
    check(errno == ERROR_NO_MORE_ITEMS, "the list ends with ERROR_NO_MORE_ITEMS");
    check(SetupDiDestroyDeviceInfoList(set) == 1, "the set closes");
    check(SetupDiDestroyDeviceInfoList(set) == 0, "a closed set does not close again");
    return n;
}

static struct found *with(struct found *f, int n, const char *text)
{
    for (int i = 0; i < n; i++)
        if (strstr(f[i].id, text))
            return &f[i];
    static struct found none;
    return &none;
}

static HANDLE open_com(const char *com)
{
    WCHAR name[40];
    char text[40];
    int i = 0;
    snprintf(text, sizeof text, "\\\\.\\%s", com);
    for (; text[i]; i++)
        name[i] = (WCHAR)text[i];
    name[i] = 0;
    return CreateFileW(name, 0xC0000000u, 0, NULL, 3, 0, NULL);
}

#define BAD ((HANDLE)(intptr_t)-1)

/* Pulls a port out a tenth of a second from now, by closing its master. */
static void *pull(void *master)
{
    usleep(100000);
    close((int)(intptr_t)master);
    return NULL;
}

int main(void)
{
    if (system("rm -rf serial-test.d && mkdir -p serial-test.d/dev") != 0)
        return 2;
    usb(HOST "usb1/1-1", "ffaa", "5555", "ef", "02", "01", "2", "0123456789", "Flydigi Bootloader");
    put(HOST "usb1/1-1/1-1:1.0/bInterfaceNumber", "00");
    tty("ttyACM0", HOST "usb1/1-1/1-1:1.0");
    usb(HOST "usb1/1-2/1-2.3", "0403", "6001", "00", "00", "00", "1", "A5,1", NULL);
    put(HOST "usb1/1-2/1-2.3/1-2.3:1.0/bInterfaceNumber", "00");
    put(HOST "usb1/1-2/1-2.3/1-2.3:1.0/ttyUSB0/port_number", "0");
    tty("ttyUSB0", HOST "usb1/1-2/1-2.3/1-2.3:1.0/ttyUSB0");
    usb(HOST "usb1/1-4", "2341", "8036", "02", "00", "00", "2", "AB 12", "Arduino Leonardo");
    put(HOST "usb1/1-4/1-4:1.0/bInterfaceNumber", "00");
    tty("ttyACM1", HOST "usb1/1-4/1-4:1.0");
    put(ROOT "devices/platform/uart0/driver_name", "uart");
    tty("ttyS0", ROOT "devices/platform/uart0");
    put(ROOT "class/tty/ttyS0/type", "5");
    put(ROOT "devices/platform/uart1/driver_name", "uart");
    tty("ttyS1", ROOT "devices/platform/uart1");
    put(ROOT "class/tty/ttyS1/type", "5");
    put(ROOT "class/tty/ttyS1/iomem_base", "0xFE215040");
    put(ROOT "devices/platform/uart2/driver_name", "uart");
    tty("ttyS2", ROOT "devices/platform/uart2");
    put(ROOT "class/tty/ttyS2/type", "0");
    tty("ttyGS0", NULL);
    tty("tty1", NULL);
    put(ROOT "class/tty/console/active", "tty1 ttyS0");

    struct found f[16] = { 0 }, again[16] = { 0 };
    int n = list(f, 16);
    for (int i = 0; i < n; i++)
        printf("     %s | %s | %s\n", f[i].com, f[i].id, f[i].friendly);
    check(n == 4, "four ports: two ACM, one USB, one UART, and no console, empty UART or gadget (%d)", n);
    struct found *fly = with(f, n, "VID_FFAA&PID_5555"), *ftdi = with(f, n, "VID_0403&PID_6001");
    struct found *leo = with(f, n, "VID_2341&PID_8036"), *uart = with(f, n, "PNP0501");
    check(!strncmp(fly->id, "USB\\VID_FFAA&PID_5555&MI_00\\6&", 30) && strstr(fly->id, "&0&0000"),
          "a composite device's function");
    check(!strncmp(ftdi->id, "USB\\VID_0403&PID_6001\\5&", 24) && strstr(ftdi->id, "&0&3"),
          "a serial number with a comma counts as none, and the socket names the device");
    check(strstr(ftdi->friendly, "USB Serial Device (COM") == ftdi->friendly, "no product name");
    check(!strcmp(leo->id, "USB\\VID_2341&PID_8036\\AB_12"), "device class 02 is no composite device");
    check(strstr(leo->friendly, "Arduino Leonardo (COM") == leo->friendly && strstr(leo->friendly, leo->com),
          "the friendly name ends with the COM name");
    check(!strcmp(uart->id, "ACPI\\PNP0501\\FE215040") && strstr(uart->friendly, "Communications Port (COM"),
          "the board's UART");
    int m = list(again, 16);
    check(m == n && !memcmp(f, again, sizeof f), "a second list is the same");
    for (int i = 0; i < n; i++)
        check(atoi(f[i].com + 3) >= 3 && atoi(f[i].com + 3) <= 256, "%s is in COM3 to COM256", f[i].com);
    check(SetupDiGetClassDevsW(&(GUID){ 1, 2, 3, { 4 } }, NULL, NULL, 0x12) == (HANDLE)&empty_device_set,
          "another class is empty");
    struct box_serial_port b[8];
    uint32_t bn = BoxSerialPorts(b, 8);
    check(bn == 4 && BoxSerialPorts(b, 2) == 2, "BoxSerialPorts gives the same four, and no more than asked");

    /* PadForge's calls into advapi32 reach this library, so a pipe of .NET's
       must not read as one that Administrators own (PipeOwner.cs). */
    void *owner = NULL, *descriptor = NULL;
    check(GetSecurityInfo((HANDLE)(intptr_t)0, 6, 1, &owner, NULL, NULL, NULL, &descriptor) == ERROR_INVALID_HANDLE
              && !owner && !descriptor,
          "a descriptor has no owner");

    /* The port itself, as SerialOtaLink.Open sets it. */
    int master = terminal("ttyACM0");
    HANDLE h = open_com(fly->com);
    check(h != BAD, "%s opens", fly->com);
    check(open_com(fly->com) == BAD && errno == ERROR_ACCESS_DENIED, "a second open is refused with ERROR_ACCESS_DENIED");
    check(CloseHandle(h) && fcntl((int)(intptr_t)h, F_GETFD) < 0, "CloseHandle closes the port");
    check(!CloseHandle(h) && errno == ERROR_INVALID_HANDLE, "and only once");
    h = open_com(fly->com);
    check(h != BAD, "the port opens again after it");
    check(open_com("COM999") == BAD && errno == ERROR_FILE_NOT_FOUND, "a port that is not there");
    check(SetupComm(h, 4096, 4096), "SetupComm");
    DCB dcb = { .length = sizeof dcb };
    check(GetCommState(h, &dcb) && dcb.byte_size == 8, "GetCommState");
    dcb.baud = 921600;
    dcb.byte_size = 8;
    dcb.parity = 0;
    dcb.stop_bits = 0;
    dcb.flags = 1u | (1u << 4) | (1u << 12);
    check(SetCommState(h, &dcb), "SetCommState at 921600 8N1 (%d)", errno);
    DCB back;
    check(GetCommState(h, &back) && back.baud == 921600 && back.byte_size == 8 && !back.parity && !back.stop_bits,
          "it reads back (%u)", back.baud);
    dcb.baud = 1200;
    dcb.byte_size = 7;
    dcb.parity = 2;
    dcb.stop_bits = 2;
    check(SetCommState(h, &dcb) && GetCommState(h, &back) && back.baud == 1200 && back.stop_bits == 2,
          "1200 baud with two stop bits (%u %u %u %u)", back.baud, back.byte_size, back.parity, back.stop_bits);
    dcb.baud = 31250;
    dcb.byte_size = 8;
    dcb.parity = 0;
    dcb.stop_bits = 0;
    check(SetCommState(h, &dcb) && GetCommState(h, &back) && back.baud == 31250, "31250 baud (%u)", back.baud);
    check(EscapeCommFunction(h, 5) && EscapeCommFunction(h, 3), "DTR and RTS up");
    check(!EscapeCommFunction(h, 7) && errno == ERROR_INVALID_PARAMETER, "a function PadForge does not use");

    uint8_t buffer[64];
    DWORD count = 99, reads[5] = { 0xFFFFFFFFu, 0xFFFFFFFFu, 200, 0, 18000 };
    check(SetCommTimeouts(h, reads), "SetCommTimeouts");
    int64_t start = mono_ns();
    BOOL ok = ReadFile(h, buffer, sizeof buffer, &count, NULL);
    int64_t took = (mono_ns() - start) / 1000000;
    check(ok && count == 0 && took >= 195 && took < 300, "a read with nothing ends after its time with 0 bytes (%d ms)",
          (int)took);
    check(write(master, "abc", 3) == 3, "three bytes come in");
    start = mono_ns();
    ok = ReadFile(h, buffer, sizeof buffer, &count, NULL);
    took = (mono_ns() - start) / 1000000;
    check(ok && count == 3 && !memcmp(buffer, "abc", 3) && took < 50, "and the read ends at once with them");
    ok = WriteFile(h, "\x03\x0a\r\n", 4, &count, NULL);
    uint8_t seen[16];
    usleep(20000);
    check(ok && count == 4 && read(master, seen, sizeof seen) == 4 && !memcmp(seen, "\x03\x0a\r\n", 4),
          "a write passes its bytes unchanged");
    DWORD own[5] = { 50, 0, 100, 10, 50 };
    SetCommTimeouts(h, own);
    if (write(master, "xy", 2) != 2)
        return 2;
    start = mono_ns();
    ok = ReadFile(h, buffer, 8, &count, NULL);
    took = (mono_ns() - start) / 1000000;
    check(ok && count == 2 && took >= 45 && took < 95, "the interval ends a read that has bytes (%d ms)", (int)took);
    if (write(master, "stale", 5) != 5)
        return 2;
    usleep(20000);
    DWORD errors = 9, status[3] = { 9, 9, 9 };
    check(ClearCommError(h, &errors, status) && errors == 0 && status[1] == 5, "ClearCommError counts what waits");
    check(PurgeComm(h, 4 | 8) && ClearCommError(h, &errors, status) && status[1] == 0, "PurgeComm drops it");
    close(master);
    usleep(20000);
    check(!ReadFile(h, buffer, 8, &count, NULL) && errno == ERROR_DEVICE_NOT_CONNECTED,
          "a read fails once the port is gone (%d)", errno);
    check(!WriteFile(h, "a", 1, &count, NULL), "so does a write (%d)", errno);
    check(!ClearCommError(h, &errors, NULL), "and ClearCommError (%d)", errno);
    close((int)(intptr_t)h);
    check(!ReadFile(h, buffer, 8, &count, NULL) && errno == ERROR_INVALID_HANDLE, "a closed handle is no port");

    /* A port pulled out while a call waits on it. */
    static uint8_t much[1 << 20];
    DWORD slow[5] = { 0, 0, 5000, 0, 5000 };
    for (int writes = 0; writes < 2; writes++) {
        pthread_t thread;
        unlink(DEV_FOLDER "/ttyACM1");
        master = terminal("ttyACM1");
        h = open_com(leo->com);
        SetCommTimeouts(h, slow);
        if (!writes && write(master, "abc", 3) != 3)
            return 2;
        count = 99;
        start = mono_ns();
        pthread_create(&thread, NULL, pull, (void *)(intptr_t)master);
        ok = writes ? WriteFile(h, much, sizeof much, &count, NULL) : ReadFile(h, buffer, 8, &count, NULL);
        int error = errno;
        took = (mono_ns() - start) / 1000000;
        pthread_join(thread, NULL);
        check(!ok && !count && error == ERROR_DEVICE_NOT_CONNECTED && took >= 90 && took < 1000,
              "a %s that waits ends when the port is pulled out (%d, %d ms)", writes ? "write" : "read", error,
              (int)took);
        close((int)(intptr_t)h);
    }
    if (system("rm -rf serial-test.d") != 0)
        return 2;
    printf("%d checks, %d failed\n", checks, failures);
    return failures != 0;
}
