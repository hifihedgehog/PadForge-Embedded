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
#define CR_NO_SUCH_DEVNODE 0x0Du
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

/* For BoxBridge's start-up check that errno reaches .NET as the last error. */
EXPORT int winshim_set_errno(int value)
{
    errno = value;
    return 0;
}
