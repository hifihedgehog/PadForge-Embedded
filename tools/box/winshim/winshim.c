/* Stand-ins for the Windows calls HIDMaestro.Core makes on its USB/IP device
   path, so its own UsbipEmulatedDevice and HMController run in one process on
   a Raspberry Pi. BoxBridge loads this library for kernel32.dll, advapi32.dll
   and cfgmgr32.dll (WinShim.cs). Any other Windows library stays unresolved,
   so a call outside this set fails loudly instead of doing nothing.

   What each call stands in for, and the HIDMaestro code that makes it:

   Named sections (CreateFileMappingW, OpenFileMappingW, MapViewOfFile,
   UnmapViewOfFile) are zeroed anonymous memory, shared by name inside the
   process, as SharedMemoryIO's sections are shared by name between the SDK
   and the driver. A second create of a name returns the same memory with
   ERROR_ALREADY_EXISTS, as Windows does (SharedMemoryIO.CreateSectionOrOpen).

   Events and waitable timers (CreateEventExW, OpenEventW, SetEvent,
   ResetEvent, CreateWaitableTimerExW, SetWaitableTimer, WaitForSingleObject,
   WaitForMultipleObjects) keep Windows' rules: an auto-reset event or timer
   is reset by the wait it releases, a manual-reset one stays signaled, and
   setting a timer clears its signal. A relative due time is in 100 ns units
   and negative. One mutex and one condition variable on the monotonic clock
   serve every wait, which is enough for the dozen threads one controller has.

   A handle this library did not make is never signaled. DeviceClock waits on
   its timer together with the handle of a .NET AutoResetEvent (DeviceClock.cs
   Loop), which no native call can see, so the clock wakes at its due time and
   sees a Wake one tick late.

   OpenEventW fails for the output doorbell (Global\HIDMaestroOutputEventN).
   HMController's output reader wraps the handle it opens in a .NET wait
   handle (HMController.OutputPoll), which on Linux cannot wait on a handle
   from here. Without the doorbell the reader polls the output ring every
   8 ms, its documented fallback.

   Security descriptors and owner checks (ConvertStringSecurityDescriptor-
   ToSecurityDescriptorW, GetSecurityInfo, IsWellKnownSid,
   ConvertSidToStringSidW) report that every object is owned by
   Administrators: only this process makes objects here. The owner pipe
   (CreateNamedPipeW) is a handle that does nothing, since no driver connects
   to it. The device-tree calls (CM_*) find no device node, as for a device
   Windows has not enumerated yet, which is the case the device code already
   handles (UsbipEmulatedDevice.NodeId returns null).

   Win32 error codes go in errno, which .NET reads as the last P/Invoke error
   for a call declared SetLastError on Unix. */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <errno.h>
#include <pthread.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/syscall.h>
#include <time.h>
#include <unistd.h>

#define EXPORT __attribute__((visibility("default")))

typedef int BOOL;
typedef uint32_t DWORD;
typedef void *HANDLE;
typedef uint16_t WCHAR;

#define ERROR_FILE_NOT_FOUND 2
#define ERROR_INVALID_HANDLE 6
#define ERROR_NOT_ENOUGH_MEMORY 8
#define ERROR_INVALID_PARAMETER 87
#define ERROR_ALREADY_EXISTS 183
#define ERROR_INVALID_ADDRESS 487
#define WAIT_OBJECT_0 0u
#define WAIT_TIMEOUT 0x102u
#define WAIT_FAILED 0xFFFFFFFFu
#define INFINITE 0xFFFFFFFFu
#define MAXIMUM_WAIT_OBJECTS 64
#define CREATE_EVENT_MANUAL_RESET 1u
#define CREATE_EVENT_INITIAL_SET 2u
#define CREATE_WAITABLE_TIMER_MANUAL_RESET 1u
#define CR_SUCCESS 0x00u
#define CR_INVALID_POINTER 0x03u
#define CR_NO_SUCH_DEVNODE 0x0Du
#define CR_BUFFER_SMALL 0x1Au
#define WIN_LOCAL_SYSTEM_SID 22
#define WIN_BUILTIN_ADMINISTRATORS_SID 26
#define FILETIME_UNIX_EPOCH 116444736000000000LL /* 100 ns units from 1601 to 1970 */

enum kind { K_EVENT = 1, K_TIMER, K_SECTION, K_PIPE };

struct object {
    enum kind kind;
    int refs; /* open handles and mapped views */
    char *name;
    struct object *next_named;
    int manual;
    int set;            /* event */
    int armed, fired;   /* timer: fired keeps a manual-reset timer signaled */
    int64_t due_ns, period_ns;
    uint8_t *base;      /* section */
    size_t size;
};

struct handle {
    struct object *obj;
    struct handle *next;
};

struct view {
    uint8_t *addr;
    struct object *obj;
    struct view *next;
};

static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t changed;
static struct object *named;
static struct handle *handles;
static struct view *views;

__attribute__((constructor)) static void start(void)
{
    pthread_condattr_t a;
    pthread_condattr_init(&a);
    pthread_condattr_setclock(&a, CLOCK_MONOTONIC);
    pthread_cond_init(&changed, &a);
    pthread_condattr_destroy(&a);
}

static int64_t mono_ns(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (int64_t)t.tv_sec * 1000000000LL + t.tv_nsec;
}

static int64_t real_ns(void)
{
    struct timespec t;
    clock_gettime(CLOCK_REALTIME, &t);
    return (int64_t)t.tv_sec * 1000000000LL + t.tv_nsec;
}

/* The object names are ASCII. Anything else becomes '?'. */
static char *narrow(const WCHAR *w)
{
    size_t n = 0;
    if (!w)
        return NULL;
    while (w[n])
        n++;
    char *s = malloc(n + 1);
    if (!s)
        return NULL;
    for (size_t i = 0; i < n; i++)
        s[i] = w[i] < 128 ? (char)w[i] : '?';
    s[n] = 0;
    return s;
}

static struct object *find_named(const char *name)
{
    for (struct object *o = named; o; o = o->next_named)
        if (!strcmp(o->name, name))
            return o;
    return NULL;
}

/* Caller holds the lock. */
static HANDLE new_handle(struct object *o)
{
    struct handle *h = calloc(1, sizeof *h);
    if (!h)
        return NULL;
    h->obj = o;
    h->next = handles;
    handles = h;
    o->refs++;
    return h;
}

static struct handle *lookup(HANDLE p)
{
    for (struct handle *h = handles; h; h = h->next)
        if ((HANDLE)h == p)
            return h;
    return NULL;
}

static void release(struct object *o)
{
    if (--o->refs > 0)
        return;
    if (o->name) {
        for (struct object **p = &named; *p; p = &(*p)->next_named)
            if (*p == o) {
                *p = o->next_named;
                break;
            }
        free(o->name);
    }
    if (o->kind == K_SECTION && o->base)
        munmap(o->base, o->size);
    free(o);
}

/* A new object of the kind, named or not, or a new handle to the named one
   that exists. Returns NULL with errno set on failure, and sets errno to
   ERROR_ALREADY_EXISTS or 0 on success. A section's memory in init stays the
   caller's to unmap unless a new object took it. */
static HANDLE create(enum kind kind, const WCHAR *wname, struct object *init)
{
    char *name = narrow(wname);
    if (wname && !name) {
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return NULL;
    }
    pthread_mutex_lock(&lock);
    struct object *o = name ? find_named(name) : NULL;
    if (o) {
        HANDLE h = o->kind == kind ? new_handle(o) : NULL;
        pthread_mutex_unlock(&lock);
        free(name);
        errno = h ? ERROR_ALREADY_EXISTS : o->kind == kind ? ERROR_NOT_ENOUGH_MEMORY : ERROR_INVALID_HANDLE;
        return h;
    }
    o = malloc(sizeof *o);
    if (!o) {
        pthread_mutex_unlock(&lock);
        free(name);
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return NULL;
    }
    *o = *init;
    o->kind = kind;
    o->refs = 0;
    o->name = name;
    o->next_named = NULL;
    HANDLE h = new_handle(o);
    if (!h) {
        pthread_mutex_unlock(&lock);
        free(o);
        free(name);
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return NULL;
    }
    if (name) {
        o->next_named = named;
        named = o;
    }
    pthread_mutex_unlock(&lock);
    errno = 0;
    return h;
}

static HANDLE open_named(enum kind kind, const WCHAR *wname)
{
    char *name = narrow(wname);
    HANDLE h = NULL;
    if (!name) {
        errno = ERROR_FILE_NOT_FOUND;
        return NULL;
    }
    pthread_mutex_lock(&lock);
    struct object *o = find_named(name);
    if (o && o->kind == kind)
        h = new_handle(o);
    pthread_mutex_unlock(&lock);
    free(name);
    errno = h ? 0 : ERROR_FILE_NOT_FOUND;
    return h;
}

/* ---- kernel32: sections ---- */

EXPORT HANDLE CreateFileMappingW(HANDLE file, void *attributes, DWORD protect, DWORD size_high, DWORD size_low,
                                 const WCHAR *name)
{
    (void)file;
    (void)attributes;
    (void)protect;
    struct object init;
    uint64_t size = (uint64_t)size_high << 32 | size_low;
    long page = sysconf(_SC_PAGESIZE);
    memset(&init, 0, sizeof init);
    if (!size) {
        errno = ERROR_INVALID_PARAMETER;
        return NULL;
    }
    /* A name that exists keeps its own memory, so look before mapping. */
    if (name) {
        char *n = narrow(name);
        int exists;
        pthread_mutex_lock(&lock);
        exists = n && find_named(n);
        pthread_mutex_unlock(&lock);
        free(n);
        if (exists)
            return create(K_SECTION, name, &init);
    }
    init.size = (size_t)((size + (uint64_t)page - 1) / (uint64_t)page * (uint64_t)page);
    init.base = mmap(NULL, init.size, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    if (init.base == MAP_FAILED) {
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return NULL;
    }
    HANDLE h = create(K_SECTION, name, &init);
    int err = errno;
    /* Another thread made the name between the look and the create. */
    if (!h || err == ERROR_ALREADY_EXISTS)
        munmap(init.base, init.size);
    errno = err;
    return h;
}

EXPORT HANDLE OpenFileMappingW(DWORD access, BOOL inherit, const WCHAR *name)
{
    (void)access;
    (void)inherit;
    return open_named(K_SECTION, name);
}

EXPORT void *MapViewOfFile(HANDLE section, DWORD access, DWORD offset_high, DWORD offset_low, size_t bytes)
{
    (void)access;
    uint64_t offset = (uint64_t)offset_high << 32 | offset_low;
    pthread_mutex_lock(&lock);
    struct handle *h = lookup(section);
    if (!h || h->obj->kind != K_SECTION) {
        pthread_mutex_unlock(&lock);
        errno = ERROR_INVALID_HANDLE;
        return NULL;
    }
    struct object *o = h->obj;
    if (offset > o->size || bytes > o->size - offset) {
        pthread_mutex_unlock(&lock);
        errno = ERROR_INVALID_PARAMETER;
        return NULL;
    }
    struct view *v = malloc(sizeof *v);
    if (!v) {
        pthread_mutex_unlock(&lock);
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return NULL;
    }
    v->addr = o->base + offset;
    v->obj = o;
    v->next = views;
    views = v;
    o->refs++;
    pthread_mutex_unlock(&lock);
    errno = 0;
    return v->addr;
}

EXPORT BOOL UnmapViewOfFile(void *addr)
{
    pthread_mutex_lock(&lock);
    for (struct view **p = &views; *p; p = &(*p)->next) {
        struct view *v = *p;
        if (v->addr != addr)
            continue;
        *p = v->next;
        release(v->obj);
        free(v);
        pthread_mutex_unlock(&lock);
        errno = 0;
        return 1;
    }
    pthread_mutex_unlock(&lock);
    errno = ERROR_INVALID_ADDRESS;
    return 0;
}

EXPORT BOOL CloseHandle(HANDLE handle)
{
    pthread_mutex_lock(&lock);
    for (struct handle **p = &handles; *p; p = &(*p)->next) {
        struct handle *h = *p;
        if ((HANDLE)h != handle)
            continue;
        *p = h->next;
        release(h->obj);
        free(h);
        /* A wait on the handle ends: it no longer finds it. */
        pthread_cond_broadcast(&changed);
        pthread_mutex_unlock(&lock);
        errno = 0;
        return 1;
    }
    pthread_mutex_unlock(&lock);
    errno = ERROR_INVALID_HANDLE;
    return 0;
}

EXPORT void *LocalFree(void *memory)
{
    free(memory);
    return NULL;
}

/* ---- kernel32: events ---- */

EXPORT HANDLE CreateEventExW(void *attributes, const WCHAR *name, DWORD flags, DWORD access)
{
    (void)attributes;
    (void)access;
    struct object init;
    memset(&init, 0, sizeof init);
    init.manual = (flags & CREATE_EVENT_MANUAL_RESET) != 0;
    init.set = (flags & CREATE_EVENT_INITIAL_SET) != 0;
    return create(K_EVENT, name, &init);
}

EXPORT HANDLE CreateEventW(void *attributes, BOOL manual_reset, BOOL initial_state, const WCHAR *name)
{
    (void)attributes;
    struct object init;
    memset(&init, 0, sizeof init);
    init.manual = manual_reset != 0;
    init.set = initial_state != 0;
    return create(K_EVENT, name, &init);
}

EXPORT HANDLE OpenEventW(DWORD access, BOOL inherit, const WCHAR *name)
{
    (void)access;
    (void)inherit;
    char *n = narrow(name);
    int doorbell = n && strstr(n, "HIDMaestroOutputEvent") != NULL;
    free(n);
    if (doorbell) {
        errno = ERROR_FILE_NOT_FOUND;
        return NULL;
    }
    return open_named(K_EVENT, name);
}

static BOOL event_to(HANDLE handle, int set)
{
    pthread_mutex_lock(&lock);
    struct handle *h = lookup(handle);
    if (!h || h->obj->kind != K_EVENT) {
        pthread_mutex_unlock(&lock);
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    h->obj->set = set;
    if (set)
        pthread_cond_broadcast(&changed);
    pthread_mutex_unlock(&lock);
    errno = 0;
    return 1;
}

EXPORT BOOL SetEvent(HANDLE handle)
{
    return event_to(handle, 1);
}

EXPORT BOOL ResetEvent(HANDLE handle)
{
    return event_to(handle, 0);
}

/* ---- kernel32: waitable timers ---- */

EXPORT HANDLE CreateWaitableTimerExW(void *attributes, const WCHAR *name, DWORD flags, DWORD access)
{
    (void)attributes;
    (void)access;
    struct object init;
    memset(&init, 0, sizeof init);
    init.manual = (flags & CREATE_WAITABLE_TIMER_MANUAL_RESET) != 0;
    return create(K_TIMER, name, &init);
}

EXPORT BOOL SetWaitableTimer(HANDLE timer, const int64_t *due, int32_t period_ms, void *routine, void *argument,
                             BOOL resume)
{
    (void)routine;
    (void)argument;
    (void)resume;
    if (!due || period_ms < 0) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    int64_t now = mono_ns(), at;
    if (*due < 0)
        at = now + -*due * 100; /* relative, in 100 ns units */
    else
        at = now + ((*due - FILETIME_UNIX_EPOCH) * 100 - real_ns()); /* absolute FILETIME */
    pthread_mutex_lock(&lock);
    struct handle *h = lookup(timer);
    if (!h || h->obj->kind != K_TIMER) {
        pthread_mutex_unlock(&lock);
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    struct object *o = h->obj;
    o->armed = 1;
    o->fired = 0;
    o->due_ns = at;
    o->period_ns = (int64_t)period_ms * 1000000LL;
    pthread_cond_broadcast(&changed);
    pthread_mutex_unlock(&lock);
    errno = 0;
    return 1;
}

EXPORT BOOL CancelWaitableTimer(HANDLE timer)
{
    pthread_mutex_lock(&lock);
    struct handle *h = lookup(timer);
    if (!h || h->obj->kind != K_TIMER) {
        pthread_mutex_unlock(&lock);
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    h->obj->armed = 0;
    pthread_mutex_unlock(&lock);
    errno = 0;
    return 1;
}

/* ---- kernel32: waits ---- */

static int signaled(const struct object *o, int64_t now)
{
    if (o->kind == K_EVENT)
        return o->set;
    if (o->kind == K_TIMER)
        return (o->manual && o->fired) || (o->armed && now >= o->due_ns);
    return 0;
}

/* The wait that a signal released takes it: an auto-reset event resets, an
   auto-reset timer runs on to its next period or stops, and a manual-reset
   timer stays signaled until it is set again. A periodic timer's next due
   time stays on its grid, past any periods a late wait missed. */
static void consume(struct object *o, int64_t now)
{
    if (o->kind == K_EVENT) {
        if (!o->manual)
            o->set = 0;
        return;
    }
    if (o->kind != K_TIMER || !o->armed)
        return;
    if (o->manual)
        o->fired = 1;
    if (o->period_ns > 0)
        o->due_ns += ((now - o->due_ns) / o->period_ns + 1) * o->period_ns;
    else
        o->armed = 0;
}

EXPORT DWORD WaitForMultipleObjects(DWORD count, const HANDLE *list, BOOL wait_all, DWORD ms)
{
    struct object *objs[MAXIMUM_WAIT_OBJECTS];
    if (!count || count > MAXIMUM_WAIT_OBJECTS || !list) {
        errno = ERROR_INVALID_PARAMETER;
        return WAIT_FAILED;
    }
    int64_t deadline = ms == INFINITE ? INT64_MAX : mono_ns() + (int64_t)ms * 1000000LL;
    pthread_mutex_lock(&lock);
    for (;;) {
        int64_t now = mono_ns(), wake = deadline;
        DWORD known = 0;
        for (DWORD i = 0; i < count; i++) {
            struct handle *h = lookup(list[i]);
            objs[i] = h ? h->obj : NULL;
            known += h != NULL;
        }
        if (!known) {
            pthread_mutex_unlock(&lock);
            errno = ERROR_INVALID_HANDLE;
            return WAIT_FAILED;
        }
        if (!wait_all) {
            for (DWORD i = 0; i < count; i++)
                if (objs[i] && signaled(objs[i], now)) {
                    consume(objs[i], now);
                    pthread_mutex_unlock(&lock);
                    errno = 0;
                    return WAIT_OBJECT_0 + i;
                }
        } else {
            DWORD ready = 0;
            for (DWORD i = 0; i < count; i++)
                ready += objs[i] && signaled(objs[i], now);
            if (ready == count) {
                for (DWORD i = 0; i < count; i++)
                    consume(objs[i], now);
                pthread_mutex_unlock(&lock);
                errno = 0;
                return WAIT_OBJECT_0;
            }
        }
        if (now >= deadline) {
            pthread_mutex_unlock(&lock);
            errno = 0;
            return WAIT_TIMEOUT;
        }
        for (DWORD i = 0; i < count; i++) {
            const struct object *o = objs[i];
            if (o && o->kind == K_TIMER && o->armed && !(o->manual && o->fired) && o->due_ns < wake)
                wake = o->due_ns;
        }
        if (wake == INT64_MAX) {
            pthread_cond_wait(&changed, &lock);
        } else {
            struct timespec until = { (time_t)(wake / 1000000000LL), (long)(wake % 1000000000LL) };
            pthread_cond_timedwait(&changed, &lock, &until);
        }
    }
}

EXPORT DWORD WaitForSingleObject(HANDLE handle, DWORD ms)
{
    return WaitForMultipleObjects(1, &handle, 0, ms);
}

/* ---- kernel32: the rest ---- */

EXPORT HANDLE CreateNamedPipeW(const WCHAR *name, DWORD open_mode, DWORD pipe_mode, DWORD max_instances,
                               DWORD out_buffer, DWORD in_buffer, DWORD timeout, void *attributes)
{
    (void)name;
    (void)open_mode;
    (void)pipe_mode;
    (void)max_instances;
    (void)out_buffer;
    (void)in_buffer;
    (void)timeout;
    (void)attributes;
    struct object init;
    memset(&init, 0, sizeof init);
    return create(K_PIPE, NULL, &init);
}

EXPORT DWORD GetCurrentThreadId(void)
{
    return (DWORD)syscall(SYS_gettid);
}

/* ---- advapi32 ---- */

/* An SID with the shape of S-1-5-32-544 (BUILTIN\Administrators). */
static const uint8_t admins[16] = { 1, 2, 0, 0, 0, 0, 0, 5, 32, 0, 0, 0, 0x20, 2, 0, 0 };

EXPORT BOOL ConvertStringSecurityDescriptorToSecurityDescriptorW(const WCHAR *text, DWORD revision, void **descriptor,
                                                                 DWORD *size)
{
    (void)text;
    (void)revision;
    if (!descriptor) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    *descriptor = calloc(1, 64);
    if (!*descriptor) {
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return 0;
    }
    if (size)
        *size = 64;
    errno = 0;
    return 1;
}

EXPORT DWORD GetSecurityInfo(HANDLE handle, int type, DWORD info, void **owner, void **group, void **dacl, void **sacl,
                             void **descriptor)
{
    (void)handle;
    (void)type;
    (void)info;
    static uint8_t acl[8] = { 2, 0, 8, 0, 0, 0, 0, 0 }; /* an empty ACL, revision 2 */
    if (owner)
        *owner = (void *)admins;
    if (group)
        *group = (void *)admins;
    if (dacl)
        *dacl = acl;
    if (sacl)
        *sacl = NULL;
    if (descriptor)
        *descriptor = calloc(1, 64);
    return 0;
}

EXPORT BOOL IsWellKnownSid(const void *sid, int type)
{
    (void)sid;
    return type == WIN_BUILTIN_ADMINISTRATORS_SID || type == WIN_LOCAL_SYSTEM_SID;
}

EXPORT BOOL ConvertSidToStringSidW(const void *sid, WCHAR **text)
{
    static const char s[] = "S-1-5-32-544";
    (void)sid;
    if (!text) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    *text = malloc(sizeof s * sizeof(WCHAR));
    if (!*text) {
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return 0;
    }
    for (size_t i = 0; i < sizeof s; i++)
        (*text)[i] = (WCHAR)s[i];
    errno = 0;
    return 1;
}

/* ---- cfgmgr32: no device node exists ---- */

EXPORT DWORD CM_Locate_DevNodeW(DWORD *node, const WCHAR *id, DWORD flags)
{
    (void)id;
    (void)flags;
    if (node)
        *node = 0;
    return CR_NO_SUCH_DEVNODE;
}

EXPORT DWORD CM_Get_Child(DWORD *child, DWORD node, DWORD flags)
{
    (void)node;
    (void)flags;
    if (child)
        *child = 0;
    return CR_NO_SUCH_DEVNODE;
}

EXPORT DWORD CM_Get_Sibling(DWORD *sibling, DWORD node, DWORD flags)
{
    (void)node;
    (void)flags;
    if (sibling)
        *sibling = 0;
    return CR_NO_SUCH_DEVNODE;
}

/* A device's interface list: no device node exists, so the list for a
   device id finds none (CR_NO_SUCH_DEVNODE, as CM_Locate_DevNodeW answers),
   and the list of a class's present interfaces is empty, a lone terminating
   null. The values are ReactOS's cfgmgr32.h (psdk 842-872), and its client
   checks the pointer and zeroes the length before it asks (setupapi/cfgmgr.c
   4671-4689). PadForge's callers read any answer but CR_SUCCESS with a length
   over 1 as no interface (HidHideController.cs 659-660, 2539-2541 and
   2571-2573). HidHide's lookup at a virtual pad's Disconnect reaches it. */
EXPORT DWORD CM_Get_Device_Interface_List_SizeW(DWORD *len, const void *cls, const WCHAR *id, DWORD flags)
{
    (void)cls;
    (void)flags;
    if (!len)
        return CR_INVALID_POINTER;
    *len = 0;
    if (id && id[0])
        return CR_NO_SUCH_DEVNODE;
    *len = 1;
    return CR_SUCCESS;
}

EXPORT DWORD CM_Get_Device_Interface_ListW(const void *cls, const WCHAR *id, WCHAR *buffer, DWORD len, DWORD flags)
{
    (void)cls;
    (void)flags;
    if (!buffer)
        return CR_INVALID_POINTER;
    if (id && id[0])
        return CR_NO_SUCH_DEVNODE;
    if (len < 1)
        return CR_BUFFER_SMALL;
    buffer[0] = 0;
    return CR_SUCCESS;
}

/* The poll loop's clock and timer, for PadForge's InputManager
   (InputManager.cs 2306-2325 and 2755-2770). SetWaitableTimerEx arms the timer
   as SetWaitableTimer does. The loop passes no wake context and a tolerable
   delay of 0 (line 2763): the box never sleeps, so there is no PC to wake,
   and a delay of 0 asks Windows to coalesce nothing. */
EXPORT BOOL SetWaitableTimerEx(HANDLE timer, const int64_t *due, int32_t period_ms, void *routine, void *argument,
                               void *wake_context, DWORD tolerable_delay)
{
    (void)wake_context;
    (void)tolerable_delay;
    return SetWaitableTimer(timer, due, period_ms, routine, argument, 0);
}

/* timeBeginPeriod and timeEndPeriod ask Windows for a finer system clock, which
   otherwise ticks every 15.6 ms. Linux wakes a sleeping thread at its due
   time with no such request, so both succeed and change nothing
   (TIMERR_NOERROR). */
EXPORT uint32_t timeBeginPeriod(uint32_t period_ms)
{
    (void)period_ms;
    return 0;
}

EXPORT uint32_t timeEndPeriod(uint32_t period_ms)
{
    (void)period_ms;
    return 0;
}

/* SetThreadExecutionState keeps a Windows PC awake or lets it sleep again.
   PadForge calls it with ES_CONTINUOUS alone, so the PC may sleep after SDL's
   video start, and ignores what it returns (InputManager.cs 1294-1297 and
   2656-2660). The box has no Windows power manager and does not sleep, so
   the call keeps the thread's flags and changes nothing else. It returns the
   flags the thread had before, ES_CONTINUOUS until a call sets others. */
EXPORT DWORD SetThreadExecutionState(DWORD flags)
{
    static __thread DWORD state = 0x80000000u;
    DWORD before = state;
    state = flags;
    return before;
}

/* Files and devices, for PadForge's HidHideController (HidHideController.cs
   427, 781, 878, 2589 and 2608). The box has no Windows file or device
   namespace, so every open fails with ERROR_FILE_NOT_FOUND, the answer
   HidHideController gives for a PC with no HidHide, whose control device is
   not there (lines 419-423). */
EXPORT HANDLE CreateFileW(const WCHAR *name, DWORD access, DWORD share, void *security, DWORD disposition,
                          DWORD flags, HANDLE template_file)
{
    (void)name;
    (void)access;
    (void)share;
    (void)security;
    (void)disposition;
    (void)flags;
    (void)template_file;
    errno = ERROR_FILE_NOT_FOUND;
    return (HANDLE)(intptr_t)-1;
}

/* The device tree as setupapi and hid.dll read it, for PadForge's device
   watchers (Ds3DirectService.FindInterfacePath, PsMoveDirectService.FindUsbHid
   and the others that look for a Windows device interface). The box has no
   Windows device tree: SetupDiGetClassDevsW returns a device set with nothing
   in it, and both enumerations end at once with ERROR_NO_MORE_ITEMS, as
   Windows answers when no device of the class is present. Every set is the
   same empty set, so destroying one frees nothing. HidD_GetHidGuid answers
   the HID interface class, 4d1e55b2-f16f-11cf-88cb-001111000030
   (HIDMaestro DeviceManager.cs 396). */
#define ERROR_NO_MORE_ITEMS 259

typedef struct
{
    uint32_t data1;
    uint16_t data2, data3;
    uint8_t data4[8];
} GUID;

static const char empty_device_set = 0;

EXPORT HANDLE SetupDiGetClassDevsW(const GUID *class_guid, const WCHAR *enumerator, HANDLE parent, DWORD flags)
{
    (void)class_guid;
    (void)enumerator;
    (void)parent;
    (void)flags;
    errno = 0;
    return (HANDLE)&empty_device_set;
}

EXPORT BOOL SetupDiEnumDeviceInterfaces(HANDLE set, void *device, const GUID *interface_guid, DWORD index,
                                        void *interface_data)
{
    (void)device;
    (void)interface_guid;
    (void)index;
    (void)interface_data;
    errno = set == (HANDLE)&empty_device_set ? ERROR_NO_MORE_ITEMS : ERROR_INVALID_HANDLE;
    return 0;
}

EXPORT BOOL SetupDiEnumDeviceInfo(HANDLE set, DWORD index, void *device)
{
    (void)index;
    (void)device;
    errno = set == (HANDLE)&empty_device_set ? ERROR_NO_MORE_ITEMS : ERROR_INVALID_HANDLE;
    return 0;
}

EXPORT BOOL SetupDiDestroyDeviceInfoList(HANDLE set)
{
    if (set != (HANDLE)&empty_device_set) {
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    errno = 0;
    return 1;
}

EXPORT void HidD_GetHidGuid(GUID *guid)
{
    static const GUID hid = { 0x4d1e55b2, 0xf16f, 0x11cf, { 0x88, 0xcb, 0x00, 0x11, 0x11, 0x00, 0x00, 0x30 } };
    if (guid)
        *guid = hid;
}

/* Modules and windows, for the Engine's raw input readers (RawInputListener.cs
   1619-1650, PrecisionTouchpadReader.cs 1065-1094). GetModuleHandleW of no
   name answers the program's own handle, as Windows answers the .exe's. A
   named Windows module is never loaded on the box (ERROR_MOD_NOT_FOUND). The
   box has no window system: RegisterClassExW registers no class
   (ERROR_NOT_SUPPORTED), and CreateWindowExW then finds none to make a window
   from (ERROR_CANNOT_FIND_WND_CLASS). Both readers stop there, RawInputListener
   with "Windows did not make its message window" (1645-1650). */
#define ERROR_NOT_SUPPORTED 50
#define ERROR_MOD_NOT_FOUND 126
#define ERROR_CANNOT_FIND_WND_CLASS 1407

EXPORT HANDLE GetModuleHandleW(const WCHAR *name)
{
    if (name) {
        errno = ERROR_MOD_NOT_FOUND;
        return NULL;
    }
    return dlopen(NULL, RTLD_NOW);
}

EXPORT uint16_t RegisterClassExW(const void *window_class)
{
    (void)window_class;
    errno = ERROR_NOT_SUPPORTED;
    return 0;
}

/* Window events, for PadForge's foreground watch (InputService.UiPark.cs
   202-220). The box has no windows, so nothing raises a window event and
   SetWinEventHook hooks nothing (NULL). PadForge keeps the zero hook and skips
   it when it unhooks. UnhookWinEvent answers FALSE for a hook it never gave. */
EXPORT HANDLE SetWinEventHook(DWORD event_min, DWORD event_max, HANDLE module, void *proc, DWORD process,
                              DWORD thread, DWORD flags)
{
    (void)event_min;
    (void)event_max;
    (void)module;
    (void)proc;
    (void)process;
    (void)thread;
    (void)flags;
    errno = ERROR_NOT_SUPPORTED;
    return NULL;
}

EXPORT BOOL UnhookWinEvent(HANDLE hook)
{
    (void)hook;
    errno = ERROR_INVALID_HANDLE;
    return 0;
}

/* QueryThreadCycleTime: the box counts no processor cycles per thread, so the
   call fails and leaves the count 0. PadForge reads cycles only with the
   processor's rated speed from the registry, which the box's empty registry
   does not hold, and stands down without it (RatePick.cs 92, PollLoad.cs
   184). */
EXPORT BOOL QueryThreadCycleTime(HANDLE thread, uint64_t *cycles)
{
    (void)thread;
    if (cycles)
        *cycles = 0;
    errno = ERROR_NOT_SUPPORTED;
    return 0;
}

/* GetCurrentThread returns the pseudo handle for the calling thread, -2, as
   Windows does. */
EXPORT HANDLE GetCurrentThread(void)
{
    return (HANDLE)(intptr_t)-2;
}

/* UnregisterClassW for a class the box never registered: FALSE with
   ERROR_CLASS_DOES_NOT_EXIST, as Windows answers. WindowsTabletReader's
   cleanup calls it after a failed start (MessageLoop's finally). */
#define ERROR_CLASS_DOES_NOT_EXIST 1411

EXPORT BOOL UnregisterClassW(const WCHAR *class_name, HANDLE instance)
{
    (void)class_name;
    (void)instance;
    errno = ERROR_CLASS_DOES_NOT_EXIST;
    return 0;
}

EXPORT HANDLE CreateWindowExW(DWORD ex_style, const WCHAR *class_name, const WCHAR *window_name, DWORD style, int x,
                              int y, int width, int height, HANDLE parent, HANDLE menu, HANDLE instance, void *param)
{
    (void)ex_style;
    (void)class_name;
    (void)window_name;
    (void)style;
    (void)x;
    (void)y;
    (void)width;
    (void)height;
    (void)parent;
    (void)menu;
    (void)instance;
    (void)param;
    errno = ERROR_CANNOT_FIND_WND_CLASS;
    return NULL;
}

/* Displays, for PadForge's DisplayBounds (Common/Crosshairs/DisplayBounds.cs
   46-59), which TouchControllerService reads while InputService is built.
   The box has no display. EnumDisplayMonitors finds no monitor and returns
   TRUE, MonitorFromPoint finds none, and GetMonitorInfoW has no monitor to
   describe. DisplayBounds reads that as a rectangle of no size (lines 68-71
   and 92-97). */
typedef struct
{
    int32_t x, y;
} POINT;

EXPORT BOOL EnumDisplayMonitors(void *hdc, const void *clip, void *proc, intptr_t data)
{
    (void)hdc;
    (void)clip;
    (void)proc;
    (void)data;
    return 1;
}

EXPORT void *MonitorFromPoint(POINT pt, DWORD flags)
{
    (void)pt;
    (void)flags;
    return NULL;
}

EXPORT BOOL GetMonitorInfoW(void *monitor, void *info)
{
    (void)monitor;
    (void)info;
    errno = ERROR_INVALID_HANDLE;
    return 0;
}

/* Raw Input, for the Engine's RawInputListener, which the poll loop asks for
   its keyboards and mice on every pass (RawInputListener.cs 808-825). The box
   has no Raw Input, so GetRawInputDeviceList lists no device, as Windows does
   when none is attached: the count call, with no list, sets the count to 0 and
   returns 0, and ReadHandles takes that as an empty listing (lines 813-814).
   A list of another element size fails as Windows fails it. */
EXPORT uint32_t GetRawInputDeviceList(void *list, uint32_t *count, uint32_t size)
{
    if (count == NULL || size != 2 * sizeof(void *))
    {
        errno = ERROR_INVALID_PARAMETER;
        return (uint32_t)-1;
    }
    if (list == NULL) *count = 0;
    return 0;
}

/* The foreground window, for PadForge's foreground probe (InputService.cs
   3024-3038) and the On-Screen Keyboard's layout (OskWindows.cs 108-113,
   KbmHidKeyMap.cs 488-497). The box has no window in front, so
   GetForegroundWindow returns NULL, as Windows does while no window has the
   activation. PadForge then reads itself as behind (InputService.cs 3032) and
   asks for thread 0's layout. */
EXPORT HANDLE GetForegroundWindow(void)
{
    return NULL;
}

/* GetDoubleClickTime: the box has no Windows mouse settings. It returns
   500 ms, the time SDL takes on every platform but Windows (SDL_mouse.c
   55-60), for the Profiles page's starter tiles, where the second click of
   a double click adds no second profile (ProfilesPage.xaml.cs 88-103). */
EXPORT DWORD GetDoubleClickTime(void)
{
    return 500;
}

/* GetKeyboardLayout: the box has no input language, because the host reads the
   keys it sends through the host's own layout. It returns no layout, which the
   On-Screen Keyboard takes as none (InputService.OnScreenKeyboard.cs 105-114).
   KbmHidKeyMap passes it to MapVirtualKeyExW, which the box does not answer,
   and its catch keeps the key's US position (KbmHidKeyMap.cs 182-194 and
   471-475). */
EXPORT HANDLE GetKeyboardLayout(DWORD thread)
{
    (void)thread;
    return NULL;
}

/* SystemParametersInfo: the box has no Windows settings, so it returns FALSE,
   and the On-Screen Keyboard keeps PadForge's repeat defaults of 500 ms and
   33 ms (OskWindows.cs 117-127). */
EXPORT BOOL SystemParametersInfoW(DWORD action, DWORD param, void *value, DWORD ini)
{
    (void)action;
    (void)param;
    (void)value;
    (void)ini;
    errno = ERROR_NOT_SUPPORTED;
    return 0;
}

/* winscard: the box runs no Smart Card service. SCardEstablishContext answers
   SCARD_E_NO_SERVICE, as Windows does when the service is stopped (WinScard.cs
   87). NfcReaderService.Start then starts nothing (NfcReaderService.cs 43-50),
   and Step 1 tries again five seconds later
   (InputManager.Step1.UpdateDevices.cs 3245-3257). */
EXPORT int32_t SCardEstablishContext(DWORD scope, const void *reserved1, const void *reserved2, uintptr_t *context)
{
    (void)scope;
    (void)reserved1;
    (void)reserved2;
    if (context != NULL) *context = 0;
    return (int32_t)0x8010001Du;
}

/* .NET binds a call declared with no EntryPoint by its exact name on Linux. On
   Windows it binds a CharSet.Unicode declaration to the W export and a default
   one to the A export, and Windows' libraries export only those. PadForge
   declares these calls by their plain names (CreateFile in Ds3DirectService.cs
   and five other files, SetupDiGetClassDevs in seven, GetModuleHandle in three,
   GetMonitorInfo in two, CreateWindowEx and RegisterClassEx in
   OverlayNative.cs, SystemParametersInfo in OskWindows.cs), so each plain name
   answers as its W form. GetMonitorInfo and SystemParametersInfo are declared
   with the default character set and bind their A forms on Windows. Neither
   answer here carries text, so the answer is the same. */
EXPORT HANDLE CreateFile(const WCHAR *name, DWORD access, DWORD share, void *security, DWORD disposition,
                         DWORD flags, HANDLE template_file)
{
    return CreateFileW(name, access, share, security, disposition, flags, template_file);
}

EXPORT HANDLE SetupDiGetClassDevs(const GUID *class_guid, const WCHAR *enumerator, HANDLE parent, DWORD flags)
{
    return SetupDiGetClassDevsW(class_guid, enumerator, parent, flags);
}

EXPORT HANDLE GetModuleHandle(const WCHAR *name)
{
    return GetModuleHandleW(name);
}

EXPORT BOOL GetMonitorInfo(void *monitor, void *info)
{
    return GetMonitorInfoW(monitor, info);
}

EXPORT uint16_t RegisterClassEx(const void *window_class)
{
    return RegisterClassExW(window_class);
}

EXPORT HANDLE CreateWindowEx(DWORD ex_style, const WCHAR *class_name, const WCHAR *window_name, DWORD style, int x,
                             int y, int width, int height, HANDLE parent, HANDLE menu, HANDLE instance, void *param)
{
    return CreateWindowExW(ex_style, class_name, window_name, style, x, y, width, height, parent, menu, instance,
                           param);
}

EXPORT BOOL SystemParametersInfo(DWORD action, DWORD param, void *value, DWORD ini)
{
    return SystemParametersInfoW(action, param, value, ini);
}

/* For BoxBridge's start-up check that errno reaches .NET as the last error. */
EXPORT int winshim_set_errno(int value)
{
    errno = value;
    return 0;
}
