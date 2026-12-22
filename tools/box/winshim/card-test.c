/* Checks the shim's smart card calls against pcsc-lite's service with the
   virtual reader of Debian's vsmartcard-vpcd package and the stand-in tag of
   tools/linux-probe/nfc-card.py, called as PadForge's WinScard.cs declares
   them.

   Build: gcc -O1 -Wall -o card-test card-test.c -lpthread
   Run:   ./card-test ./libwinshim.so "TAG COMMAND" UID
   TAG COMMAND is a shell command that lays the tag on the first reader for
   about two seconds, and UID its number in hex, as in
   ./card-test ./libwinshim.so "python3 nfc-card.py 04A1B2C3D4E5F6 2000" 04A1B2C3D4E5F6 */
#include <dlfcn.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

typedef uint16_t WCHAR;
typedef uint32_t DWORD;

struct state {
    const WCHAR *reader;
    void *user;
    DWORD current, event, atr_size;
    uint8_t atr[36];
};
struct header {
    DWORD protocol, size;
};

static int32_t (*establish)(DWORD, const void *, const void *, intptr_t *);
static int32_t (*release)(intptr_t);
static int32_t (*valid)(intptr_t);
static int32_t (*cancel)(intptr_t);
static int32_t (*list)(intptr_t, const WCHAR *, WCHAR *, DWORD *);
static int32_t (*connect_)(intptr_t, const WCHAR *, DWORD, DWORD, intptr_t *, DWORD *);
static int32_t (*disconnect)(intptr_t, DWORD);
static int32_t (*transmit)(intptr_t, const struct header *, const uint8_t *, DWORD, struct header *, uint8_t *, DWORD *);
static int32_t (*wait_)(intptr_t, DWORD, struct state *, DWORD);

static int failed;

static void check(const char *what, int ok)
{
    printf("%s %s\n", ok ? "ok  " : "FAIL", what);
    if (!ok) failed++;
}

static double now(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return t.tv_sec + t.tv_nsec / 1e9;
}

static void *cancel_later(void *context)
{
    usleep(300 * 1000);
    cancel((intptr_t)context);
    return NULL;
}

static void *lay_tag(void *command)
{
    usleep(300 * 1000);
    if (system(command) != 0) printf("the tag command failed\n");
    return NULL;
}

int main(int argc, char **argv)
{
    static const WCHAR pnp[] = {'\\', '\\', '?', 'P', 'n', 'P', '?', '\\', 'N', 'o', 't', 'i', 'f', 'i', 'c', 'a', 't', 'i', 'o', 'n', 0};
    static const WCHAR none[] = {'N', 'o', ' ', 's', 'u', 'c', 'h', 0};
    static const uint8_t ask[] = {0xFF, 0xCA, 0, 0, 0};
    WCHAR names[512];
    struct state s[2];
    pthread_t t;
    intptr_t c = 0, card = 0;
    DWORD n = 0, protocol = 0;
    int32_t r;
    double at;

    if (argc != 4) return 2;
    void *l = dlopen(argv[1], RTLD_NOW);
    if (l == NULL) { printf("%s\n", dlerror()); return 2; }
    establish = dlsym(l, "SCardEstablishContext");
    release = dlsym(l, "SCardReleaseContext");
    valid = dlsym(l, "SCardIsValidContext");
    cancel = dlsym(l, "SCardCancel");
    list = dlsym(l, "SCardListReadersW");
    connect_ = dlsym(l, "SCardConnectW");
    disconnect = dlsym(l, "SCardDisconnect");
    transmit = dlsym(l, "SCardTransmit");
    wait_ = dlsym(l, "SCardGetStatusChangeW");

    r = establish(2, NULL, NULL, &c);
    printf("establish 0x%08x\n", (unsigned)r);
    check("a context opens", r == 0 && c != 0);
    if (r != 0) return 1;
    check("the context is valid", valid(c) == 0);
    check("another number is not", valid(c + 12345) == (int32_t)0x80100003u);

    r = list(c, NULL, NULL, &n);
    check("the list gives its size with no buffer", r == 0 && n > 2 && n < 512);
    DWORD full = n;
    n = 2;
    r = list(c, NULL, names, &n);
    check("a short buffer is refused with the size", r == (int32_t)0x80100008u && n == full);
    memset(names, 0xFF, sizeof names);
    n = full;
    r = list(c, NULL, names, &n);
    check("the list fills a buffer of that size", r == 0 && n == full && names[n - 1] == 0 && names[n - 2] == 0 && names[n] == 0xFFFF);
    printf("     first reader: ");
    for (DWORD i = 0; names[i]; i++) putchar(names[i]);
    printf(", %u characters in all\n", n);

    r = connect_(c, names, 2, 3, &card, &protocol);
    check("a reader with no card refuses a connect", r == (int32_t)0x8010000Cu && card == 0);
    r = connect_(c, none, 2, 3, &card, &protocol);
    check("an unknown reader is refused", r == (int32_t)0x80100009u);

    /* What PadForge's first wait passes when a reader came just after its
       first list: the notice alone, with no state yet. */
    memset(s, 0, sizeof s);
    s[0].reader = pnp;
    at = now();
    r = wait_(c, 2000, s, 1);
    check("the notice alone answers the first wait at once",
          r == 0 && now() - at < 1 && (s[0].event & 2) != 0 && s[0].event >> 16 != 0);
    s[0].current = s[0].event & ~2u;
    at = now();
    r = wait_(c, 400, s, 1);
    check("passed back, it waits", r == (int32_t)0x8010000Au && now() - at > 0.35 && now() - at < 1);

    memset(s, 0, sizeof s);
    s[0].reader = pnp;
    s[1].reader = names;
    at = now();
    r = wait_(c, 0xFFFFFFFFu, s, 2);
    check("the first wait answers at once", r == 0 && now() - at < 1);
    check("the reader is empty and new to us", (s[1].event & 0x32) == 0x12);
    check("the names are left alone", s[0].reader == pnp && s[1].reader == names);
    s[0].current = s[0].event & ~2u;
    s[1].current = s[1].event & ~2u;

    at = now();
    r = wait_(c, 400, s, 2);
    check("a wait for nothing times out", r == (int32_t)0x8010000Au && now() - at > 0.35 && now() - at < 1);

    pthread_create(&t, NULL, cancel_later, (void *)c);
    at = now();
    r = wait_(c, 0xFFFFFFFFu, s, 2);
    printf("     the canceled wait answered 0x%08x after %.2f s\n", (unsigned)r, now() - at);
    check("a cancel from another thread ends the wait", r == (int32_t)0x80100002u && now() - at < 2);
    pthread_join(t, NULL);

    pthread_create(&t, NULL, lay_tag, argv[2]);
    int events = 0, reads = 0, gone = 0;
    at = now();
    while (now() - at < 8 && !gone) {
        r = wait_(c, 0xFFFFFFFFu, s, 2);
        if (r != 0) { printf("     wait 0x%08x\n", (unsigned)r); break; }
        events++;
        int change = (s[1].event & 2) != 0, present = (s[1].event & 0x20) != 0;
        printf("     %.2f s: state 0x%08x, ATR of %u bytes\n", now() - at, s[1].event, s[1].atr_size);
        s[0].current = s[0].event & ~2u;
        s[1].current = s[1].event & ~2u;
        if (change && present) {
            struct header h = {0, 8};
            uint8_t answer[258];
            char hex[600] = "";
            intptr_t own = 0;
            check("a second context opens", establish(2, NULL, NULL, &own) == 0);
            r = connect_(own, names, 2, 3, &card, &protocol);
            printf("     connect 0x%08x, protocol %u\n", (unsigned)r, protocol);
            check("the card connects", r == 0 && card != 0 && (protocol == 1 || protocol == 2));
            h.protocol = protocol;
            n = sizeof answer;
            r = transmit(card, &h, ask, sizeof ask, NULL, answer, &n);
            for (DWORD i = 0; r == 0 && i < n; i++) sprintf(hex + 2 * i, "%02X", answer[i]);
            printf("     transmit 0x%08x: %s\n", (unsigned)r, hex);
            char want[600];
            snprintf(want, sizeof want, "%s9000", argv[3]);
            check("the tag's number comes back", r == 0 && strcmp(hex, want) == 0);
            check("the card lets go", disconnect(card, 0) == 0);
            check("the second context closes", release(own) == 0);
            reads++;
        }
        if (change && !present && reads) gone = 1;
    }
    pthread_join(t, NULL);
    printf("     %d waits answered\n", events);
    check("one tag laid down was read once", reads == 1);
    check("its leaving was seen", gone);
    check("the wait did not spin", events <= 4);
    check("the context closes", release(c) == 0);
    check("a closed context is not valid", valid(c) == (int32_t)0x80100003u);
    printf("%d failed\n", failed);
    return failed ? 1 : 0;
}
