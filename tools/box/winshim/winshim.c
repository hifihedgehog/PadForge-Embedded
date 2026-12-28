/* Stand-ins for the Windows calls HIDMaestro.Core makes on its USB/IP device
   path, so its own UsbipEmulatedDevice and HMController run in one process on
   the box, and for the calls PadForge's code makes there. HIDMaestro.Core
   gets this library for kernel32.dll, advapi32.dll and cfgmgr32.dll, and
   PadForge's code for those and for user32.dll, winmm.dll, setupapi.dll,
   hid.dll, winusb.dll, winscard.dll, shell32.dll and avrt.dll
   (model/BoxCore.cs, s_hmStandIns and s_standIns). Any other Windows library stays unresolved,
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
   Administrators: only this process makes objects here. HIDMaestro's owner
   pipe (CreateNamedPipeW) is a handle that does nothing, since no driver
   connects to it. The device-tree calls (CM_*) find no device node, as for
   a device Windows has not enumerated yet, which is the case the device code already
   handles (UsbipEmulatedDevice.NodeId returns null).

   Win32 error codes go in errno, which .NET reads as the last P/Invoke error
   for a call declared SetLastError on Unix. */
#define _GNU_SOURCE
#include <asm/termbits.h>
#include <dirent.h>
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <linux/hidraw.h>
#include <linux/input.h>
#include <linux/uinput.h>
#if __has_include(<linux/kcmp.h>)
#include <linux/kcmp.h>
#else
enum { KCMP_FILE = 0 };
#endif
#include <poll.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/epoll.h>
#include <sys/eventfd.h>
#include <sys/inotify.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <sys/resource.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <sys/sysmacros.h>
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
#define CR_INVALID_FLAG 0x04u
#define CR_NO_SUCH_DEVNODE 0x0Du
#define CR_FAILURE 0x13u
#define CR_BUFFER_SMALL 0x1Au
#define CR_NO_SUCH_DEVICE_INTERFACE 0x37u
#define WIN_LOCAL_SYSTEM_SID 22
#define WIN_BUILTIN_ADMINISTRATORS_SID 26
#define FILETIME_UNIX_EPOCH 116444736000000000LL /* 100 ns units from 1601 to 1970 */

enum kind { K_EVENT = 1, K_TIMER, K_SECTION, K_PIPE, K_HIDFILE };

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
    uint16_t vid, pid, version; /* HID file: a keyboard's or mouse's path opened */
    WCHAR *product;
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
/* Signaled when a low-level hook's call is answered (call_hook). */
static pthread_cond_t hook_done;
static struct object *named;
static struct handle *handles;
static struct view *views;

__attribute__((constructor)) static void start(void)
{
    pthread_condattr_t a;
    pthread_condattr_init(&a);
    pthread_condattr_setclock(&a, CLOCK_MONOTONIC);
    pthread_cond_init(&changed, &a);
    pthread_cond_init(&hook_done, &a);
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
    if (o->kind == K_HIDFILE)
        free(o->product);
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

static int close_hid_fd(HANDLE handle);
static int close_port_fd(HANDLE handle);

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
    /* A hidraw node's descriptor or a port's, which closes outside lock: a
       node's pending reads end first, and ending one sets its event under
       lock. */
    if (close_hid_fd(handle) || close_port_fd(handle)) {
        errno = 0;
        return 1;
    }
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

/* OpenThread, for the problem recorder's window watch (PadForge's
   WindowWatch.cs 63), which keeps the handle to read the window thread's
   processor time while that thread does not answer (187-191). The box has
   no Windows thread handles, so the open fails with NULL, the answer
   processthreadsapi.h gives for a thread that cannot be opened, and the
   watch then reads no processor time (189). */
EXPORT HANDLE OpenThread(DWORD access, BOOL inherit, DWORD thread_id)
{
    (void)access;
    (void)inherit;
    (void)thread_id;
    return NULL;
}

/* CreateBoundaryDescriptorW, the first step of the private namespace
   HIDMaestro keeps its machine-wide objects in (AdminNamespace.cs 82-84 at
   HIDMaestro e923c6de6). Two things ask for it on the box. A controller's
   teardown takes a mutex to release its records in the Windows registry
   (HMContext.cs 1414), and the box never writes any. The end of an import
   asks whether a program is taking every HIDMaestro device off the machine
   (UsbipServer.Plugout.cs 266, UsbipBackend.cs 883-893).
   The box has no namespaces, so the call fails with NULL, as Wine's does
   (dlls/kernelbase/security.c 918-922), here with ERROR_NOT_SUPPORTED.
   HIDMaestro then ends the step with its own error (AdminNamespace.cs
   83-84). The teardown catches it, and the import's end takes it for a no. */
#define ERROR_NOT_SUPPORTED 50
EXPORT HANDLE CreateBoundaryDescriptorW(const WCHAR *name, DWORD flags)
{
    (void)name;
    (void)flags;
    errno = ERROR_NOT_SUPPORTED;
    return NULL;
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

/* Who owns an object this library made. A handle that is a descriptor,
   as .NET's own pipes and files are on Linux, is none of them, so it gets
   ERROR_INVALID_HANDLE. PadForge asks this of a pipe before it trusts the
   pipe's server (PipeOwner.cs 82-101), and a handle with no owner read is
   one it refuses. */
static int file_fd(HANDLE h);

EXPORT DWORD GetSecurityInfo(HANDLE handle, int type, DWORD info, void **owner, void **group, void **dacl, void **sacl,
                             void **descriptor)
{
    if (file_fd(handle) >= 0)
        return ERROR_INVALID_HANDLE;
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

/* The wait chain of a thread, for the problem recorder's window watch
   (PadForge's WindowWatch.cs 234-250), which asks what the window's thread
   waits on once that thread has not answered for a second. The box knows no
   such chain, so no session opens: NULL with ERROR_NOT_SUPPORTED, which the
   watch reads as nothing said (line 238) and leaves out. The recorder's
   thread makes the call, and any exception there ends the recording with its
   file unfinished (ProblemRecorder.cs 1019-1029 at bb59658c8). */
EXPORT HANDLE OpenThreadWaitChainSession(DWORD flags, void *callback)
{
    (void)flags;
    (void)callback;
    errno = ERROR_NOT_SUPPORTED;
    return NULL;
}

EXPORT void CloseThreadWaitChainSession(HANDLE session)
{
    (void)session;
}

EXPORT BOOL GetThreadWaitChain(HANDLE session, uintptr_t context, DWORD flags, DWORD thread_id, DWORD *count,
                               void *nodes, BOOL *cycle)
{
    (void)session;
    (void)context;
    (void)flags;
    (void)thread_id;
    (void)count;
    (void)nodes;
    (void)cycle;
    errno = ERROR_NOT_SUPPORTED;
    return 0;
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

/* The IDs of the device nodes there are: none, so the list is empty, a lone
   terminating null, for every filter. The device watch asks for it every 14
   seconds (DeviceChanges.cs 91 and DeviceSignature.cs 93-95) and takes the
   empty list as devices that did not change. */
EXPORT DWORD CM_Get_Device_ID_List_SizeW(DWORD *len, const WCHAR *filter, DWORD flags)
{
    (void)filter;
    (void)flags;
    if (!len)
        return CR_INVALID_POINTER;
    *len = 1;
    return CR_SUCCESS;
}

EXPORT DWORD CM_Get_Device_ID_ListW(const WCHAR *filter, WCHAR *buffer, DWORD len, DWORD flags)
{
    (void)filter;
    (void)flags;
    if (!buffer)
        return CR_INVALID_POINTER;
    if (len < 1)
        return CR_BUFFER_SMALL;
    buffer[0] = 0;
    return CR_SUCCESS;
}

/* A device's interface list: no device node exists, so the list for a
   device id finds none (CR_NO_SUCH_DEVNODE, as CM_Locate_DevNodeW answers),
   and the list of a class's present interfaces is empty, a lone terminating
   null. The values are ReactOS's cfgmgr32.h (psdk 842-872), and its client
   checks the pointer and zeroes the length before it asks (setupapi/cfgmgr.c
   4671-4689). PadForge's callers read any answer but CR_SUCCESS with a length
   over 1 as no interface (HidHideController.cs 659-660, 2539-2541 and
   2571-2573 at 87cb34a07). HidHide's lookup at a virtual pad's Disconnect reaches it. */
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

/* A property of a device interface. The box has no device interface, and a
   hidraw node's path names none, so each path gets what Windows 11's
   cfgmgr32 gives for a path that is no interface: CR_NO_SUCH_DEVICE_INTERFACE
   (0x37, Wine's include/cfgmgr32.h 99) with the size set to 0 and the type
   left alone. A null path or size is CR_INVALID_POINTER, a flag
   CR_INVALID_FLAG and a null key CR_FAILURE, in that order, as Windows
   checks them. PadForge asks it for a HID collection's instance ID when the
   collection's release number is 0 (HidCollectionRuntime.cs 196-217), for a
   lamp array's and an audio device's container (LampArrayBackend.cs and
   AudioPassthroughService.cs), and each takes a failure as no answer. */
EXPORT DWORD CM_Get_Device_Interface_PropertyW(const WCHAR *path, const void *key, uint32_t *type, uint8_t *buffer,
                                               uint32_t *size, DWORD flags)
{
    (void)type;
    (void)buffer;
    if (!path || !size)
        return CR_INVALID_POINTER;
    if (flags)
        return CR_INVALID_FLAG;
    if (!key)
        return CR_FAILURE;
    size[0] = 0;
    return CR_NO_SUCH_DEVICE_INTERFACE;
}

/* The poll loop's clock and timer, for PadForge's InputManager
   (InputManager.cs 2306-2325 and 2755-2770 at bb59658c8). SetWaitableTimerEx arms the timer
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

/* Puts the calling thread ahead of the ordinary ones, or back among them. The
   threads it makes start as ordinary ones either way. Without the right to it
   the thread stays as it is (LimitRTPRIO in the box's unit). The call goes past
   glibc, whose record of a thread's policy .NET reads. */
static void run_ahead(int on)
{
    struct sched_param p = { .sched_priority = on ? 10 : 0 };
    char name[16];

    /* A worker of .NET's thread pool does something else next. */
    if (pthread_getname_np(pthread_self(), name, sizeof name) || !strncmp(name, ".NET ", 5)) return;
    sched_setscheduler(0, (on ? SCHED_FIFO : SCHED_OTHER) | SCHED_RESET_ON_FORK, &p);
}

/* timeBeginPeriod and timeEndPeriod ask Windows for a finer system clock, which
   otherwise ticks every 15.6 ms, so that a thread's short waits end on time.
   Linux ends a wait on time with no such request, but on a busy processor the
   thread then waits behind an ordinary one for up to 3 ms. The threads that
   call this are the input loop and those that pace sound and vibration for a
   controller. PadForge gives them a higher priority on Windows, which .NET
   does not do on Linux, so they get it here. Both succeed (TIMERR_NOERROR). */
EXPORT uint32_t timeBeginPeriod(uint32_t period_ms)
{
    (void)period_ms;
    run_ahead(1);
    return 0;
}

EXPORT uint32_t timeEndPeriod(uint32_t period_ms)
{
    (void)period_ms;
    run_ahead(0);
    return 0;
}

/* AvSetMmThreadCharacteristicsW asks Windows' multimedia scheduler to keep
   the calling thread on time, and AvRevertMmThreadCharacteristics ends that.
   PadForge asks for it while it streams samples to a controller's grips
   (HapticToneService.Triton.cs, Hurry). The box puts the thread ahead as
   timeBeginPeriod does. The handle is only a yes. */
EXPORT HANDLE AvSetMmThreadCharacteristicsW(const WCHAR *task, DWORD *index)
{
    (void)task;
    (void)index;
    run_ahead(1);
    errno = 0;
    return (HANDLE)(intptr_t)1;
}

EXPORT BOOL AvRevertMmThreadCharacteristics(HANDLE task)
{
    (void)task;
    run_ahead(0);
    errno = 0;
    return 1;
}

/* SetThreadExecutionState keeps a Windows PC awake or lets it sleep again.
   PadForge calls it with ES_CONTINUOUS alone, so the PC may sleep after SDL's
   video start, and ignores what it returns (InputManager.cs 1397-1400 and
   2767-2771). The box has no Windows power manager and does not sleep, so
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
   427, 781, 878, 2589 and 2608 at 87cb34a07), its Raw Input reader, its recording
   store and its HID channels. The box has no Windows device namespace. The
   path of a keyboard or mouse that Raw Input lists opens, for the reader's
   HidD_GetAttributes and HidD_GetProductString (open_device_path, below). A
   hidraw node's path, or an input event node's, opens that HID device's
   hidraw node (open_hid_path, below). A COM port's name opens the serial
   port it stands for (open_port_path, below). A file or folder named by its
   Linux path opens for reading (open_file_path, below). Every other open fails
   with ERROR_FILE_NOT_FOUND, the answer HidHideController gives for a PC
   with no HidHide, whose control device is not there (lines 419-423). */
static HANDLE open_device_path(const WCHAR *name);
static HANDLE open_hid_path(const WCHAR *name, DWORD access, int *taken);
static HANDLE open_file_path(const WCHAR *name, DWORD access, DWORD disposition, DWORD flags);
static HANDLE open_port_path(const WCHAR *name, int *taken);

EXPORT HANDLE CreateFileW(const WCHAR *name, DWORD access, DWORD share, void *security, DWORD disposition,
                          DWORD flags, HANDLE template_file)
{
    (void)share;
    (void)security;
    (void)template_file;
    HANDLE h = open_device_path(name);
    if (h)
        return h;
    int taken;
    h = open_hid_path(name, access, &taken);
    if (taken)
        return h;
    h = open_port_path(name, &taken);
    if (taken)
        return h;
    return open_file_path(name, access, disposition, flags);
}

/* ---- kernel32: files by their Linux path ---- */

/* PadForge's recording store deletes a waiting recording, and sweeps the
   files it left, through one handle per file: opened without following a
   link at its name, its attributes, its final path and its age read on that
   handle, which then deletes it (RecordingStore.cs 125-136, 142-181 and
   225-273). The store's handle is a SafeFileHandle, which on Linux is a file
   descriptor that .NET closes. So a file or folder named by an absolute
   Linux path opens here as a descriptor, for reading only and only when it
   exists (OPEN_EXISTING, no write access), as the store opens it. A folder
   opens only with FILE_FLAG_BACKUP_SEMANTICS, as on Windows. With
   FILE_FLAG_OPEN_REPARSE_POINT the open does not follow a link: a link opens
   as itself (O_PATH), and its attributes then say it is a link
   (FILE_ATTRIBUTE_REPARSE_POINT), which the store refuses. Any other open
   fails with ERROR_FILE_NOT_FOUND, as before. */
#define ERROR_PATH_NOT_FOUND 3
#define ERROR_ACCESS_DENIED 5
#define ERROR_INSUFFICIENT_BUFFER 122
#define OPEN_EXISTING 3u
#define GENERIC_WRITE_ACCESS 0x40000000u
#define GENERIC_ALL_ACCESS 0x10000000u
#define FILE_WRITE_ACCESS 0x0116u /* FILE_WRITE_DATA, FILE_APPEND_DATA, FILE_WRITE_EA, FILE_WRITE_ATTRIBUTES */
#define FILE_FLAG_OPEN_REPARSE_POINT 0x00200000u
#define FILE_FLAG_BACKUP_SEMANTICS 0x02000000u
#define FILE_ATTRIBUTE_DIRECTORY 0x10u
#define FILE_ATTRIBUTE_NORMAL 0x80u
#define FILE_ATTRIBUTE_REPARSE_POINT 0x400u

/* A UTF-16 path as UTF-8, surrogate pairs joined, or NULL. */
static char *utf8_path(const WCHAR *w)
{
    size_t n = 0;
    if (!w)
        return NULL;
    while (w[n])
        n++;
    char *s = malloc(n * 3 + 1);
    if (!s)
        return NULL;
    size_t o = 0;
    for (size_t i = 0; i < n; i++) {
        uint32_t c = w[i];
        if (c >= 0xD800 && c <= 0xDBFF && i + 1 < n && w[i + 1] >= 0xDC00 && w[i + 1] <= 0xDFFF)
            c = 0x10000 + ((c - 0xD800) << 10) + (w[++i] - 0xDC00);
        else if (c >= 0xD800 && c <= 0xDFFF) {
            free(s);
            return NULL;
        }
        if (c < 0x80)
            s[o++] = (char)c;
        else if (c < 0x800) {
            s[o++] = (char)(0xC0 | (c >> 6));
            s[o++] = (char)(0x80 | (c & 0x3F));
        } else if (c < 0x10000) {
            s[o++] = (char)(0xE0 | (c >> 12));
            s[o++] = (char)(0x80 | ((c >> 6) & 0x3F));
            s[o++] = (char)(0x80 | (c & 0x3F));
        } else {
            s[o++] = (char)(0xF0 | (c >> 18));
            s[o++] = (char)(0x80 | ((c >> 12) & 0x3F));
            s[o++] = (char)(0x80 | ((c >> 6) & 0x3F));
            s[o++] = (char)(0x80 | (c & 0x3F));
        }
    }
    s[o] = 0;
    return s;
}

static HANDLE open_file_path(const WCHAR *name, DWORD access, DWORD disposition, DWORD flags)
{
    if (!name || name[0] != '/' || disposition != OPEN_EXISTING
        || (access & (GENERIC_WRITE_ACCESS | GENERIC_ALL_ACCESS | FILE_WRITE_ACCESS))) {
        errno = ERROR_FILE_NOT_FOUND;
        return (HANDLE)(intptr_t)-1;
    }
    char *path = utf8_path(name);
    if (!path) {
        errno = ERROR_FILE_NOT_FOUND;
        return (HANDLE)(intptr_t)-1;
    }
    int nofollow = (flags & FILE_FLAG_OPEN_REPARSE_POINT) ? O_NOFOLLOW : 0;
    int fd = open(path, O_RDONLY | O_CLOEXEC | nofollow);
    if (fd < 0 && errno == ELOOP && nofollow)
        fd = open(path, O_PATH | O_CLOEXEC | O_NOFOLLOW);
    int failed = errno;
    free(path);
    if (fd < 0) {
        errno = failed == ENOENT ? ERROR_FILE_NOT_FOUND
            : failed == ENOTDIR ? ERROR_PATH_NOT_FOUND
            : failed == EACCES || failed == EPERM ? ERROR_ACCESS_DENIED
            : ERROR_FILE_NOT_FOUND;
        return (HANDLE)(intptr_t)-1;
    }
    struct stat st;
    if (fstat(fd, &st) != 0 || (S_ISDIR(st.st_mode) && !(flags & FILE_FLAG_BACKUP_SEMANTICS))) {
        close(fd);
        errno = ERROR_ACCESS_DENIED;
        return (HANDLE)(intptr_t)-1;
    }
    errno = 0;
    return (HANDLE)(intptr_t)fd;
}

/* The descriptor a file handle holds, or -1 for any other handle. The
   stand-in's own handles are heap addresses, far above any descriptor. */
static int file_fd(HANDLE h)
{
    intptr_t v = (intptr_t)h;
    return v >= 0 && v < (1 << 20) ? (int)v : -1;
}

/* A time as FILETIME: 100 ns units from 1601. */
static int64_t filetime(struct timespec ts)
{
    return FILETIME_UNIX_EPOCH + (int64_t)ts.tv_sec * 10000000 + ts.tv_nsec / 100;
}

/* BY_HANDLE_FILE_INFORMATION (fileapi.h), 52 bytes. */
typedef struct
{
    DWORD attributes;
    DWORD creation_low, creation_high, access_low, access_high, write_low, write_high;
    DWORD volume_serial, size_high, size_low, links, index_high, index_low;
} BY_HANDLE_FILE_INFORMATION;

/* GetFileInformationByHandle from the descriptor's stat: a folder, a link or
   a plain file, the last access and write times, the size, the link count,
   the device as the volume and the inode as the file's index. Linux's stat
   keeps no creation time, so it reads 0. */
EXPORT BOOL GetFileInformationByHandle(HANDLE h, BY_HANDLE_FILE_INFORMATION *info)
{
    struct stat st;
    int fd = file_fd(h);
    if (fd < 0 || !info || fstat(fd, &st) != 0) {
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    memset(info, 0, sizeof(*info));
    info->attributes = S_ISDIR(st.st_mode) ? FILE_ATTRIBUTE_DIRECTORY
        : S_ISLNK(st.st_mode) ? FILE_ATTRIBUTE_REPARSE_POINT : FILE_ATTRIBUTE_NORMAL;
    int64_t at = filetime(st.st_atim), wt = filetime(st.st_mtim);
    info->access_low = (DWORD)at;
    info->access_high = (DWORD)((uint64_t)at >> 32);
    info->write_low = (DWORD)wt;
    info->write_high = (DWORD)((uint64_t)wt >> 32);
    info->volume_serial = (DWORD)st.st_dev;
    info->size_high = (DWORD)((uint64_t)st.st_size >> 32);
    info->size_low = (DWORD)st.st_size;
    info->links = (DWORD)st.st_nlink;
    info->index_high = (DWORD)((uint64_t)st.st_ino >> 32);
    info->index_low = (DWORD)st.st_ino;
    errno = 0;
    return 1;
}

/* The path the descriptor names now, from /proc/self/fd, or NULL. */
static char *fd_path(int fd)
{
    char link[64], *path = malloc(PATH_MAX);
    if (!path)
        return NULL;
    snprintf(link, sizeof(link), "/proc/self/fd/%d", fd);
    ssize_t n = readlink(link, path, PATH_MAX - 1);
    if (n <= 0) {
        free(path);
        return NULL;
    }
    path[n] = 0;
    return path;
}

/* GetFinalPathNameByHandleW: the descriptor's path as Linux resolves it, in
   UTF-16. It gives the characters written, not counting the closing zero,
   or the room needed with the zero when the buffer is too small, as Windows
   does. The path has no \\?\ prefix, which the store would strip
   (RecordingStore.cs 309-317). */
EXPORT DWORD GetFinalPathNameByHandleW(HANDLE h, WCHAR *buffer, DWORD length, DWORD flags)
{
    (void)flags;
    int fd = file_fd(h);
    char *path = fd >= 0 ? fd_path(fd) : NULL;
    if (!path) {
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    WCHAR *w = malloc((strlen(path) + 1) * sizeof(WCHAR) * 2);
    if (!w) {
        free(path);
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return 0;
    }
    size_t n = 0;
    for (const unsigned char *s = (const unsigned char *)path; *s;) {
        uint32_t c;
        int more;
        if (*s < 0x80) { c = *s; more = 0; }
        else if ((*s & 0xE0) == 0xC0) { c = *s & 0x1F; more = 1; }
        else if ((*s & 0xF0) == 0xE0) { c = *s & 0x0F; more = 2; }
        else { c = *s & 0x07; more = 3; }
        s++;
        for (int i = 0; i < more && (*s & 0xC0) == 0x80; i++, s++)
            c = (c << 6) | (*s & 0x3F);
        if (c >= 0x10000) {
            c -= 0x10000;
            w[n++] = (WCHAR)(0xD800 + (c >> 10));
            w[n++] = (WCHAR)(0xDC00 + (c & 0x3FF));
        } else
            w[n++] = (WCHAR)c;
    }
    free(path);
    if (!buffer || length <= n) {
        free(w);
        errno = ERROR_INSUFFICIENT_BUFFER;
        return (DWORD)(n + 1);
    }
    memcpy(buffer, w, n * sizeof(WCHAR));
    buffer[n] = 0;
    free(w);
    errno = 0;
    return (DWORD)n;
}

/* SetFileInformationByHandle with FileDispositionInfo (4) or
   FileDispositionInfoEx (21) that asks for the delete: the file or folder
   the descriptor names goes. Windows deletes through the handle itself.
   Linux has no delete by descriptor, so the name the descriptor resolves to
   now goes, which the store has just read and checked on that descriptor
   (RecordingStore.cs 244-273). A disposition that asks for no delete changes
   nothing. Any other class fails with ERROR_INVALID_PARAMETER. */
EXPORT BOOL SetFileInformationByHandle(HANDLE h, int info_class, const void *info, DWORD size)
{
    int fd = file_fd(h);
    if (fd < 0) {
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    if (!info || !((info_class == 4 && size >= 1) || (info_class == 21 && size >= 4))) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    int del = info_class == 4 ? ((const unsigned char *)info)[0] != 0 : (((const uint32_t *)info)[0] & 1u) != 0;
    if (!del) {
        errno = 0;
        return 1;
    }
    struct stat st;
    char *path = fd_path(fd);
    if (!path || fstat(fd, &st) != 0) {
        free(path);
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    int r = S_ISDIR(st.st_mode) ? rmdir(path) : unlink(path);
    int failed = errno;
    free(path);
    if (r != 0) {
        errno = failed == ENOENT ? ERROR_FILE_NOT_FOUND : ERROR_ACCESS_DENIED;
        return 0;
    }
    errno = 0;
    return 1;
}

/* The device tree as setupapi and hid.dll read it, for PadForge's device
   watchers (Ds3DirectService.FindInterfacePath, PsMoveDirectService.FindUsbHid
   and the others that look for a Windows device interface). The box has no
   Windows device tree: SetupDiGetClassDevsW returns a device set with nothing
   in it, and both enumerations end at once with ERROR_NO_MORE_ITEMS, as
   Windows answers when no device of the class is present. Every such set is
   the same empty set, so destroying one frees nothing. The serial ports'
   class is the exception (the serial ports, below). HidD_GetHidGuid answers
   the HID interface class, 4d1e55b2-f16f-11cf-88cb-001111000030
   (HIDMaestro DeviceManager.cs 432).

   Pens are the exception. PadForge finds a pen tablet by walking the HID
   interface class (TabletNative.cs 83-117) and matches Raw Input's name of a
   report to the path the walk gave (WindowsTabletReader.cs 341-351), so the
   class's set holds the pens' collections, page 0x0D usages 1 and 2, under
   their Raw Input names (pen_collections). Everything else on hidraw reaches
   PadForge another way and stays out: a walk that looks for one device by its
   ids would find it twice. */
#define ERROR_NO_MORE_ITEMS 259

typedef struct
{
    uint32_t data1;
    uint16_t data2, data3;
    uint8_t data4[8];
} GUID;

/* SP_DEVICE_INTERFACE_DATA and SP_DEVINFO_DATA (setupapi.h), 32 bytes each.
   Reserved holds the device's place in its set, from 1. */
typedef struct
{
    uint32_t cbSize;
    GUID InterfaceClassGuid;
    uint32_t Flags;
    uintptr_t Reserved;
} SP_DEVICE_INTERFACE_DATA;

typedef struct
{
    uint32_t cbSize;
    GUID ClassGuid;
    uint32_t DevInst;
    uintptr_t Reserved;
} SP_DEVINFO_DATA;

#define DIGCF_DEVICEINTERFACE 0x10
#define SPINT_ACTIVE 1
#define ERROR_INVALID_USER_BUFFER 1784

struct device_set
{
    struct device_set *next;
    uint32_t count;
    WCHAR *path[]; /* interface paths */
};

static const char empty_device_set = 0;
static const GUID hid_interface = { 0x4d1e55b2, 0xf16f, 0x11cf, { 0x88, 0xcb, 0x00, 0x11, 0x11, 0x00, 0x00, 0x30 } };
/* The setup class of a HID device (GUID_DEVCLASS_HIDCLASS, devguid.h). */
static const GUID hid_class = { 0x745a17a0, 0x74d3, 0x11d0, { 0xb6, 0xfe, 0x00, 0xa0, 0xc9, 0x0f, 0x57, 0xda } };
static struct device_set *device_sets;
static pthread_mutex_t device_sets_lock = PTHREAD_MUTEX_INITIALIZER;
static struct device_set *pen_collections(void);
static size_t wide_len(const WCHAR *s);

/* Caller holds device_sets_lock. */
static struct device_set *find_device_set(HANDLE set)
{
    struct device_set *d = device_sets;
    while (d && (HANDLE)d != set)
        d = d->next;
    return d;
}

/* The sets of the serial ports' class (the serial ports, below). */
static HANDLE port_set_new(const GUID *class_guid);
static int port_set_has(HANDLE set);
static BOOL port_set_enum(HANDLE set, DWORD index, void *device);
static int port_set_free(HANDLE set);
static BOOL port_instance_id(HANDLE set, const SP_DEVINFO_DATA *data, WCHAR *id, DWORD size, DWORD *required);

EXPORT HANDLE SetupDiGetClassDevsW(const GUID *class_guid, const WCHAR *enumerator, HANDLE parent, DWORD flags)
{
    (void)enumerator;
    (void)parent;
    HANDLE ports = port_set_new(class_guid);
    if (ports) {
        errno = 0;
        return ports;
    }
    struct device_set *d = NULL;
    if (class_guid && (flags & DIGCF_DEVICEINTERFACE) && !memcmp(class_guid, &hid_interface, sizeof hid_interface))
        d = pen_collections();
    if (d) {
        pthread_mutex_lock(&device_sets_lock);
        d->next = device_sets;
        device_sets = d;
        pthread_mutex_unlock(&device_sets_lock);
    }
    errno = 0;
    return d ? (HANDLE)d : (HANDLE)&empty_device_set;
}

/* The place in SET, from 1, that entry INDEX of an enumeration has, or 0
   with errno set. */
static uint32_t device_at(HANDLE set, DWORD index)
{
    pthread_mutex_lock(&device_sets_lock);
    const struct device_set *d = find_device_set(set);
    uint32_t at = d && index < d->count ? index + 1 : 0;
    int known = d || set == (HANDLE)&empty_device_set;
    pthread_mutex_unlock(&device_sets_lock);
    errno = at ? 0 : known ? ERROR_NO_MORE_ITEMS : ERROR_INVALID_HANDLE;
    return at;
}

static void fill_device(SP_DEVINFO_DATA *device, uint32_t at)
{
    device->ClassGuid = hid_class;
    device->DevInst = at;
    device->Reserved = at;
}

/* With DEVICE the enumeration is of that device's own interfaces, and each
   device here has one. */
EXPORT BOOL SetupDiEnumDeviceInterfaces(HANDLE set, void *device, const GUID *interface_guid, DWORD index,
                                        void *interface_data)
{
    if (port_set_has(set)) { /* a port is found by its class, and has no interface here */
        errno = ERROR_NO_MORE_ITEMS;
        return 0;
    }
    SP_DEVICE_INTERFACE_DATA *data = interface_data;
    const SP_DEVINFO_DATA *of = device;
    uint32_t at = device_at(set, !of ? index : index ? UINT32_MAX : (uint32_t)of->Reserved - 1);
    if (!at)
        return 0;
    if (!data || data->cbSize != sizeof *data) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    if (!interface_guid || memcmp(interface_guid, &hid_interface, sizeof hid_interface)) {
        errno = ERROR_NO_MORE_ITEMS;
        return 0;
    }
    data->InterfaceClassGuid = hid_interface;
    data->Flags = SPINT_ACTIVE;
    data->Reserved = at;
    errno = 0;
    return 1;
}

EXPORT BOOL SetupDiEnumDeviceInfo(HANDLE set, DWORD index, void *device)
{
    if (port_set_has(set))
        return port_set_enum(set, index, device);
    SP_DEVINFO_DATA *data = device;
    uint32_t at = device_at(set, index);
    if (!at)
        return 0;
    if (!data || data->cbSize != sizeof *data) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    fill_device(data, at);
    errno = 0;
    return 1;
}

EXPORT BOOL SetupDiDestroyDeviceInfoList(HANDLE set)
{
    if (set == (HANDLE)&empty_device_set || port_set_free(set)) {
        errno = 0;
        return 1;
    }
    pthread_mutex_lock(&device_sets_lock);
    struct device_set *d = find_device_set(set);
    for (struct device_set **p = &device_sets; d && *p; p = &(*p)->next)
        if (*p == d) {
            (*p) = d->next;
            break;
        }
    pthread_mutex_unlock(&device_sets_lock);
    if (!d) {
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    for (uint32_t i = 0; i < d->count; i++)
        free(d->path[i]);
    free(d);
    errno = 0;
    return 1;
}

/* The path of the interface at place AT of SET, or NULL with errno set. The
   caller frees it. */
static WCHAR *device_path_at(HANDLE set, uintptr_t at)
{
    pthread_mutex_lock(&device_sets_lock);
    const struct device_set *d = find_device_set(set);
    int known = d || set == (HANDLE)&empty_device_set;
    const WCHAR *path = d && at && at <= d->count ? d->path[at - 1] : NULL;
    size_t bytes = path ? (wide_len(path) + 1) * sizeof(WCHAR) : 0;
    WCHAR *copy = path ? malloc(bytes) : NULL;
    if (copy)
        memcpy(copy, path, bytes);
    pthread_mutex_unlock(&device_sets_lock);
    if (!copy)
        errno = !known ? ERROR_INVALID_HANDLE : path ? ERROR_NOT_ENOUGH_MEMORY : ERROR_INVALID_PARAMETER;
    return copy;
}

/* DETAIL is SP_DEVICE_INTERFACE_DETAIL_DATA_W: its size, which a 64-bit
   caller sets to 8, then the path at byte 4. A caller asks first with no
   buffer for the length, which fails with ERROR_INSUFFICIENT_BUFFER and
   gives it, and names the device in either call (Wine's devinst.c
   2726-2781). */
EXPORT BOOL SetupDiGetDeviceInterfaceDetailW(HANDLE set, const SP_DEVICE_INTERFACE_DATA *interface_data,
                                             void *detail, DWORD size, DWORD *required, SP_DEVINFO_DATA *device)
{
    if (!interface_data || interface_data->cbSize != sizeof *interface_data) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    if (detail ? *(const uint32_t *)detail != 8 : size != 0) {
        errno = ERROR_INVALID_USER_BUFFER;
        return 0;
    }
    WCHAR *path = device_path_at(set, interface_data->Reserved);
    if (!path)
        return 0;
    DWORD bytes = (DWORD)((wide_len(path) + 1) * sizeof(WCHAR));
    if (required)
        required[0] = 4 + bytes;
    if (device && device->cbSize == sizeof *device)
        fill_device(device, (uint32_t)interface_data->Reserved);
    int fits = detail && size >= 4 + bytes;
    if (fits)
        memcpy((char *)detail + 4, path, bytes);
    free(path);
    errno = fits ? 0 : ERROR_INSUFFICIENT_BUFFER;
    return fits;
}

/* A device's instance ID is its interface path less the prefix and the
   interface class, with a backslash for each number sign:
   HID\VID_x&PID_y\instance. A serial port's is its own. */
EXPORT BOOL SetupDiGetDeviceInstanceIdW(HANDLE set, const SP_DEVINFO_DATA *device, WCHAR *id, DWORD size,
                                        DWORD *required)
{
    if (port_set_has(set))
        return port_instance_id(set, device, id, size, required);
    if (!device || device->cbSize != sizeof *device) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    WCHAR *path = device_path_at(set, device->Reserved);
    if (!path)
        return 0;
    size_t length = wide_len(path);
    while (length > 4 && path[length - 1] != '#')
        length--;
    length = length > 5 ? length - 5 : 0; /* less the prefix and the last sign */
    int fits = id && size > length;
    if (fits) {
        for (size_t i = 0; i < length; i++)
            id[i] = path[4 + i] == '#' ? '\\' : path[4 + i];
        id[length] = 0;
    }
    free(path);
    if (required)
        required[0] = (DWORD)length + 1;
    errno = fits ? 0 : ERROR_INSUFFICIENT_BUFFER;
    return fits;
}

EXPORT void HidD_GetHidGuid(GUID *guid)
{
    if (guid)
        guid[0] = hid_interface;
}

/* Modules, for the Engine's raw input readers (RawInputListener.cs 1790-1821,
   PrecisionTouchpadReader.cs 1069-1098). GetModuleHandleW of no name answers
   the program's own handle, as Windows answers the .exe's. A named Windows
   module is never loaded on the box (ERROR_MOD_NOT_FOUND). The readers' window
   classes and windows are further down, with Raw Input. */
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

/* Window events, for PadForge's foreground watch (InputService.UiPark.cs
   202-220 at bb59658c8). The box has no windows, so nothing raises a window event and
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

/* The processor's rated speed in MHz: cpufreq's highest frequency for
   processor 0 (cpuinfo_max_freq, in kHz), or 0 where the board gives none.
   Windows records the rated speed as ~MHz under
   HARDWARE\DESCRIPTION\System\CentralProcessor\0, and the box's registry
   answers that value from the same file and the same division
   (shims/BoundaryRegistry.cs). Read once: two threads that both read it
   first get the same number. */
static uint32_t rated_mhz(void)
{
    static int read;
    static uint32_t mhz;
    if (!__atomic_load_n(&read, __ATOMIC_ACQUIRE)) {
        unsigned long khz = 0;
        FILE *f = fopen("/sys/devices/system/cpu/cpu0/cpufreq/cpuinfo_max_freq", "r");
        if (f) {
            if (fscanf(f, "%lu", &khz) != 1)
                khz = 0;
            fclose(f);
        }
        __atomic_store_n(&mhz, (uint32_t)(khz / 1000), __ATOMIC_RELAXED);
        __atomic_store_n(&read, 1, __ATOMIC_RELEASE);
    }
    return __atomic_load_n(&mhz, __ATOMIC_RELAXED);
}

/* QueryThreadCycleTime for the calling thread's pseudo handle
   (GetCurrentThread): the thread's processor time, counted as cycles of the
   rated speed. PadForge reads the count only to turn it back into time at
   the rated speed the registry gives (PollLoad.cs 160-161 and 184,
   RatePick.cs 130-132 and 180-181, PollLoad.cs 204-210), so the box keeps
   the time and the speed in one unit. The time is Linux's count for the
   thread (CLOCK_THREAD_CPUTIME_ID, posix-timers.c 1533), the scheduler's
   run time with the running slice included, to the nanosecond
   (posix-cpu-timers.c 194-199 and 1672, sched/core.c 5496-5532 at
   rpi-linux-6.18 0ee8ea6). Wine stubs the call with
   ERROR_CALL_NOT_IMPLEMENTED (kernelbase/thread.c 443-448). The box has no
   other thread handles (OpenThread answers NULL), so any other handle
   fails, and so does a board that gives no rated speed, which leaves
   PadForge's pick and the heartbeat's thread share standing down as before
   (RatePick.cs 92, PollLoad.cs 184). */
EXPORT BOOL QueryThreadCycleTime(HANDLE thread, uint64_t *cycles)
{
    uint32_t mhz = rated_mhz();
    struct timespec t;
    if (cycles)
        cycles[0] = 0;
    if (thread != (HANDLE)(intptr_t)-2) {
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    if (!mhz || !cycles || clock_gettime(CLOCK_THREAD_CPUTIME_ID, &t) != 0) {
        errno = ERROR_NOT_SUPPORTED;
        return 0;
    }
    uint64_t ns = (uint64_t)t.tv_sec * 1000000000ull + (uint64_t)t.tv_nsec;
    /* ns * mhz / 1000 without the product: whole microseconds, then the
       rest. */
    cycles[0] = ns / 1000 * mhz + ns % 1000 * mhz / 1000;
    errno = 0;
    return 1;
}

/* GetCurrentThread returns the pseudo handle for the calling thread, -2, as
   Windows does. */
EXPORT HANDLE GetCurrentThread(void)
{
    return (HANDLE)(intptr_t)-2;
}

/* GetThreadTimes for the calling thread's pseudo handle: the processor time
   the thread has spent in the kernel and in its own code, in 100 ns ticks,
   from Linux's count for the thread (getrusage, RUSAGE_THREAD). PadForge's
   privacy scrubber reads their sum to tell a search that a busy machine held
   back from one that ran past its limit (PrivacyScrubber.cs 807-837 at bb59658c8). The
   thread's start and end times are not kept and read 0. Another thread's
   handle fails with ERROR_INVALID_HANDLE, which the scrubber reads as no
   answer (837). */
EXPORT BOOL GetThreadTimes(HANDLE thread, int64_t *creation, int64_t *exit_time, int64_t *kernel, int64_t *user)
{
    struct rusage ru;
    if (thread != (HANDLE)(intptr_t)-2)
    {
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    if (getrusage(RUSAGE_THREAD, &ru) != 0)
    {
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    if (creation)
        creation[0] = 0;
    if (exit_time)
        exit_time[0] = 0;
    if (kernel)
        kernel[0] = (int64_t)ru.ru_stime.tv_sec * 10000000 + (int64_t)ru.ru_stime.tv_usec * 10;
    if (user)
        user[0] = (int64_t)ru.ru_utime.tv_sec * 10000000 + (int64_t)ru.ru_utime.tv_usec * 10;
    return 1;
}

/* ---- The recorder's health line ---- */

/* PadForge's problem recorder writes a health line every ten seconds:
   PadForge's memory, processor and handles, its window and drawing objects,
   and the machine's free memory, load and power (ProblemRecorder.Watch.cs
   1033-1090). It runs on the recorder's thread, where a call the stand-in
   lacked ended the recording (ProblemRecorder.cs 1031-1041). The box answers
   each call from Linux's own counts. */

/* GetCurrentProcess returns the pseudo handle for the calling process, -1,
   as Windows does. */
EXPORT HANDLE GetCurrentProcess(void)
{
    return (HANDLE)(intptr_t)-1;
}

/* A line of /proc/self/status or /proc/meminfo such as "VmRSS:  1234 kB", in
   bytes, or -1 when the file has no such line. */
static int64_t proc_kb(const char *file, const char *key)
{
    FILE *f = fopen(file, "r");
    if (!f)
        return -1;
    char line[256];
    size_t n = strlen(key);
    int64_t v = -1;
    while (fgets(line, sizeof(line), f)) {
        if (strncmp(line, key, n) == 0 && line[n] == ':') {
            long long kb;
            if (sscanf(line + n + 1, "%lld", &kb) == 1)
                v = (int64_t)kb * 1024;
            break;
        }
    }
    fclose(f);
    return v;
}

/* PROCESS_MEMORY_COUNTERS (psapi.h). */
typedef struct
{
    DWORD cb, page_faults;
    size_t peak_working_set, working_set, quota_peak_paged, quota_paged, quota_peak_nonpaged, quota_nonpaged,
        pagefile, peak_pagefile;
} PROCESS_MEMORY_COUNTERS;

/* K32GetProcessMemoryInfo for this process: the working set is what Linux
   holds resident (VmRSS) and its peak (VmHWM), and the private bytes, which
   Windows counts as PagefileUsage, are the anonymous memory resident or
   swapped out (RssAnon and VmSwap). The page faults are the process's minor
   and major faults. Another process fails with ERROR_INVALID_HANDLE. */
EXPORT BOOL K32GetProcessMemoryInfo(HANDLE process, PROCESS_MEMORY_COUNTERS *counters, DWORD size)
{
    if (process != (HANDLE)(intptr_t)-1) {
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    if (!counters || size < sizeof(PROCESS_MEMORY_COUNTERS)) {
        errno = ERROR_INSUFFICIENT_BUFFER;
        return 0;
    }
    int64_t rss = proc_kb("/proc/self/status", "VmRSS"), hwm = proc_kb("/proc/self/status", "VmHWM");
    int64_t anon = proc_kb("/proc/self/status", "RssAnon"), swap = proc_kb("/proc/self/status", "VmSwap");
    if (rss < 0) {
        errno = ERROR_ACCESS_DENIED;
        return 0;
    }
    struct rusage ru;
    memset(counters, 0, sizeof(*counters));
    counters->cb = sizeof(PROCESS_MEMORY_COUNTERS);
    if (getrusage(RUSAGE_SELF, &ru) == 0)
        counters->page_faults = (DWORD)(ru.ru_minflt + ru.ru_majflt);
    counters->working_set = (size_t)rss;
    counters->peak_working_set = (size_t)(hwm > rss ? hwm : rss);
    counters->pagefile = (size_t)((anon > 0 ? anon : 0) + (swap > 0 ? swap : 0));
    counters->peak_pagefile = counters->pagefile;
    errno = 0;
    return 1;
}

/* K32EnumProcesses lists no process. PadForge looks through the list for
   programs of Windows, such as a keyboard maker's own (ProcessPresence.cs
   247-295), and none of those runs here. The names of the processes there are
   would each need OpenProcess, which the box has not. */
EXPORT BOOL K32EnumProcesses(DWORD *ids, DWORD size, DWORD *returned)
{
    (void)size;
    if (!ids || !returned) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    *returned = 0;
    errno = 0;
    return 1;
}

/* GetProcessHandleCount for this process: the descriptors it holds open, the
   one that lists them left out. */
EXPORT BOOL GetProcessHandleCount(HANDLE process, DWORD *count)
{
    if (process != (HANDLE)(intptr_t)-1 || !count) {
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    DIR *d = opendir("/proc/self/fd");
    if (!d) {
        errno = ERROR_ACCESS_DENIED;
        return 0;
    }
    DWORD n = 0;
    struct dirent *e;
    while ((e = readdir(d)) != NULL)
        if (e->d_name[0] != '.')
            n++;
    closedir(d);
    count[0] = n > 0 ? n - 1 : 0;
    errno = 0;
    return 1;
}

/* GetSystemTimes: the machine's idle, kernel and user time in 100 ns units,
   from /proc/stat's first line, in clock ticks. Windows counts the idle time
   inside the kernel time, and PadForge reads the busy share as the kernel
   and user time less the idle time (ProblemRecorder.Watch.cs 1055-1063), so
   the kernel time here holds the idle and I/O wait time too. */
EXPORT BOOL GetSystemTimes(int64_t *idle, int64_t *kernel, int64_t *user)
{
    FILE *f = fopen("/proc/stat", "r");
    unsigned long long u = 0, ni = 0, sy = 0, id = 0, io = 0, irq = 0, sirq = 0;
    int got = f ? fscanf(f, "cpu %llu %llu %llu %llu %llu %llu %llu", &u, &ni, &sy, &id, &io, &irq, &sirq) : 0;
    if (f)
        fclose(f);
    long hz = sysconf(_SC_CLK_TCK);
    if (got < 4 || hz <= 0) {
        errno = ERROR_ACCESS_DENIED;
        return 0;
    }
    int64_t per = 10000000 / hz;
    int64_t idle_t = (int64_t)(id + io) * per;
    if (idle)
        idle[0] = idle_t;
    if (kernel)
        kernel[0] = (int64_t)(sy + irq + sirq) * per + idle_t;
    if (user)
        user[0] = (int64_t)(u + ni) * per;
    errno = 0;
    return 1;
}

/* MEMORYSTATUSEX (sysinfoapi.h), 64 bytes. */
typedef struct
{
    DWORD length, memory_load;
    uint64_t total_phys, avail_phys, total_page_file, avail_page_file, total_virtual, avail_virtual,
        avail_extended_virtual;
} MEMORYSTATUSEX;

/* GlobalMemoryStatusEx from /proc/meminfo: the machine's memory and what is
   available (MemTotal and MemAvailable), and with the swap added the commit
   room. The process's address space is not counted and reads 0. A length
   other than the structure's fails with ERROR_INVALID_PARAMETER, as on
   Windows. */
EXPORT BOOL GlobalMemoryStatusEx(MEMORYSTATUSEX *status)
{
    if (!status || status->length != sizeof(MEMORYSTATUSEX)) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    int64_t total = proc_kb("/proc/meminfo", "MemTotal"), avail = proc_kb("/proc/meminfo", "MemAvailable");
    int64_t swap = proc_kb("/proc/meminfo", "SwapTotal"), swap_free = proc_kb("/proc/meminfo", "SwapFree");
    if (total <= 0 || avail < 0) {
        errno = ERROR_ACCESS_DENIED;
        return 0;
    }
    memset((char *)status + 4, 0, sizeof(MEMORYSTATUSEX) - 4);
    status->memory_load = (DWORD)((total - avail) * 100 / total);
    status->total_phys = (uint64_t)total;
    status->avail_phys = (uint64_t)avail;
    status->total_page_file = (uint64_t)total + (uint64_t)(swap > 0 ? swap : 0);
    status->avail_page_file = (uint64_t)avail + (uint64_t)(swap_free > 0 ? swap_free : 0);
    errno = 0;
    return 1;
}

/* SYSTEM_POWER_STATUS (winbase.h). */
typedef struct
{
    unsigned char ac_line_status, battery_flag, battery_life_percent, system_status_flag;
    DWORD battery_life_time, battery_full_life_time;
} SYSTEM_POWER_STATUS;

/* GetSystemPowerStatus: the Raspberry Pi boards list no power supply in
   /sys/class/power_supply, so the box says the power source and the battery
   are unknown (255), as Windows says when it cannot tell, and PadForge
   writes "power source unknown". */
EXPORT BOOL GetSystemPowerStatus(SYSTEM_POWER_STATUS *status)
{
    if (!status) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    status->ac_line_status = 255;
    status->battery_flag = 255;
    status->battery_life_percent = 255;
    status->system_status_flag = 0;
    status->battery_life_time = 0xFFFFFFFFu;
    status->battery_full_life_time = 0xFFFFFFFFu;
    errno = 0;
    return 1;
}

/* GetGuiResources: the box draws no windows, so the count of window and
   drawing objects is 0 for any process, the answer Windows gives a process
   with none. */
EXPORT DWORD GetGuiResources(HANDLE process, DWORD flags)
{
    (void)process;
    (void)flags;
    errno = 0;
    return 0;
}

/* Displays, for PadForge's DisplayBounds (Common/Crosshairs/DisplayBounds.cs
   47-60), which TouchControllerService reads while InputService is built.
   The box has no display. EnumDisplayMonitors finds no monitor and returns
   TRUE, MonitorFromPoint finds none, and GetMonitorInfoW has no monitor to
   describe. DisplayBounds reads that as a rectangle of no size (lines 69-72
   and 101-106). */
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

/* The primary screen's width and height, which the Workshop and reWASD
   imports ask for to turn a cursor position or region into pixels
   (WorkshopProfileMaterializer.cs 260-261 and 773-774, RewasdTranslator.cs
   2164 at 87cb34a07). With no monitor both are 0, as in Wine (win32u/sysparams.c
   3407-3423 and 7158-7163), and PadForge places nothing on a screen of no
   size (WorkshopProfileMaterializer.cs 904 and 996). The Engine's reader of
   mice asks for more (RawInputListener.cs 764 and 2188): the size of all
   screens, which is 0 too, and whether the user swapped the buttons, which
   nobody did here. */
EXPORT int GetSystemMetrics(int index)
{
    (void)index;
    return 0;
}

/* The pointer's place, for the Source picker's Preview of a mouse family
   (MouseFamilyPreview.cs 326-339), which takes a failed read as no pointer.
   The box has no display and so no pointer, and the call fails as it does
   on Windows when the input desktop is not the caller's, with
   ERROR_ACCESS_DENIED (from memory). */
EXPORT BOOL GetCursorPos(POINT *point)
{
    (void)point;
    errno = ERROR_ACCESS_DENIED;
    return 0;
}

/* The pointer moved to a place on the screen, for the macro step Move Mouse
   to Screen Position (CursorControlService.cs 49-59 and 311-315). The box
   has no pointer, and the place is on the screen of the computer it plugs
   into, whose size the box cannot learn, so the call fails as GetCursorPos
   does. */
EXPORT BOOL SetCursorPos(int x, int y)
{
    (void)x;
    (void)y;
    errno = ERROR_ACCESS_DENIED;
    return 0;
}

/* Keys and mouse input for this computer's own desktop (SendInput in
   InputManager.Step4b.EvaluateMacros.cs and InputHookManager.cs). The box
   has no desktop. What a macro or a menu cell sends goes to the computer the
   box plugs into, through the box's own keyboard and mouse
   (model/shims/BoxInput.cs), which reads each batch just before this call.
   So every event counts as taken, also while that pair is not on the port:
   its events are dropped then, and it holds no key. PadForge takes a smaller
   count for a refusal by Windows and gives the releases again until they are
   taken (InputManager.NoteRefused). */
EXPORT DWORD SendInput(DWORD count, const void *inputs, int size)
{
    (void)inputs;
    (void)size;
    return count;
}

/* ---- user32: message-only windows, their queues, and Raw Input ---- */

/* The Engine reads keyboards and mice through Raw Input (RawInputListener.cs
   1779-1922): a message-only window, the keyboard and mouse usages
   registered to it with RIDEV_INPUTSINK, and each WM_INPUT record read with
   GetRawInputData. The touchpad and tablet readers make message-only windows
   of their own (PrecisionTouchpadReader.cs 1067-1135, WindowsTabletReader.cs
   251-300). The box has no window system, so this library keeps the part of
   one those readers use: window classes, message-only windows, a message
   queue for each thread, and the Raw Input calls, with the box's keyboards
   and mice read from evdev. Each call answers as Wine's does, at the lines
   cited with it.

   What the box leaves out. A window other than a message-only one (parent
   HWND_MESSAGE) is not made (ERROR_NOT_SUPPORTED), since the box has no
   window system. PadForge's overlays do not come here: the box draws them on
   its own display (model/screen). A window is sent none of the messages of
   its making or its end (WM_NCCREATE, WM_CREATE, WM_DESTROY), and none of the
   three readers' window procedures acts on them. GetMessageW takes no filter, which no caller passes.
   TranslateMessage translates nothing, since the box posts no WM_KEYDOWN,
   and DefWindowProcW returns 0.

   Raw Input lists the keyboards and mice from evdev and the other HID
   collections, media keys, precision touchpads and pens among them, from
   hidraw ("Raw Input: the HID collections", below).
   WM_INPUT_DEVICE_CHANGE goes to a usage registered with RIDEV_DEVNOTIFY,
   as Wine sends it (rawinput.c 603-625 and 648, queue.c 2138). The Engine
   registers its keyboards and mice without it and those HID collections
   with it. The Engine reads the lists in full on its first
   pass and after each device change its main window hears, and otherwise
   reads the handles every 15 s and the lists again when those moved
   (InputManager.Step1.UpdateDevices.cs 128-150, 179-215 and 555-571,
   RawInputListener.cs 857-874 at b09a9a31c). The box hears no device change
   (MainWindow.xaml.cs 6705), so a keyboard or mouse plugged in or pulled
   out shows on that 15 s look. The box never has the foreground, so a
   record goes only to a usage registered with RIDEV_INPUTSINK, with
   RIM_INPUTSINK in the message's wParam (queue.c 2139-2143). A key reaches
   the Linux console as well, except while a low-level hook is set, when the
   box grabs its keyboards and mice (SetWindowsHookExW). */

#define WM_QUIT 0x0012u
#define WM_INPUT_DEVICE_CHANGE 0x00FEu
#define WM_INPUT 0x00FFu
#define WM_KEYDOWN 0x0100u
#define WM_KEYUP 0x0101u
#define WM_SYSKEYDOWN 0x0104u
#define WM_SYSKEYUP 0x0105u
#define WM_LBUTTONDOWN 0x0201u
#define WM_LBUTTONUP 0x0202u
#define WM_RBUTTONDOWN 0x0204u
#define WM_RBUTTONUP 0x0205u
#define WM_MBUTTONDOWN 0x0207u
#define WM_MBUTTONUP 0x0208u
#define WM_XBUTTONDOWN 0x020Bu
#define WM_XBUTTONUP 0x020Cu
#define WH_KEYBOARD_LL 13
#define WH_MOUSE_LL 14
#define HC_ACTION 0
#define LLKHF_EXTENDED 0x01u
#define LLKHF_UP 0x80u
#define ERROR_ACCESS_DENIED 5
#define ERROR_INSUFFICIENT_BUFFER 122
#define ERROR_NOACCESS 998
#define ERROR_INVALID_WINDOW_HANDLE 1400
#define ERROR_INVALID_HOOK_HANDLE 1404
#define ERROR_CLASS_ALREADY_EXISTS 1410
#define ERROR_CLASS_DOES_NOT_EXIST 1411
#define ERROR_CLASS_HAS_WINDOWS 1412
#define ERROR_INVALID_FILTER_PROC 1427
#define ERROR_GLOBAL_ONLY_HOOK 1429
#define ERROR_NOT_ENOUGH_QUOTA 1816
#define HWND_MESSAGE ((HANDLE)(intptr_t)-3)
#define RIM_TYPEMOUSE 0u
#define RIM_TYPEKEYBOARD 1u
#define RIM_TYPEHID 2u
#define RIM_INPUTSINK 1
#define RIDEV_REMOVE 0x1u
#define RIDEV_INPUTSINK 0x100u
#define RIDEV_DEVNOTIFY 0x2000u
#define GIDC_ARRIVAL 1
#define GIDC_REMOVAL 2
#define RID_INPUT 0x10000003u
#define RID_HEADER 0x10000005u
#define RIDI_PREPARSEDDATA 0x20000005u
#define RIDI_DEVICENAME 0x20000007u
#define RIDI_DEVICEINFO 0x2000000Bu
#define RI_KEY_BREAK 0x1u
#define RI_KEY_E0 0x2u
#define RI_KEY_E1 0x4u
#define RI_MOUSE_WHEEL 0x0400u
#define RI_MOUSE_HORIZONTAL_WHEEL 0x0800u
#define MOUSE_MOVE_ABSOLUTE 0x1u
#define VK_LBUTTON 0x01
#define VK_RBUTTON 0x02
#define VK_MBUTTON 0x04
#define VK_XBUTTON1 0x05
#define VK_XBUTTON2 0x06
#define VK_CLEAR 0x0C
#define VK_SHIFT 0x10
#define VK_CONTROL 0x11
#define VK_MENU 0x12
#define VK_PRIOR 0x21
#define VK_NEXT 0x22
#define VK_END 0x23
#define VK_HOME 0x24
#define VK_LEFT 0x25
#define VK_UP 0x26
#define VK_RIGHT 0x27
#define VK_DOWN 0x28
#define VK_INSERT 0x2D
#define VK_DELETE 0x2E
#define VK_NUMPAD0 0x60
#define VK_DECIMAL 0x6E
#define VK_F10 0x79
#define VK_NUMLOCK 0x90
#define VK_LSHIFT 0xA0
#define VK_RSHIFT 0xA1
#define VK_LCONTROL 0xA2
#define VK_RCONTROL 0xA3
#define VK_LMENU 0xA4
#define VK_RMENU 0xA5

/* Wine sets no limit on a queue. This library stops one at 10,000 messages,
   so a pump that no longer reads cannot grow it without end. A post past the
   limit fails with ERROR_NOT_ENOUGH_QUOTA, and a record past it is
   dropped. */
#define QUEUE_LIMIT 10000u

typedef intptr_t (*WNDPROC)(HANDLE window, uint32_t message, intptr_t wparam, intptr_t lparam);

typedef struct
{
    uint32_t cbSize, style;
    WNDPROC lpfnWndProc;
    int32_t cbClsExtra, cbWndExtra;
    HANDLE hInstance, hIcon, hCursor, hbrBackground;
    const WCHAR *lpszMenuName, *lpszClassName;
    HANDLE hIconSm;
} WNDCLASSEXW;

typedef struct
{
    HANDLE hwnd;
    uint32_t message;
    intptr_t wParam, lParam;
    uint32_t time;
    POINT pt;
    uint32_t lPrivate;
} MSG;

typedef struct
{
    uint32_t dwType, dwSize;
    HANDLE hDevice;
    intptr_t wParam;
} RAWINPUTHEADER;

typedef struct
{
    uint16_t MakeCode, Flags, Reserved, VKey;
    uint32_t Message, ExtraInformation;
} RAWKEYBOARD;

typedef struct
{
    uint16_t usFlags, pad;
    uint16_t usButtonFlags, usButtonData;
    uint32_t ulRawButtons;
    int32_t lLastX, lLastY;
    uint32_t ulExtraInformation;
} RAWMOUSE;

typedef struct
{
    uint16_t usUsagePage, usUsage;
    uint32_t dwFlags;
    HANDLE hwndTarget;
} RAWINPUTDEVICE;

typedef struct
{
    HANDLE hDevice;
    uint32_t dwType;
} RAWINPUTDEVICELIST;

typedef struct
{
    uint32_t cbSize, dwType;
    union
    {
        struct
        {
            uint32_t dwId, dwNumberOfButtons, dwSampleRate;
            int32_t fHasHorizontalWheel;
        } mouse;
        struct
        {
            uint32_t dwType, dwSubType, dwKeyboardMode, dwNumberOfFunctionKeys, dwNumberOfIndicators,
                dwNumberOfKeysTotal;
        } keyboard;
        struct
        {
            uint32_t dwVendorId, dwProductId, dwVersionNumber;
            uint16_t usUsagePage, usUsage;
        } hid;
    } u;
} RID_DEVICE_INFO;

typedef struct
{
    uint32_t Size;
    uint16_t VendorID, ProductID, VersionNumber;
} HIDD_ATTRIBUTES;

typedef intptr_t (*HOOKPROC)(int code, intptr_t wparam, intptr_t lparam);

typedef struct
{
    uint32_t vkCode, scanCode, flags, time;
    uintptr_t dwExtraInfo;
} KBDLLHOOKSTRUCT;

typedef struct
{
    POINT pt;
    uint32_t mouseData, flags, time;
    uintptr_t dwExtraInfo;
} MSLLHOOKSTRUCT;

/* The sizes PadForge's declarations give these structures on a 64-bit
   build (RawInputListener.cs 83-206). */
_Static_assert(sizeof(WNDCLASSEXW) == 80, "WNDCLASSEXW");
_Static_assert(sizeof(MSG) == 48, "MSG");
_Static_assert(sizeof(RAWINPUTHEADER) == 24, "RAWINPUTHEADER");
_Static_assert(sizeof(RAWKEYBOARD) == 16, "RAWKEYBOARD");
_Static_assert(sizeof(RAWMOUSE) == 24, "RAWMOUSE");
_Static_assert(sizeof(RAWINPUTDEVICE) == 16, "RAWINPUTDEVICE");
_Static_assert(sizeof(RAWINPUTDEVICELIST) == 16, "RAWINPUTDEVICELIST");
_Static_assert(sizeof(RID_DEVICE_INFO) == 32, "RID_DEVICE_INFO");
_Static_assert(sizeof(HIDD_ATTRIBUTES) == 12, "HIDD_ATTRIBUTES");
/* And those of the hook structures (InputHookManager.cs 192-211). */
_Static_assert(sizeof(KBDLLHOOKSTRUCT) == 24, "KBDLLHOOKSTRUCT");
_Static_assert(sizeof(MSLLHOOKSTRUCT) == 32, "MSLLHOOKSTRUCT");

struct wclass
{
    struct wclass *next;
    WCHAR *name;
    uint16_t atom;
    WNDPROC proc;
    int windows;
};

struct record
{
    uint32_t id, type;
    HANDLE device;
    union
    {
        RAWKEYBOARD keyboard;
        RAWMOUSE mouse;
    } data;
    uint32_t hid_size; /* a RIM_TYPEHID record's report, which follows */
    uint8_t hid[];
};

struct qmsg
{
    struct qmsg *next;
    HANDLE hwnd;
    uint32_t message, time;
    intptr_t wparam, lparam;
    struct record *record;
};

struct queue
{
    struct queue *next;
    DWORD thread;
    struct qmsg *head, *tail;
    unsigned count;
    pthread_cond_t ready;
    struct record *current; /* the record of the last WM_INPUT GetMessageW returned */
    struct hookcall *calls, *calls_tail; /* the hook calls its thread is to run */
    int hung; /* a hook call its caller stopped waiting for is still running */
};

struct window
{
    struct window *next;
    HANDLE hwnd;
    struct wclass *cls;
    struct queue *queue; /* its thread's */
};

struct notice
{
    struct notice *next;
};

/* A low-level hook, which the thread that set it runs. */
struct hook
{
    struct hook *next;
    uintptr_t handle;
    int id;
    HOOKPROC proc;
    struct queue *queue;
};

#define CALL_QUEUED 0
#define CALL_RUNNING 1
#define CALL_DONE 2

/* One call of a hook, queued for the hook's thread. */
struct hookcall
{
    struct hookcall *next;
    struct queue *queue;
    uintptr_t hook;
    HOOKPROC proc;
    intptr_t wparam, result;
    union
    {
        KBDLLHOOKSTRUCT keyboard;
        MSLLHOOKSTRUCT mouse;
    } data;
    int state;     /* CALL_QUEUED, CALL_RUNNING or CALL_DONE */
    int abandoned; /* its caller stopped waiting, so the hook's thread frees it */
};

/* One evdev node: a keyboard, a mouse, both, or a precision touchpad. */
struct pad;
struct node
{
    struct node *next;
    uint64_t id; /* its key in the reader's epoll set, from 1 */
    int fd;
    char name[16]; /* "eventN" */
    int keyboard, mouse, absolute, high_res_wheel, high_res_hwheel;
    HANDLE keyboard_handle, mouse_handle;
    WCHAR *keyboard_path, *mouse_path, *product;
    uint16_t vid, pid, version;
    int dropping;          /* after SYN_DROPPED, until the next SYN_REPORT */
    uint8_t held_vk[256];  /* for each key code, the virtual key its make set, or 0 */
    uint8_t held_buttons;  /* a bit for each entry of mouse_buttons */
    uint16_t button_flags; /* this frame's */
    int32_t dx, dy, wheel, hwheel, ax, ay, ax_min, ax_max, ay_min, ay_max;
    int moved;
    int grabbable;         /* neither udev nor SDL would take it for a joystick */
    int mirror;            /* its uinput copy while a hook is set, or -1 */
    int asker;             /* a second descriptor, open since its first grab (keys_down), or -1 */
    int no_mirror;         /* the copy could not be made, so it is not tried again */
    int grabbed, draining; /* the grab, and the read of what came before it */
    uint8_t mirror_keys[KEY_CNT / 8]; /* the keys the copy has down */
    struct pad *pad;       /* a precision touchpad's pointer, or NULL */
    uint8_t told_keys[32]; /* the keys that are down in the list for a program (struct box_input) */
    uint8_t told_buttons;  /* and its buttons, a bit for each entry of mouse_buttons */
    uint8_t clicks[16];    /* this frame's buttons: the entry, and 0x80 for a press */
    unsigned clicked;
    int extra_keys;        /* keys for that list on a node that is no keyboard */
};

static pthread_mutex_t ui = PTHREAD_MUTEX_INITIALIZER;
static struct wclass *classes;
static struct window *windows;
static struct queue *queues;
static struct notice *notices;
static struct node *nodes; /* in the order they were found */
/* The hidraw nodes and their collections ("Raw Input: the HID
   collections", below). */
struct hidnode;
struct rawhid;
static struct hidnode *hidnodes;
static struct rawhid *find_collection(HANDLE handle, struct hidnode **node);
static uint32_t list_collections(RAWINPUTDEVICELIST *list, uint32_t at, uint32_t room);
static uint32_t collection_info(HANDLE handle, uint32_t command, void *data, uint32_t have);
static void announce_collections(const RAWINPUTDEVICE *registration);
static int collection_node(const WCHAR *path, char *node, size_t size);
static uintptr_t next_hwnd = 0x100010;
static uintptr_t next_device = 0x10001;
static uint64_t next_node = 1;
static uint32_t next_record = 1;
static RAWINPUTDEVICE registrations[64];
static unsigned registration_count;
/* For each virtual key: 0x80 down, 0x40 pressed since GetAsyncKeyState last
   read it, 0x01 toggled. Wine's desktop key state (queue.c 1610-1680). */
static uint8_t keystate[256];
static int alt_pressed;
static pthread_key_t queue_key;
static pthread_once_t queue_key_once = PTHREAD_ONCE_INIT;
static pthread_once_t reader_once = PTHREAD_ONCE_INIT;
static int reader_epoll = -1, reader_inotify = -1;
/* An eventfd that asks the reader to grab its devices or let them go. */
static int reader_wake = -1;
static struct hook *hooks; /* newest first */
static uintptr_t next_hook = 1;
/* The hook this thread is running, for CallNextHookEx. */
static __thread uintptr_t current_hook;

static size_t wide_len(const WCHAR *s)
{
    size_t n = 0;
    while (s[n])
        n++;
    return n;
}

static WCHAR *wide_copy(const WCHAR *s)
{
    size_t n = wide_len(s) + 1;
    WCHAR *c = malloc(n * sizeof *c);
    if (c)
        memcpy(c, s, n * sizeof *c);
    return c;
}

/* Class names and device paths match without regard to case, as Wine's atom
   table matches names (atom.c 255). The names here are ASCII. */
static int wide_equal(const WCHAR *a, const WCHAR *b)
{
    for (;; a++, b++) {
        WCHAR x = *a, y = *b;
        if (x >= 'a' && x <= 'z')
            x -= 'a' - 'A';
        if (y >= 'a' && y <= 'z')
            y -= 'a' - 'A';
        if (x != y)
            return 0;
        if (!x)
            return 1;
    }
}

static uint32_t tick_ms(void)
{
    return (uint32_t)(mono_ns() / 1000000);
}

/* GetTickCount, the clock of the messages and of the hooks' events. PadForge's
   keyboard hook reads it when it starts, and tells a held key's repeat from a
   new press by it (InputHookManager.cs 296, 868 and 954). */
EXPORT DWORD GetTickCount(void)
{
    return tick_ms();
}

/* Caller holds ui. A class by name, or by an atom below 0x10000. */
static struct wclass *find_class(const WCHAR *name)
{
    uintptr_t atom = (uintptr_t)name;
    for (struct wclass *c = classes; c; c = c->next)
        if (atom < 0x10000 ? c->atom == atom : wide_equal(c->name, name))
            return c;
    return NULL;
}

/* Caller holds ui. */
static struct window *find_window(HANDLE hwnd)
{
    for (struct window *w = windows; w; w = w->next)
        if (w->hwnd == hwnd)
            return w;
    return NULL;
}

static void queue_gone(void *p);
static int unhook(struct queue *q, uintptr_t handle);

static void make_queue_key(void)
{
    pthread_key_create(&queue_key, queue_gone);
}

/* Caller holds ui. The calling thread's queue, made when make is set: a
   thread gets its queue from its first window call, as on Windows. */
static struct queue *own_queue(int make)
{
    pthread_once(&queue_key_once, make_queue_key);
    struct queue *q = pthread_getspecific(queue_key);
    if (q || !make)
        return q;
    q = calloc(1, sizeof *q);
    if (!q)
        return NULL;
    if (pthread_setspecific(queue_key, q)) {
        free(q);
        return NULL;
    }
    pthread_cond_init(&q->ready, NULL);
    q->thread = (DWORD)syscall(SYS_gettid);
    q->next = queues;
    queues = q;
    return q;
}

static void free_message(struct qmsg *m)
{
    free(m->record);
    free(m);
}

/* Caller holds ui. The record, when there is one, becomes the queue's. */
static int post(struct queue *q, HANDLE hwnd, uint32_t message, intptr_t wparam, intptr_t lparam,
                struct record *record)
{
    if (q->count >= QUEUE_LIMIT) {
        errno = ERROR_NOT_ENOUGH_QUOTA;
        return 0;
    }
    struct qmsg *m = malloc(sizeof *m);
    if (!m) {
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return 0;
    }
    m->next = NULL;
    m->hwnd = hwnd;
    m->message = message;
    m->time = tick_ms();
    m->wparam = wparam;
    m->lparam = lparam;
    m->record = record;
    if (q->tail)
        q->tail->next = m;
    else
        q->head = m;
    q->tail = m;
    q->count++;
    pthread_cond_signal(&q->ready);
    return 1;
}

/* Caller holds ui. The window's posted messages go with it. */
static void destroy_window(struct window *w)
{
    struct queue *q = w->queue;
    struct qmsg **p = &q->head, *last = NULL;
    while (*p) {
        struct qmsg *m = *p;
        if (m->hwnd == w->hwnd) {
            *p = m->next;
            q->count--;
            free_message(m);
        } else {
            last = m;
            p = &m->next;
        }
    }
    q->tail = last;
    w->cls->windows--;
    for (struct window **pp = &windows; *pp; pp = &(*pp)->next)
        if (*pp == w) {
            *pp = w->next;
            break;
        }
    free(w);
}

/* A thread's end takes its windows and its queue, as on Windows. */
static void queue_gone(void *p)
{
    struct queue *q = p;
    pthread_mutex_lock(&ui);
    for (struct window *w = windows, *next; w; w = next) {
        next = w->next;
        if (w->queue == q)
            destroy_window(w);
    }
    for (struct queue **pp = &queues; *pp; pp = &(*pp)->next)
        if (*pp == q) {
            *pp = q->next;
            break;
        }
    while (q->head) {
        struct qmsg *m = q->head;
        q->head = m->next;
        free_message(m);
    }
    free(q->current);
    unhook(q, 0);
    pthread_mutex_unlock(&ui);
    pthread_cond_destroy(&q->ready);
    free(q);
}

/* RegisterClassExW, as Wine's NtUserRegisterClassExWOW (win32u class.c
   601-606) and the server's create_class (server class.c 205-283): a
   WNDCLASSEXW of its own size and no negative extra bytes, the name copied,
   ERROR_CLASS_ALREADY_EXISTS for a name already registered, and the lowest
   free atom from 0xC001, 0xC000 being reserved (atom.c 192-199). */
EXPORT uint16_t RegisterClassExW(const WNDCLASSEXW *wc)
{
    if (!wc || wc->cbSize != sizeof *wc || wc->cbClsExtra < 0 || wc->cbWndExtra < 0 ||
        (uintptr_t)wc->lpszClassName < 0x10000) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    WCHAR *name = wide_copy(wc->lpszClassName);
    if (!name) {
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return 0;
    }
    pthread_mutex_lock(&ui);
    if (find_class(name)) {
        pthread_mutex_unlock(&ui);
        free(name);
        errno = ERROR_CLASS_ALREADY_EXISTS;
        return 0;
    }
    uint16_t atom = 0;
    for (uint32_t a = 0xC001; a <= 0xFFFF && !atom; a++) {
        struct wclass *c = classes;
        while (c && c->atom != a)
            c = c->next;
        if (!c)
            atom = (uint16_t)a;
    }
    struct wclass *c = atom ? calloc(1, sizeof *c) : NULL;
    if (!c || !own_queue(1)) {
        pthread_mutex_unlock(&ui);
        free(c);
        free(name);
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return 0;
    }
    c->name = name;
    c->atom = atom;
    c->proc = wc->lpfnWndProc;
    c->next = classes;
    classes = c;
    pthread_mutex_unlock(&ui);
    errno = 0;
    return atom;
}

/* UnregisterClassW, by name or by atom, as the server's destroy_class
   (server class.c 288-300): ERROR_CLASS_DOES_NOT_EXIST for no such class,
   and ERROR_CLASS_HAS_WINDOWS while a window of it is left. */
EXPORT BOOL UnregisterClassW(const WCHAR *class_name, HANDLE instance)
{
    (void)instance;
    pthread_mutex_lock(&ui);
    struct wclass *c = find_class(class_name);
    if (!c || c->windows) {
        pthread_mutex_unlock(&ui);
        errno = c ? ERROR_CLASS_HAS_WINDOWS : ERROR_CLASS_DOES_NOT_EXIST;
        return 0;
    }
    for (struct wclass **p = &classes; *p; p = &(*p)->next)
        if (*p == c) {
            *p = c->next;
            break;
        }
    pthread_mutex_unlock(&ui);
    free(c->name);
    free(c);
    errno = 0;
    return 1;
}

/* CreateWindowExW makes a message-only window, owned by the calling thread,
   of a class given by name or by atom. */
EXPORT HANDLE CreateWindowExW(DWORD ex_style, const WCHAR *class_name, const WCHAR *window_name, DWORD style, int x,
                              int y, int width, int height, HANDLE parent, HANDLE menu, HANDLE instance, void *param)
{
    (void)ex_style;
    (void)window_name;
    (void)style;
    (void)x;
    (void)y;
    (void)width;
    (void)height;
    (void)menu;
    (void)instance;
    (void)param;
    if (parent != HWND_MESSAGE) {
        errno = ERROR_NOT_SUPPORTED;
        return NULL;
    }
    pthread_mutex_lock(&ui);
    struct wclass *c = find_class(class_name);
    if (!c) {
        pthread_mutex_unlock(&ui);
        errno = ERROR_CANNOT_FIND_WND_CLASS;
        return NULL;
    }
    struct queue *q = own_queue(1);
    struct window *w = q ? malloc(sizeof *w) : NULL;
    if (!w) {
        pthread_mutex_unlock(&ui);
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return NULL;
    }
    HANDLE hwnd = (HANDLE)next_hwnd;
    next_hwnd += 0x10;
    w->hwnd = hwnd;
    w->cls = c;
    w->queue = q;
    c->windows++;
    w->next = windows;
    windows = w;
    pthread_mutex_unlock(&ui);
    errno = 0;
    return hwnd;
}

/* DestroyWindow destroys only a window of the calling thread, and answers
   ERROR_ACCESS_DENIED for any other handle, as Wine's user_destroy_window
   does (window.c 5458-5466). Each reader destroys its window on the thread
   that made it (RawInputListener.cs 1789 at b09a9a31c, PrecisionTouchpadReader.cs 1126,
   WindowsTabletReader.cs 294). */
EXPORT BOOL DestroyWindow(HANDLE hwnd)
{
    pthread_mutex_lock(&ui);
    struct window *w = find_window(hwnd);
    if (!w || w->queue != own_queue(0)) {
        pthread_mutex_unlock(&ui);
        errno = ERROR_ACCESS_DENIED;
        return 0;
    }
    destroy_window(w);
    pthread_mutex_unlock(&ui);
    errno = 0;
    return 1;
}

/* PostMessageW, as Wine's NtUserPostMessage (message.c 4686-4716): no window
   posts to the calling thread (4709), and an unknown window fails with
   ERROR_INVALID_WINDOW_HANDLE. The box has no top-level windows to
   broadcast to. */
EXPORT BOOL PostMessageW(HANDLE hwnd, uint32_t message, intptr_t wparam, intptr_t lparam)
{
    pthread_mutex_lock(&ui);
    struct window *w = hwnd ? find_window(hwnd) : NULL;
    struct queue *q = hwnd ? (w ? w->queue : NULL) : own_queue(1);
    if (!q) {
        pthread_mutex_unlock(&ui);
        errno = hwnd ? ERROR_INVALID_WINDOW_HANDLE : ERROR_NOT_ENOUGH_MEMORY;
        return 0;
    }
    int ok = post(q, hwnd, message, wparam, lparam, NULL);
    pthread_mutex_unlock(&ui);
    if (ok)
        errno = 0;
    return ok;
}

/* PostThreadMessageW: a thread with no queue fails with
   ERROR_INVALID_PARAMETER, as Wine's server answers (queue.c 3147-3162). */
EXPORT BOOL PostThreadMessageW(DWORD thread, uint32_t message, intptr_t wparam, intptr_t lparam)
{
    pthread_mutex_lock(&ui);
    struct queue *q = queues;
    while (q && q->thread != thread)
        q = q->next;
    int ok = q && post(q, NULL, message, wparam, lparam, NULL);
    pthread_mutex_unlock(&ui);
    if (!q)
        errno = ERROR_INVALID_PARAMETER;
    else if (ok)
        errno = 0;
    return ok;
}

static void run_call(struct queue *q);

/* GetMessageW waits for the thread's next message and returns FALSE for
   WM_QUIT (message.c 3611-3642). A WM_INPUT's record becomes the thread's,
   the one GetRawInputData reads, in place of the one before, and the
   message's lParam is its id (process_rawinput_message, rawinput.c
   568-597). While it waits, it runs the calls of the thread's low-level
   hooks and goes on waiting, as Wine's peek_message runs a MSG_HOOK_LL
   message and answers it (message.c 3103-3141). */
EXPORT BOOL GetMessageW(MSG *msg, HANDLE hwnd, uint32_t first, uint32_t last)
{
    if (!msg) {
        errno = ERROR_NOACCESS;
        return -1;
    }
    if (hwnd || first || last) {
        errno = ERROR_INVALID_PARAMETER;
        return -1;
    }
    pthread_mutex_lock(&ui);
    struct queue *q = own_queue(1);
    if (!q) {
        pthread_mutex_unlock(&ui);
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return -1;
    }
    for (;;) {
        while (!q->head && !q->calls)
            pthread_cond_wait(&q->ready, &ui);
        if (!q->calls)
            break;
        run_call(q);
    }
    struct qmsg *m = q->head;
    q->head = m->next;
    if (!q->head)
        q->tail = NULL;
    q->count--;
    if (m->record) {
        free(q->current);
        q->current = m->record;
        m->record = NULL;
    }
    pthread_mutex_unlock(&ui);
    msg->hwnd = m->hwnd;
    msg->message = m->message;
    msg->wParam = m->wparam;
    msg->lParam = m->lparam;
    msg->time = m->time;
    msg->pt.x = msg->pt.y = 0;
    msg->lPrivate = 0;
    free(m);
    errno = 0;
    return msg->message != WM_QUIT;
}

/* DispatchMessageW calls the window's procedure outside the lock. A thread
   message returns 0, and an unknown window fails with
   ERROR_INVALID_WINDOW_HANDLE (message.c 4034-4069). */
EXPORT intptr_t DispatchMessageW(const MSG *msg)
{
    if (!msg || !msg->hwnd)
        return 0;
    pthread_mutex_lock(&ui);
    struct window *w = find_window(msg->hwnd);
    WNDPROC proc = w ? w->cls->proc : NULL;
    pthread_mutex_unlock(&ui);
    if (!w) {
        errno = ERROR_INVALID_WINDOW_HANDLE;
        return 0;
    }
    return proc ? proc(msg->hwnd, msg->message, msg->wParam, msg->lParam) : 0;
}

EXPORT BOOL TranslateMessage(const MSG *msg)
{
    (void)msg;
    return 0;
}

EXPORT intptr_t DefWindowProcW(HANDLE hwnd, uint32_t message, intptr_t wparam, intptr_t lparam)
{
    (void)hwnd;
    (void)message;
    (void)wparam;
    (void)lparam;
    return 0;
}

/* RegisterDeviceNotificationW, for the tablet reader (WindowsTabletReader.cs
   271): a handle that is never notified. The reader registers its usages
   with RIDEV_DEVNOTIFY too (268 and 381), and hears of a pen that comes or
   leaves through WM_INPUT_DEVICE_CHANGE (309-322). */
EXPORT HANDLE RegisterDeviceNotificationW(HANDLE recipient, const void *filter, DWORD flags)
{
    (void)recipient;
    (void)filter;
    (void)flags;
    struct notice *n = malloc(sizeof *n);
    if (!n) {
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return NULL;
    }
    pthread_mutex_lock(&ui);
    n->next = notices;
    notices = n;
    pthread_mutex_unlock(&ui);
    errno = 0;
    return n;
}

EXPORT BOOL UnregisterDeviceNotification(HANDLE handle)
{
    pthread_mutex_lock(&ui);
    for (struct notice **p = &notices; *p; p = &(*p)->next)
        if (*p == handle) {
            struct notice *n = *p;
            *p = n->next;
            pthread_mutex_unlock(&ui);
            free(n);
            errno = 0;
            return 1;
        }
    pthread_mutex_unlock(&ui);
    errno = ERROR_INVALID_HANDLE;
    return 0;
}

static void start_reader(void);

/* Caller may hold ui. Asks the reader to grab its devices or let them go
   (sync_grab). */
static void wake_reader(void)
{
    if (reader_wake >= 0) {
        uint64_t one = 1;
        ssize_t n = write(reader_wake, &one, sizeof one);
        (void)n;
    }
}

/* Caller holds ui. Takes a hook call off its queue. */
static void unlink_call(struct hookcall *c)
{
    struct queue *q = c->queue;
    struct hookcall *last = NULL;
    for (struct hookcall **p = &q->calls; *p; last = *p, p = &(*p)->next)
        if (*p == c) {
            p[0] = c->next;
            if (q->calls_tail == c)
                q->calls_tail = last;
            return;
        }
}

/* Caller holds ui, which it drops while the hook runs. Runs the first of
   the queue's hook calls on this thread, the hook's own, with HC_ACTION
   and the event's message, and answers it, as Wine's peek_message does
   (message.c 3103-3141). */
static void run_call(struct queue *q)
{
    struct hookcall *c = q->calls;
    q->calls = c->next;
    if (!q->calls)
        q->calls_tail = NULL;
    c->state = CALL_RUNNING;
    pthread_mutex_unlock(&ui);
    uintptr_t outer = current_hook;
    current_hook = c->hook;
    intptr_t result = c->proc(HC_ACTION, c->wparam, (intptr_t)&c->data);
    current_hook = outer;
    pthread_mutex_lock(&ui);
    if (c->abandoned) {
        q->hung = 0;
        free(c);
        return;
    }
    c->result = result;
    c->state = CALL_DONE;
    pthread_cond_broadcast(&hook_done);
}

/* Caller holds ui, which the wait drops. Has hook h's thread run it with
   the message and the hook structure, and returns its answer. A hook that
   gives none in 2 s is passed over and its event goes on, as Wine's server
   waits 2,000 ms for a low-level hook (queue.c 1921-1957) and queues the
   event when the hook does not answer (928-935). Until that call ends, the
   thread's hooks are passed over at once. Wine passes over a hook thread
   only once its queue holds a message the thread has not looked at for
   5 s (is_queue_hung, queue.c 1243-1248, used at 1931). PadForge's hook
   thread does nothing but wait in GetMessageW (InputHookManager.cs
   783-786 at b09a9a31c), so only a hook that has stopped answering meets either test. */
static intptr_t call_hook(struct hook *h, intptr_t wparam, const void *data, size_t size)
{
    if (h->queue->hung)
        return 0;
    struct hookcall *c = calloc(1, sizeof *c);
    if (!c)
        return 0;
    c->queue = h->queue;
    c->hook = h->handle;
    c->proc = h->proc;
    c->wparam = wparam;
    memcpy(&c->data, data, size);
    if (c->queue->calls_tail)
        c->queue->calls_tail->next = c;
    else
        c->queue->calls = c;
    c->queue->calls_tail = c;
    pthread_cond_signal(&c->queue->ready);
    struct timespec deadline;
    clock_gettime(CLOCK_MONOTONIC, &deadline);
    deadline.tv_sec += 2;
    while (c->state != CALL_DONE)
        if (pthread_cond_timedwait(&hook_done, &ui, &deadline) == ETIMEDOUT && c->state != CALL_DONE) {
            if (c->state == CALL_RUNNING) {
                c->abandoned = 1;
                c->queue->hung = 1;
            } else {
                unlink_call(c);
                free(c);
            }
            return 0;
        }
    intptr_t result = c->result;
    free(c);
    return result;
}

/* Caller holds ui. The newest hook of the kind, which Windows calls first,
   as Wine's server puts a new hook at the head of its chain (hook.c
   152), or NULL. */
static struct hook *first_hook(int id)
{
    struct hook *h = hooks;
    while (h && h->id != id)
        h = h->next;
    return h;
}

/* Caller holds ui. Removes the hook with this handle, or every hook of
   queue q when q is given, as a thread's end removes its hooks (Wine:
   hook.c 347, queue.c 325). Calls of a removed hook still queued are
   answered with 0, so their events go on. When no hook is left, the
   reader lets its devices go. Returns how many were removed. */
static int unhook(struct queue *q, uintptr_t handle)
{
    int removed = 0;
    for (struct hook **p = &hooks; *p;) {
        struct hook *h = *p;
        if (q ? h->queue != q : !handle || h->handle != handle) {
            p = &h->next;
            continue;
        }
        p[0] = h->next;
        for (struct hookcall *c = h->queue->calls, *next; c; c = next) {
            next = c->next;
            if (c->hook == h->handle) {
                unlink_call(c);
                c->result = 0;
                c->state = CALL_DONE;
            }
        }
        free(h);
        removed++;
    }
    if (removed) {
        pthread_cond_broadcast(&hook_done);
        if (!hooks)
            wake_reader();
    }
    return removed;
}

/* SetWindowsHookExW, for InputHookManager's thread (InputHookManager.cs
   51-57 and 787-835), which PadForge starts when a mapping holds a key, a
   mouse button, movement or a wheel back from the computer, or a layer or
   chord needs the hooks (InputService.cs 17099-17116 and 17129-17134 at 87cb34a07). It
   checks its arguments as Wine's NtUserSetWindowsHookEx does (hook.c 78-116):
   no procedure is ERROR_INVALID_FILTER_PROC, and a low-level hook for one
   thread is ERROR_GLOBAL_ONLY_HOOK. A low-level hook needs no module. Any
   kind but WH_KEYBOARD_LL and WH_MOUSE_LL is refused with
   ERROR_NOT_SUPPORTED, since nothing on the box sets one.

   The hook runs on the thread that set it, inside its GetMessageW. The
   reader calls the newest hook of the kind for each key's make, repeat and
   break and for each press and release of a mouse button, with HC_ACTION,
   the event's message and its hook structure, as Wine's server sends them
   (queue.c 2175-2307 and 2329-2492) and its client fills them (message.c
   3103-3141): the key's own virtual key, with left and right told apart and
   the numpad's digits under NumLock, its scan code's low byte (pass_key),
   and LLKHF_EXTENDED for an E0 key, Num Lock and the right Shift and
   LLKHF_UP for a break, and for an X button its number in the high word of
   mouseData. The point is 0,0, since the box has no pointer (GetCursorPos),
   and no event carries extra information. Motion and the wheels call no hook.
   PadForge's mouse hook can hold them back from the screen
   (InputHookManager.cs 1098-1107), and the box shows none. Raw Input reports
   them to PadForge either way (MouseMotionConsume.cs 86-92). Like Wine
   (queue.c 2475-2484), the box sets no LLKHF_ALTDOWN.

   A nonzero answer holds the event back: no record of it is sent and the
   key state keeps the key as it was, as on Windows, where the hook runs
   before Raw Input sees a key, which PadForge's hook relies on
   (InputHookManager.cs 737-739 and 765-766). A mouse button the hook holds
   back still makes a record on Windows (MouseMotionConsume.cs 86-92) and none
   here. PadForge reads it from the hook as well (SdlMouseWrapper.cs 188).
   Wine sends the record first (queue.c 2453-2465 and 2489).

   While a low-level hook is set, the reader grabs each keyboard and mouse
   it lists and passes every event the hooks let through to a copy of the
   device, which the Linux console reads in its place (sync_grab). A device
   that cannot be grabbed, or one udev or SDL could take for a joystick,
   still reaches the console with every key. A process that ends without
   letting them go hands them back as well: the kernel ends a grab with its
   descriptor (evdev.c 431-442) and removes a copy with its uinput
   descriptor (uinput.c 775-783).

   The call makes the calling thread's queue, as Windows does on a thread's
   first call into its window system (ReactOS: traphdlr.c 1780-1791,
   win32.c 88-95, main.c 930-943 and 543), so the thread waits in
   GetMessageW and Stop's WM_QUIT finds it (InputHookManager.cs 620-628). */
EXPORT HANDLE SetWindowsHookExW(int id, void *proc, HANDLE module, DWORD thread)
{
    (void)module;
    pthread_mutex_lock(&ui);
    struct queue *q = own_queue(1);
    pthread_mutex_unlock(&ui);
    if (!proc) {
        errno = ERROR_INVALID_FILTER_PROC;
        return NULL;
    }
    if (thread && (id == WH_KEYBOARD_LL || id == WH_MOUSE_LL)) {
        errno = ERROR_GLOBAL_ONLY_HOOK;
        return NULL;
    }
    if (id != WH_KEYBOARD_LL && id != WH_MOUSE_LL) {
        errno = ERROR_NOT_SUPPORTED;
        return NULL;
    }
    struct hook *h = q ? calloc(1, sizeof *h) : NULL;
    if (!h) {
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return NULL;
    }
    start_reader();
    pthread_mutex_lock(&ui);
    h->id = id;
    h->proc = (HOOKPROC)proc;
    h->queue = q;
    h->handle = next_hook++;
    h->next = hooks;
    hooks = h;
    uintptr_t handle = h->handle;
    wake_reader();
    pthread_mutex_unlock(&ui);
    errno = 0;
    return (HANDLE)handle;
}

/* UnhookWindowsHookEx, as Wine's (hook.c 147-160): a handle that names no
   hook is ERROR_INVALID_HOOK_HANDLE. */
EXPORT BOOL UnhookWindowsHookEx(HANDLE handle)
{
    pthread_mutex_lock(&ui);
    int removed = unhook(NULL, (uintptr_t)handle);
    pthread_mutex_unlock(&ui);
    if (!removed) {
        errno = ERROR_INVALID_HOOK_HANDLE;
        return 0;
    }
    errno = 0;
    return 1;
}

/* CallNextHookEx, as Wine's (hook.c 362-393): the hook after the one this
   thread is running, of its kind, is called with the same arguments, and
   with none after it the answer is 0. Like Wine, it finds the running hook
   itself and does not read the handle it is given. A next hook of another
   thread is run on that thread, as the reader runs one. */
EXPORT intptr_t CallNextHookEx(HANDLE handle, int code, intptr_t wparam, intptr_t lparam)
{
    (void)handle;
    pthread_mutex_lock(&ui);
    struct hook *h = hooks;
    while (h && h->handle != current_hook)
        h = h->next;
    struct hook *next = h ? h->next : NULL;
    while (next && next->id != h->id)
        next = next->next;
    if (!next) {
        pthread_mutex_unlock(&ui);
        return 0;
    }
    if (next->queue != own_queue(0)) {
        intptr_t result = call_hook(next, wparam, (const void *)lparam,
                                    next->id == WH_KEYBOARD_LL ? sizeof(KBDLLHOOKSTRUCT) : sizeof(MSLLHOOKSTRUCT));
        pthread_mutex_unlock(&ui);
        return result;
    }
    HOOKPROC proc = next->proc;
    uintptr_t outer = current_hook;
    current_hook = next->handle;
    pthread_mutex_unlock(&ui);
    intptr_t result = proc(code, wparam, lparam);
    current_hook = outer;
    return result;
}

/* ---- Raw Input: the keyboards and mice, read from evdev ---- */

/* RegisterRawInputDevices, as Wine's (rawinput.c 627-700): an element of its
   own size, RIDEV_INPUTSINK only with a window and RIDEV_REMOVE only
   without, and one registration for each usage, which a later one replaces
   and RIDEV_REMOVE takes away. */
EXPORT BOOL RegisterRawInputDevices(const RAWINPUTDEVICE *devices, uint32_t count, uint32_t size)
{
    if (size != sizeof(RAWINPUTDEVICE)) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    if (!devices && count) {
        errno = ERROR_NOACCESS;
        return 0;
    }
    for (uint32_t i = 0; i < count; i++)
        if (((devices[i].dwFlags & RIDEV_INPUTSINK) && !devices[i].hwndTarget) ||
            ((devices[i].dwFlags & RIDEV_REMOVE) && devices[i].hwndTarget)) {
            errno = ERROR_INVALID_PARAMETER;
            return 0;
        }
    start_reader();
    pthread_mutex_lock(&ui);
    for (uint32_t i = 0; i < count; i++) {
        unsigned at = 0;
        while (at < registration_count && (registrations[at].usUsagePage != devices[i].usUsagePage ||
                                           registrations[at].usUsage != devices[i].usUsage))
            at++;
        if (devices[i].dwFlags & RIDEV_REMOVE) {
            if (at < registration_count) {
                memmove(&registrations[at], &registrations[at + 1],
                        (registration_count - at - 1) * sizeof registrations[0]);
                registration_count--;
            }
        } else if (at < registration_count) {
            registrations[at] = devices[i];
        } else if (registration_count < sizeof registrations / sizeof registrations[0]) {
            registrations[registration_count++] = devices[i];
        } else {
            pthread_mutex_unlock(&ui);
            errno = ERROR_NOT_ENOUGH_MEMORY;
            return 0;
        }
        if (devices[i].dwFlags & RIDEV_DEVNOTIFY)
            announce_collections(&devices[i]);
    }
    /* The reader opens the hidraw nodes a registration reads (sync_hid). */
    wake_reader();
    pthread_mutex_unlock(&ui);
    errno = 0;
    return 1;
}

/* Caller holds ui. The registration of a usage, or NULL. */
static const RAWINPUTDEVICE *registered(uint16_t page, uint16_t usage)
{
    for (unsigned i = 0; i < registration_count; i++)
        if (registrations[i].usUsagePage == page && registrations[i].usUsage == usage)
            return &registrations[i];
    return NULL;
}

/* Caller holds ui. Posts the record to the window its usage, 6 (keyboard)
   or 2 (mouse) of page 1 or a HID collection's, is registered to with
   RIDEV_INPUTSINK, or frees it. */
static void deliver(struct record *r, uint16_t page, uint16_t usage)
{
    const RAWINPUTDEVICE *to = registered(page, usage);
    struct window *w = to && (to->dwFlags & RIDEV_INPUTSINK) ? find_window(to->hwndTarget) : NULL;
    if (!w) {
        free(r);
        return;
    }
    r->id = next_record++;
    if (!next_record)
        next_record = 1;
    if (!post(w->queue, w->hwnd, WM_INPUT, RIM_INPUTSINK, (intptr_t)r->id, r))
        free(r);
}

/* GetRawInputData reads the record of the thread's last WM_INPUT, as Wine's
   (rawinput.c 494-566): the header size must be RAWINPUTHEADER's, no buffer
   asks the size, and a short one fails with ERROR_INSUFFICIENT_BUFFER. The
   header's wParam is 0, as Wine's raw records carry it (queue.c 2000 and
   2044). A HID collection's body is a RAWHID: the size of one report, the
   count, which is 1, and the report's bytes (rawinput.c 547-553,
   dlls/hidclass.sys/device.c 219-295). */
EXPORT uint32_t GetRawInputData(HANDLE handle, uint32_t command, void *data, uint32_t *size, uint32_t header_size)
{
    pthread_mutex_lock(&ui);
    struct queue *q = own_queue(0);
    struct record *r = q ? q->current : NULL;
    int error = 0;
    uint32_t result = 0;
    if (!r || (uintptr_t)handle != r->id)
        error = ERROR_INVALID_HANDLE;
    else if (header_size != sizeof(RAWINPUTHEADER) || (command != RID_HEADER && command != RID_INPUT))
        error = ERROR_INVALID_PARAMETER;
    else if (!size)
        error = ERROR_NOACCESS;
    else {
        uint32_t rawhid[2] = { r->hid_size, 1 };
        uint32_t body = r->type == RIM_TYPEKEYBOARD ? sizeof(RAWKEYBOARD)
                        : r->type == RIM_TYPEMOUSE  ? sizeof(RAWMOUSE)
                                                    : (uint32_t)sizeof rawhid + r->hid_size;
        uint32_t want = sizeof(RAWINPUTHEADER) + (command == RID_INPUT ? body : 0);
        if (!data) {
            *size = want;
        } else if (*size < want) {
            error = ERROR_INSUFFICIENT_BUFFER;
        } else {
            RAWINPUTHEADER h = { r->type, sizeof(RAWINPUTHEADER) + body, r->device, 0 };
            memcpy(data, &h, sizeof h);
            if (command == RID_INPUT && r->type != RIM_TYPEHID) {
                memcpy((uint8_t *)data + sizeof h, &r->data, body);
            } else if (command == RID_INPUT) {
                memcpy((uint8_t *)data + sizeof h, rawhid, sizeof rawhid);
                memcpy((uint8_t *)data + sizeof h + sizeof rawhid, r->hid, r->hid_size);
            }
            result = command == RID_INPUT ? h.dwSize : sizeof h;
        }
    }
    pthread_mutex_unlock(&ui);
    errno = error;
    return error ? (uint32_t)-1 : result;
}

/* GetRawInputDeviceList, as Wine's (rawinput.c 327-371), with the mice
   first, then the keyboards, then the other HID collections, the order Wine
   finds them in (rawinput.c 303-305). */
EXPORT uint32_t GetRawInputDeviceList(RAWINPUTDEVICELIST *list, uint32_t *count, uint32_t size)
{
    if (size != sizeof(RAWINPUTDEVICELIST)) {
        errno = ERROR_INVALID_PARAMETER;
        return (uint32_t)-1;
    }
    if (!count) {
        errno = ERROR_NOACCESS;
        return (uint32_t)-1;
    }
    start_reader();
    pthread_mutex_lock(&ui);
    uint32_t n = 0;
    for (int keyboards = 0; keyboards < 2; keyboards++)
        for (struct node *d = nodes; d; d = d->next) {
            if (!(keyboards ? d->keyboard : d->mouse))
                continue;
            if (list && n < *count) {
                list[n].hDevice = keyboards ? d->keyboard_handle : d->mouse_handle;
                list[n].dwType = keyboards ? RIM_TYPEKEYBOARD : RIM_TYPEMOUSE;
            }
            n++;
        }
    n = list_collections(list, n, list ? *count : 0);
    pthread_mutex_unlock(&ui);
    if (!list) {
        *count = n;
        errno = 0;
        return 0;
    }
    if (*count < n) {
        *count = n;
        errno = ERROR_INSUFFICIENT_BUFFER;
        return (uint32_t)-1;
    }
    errno = 0;
    return n;
}

/* Caller holds ui. The node of a Raw Input handle, and whether the handle
   is its mouse. */
static struct node *find_device(HANDLE handle, int *mouse)
{
    for (struct node *d = nodes; d; d = d->next) {
        if (d->keyboard && d->keyboard_handle == handle) {
            *mouse = 0;
            return d;
        }
        if (d->mouse && d->mouse_handle == handle) {
            *mouse = 1;
            return d;
        }
    }
    return NULL;
}

/* GetRawInputDeviceInfoW, as Wine's (rawinput.c 379-449): a name's length
   counts characters and its null, and the device information is Wine's for
   every keyboard and every mouse (rawinput.c 74-75). A keyboard or a mouse
   has no preparsed data. Another HID collection has its ids and usage and
   its preparsed data (collection_info). */
EXPORT uint32_t GetRawInputDeviceInfoW(HANDLE handle, uint32_t command, void *data, uint32_t *size)
{
    if (!size) {
        errno = ERROR_NOACCESS;
        return (uint32_t)-1;
    }
    if (command != RIDI_DEVICENAME && command != RIDI_DEVICEINFO && command != RIDI_PREPARSEDDATA) {
        errno = ERROR_INVALID_PARAMETER;
        return (uint32_t)-1;
    }
    start_reader();
    pthread_mutex_lock(&ui);
    int mouse = 0;
    struct node *d = find_device(handle, &mouse);
    int collection = !d && find_collection(handle, NULL);
    if (!d && !collection) {
        pthread_mutex_unlock(&ui);
        errno = ERROR_INVALID_HANDLE;
        return (uint32_t)-1;
    }
    uint32_t have = *size, len = 0;
    if (collection) {
        len = collection_info(handle, command, data, have);
    } else if (command == RIDI_DEVICENAME) {
        const WCHAR *path = mouse ? d->mouse_path : d->keyboard_path;
        len = (uint32_t)wide_len(path) + 1;
        if (data && len <= have)
            memcpy(data, path, len * sizeof(WCHAR));
    } else if (command == RIDI_DEVICEINFO) {
        RID_DEVICE_INFO info;
        memset(&info, 0, sizeof info);
        info.cbSize = sizeof info;
        info.dwType = mouse ? RIM_TYPEMOUSE : RIM_TYPEKEYBOARD;
        if (mouse) {
            info.u.mouse.dwId = 1;
            info.u.mouse.dwNumberOfButtons = 5;
        } else {
            info.u.keyboard.dwKeyboardMode = 1;
            info.u.keyboard.dwNumberOfFunctionKeys = 12;
            info.u.keyboard.dwNumberOfIndicators = 3;
            info.u.keyboard.dwNumberOfKeysTotal = 101;
        }
        len = sizeof info;
        if (data && len <= have)
            memcpy(data, &info, len);
    }
    *size = len;
    pthread_mutex_unlock(&ui);
    if (!data) {
        errno = 0;
        return 0;
    }
    if (have < len) {
        errno = ERROR_INSUFFICIENT_BUFFER;
        return (uint32_t)-1;
    }
    errno = 0;
    return len;
}

/* GetAsyncKeyState, as Wine's (input.c 871-899): 0x8000 while the key is
   down, and 1 once for a press since the last ask. */
EXPORT int16_t GetAsyncKeyState(int key)
{
    if (key < 0 || key >= 256)
        return 0;
    start_reader();
    pthread_mutex_lock(&ui);
    uint8_t state = keystate[key];
    keystate[key] &= (uint8_t)~0x40;
    pthread_mutex_unlock(&ui);
    return (int16_t)((state & 0x80 ? 0x8000 : 0) | (state & 0x40 ? 1 : 0));
}

/* The evdev node a Raw Input device path names, for the box's own container
   lookup (model/shims/BoxHidDevices.cs). PadForge reads a device's container
   from its device path through cfgmgr32 (AudioPassthroughService.cs
   5829-5862 at bb59658c8), and a Raw Input path here is a name of the
   shim's own (device_path, below), which only the node list maps back to a
   node. Writes /dev/input/ and the node's name for the keyboard or mouse
   whose path, as GetRawInputDeviceInfoW gives it, equals PATH, found as
   open_device_path finds it, or the hidraw node of another HID collection.
   Returns the length written without its null,
   or 0 when no node has the path (ERROR_FILE_NOT_FOUND) or the name does
   not fit (ERROR_INSUFFICIENT_BUFFER, with nothing written). Windows has no
   such call. */
EXPORT DWORD BoxRawInputNode(const WCHAR *path, char *node, DWORD size)
{
    if (!path || !node || size == 0) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    start_reader();
    char found[32] = "";
    pthread_mutex_lock(&ui);
    for (struct node *d = nodes; d && !found[0]; d = d->next)
        if ((d->keyboard && wide_equal(d->keyboard_path, path)) || (d->mouse && wide_equal(d->mouse_path, path)))
            snprintf(found, sizeof found, "/dev/input/%s", d->name);
    if (!found[0])
        collection_node(path, found, sizeof found);
    pthread_mutex_unlock(&ui);
    if (!found[0]) {
        node[0] = 0;
        errno = ERROR_FILE_NOT_FOUND;
        return 0;
    }
    size_t n = strlen(found);
    if (n >= size) {
        node[0] = 0;
        errno = ERROR_INSUFFICIENT_BUFFER;
        return 0;
    }
    memcpy(node, found, n + 1);
    errno = 0;
    return (DWORD)n;
}

/* Counts each node added to the list or taken off it, so a caller that reads
   the list again only after a change asks one number. */
static uint32_t node_changes;

/* A keyboard as BoxKeyboards gives it. sdlbox/icade.c declares the same. */
struct box_keyboard
{
    HANDLE handle; /* its Raw Input handle */
    uint16_t vendor, product, version, reserved;
    char path[240]; /* its device path, which is ASCII (device_path) */
};

/* The box's layer over SDL reads the keyboards here for its iCade reader
   (sdlbox/icade.c), as the SDL fork's driver reads them on Windows with
   GetRawInputDeviceList, GetRawInputDeviceInfoW and HidD_GetAttributes
   (SDL_icadejoystick.c ICADE_Rescan, at 7bd9f13988). BoxKeyboardChanges
   stands in for the device notification that driver lists again on. Windows
   has no such calls. BoxKeyboards writes at most COUNT entries and returns
   how many it wrote. */
EXPORT uint32_t BoxKeyboardChanges(void)
{
    return __atomic_load_n(&node_changes, __ATOMIC_ACQUIRE);
}

EXPORT uint32_t BoxKeyboards(struct box_keyboard *list, uint32_t count)
{
    if (!list)
        return 0;
    start_reader();
    uint32_t n = 0;
    pthread_mutex_lock(&ui);
    for (struct node *d = nodes; d && n < count; d = d->next) {
        if (!d->keyboard)
            continue;
        struct box_keyboard *k = &list[n++];
        memset(k, 0, sizeof *k);
        k->handle = d->keyboard_handle;
        k->vendor = d->vid;
        k->product = d->pid;
        k->version = d->version;
        for (size_t i = 0; i < sizeof k->path - 1 && d->keyboard_path[i]; i++)
            k->path[i] = (char)d->keyboard_path[i];
    }
    pthread_mutex_unlock(&ui);
    return n;
}

/* ---- hid.dll and kernel32: a HID device by its hidraw node ---- */

/* PadForge opens a controller's HID collection by the path SDL gives the
   controller (FlydigiApexService.cs, HapticToneService.cs and
   AudioPassthroughService.cs at bb59658c8), and on Linux SDL's hidapi gives
   a hidraw node's path, /dev/hidrawN (the SDL fork's src/hidapi/linux/hid.c
   775-780, cur_dev->path). A pad SDL reads through evdev has an input event
   node's path, /dev/input/eventN, which opens the hidraw node of the same
   HID device, found as BoundaryHidWrite.HidrawOf finds it
   (model/shims/BoundaryHidWrite.cs). The open retries a refused open 50
   times 1 ms apart, while udev sets the node's permissions, and checks that
   the node answers HIDIOCGRDESCSIZE, as hidapi's hid_open_path does (hid.c
   1198-1217). An event node with no hidraw node fails to open with
   ERROR_FILE_NOT_FOUND.

   Windows opens each top-level collection of a device on a path of its
   own, and a hidraw node holds all of them. The box's walks give each
   collection of such a node a path too, the node's with &col and the
   collection's place in two hex digits (model/shims/BoxHidDevices.cs,
   PresentCollections), and a handle opened by it has that collection's
   usage, reports and lengths alone (opened_collection). A handle opened by
   the node's own path, as SDL gives it, reads the node as one collection:
   the report lengths are the longest in the whole node, and the usage is
   the first collection's. A Flydigi Apex's vendor node holds
   one collection (openflydigi tests/fixtures/apex6-hardware.json,
   flydigi-apex4-linux's protocol notes 280-286), so its lengths are the ones
   Windows gives.

   The handle is the node's file descriptor, as a SafeFileHandle is on
   Linux, and .NET closes it with close() without calling here
   (dotnet/runtime release/10.0 at 77a1a81, SafeFileHandle.Unix.cs 126-152
   and System.Native pal_io.c 344-349). So nothing about a descriptor
   outlives a call: each call reads the node's report descriptor again and
   parses it, since the number goes to the next file opened once the first
   is closed. A read that is still pending holds a duplicate of the
   descriptor, so it reads the node it started on, and the next call that
   looks at the pending reads takes it out once its number no longer names
   that file (pending_sweep, below). Calls on any other handle fail with
   ERROR_INVALID_HANDLE.

   Reports keep the shape Wine's HID class driver gives them
   (dlls/hidclass.sys/device.c at 2df1ee2): byte 0 holds the report ID, 0
   for a device that numbers no reports, and the box adds that 0 to a
   report read from such a device and takes it off one written to it.
   hidapi below is the copy in the SDL fork PadForge ships (src/hidapi at
   7bd9f13988). */

#define HID_IN 0
#define HID_OUT 1
#define HID_FEATURE 2
#define HID_GLOBAL_STACK 16
/* The kernel takes at most HID_MAX_BUFFER_SIZE bytes in one report
   (drivers/hid/hidraw.c 128-133), and an ioctl's size field holds 14 bits. */
#define HID_REPORT_MAX 16383
#define ERROR_GEN_FAILURE 31
#define ERROR_OPERATION_ABORTED 995
#define ERROR_IO_INCOMPLETE 996
#define ERROR_IO_PENDING 997
#define ERROR_DEVICE_NOT_CONNECTED 1167
#define ERROR_NOT_FOUND 1168
#define ERROR_INVALID_USER_BUFFER 1784
#define STATUS_SUCCESS 0x00000000u
#define STATUS_PENDING 0x00000103u
#define HIDP_STATUS_SUCCESS 0x00110000u
#define HIDP_STATUS_INVALID_PREPARSED_DATA 0xC0110001u
#define GENERIC_READ_ACCESS 0x80000000u
#define FILE_READ_ACCESS 0x0001u /* FILE_READ_DATA */
/* IOCTL_HID_GET_FEATURE, HID_OUT_CTL_CODE(100): FILE_DEVICE_KEYBOARD,
   function 100, METHOD_OUT_DIRECT, FILE_ANY_ACCESS (hidapi
   windows/hidapi_hidclass.h 34-35, PadForge's HidReportChannel.cs 330). */
#define IOCTL_HID_GET_FEATURE (0x0Bu << 16 | 100u << 2 | 2u)
/* IOCTL_HID_SET_FEATURE and IOCTL_HID_SET_OUTPUT_REPORT, HID_IN_CTL_CODE(100)
   and HID_IN_CTL_CODE(101), METHOD_IN_DIRECT (Wine's include/ddk/hidclass.h
   34-35, 52 and 54, PadForge's AnalogKeyboardHid.cs 452-454). */
#define IOCTL_HID_SET_FEATURE (0x0Bu << 16 | 100u << 2 | 1u)
#define IOCTL_HID_SET_OUTPUT_REPORT (0x0Bu << 16 | 101u << 2 | 1u)
#define BUS_USB_ID 0x03

/* OVERLAPPED (minwinbase.h), 32 bytes: Internal holds the request's
   NTSTATUS and InternalHigh its byte count. */
typedef struct
{
    uintptr_t Internal, InternalHigh;
    DWORD Offset, OffsetHigh;
    HANDLE hEvent;
} OVERLAPPED;

_Static_assert(sizeof(OVERLAPPED) == 32, "OVERLAPPED");

/* HIDP_CAPS (Wine's include/ddk/hidpi.h 121-139), 64 bytes. */
typedef struct
{
    uint16_t Usage, UsagePage;
    uint16_t InputReportByteLength, OutputReportByteLength, FeatureReportByteLength;
    uint16_t Reserved[17];
    uint16_t NumberLinkCollectionNodes;
    uint16_t NumberInputButtonCaps, NumberInputValueCaps, NumberInputDataIndices;
    uint16_t NumberOutputButtonCaps, NumberOutputValueCaps, NumberOutputDataIndices;
    uint16_t NumberFeatureButtonCaps, NumberFeatureValueCaps, NumberFeatureDataIndices;
} HIDP_CAPS;

_Static_assert(sizeof(HIDP_CAPS) == 64, "HIDP_CAPS");

/* The NTSTATUS of a request's end for each Win32 error the box gives, and
   the error GetOverlappedResult gives back for it, as Wine's
   RtlNtStatusToDosError maps them (dlls/ntdll/error.h 366, 373, 378, 388,
   399, 522, 653 and 808). */
static const struct
{
    DWORD error;
    uint32_t status;
} io_status[] = {
    { 0, STATUS_SUCCESS },
    { ERROR_GEN_FAILURE, 0xC0000001u },          /* STATUS_UNSUCCESSFUL */
    { ERROR_INVALID_HANDLE, 0xC0000008u },       /* STATUS_INVALID_HANDLE */
    { ERROR_INVALID_PARAMETER, 0xC000000Du },    /* STATUS_INVALID_PARAMETER */
    { ERROR_NOT_ENOUGH_MEMORY, 0xC0000017u },    /* STATUS_NO_MEMORY */
    { ERROR_ACCESS_DENIED, 0xC0000022u },        /* STATUS_ACCESS_DENIED */
    { ERROR_DEVICE_NOT_CONNECTED, 0xC000009Du }, /* STATUS_DEVICE_NOT_CONNECTED */
    { ERROR_OPERATION_ABORTED, 0xC0000120u },    /* STATUS_CANCELLED */
    { ERROR_INVALID_USER_BUFFER, 0xC0000206u },  /* STATUS_INVALID_BUFFER_SIZE */
};

static uint32_t status_of(DWORD error)
{
    for (size_t i = 0; i < sizeof io_status / sizeof io_status[0]; i++)
        if (io_status[i].error == error)
            return io_status[i].status;
    return 0xC0000001u;
}

static DWORD error_of(uint32_t status)
{
    for (size_t i = 0; i < sizeof io_status / sizeof io_status[0]; i++)
        if (io_status[i].status == status)
            return io_status[i].error;
    return ERROR_GEN_FAILURE;
}

/* The Win32 error for an errno from a call on a hidraw node. The kernel
   answers ENODEV once the node's device is gone (drivers/hid/hidraw.c
   122-125, 201-204 and 519-524), the case in which Windows answers
   ERROR_DEVICE_NOT_CONNECTED, as PadForge measured on Windows
   (InputManager.Step1.UpdateDevices.cs 2440 at 7c6027999, Ds3DirectService.cs
   752-753) and its readers take as the end of the device
   (AudioPassthroughService.cs 1019-1021, TouchSenseChannel.cs 308-310).
   Wine answers a new request on a removed collection with
   STATUS_DELETE_PENDING (dlls/hidclass.sys/device.c 542-546 and 706-711),
   which it maps to ERROR_ACCESS_DENIED (dlls/ntdll/error.h 451), and only
   a request already pending with STATUS_DEVICE_NOT_CONNECTED (119-127). */
static DWORD hid_error(int e)
{
    switch (e) {
    case ENODEV:
    case ENXIO:
    case ESHUTDOWN:
        return ERROR_DEVICE_NOT_CONNECTED;
    case EBADF:
        return ERROR_INVALID_HANDLE;
    case EACCES:
    case EPERM:
        return ERROR_ACCESS_DENIED;
    case ENOMEM:
        return ERROR_NOT_ENOUGH_MEMORY;
    case EINVAL:
    case EFAULT:
    case ENOTTY:
        return ERROR_INVALID_PARAMETER;
    default:
        return ERROR_GEN_FAILURE;
    }
}

/* hidraw's character major, from the line the driver's region has in
   /proc/devices under the name hidraw (drivers/hid/hidraw.c 673-680), or
   -1 when no hidraw driver is registered. A major once found is kept: the
   region stays until the driver leaves (hidraw_exit, 702-709). */
static int hidraw_major(void)
{
    static int found = -1;
    int m = __atomic_load_n(&found, __ATOMIC_ACQUIRE);
    if (m >= 0)
        return m;
    FILE *f = fopen("/proc/devices", "re");
    if (!f)
        return -1;
    char line[128];
    int character = 0;
    while (m < 0 && fgets(line, sizeof line, f)) {
        unsigned number;
        char name[64];
        if (!strncmp(line, "Character devices:", 18))
            character = 1;
        else if (!strncmp(line, "Block devices:", 14))
            character = 0;
        else if (character && sscanf(line, "%u %63s", &number, name) == 2 && !strcmp(name, "hidraw"))
            m = (int)number;
    }
    fclose(f);
    if (m >= 0)
        __atomic_store_n(&found, m, __ATOMIC_RELEASE);
    return m;
}

/* The descriptor a handle holds when it is a hidraw node, or -1. A hidraw
   node is a character device of hidraw's major. The major still tells it
   once the node's device is gone, when the device's folder has left
   sysfs (drivers/hid/hidraw.c 341-352) and the descriptor stays open
   until its owner closes it. The ioctl alone tells nothing, since a
   hiddev node answers 'H' ioctls too. */
static int hid_fd(HANDLE h)
{
    int fd = file_fd(h);
    struct stat st;
    if (fd < 0 || fstat(fd, &st) != 0 || !S_ISCHR(st.st_mode))
        return -1;
    int m = hidraw_major();
    return m >= 0 && major(st.st_rdev) == (unsigned)m ? fd : -1;
}

/* What a report descriptor says about a node's reports: each report's
   length by type and ID, and the counts HidP_GetCaps gives. */
struct hid_layout
{
    int numbered;                  /* a Report ID item names a report */
    uint16_t usage, usage_page;    /* the first collection's */
    uint16_t collections;
    uint16_t length[3][256];       /* bytes, the ID byte counted, 0 for none */
    uint16_t longest[3];
    uint16_t buttons[3], values[3], indices[3];
};

/* Reads a report descriptor as Wine's HID parser reads it
   (dlls/hidparse.sys/main.c parse_descriptor, 495-644): a report's length
   starts at 8 bits for its ID byte and adds each main item of its type and
   ID (parse_new_value_caps, 369-371), so a device that numbers no reports
   has the 0 byte counted too. Global items carry across collections, as
   the HID specification has them (HID 1.11, Global Items in 6.2.2), where Wine parses
   each top-level collection afresh (HidP_GetCollectionDescription). The
   usage is the first collection's usage under the global usage page
   (parse_new_collection, 299-310). A main item makes one cap per usage or
   usage range, and HidP_GetCaps counts a cap that has a usage: as a button
   when its size is one bit or it is an array, as a value otherwise, with
   one data index for a usage and one per usage for a range (main.c 331-357
   and 359-416, dlls/hid/hidp.c 169-224). A delimiter, which Wine refuses,
   is passed over. Returns 0, or -1 for a descriptor that does not parse. */
static int parse_layout(const uint8_t *d, size_t n, struct hid_layout *l)
{
    struct globals { uint32_t page, size, id, count; } g = { 0, 0, 0, 0 }, stack[HID_GLOBAL_STACK];
    int pushed = 0, open = 0, usages = 0, range = 0;
    uint16_t usage_min[256], usage_max[256];
    uint32_t bits[3][256];
    memset(l, 0, sizeof *l);
    memset(bits, 0, sizeof bits);
    for (size_t i = 0; i < n;) {
        uint8_t prefix = d[i];
        if (prefix == 0xFE) {
            /* A long item: its data's size, its tag, then the data (HID
               1.11, Long Items in 6.2.2). No long item tag is defined. */
            if (i + 1 >= n || i + 3 + (size_t)d[i + 1] > n)
                return -1;
            i += 3 + (size_t)d[i + 1];
            continue;
        }
        size_t size = prefix & 3;
        if (size == 3)
            size = 4;
        if (i + 1 + size > n)
            return -1;
        uint32_t value = 0;
        for (size_t k = 0; k < size; k++)
            value |= (uint32_t)d[i + 1 + k] << (8 * k);
        i += 1 + size;
        switch (prefix & 0xFC) {
        case 0x80: /* Input */
        case 0x90: /* Output */
        case 0xB0: { /* Feature */
            int type = (prefix & 0xF0) == 0x80 ? HID_IN : (prefix & 0xF0) == 0x90 ? HID_OUT : HID_FEATURE;
            uint32_t *b = &bits[type][g.id];
            uint64_t total = (*b ? *b : 8) + (uint64_t)g.size * g.count;
            if (total > 8u * 0xFFFFu)
                return -1;
            b[0] = (uint32_t)total;
            if (g.count) {
                int button = g.size == 1 || !(value & 2);
                for (int k = 0; k < (usages ? usages : 1); k++) {
                    uint16_t lo = usages ? usage_min[k] : 0, hi = usages ? usage_max[k] : 0;
                    if (!lo && !hi)
                        continue;
                    if (button)
                        l->buttons[type]++;
                    else
                        l->values[type]++;
                    l->indices[type] += range ? (hi >= lo ? hi - lo + 1 : 0) : 1;
                }
            }
            usages = range = 0;
            break;
        }
        case 0xA0: /* Collection */
            if (!l->collections) {
                l->usage_page = (uint16_t)g.page;
                l->usage = usages ? usage_min[0] : 0;
            }
            if (l->collections < 0xFFFF)
                l->collections++;
            open++;
            usages = range = 0;
            break;
        case 0xC0: /* End Collection */
            if (!open)
                return -1;
            open--;
            usages = range = 0;
            break;
        case 0x04: /* Usage Page */
            g.page = value & 0xFFFF;
            break;
        case 0x74: /* Report Size */
            g.size = value & 0xFFFF;
            break;
        case 0x84: /* Report ID */
            g.id = value & 0xFF;
            if (g.id)
                l->numbered = 1;
            break;
        case 0x94: /* Report Count */
            g.count = value & 0xFFFF;
            break;
        case 0xA4: /* Push */
            if (pushed == HID_GLOBAL_STACK)
                return -1;
            stack[pushed++] = g;
            break;
        case 0xB4: /* Pop */
            if (!pushed)
                return -1;
            g = stack[--pushed];
            break;
        case 0x08: /* Usage */
            if (range)
                usages = 0;
            if (usages == 255)
                return -1;
            usage_min[usages] = usage_max[usages] = (uint16_t)value;
            usages++;
            range = 0;
            break;
        case 0x18: /* Usage Minimum */
            if (!range)
                usage_max[0] = 0;
            usage_min[0] = (uint16_t)value;
            usages = range = 1;
            break;
        case 0x28: /* Usage Maximum */
            if (!range)
                usage_min[0] = 0;
            usage_max[0] = (uint16_t)value;
            usages = range = 1;
            break;
        default:
            break;
        }
    }
    for (int t = 0; t < 3; t++)
        for (int id = 0; id < 256; id++) {
            l->length[t][id] = (uint16_t)((bits[t][id] + 7) / 8);
            if (l->length[t][id] > l->longest[t])
                l->longest[t] = l->length[t][id];
        }
    return 0;
}

/* The bytes of the item at d with n bytes left, or 0 when it is cut short.
   A long item has its data's size in its second byte (HID 1.11, Short Items
   and Long Items in 6.2.2). */
static size_t item_bytes(const uint8_t *d, size_t n)
{
    static const uint8_t data[4] = { 0, 1, 2, 4 };
    size_t size = d[0] == 0xFE ? (n > 1 ? 3 + (size_t)d[1] : 0) : 1 + (size_t)data[d[0] & 3];
    return size <= n ? size : 0;
}

/* Cuts a descriptor down, in place, to its top-level collection NUMBER,
   from 1: the global items before it, which hold until they are changed
   (HID 1.11, Global Items in 6.2.2), and then the collection with the
   usage before it. Windows gives each top-level collection its own device,
   whose preparsed data and report lengths cover that collection alone
   (windows-driver-docs, hid/top-level-collections.md), and a hidraw node
   holds them all. Returns the new length, or 0 when there is no such
   collection. */
static size_t cut_collection(uint8_t *d, size_t n, int number)
{
    size_t start = 0, out = 0;
    int open = 0, at = 0;
    for (size_t i = 0, size; i < n; i += size) {
        size = item_bytes(d + i, n - i);
        if (!size)
            return 0;
        int tag = d[i] & 0xFC;
        if (tag == 0xA0)
            open++;
        if (tag != 0xC0 || !open || --open)
            continue;
        size_t end = i + size;
        if (++at == number) {
            memmove(d + out, d + start, end - start);
            return out + end - start;
        }
        for (size_t k = start, item; k < end; k += item) {
            item = item_bytes(d + k, end - k);
            if ((d[k] & 0x0C) == 0x04) {
                memmove(d + out, d + k, item);
                out += item;
            }
        }
        start = end;
    }
    return 0;
}

/* The top-level collection a hidraw node's handle was opened for by its
   Raw Input name or by its own path (open_hid_path), from 1, or 0 for a
   handle to the whole node. The number is the open file's F_SETSIG signal, which goes with
   the file and needs no list to keep in step with closes. It is sent only
   to a file set for O_ASYNC (fcntl(2), F_SETSIG), which none here is. */
static int opened_collection(int fd)
{
    int number = fcntl(fd, F_GETSIG);
    return number > 0 ? number : 0;
}

/* The node's report descriptor, or the part of it for the handle's
   collection, read and parsed. HIDIOCGRDESC takes at
   most HID_MAX_DESCRIPTOR_SIZE - 1 bytes (drivers/hid/hidraw.c 408-426).
   Returns 0, or -1 with errno set to a Win32 error. */
static int read_layout(int fd, struct hid_layout *l)
{
    int size = 0;
    if (ioctl(fd, HIDIOCGRDESCSIZE, &size) < 0) {
        errno = hid_error(errno);
        return -1;
    }
    struct hidraw_report_descriptor *d = malloc(sizeof *d);
    if (!d) {
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return -1;
    }
    d->size = size < 0 ? 0 : size > HID_MAX_DESCRIPTOR_SIZE - 1 ? HID_MAX_DESCRIPTOR_SIZE - 1 : (uint32_t)size;
    if (ioctl(fd, HIDIOCGRDESC, d) < 0) {
        int e = errno;
        free(d);
        errno = hid_error(e);
        return -1;
    }
    int number = opened_collection(fd);
    int bad = parse_layout(d->value, number ? cut_collection(d->value, d->size, number) : d->size, l);
    free(d);
    if (bad) {
        errno = ERROR_GEN_FAILURE;
        return -1;
    }
    return 0;
}

/* The length of the report of a type that byte 0 of a buffer names, and
   whether that report has an ID, as Wine's find_report_with_type_and_id
   answers (dlls/hidclass.sys/device.c 297-312): a report with no ID
   matches any byte 0. 0 when the node has no such report. */
static uint16_t report_length(const struct hid_layout *l, int type, uint8_t first, int *numbered)
{
    if (first && l->length[type][first]) {
        numbered[0] = 1;
        return l->length[type][first];
    }
    numbered[0] = 0;
    return l->length[type][0];
}

/* Sets or clears an event this library made, as Windows clears a
   request's event when the request starts and sets it when the request
   ends. The low bit of the handle is a flag for completion ports. A .NET
   event's handle is left alone: no call here can reach it. Takes lock,
   so io_lock may be held but lock may not. */
static void event_state(HANDLE event, int set)
{
    if (!event)
        return;
    HANDLE e = (HANDLE)((uintptr_t)event & ~(uintptr_t)1);
    pthread_mutex_lock(&lock);
    struct handle *h = lookup(e);
    if (h && h->obj->kind == K_EVENT) {
        h->obj->set = set;
        if (set)
            pthread_cond_broadcast(&changed);
    }
    pthread_mutex_unlock(&lock);
}

static void overlapped_event(OVERLAPPED *ov, int set)
{
    if (ov)
        event_state(ov->hEvent, set);
}

/* Ends a request that finished at once: its count, its status in the
   OVERLAPPED and its event, and the error in errno. Returns the BOOL the
   call gives. Windows fills the OVERLAPPED and sets the event only for a
   request that succeeds or pends. One that fails at once keeps the
   STATUS_PENDING that kernelbase put in it before the call, and its event
   is not set (Wine's dlls/kernelbase/file.c 3648, 4049 and 4395-4396,
   server/async.c 242, 437-444 and 577-600). Here that request leaves its
   error's status instead, STATUS_UNSUCCESSFUL for an error io_status has
   no row for, such as ERROR_NOT_SUPPORTED. No PadForge caller reads the
   OVERLAPPED after such a failure: the eleven files that make these calls
   each return first on an error other than ERROR_IO_PENDING, as
   HidReportChannel.cs 349-351 and 438-439 do. */
static BOOL io_done(OVERLAPPED *ov, DWORD error, DWORD count)
{
    if (ov) {
        ov->Internal = status_of(error);
        ov->InternalHigh = error ? 0 : count;
        if (!error)
            overlapped_event(ov, 1);
    }
    errno = error;
    return !error;
}

/* One report from the node, put in out as Windows' HID class driver hands
   it to ReadFile (device.c 314-371 and 219-295): byte 0 the report ID, 0
   for a device that numbers no reports, then the report, then zeros to
   the collection's input length. The driver drops a report whose ID the
   collection has no input report for, and one shorter than its ID's
   input report. Returns the length, 0 for a dropped report, or -1 with
   errno set: EAGAIN when no report waits. hidraw gives one report a read,
   cut to the read's size (drivers/hid/hidraw.c 46-108), and answers EIO
   once the device is gone, which becomes ENODEV here. Called under
   io_lock, which guards raw. */
static int take_report(int fd, const struct hid_layout *l, uint8_t *out)
{
    static uint8_t raw[HID_REPORT_MAX + 1];
    ssize_t n;
    do
        n = read(fd, l->numbered ? raw : raw + 1, HID_REPORT_MAX);
    while (n < 0 && errno == EINTR);
    if (n < 0) {
        if (errno == EIO)
            errno = ENODEV;
        return -1;
    }
    if (!l->numbered) {
        raw[0] = 0;
        n++;
    }
    int numbered;
    uint16_t want = report_length(l, HID_IN, raw[0], &numbered);
    if (!want || n < want)
        return 0;
    size_t keep = (size_t)n < l->longest[HID_IN] ? (size_t)n : l->longest[HID_IN];
    memcpy(out, raw, keep);
    memset(out + keep, 0, l->longest[HID_IN] - keep);
    return l->longest[HID_IN];
}

/* A read that waits for its report. Its caller's number and its
   OVERLAPPED are its key, and a read made with no OVERLAPPED (sync) waits
   under one of its own. own is a duplicate of the caller's descriptor, so
   a read keeps to its node whatever becomes of the caller's number.
   io_lock guards the list, and a report is taken and written to the
   caller's buffer only under it, so a read that was canceled is never
   written to. Two reads pending on one number each take the next report
   when their caller waits, where Windows ends them in the order they were
   made (Wine's hid_queue_pop_irp, dlls/hidclass.sys/device.c 96-117).
   Each PadForge reader keeps one read pending on its handle. */
struct pending_read
{
    OVERLAPPED *ov;
    int fd, own, sync;
    pthread_t thread;
    uint8_t *buffer;
    struct hid_layout layout;
    struct pending_read *next;
};

static pthread_mutex_t io_lock = PTHREAD_MUTEX_INITIALIZER;
static struct pending_read *pending_reads;

/* Whether a pending read's caller's number no longer names the open file
   the read started on, the file its duplicate holds. kcmp answers 0 when
   two descriptors hold one file, 1 or 2 when they hold two, and EBADF
   when one is closed (kernel/kcmp.c 44-58 and 170-180 at c9052a6), and a
   thread may always ask it about its own process (kernel/ptrace.c
   310-312). A kernel without kcmp, or one that refuses it, leaves every
   read pending as before. */
static int read_is_stale(const struct pending_read *r)
{
#ifdef SYS_kcmp
    static int unusable;
    if (__atomic_load_n(&unusable, __ATOMIC_RELAXED))
        return 0;
    long self = syscall(SYS_gettid);
    long c = syscall(SYS_kcmp, self, self, KCMP_FILE, (unsigned long)r->fd, (unsigned long)r->own);
    if (c == 0)
        return 0;
    if (c > 0 || errno == EBADF)
        return 1;
    if (errno == ENOSYS || errno == EPERM)
        __atomic_store_n(&unusable, 1, __ATOMIC_RELAXED);
#else
    (void)r;
#endif
    return 0;
}

/* Under io_lock: takes out every read whose caller's number no longer
   names the file it started on, as when .NET closed a SafeFileHandle with
   the read pending. Its caller may have freed the OVERLAPPED and let go
   of the buffer by then, so neither is written, and the read can no
   longer answer for a later read under the same number or OVERLAPPED. A
   read with no OVERLAPPED is the exception: its thread still waits in
   ReadFile on an OVERLAPPED of its own, and the read ends there as
   canceled, as CloseHandle ends it (close_hid_fd, below). */
static void pending_sweep(void)
{
    int e = errno;
    for (struct pending_read **p = &pending_reads; *p;) {
        struct pending_read *r = *p;
        if (!read_is_stale(r)) {
            p = &r->next;
            continue;
        }
        if (r->sync) {
            r->ov->Internal = status_of(ERROR_OPERATION_ABORTED);
            r->ov->InternalHigh = 0;
        }
        p[0] = r->next;
        close(r->own);
        free(r);
    }
    errno = e;
}

/* Under io_lock: the pending read a number and an OVERLAPPED name, once
   the list is swept, or NULL. */
static struct pending_read **pending_of(int fd, OVERLAPPED *ov)
{
    pending_sweep();
    for (struct pending_read **p = &pending_reads; *p; p = &(*p)->next)
        if ((*p)->fd == fd && (*p)->ov == ov)
            return p;
    return NULL;
}

/* Under io_lock: takes a waiting report for the read, if one waits.
   Returns 1 when the read ended, with its OVERLAPPED filled in, 0 when no
   report waits, the read left in the list either way until the caller
   unlinks it. */
static int pending_take(struct pending_read *r)
{
    for (;;) {
        int n = take_report(r->own, &r->layout, r->buffer);
        if (n > 0) {
            r->ov->Internal = STATUS_SUCCESS;
            r->ov->InternalHigh = (DWORD)n;
            return 1;
        }
        if (n < 0) {
            if (errno == EAGAIN)
                return 0;
            r->ov->Internal = status_of(hid_error(errno));
            r->ov->InternalHigh = 0;
            return 1;
        }
    }
}

/* Under io_lock: takes an ended read out of the list, sets its event
   and frees it. */
static void pending_end(struct pending_read **p)
{
    struct pending_read *r = *p;
    p[0] = r->next;
    overlapped_event(r->ov, 1);
    close(r->own);
    free(r);
}

/* Waits up to ms for a pending read to end, polling its node, and takes
   the report on this thread. Returns 1 when the read is no longer
   pending, ended here or by another thread's cancel, and 0 when the time
   ran out. The poll waits 20 ms at most, so a cancel from another thread
   ends the wait within that time. */
static int pending_wait(int fd, OVERLAPPED *ov, DWORD ms)
{
    int64_t until = ms == INFINITE ? INT64_MAX : mono_ns() + (int64_t)ms * 1000000;
    for (;;) {
        pthread_mutex_lock(&io_lock);
        struct pending_read **p = pending_of(fd, ov);
        if (!p) {
            pthread_mutex_unlock(&io_lock);
            return 1;
        }
        if (pending_take(*p)) {
            pending_end(p);
            pthread_mutex_unlock(&io_lock);
            return 1;
        }
        int own = (*p)->own;
        pthread_mutex_unlock(&io_lock);
        int64_t left = until - mono_ns();
        if (left <= 0)
            return 0;
        struct pollfd pfd = { own, POLLIN, 0 };
        poll(&pfd, 1, left > 20000000 ? 20 : (int)((left + 999999) / 1000000));
    }
}

/* ReadFile on a hidraw node, as Windows' HID class answers it: a buffer
   shorter than the collection's input length fails with
   ERROR_INVALID_USER_BUFFER (device.c 713-718, STATUS_INVALID_BUFFER_SIZE),
   each read gives one report at that length, and a report that waits ends
   the read at once. With an OVERLAPPED and no report waiting, the read is
   pending (ERROR_IO_PENDING) until the caller waits for it with
   GetOverlappedResult or BoxWaitIo, which take the report on the caller's
   thread. With no OVERLAPPED the call waits for a report, and CancelIoEx
   from another thread ends that wait, as the headset jack watch uses it
   (AudioPassthroughService.cs 1086-1103 and 5774-5791). ReadFile serves
   hidraw nodes, and the serial ports CreateFileW opened (port_read, below). */
static int port_fd(HANDLE h);
static BOOL port_read(int fd, void *buffer, DWORD length, DWORD *count, OVERLAPPED *ov);
static BOOL port_write(int fd, const void *buffer, DWORD length, DWORD *count, OVERLAPPED *ov);

EXPORT BOOL ReadFile(HANDLE file, void *buffer, DWORD length, DWORD *read_count, OVERLAPPED *ov)
{
    if (read_count)
        read_count[0] = 0;
    int fd = hid_fd(file);
    if (fd < 0) {
        fd = port_fd(file);
        if (fd >= 0)
            return port_read(fd, buffer, length, read_count, ov);
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    struct pending_read *r = calloc(1, sizeof *r);
    if (!r) {
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return 0;
    }
    if (read_layout(fd, &r->layout) != 0) {
        int e = errno;
        free(r);
        return io_done(ov, (DWORD)e, 0);
    }
    if (!buffer || length < r->layout.longest[HID_IN]) {
        free(r);
        return io_done(ov, ERROR_INVALID_USER_BUFFER, 0);
    }
    OVERLAPPED own_ov;
    memset(&own_ov, 0, sizeof own_ov);
    r->ov = ov ? ov : &own_ov;
    r->sync = !ov;
    r->fd = fd;
    r->thread = pthread_self();
    r->buffer = buffer;
    r->own = fcntl(fd, F_DUPFD_CLOEXEC, 0);
    if (r->own < 0) {
        int e = errno;
        free(r);
        return io_done(ov, hid_error(e), 0);
    }
    overlapped_event(ov, 0);
    pthread_mutex_lock(&io_lock);
    pending_sweep();
    if (pending_take(r)) {
        pthread_mutex_unlock(&io_lock);
        DWORD error = error_of((uint32_t)r->ov->Internal);
        DWORD count = (DWORD)r->ov->InternalHigh;
        close(r->own);
        free(r);
        if (read_count)
            read_count[0] = count;
        return io_done(ov, error, count);
    }
    r->ov->Internal = STATUS_PENDING;
    r->ov->InternalHigh = 0;
    r->next = pending_reads;
    pending_reads = r;
    pthread_mutex_unlock(&io_lock);
    if (ov) {
        errno = ERROR_IO_PENDING;
        return 0;
    }
    pending_wait(fd, &own_ov, INFINITE);
    DWORD error = error_of((uint32_t)own_ov.Internal);
    if (read_count && !error)
        read_count[0] = (DWORD)own_ov.InternalHigh;
    errno = error;
    return !error;
}

/* The box's wait for an overlapped read, which PadForge's channels make
   on a .NET event that no call here can set (HidReportChannel.cs 440,
   VendorHidRuntime.cs 298). The two lines call this through lines.json
   (shims/BoxHidWait.cs). True when the request is no longer pending, the
   report taken on this thread, and false when ms ran out. */
EXPORT BOOL BoxWaitIo(HANDLE file, OVERLAPPED *ov, DWORD ms)
{
    if (!ov) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    int fd = file_fd(file);
    pthread_mutex_lock(&io_lock);
    int pending = pending_of(fd, ov) != NULL;
    pthread_mutex_unlock(&io_lock);
    errno = 0;
    if (!pending)
        return (uint32_t)ov->Internal != STATUS_PENDING;
    return pending_wait(fd, ov, ms);
}

/* GetOverlappedResult (Wine's dlls/kernelbase/file.c): a request still
   pending gives ERROR_IO_INCOMPLETE unless wait is set, and then the call
   waits for it to end. An ended request gives its count, and its error
   from the status in Internal. A read may be pending here, and a write that
   BoxQueueWrite (below) was given. */
static void queued_write_wait(int fd, OVERLAPPED *ov);

EXPORT BOOL GetOverlappedResult(HANDLE file, OVERLAPPED *ov, DWORD *count, BOOL wait)
{
    if (!ov) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    int fd = file_fd(file);
    pthread_mutex_lock(&io_lock);
    int pending = pending_of(fd, ov) != NULL;
    pthread_mutex_unlock(&io_lock);
    if (pending && wait)
        pending_wait(fd, ov, INFINITE);
    else if (wait)
        queued_write_wait(fd, ov);
    if (wait ? !pending && (uint32_t)ov->Internal == STATUS_PENDING : pending || (uint32_t)ov->Internal == STATUS_PENDING) {
        errno = ERROR_IO_INCOMPLETE;
        return 0;
    }
    if (count)
        count[0] = (DWORD)ov->InternalHigh;
    errno = error_of((uint32_t)ov->Internal);
    return errno == 0;
}

/* Cancels the pending reads a descriptor's number started, all of them or
   the one an OVERLAPPED names, and, for CancelIo, only those this thread
   started. A read whose report already waits ends with it, as a request
   that ended before the cancel reached it does on Windows, and the rest
   end with ERROR_OPERATION_ABORTED (STATUS_CANCELLED). Returns how many
   it found. */
static int cancel_reads(int fd, OVERLAPPED *only, int this_thread)
{
    int found = 0;
    pthread_mutex_lock(&io_lock);
    pending_sweep();
    for (struct pending_read **p = &pending_reads; *p;) {
        struct pending_read *r = *p;
        if (r->fd != fd || (only && r->ov != only) || (this_thread && !pthread_equal(r->thread, pthread_self()))) {
            p = &r->next;
            continue;
        }
        found++;
        if (!pending_take(r)) {
            r->ov->Internal = status_of(ERROR_OPERATION_ABORTED);
            r->ov->InternalHigh = 0;
        }
        pending_end(p);
    }
    pthread_mutex_unlock(&io_lock);
    return found;
}

/* CancelIoEx: ERROR_NOT_FOUND when the handle has no pending read the call
   names (Wine's dlls/kernelbase/file.c, NtCancelIoFileEx's
   STATUS_NOT_FOUND). */
EXPORT BOOL CancelIoEx(HANDLE file, OVERLAPPED *ov)
{
    int fd = file_fd(file);
    if (fd < 0) {
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    if (!cancel_reads(fd, ov, 0)) {
        errno = ERROR_NOT_FOUND;
        return 0;
    }
    errno = 0;
    return 1;
}

/* CancelIo: the reads this thread started on the handle, and success with
   none. */
EXPORT BOOL CancelIo(HANDLE file)
{
    int fd = file_fd(file);
    if (fd < 0) {
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    cancel_reads(fd, NULL, 1);
    errno = 0;
    return 1;
}

/* HidD_SetNumInputBuffers and HidD_FlushQueue, the calls on a handle's
   input queue (Wine's dlls/hid/hidd.c 117-121 and 174-178). On Windows
   each handle holds a ring of input reports, 32 unless a count of 2 to
   512 is set. A new report joins it and drops the oldest when the ring
   is full, and a read that is pending then ends with the oldest report
   (Wine's dlls/hidclass.sys/device.c 89, 138-157, 182-216 and 268-283).
   A hidraw node holds 63 reports for each open file and drops a new one
   while they are all held (drivers/hid/hidraw.c 570-595, with
   HIDRAW_BUFFER_SIZE 64 in include/uapi/linux/hidraw.h), and the box can
   change neither. Here a read pending on the handle takes its report when
   its caller waits (pending_wait, above), so a report that came while it
   was pending still waits in the node.

   Under io_lock: ends each read pending on the descriptor's number with a
   report that waits, as each would have ended when its report came, then
   takes every other report that waits. Returns 0, or -1 with errno set to
   a Win32 error once the node fails. */
static int drop_queue(int fd)
{
    static uint8_t raw[HID_REPORT_MAX + 1];
    pending_sweep();
    for (struct pending_read **p = &pending_reads; *p;) {
        if ((*p)->fd == fd && pending_take(*p))
            pending_end(p);
        else
            p = &(*p)->next;
    }
    for (;;) {
        ssize_t n = read(fd, raw, sizeof raw);
        if (n >= 0)
            continue;
        if (errno == EINTR)
            continue;
        if (errno == EAGAIN)
            return 0;
        errno = hid_error(errno == EIO ? ENODEV : errno);
        return -1;
    }
}

/* HidD_SetNumInputBuffers refuses a count under 2 or over 512 with
   ERROR_INVALID_PARAMETER, as Wine's hid_queue_resize does (device.c
   144) and Microsoft's page for the call says (windows-driver-docs-ddi,
   wdk-ddi-src/content/hidsdi/nf-hidsdi-hidd_setnuminputbuffers.md). A
   count Windows takes drops the handle's queued reports (device.c
   147-153). The box keeps no count, since the node's queue stays as it
   is, so the reports drop even for the count the handle has, which
   Windows leaves alone (145). PadForge sets a count once, after the open
   and before the first read (AnalogKeyboardHid.cs 557-559 and 595). */
EXPORT BOOL HidD_SetNumInputBuffers(HANDLE file, uint32_t count)
{
    int fd = hid_fd(file);
    if (fd < 0) {
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    if (count < 2 || count > 512) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    pthread_mutex_lock(&io_lock);
    int bad = drop_queue(fd);
    pthread_mutex_unlock(&io_lock);
    if (!bad)
        errno = 0;
    return !bad;
}

/* HidD_FlushQueue drops every input report the handle's queue holds, and
   returns TRUE once it has (Microsoft's page for the call,
   wdk-ddi-src/content/hidsdi/nf-hidsdi-hidd_flushqueue.md). Wine sends
   IOCTL_HID_FLUSH_QUEUE, which its class driver answers with
   STATUS_NOT_SUPPORTED (device.c 674-681), so the reference here is
   Microsoft's. PadForge's analog keyboard channel flushes after its open
   and before each request (AnalogKeyboardHid.cs 559 and 662-673). */
EXPORT BOOL HidD_FlushQueue(HANDLE file)
{
    int fd = hid_fd(file);
    if (fd < 0) {
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    pthread_mutex_lock(&io_lock);
    int bad = drop_queue(fd);
    pthread_mutex_unlock(&io_lock);
    if (!bad)
        errno = 0;
    return !bad;
}

/* One report to a node, and the Win32 error of it. A descriptor opened for
   reading only refuses a write with EBADF, where Windows answers
   ERROR_ACCESS_DENIED. */
static DWORD send_report(int fd, const uint8_t *report, uint16_t length)
{
    ssize_t n;
    do
        n = write(fd, report, length);
    while (n < 0 && errno == EINTR);
    return n >= 0 ? 0 : errno == EBADF ? ERROR_ACCESS_DENIED : hid_error(errno);
}

/* A report's turn in the queue of its node (below). */
static int write_in_turn(int fd, const uint8_t *report, uint16_t length, DWORD *error);

/* WriteFile on a hidraw node, as Windows' HID class answers it (device.c
   438-522): byte 0 names the output report, any byte for a device that
   numbers no reports, a buffer shorter than that report fails with
   ERROR_INVALID_PARAMETER, the report goes out at its own length, and the
   count is that length. A report with no ID goes to hidraw with 0 in byte
   0, which the kernel does not send (drivers/hid/usbhid/hid-core.c,
   usbhid_output_report). The write ends within the call, behind those that
   BoxQueueWrite (below) was given before. A serial port's write is
   port_write's (below). */
EXPORT BOOL WriteFile(HANDLE file, const void *buffer, DWORD length, DWORD *written, OVERLAPPED *ov)
{
    if (written)
        written[0] = 0;
    int fd = hid_fd(file);
    if (fd < 0) {
        fd = port_fd(file);
        if (fd >= 0)
            return port_write(fd, buffer, length, written, ov);
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    overlapped_event(ov, 0);
    if (!buffer || !length)
        return io_done(ov, ERROR_INVALID_USER_BUFFER, 0);
    struct hid_layout *l = malloc(sizeof *l);
    if (!l)
        return io_done(ov, ERROR_NOT_ENOUGH_MEMORY, 0);
    if (read_layout(fd, l) != 0) {
        int e = errno;
        free(l);
        return io_done(ov, (DWORD)e, 0);
    }
    int numbered;
    uint16_t want = report_length(l, HID_OUT, ((const uint8_t *)buffer)[0], &numbered);
    free(l);
    if (!want || length < want)
        return io_done(ov, ERROR_INVALID_PARAMETER, 0);
    uint8_t *out = malloc(want);
    if (!out)
        return io_done(ov, ERROR_NOT_ENOUGH_MEMORY, 0);
    memcpy(out, buffer, want);
    if (!numbered)
        out[0] = 0;
    DWORD error = 0;
    if (!write_in_turn(fd, out, want, &error))
        error = send_report(fd, out, want);
    free(out);
    if (error)
        return io_done(ov, error, 0);
    if (written)
        written[0] = want;
    return io_done(ov, 0, want);
}

/* ---- a stream's writes to a hidraw node ---- */

/* hidraw sends one report a write, and the write ends when the device has
   taken it: usbhid waits until the report has had its turn on the wire
   (drivers/hid/usbhid/hid-core.c, usbhid_output_report, by way of
   usb_interrupt_msg). A thread that writes report after report can come
   back too late for every second turn. On Windows a 2026 Steam Controller's
   Puck took about 250 reports a second that way, where it needs 258.

   Two threads leave no gap: while one report is on the wire, the next one
   waits behind it in the kernel. Two writes do not wait for each other,
   since hidraw_write holds its lock for reading only (drivers/hid/hidraw.c).

   The reports leave in the order they came in. A thread takes the next one
   only when the thread before it waits for USB, which it does once its
   report is in line (drivers/usb/core/message.c, usb_start_wait_urb:
   usb_submit_urb, then the wait). That it sleeps says too little: while a
   program opens a hidraw node, every write waits in hidraw_write before its
   report has gone anywhere. */
enum { WRITERS = 2 };

struct queued_write
{
    OVERLAPPED *ov; /* the caller's, or NULL for a WriteFile that waits */
    DWORD *end;     /* where that WriteFile looks for its end */
    struct queued_write *next;
    uint16_t length;
    uint8_t report[];
};

struct write_queue
{
    int fd, own; /* the caller's number, and a duplicate of its descriptor */
    int threads, closed;
    const int *leaving; /* the thread whose report is on its way into the kernel */
    pthread_cond_t work;
    struct hid_layout layout;
    struct queued_write *first, **last;
    struct write_queue *next;
};

static pthread_mutex_t writes_lock = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t write_over = PTHREAD_COND_INITIALIZER;
static struct write_queue *write_queues;

/* Whether the thread behind this /proc/thread-self/wchan waits for USB: the
   file has the name of the kernel's function that the thread sleeps in, and
   0 while it runs. A kernel that names none gives 0 as well, and then each
   report waits for the end of the one before it. */
static int waits_for_usb(int wchan)
{
    char name[4];
    return pread(wchan, name, sizeof name, 0) == sizeof name && !memcmp(name, "usb_", 4);
}

/* Under writes_lock: ends a queued write. It was pending, so its event is
   set whatever its end, as Windows sets it. */
static void write_ended(struct queued_write *w, DWORD error)
{
    if (w->ov) {
        w->ov->InternalHigh = error ? 0 : w->length;
        w->ov->Internal = status_of(error);
        overlapped_event(w->ov, 1);
    } else
        w->end[0] = error;
    free(w);
    pthread_cond_broadcast(&write_over);
}

static void *write_reports(void *argument)
{
    struct write_queue *q = argument;
    int wchan = open("/proc/thread-self/wchan", O_RDONLY | O_CLOEXEC);
    pthread_setname_np(pthread_self(), "hid writes");
    run_ahead(1);
    pthread_mutex_lock(&writes_lock);
    while (q->first || !q->closed) {
        if (!q->first) {
            pthread_cond_wait(&q->work, &writes_lock);
            continue;
        }
        if (q->leaving && !waits_for_usb(q->leaving[0])) {
            pthread_mutex_unlock(&writes_lock);
            usleep(50);
            pthread_mutex_lock(&writes_lock);
            continue;
        }
        struct queued_write *w = q->first;
        q->first = w->next;
        if (!q->first)
            q->last = &q->first;
        q->leaving = &wchan;
        pthread_mutex_unlock(&writes_lock);
        DWORD error = send_report(q->own, w->report, w->length);
        pthread_mutex_lock(&writes_lock);
        if (q->leaving == &wchan)
            q->leaving = NULL;
        write_ended(w, error);
    }
    int last = !--q->threads;
    pthread_mutex_unlock(&writes_lock);
    if (wchan >= 0)
        close(wchan);
    if (last) {
        close(q->own);
        pthread_cond_destroy(&q->work);
        free(q);
    }
    return NULL;
}

/* Under writes_lock: the queue of a caller's number, or NULL. */
static struct write_queue *writes_of(int fd)
{
    struct write_queue *q = write_queues;
    while (q && q->fd != fd)
        q = q->next;
    return q;
}

/* Under writes_lock: a queue for a caller's number, with its threads. NULL
   with errno set to a Win32 error when it cannot be. */
static struct write_queue *begin_writes(int fd)
{
    struct write_queue *q = calloc(1, sizeof *q);
    if (!q || read_layout(fd, &q->layout) != 0) {
        int e = q ? errno : ERROR_NOT_ENOUGH_MEMORY;
        free(q);
        errno = e;
        return NULL;
    }
    q->fd = fd;
    q->own = fcntl(fd, F_DUPFD_CLOEXEC, 0);
    q->last = &q->first;
    pthread_cond_init(&q->work, NULL);
    for (int i = 0; q->own >= 0 && i < WRITERS; i++) {
        pthread_t t;
        if (pthread_create(&t, NULL, write_reports, q) != 0)
            break;
        pthread_detach(t);
        q->threads++;
    }
    if (!q->threads) {
        if (q->own >= 0)
            close(q->own);
        pthread_cond_destroy(&q->work);
        free(q);
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return NULL;
    }
    q->next = write_queues;
    write_queues = q;
    return q;
}

/* Under writes_lock: puts a report at the end of the line. NULL with no
   memory for it. */
static struct queued_write *put_in_line(struct write_queue *q, const uint8_t *report, uint16_t length, OVERLAPPED *ov, DWORD *end)
{
    struct queued_write *w = malloc(sizeof *w + length);
    if (!w)
        return NULL;
    memcpy(w->report, report, length);
    w->ov = ov;
    w->end = end;
    w->length = length;
    w->next = NULL;
    q->last[0] = w;
    q->last = &w->next;
    pthread_cond_signal(&q->work);
    return w;
}

/* CloseHandle ends the writes of a node's number: those that have not left
   end as canceled, and the threads end with the write they are in. */
static void end_writes(int fd)
{
    pthread_mutex_lock(&writes_lock);
    for (struct write_queue **p = &write_queues; *p; p = &(*p)->next) {
        struct write_queue *q = *p;
        if (q->fd != fd)
            continue;
        *p = q->next;
        while (q->first) {
            struct queued_write *w = q->first;
            q->first = w->next;
            write_ended(w, ERROR_OPERATION_ABORTED);
        }
        q->last = &q->first;
        q->closed = 1;
        pthread_cond_broadcast(&q->work);
        break;
    }
    pthread_mutex_unlock(&writes_lock);
}

/* For a WriteFile while its node has a queue: the report takes its place
   behind those that wait, and the call returns when it has left. Returns 0
   for a node with no queue. */
static int write_in_turn(int fd, const uint8_t *report, uint16_t length, DWORD *error)
{
    pthread_mutex_lock(&writes_lock);
    struct write_queue *q = writes_of(fd);
    if (q) {
        DWORD end = ERROR_IO_PENDING;
        if (!put_in_line(q, report, length, NULL, &end))
            end = ERROR_NOT_ENOUGH_MEMORY;
        while (end == ERROR_IO_PENDING)
            pthread_cond_wait(&write_over, &writes_lock);
        error[0] = end;
    }
    pthread_mutex_unlock(&writes_lock);
    return q != NULL;
}

/* For GetOverlappedResult: until a write has left, if its node has a queue. */
static void queued_write_wait(int fd, OVERLAPPED *ov)
{
    pthread_mutex_lock(&writes_lock);
    if (writes_of(fd))
        while ((uint32_t)ov->Internal == STATUS_PENDING)
            pthread_cond_wait(&write_over, &writes_lock);
    pthread_mutex_unlock(&writes_lock);
}

/* WriteFile with an OVERLAPPED, for a stream of reports: the write is
   pending (ERROR_IO_PENDING) when the call returns, the report leaves
   behind those before it, and then the OVERLAPPED's event is set.
   model/lines.json puts it in place of WriteFile where PadForge streams
   samples to a 2026 Steam Controller (TritonPcmSupport.cs, TrySubmit),
   which counts the reports that are still on their way. WriteFile (above)
   sends its report within the call. The checks are WriteFile's. */
EXPORT BOOL BoxQueueWrite(HANDLE file, const void *buffer, DWORD length, OVERLAPPED *ov)
{
    int fd = hid_fd(file);
    if (fd < 0 || !ov) {
        errno = fd < 0 ? ERROR_INVALID_HANDLE : ERROR_INVALID_PARAMETER;
        return 0;
    }
    overlapped_event(ov, 0);
    if (!buffer || !length)
        return io_done(ov, ERROR_INVALID_USER_BUFFER, 0);
    const uint8_t *report = buffer;
    DWORD error = 0;
    pthread_mutex_lock(&writes_lock);
    struct write_queue *q = writes_of(fd);
    if (!q)
        q = begin_writes(fd);
    if (!q)
        error = (DWORD)errno;
    else {
        int numbered;
        uint16_t want = report_length(&q->layout, HID_OUT, report[0], &numbered);
        struct queued_write *w = NULL;
        if (!want || length < want)
            error = ERROR_INVALID_PARAMETER;
        else if (!(w = put_in_line(q, report, want, ov, NULL)))
            error = ERROR_NOT_ENOUGH_MEMORY;
        else {
            if (!numbered)
                w->report[0] = 0;
            ov->InternalHigh = 0;
            ov->Internal = STATUS_PENDING;
        }
    }
    pthread_mutex_unlock(&writes_lock);
    if (error)
        return io_done(ov, error, 0);
    errno = ERROR_IO_PENDING;
    return 0;
}

/* A feature or input report asked for by GET_REPORT, at the length of the
   caller's buffer, which must hold the report byte 0 names, as Wine's
   hid_device_xfer_report checks (device.c 465-485). A report with no ID
   is asked for with 0 in byte 0, and the caller's byte 0 is put back
   once the kernel answers, as Wine's hidraw bridge leaves it: the bridge
   reads such a report into a buffer of its own and copies only what
   follows byte 0 (dlls/winebus.sys/bus_udev.c 402-410). The kernel's
   count counts byte 0 and is returned, or -1 with errno set to a Win32
   error. numbered tells whether the report has an ID. */
static int get_report(HANDLE file, int type, uint8_t *buffer, DWORD length, int *numbered)
{
    int fd = hid_fd(file);
    if (fd < 0) {
        errno = ERROR_INVALID_HANDLE;
        return -1;
    }
    if (!buffer || !length) {
        errno = ERROR_INVALID_USER_BUFFER;
        return -1;
    }
    struct hid_layout *l = malloc(sizeof *l);
    if (!l) {
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return -1;
    }
    if (read_layout(fd, l) != 0) {
        int e = errno;
        free(l);
        errno = e;
        return -1;
    }
    uint16_t want = report_length(l, type, buffer[0], numbered);
    free(l);
    if (!want || length < want) {
        errno = ERROR_INVALID_PARAMETER;
        return -1;
    }
    uint8_t first = buffer[0];
    if (!*numbered)
        buffer[0] = 0;
    DWORD size = length > HID_REPORT_MAX ? HID_REPORT_MAX : length;
    int n;
    do
        n = ioctl(fd, type == HID_FEATURE ? HIDIOCGFEATURE(size) : HIDIOCGINPUT(size), buffer);
    while (n < 0 && errno == EINTR);
    int e = errno;
    if (!*numbered)
        buffer[0] = first;
    if (n < 0) {
        errno = hid_error(e);
        return -1;
    }
    errno = 0;
    return n;
}

/* A feature or output report sent by SET_REPORT at its own length, with
   0 in byte 0 for a report with no ID, as Wine's hid_device_xfer_report
   sends it (device.c 486-489 and 504-509). */
static BOOL set_report(HANDLE file, int type, const uint8_t *buffer, DWORD length)
{
    int fd = hid_fd(file);
    if (fd < 0) {
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    if (!buffer || !length) {
        errno = ERROR_INVALID_USER_BUFFER;
        return 0;
    }
    struct hid_layout *l = malloc(sizeof *l);
    if (!l) {
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return 0;
    }
    if (read_layout(fd, l) != 0) {
        int e = errno;
        free(l);
        errno = e;
        return 0;
    }
    int numbered;
    uint16_t want = report_length(l, type, buffer[0], &numbered);
    free(l);
    if (!want || length < want || want > HID_REPORT_MAX) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    uint8_t *out = malloc(want);
    if (!out) {
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return 0;
    }
    memcpy(out, buffer, want);
    if (!numbered)
        out[0] = 0;
    int n;
    do
        n = ioctl(fd, type == HID_FEATURE ? HIDIOCSFEATURE(want) : HIDIOCSOUTPUT(want), out);
    while (n < 0 && errno == EINTR);
    int e = errno;
    free(out);
    errno = n < 0 ? hid_error(e) : 0;
    return n >= 0;
}

EXPORT BOOL HidD_GetFeature(HANDLE file, void *buffer, DWORD length)
{
    int numbered;
    return get_report(file, HID_FEATURE, buffer, length, &numbered) >= 0;
}

EXPORT BOOL HidD_SetFeature(HANDLE file, const void *buffer, DWORD length)
{
    return set_report(file, HID_FEATURE, buffer, length);
}

EXPORT BOOL HidD_GetInputReport(HANDLE file, void *buffer, DWORD length)
{
    int numbered;
    return get_report(file, HID_IN, buffer, length, &numbered) >= 0;
}

/* HidD_SetOutputReport. Windows sends it by SET_REPORT on the control
   pipe. HIDIOCSOUTPUT sends an output report as a write does, on the
   interrupt pipe when the device has one (drivers/hid/hidraw.c 149-162
   and 473-474),
   so a device that takes output reports only by SET_REPORT gets this one
   on its interrupt pipe on the box. */
EXPORT BOOL HidD_SetOutputReport(HANDLE file, const void *buffer, DWORD length)
{
    return set_report(file, HID_OUT, buffer, length);
}

/* DeviceIoControl, for the three requests PadForge makes on a HID
   collection's handle, on a hidraw node: IOCTL_HID_GET_FEATURE
   (HidReportChannel.GetReport, and the analog keyboard channel's
   GetFeature, AnalogKeyboardHid.cs 721-730), and IOCTL_HID_SET_FEATURE and
   IOCTL_HID_SET_OUTPUT_REPORT (that channel's SetFeature and
   SendOutputReport, 708-719). A get uses the output buffer both ways
   (METHOD_OUT_DIRECT, Wine's device.c 450-454). Its count leaves out byte 0
   of a report with no ID, as Windows counts it (hidapi windows/hid.c
   1987-1992), where Wine's hidraw bridge counts that byte (bus_udev.c
   412-416). A set takes its report from the input buffer (device.c
   455-458) and sends it as HidD_SetFeature and HidD_SetOutputReport do,
   which make the same two requests (Wine's dlls/hid/hidd.c 111-115 and
   162-166). Its count is 0, as Microsoft's pages for the two requests
   state the HID class driver sets it (ni-hidclass-ioctl_hid_set_feature.md
   and ni-hidclass-ioctl_hid_set_output_report.md, 89-91), where Wine passes
   the minidriver's count on. Any other request fails with
   ERROR_NOT_SUPPORTED, as Wine's HID class answers it (device.c 674-680).
   The request ends within the call. */
EXPORT BOOL DeviceIoControl(HANDLE file, DWORD code, void *in, DWORD in_length, void *out, DWORD out_length,
                            DWORD *returned, OVERLAPPED *ov)
{
    if (hid_fd(file) < 0) {
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    overlapped_event(ov, 0);
    if (code == IOCTL_HID_SET_FEATURE || code == IOCTL_HID_SET_OUTPUT_REPORT) {
        if (!set_report(file, code == IOCTL_HID_SET_FEATURE ? HID_FEATURE : HID_OUT, in, in_length))
            return io_done(ov, (DWORD)errno, 0);
        if (returned)
            returned[0] = 0;
        return io_done(ov, 0, 0);
    }
    if (code != IOCTL_HID_GET_FEATURE)
        return io_done(ov, ERROR_NOT_SUPPORTED, 0);
    int numbered;
    int n = get_report(file, HID_FEATURE, out, out_length, &numbered);
    if (n < 0)
        return io_done(ov, (DWORD)errno, 0);
    DWORD count = (DWORD)(numbered || n == 0 ? n : n - 1);
    if (returned)
        returned[0] = count;
    return io_done(ov, 0, count);
}

/* HidD_GetPreparsedData, HidP_GetCaps and HidD_FreePreparsedData. The
   preparsed data is the box's own: the caps read from the node's
   descriptor behind Wine's magic (dlls/hidparse.sys/main.c 448), which
   HidP_GetCaps checks as Wine's does (dlls/hid/hidp.c 176). It is one
   block that points at nothing outside itself, as Windows' is, so a copy
   of its size bytes works as the original does. The descriptor's caps
   (struct hid_cap below) follow the header, the input ones first, then
   the output and the feature ones. */
struct preparsed
{
    char magic[8];
    uint32_t size;
    HIDP_CAPS caps;
    uint32_t first[3], count[3]; /* each report type's caps */
};

static struct preparsed *read_preparsed(int fd);

EXPORT BOOL HidD_GetPreparsedData(HANDLE file, void **data)
{
    int fd = hid_fd(file);
    if (fd < 0 || !data) {
        errno = fd < 0 ? ERROR_INVALID_HANDLE : ERROR_NOACCESS;
        return 0;
    }
    struct preparsed *p = read_preparsed(fd);
    if (!p)
        return 0;
    data[0] = p;
    errno = 0;
    return 1;
}

static int is_preparsed(const void *data)
{
    return data && !memcmp(((const struct preparsed *)data)->magic, "HidP KDR", 8);
}

EXPORT uint32_t HidP_GetCaps(const void *data, HIDP_CAPS *caps)
{
    if (!is_preparsed(data))
        return HIDP_STATUS_INVALID_PREPARSED_DATA;
    caps[0] = ((const struct preparsed *)data)->caps;
    return HIDP_STATUS_SUCCESS;
}

EXPORT BOOL HidD_FreePreparsedData(void *data)
{
    if (!is_preparsed(data))
        return 0;
    memset(data, 0, sizeof(struct preparsed));
    free(data);
    return 1;
}

/* The HidP_ calls read the caps that
   Wine's parser makes from a descriptor (dlls/hidparse.sys/main.c
   331-416). A main item with a report count makes one cap for each usage
   or usage range before it (401-408). In a variable item the last usage
   takes the fields the others leave and each other usage one field (389
   and 407), and its caps go in that order, the last usage first, which
   is also the order of their data indices (340-346 and 406). An array
   item's caps each name all its fields, take their data indices in the
   order of their usages and are kept in the reverse order (406). A cap
   is a button when its field is one bit or its item is an array (394),
   and absolute unless its item says Relative (392). Its link collection
   is the collection that holds it, with that collection's usage page and
   first usage (299-311), back to the outer one at End Collection
   (317-328). The logical and physical limits, the unit and its exponent
   are global items as the usage page is (185-197), read signed
   (527-530), and the string and designator indices are local items as
   the usages are (206-218 and 604-627). A cap with no usage takes no
   data index and is not kept, since no HidP_ call reads one
   (dlls/hid/hidp.c 86, 197 and 429). A usage has its field in its item
   at its place among the item's usages, and an array's caps all start
   where the item starts (Windows' own caps in hidapi's
   windows/test/data/046D_C534_0080_0001.pp_data, with more set on each
   cap but an item's last). A report's first item starts after the byte
   of its ID, and an item with no usage takes its room too. A usage whose
   item has fewer fields than usages has none, and no call reads or sets
   it. The walk is parse_layout's, over the whole descriptor, and fails
   where that one fails. */
struct hid_cap
{
    uint16_t page, usage_min, usage_max, bit_field, bit_size, report_count;
    uint16_t link, link_page, link_usage;
    uint16_t string_min, string_max, designator_min, designator_max;
    uint16_t index_min, index_max;
    uint16_t place; /* in an array, the value of a field that names usage_min */
    uint8_t id, button, range, string_range, designator_range;
    uint8_t array, more; /* an array of fields over one bit, and that the next cap is the same array's */
    int32_t logical_min, logical_max, physical_min, physical_max, unit, unit_exp;
    uint32_t bit; /* where its first field starts, counted from the report's byte 0 */
};

/* A descriptor's caps by report type, in the order Wine keeps them. */
struct hid_caps
{
    struct hid_cap *cap[3];
    size_t count[3], room[3];
};

static void free_caps(struct hid_caps *c)
{
    if (!c)
        return;
    for (int t = 0; t < 3; t++)
        free(c->cap[t]);
    free(c);
}

/* Returns 0, or -1 with errno set when the list cannot grow. A report
   type holds at most 0xFFFF caps, the most a USHORT count can name. */
static int add_cap(struct hid_caps *c, int t, const struct hid_cap *cap)
{
    if (c->count[t] == 0xFFFF) {
        errno = ERROR_GEN_FAILURE;
        return -1;
    }
    if (c->count[t] == c->room[t]) {
        size_t room = c->room[t] ? c->room[t] * 2 : 16;
        struct hid_cap *grown = realloc(c->cap[t], room * sizeof *grown);
        if (!grown) {
            errno = ERROR_NOT_ENOUGH_MEMORY;
            return -1;
        }
        c->cap[t] = grown;
        c->room[t] = room;
    }
    c->cap[t][c->count[t]++] = *cap;
    return 0;
}

/* Fills c from a descriptor. Returns 0, or -1 with errno set to a Win32
   error: ERROR_GEN_FAILURE for a descriptor that does not parse. */
static int parse_caps(const uint8_t *d, size_t n, struct hid_caps *c)
{
    struct cap_globals
    {
        uint32_t page, size, id, count;
        int32_t logical_min, logical_max, physical_min, physical_max, unit, unit_exp;
    } g, stack[HID_GLOBAL_STACK];
    struct cap_link
    {
        uint16_t link, page, usage;
    } at = { 0, 0, 0 }, *outer = NULL;
    size_t open = 0, outer_room = 0;
    int pushed = 0, usages = 0, range = 0, string_range = 0, designator_range = 0, result = -1;
    uint16_t page[256], usage_min[256], usage_max[256];
    uint16_t string_min = 0, string_max = 0, designator_min = 0, designator_max = 0;
    uint16_t nodes = 0, data_count[3] = { 0, 0, 0 };
    uint32_t bits[3][256];
    struct hid_cap made[256];
    memset(bits, 0, sizeof bits);
    memset(&g, 0, sizeof g);
    errno = ERROR_GEN_FAILURE;
    for (size_t i = 0; i < n;) {
        uint8_t prefix = d[i];
        if (prefix == 0xFE) {
            if (i + 1 >= n || i + 3 + (size_t)d[i + 1] > n)
                goto done;
            i += 3 + (size_t)d[i + 1];
            continue;
        }
        size_t size = prefix & 3;
        if (size == 3)
            size = 4;
        if (i + 1 + size > n)
            goto done;
        uint32_t value = 0;
        for (size_t k = 0; k < size; k++)
            value |= (uint32_t)d[i + 1 + k] << (8 * k);
        int32_t signed_value = size == 1 ? (int8_t)value : size == 2 ? (int16_t)value : (int32_t)value;
        uint16_t usage_page = value >> 16 ? (uint16_t)(value >> 16) : (uint16_t)g.page;
        i += 1 + size;
        switch (prefix & 0xFC) {
        case 0x80: /* Input */
        case 0x90: /* Output */
        case 0xB0: { /* Feature */
            int t = (prefix & 0xF0) == 0x80 ? HID_IN : (prefix & 0xF0) == 0x90 ? HID_OUT : HID_FEATURE;
            uint32_t start = bits[t][g.id] ? bits[t][g.id] : 8;
            uint64_t end = start + (uint64_t)g.size * g.count;
            if (end > 8u * 0xFFFFu)
                goto done;
            bits[t][g.id] = (uint32_t)end;
            if (g.count) {
                int total = usages ? usages : 1, array = !(value & 2);
                for (int k = 0; k < total; k++) {
                    int u = array ? k : total - 1 - k;
                    struct hid_cap *cap = &made[array ? total - 1 - k : k];
                    memset(cap, 0, sizeof *cap);
                    if (usages) {
                        cap->page = page[u];
                        cap->usage_min = usage_min[u];
                        cap->usage_max = usage_max[u];
                    }
                    uint16_t span = !cap->usage_min && !cap->usage_max ? 0xFFFF
                                                                       : (uint16_t)(cap->usage_max - cap->usage_min);
                    cap->index_min = data_count[t];
                    cap->index_max = (uint16_t)(cap->index_min + span);
                    data_count[t] = (uint16_t)(cap->index_max + 1);
                    uint32_t before = array ? 0 : (uint32_t)u < g.count ? (uint32_t)u : g.count;
                    cap->bit = start + before * g.size;
                    cap->report_count = (uint16_t)(array || u == total - 1 ? g.count - before : before < g.count);
                    cap->array = array && g.size > 1;
                    cap->place = (uint16_t)(range && !cap->usage_min ? 0 : u + 1);
                    cap->bit_field = (uint16_t)value;
                    cap->bit_size = (uint16_t)g.size;
                    cap->id = (uint8_t)g.id;
                    cap->button = g.size == 1 || array;
                    cap->range = (uint8_t)range;
                    cap->link = at.link;
                    cap->link_page = at.page;
                    cap->link_usage = at.usage;
                    cap->string_min = string_min;
                    cap->string_max = string_max;
                    cap->string_range = (uint8_t)string_range;
                    cap->designator_min = designator_min;
                    cap->designator_max = designator_max;
                    cap->designator_range = (uint8_t)designator_range;
                    cap->logical_min = g.logical_min;
                    cap->logical_max = g.logical_max;
                    cap->physical_min = g.physical_min;
                    cap->physical_max = g.physical_max;
                    cap->unit = g.unit;
                    cap->unit_exp = g.unit_exp;
                }
                for (int k = 0, kept = 0; k < total; k++) {
                    if (!made[k].usage_min && !made[k].usage_max)
                        continue;
                    if (kept++ && made[k].array)
                        c->cap[t][c->count[t] - 1].more = 1;
                    if (add_cap(c, t, &made[k]) != 0)
                        goto done;
                }
                errno = ERROR_GEN_FAILURE;
            }
            usages = range = string_range = designator_range = 0;
            string_min = string_max = designator_min = designator_max = 0;
            break;
        }
        case 0xA0: /* Collection */
            if (open == outer_room) {
                size_t room = outer_room ? outer_room * 2 : 8;
                struct cap_link *grown = realloc(outer, room * sizeof *grown);
                if (!grown) {
                    errno = ERROR_NOT_ENOUGH_MEMORY;
                    goto done;
                }
                outer = grown;
                outer_room = room;
            }
            outer[open++] = at;
            at.link = nodes;
            at.page = (uint16_t)g.page;
            at.usage = usages ? usage_min[0] : 0;
            if (nodes < 0xFFFF)
                nodes++;
            usages = range = string_range = designator_range = 0;
            string_min = string_max = designator_min = designator_max = 0;
            break;
        case 0xC0: /* End Collection */
            if (!open)
                goto done;
            at = outer[--open];
            usages = range = string_range = designator_range = 0;
            string_min = string_max = designator_min = designator_max = 0;
            break;
        case 0x04: /* Usage Page */
            g.page = value & 0xFFFF;
            break;
        case 0x14: /* Logical Minimum */
            g.logical_min = signed_value;
            break;
        case 0x24: /* Logical Maximum */
            g.logical_max = signed_value;
            break;
        case 0x34: /* Physical Minimum */
            g.physical_min = signed_value;
            break;
        case 0x44: /* Physical Maximum */
            g.physical_max = signed_value;
            break;
        case 0x54: /* Unit Exponent */
            g.unit_exp = signed_value;
            break;
        case 0x64: /* Unit */
            g.unit = signed_value;
            break;
        case 0x74: /* Report Size */
            g.size = value & 0xFFFF;
            break;
        case 0x84: /* Report ID */
            g.id = value & 0xFF;
            break;
        case 0x94: /* Report Count */
            g.count = value & 0xFFFF;
            break;
        case 0xA4: /* Push */
            if (pushed == HID_GLOBAL_STACK)
                goto done;
            stack[pushed++] = g;
            break;
        case 0xB4: /* Pop */
            if (!pushed)
                goto done;
            g = stack[--pushed];
            break;
        case 0x08: /* Usage */
            if (range)
                usages = 0;
            if (usages == 255)
                goto done;
            page[usages] = usage_page;
            usage_min[usages] = usage_max[usages] = (uint16_t)value;
            usages++;
            range = 0;
            break;
        case 0x18: /* Usage Minimum */
            if (!range)
                usage_max[0] = 0;
            page[0] = usage_page;
            usage_min[0] = (uint16_t)value;
            usages = range = 1;
            break;
        case 0x28: /* Usage Maximum */
            if (!range)
                usage_min[0] = 0;
            page[0] = usage_page;
            usage_max[0] = (uint16_t)value;
            usages = range = 1;
            break;
        case 0x38: /* Designator Index */
            designator_min = designator_max = (uint16_t)value;
            designator_range = 0;
            break;
        case 0x48: /* Designator Minimum */
            designator_min = (uint16_t)value;
            designator_range = 1;
            break;
        case 0x58: /* Designator Maximum */
            designator_max = (uint16_t)value;
            designator_range = 1;
            break;
        case 0x78: /* String Index */
            string_min = string_max = (uint16_t)value;
            string_range = 0;
            break;
        case 0x88: /* String Minimum */
            string_min = (uint16_t)value;
            string_range = 1;
            break;
        case 0x98: /* String Maximum */
            string_max = (uint16_t)value;
            string_range = 1;
            break;
        default:
            break;
        }
    }
    result = 0;
    errno = 0;
done:
    free(outer);
    return result;
}

/* The preparsed data of a descriptor, or NULL with errno set to a Win32
   error. */
static struct preparsed *make_preparsed(const uint8_t *d, size_t n)
{
    struct hid_layout *l = malloc(sizeof *l);
    struct hid_caps *c = calloc(1, sizeof *c);
    struct preparsed *p = NULL;
    int e = ERROR_NOT_ENOUGH_MEMORY;
    if (!l || !c)
        goto done;
    if (parse_layout(d, n, l) != 0) {
        e = ERROR_GEN_FAILURE;
        goto done;
    }
    if (parse_caps(d, n, c) != 0) {
        e = errno;
        goto done;
    }
    size_t size = sizeof *p + (c->count[0] + c->count[1] + c->count[2]) * sizeof(struct hid_cap);
    p = calloc(1, size);
    if (!p)
        goto done;
    memcpy(p->magic, "HidP KDR", 8);
    p->size = (uint32_t)size;
    p->caps.Usage = l->usage;
    p->caps.UsagePage = l->usage_page;
    p->caps.InputReportByteLength = l->longest[HID_IN];
    p->caps.OutputReportByteLength = l->longest[HID_OUT];
    p->caps.FeatureReportByteLength = l->longest[HID_FEATURE];
    p->caps.NumberLinkCollectionNodes = l->collections;
    p->caps.NumberInputButtonCaps = l->buttons[HID_IN];
    p->caps.NumberInputValueCaps = l->values[HID_IN];
    p->caps.NumberInputDataIndices = l->indices[HID_IN];
    p->caps.NumberOutputButtonCaps = l->buttons[HID_OUT];
    p->caps.NumberOutputValueCaps = l->values[HID_OUT];
    p->caps.NumberOutputDataIndices = l->indices[HID_OUT];
    p->caps.NumberFeatureButtonCaps = l->buttons[HID_FEATURE];
    p->caps.NumberFeatureValueCaps = l->values[HID_FEATURE];
    p->caps.NumberFeatureDataIndices = l->indices[HID_FEATURE];
    struct hid_cap *to = (struct hid_cap *)(p + 1);
    for (int t = 0; t < 3; t++) {
        p->first[t] = t ? p->first[t - 1] + p->count[t - 1] : 0;
        p->count[t] = (uint32_t)c->count[t];
        if (c->count[t])
            memcpy(to + p->first[t], c->cap[t], c->count[t] * sizeof *to);
    }
done:
    free(l);
    free_caps(c);
    if (!p)
        errno = e;
    return p;
}

_Static_assert(sizeof(struct preparsed) % _Alignof(struct hid_cap) == 0, "the caps after struct preparsed");

/* A report type's caps in the preparsed data. */
static const struct hid_cap *caps_of(const struct preparsed *p, int type)
{
    return (const struct hid_cap *)(p + 1) + p->first[type];
}

/* A report type's report length, from HidP_GetCaps. */
static uint16_t caps_length(const struct preparsed *p, int type)
{
    return type == HID_IN    ? p->caps.InputReportByteLength
           : type == HID_OUT ? p->caps.OutputReportByteLength
                             : p->caps.FeatureReportByteLength;
}

/* The preparsed data of a node, or of the collection a handle was opened
   for (opened_collection), its descriptor read as read_layout reads it. NULL
   with errno set to a Win32 error when it cannot be made. */
static struct preparsed *read_preparsed(int fd)
{
    int size = 0;
    if (ioctl(fd, HIDIOCGRDESCSIZE, &size) < 0) {
        errno = hid_error(errno);
        return NULL;
    }
    struct hidraw_report_descriptor *d = malloc(sizeof *d);
    if (!d) {
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return NULL;
    }
    d->size = size < 0 ? 0 : size > HID_MAX_DESCRIPTOR_SIZE - 1 ? HID_MAX_DESCRIPTOR_SIZE - 1 : (uint32_t)size;
    int number = opened_collection(fd);
    struct preparsed *p = NULL;
    if (ioctl(fd, HIDIOCGRDESC, d) < 0)
        errno = hid_error(errno);
    else
        p = make_preparsed(d->value, number ? cut_collection(d->value, d->size, number) : d->size);
    int e = errno;
    free(d);
    errno = e;
    return p;
}

#define HIDP_STATUS_INVALID_REPORT_TYPE 0xC0110002u
#define HIDP_STATUS_INVALID_REPORT_LENGTH 0xC0110003u
#define HIDP_STATUS_USAGE_NOT_FOUND 0xC0110004u
#define HIDP_STATUS_BUFFER_TOO_SMALL 0xC0110007u
#define HIDP_STATUS_REPORT_DOES_NOT_EXIST 0xC0110010u

/* HIDP_VALUE_CAPS (Wine's include/ddk/hidpi.h 70-117), 72 bytes, with its
   union's Range form: in the NotRange form UsageMin is Usage, StringMin
   StringIndex, DesignatorMin DesignatorIndex and DataIndexMin DataIndex,
   and the four other fields are reserved. */
typedef struct
{
    uint16_t UsagePage;
    uint8_t ReportID, IsAlias;
    uint16_t BitField, LinkCollection, LinkUsage, LinkUsagePage;
    uint8_t IsRange, IsStringRange, IsDesignatorRange, IsAbsolute, HasNull, Reserved;
    uint16_t BitSize, ReportCount, Reserved2[5];
    uint32_t UnitsExp, Units;
    int32_t LogicalMin, LogicalMax, PhysicalMin, PhysicalMax;
    uint16_t UsageMin, UsageMax, StringMin, StringMax, DesignatorMin, DesignatorMax, DataIndexMin, DataIndexMax;
} HIDP_VALUE_CAPS;

_Static_assert(sizeof(HIDP_VALUE_CAPS) == 72, "HIDP_VALUE_CAPS");

/* One value cap as Wine's get_value_caps fills it (dlls/hid/hidp.c
   752-804), and as Windows 11's hid.dll does: the four reserved fields of
   the NotRange form repeat the usage, the string, the designator and the
   data index beside them. The fields Wine leaves as the caller had them
   are zero. */
static void fill_value_caps(HIDP_VALUE_CAPS *v, const struct hid_cap *c)
{
    memset(v, 0, sizeof *v);
    v->UsagePage = c->page;
    v->ReportID = c->id;
    v->LinkCollection = c->link;
    v->LinkUsagePage = c->link_page;
    v->LinkUsage = c->link_usage;
    v->BitField = c->bit_field;
    v->IsAbsolute = !(c->bit_field & 0x04);
    v->HasNull = (c->bit_field & 0x40) != 0;
    v->BitSize = c->bit_size;
    v->UnitsExp = (uint32_t)c->unit_exp;
    v->Units = (uint32_t)c->unit;
    v->LogicalMin = c->logical_min;
    v->LogicalMax = c->logical_max;
    v->PhysicalMin = c->physical_min;
    v->PhysicalMax = c->physical_max;
    v->IsRange = c->range;
    v->ReportCount = c->range ? 1 : c->report_count;
    v->UsageMin = c->usage_min;
    v->UsageMax = c->usage_max;
    v->DataIndexMin = c->index_min;
    v->DataIndexMax = c->index_max;
    v->IsStringRange = c->string_range;
    v->StringMin = c->string_min;
    v->StringMax = c->string_max;
    v->IsDesignatorRange = c->designator_range;
    v->DesignatorMin = c->designator_min;
    v->DesignatorMax = c->designator_max;
}

/* HidP_GetValueCaps, as Wine's answers it, through
   HidP_GetSpecificValueCaps with no filter (dlls/hid/hidp.c 408-412 and
   806-817): the report type's caps that are not buttons, in the order
   above, as many as count holds. count comes back as how many there are,
   with HIDP_STATUS_BUFFER_TOO_SMALL when that is more than it held, and
   HIDP_STATUS_USAGE_NOT_FOUND when there are none (enum_value_caps,
   97-121). The preparsed data is checked before the report type
   (get_value_caps_range, 38-67). */
EXPORT uint32_t HidP_GetValueCaps(int type, HIDP_VALUE_CAPS *caps, uint16_t *count, const void *data)
{
    if (!is_preparsed(data))
        return HIDP_STATUS_INVALID_PREPARSED_DATA;
    if (type < HID_IN || type > HID_FEATURE)
        return HIDP_STATUS_INVALID_REPORT_TYPE;
    const struct preparsed *p = data;
    size_t room = count[0], found = 0;
    for (uint32_t k = 0; k < p->count[type]; k++) {
        const struct hid_cap *c = &caps_of(p, type)[k];
        if (c->button)
            continue;
        if (found < room)
            fill_value_caps(&caps[found], c);
        found++;
    }
    count[0] = (uint16_t)found;
    if (!found)
        return HIDP_STATUS_USAGE_NOT_FOUND;
    return found > room ? HIDP_STATUS_BUFFER_TOO_SMALL : HIDP_STATUS_SUCCESS;
}

/* HidP_InitializeReportForID, as Wine's (dlls/hid/hidp.c 414-436): a
   length of 0, or one other than the report type's report length from
   HidP_GetCaps, is HIDP_STATUS_INVALID_REPORT_LENGTH (get_value_caps_range,
   38-67), and a report ID that no cap of the type carries is
   HIDP_STATUS_REPORT_DOES_NOT_EXIST. Otherwise the report is zeroed and
   byte 0 set to the ID. AnalogKeyboardHid.cs 315-325 asks it of every ID
   of every type to learn which reports a collection has, the question
   Soup's hwHid::hasReportId asks. */
EXPORT uint32_t HidP_InitializeReportForID(int type, uint8_t id, const void *data, char *report, uint32_t length)
{
    if (!length)
        return HIDP_STATUS_INVALID_REPORT_LENGTH;
    if (!is_preparsed(data))
        return HIDP_STATUS_INVALID_PREPARSED_DATA;
    if (type < HID_IN || type > HID_FEATURE)
        return HIDP_STATUS_INVALID_REPORT_TYPE;
    const struct preparsed *p = data;
    if (length != caps_length(p, type))
        return HIDP_STATUS_INVALID_REPORT_LENGTH;
    uint32_t k = 0;
    while (k < p->count[type] && caps_of(p, type)[k].id != id)
        k++;
    if (k == p->count[type])
        return HIDP_STATUS_REPORT_DOES_NOT_EXIST;
    memset(report, 0, length);
    report[0] = (char)id;
    return HIDP_STATUS_SUCCESS;
}

/* The calls below read and write a report's fields. Wine's dlls/hid/hidp.c
   has the same calls, and Windows 11's hid.dll settled what Wine's leaves
   open or does otherwise: it was asked the same questions with the same
   caps, over real descriptors and made ones. They check the preparsed
   data, then the report type, then the report's length, which must be the
   type's own (get_value_caps_range, 38-67). A cap's report ID must be the
   report's byte 0. A byte 0 of 0 fits every cap, and a call that writes
   puts the ID of the cap it finds there. */
#define HIDP_STATUS_NULL 0x80110001u
#define HIDP_STATUS_VALUE_OUT_OF_RANGE 0xC0110005u
#define HIDP_STATUS_BAD_LOG_PHY_VALUES 0xC0110006u
#define HIDP_STATUS_INCOMPATIBLE_REPORT_ID 0xC011000Au
#define HIDP_STATUS_NOT_VALUE_ARRAY 0xC011000Bu
#define HIDP_STATUS_IS_VALUE_ARRAY 0xC011000Cu
#define HIDP_STATUS_DATA_INDEX_NOT_FOUND 0xC011000Du
#define HIDP_STATUS_BUTTON_NOT_PRESSED 0xC011000Fu
#define HIDP_STATUS_NOT_IMPLEMENTED 0xC0110020u

/* HIDP_BUTTON_CAPS (hidpi.h, Wine's include/ddk/hidpi.h), 72 bytes, its
   union read as HIDP_VALUE_CAPS's is, and HIDP_DATA, 8 bytes, whose value
   is a BOOLEAN in its first byte for a button. */
typedef struct
{
    uint16_t UsagePage;
    uint8_t ReportID, IsAlias;
    uint16_t BitField, LinkCollection, LinkUsage, LinkUsagePage;
    uint8_t IsRange, IsStringRange, IsDesignatorRange, IsAbsolute;
    uint16_t ReportCount, Reserved2;
    uint32_t Reserved[9];
    uint16_t UsageMin, UsageMax, StringMin, StringMax, DesignatorMin, DesignatorMax, DataIndexMin, DataIndexMax;
} HIDP_BUTTON_CAPS;

typedef struct
{
    uint16_t DataIndex, Reserved;
    uint32_t RawValue;
} HIDP_DATA;

_Static_assert(sizeof(HIDP_BUTTON_CAPS) == 72, "HIDP_BUTTON_CAPS");
_Static_assert(sizeof(HIDP_DATA) == 8, "HIDP_DATA");

EXPORT uint32_t HidP_GetButtonCaps(int type, HIDP_BUTTON_CAPS *caps, uint16_t *count, const void *data)
{
    if (!is_preparsed(data))
        return HIDP_STATUS_INVALID_PREPARSED_DATA;
    if (type < HID_IN || type > HID_FEATURE)
        return HIDP_STATUS_INVALID_REPORT_TYPE;
    const struct preparsed *p = data;
    size_t room = count[0], found = 0;
    for (uint32_t k = 0; k < p->count[type]; k++) {
        const struct hid_cap *c = &caps_of(p, type)[k];
        if (!c->button)
            continue;
        if (found < room) {
            HIDP_BUTTON_CAPS *b = &caps[found];
            memset(b, 0, sizeof *b);
            b->UsagePage = c->page;
            b->ReportID = c->id;
            b->LinkCollection = c->link;
            b->LinkUsagePage = c->link_page;
            b->LinkUsage = c->link_usage;
            b->BitField = c->bit_field;
            b->IsAbsolute = !(c->bit_field & 0x04);
            b->ReportCount = c->range ? 1 : c->report_count;
            b->IsRange = c->range;
            b->UsageMin = c->usage_min;
            b->UsageMax = c->usage_max;
            b->DataIndexMin = c->index_min;
            b->DataIndexMax = c->index_max;
            b->IsStringRange = c->string_range;
            b->StringMin = c->string_min;
            b->StringMax = c->string_max;
            b->IsDesignatorRange = c->designator_range;
            b->DesignatorMin = c->designator_min;
            b->DesignatorMax = c->designator_max;
        }
        found++;
    }
    count[0] = (uint16_t)found;
    if (!found)
        return HIDP_STATUS_USAGE_NOT_FOUND;
    return found > room ? HIDP_STATUS_BUFFER_TOO_SMALL : HIDP_STATUS_SUCCESS;
}

/* A report and its type's caps, as a call has them. */
struct hid_report
{
    const struct hid_cap *cap;
    uint32_t count;
    uint8_t *bytes;
};

static uint32_t open_report(int type, const void *data, const char *report, uint32_t length, struct hid_report *r)
{
    if (!is_preparsed(data))
        return HIDP_STATUS_INVALID_PREPARSED_DATA;
    if (type < HID_IN || type > HID_FEATURE)
        return HIDP_STATUS_INVALID_REPORT_TYPE;
    if (!length || length != caps_length(data, type))
        return HIDP_STATUS_INVALID_REPORT_LENGTH;
    r->cap = caps_of(data, type);
    r->count = ((const struct preparsed *)data)->count[type];
    r->bytes = (uint8_t *)(uintptr_t)report;
    return HIDP_STATUS_SUCCESS;
}

/* A field of a report, least significant bit first, from any bit on (HID
   1.11, 8.4). A field over 32 bits gives its low 32, and is filled up
   with zeros. A cap's fields lie within its report, whose length
   caps_length gives, since both come from one count of the bits. A usage
   past the fields of its range reads as 0 and is not written. */
static uint32_t get_field(const uint8_t *report, const struct hid_cap *c, uint32_t field)
{
    uint32_t at = c->bit + field * c->bit_size, value = 0;
    if (field >= c->report_count)
        return 0;
    for (uint32_t k = 0; k < c->bit_size && k < 32; k++, at++)
        value |= (uint32_t)(report[at / 8] >> (at % 8) & 1) << k;
    return value;
}

static void set_field(uint8_t *report, const struct hid_cap *c, uint32_t field, uint32_t value)
{
    uint32_t at = c->bit + field * c->bit_size;
    for (uint32_t k = 0; field < c->report_count && k < c->bit_size; k++, at++) {
        uint8_t bit = (uint8_t)(1u << (at % 8));
        if (k < 32 && value >> k & 1)
            report[at / 8] |= bit;
        else
            report[at / 8] &= (uint8_t)~bit;
    }
}

/* Whether a cap lies in the page and the link collection a call names: 0
   is any collection, and HIDP_LINK_COLLECTION_ROOT the outermost one. */
static int cap_in(const struct hid_cap *c, uint16_t page, uint16_t link)
{
    return c->page == page && (!link || c->link == (link == 0xFFFF ? 0 : link));
}

/* Whether a value (button 0) or button (1) cap holds a usage and has a
   field for it. */
static int cap_holds(const struct hid_cap *c, int button, uint16_t page, uint16_t link, uint16_t usage)
{
    return c->button == button && cap_in(c, page, link) && usage >= c->usage_min && usage <= c->usage_max
           && c->report_count && c->bit_size;
}

/* The first value cap that holds a usage under a report ID that fits the
   report. */
static const struct hid_cap *find_value(const struct hid_report *r, uint16_t page, uint16_t link, uint16_t usage,
                                        uint32_t *status)
{
    status[0] = HIDP_STATUS_USAGE_NOT_FOUND;
    for (uint32_t k = 0; k < r->count; k++) {
        const struct hid_cap *c = &r->cap[k];
        if (!cap_holds(c, 0, page, link, usage))
            continue;
        if (r->bytes[0] && r->bytes[0] != c->id) {
            status[0] = HIDP_STATUS_INCOMPATIBLE_REPORT_ID;
            continue;
        }
        status[0] = HIDP_STATUS_SUCCESS;
        return c;
    }
    return NULL;
}

/* A value usage's field: a range's own for each usage, and the first one
   of a usage with several. */
static uint32_t field_of(const struct hid_cap *c, uint16_t usage)
{
    return c->range ? (uint32_t)(usage - c->usage_min) : 0;
}

EXPORT uint32_t HidP_GetUsageValue(int type, uint16_t page, uint16_t link, uint16_t usage, uint32_t *value,
                                   const void *data, char *report, uint32_t length)
{
    struct hid_report r;
    uint32_t status = open_report(type, data, report, length, &r);
    if (status != HIDP_STATUS_SUCCESS)
        return status;
    const struct hid_cap *c = find_value(&r, page, link, usage, &status);
    if (c)
        value[0] = get_field(r.bytes, c, field_of(c, usage));
    return status;
}

EXPORT uint32_t HidP_SetUsageValue(int type, uint16_t page, uint16_t link, uint16_t usage, uint32_t value,
                                   const void *data, char *report, uint32_t length)
{
    struct hid_report r;
    uint32_t status = open_report(type, data, report, length, &r);
    if (status != HIDP_STATUS_SUCCESS)
        return status;
    const struct hid_cap *c = find_value(&r, page, link, usage, &status);
    if (c) {
        r.bytes[0] = c->id;
        set_field(r.bytes, c, field_of(c, usage), value);
    }
    return status;
}

/* The limits a scaled value goes between: the logical ones for both when
   the physical ones are both 0. */
static int scale_of(const struct hid_cap *c, int32_t *lo, int32_t *hi)
{
    if (!c->physical_min && !c->physical_max) {
        lo[0] = c->logical_min;
        hi[0] = c->logical_max;
        return c->logical_min != c->logical_max;
    }
    lo[0] = c->physical_min;
    hi[0] = c->physical_max;
    return c->logical_min < c->logical_max && lo[0] < hi[0];
}

/* A value in its physical units. The field is read signed whatever its
   logical minimum says, so the upper half of an unsigned field is out of
   range here. Out of range is HIDP_STATUS_NULL for a field with a null
   state and HIDP_STATUS_VALUE_OUT_OF_RANGE for another, with a value of
   0. */
EXPORT uint32_t HidP_GetScaledUsageValue(int type, uint16_t page, uint16_t link, uint16_t usage, int32_t *value,
                                         const void *data, char *report, uint32_t length)
{
    struct hid_report r;
    uint32_t status = open_report(type, data, report, length, &r);
    if (status != HIDP_STATUS_SUCCESS)
        return status;
    const struct hid_cap *c = find_value(&r, page, link, usage, &status);
    if (!c)
        return status;
    uint32_t raw = get_field(r.bytes, c, field_of(c, usage));
    if (c->bit_size < 32 && raw >> (c->bit_size - 1) & 1)
        raw |= ~0u << c->bit_size;
    int32_t lo, hi, field = (int32_t)raw;
    value[0] = 0;
    if (!scale_of(c, &lo, &hi))
        return HIDP_STATUS_BAD_LOG_PHY_VALUES;
    if (field < c->logical_min || field > c->logical_max)
        return c->bit_field & 0x40 ? HIDP_STATUS_NULL : HIDP_STATUS_VALUE_OUT_OF_RANGE;
    int64_t at = (int32_t)(raw - (uint32_t)c->logical_min), span = (int32_t)((uint32_t)hi - (uint32_t)lo);
    int32_t fields = (int32_t)((uint32_t)c->logical_max - (uint32_t)c->logical_min);
    value[0] = lo == c->logical_min && hi == c->logical_max
                   ? field
                   : (int32_t)((uint32_t)lo + (uint32_t)(at * span / fields));
    return HIDP_STATUS_SUCCESS;
}

/* A physical value goes to the field value whose share of the logical
   steps is its share of the physical ones, in 32 bit arithmetic. Without
   physical limits the value goes in as it is, the field's top bit being
   its sign. One out of range sets a field with a null state to its top bit
   alone and fails for another. */
EXPORT uint32_t HidP_SetScaledUsageValue(int type, uint16_t page, uint16_t link, uint16_t usage, int32_t value,
                                         const void *data, char *report, uint32_t length)
{
    struct hid_report r;
    uint32_t status = open_report(type, data, report, length, &r);
    if (status != HIDP_STATUS_SUCCESS)
        return status;
    const struct hid_cap *c = find_value(&r, page, link, usage, &status);
    if (!c)
        return status;
    int32_t lo, hi;
    r.bytes[0] = c->id;
    if (!scale_of(c, &lo, &hi))
        return HIDP_STATUS_BAD_LOG_PHY_VALUES;
    uint32_t raw = (uint32_t)value, top = 1u << (c->bit_size < 32 ? c->bit_size - 1 : 31);
    if (value < lo || value > hi) {
        if (!(c->bit_field & 0x40))
            return HIDP_STATUS_VALUE_OUT_OF_RANGE;
        raw = top;
    } else if (c->physical_min || c->physical_max) {
        int32_t steps = (int32_t)((uint32_t)hi - (uint32_t)lo + 1);
        int32_t part = (int32_t)((raw - (uint32_t)lo) * ((uint32_t)c->logical_max - (uint32_t)c->logical_min + 1));
        if (!steps)
            return HIDP_STATUS_BAD_LOG_PHY_VALUES;
        raw = (uint32_t)c->logical_min + (steps == -1 ? 0u - (uint32_t)part : (uint32_t)(part / steps));
    } else
        raw = (raw & (top - 1)) | (value < 0 ? top : 0);
    set_field(r.bytes, c, field_of(c, usage), raw);
    return HIDP_STATUS_SUCCESS;
}

/* The cap of a usage with several fields, for the two calls that carry
   all of them. A usage of one field or of a range is no value array,
   whatever the report's ID. */
static const struct hid_cap *find_array(const struct hid_report *r, uint16_t page, uint16_t link, uint16_t usage,
                                        uint32_t bytes, int set, uint32_t *status)
{
    status[0] = HIDP_STATUS_USAGE_NOT_FOUND;
    for (uint32_t k = 0; k < r->count; k++) {
        const struct hid_cap *c = &r->cap[k];
        if (!cap_holds(c, 0, page, link, usage))
            continue;
        status[0] = HIDP_STATUS_NOT_VALUE_ARRAY;
        if (c->range || c->report_count == 1)
            return NULL;
        status[0] = HIDP_STATUS_INCOMPATIBLE_REPORT_ID;
        if (r->bytes[0] && r->bytes[0] != c->id)
            continue;
        if (set)
            r->bytes[0] = c->id;
        status[0] = bytes * 8 < (uint32_t)c->bit_size * c->report_count ? HIDP_STATUS_BUFFER_TOO_SMALL
                    : c->bit_size % 8                                   ? HIDP_STATUS_NOT_IMPLEMENTED
                                                                        : HIDP_STATUS_SUCCESS;
        return status[0] == HIDP_STATUS_SUCCESS ? c : NULL;
    }
    return NULL;
}

/* Copies a value array's bytes between the report and a buffer. */
static void copy_array(const struct hid_cap *c, uint8_t *report, uint8_t *value, int set)
{
    struct hid_cap byte = *c;
    uint32_t bytes = (uint32_t)c->bit_size / 8 * c->report_count;
    byte.bit_size = 8;
    byte.report_count = (uint16_t)bytes;
    for (uint32_t k = 0; k < bytes; k++)
        if (set)
            set_field(report, &byte, k, value[k]);
        else
            value[k] = (uint8_t)get_field(report, &byte, k);
}

EXPORT uint32_t HidP_GetUsageValueArray(int type, uint16_t page, uint16_t link, uint16_t usage, char *value,
                                        uint16_t bytes, const void *data, char *report, uint32_t length)
{
    struct hid_report r;
    uint32_t status = open_report(type, data, report, length, &r);
    if (status != HIDP_STATUS_SUCCESS)
        return status;
    const struct hid_cap *c = find_array(&r, page, link, usage, bytes, 0, &status);
    if (c)
        copy_array(c, r.bytes, (uint8_t *)value, 0);
    return status;
}

EXPORT uint32_t HidP_SetUsageValueArray(int type, uint16_t page, uint16_t link, uint16_t usage, char *value,
                                        uint16_t bytes, const void *data, char *report, uint32_t length)
{
    struct hid_report r;
    uint32_t status = open_report(type, data, report, length, &r);
    if (status != HIDP_STATUS_SUCCESS)
        return status;
    const struct hid_cap *c = find_array(&r, page, link, usage, bytes, 1, &status);
    if (c)
        copy_array(c, r.bytes, (uint8_t *)value, 1);
    return status;
}

/* One pressed button of a report. */
struct hid_press
{
    const struct hid_cap *cap;
    uint32_t offset; /* from the cap's usage_min and index_min */
};

/* Walks the pressed buttons of caps[k], and of the caps chained to it when
   it starts an array: a set bit is a usage of its cap, and an array's
   field names one by its value, counted over the array's caps. at is 0 at
   first and moves on. Returns 0 when no more is pressed. */
static int next_press(const struct hid_report *r, uint32_t k, uint32_t *at, struct hid_press *press)
{
    const struct hid_cap *c = &r->cap[k];
    while (at[0] < c->report_count) {
        uint32_t field = at[0]++, value = get_field(r->bytes, c, field);
        if (!value)
            continue;
        press->cap = c;
        press->offset = c->range ? field : 0;
        if (!c->array)
            return 1;
        for (const struct hid_cap *a = c;; a++) {
            press->cap = a;
            press->offset = value - a->place;
            if (value >= a->place)
                return 1;
            if (!a->more)
                break;
        }
    }
    return 0;
}

/* Whether caps[k] is an array's second cap or a later one. */
static int chained(const struct hid_report *r, uint32_t k)
{
    return k && r->cap[k - 1].more;
}

/* HidP_GetUsages: the pressed usages of a page. A value past an array's
   usages names none, and a bit past a range's usages counts on from them.
   length comes back as how many there are, with
   HIDP_STATUS_BUFFER_TOO_SMALL when that is more than it held. */
EXPORT uint32_t HidP_GetUsages(int type, uint16_t page, uint16_t link, uint16_t *usages, uint32_t *length,
                               const void *data, char *report, uint32_t bytes)
{
    struct hid_report r;
    uint32_t status = open_report(type, data, report, bytes, &r), room, found = 0;
    if (status != HIDP_STATUS_SUCCESS)
        return status;
    room = length[0];
    status = HIDP_STATUS_USAGE_NOT_FOUND;
    for (uint32_t k = 0; k < r.count; k++) {
        const struct hid_cap *c = &r.cap[k];
        int fits = !r.bytes[0] || r.bytes[0] == c->id;
        if (!c->button)
            continue;
        if (cap_in(c, page, link) && status != HIDP_STATUS_SUCCESS)
            status = fits ? HIDP_STATUS_SUCCESS : HIDP_STATUS_INCOMPATIBLE_REPORT_ID;
        if (!fits || chained(&r, k))
            continue;
        struct hid_press press;
        for (uint32_t at = 0; next_press(&r, k, &at, &press);) {
            uint32_t usage = press.cap->usage_min + press.offset;
            if (!cap_in(press.cap, page, link) || (c->array && usage > press.cap->usage_max))
                continue;
            if (found < room)
                usages[found] = (uint16_t)usage;
            found++;
        }
    }
    length[0] = found;
    return status == HIDP_STATUS_SUCCESS && found > room ? HIDP_STATUS_BUFFER_TOO_SMALL : status;
}

/* Presses or releases one button of a cap: its bit, or for an array the
   field that names it. A press takes the first empty field, and a release
   moves the fields after its own up by one. */
static uint32_t set_press(const struct hid_report *r, const struct hid_cap *c, uint32_t offset, int on)
{
    if (!c->array) {
        uint32_t field = c->range ? offset : 0;
        r->bytes[0] = c->id;
        if (!on && !get_field(r->bytes, c, field))
            return HIDP_STATUS_BUTTON_NOT_PRESSED;
        set_field(r->bytes, c, field, (uint32_t)on);
        return HIDP_STATUS_SUCCESS;
    }
    uint32_t value = c->place + offset;
    r->bytes[0] = c->id;
    for (uint32_t k = 0; k < c->report_count; k++) {
        if (get_field(r->bytes, c, k) != (on ? 0 : value))
            continue;
        if (on)
            set_field(r->bytes, c, k, value);
        else
            for (; k < c->report_count; k++)
                set_field(r->bytes, c, k, get_field(r->bytes, c, k + 1));
        return HIDP_STATUS_SUCCESS;
    }
    return on ? HIDP_STATUS_BUFFER_TOO_SMALL : HIDP_STATUS_BUTTON_NOT_PRESSED;
}

/* HidP_SetUsages: presses each usage of the list, passing over a 0. When
   an array is full the next cap that holds the usage is tried. length
   comes back as the place of the one that failed, and as it was when none
   did. */
EXPORT uint32_t HidP_SetUsages(int type, uint16_t page, uint16_t link, uint16_t *usages, uint32_t *length,
                               const void *data, char *report, uint32_t bytes)
{
    struct hid_report r;
    uint32_t status = open_report(type, data, report, bytes, &r);
    if (status != HIDP_STATUS_SUCCESS)
        return status;
    for (uint32_t n = 0; n < length[0]; n++) {
        uint16_t usage = usages[n];
        status = usage ? HIDP_STATUS_USAGE_NOT_FOUND : HIDP_STATUS_SUCCESS;
        for (uint32_t k = 0; k < r.count && status != HIDP_STATUS_SUCCESS; k++) {
            const struct hid_cap *c = &r.cap[k];
            if (!cap_holds(c, 1, page, link, usage))
                continue;
            if (r.bytes[0] && r.bytes[0] != c->id) {
                status = HIDP_STATUS_INCOMPATIBLE_REPORT_ID;
                continue;
            }
            uint32_t pressed = set_press(&r, c, (uint32_t)(usage - c->usage_min), 1);
            if (pressed == HIDP_STATUS_SUCCESS || status != HIDP_STATUS_INCOMPATIBLE_REPORT_ID)
                status = pressed;
        }
        if (status != HIDP_STATUS_SUCCESS) {
            length[0] = n;
            return status;
        }
    }
    return HIDP_STATUS_SUCCESS;
}

/* HidP_GetData: every value of the report and every pressed button, by
   data index, in the order of the caps. A usage with several fields has no
   entry, be it a value or a button. length comes back as how many there are, with
   HIDP_STATUS_BUFFER_TOO_SMALL when that is more than it held. */
EXPORT uint32_t HidP_GetData(int type, HIDP_DATA *list, uint32_t *length, const void *data, char *report, uint32_t bytes)
{
    struct hid_report r;
    uint32_t status = open_report(type, data, report, bytes, &r), room, found = 0;
    if (status != HIDP_STATUS_SUCCESS)
        return status;
    room = length[0];
    for (uint32_t k = 0; k < r.count; k++) {
        const struct hid_cap *c = &r.cap[k];
        if ((r.bytes[0] && r.bytes[0] != c->id) || (!c->range && c->report_count > 1) || chained(&r, k))
            continue;
        struct hid_press press;
        for (uint32_t at = 0; c->button ? next_press(&r, k, &at, &press) : at < c->report_count;) {
            HIDP_DATA entry = { 0, 0, 1 };
            if (c->button)
                entry.DataIndex = (uint16_t)(press.cap->index_min + press.offset);
            else {
                entry.DataIndex = (uint16_t)(c->index_min + at);
                entry.RawValue = get_field(r.bytes, c, at++);
            }
            if (found < room)
                list[found] = entry;
            found++;
        }
    }
    length[0] = found;
    return found > room ? HIDP_STATUS_BUFFER_TOO_SMALL : HIDP_STATUS_SUCCESS;
}

/* HidP_SetData: sets each value, and presses or releases each button, that
   the list names by data index. length comes back as the place of the one
   that failed. */
EXPORT uint32_t HidP_SetData(int type, const HIDP_DATA *list, uint32_t *length, const void *data, char *report, uint32_t bytes)
{
    struct hid_report r;
    uint32_t status = open_report(type, data, report, bytes, &r);
    if (status != HIDP_STATUS_SUCCESS)
        return status;
    if (!length[0])
        return HIDP_STATUS_REPORT_DOES_NOT_EXIST;
    for (uint32_t n = 0; n < length[0]; n++) {
        uint16_t index = list[n].DataIndex;
        status = HIDP_STATUS_DATA_INDEX_NOT_FOUND;
        for (uint32_t k = 0; k < r.count; k++) {
            const struct hid_cap *c = &r.cap[k];
            if (index < c->index_min || index > c->index_max || !c->report_count)
                continue;
            if (!c->range && c->report_count > 1)
                status = HIDP_STATUS_IS_VALUE_ARRAY;
            else if (r.bytes[0] && r.bytes[0] != c->id)
                status = HIDP_STATUS_INCOMPATIBLE_REPORT_ID;
            else if (c->button)
                status = set_press(&r, c, (uint32_t)(index - c->index_min), (list[n].RawValue & 0xFF) != 0);
            else {
                r.bytes[0] = c->id;
                set_field(r.bytes, c, field_of(c, (uint16_t)(c->usage_min + (index - c->index_min))), list[n].RawValue);
                status = HIDP_STATUS_SUCCESS;
            }
            break;
        }
        if (status != HIDP_STATUS_SUCCESS) {
            length[0] = n;
            return status;
        }
    }
    return HIDP_STATUS_SUCCESS;
}

/* The most entries HidP_GetData can give for a report type, and the most
   usages HidP_GetUsages can give for a page, or for any page when it is
   0. */
EXPORT uint32_t HidP_MaxDataListLength(int type, const void *data)
{
    uint32_t most = 0;
    if (!is_preparsed(data) || type < HID_IN || type > HID_FEATURE)
        return 0;
    const struct preparsed *p = data;
    for (uint32_t k = 0; k < p->count[type]; k++) {
        const struct hid_cap *c = &caps_of(p, type)[k];
        most += c->button || c->range ? c->report_count : 1;
    }
    return most;
}

EXPORT uint32_t HidP_MaxUsageListLength(int type, uint16_t page, const void *data)
{
    uint32_t most = 0;
    if (!is_preparsed(data) || type < HID_IN || type > HID_FEATURE)
        return 0;
    const struct preparsed *p = data;
    for (uint32_t k = 0; k < p->count[type]; k++) {
        const struct hid_cap *c = &caps_of(p, type)[k];
        if (c->button && (!page || c->page == page))
            most += c->report_count;
    }
    return most;
}

/* The sysfs folder of the HID device behind a hidraw node, and its
   uevent's bus, ids, name, unique ID and place on its bus (hidapi's
   parse_uevent_info, hid.c 582-640, and the kernel's hid_uevent,
   drivers/hid/hid-core.c 2936-2958). Returns 0, or -1 when sysfs does not
   have them. */
struct hid_sysfs
{
    char folder[PATH_MAX];
    unsigned bus;
    uint16_t vid, pid;
    char name[256], uniq[256], phys[256];
};

static int read_sysfs_line(const char *folder, const char *file, char *out, size_t size)
{
    char path[PATH_MAX + 32];
    snprintf(path, sizeof path, "%s/%s", folder, file);
    int fd = open(path, O_RDONLY | O_CLOEXEC);
    if (fd < 0)
        return -1;
    ssize_t n = read(fd, out, size - 1);
    close(fd);
    if (n < 0)
        return -1;
    out[n] = 0;
    return (int)n;
}

static int hid_sysfs_at(const char *link, struct hid_sysfs *s)
{
    if (!realpath(link, s->folder))
        return -1;
    char uevent[4096];
    if (read_sysfs_line(s->folder, "uevent", uevent, sizeof uevent) < 0)
        return -1;
    s->bus = 0;
    s->name[0] = s->uniq[0] = s->phys[0] = 0;
    int found = 0;
    char *save = NULL;
    for (char *line = strtok_r(uevent, "\n", &save); line; line = strtok_r(NULL, "\n", &save)) {
        char *value = strchr(line, '=');
        if (!value)
            continue;
        value[0] = 0;
        value++;
        if (!strcmp(line, "HID_ID") && sscanf(value, "%x:%hx:%hx", &s->bus, &s->vid, &s->pid) == 3)
            found = 1;
        else if (!strcmp(line, "HID_NAME"))
            snprintf(s->name, sizeof s->name, "%s", value);
        else if (!strcmp(line, "HID_UNIQ"))
            snprintf(s->uniq, sizeof s->uniq, "%s", value);
        else if (!strcmp(line, "HID_PHYS"))
            snprintf(s->phys, sizeof s->phys, "%s", value);
    }
    return found ? 0 : -1;
}

static int hid_sysfs_of(int fd, struct hid_sysfs *s)
{
    struct stat st;
    if (fstat(fd, &st) != 0)
        return -1;
    char link[64];
    snprintf(link, sizeof link, "/sys/dev/char/%u:%u/device", major(st.st_rdev), minor(st.st_rdev));
    return hid_sysfs_at(link, s);
}

/* The USB device above a HID device in sysfs, as udev's
   udev_device_get_parent_with_subsystem_devtype finds the "usb_device"
   that hidapi reads (linux/hid.c 790-800): the nearest folder above whose
   uevent says DEVTYPE=usb_device. A uhid device has none. Returns 0 with
   the folder in usb, or -1. */
static int has_line(const char *text, const char *line)
{
    size_t n = strlen(line);
    for (const char *at = text; (at = strstr(at, line)); at += n)
        if ((at == text || at[-1] == '\n') && (at[n] == '\n' || !at[n]))
            return 1;
    return 0;
}

static int usb_device_of(const char *hid_folder, char *usb, size_t size)
{
    char folder[PATH_MAX];
    snprintf(folder, sizeof folder, "%s", hid_folder);
    for (;;) {
        char *slash = strrchr(folder, '/');
        if (!slash || slash == folder)
            return -1;
        slash[0] = 0;
        char uevent[4096];
        if (read_sysfs_line(folder, "uevent", uevent, sizeof uevent) >= 0 && has_line(uevent, "DEVTYPE=usb_device")) {
            snprintf(usb, size, "%s", folder);
            return 0;
        }
    }
}

/* The node's manufacturer, product or serial number string, by hidapi's
   Linux rules (linux/hid.c 781-852): the serial number is the uevent's
   HID_UNIQ, a USB device's manufacturer and product are its USB device's
   strings, and a uhid, Bluetooth, I2C or SPI device has no manufacturer
   and its uevent's HID_NAME for a product. */
enum { HID_MANUFACTURER, HID_PRODUCT, HID_SERIAL };

static int hidraw_string_utf8(int fd, int which, char *out, size_t size)
{
    struct hid_sysfs s;
    if (hid_sysfs_of(fd, &s) != 0)
        return -1;
    out[0] = 0;
    if (which == HID_SERIAL) {
        snprintf(out, size, "%s", s.uniq);
        return 0;
    }
    char usb[PATH_MAX];
    if (s.bus == BUS_USB_ID && usb_device_of(s.folder, usb, sizeof usb) == 0) {
        int n = read_sysfs_line(usb, which == HID_MANUFACTURER ? "manufacturer" : "product", out, size);
        if (n < 0)
            out[0] = 0;
        else if (n > 0 && out[n - 1] == '\n')
            out[n - 1] = 0;
        return 0;
    }
    if (which == HID_PRODUCT)
        snprintf(out, size, "%s", s.name);
    return 0;
}

/* A UTF-8 string as UTF-16 with its null, in the caller's buffer, as
   Wine's HID class answers a string request (device.c 576-603): the
   string and its null, or ERROR_INSUFFICIENT_BUFFER when that does not
   fit. */
static WCHAR *widen(const char *s);

static BOOL put_wide(const char *s, void *buffer, uint32_t length)
{
    WCHAR *w = widen(s);
    if (!w) {
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return 0;
    }
    size_t bytes = (wide_len(w) + 1) * sizeof(WCHAR);
    int error = !buffer || bytes > length ? ERROR_INSUFFICIENT_BUFFER : 0;
    if (!error)
        memcpy(buffer, w, bytes);
    free(w);
    errno = error;
    return !error;
}

/* A string fails as the device's other calls do once it is gone, when
   its folder has left sysfs and the ioctl answers ENODEV. */
static BOOL hidraw_string(HANDLE file, int which, void *buffer, uint32_t length)
{
    int fd = hid_fd(file);
    char s[1024];
    if (fd < 0) {
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    if (hidraw_string_utf8(fd, which, s, sizeof s) != 0) {
        struct hidraw_devinfo info;
        errno = ioctl(fd, HIDIOCGRAWINFO, &info) < 0 ? hid_error(errno) : ERROR_GEN_FAILURE;
        return 0;
    }
    return put_wide(s, buffer, length);
}

EXPORT BOOL HidD_GetManufacturerString(HANDLE file, void *buffer, uint32_t length)
{
    return hidraw_string(file, HID_MANUFACTURER, buffer, length);
}

EXPORT BOOL HidD_GetSerialNumberString(HANDLE file, void *buffer, uint32_t length)
{
    return hidraw_string(file, HID_SERIAL, buffer, length);
}

/* HidD_GetAttributes for a hidraw node: the IDs HIDIOCGRAWINFO gives, and
   a USB device's bcdDevice for the version, 0 for any other, as hidapi's
   release number (linux/hid.c 817-818). The call fails once the device is gone
   (drivers/hid/hidraw.c 519-524), which HidReportChannel.StillConnected
   reads. */
static BOOL hidraw_attributes(int fd, HIDD_ATTRIBUTES *attributes)
{
    struct hidraw_devinfo info;
    if (ioctl(fd, HIDIOCGRAWINFO, &info) < 0) {
        errno = hid_error(errno);
        return 0;
    }
    uint16_t version = 0;
    struct hid_sysfs s;
    char usb[PATH_MAX], bcd[32];
    if (info.bustype == BUS_USB_ID && hid_sysfs_of(fd, &s) == 0 && usb_device_of(s.folder, usb, sizeof usb) == 0
        && read_sysfs_line(usb, "bcdDevice", bcd, sizeof bcd) > 0)
        version = (uint16_t)strtoul(bcd, NULL, 16);
    attributes->Size = sizeof *attributes;
    attributes->VendorID = (uint16_t)info.vendor;
    attributes->ProductID = (uint16_t)info.product;
    attributes->VersionNumber = version;
    errno = 0;
    return 1;
}

/* Whether a path has the form of a Raw Input name (device_path). */
static int is_device_name(const WCHAR *name)
{
    static const char prefix[] = "\\\\?\\HID#";
    for (size_t i = 0; i < sizeof prefix - 1; i++)
        if (!name || name[i] != (WCHAR)prefix[i])
            return 0;
    return 1;
}

/* Whether a node's report descriptor has a top-level collection NUMBER,
   from 1. */
static int has_collection(int fd, int number)
{
    struct hidraw_report_descriptor *d = malloc(sizeof *d);
    int size = 0;
    int has = d && ioctl(fd, HIDIOCGRDESCSIZE, &size) == 0;
    if (has) {
        d->size = size < 0 ? 0 : size > HID_MAX_DESCRIPTOR_SIZE - 1 ? HID_MAX_DESCRIPTOR_SIZE - 1 : (uint32_t)size;
        has = ioctl(fd, HIDIOCGRDESC, d) == 0 && cut_collection(d->value, d->size, number) != 0;
    }
    free(d);
    return has;
}

/* Opens a hidraw node's path, the path of one of its collections
   (/dev/hidrawN&colNN), an input event node's path at the hidraw
   node of the same HID device, or a HID collection's Raw Input name at its
   node, with the handle kept to the collection a path names
   (opened_collection). A mouse's or a keyboard's collection opens like any
   other, where Windows keeps it for itself, since nothing holds one on
   Linux. Sets *taken when the path is one of those,
   and returns the descriptor as a handle, or INVALID_HANDLE_VALUE with
   errno set to a Win32 error. Windows' access maps to the open's mode:
   read access, write access, both, or neither, which opens for reading so
   that feature reports pass, as a handle with no access passes them on
   Windows. */
static HANDLE open_hid_path(const WCHAR *name, DWORD access, int *taken)
{
    taken[0] = 0;
    char node[64];
    int number = 0;
    if (is_device_name(name)) {
        start_reader();
        pthread_mutex_lock(&ui);
        number = collection_node(name, node, sizeof node);
        pthread_mutex_unlock(&ui);
    }
    char *path = number ? strdup(node) : utf8_path(name);
    if (!path)
        return NULL;
    const char *digits = NULL;
    int event = 0;
    if (!strncmp(path, "/dev/hidraw", 11)) {
        digits = path + 11;
        char *of = strstr(path, "&col");
        if (of && strlen(of) == 6 && strspn(of + 4, "0123456789abcdefABCDEF") == 2) {
            number = (int)strtol(of + 4, NULL, 16);
            *of = 0;
            if (!number) {
                free(path);
                taken[0] = 1;
                errno = ERROR_FILE_NOT_FOUND;
                return (HANDLE)(intptr_t)-1;
            }
        }
    }
    else if (!strncmp(path, "/dev/input/event", 16)) {
        digits = path + 16;
        event = 1;
    }
    int numeric = digits && *digits && strlen(digits) < 8 && strspn(digits, "0123456789") == strlen(digits);
    if (!numeric) {
        free(path);
        return NULL;
    }
    taken[0] = 1;
    if (!event)
        snprintf(node, sizeof node, "%s", path);
    else {
        char folder[96];
        snprintf(folder, sizeof folder, "/sys/class/input/event%s/device/device/hidraw", digits);
        DIR *dir = opendir(folder);
        int found = 0;
        if (dir) {
            for (struct dirent *e = readdir(dir); e; e = readdir(dir))
                if (!strncmp(e->d_name, "hidraw", 6) && strlen(e->d_name) < 16) {
                    snprintf(node, sizeof node, "/dev/%s", e->d_name);
                    found++;
                }
            closedir(dir);
        }
        if (found != 1) {
            free(path);
            errno = ERROR_FILE_NOT_FOUND;
            return (HANDLE)(intptr_t)-1;
        }
    }
    free(path);
    int reads = (access & (GENERIC_READ_ACCESS | GENERIC_ALL_ACCESS | FILE_READ_ACCESS)) != 0;
    int writes = (access & (GENERIC_WRITE_ACCESS | GENERIC_ALL_ACCESS | FILE_WRITE_ACCESS)) != 0;
    int mode = reads && writes ? O_RDWR : writes ? O_WRONLY : O_RDONLY;
    int fd = -1;
    for (int attempt = 1; attempt <= 50; attempt++) {
        fd = open(node, mode | O_NONBLOCK | O_CLOEXEC);
        if (fd >= 0 || errno != EACCES)
            break;
        usleep(1000);
    }
    if (fd < 0) {
        int e = errno;
        errno = e == EACCES || e == EPERM ? ERROR_ACCESS_DENIED : ERROR_FILE_NOT_FOUND;
        return (HANDLE)(intptr_t)-1;
    }
    int size = 0;
    if (ioctl(fd, HIDIOCGRDESCSIZE, &size) < 0 || hid_fd((HANDLE)(intptr_t)fd) != fd ||
        (number && (!has_collection(fd, number) || fcntl(fd, F_SETSIG, number) < 0))) {
        close(fd);
        errno = ERROR_FILE_NOT_FOUND;
        return (HANDLE)(intptr_t)-1;
    }
    errno = 0;
    return (HANDLE)(intptr_t)fd;
}

/* CloseHandle for a hidraw node's descriptor, for the callers that hold
   it as an IntPtr (SdlDeviceWrapper.cs 3541-3571, AudioPassthroughService's
   jack watch): its pending reads and writes end as canceled, as a close
   ends them on Windows, and the descriptor closes. Returns 1 when the handle
   was one. */
static int close_hid_fd(HANDLE handle)
{
    int fd = hid_fd(handle);
    if (fd < 0)
        return 0;
    cancel_reads(fd, NULL, 0);
    end_writes(fd);
    close(fd);
    return 1;
}

/* A device's path opens as a file for PadForge's HidD_GetAttributes and
   HidD_GetProductString (RawInputListener.cs 1246-1285 and 1548-1589). The
   file holds the device's ids and product string as they were when it was
   opened. */
static HANDLE open_device_path(const WCHAR *name)
{
    errno = ERROR_FILE_NOT_FOUND;
    if (!is_device_name(name))
        return NULL;
    start_reader();
    struct object init;
    memset(&init, 0, sizeof init);
    int found = 0;
    pthread_mutex_lock(&ui);
    for (struct node *d = nodes; d && !found; d = d->next)
        if ((d->keyboard && wide_equal(d->keyboard_path, name)) || (d->mouse && wide_equal(d->mouse_path, name))) {
            init.vid = d->vid;
            init.pid = d->pid;
            init.version = d->version;
            init.product = d->product ? wide_copy(d->product) : NULL;
            found = 1;
        }
    pthread_mutex_unlock(&ui);
    if (!found) {
        errno = ERROR_FILE_NOT_FOUND;
        return NULL;
    }
    HANDLE h = create(K_HIDFILE, NULL, &init);
    if (!h)
        free(init.product);
    return h;
}

/* HidD_GetAttributes, as Wine's (hid/hidd.c 62-79), for a Raw Input
   device's file or a hidraw node (hidraw_attributes, above). */
EXPORT BOOL HidD_GetAttributes(HANDLE file, HIDD_ATTRIBUTES *attributes)
{
    int fd = hid_fd(file);
    if (fd >= 0) {
        if (attributes)
            return hidraw_attributes(fd, attributes);
        errno = ERROR_NOACCESS;
        return 0;
    }
    pthread_mutex_lock(&lock);
    struct handle *h = lookup(file);
    if (!h || h->obj->kind != K_HIDFILE || !attributes) {
        pthread_mutex_unlock(&lock);
        errno = attributes ? ERROR_INVALID_HANDLE : ERROR_NOACCESS;
        return 0;
    }
    attributes->Size = sizeof *attributes;
    attributes->VendorID = h->obj->vid;
    attributes->ProductID = h->obj->pid;
    attributes->VersionNumber = h->obj->version;
    pthread_mutex_unlock(&lock);
    errno = 0;
    return 1;
}

/* HidD_GetProductString, as Wine answers it (hid/hidd.c 129-133,
   hidclass.sys device.c 576-603, winebus.sys main.c 1447-1451): the string
   with its null, or ERROR_INSUFFICIENT_BUFFER when that does not fit. A
   device with no name answers an empty string. A hidraw node answers by
   hidapi's rules (hidraw_string, above). */
EXPORT BOOL HidD_GetProductString(HANDLE file, void *buffer, uint32_t length)
{
    static const WCHAR none = 0;
    if (hid_fd(file) >= 0)
        return hidraw_string(file, HID_PRODUCT, buffer, length);
    pthread_mutex_lock(&lock);
    struct handle *h = lookup(file);
    if (!h || h->obj->kind != K_HIDFILE) {
        pthread_mutex_unlock(&lock);
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    const WCHAR *product = h->obj->product ? h->obj->product : &none;
    size_t bytes = (wide_len(product) + 1) * sizeof(WCHAR);
    int error = bytes > length || !buffer ? ERROR_INSUFFICIENT_BUFFER : 0;
    if (!error)
        memcpy(buffer, product, bytes);
    pthread_mutex_unlock(&lock);
    errno = error;
    return !error;
}

/* The keys. key_map's scan codes and virtual keys come from the reference
   clones keymap.py names, and keymap.py --check winshim.c compares the
   table here with what it makes. */
struct key_entry
{
    uint16_t scan;
    uint8_t vk, numpad;
};

/* Made by keymap.py. Index: Linux key code. scan: Windows' scan code,
   0x1xx for an E0 key and 0x2xx for an E1 key. vk: the United States
   layout's virtual-key code. numpad: KBDNUMPAD, a key NumLock turns into
   a digit. */
static const struct key_entry key_map[256] = {
    [  1] = { 0x001, 0x1B, 0 }, /* KEY_ESC, VK_ESCAPE */
    [  2] = { 0x002, 0x31, 0 }, /* KEY_1, '1' */
    [  3] = { 0x003, 0x32, 0 }, /* KEY_2, '2' */
    [  4] = { 0x004, 0x33, 0 }, /* KEY_3, '3' */
    [  5] = { 0x005, 0x34, 0 }, /* KEY_4, '4' */
    [  6] = { 0x006, 0x35, 0 }, /* KEY_5, '5' */
    [  7] = { 0x007, 0x36, 0 }, /* KEY_6, '6' */
    [  8] = { 0x008, 0x37, 0 }, /* KEY_7, '7' */
    [  9] = { 0x009, 0x38, 0 }, /* KEY_8, '8' */
    [ 10] = { 0x00A, 0x39, 0 }, /* KEY_9, '9' */
    [ 11] = { 0x00B, 0x30, 0 }, /* KEY_0, '0' */
    [ 12] = { 0x00C, 0xBD, 0 }, /* KEY_MINUS, VK_OEM_MINUS */
    [ 13] = { 0x00D, 0xBB, 0 }, /* KEY_EQUAL, VK_OEM_PLUS */
    [ 14] = { 0x00E, 0x08, 0 }, /* KEY_BACKSPACE, VK_BACK */
    [ 15] = { 0x00F, 0x09, 0 }, /* KEY_TAB, VK_TAB */
    [ 16] = { 0x010, 0x51, 0 }, /* KEY_Q, 'Q' */
    [ 17] = { 0x011, 0x57, 0 }, /* KEY_W, 'W' */
    [ 18] = { 0x012, 0x45, 0 }, /* KEY_E, 'E' */
    [ 19] = { 0x013, 0x52, 0 }, /* KEY_R, 'R' */
    [ 20] = { 0x014, 0x54, 0 }, /* KEY_T, 'T' */
    [ 21] = { 0x015, 0x59, 0 }, /* KEY_Y, 'Y' */
    [ 22] = { 0x016, 0x55, 0 }, /* KEY_U, 'U' */
    [ 23] = { 0x017, 0x49, 0 }, /* KEY_I, 'I' */
    [ 24] = { 0x018, 0x4F, 0 }, /* KEY_O, 'O' */
    [ 25] = { 0x019, 0x50, 0 }, /* KEY_P, 'P' */
    [ 26] = { 0x01A, 0xDB, 0 }, /* KEY_LEFTBRACE, VK_OEM_4 */
    [ 27] = { 0x01B, 0xDD, 0 }, /* KEY_RIGHTBRACE, VK_OEM_6 */
    [ 28] = { 0x01C, 0x0D, 0 }, /* KEY_ENTER, VK_RETURN */
    [ 29] = { 0x01D, 0xA2, 0 }, /* KEY_LEFTCTRL, VK_LCONTROL */
    [ 30] = { 0x01E, 0x41, 0 }, /* KEY_A, 'A' */
    [ 31] = { 0x01F, 0x53, 0 }, /* KEY_S, 'S' */
    [ 32] = { 0x020, 0x44, 0 }, /* KEY_D, 'D' */
    [ 33] = { 0x021, 0x46, 0 }, /* KEY_F, 'F' */
    [ 34] = { 0x022, 0x47, 0 }, /* KEY_G, 'G' */
    [ 35] = { 0x023, 0x48, 0 }, /* KEY_H, 'H' */
    [ 36] = { 0x024, 0x4A, 0 }, /* KEY_J, 'J' */
    [ 37] = { 0x025, 0x4B, 0 }, /* KEY_K, 'K' */
    [ 38] = { 0x026, 0x4C, 0 }, /* KEY_L, 'L' */
    [ 39] = { 0x027, 0xBA, 0 }, /* KEY_SEMICOLON, VK_OEM_1 */
    [ 40] = { 0x028, 0xDE, 0 }, /* KEY_APOSTROPHE, VK_OEM_7 */
    [ 41] = { 0x029, 0xC0, 0 }, /* KEY_GRAVE, VK_OEM_3 */
    [ 42] = { 0x02A, 0xA0, 0 }, /* KEY_LEFTSHIFT, VK_LSHIFT */
    [ 43] = { 0x02B, 0xDC, 0 }, /* KEY_BACKSLASH, VK_OEM_5 */
    [ 44] = { 0x02C, 0x5A, 0 }, /* KEY_Z, 'Z' */
    [ 45] = { 0x02D, 0x58, 0 }, /* KEY_X, 'X' */
    [ 46] = { 0x02E, 0x43, 0 }, /* KEY_C, 'C' */
    [ 47] = { 0x02F, 0x56, 0 }, /* KEY_V, 'V' */
    [ 48] = { 0x030, 0x42, 0 }, /* KEY_B, 'B' */
    [ 49] = { 0x031, 0x4E, 0 }, /* KEY_N, 'N' */
    [ 50] = { 0x032, 0x4D, 0 }, /* KEY_M, 'M' */
    [ 51] = { 0x033, 0xBC, 0 }, /* KEY_COMMA, VK_OEM_COMMA */
    [ 52] = { 0x034, 0xBE, 0 }, /* KEY_DOT, VK_OEM_PERIOD */
    [ 53] = { 0x035, 0xBF, 0 }, /* KEY_SLASH, VK_OEM_2 */
    [ 54] = { 0x036, 0xA1, 0 }, /* KEY_RIGHTSHIFT, VK_RSHIFT */
    [ 55] = { 0x037, 0x6A, 0 }, /* KEY_KPASTERISK, VK_MULTIPLY */
    [ 56] = { 0x038, 0xA4, 0 }, /* KEY_LEFTALT, VK_LMENU */
    [ 57] = { 0x039, 0x20, 0 }, /* KEY_SPACE, VK_SPACE */
    [ 58] = { 0x03A, 0x14, 0 }, /* KEY_CAPSLOCK, VK_CAPITAL */
    [ 59] = { 0x03B, 0x70, 0 }, /* KEY_F1, VK_F1 */
    [ 60] = { 0x03C, 0x71, 0 }, /* KEY_F2, VK_F2 */
    [ 61] = { 0x03D, 0x72, 0 }, /* KEY_F3, VK_F3 */
    [ 62] = { 0x03E, 0x73, 0 }, /* KEY_F4, VK_F4 */
    [ 63] = { 0x03F, 0x74, 0 }, /* KEY_F5, VK_F5 */
    [ 64] = { 0x040, 0x75, 0 }, /* KEY_F6, VK_F6 */
    [ 65] = { 0x041, 0x76, 0 }, /* KEY_F7, VK_F7 */
    [ 66] = { 0x042, 0x77, 0 }, /* KEY_F8, VK_F8 */
    [ 67] = { 0x043, 0x78, 0 }, /* KEY_F9, VK_F9 */
    [ 68] = { 0x044, 0x79, 0 }, /* KEY_F10, VK_F10 */
    [ 69] = { 0x045, 0x90, 0 }, /* KEY_NUMLOCK, VK_NUMLOCK */
    [ 70] = { 0x046, 0x91, 0 }, /* KEY_SCROLLLOCK, VK_SCROLL */
    [ 71] = { 0x047, 0x24, 1 }, /* KEY_KP7, VK_HOME */
    [ 72] = { 0x048, 0x26, 1 }, /* KEY_KP8, VK_UP */
    [ 73] = { 0x049, 0x21, 1 }, /* KEY_KP9, VK_PRIOR */
    [ 74] = { 0x04A, 0x6D, 0 }, /* KEY_KPMINUS, VK_SUBTRACT */
    [ 75] = { 0x04B, 0x25, 1 }, /* KEY_KP4, VK_LEFT */
    [ 76] = { 0x04C, 0x0C, 1 }, /* KEY_KP5, VK_CLEAR */
    [ 77] = { 0x04D, 0x27, 1 }, /* KEY_KP6, VK_RIGHT */
    [ 78] = { 0x04E, 0x6B, 0 }, /* KEY_KPPLUS, VK_ADD */
    [ 79] = { 0x04F, 0x23, 1 }, /* KEY_KP1, VK_END */
    [ 80] = { 0x050, 0x28, 1 }, /* KEY_KP2, VK_DOWN */
    [ 81] = { 0x051, 0x22, 1 }, /* KEY_KP3, VK_NEXT */
    [ 82] = { 0x052, 0x2D, 1 }, /* KEY_KP0, VK_INSERT */
    [ 83] = { 0x053, 0x2E, 1 }, /* KEY_KPDOT, VK_DELETE */
    [ 84] = { 0x05A, 0xEE, 0 }, /* 84, VK_OEM_WSCTRL */
    [ 86] = { 0x056, 0xE2, 0 }, /* KEY_102ND, VK_OEM_102 */
    [ 87] = { 0x057, 0x7A, 0 }, /* KEY_F11, VK_F11 */
    [ 88] = { 0x058, 0x7B, 0 }, /* KEY_F12, VK_F12 */
    [ 89] = { 0x073, 0xC1, 0 }, /* KEY_RO, VK_ABNT_C1, USB usage's */
    [ 94] = { 0x07B, 0xEB, 0 }, /* KEY_MUHENKAN, VK_OEM_PA1, USB usage's */
    [ 95] = { 0x05C, 0xEA, 0 }, /* KEY_KPJPCOMMA, VK_OEM_JUMP, USB usage's */
    [ 96] = { 0x11C, 0x0D, 0 }, /* KEY_KPENTER, VK_RETURN */
    [ 97] = { 0x11D, 0xA3, 0 }, /* KEY_RIGHTCTRL, VK_RCONTROL */
    [ 98] = { 0x135, 0x6F, 0 }, /* KEY_KPSLASH, VK_DIVIDE */
    [ 99] = { 0x137, 0x2C, 0 }, /* KEY_SYSRQ, VK_SNAPSHOT, USB usage's */
    [100] = { 0x138, 0xA5, 0 }, /* KEY_RIGHTALT, VK_RMENU */
    [101] = { 0x059, 0x0C, 0 }, /* KEY_LINEFEED, VK_CLEAR */
    [102] = { 0x147, 0x24, 0 }, /* KEY_HOME, VK_HOME */
    [103] = { 0x148, 0x26, 0 }, /* KEY_UP, VK_UP */
    [104] = { 0x149, 0x21, 0 }, /* KEY_PAGEUP, VK_PRIOR */
    [105] = { 0x14B, 0x25, 0 }, /* KEY_LEFT, VK_LEFT */
    [106] = { 0x14D, 0x27, 0 }, /* KEY_RIGHT, VK_RIGHT */
    [107] = { 0x14F, 0x23, 0 }, /* KEY_END, VK_END */
    [108] = { 0x150, 0x28, 0 }, /* KEY_DOWN, VK_DOWN */
    [109] = { 0x151, 0x22, 0 }, /* KEY_PAGEDOWN, VK_NEXT */
    [110] = { 0x152, 0x2D, 0 }, /* KEY_INSERT, VK_INSERT */
    [111] = { 0x153, 0x2E, 0 }, /* KEY_DELETE, VK_DELETE */
    [113] = { 0x120, 0xAD, 0 }, /* KEY_MUTE, VK_VOLUME_MUTE */
    [114] = { 0x12E, 0xAE, 0 }, /* KEY_VOLUMEDOWN, VK_VOLUME_DOWN */
    [115] = { 0x130, 0xAF, 0 }, /* KEY_VOLUMEUP, VK_VOLUME_UP */
    [117] = { 0x059, 0x0C, 0 }, /* KEY_KPEQUAL, VK_CLEAR, USB usage's */
    [118] = { 0x07B, 0xEB, 0 }, /* KEY_KPPLUSMINUS, VK_OEM_PA1 */
    [119] = { 0x21D, 0x13, 0 }, /* KEY_PAUSE, VK_PAUSE */
    [120] = { 0x062, 0xFB, 0 }, /* KEY_SCALE, VK_ZOOM */
    [121] = { 0x07E, 0xC2, 0 }, /* KEY_KPCOMMA, VK_ABNT_C2, USB usage's */
    [123] = { 0x071, 0xE9, 0 }, /* KEY_HANJA, VK_OEM_RESET, USB usage's */
    [125] = { 0x15B, 0x5B, 0 }, /* KEY_LEFTMETA, VK_LWIN */
    [126] = { 0x15C, 0x5C, 0 }, /* KEY_RIGHTMETA, VK_RWIN */
    [127] = { 0x15D, 0x5D, 0 }, /* KEY_COMPOSE, VK_APPS, USB usage's */
    [128] = { 0x168, 0xA9, 0 }, /* KEY_STOP, VK_BROWSER_STOP */
    [134] = { 0x05C, 0xEA, 0 }, /* KEY_OPEN, VK_OEM_JUMP */
    [136] = { 0x165, 0xAA, 0 }, /* KEY_FIND, VK_BROWSER_SEARCH */
    [139] = { 0x15D, 0x5D, 0 }, /* KEY_MENU, VK_APPS */
    [142] = { 0x15F, 0x5F, 0 }, /* KEY_SLEEP, VK_SLEEP */
    [148] = { 0x16B, 0xB6, 0 }, /* KEY_PROG1, VK_LAUNCH_APP1 */
    [149] = { 0x121, 0xB7, 0 }, /* KEY_PROG2, VK_LAUNCH_APP2 */
    [155] = { 0x16C, 0xB4, 0 }, /* KEY_MAIL, VK_LAUNCH_MAIL */
    [156] = { 0x166, 0xAB, 0 }, /* KEY_BOOKMARKS, VK_BROWSER_FAVORITES */
    [157] = { 0x071, 0xE9, 0 }, /* KEY_COMPUTER, VK_OEM_RESET */
    [158] = { 0x16A, 0xA6, 0 }, /* KEY_BACK, VK_BROWSER_BACK */
    [159] = { 0x169, 0xA7, 0 }, /* KEY_FORWARD, VK_BROWSER_FORWARD */
    [163] = { 0x119, 0xB0, 0 }, /* KEY_NEXTSONG, VK_MEDIA_NEXT_TRACK */
    [164] = { 0x122, 0xB3, 0 }, /* KEY_PLAYPAUSE, VK_MEDIA_PLAY_PAUSE */
    [165] = { 0x110, 0xB1, 0 }, /* KEY_PREVIOUSSONG, VK_MEDIA_PREV_TRACK */
    [166] = { 0x124, 0xB2, 0 }, /* KEY_STOPCD, VK_MEDIA_STOP */
    [172] = { 0x132, 0xAC, 0 }, /* KEY_HOMEPAGE, VK_BROWSER_HOME */
    [173] = { 0x167, 0xA8, 0 }, /* KEY_REFRESH, VK_BROWSER_REFRESH */
    [174] = { 0x05B, 0xF1, 0 }, /* KEY_EXIT, VK_OEM_FINISH */
    [183] = { 0x064, 0x7C, 0 }, /* KEY_F13, VK_F13 */
    [184] = { 0x065, 0x7D, 0 }, /* KEY_F14, VK_F14 */
    [185] = { 0x066, 0x7E, 0 }, /* KEY_F15, VK_F15 */
    [186] = { 0x067, 0x7F, 0 }, /* KEY_F16, VK_F16 */
    [187] = { 0x068, 0x80, 0 }, /* KEY_F17, VK_F17 */
    [188] = { 0x069, 0x81, 0 }, /* KEY_F18, VK_F18 */
    [189] = { 0x06A, 0x82, 0 }, /* KEY_F19, VK_F19 */
    [190] = { 0x06B, 0x83, 0 }, /* KEY_F20, VK_F20 */
    [191] = { 0x06C, 0x84, 0 }, /* KEY_F21, VK_F21 */
    [192] = { 0x06D, 0x85, 0 }, /* KEY_F22, VK_F22 */
    [193] = { 0x06E, 0x86, 0 }, /* KEY_F23, VK_F23 */
    [194] = { 0x076, 0x87, 0 }, /* KEY_F24, VK_F24 */
    [210] = { 0x137, 0x2C, 0 }, /* KEY_PRINT, VK_SNAPSHOT */
    [223] = { 0x146, 0x03, 0 }, /* KEY_CANCEL, VK_CANCEL */
    [226] = { 0x16D, 0xB5, 0 }, /* KEY_MEDIA, VK_LAUNCH_MEDIA_SELECT */
};

/* Wine's set_input_key_state (queue.c 1610-1619): a press that finds the key
   up flips its toggle. down is the bits a press sets, or 0. Caller holds
   ui. */
static void set_key(uint8_t vk, uint8_t down)
{
    if (down) {
        if (!(keystate[vk] & 0x80))
            keystate[vk] ^= 0x01;
        keystate[vk] |= down;
    } else {
        keystate[vk] &= (uint8_t)~0x80;
    }
}

/* Wine's update_key_state for a key (queue.c 1622-1680): a press sets 0xC0,
   the desktop's value, and the left and right Ctrl, Alt and Shift make the
   plain keys down while either is. Caller holds ui. */
static void update_key(uint8_t vk, int down)
{
    set_key(vk, down ? 0xC0 : 0);
    if (vk == VK_LCONTROL || vk == VK_RCONTROL)
        set_key(VK_CONTROL, (keystate[VK_LCONTROL] | keystate[VK_RCONTROL]) & 0x80);
    else if (vk == VK_LMENU || vk == VK_RMENU)
        set_key(VK_MENU, (keystate[VK_LMENU] | keystate[VK_RMENU]) & 0x80);
    else if (vk == VK_LSHIFT || vk == VK_RSHIFT)
        set_key(VK_SHIFT, (keystate[VK_LSHIFT] | keystate[VK_RSHIFT]) & 0x80);
}

/* A keyboard's make or break, as Wine's queue_keyboard_message builds it
   (queue.c 2329-2466) and rawkeyboard_init fills the record (2039-2076).
   The message is WM_SYSKEYDOWN or WM_SYSKEYUP for Alt without Ctrl, for a
   key under Alt without Ctrl, and for F10. With NumLock on, a numpad key
   reads as its digit, with Shift held too. Windows makes an arrow of it then
   and lets go of Shift around it, and PadForge reads that as the digit the
   user pressed (NumberPad.cs), so the box sends the digit and leaves Shift
   down. Shift, Ctrl and Alt go out as the plain key, and Shift without E0.
   The key state takes the key after the record is sent, as in Wine's
   queue_hardware_message (1849-1859).

   Pause goes out as one record: make code 0x1D with RI_KEY_E1 and VK_PAUSE,
   kbdus.c's E1 entry. RawInputDemo reads that record as Pause
   (RawInputDeviceKeyboard.cpp 254-258). Windows follows it with a second
   record, make code 0x45, which SDL reads to finish the sequence
   (SDL_windowsevents.c 773-777 and 819-826). The box sends no second
   record, since the Engine reads a key by its virtual key
   (RawInputListener.cs 2022-2034 at b07026f6f).

   The virtual key is the picked layout's (key_of).

   The keyboard hook decides first (SetWindowsHookExW), and an event it
   holds back sends no record and leaves the key state alone. The node still
   counts the key as held, so its break reaches the hook too. Returns
   whether the event goes on. Caller holds ui, which the hook's call
   drops. */
static int pass_key(uint8_t vk, uint16_t scan, int down, uint32_t message);

/* The list for a program that wants all that keyboards and mice do
   (winshim_input_read, below). */
static void tell_devices(void);
static void tell_key(struct node *d, unsigned code, const struct key_entry *e, int down, int again);
static void tell_click(struct node *d, size_t i, int down);
static void tell_frame(struct node *d);
static void tell_ups(struct node *d, const unsigned long *still);

/* The keyboard layouts beside the US one, after ToUnicodeEx. NULL is the US
   layout. */
struct layout;
static const struct layout *layout_picked(void);
static const struct layout *layout_of(HANDLE handle);
static HANDLE layout_handle(const struct layout *l);
static int layout_scan(const struct layout *l, uint32_t scan, uint8_t *vk);
static DWORD layout_unshifted(const struct layout *l, DWORD vk);
static int layout_types(const struct layout *l, DWORD vk, const uint8_t *state, WCHAR *buf, int size, DWORD flags);

/* The key a Linux key code is, with the virtual key the picked layout gives
   it, as Windows gives a keyboard's keys the virtual keys of the layout in
   use. A key that is down keeps the one it went down as, so a layout picked
   meanwhile strands none. The US layout names no virtual key for Henkan and
   Yen, so key_map leaves them out, and the Japanese one does. Their scan
   codes are the ones SDL's table gives usages 0x8A and 0x89
   (scancodes_windows.h). The vk is 0 for a code that is no key. */
static struct key_entry key_of(const struct node *d, unsigned code)
{
    struct key_entry e = { 0 };
    if (code >= 256)
        return e;
    e = key_map[code];
    if (code == KEY_HENKAN)
        e.scan = 0x79;
    else if (code == KEY_YEN)
        e.scan = 0x7D;
    if (e.numpad)
        return e;
    if (d->held_vk[code])
        e.vk = d->held_vk[code];
    else
        layout_scan(layout_picked(), e.scan, &e.vk);
    return e;
}

static int key_event(struct node *d, unsigned code, int down, int again)
{
    const struct key_entry key = key_of(d, code), *e = &key;
    if (d->keyboard || d->extra_keys)
        tell_key(d, code, e, down, again);
    if (!d->keyboard || !e->vk)
        return 1;
    uint8_t vk = e->vk;
    uint32_t message = down ? WM_KEYDOWN : WM_KEYUP;
    if (vk == VK_LMENU || vk == VK_RMENU) {
        if (!down) {
            if ((keystate[VK_MENU] & 0x80) && alt_pressed) {
                message = WM_SYSKEYUP;
                alt_pressed = 0;
            }
        } else if (!(keystate[VK_CONTROL] & 0x80)) {
            message = WM_SYSKEYDOWN;
            alt_pressed = 1;
        }
    } else if (vk == VK_LCONTROL || vk == VK_RCONTROL) {
        if (!down && (keystate[VK_MENU] & 0x80)) {
            message = WM_SYSKEYUP;
            alt_pressed = 0;
        }
    } else if (vk == VK_F10 || (!(keystate[VK_CONTROL] & 0x80) && (keystate[VK_MENU] & 0x80))) {
        message = down ? WM_SYSKEYDOWN : WM_SYSKEYUP;
        alt_pressed = 0;
    }
    if (e->numpad && (keystate[VK_NUMLOCK] & 0x01)) {
        static const uint8_t from[] = { VK_INSERT, VK_END,   VK_DOWN, VK_NEXT,  VK_LEFT,  VK_CLEAR,
                                        VK_RIGHT,  VK_HOME, VK_UP,   VK_PRIOR, VK_DELETE };
        static const uint8_t to[] = { VK_NUMPAD0,     VK_NUMPAD0 + 1, VK_NUMPAD0 + 2, VK_NUMPAD0 + 3,
                                      VK_NUMPAD0 + 4, VK_NUMPAD0 + 5, VK_NUMPAD0 + 6, VK_NUMPAD0 + 7,
                                      VK_NUMPAD0 + 8, VK_NUMPAD0 + 9, VK_DECIMAL };
        for (size_t i = 0; i < sizeof from; i++)
            if (vk == from[i]) {
                vk = to[i];
                break;
            }
    }
    d->held_vk[code] = down ? vk : 0;
    if (!pass_key(vk, e->scan, down, message))
        return 0;
    struct record *r = calloc(1, sizeof *r);
    if (r) {
        RAWKEYBOARD *k = &r->data.keyboard;
        r->type = RIM_TYPEKEYBOARD;
        r->device = d->keyboard_handle;
        k->MakeCode = e->scan & 0xFF;
        k->Flags = (down ? 0 : RI_KEY_BREAK) | (e->scan >> 8 == 1 ? RI_KEY_E0 : 0) | (e->scan >> 8 == 2 ? RI_KEY_E1 : 0);
        k->VKey = vk;
        if (vk == VK_LSHIFT || vk == VK_RSHIFT) {
            k->VKey = VK_SHIFT;
            k->Flags &= (uint16_t)~RI_KEY_E0;
        } else if (vk == VK_LCONTROL || vk == VK_RCONTROL) {
            k->VKey = VK_CONTROL;
        } else if (vk == VK_LMENU || vk == VK_RMENU) {
            k->VKey = VK_MENU;
        }
        k->Message = message;
        deliver(r, 1, 6);
    }
    update_key(vk, down);
    return 1;
}

/* The mouse buttons Raw Input carries, in SDL's order of evdev's buttons
   (SDL_evdev.c 149-158): left, right, middle, then side and extra as the
   fourth and fifth (XBUTTON1 and XBUTTON2). Forward, back and task have no
   place in a RAWMOUSE. */
static const struct
{
    uint16_t code, down, up;
    uint8_t vk;
} mouse_buttons[] = {
    { BTN_LEFT, 0x0001, 0x0002, VK_LBUTTON },   { BTN_RIGHT, 0x0004, 0x0008, VK_RBUTTON },
    { BTN_MIDDLE, 0x0010, 0x0020, VK_MBUTTON }, { BTN_SIDE, 0x0040, 0x0080, VK_XBUTTON1 },
    { BTN_EXTRA, 0x0100, 0x0200, VK_XBUTTON2 },
};

#define MOUSE_BUTTONS (sizeof mouse_buttons / sizeof mouse_buttons[0])

/* Caller holds ui, which the hook's call drops. Whether the keyboard hook
   lets a key event go on (SetWindowsHookExW).

   Windows gives a hook other codes than Raw Input for three keys: Num Lock
   and the right Shift are extended, and Pause is scan code 0x45 and is not
   (AutoHotkey, source/keyboard_mouse.h 114, 119 and 124 at bf067824).
   PadForge turns Raw Input's codes into these (RawInputListener.cs,
   ApplyKeyboardRecord) and keeps a held key by them (HeldKeys.cs), so Pause
   with Raw Input's 0x1D would be taken for the left Ctrl. */
static int pass_key(uint8_t vk, uint16_t scan, int down, uint32_t message)
{
    struct hook *h = first_hook(WH_KEYBOARD_LL);
    if (!h)
        return 1;
    KBDLLHOOKSTRUCT k;
    memset(&k, 0, sizeof k);
    k.vkCode = vk;
    if (scan == 0x21D)
        scan = 0x045;
    else if (scan == 0x045 || scan == 0x036)
        scan |= 0x100;
    k.scanCode = scan & 0xFF;
    k.flags = (scan >> 8 == 1 ? LLKHF_EXTENDED : 0) | (down ? 0 : LLKHF_UP);
    k.time = tick_ms();
    return !call_hook(h, message, &k, sizeof k);
}

/* A mouse button's press or release, entry i of mouse_buttons. The mouse
   hook decides first (SetWindowsHookExW), and one it holds back leaves the
   frame's record and the key state alone. The node still counts the button
   as held. Returns whether the event goes on. Caller holds ui, which the
   hook's call drops. */
static int mouse_button(struct node *d, size_t i, int down)
{
    static const uint32_t messages[][2] = {
        { WM_LBUTTONUP, WM_LBUTTONDOWN }, { WM_RBUTTONUP, WM_RBUTTONDOWN }, { WM_MBUTTONUP, WM_MBUTTONDOWN },
        { WM_XBUTTONUP, WM_XBUTTONDOWN }, { WM_XBUTTONUP, WM_XBUTTONDOWN },
    };
    if (down)
        d->held_buttons |= (uint8_t)(1u << i);
    else
        d->held_buttons &= (uint8_t)~(1u << i);
    tell_click(d, i, down);
    struct hook *h = first_hook(WH_MOUSE_LL);
    if (h) {
        MSLLHOOKSTRUCT m;
        memset(&m, 0, sizeof m);
        if (i >= 3)
            m.mouseData = (uint32_t)(i - 2) << 16;
        m.time = tick_ms();
        if (call_hook(h, messages[i][down != 0], &m, sizeof m))
            return 0;
    }
    d->button_flags |= down ? mouse_buttons[i].down : mouse_buttons[i].up;
    return 1;
}

static int32_t clamp_wheel(int32_t v)
{
    return v > 32767 ? 32767 : v < -32768 ? -32768 : v;
}

/* A frame's motion or wheel turn with one event more, kept to 32 bits. */
static int32_t add_motion(int32_t sum, int64_t more)
{
    int64_t s = sum + more;
    return s > INT32_MAX ? INT32_MAX : s < INT32_MIN ? INT32_MIN : (int32_t)s;
}

static int32_t absolute_scale(int32_t v, int32_t min, int32_t max)
{
    if (max <= min)
        return 0;
    int64_t s = ((int64_t)v - min) * 65535 / ((int64_t)max - min);
    return (int32_t)(s < 0 ? 0 : s > 65535 ? 65535 : s);
}

/* Caller holds ui. */
static struct record *mouse_record(struct node *d)
{
    struct record *r = calloc(1, sizeof *r);
    if (!r)
        return NULL;
    r->type = RIM_TYPEMOUSE;
    r->device = d->mouse_handle;
    if (d->absolute) {
        r->data.mouse.usFlags = MOUSE_MOVE_ABSOLUTE;
        r->data.mouse.lLastX = absolute_scale(d->ax, d->ax_min, d->ax_max);
        r->data.mouse.lLastY = absolute_scale(d->ay, d->ay_min, d->ay_max);
    }
    return r;
}

/* One SYN_REPORT frame of a mouse. Its motion, buttons and wheel go out in
   one record, as SDL sends a frame's motion and wheel together (SDL_evdev.c
   545-581) and Wine's rawmouse_init fills a record and sends it only when
   something moved or changed (queue.c 1983-2036). The horizontal wheel goes
   in a second record, since a RAWMOUSE carries one wheel's amount. A wheel
   moves 120 a notch, REL_WHEEL_HI_RES's unit and Windows' WHEEL_DELTA, or
   REL_WHEEL's notches times 120 on a mouse without it (event-codes.rst
   194-216, SDL_evdev.c 523-542 and 987-992). An absolute pointer's position
   is scaled to 0-65535 with MOUSE_MOVE_ABSOLUTE, the form the Engine reads
   for its buttons and wheel and whose motion it skips (RawInputListener.cs
   1958-1986 at b09a9a31c). Caller holds ui. */
static void mouse_frame(struct node *d)
{
    tell_frame(d);
    if ((d->absolute ? d->moved : d->dx || d->dy) || d->button_flags || d->wheel) {
        struct record *r = mouse_record(d);
        if (r) {
            if (!d->absolute) {
                r->data.mouse.lLastX = d->dx;
                r->data.mouse.lLastY = d->dy;
            }
            r->data.mouse.usButtonFlags = d->button_flags;
            if (d->wheel) {
                r->data.mouse.usButtonFlags |= RI_MOUSE_WHEEL;
                r->data.mouse.usButtonData = (uint16_t)clamp_wheel(d->wheel);
            }
            deliver(r, 1, 2);
        }
    }
    if (d->hwheel) {
        struct record *r = mouse_record(d);
        if (r) {
            r->data.mouse.usButtonFlags = RI_MOUSE_HORIZONTAL_WHEEL;
            r->data.mouse.usButtonData = (uint16_t)clamp_wheel(d->hwheel);
            deliver(r, 1, 2);
        }
    }
    for (size_t i = 0; i < MOUSE_BUTTONS; i++)
        if (d->button_flags & (mouse_buttons[i].down | mouse_buttons[i].up))
            set_key(mouse_buttons[i].vk, d->button_flags & mouse_buttons[i].down ? 0xC0 : 0);
    d->dx = d->dy = d->wheel = d->hwheel = d->moved = 0;
    d->button_flags = 0;
}

#define BITS_LONG (8 * sizeof(long))
#define LONGS(n) (((n) + BITS_LONG - 1) / BITS_LONG)
#define TEST_BIT(bit, array) (((array)[(bit) / BITS_LONG] >> ((bit) % BITS_LONG)) & 1)

/* Caller holds ui. Passes one event to node d's copy while the node is
   grabbed, and keeps the copy's keys for resync. */
static void forward(struct node *d, uint16_t type, uint16_t code, int32_t value)
{
    if (!d->grabbed || d->draining || d->mirror < 0)
        return;
    struct input_event ev;
    memset(&ev, 0, sizeof ev);
    ev.type = type;
    ev.code = code;
    ev.value = value;
    if (write(d->mirror, &ev, sizeof ev) != (ssize_t)sizeof ev)
        return;
    if (type == EV_KEY && code < KEY_CNT && value != 2) {
        if (value)
            d->mirror_keys[code / 8] |= (uint8_t)(1u << (code % 8));
        else
            d->mirror_keys[code / 8] &= (uint8_t)~(1u << (code % 8));
    }
}

/* After SYN_DROPPED the kernel's key state and an absolute pointer's
   position are read, and every key, button and position that changed in
   the gap is sent (event-codes.rst 113-118), through the hooks. Motion and
   wheel turns in the gap are lost, since the kernel keeps no total of them.
   A grabbed node's copy is given the changes the hooks let through and
   every change of a key no hook sees, then a SYN_REPORT. Caller holds ui,
   which a hook's call drops. */
static void resync(struct node *d)
{
    unsigned long keys[LONGS(KEY_CNT)];
    memset(keys, 0, sizeof keys);
    if (ioctl(d->fd, EVIOCGKEY(sizeof keys), keys) < 0)
        return;
    for (unsigned code = 1; code < 256; code++) {
        int now = (int)TEST_BIT(code, keys);
        if (d->keyboard && key_of(d, code).vk && now != (d->held_vk[code] != 0) && key_event(d, code, now, 0))
            forward(d, EV_KEY, (uint16_t)code, now);
    }
    tell_ups(d, keys);
    if (d->mouse) {
        d->dx = d->dy = d->wheel = d->hwheel = d->moved = 0;
        d->button_flags = 0;
        for (size_t i = 0; i < MOUSE_BUTTONS; i++) {
            int now = (int)TEST_BIT(mouse_buttons[i].code, keys), was = (d->held_buttons >> i) & 1;
            if (now != was && mouse_button(d, i, now))
                forward(d, EV_KEY, mouse_buttons[i].code, now);
        }
        struct input_absinfo x, y;
        if (d->absolute && !ioctl(d->fd, EVIOCGABS(ABS_X), &x) && !ioctl(d->fd, EVIOCGABS(ABS_Y), &y) &&
            (x.value != d->ax || y.value != d->ay)) {
            d->ax = x.value;
            d->ay = y.value;
            d->moved = 1;
            forward(d, EV_ABS, ABS_X, x.value);
            forward(d, EV_ABS, ABS_Y, y.value);
        }
        mouse_frame(d);
    }
    for (unsigned code = 0; code < KEY_CNT; code++) {
        int hooked = d->keyboard && key_of(d, code).vk;
        for (size_t i = 0; d->mouse && i < MOUSE_BUTTONS && !hooked; i++)
            hooked = code == mouse_buttons[i].code;
        int now = (int)TEST_BIT(code, keys), was = (d->mirror_keys[code / 8] >> (code % 8)) & 1;
        if (!hooked && now != was)
            forward(d, EV_KEY, (uint16_t)code, now);
    }
    forward(d, EV_SYN, SYN_REPORT, 0);
}

/* One evdev event. A key's value 1 is its make, 2 its repeat, which goes out
   as a make, as Wine's key repeat sends one (queue.c 2312-2318 and
   2433-2451), and 0 its break (event-codes.rst 120-128). A grabbed node's
   copy is given the event unless a hook held it back. Caller holds ui,
   which a hook's call drops. */
static void pad_event(struct node *d, const struct input_event *ev);

static void node_event(struct node *d, const struct input_event *ev)
{
    if (d->pad) {
        pad_event(d, ev);
        return;
    }
    if (d->dropping) {
        if (ev->type == EV_SYN && ev->code == SYN_REPORT) {
            d->dropping = 0;
            resync(d);
        }
        return;
    }
    int pass = 1;
    switch (ev->type) {
    case EV_KEY:
        if (ev->code < 256) {
            pass = key_event(d, ev->code, ev->value != 0, ev->value == 2);
            break;
        }
        if (!d->mouse || ev->value == 2)
            break;
        for (size_t i = 0; i < MOUSE_BUTTONS; i++)
            if (ev->code == mouse_buttons[i].code)
                pass = mouse_button(d, i, ev->value != 0);
        break;
    case EV_REL:
        if (!d->mouse)
            break;
        if (ev->code == REL_X && !d->absolute)
            d->dx = add_motion(d->dx, ev->value);
        else if (ev->code == REL_Y && !d->absolute)
            d->dy = add_motion(d->dy, ev->value);
        else if (ev->code == REL_WHEEL && !d->high_res_wheel)
            d->wheel = add_motion(d->wheel, (int64_t)ev->value * 120);
        else if (ev->code == REL_WHEEL_HI_RES)
            d->wheel = add_motion(d->wheel, ev->value);
        else if (ev->code == REL_HWHEEL && !d->high_res_hwheel)
            d->hwheel = add_motion(d->hwheel, (int64_t)ev->value * 120);
        else if (ev->code == REL_HWHEEL_HI_RES)
            d->hwheel = add_motion(d->hwheel, ev->value);
        break;
    case EV_ABS:
        if (!d->mouse || !d->absolute)
            break;
        if (ev->code == ABS_X) {
            d->ax = ev->value;
            d->moved = 1;
        } else if (ev->code == ABS_Y) {
            d->ay = ev->value;
            d->moved = 1;
        }
        break;
    case EV_SND:
        /* The node's own copy of a sound read_mirror passed to it. A
           sound passes on each time it is sent (input.c 288-295), so one
           given back to the copy would go round for good. */
        pass = 0;
        break;
    case EV_SYN:
        if (ev->code == SYN_DROPPED) {
            d->dropping = 1;
            pass = 0;
        } else if (ev->code == SYN_REPORT && d->mouse) {
            mouse_frame(d);
        }
        break;
    }
    if (pass)
        forward(d, ev->type, ev->code, ev->value);
}

/* SDL's test of an event node's name (SDL_sysjoystick.c 644-677). */
static int is_event_node(const char *name)
{
    if (strncmp(name, "event", 5) || !name[5])
        return 0;
    for (const char *p = name + 5; *p; p++)
        if (*p < '0' || *p > '9')
            return 0;
    return 1;
}

/* Which nodes are keyboards and mice. A keyboard has every key code from 1
   to 31, Esc through S, the test SDL and udev both make
   (SDL_evdev_capabilities.c 160-166, udev-builtin-input_id.c 349-353),
   and it is made on every node, as udev makes it apart from its pointer
   tests (lines 398-401). A mouse has relative X and Y and a left button, or
   absolute X and Y and a left button with no pen or finger tool, SDL's two
   mouse tests (SDL_evdev_capabilities.c 100-107 and 129-133). An
   accelerometer and a touchpad are neither (lines 65-68 and 75-79), nor is
   a pen tablet or a touchscreen. A node marked as a pointing stick is a
   mouse only when those tests find one, as udev wants a mouse button of it
   (udev-builtin-input_id.c 193-198, 258-264 and 298-301). SDL takes every
   pointing stick for a mouse (SDL_evdev_capabilities.c 70-73), but the
   kernel marks every remote control receiver as one (rc-main.c 1824-1828),
   the Raspberry Pi's HDMI CEC inputs among them, which have no button and
   send only keys (cec-adap.c 2162-2196). A mouse with relative X and Y is
   relative, as SDL reads it (SDL_evdev.c 987-992). */
static void classify(int fd, struct node *d)
{
    unsigned long props[LONGS(INPUT_PROP_CNT)], ev[LONGS(EV_CNT)], abs[LONGS(ABS_CNT)], key[LONGS(KEY_CNT)],
        rel[LONGS(REL_CNT)];
    memset(props, 0, sizeof props);
    memset(ev, 0, sizeof ev);
    memset(abs, 0, sizeof abs);
    memset(key, 0, sizeof key);
    memset(rel, 0, sizeof rel);
    ioctl(fd, EVIOCGPROP(sizeof props), props);
    ioctl(fd, EVIOCGBIT(0, sizeof ev), ev);
    ioctl(fd, EVIOCGBIT(EV_ABS, sizeof abs), abs);
    ioctl(fd, EVIOCGBIT(EV_KEY, sizeof key), key);
    ioctl(fd, EVIOCGBIT(EV_REL, sizeof rel), rel);
    d->keyboard = d->mouse = d->absolute = 0;
    if (TEST_BIT(INPUT_PROP_ACCELEROMETER, props))
        return;
    if ((key[0] & 0xFFFFFFFEul) == 0xFFFFFFFEul)
        d->keyboard = 1;
    if (TEST_BIT(INPUT_PROP_TOPBUTTONPAD, props) || TEST_BIT(INPUT_PROP_BUTTONPAD, props) ||
        TEST_BIT(INPUT_PROP_SEMI_MT, props))
        return;
    if (TEST_BIT(EV_ABS, ev) && !TEST_BIT(EV_KEY, ev) &&
        ((TEST_BIT(ABS_X, abs) && TEST_BIT(ABS_Y, abs) && TEST_BIT(ABS_Z, abs)) ||
         (TEST_BIT(ABS_RX, abs) && TEST_BIT(ABS_RY, abs) && TEST_BIT(ABS_RZ, abs))))
        return;
    if (TEST_BIT(EV_ABS, ev) && TEST_BIT(ABS_X, abs) && TEST_BIT(ABS_Y, abs) && !TEST_BIT(BTN_STYLUS, key) &&
        !TEST_BIT(BTN_TOOL_PEN, key) && !TEST_BIT(BTN_TOOL_FINGER, key) && TEST_BIT(BTN_MOUSE, key))
        d->mouse = 1;
    if (TEST_BIT(EV_REL, ev) && TEST_BIT(REL_X, rel) && TEST_BIT(REL_Y, rel) && TEST_BIT(BTN_MOUSE, key))
        d->mouse = 1;
    if (d->mouse) {
        d->absolute = !(TEST_BIT(REL_X, rel) && TEST_BIT(REL_Y, rel));
        d->high_res_wheel = (int)TEST_BIT(REL_WHEEL_HI_RES, rel);
        d->high_res_hwheel = (int)TEST_BIT(REL_HWHEEL_HI_RES, rel);
    }
}

/* The first line of a sysfs file, or 0 with out untouched when it cannot be
   read. */
static int read_line(const char *path, char *out, size_t size)
{
    char text[512];
    int fd = open(path, O_RDONLY | O_CLOEXEC);
    if (fd < 0)
        return 0;
    ssize_t n = read(fd, text, sizeof text - 1);
    close(fd);
    if (n < 0)
        return 0;
    text[n] = 0;
    text[strcspn(text, "\r\n")] = 0;
    snprintf(out, size, "%s", text);
    return 1;
}

/* The nearest folder at or above dir whose subsystem is the one named, as
   udev_device_get_parent_with_subsystem_devtype finds it. A USB device, as
   against one of its interfaces, is the one with an idVendor file, which
   the kernel gives the device alone (drivers/usb/core/sysfs.c 703 and
   780-789). */
static int sysfs_parent(const char *dir, const char *subsystem, int usb_device, char *out, size_t size)
{
    char at[PATH_MAX], link[PATH_MAX], probe[PATH_MAX + 16];
    snprintf(at, sizeof at, "%s", dir);
    for (;;) {
        snprintf(probe, sizeof probe, "%s/subsystem", at);
        ssize_t n = readlink(probe, link, sizeof link - 1);
        if (n > 0) {
            link[n] = 0;
            const char *base = strrchr(link, '/');
            base = base ? base + 1 : link;
            snprintf(probe, sizeof probe, "%s/idVendor", at);
            if (!strcmp(base, subsystem) && (!usb_device || !access(probe, F_OK))) {
                snprintf(out, size, "%s", at);
                return 1;
            }
        }
        char *slash = strrchr(at, '/');
        if (!slash || slash == at || !strcmp(at, "/sys/devices"))
            return 0;
        *slash = 0;
    }
}

/* The name and version Wine's evdev bus gives a device (winebus.sys
   bus_udev.c 1110-1172, 1367-1369 and 1218-1229): the HID device's HID_NAME
   (the kernel's hid-core.c 2987), then the USB device's product string,
   whose product file exists only when the device has one (sysfs.c
   829-844), unless the device is on Bluetooth, whose USB parent is the
   radio. With neither, the evdev name. The USB device's bcdDevice is the
   version, and otherwise the input id's. */
static void device_strings(const char *node, const struct input_id *id, const char *evname, char *product,
                           size_t size, uint16_t *version)
{
    char path[PATH_MAX], input[PATH_MAX], dir[PATH_MAX], file[PATH_MAX + 16], line[512];
    product[0] = 0;
    *version = id->version;
    snprintf(path, sizeof path, "/sys/class/input/%s/device", node);
    if (realpath(path, input)) {
        if (sysfs_parent(input, "hid", 0, dir, sizeof dir)) {
            snprintf(file, sizeof file, "%s/uevent", dir);
            FILE *f = fopen(file, "re");
            if (f) {
                while (fgets(line, sizeof line, f))
                    if (!strncmp(line, "HID_NAME=", 9)) {
                        line[strcspn(line, "\r\n")] = 0;
                        snprintf(product, size, "%s", line + 9);
                        break;
                    }
                fclose(f);
            }
        }
        if (id->bustype != BUS_BLUETOOTH && sysfs_parent(input, "usb", 1, dir, sizeof dir)) {
            snprintf(file, sizeof file, "%s/product", dir);
            read_line(file, product, size);
            snprintf(file, sizeof file, "%s/bcdDevice", dir);
            if (read_line(file, line, sizeof line))
                *version = (uint16_t)strtoul(line, NULL, 16);
        }
    }
    if (!product[0])
        snprintf(product, size, "%s", evname);
}

/* UTF-8 to UTF-16, with a bad byte as U+FFFD. */
static WCHAR *widen(const char *s)
{
    static const uint32_t least[4] = { 0, 0x80, 0x800, 0x10000 };
    size_t n = strlen(s);
    WCHAR *w = malloc((2 * n + 1) * sizeof *w), *o = w;
    if (!w)
        return NULL;
    const unsigned char *p = (const unsigned char *)s;
    while (*p) {
        uint32_t c = *p++;
        int more = c >= 0xF0 && c < 0xF8 ? 3 : c >= 0xE0 && c < 0xF0 ? 2 : c >= 0xC0 && c < 0xE0 ? 1 : 0;
        if (c >= 0x80 && !more) {
            *o++ = 0xFFFD;
            continue;
        }
        c &= more == 3 ? 0x07 : more == 2 ? 0x0F : more == 1 ? 0x1F : 0x7F;
        int ok = 1;
        for (int i = 0; i < more; i++) {
            if ((*p & 0xC0) != 0x80) {
                ok = 0;
                break;
            }
            c = c << 6 | (*p++ & 0x3F);
        }
        if (!ok || c < least[more] || c >> 11 == 0x1B || c > 0x10FFFF) {
            *o++ = 0xFFFD;
        } else if (c >= 0x10000) {
            c -= 0x10000;
            *o++ = (WCHAR)(0xD800 | c >> 10);
            *o++ = (WCHAR)(0xDC00 | (c & 0x3FF));
        } else {
            *o++ = (WCHAR)c;
        }
    }
    *o = 0;
    return w;
}

static uint32_t fnv(uint32_t h, const void *p, size_t n)
{
    const uint8_t *b = p;
    while (n--) {
        h ^= *b++;
        h *= 16777619u;
    }
    return h;
}

/* The interface of a USB device a node belongs to, inputN, as the end of its
   place on the bus names it (raspberrypi-linux c9052a6,
   drivers/hid/usbhid/hid-core.c 1427-1432), or "" for interface 0 and for a
   node of another bus. All interfaces of a device have its one serial
   number, so two keyboards of one device and one name are told apart by
   this. A receiver's children have a slot behind the N and a serial number
   of their own (hid-logitech-dj.c 763-765), and answer "" too. */
static const char *interface_part(const char *phys)
{
    const char *part = strrchr(phys, '/');
    if (!part || strncmp(++part, "input", 5) || !strcmp(part, "input0") || !part[5] ||
        part[5 + strspn(part + 5, "0123456789")])
        return "";
    return part;
}

/* Caller holds ui. A device path of Windows' form,
   \\?\HID#VID_v&PID_p#instance#{interface class}, with the keyboard or the
   mouse interface class (Wine's ntddkbd.h 22 and ntddmou.h 22, listed by
   rawinput.c 234-243) and upper case up to the instance, as Wine writes it
   (rawinput.c 97-102). The instance is a hash of the bus, the ids, the
   device's serial number and interface or else its place on the bus, and its
   name, so a device keeps its path across a restart.

   A Bluetooth device's path starts with the HID service's class in place of
   the ids, \\?\HID#{00001124-...}_VID&0002v_PID&p#, the form Windows gives a
   Bluetooth HID device and the one PadForge knows a Bluetooth link by
   (DeviceTransport.cs 60-64 at bb59658c8, which quotes a measured path).
   PadForge offers Read as iCade Controller on a Bluetooth keyboard alone
   (ICadePads.CanMark). A Low Energy keyboard gets this form too: BlueZ
   gives both kinds the same bus, and PadForge reads both forms as
   Bluetooth. */
static WCHAR *device_path(const struct input_id *id, const char *uniq, const char *phys, const char *name,
                          int mouse)
{
    static const char *const guids[] = { "884b96c3-56ef-11d1-bc8c-00a0c91405dd",
                                         "378de44c-56ef-11d1-bc8c-00a0c91405dd" };
    const char *place = uniq[0] ? uniq : phys;
    uint32_t h = 2166136261u;
    h = fnv(h, &id->bustype, sizeof id->bustype);
    h = fnv(h, &id->vendor, sizeof id->vendor);
    h = fnv(h, &id->product, sizeof id->product);
    h = fnv(h, place, strlen(place));
    if (uniq[0])
        h = fnv(h, interface_part(phys), strlen(interface_part(phys)));
    h = fnv(h, name, strlen(name));
    h = fnv(h, &mouse, sizeof mouse);
    char text[160];
    for (;; h++) {
        if (id->bustype == BUS_BLUETOOTH)
            snprintf(text, sizeof text,
                     "\\\\?\\HID#{00001124-0000-1000-8000-00805f9b34fb}_VID&0002%04x_PID&%04x#%08x&0&0000#{%s}",
                     id->vendor, id->product, h, guids[mouse]);
        else
            snprintf(text, sizeof text, "\\\\?\\HID#VID_%04X&PID_%04X#%08x&0&0000#{%s}", id->vendor, id->product,
                     h, guids[mouse]);
        WCHAR *path = widen(text);
        if (!path)
            return NULL;
        int taken = 0;
        for (struct node *d = nodes; d && !taken; d = d->next)
            taken = (d->keyboard && wide_equal(d->keyboard_path, path)) ||
                    (d->mouse && wide_equal(d->mouse_path, path));
        if (!taken)
            return path;
        free(path);
    }
}

static void free_node(struct node *d)
{
    free(d->pad);
    free(d->keyboard_path);
    free(d->mouse_path);
    free(d->product);
    free(d);
}

/* The physical path that marks a node as a copy this library made. */
#define MIRROR_PHYS "winshim-copy"

/* Whether udev or SDL could take the node for a joystick: a button of the
   joystick and gamepad ranges, a D-pad button or a trigger-happy one, or an
   axis from ABS_RX up to ABS_PRESSURE (udev-builtin-input_id.c 209-230),
   or BTN_1 with absolute X and Y (SDL_evdev_capabilities.c 114-125). Such a
   node is never grabbed, so the SDL fork goes on reading the controller,
   and none of its keys is held back. udev's tests that undo a joystick
   (lines 217 and 270-296) are left out, so a keyboard with a stray
   joystick button is not grabbed either. */
static int joystick_bits(const unsigned long *key, const unsigned long *abs)
{
    for (unsigned b = BTN_JOYSTICK; b < BTN_DIGI; b++)
        if (TEST_BIT(b, key))
            return 1;
    for (unsigned b = BTN_TRIGGER_HAPPY1; b <= BTN_TRIGGER_HAPPY40; b++)
        if (TEST_BIT(b, key))
            return 1;
    for (unsigned b = BTN_DPAD_UP; b <= BTN_DPAD_RIGHT; b++)
        if (TEST_BIT(b, key))
            return 1;
    for (unsigned a = ABS_RX; a < ABS_PRESSURE; a++)
        if (TEST_BIT(a, abs))
            return 1;
    return TEST_BIT(BTN_1, key) && TEST_BIT(ABS_X, abs) && TEST_BIT(ABS_Y, abs);
}

/* Whether a node that is no keyboard has keys of one. Most USB keyboards
   have their media keys on a node of their own, for a consumer control
   collection, and some mice have keys among their buttons. Raw Input and the
   hooks leave such a node alone, and it is never grabbed. Only the list for
   the program itself has its keys (struct box_input). The kernel marks a
   remote control receiver as a pointing stick (classify), and it is no
   keyboard's. */
static int extra_keys(int fd)
{
    unsigned long props[LONGS(INPUT_PROP_CNT)], key[LONGS(KEY_CNT)];
    memset(props, 0, sizeof props);
    memset(key, 0, sizeof key);
    ioctl(fd, EVIOCGPROP(sizeof props), props);
    ioctl(fd, EVIOCGBIT(EV_KEY, sizeof key), key);
    if (TEST_BIT(INPUT_PROP_POINTING_STICK, props))
        return 0;
    for (unsigned code = 1; code < 256; code++)
        if (TEST_BIT(code, key) && key_map[code].scan)
            return 1;
    return 0;
}

static int joystick_like(int fd)
{
    unsigned long key[LONGS(KEY_CNT)], abs[LONGS(ABS_CNT)];
    memset(key, 0, sizeof key);
    memset(abs, 0, sizeof abs);
    ioctl(fd, EVIOCGBIT(EV_KEY, sizeof key), key);
    ioctl(fd, EVIOCGBIT(EV_ABS, sizeof abs), abs);
    return joystick_bits(key, abs);
}

/* A copy of the node made with uinput, as libevdev makes one
   (libevdev-uinput.c 60-131, 133-156, 342-367 and 411) for
   interception-tools (uinput.cpp 491): each event type and code the node
   has, each axis's range, its properties, its name and its ids. Key repeat
   and force feedback are left out. The node's own repeats pass to the copy,
   which the kernel passes on though the copy has no EV_REP (input.c
   236-243), and a copy with force feedback would have to answer its
   uploads. The node's sounds are copied, as libevdev copies them
   (libevdev-uinput.c 86-95): the console sounds its bell only on a node
   that no other handle has grabbed (drivers/tty/vt/keyboard.c 247-263,
   input.c 412-427 at c9052a6), so it reaches the copy, which passes it to
   the node (read_mirror). The copy's physical path marks it, so add_node
   does not list it.
   Returns the uinput descriptor, or -1. Called on the reader thread. */
static int make_mirror(int fd)
{
    static const struct
    {
        unsigned type, max;
        unsigned long set;
    } kinds[] = {
        { EV_KEY, KEY_MAX, UI_SET_KEYBIT }, { EV_REL, REL_MAX, UI_SET_RELBIT }, { EV_ABS, ABS_MAX, UI_SET_ABSBIT },
        { EV_MSC, MSC_MAX, UI_SET_MSCBIT }, { EV_SW, SW_MAX, UI_SET_SWBIT },    { EV_LED, LED_MAX, UI_SET_LEDBIT },
        { EV_SND, SND_MAX, UI_SET_SNDBIT },
    };
    int u = open("/dev/uinput", O_RDWR | O_NONBLOCK | O_CLOEXEC);
    if (u < 0)
        return -1;
    unsigned long ev[LONGS(EV_CNT)], bits[LONGS(KEY_CNT)], props[LONGS(INPUT_PROP_CNT)];
    memset(ev, 0, sizeof ev);
    memset(props, 0, sizeof props);
    ioctl(fd, EVIOCGBIT(0, sizeof ev), ev);
    ioctl(fd, EVIOCGPROP(sizeof props), props);
    int ok = 1;
    for (size_t k = 0; ok && k < sizeof kinds / sizeof kinds[0]; k++) {
        if (!TEST_BIT(kinds[k].type, ev))
            continue;
        memset(bits, 0, sizeof bits);
        ioctl(fd, EVIOCGBIT(kinds[k].type, sizeof bits), bits);
        ok = ioctl(u, UI_SET_EVBIT, kinds[k].type) >= 0;
        for (unsigned code = 0; ok && code <= kinds[k].max; code++) {
            if (!TEST_BIT(code, bits))
                continue;
            ok = ioctl(u, kinds[k].set, code) >= 0;
            if (ok && kinds[k].type == EV_ABS) {
                struct uinput_abs_setup a;
                memset(&a, 0, sizeof a);
                a.code = (uint16_t)code;
                ok = ioctl(fd, EVIOCGABS(code), &a.absinfo) >= 0 && ioctl(u, UI_ABS_SETUP, &a) >= 0;
            }
        }
    }
    for (unsigned p = 0; ok && p < INPUT_PROP_CNT; p++)
        if (TEST_BIT(p, props))
            ok = ioctl(u, UI_SET_PROPBIT, p) >= 0;
    struct uinput_setup s;
    memset(&s, 0, sizeof s);
    ioctl(fd, EVIOCGID, &s.id);
    ioctl(fd, EVIOCGNAME(sizeof s.name - 1), s.name);
    if (!ok || ioctl(u, UI_SET_PHYS, MIRROR_PHYS) < 0 || ioctl(u, UI_DEV_SETUP, &s) < 0 ||
        ioctl(u, UI_DEV_CREATE) < 0) {
        close(u);
        return -1;
    }
    return u;
}

static struct pad *pad_of(int fd, const char *name);
static void pad_leaves(struct node *d);
static int pad_wait(void);
static void pad_ticks(void);

/* Opens and lists an event node that is a keyboard or a mouse, or that is a
   precision touchpad, which is read for its pointer alone, or that has a
   keyboard's keys (extra_keys). A node that
   cannot be opened yet is tried again at its next IN_ATTRIB, as SDL waits
   for udev to set its permissions (SDL_sysjoystick.c 707-746). It is opened
   for writing as well when it can be, so the lights the console sets on its
   copy reach it (read_mirror). A copy this library made is not listed.
   Called on the reader thread, or by the start before that thread runs. */
static void add_node(const char *name)
{
    if (!is_event_node(name) || strlen(name) >= sizeof((struct node *)0)->name)
        return;
    pthread_mutex_lock(&ui);
    struct node *e = nodes;
    while (e && strcmp(e->name, name))
        e = e->next;
    pthread_mutex_unlock(&ui);
    if (e)
        return;
    char path[64];
    snprintf(path, sizeof path, "/dev/input/%s", name);
    int fd = open(path, O_RDWR | O_NONBLOCK | O_CLOEXEC);
    if (fd < 0)
        fd = open(path, O_RDONLY | O_NONBLOCK | O_CLOEXEC);
    if (fd < 0)
        return;
    char marker[sizeof MIRROR_PHYS + 1] = "";
    ioctl(fd, EVIOCGPHYS(sizeof marker - 1), marker);
    if (!strcmp(marker, MIRROR_PHYS)) {
        close(fd);
        return;
    }
    struct node *d = calloc(1, sizeof *d);
    if (!d) {
        close(fd);
        return;
    }
    classify(fd, d);
    if (!d->keyboard && !d->mouse)
        d->pad = pad_of(fd, name);
    int plays = joystick_like(fd);
    d->extra_keys = !d->keyboard && !d->pad && !plays && extra_keys(fd);
    if (!d->keyboard && !d->mouse && !d->pad && !d->extra_keys) {
        close(fd);
        free(d);
        return;
    }
    d->fd = fd;
    d->mirror = d->asker = -1;
    d->grabbable = (d->keyboard || d->mouse) && !plays;
    strcpy(d->name, name);
    struct input_id id;
    memset(&id, 0, sizeof id);
    ioctl(fd, EVIOCGID, &id);
    char evname[256] = "", phys[256] = "", uniq[256] = "", product[512];
    ioctl(fd, EVIOCGNAME(sizeof evname - 1), evname);
    ioctl(fd, EVIOCGPHYS(sizeof phys - 1), phys);
    ioctl(fd, EVIOCGUNIQ(sizeof uniq - 1), uniq);
    d->vid = id.vendor;
    d->pid = id.product;
    device_strings(name, &id, evname, product, sizeof product, &d->version);
    d->product = widen(product);
    if (d->mouse && d->absolute) {
        struct input_absinfo x, y;
        if (!ioctl(fd, EVIOCGABS(ABS_X), &x) && !ioctl(fd, EVIOCGABS(ABS_Y), &y)) {
            d->ax_min = x.minimum;
            d->ax_max = x.maximum;
            d->ay_min = y.minimum;
            d->ay_max = y.maximum;
            d->ax = x.value;
            d->ay = y.value;
        }
    }
    unsigned long leds[LONGS(LED_CNT)];
    memset(leds, 0, sizeof leds);
    int have_leds = d->keyboard && ioctl(fd, EVIOCGLED(sizeof leds), leds) >= 0;
    pthread_mutex_lock(&ui);
    if (d->keyboard) {
        d->keyboard_path = device_path(&id, uniq, phys, evname, 0);
        d->keyboard_handle = (HANDLE)next_device;
        next_device += 4;
        /* NumLock's toggle starts as the first keyboard's light shows it, as
           Wine's X11 driver takes the toggle from the X server's lock state
           (winex11.drv keyboard.c 1494-1502). From then on the NumLock key
           flips it. */
        int other = 0;
        for (struct node *o = nodes; o && !other; o = o->next)
            other = o->keyboard;
        if (!other && have_leds) {
            if (TEST_BIT(LED_NUML, leds))
                keystate[VK_NUMLOCK] |= 0x01;
            else
                keystate[VK_NUMLOCK] &= (uint8_t)~0x01;
        }
    }
    if (d->mouse) {
        d->mouse_path = device_path(&id, uniq, phys, evname, 1);
        d->mouse_handle = (HANDLE)next_device;
        next_device += 4;
    }
    d->id = next_node++;
    struct epoll_event watch = { .events = EPOLLIN };
    watch.data.u64 = d->id;
    if ((d->keyboard && !d->keyboard_path) || (d->mouse && !d->mouse_path) ||
        epoll_ctl(reader_epoll, EPOLL_CTL_ADD, fd, &watch) < 0) {
        pthread_mutex_unlock(&ui);
        close(fd);
        free_node(d);
        return;
    }
    struct node **tail = &nodes;
    while (*tail)
        tail = &(*tail)->next;
    *tail = d;
    __atomic_add_fetch(&node_changes, 1, __ATOMIC_RELEASE);
    tell_devices();
    pthread_mutex_unlock(&ui);
}

/* A node that left. Its held keys and buttons are let go in the key state,
   which no break record will do now, and it leaves the list. This is this
   library's choice, so no key stays down for GetAsyncKeyState. The hooks
   are not told, so a key a hook held back stays held for PadForge, as it
   would on Windows if no break came. Its copy goes with it. Caller holds
   ui. */
static void remove_node(struct node *d)
{
    if (d->pad)
        pad_leaves(d);
    tell_ups(d, NULL);
    for (unsigned code = 0; code < 256; code++)
        if (d->held_vk[code])
            update_key(d->held_vk[code], 0);
    for (size_t i = 0; i < MOUSE_BUTTONS; i++)
        if ((d->held_buttons >> i) & 1)
            set_key(mouse_buttons[i].vk, 0);
    for (struct node **p = &nodes; *p; p = &(*p)->next)
        if (*p == d) {
            *p = d->next;
            break;
        }
    __atomic_add_fetch(&node_changes, 1, __ATOMIC_RELEASE);
    tell_devices();
    if (d->mirror >= 0) {
        epoll_ctl(reader_epoll, EPOLL_CTL_DEL, d->mirror, NULL);
        ioctl(d->mirror, UI_DEV_DESTROY);
        close(d->mirror);
    }
    if (d->asker >= 0)
        close(d->asker);
    close(d->fd);
    free_node(d);
}

/* Reader thread, with or without ui. Once that thread runs it alone
   changes the list (reader), so its own reads need no lock: read_node
   holds ui for the node's state and read_mirror does not. Other threads
   read the list under ui. */
static struct node *node_by_id(uint64_t id)
{
    struct node *d = nodes;
    while (d && d->id != id)
        d = d->next;
    return d;
}

/* Adds the nodes of a folder in the order of their numbers, which is the order
   the kernel found them in. Two devices with one serial number, one name and
   the same IDs get their paths in the order they are added (device_path), and
   a folder is read in no order. */
static void add_in_order(const char *folder, void (*add)(const char *name))
{
    struct dirent **found;
    int count = scandir(folder, &found, NULL, versionsort);
    for (int i = 0; i < count; i++) {
        add(found[i]->d_name);
        free(found[i]);
    }
    if (count >= 0)
        free(found);
}

static void hid_node_changed(const char *name, uint32_t mask);
static void add_hid_node(const char *name);
static void sync_hid(void);
static void read_hid(uint64_t id);

/* The watch on /dev, which tells of hidraw nodes and of /dev/input itself. */
static int dev_watch = -1;

/* The start, or the reader thread. Watches /dev/input when it is there. The
   folder comes with the first input node, and a folder that is removed takes
   its watch with it. */
static int watch_input(void)
{
    return inotify_add_watch(reader_inotify, "/dev/input", IN_CREATE | IN_DELETE | IN_MOVE | IN_ATTRIB);
}

/* /dev/input's changes, as SDL reads them (SDL_sysjoystick.c 707-746): a
   node made, moved in or given new permissions is tried, and one deleted or
   moved away leaves. The same for the hidraw nodes in /dev. A /dev/input that
   comes later is watched first and then listed, so no node is missed. */
static void read_watch(void)
{
    char buffer[4096] __attribute__((aligned(__alignof__(struct inotify_event))));
    for (;;) {
        ssize_t len = read(reader_inotify, buffer, sizeof buffer);
        if (len <= 0)
            return;
        for (char *p = buffer; p < buffer + len;) {
            const struct inotify_event *e = (const struct inotify_event *)p;
            if (e->len && e->wd == dev_watch && !strcmp(e->name, "input")) {
                if (e->mask & (IN_CREATE | IN_MOVED_TO)) {
                    (void)watch_input();
                    add_in_order("/dev/input", add_node);
                }
            } else if (e->len && e->wd != dev_watch && is_event_node(e->name)) {
                if (e->mask & (IN_CREATE | IN_MOVED_TO | IN_ATTRIB)) {
                    add_node(e->name);
                } else if (e->mask & (IN_DELETE | IN_MOVED_FROM)) {
                    pthread_mutex_lock(&ui);
                    struct node *d = nodes;
                    while (d && strcmp(d->name, e->name))
                        d = d->next;
                    if (d)
                        remove_node(d);
                    pthread_mutex_unlock(&ui);
                }
            } else if (e->len) {
                hid_node_changed(e->name, e->mask);
            }
            p += sizeof *e + e->len;
        }
    }
}

/* The epoll keys of the reader's wake, of a node's copy and of a hidraw
   node. An event node's own key is its id, from 1, and the watch's is 0. */
#define HID_KEY (1ull << 61)
#define WAKE_KEY (1ull << 62)
#define MIRROR_KEY (1ull << 63)

/* Reader thread. Whether a key or button of node d is down, or -1 when the
   kernel does not say. EVIOCGKEY also drops the key events its descriptor
   has waiting (drivers/input/evdev.c 104-140 and 889-909), and a release
   dropped there would leave its key down for good. So the question goes
   through a second descriptor of the device, which is never read. */
static int keys_down(struct node *d)
{
    if (d->asker < 0) {
        char path[32];
        snprintf(path, sizeof path, "/proc/self/fd/%d", d->fd);
        d->asker = open(path, O_RDONLY | O_NONBLOCK | O_CLOEXEC);
    }
    unsigned long keys[LONGS(KEY_CNT)];
    memset(keys, 0, sizeof keys);
    if (d->asker < 0 || ioctl(d->asker, EVIOCGKEY(sizeof keys), keys) < 0)
        return -1;
    for (size_t i = 0; i < LONGS(KEY_CNT); i++)
        if (keys[i])
            return 1;
    return 0;
}

/* Reader thread, which alone changes a node's copy and grab. Brings node d
   in line with the hooks. While one is set, a copy of the node is made and
   the node grabbed once no key is held on it, as keyd grabs a keyboard
   (device.c 341-393), since a key held through the grab would reach the
   console down and never up. The events read next came before the grab and
   reached the console already, so they are not given to the copy
   (draining). With no hook, the grab ends and the copy goes. Returns 1 when
   it has just grabbed the node. */
static int sync_grab(struct node *d, int want)
{
    if (want && d->grabbable) {
        if (d->mirror < 0) {
            if (d->no_mirror)
                return 0;
            int m = make_mirror(d->fd);
            struct epoll_event watch = { .events = EPOLLIN };
            watch.data.u64 = d->id | MIRROR_KEY;
            if (m >= 0 && epoll_ctl(reader_epoll, EPOLL_CTL_ADD, m, &watch) < 0) {
                ioctl(m, UI_DEV_DESTROY);
                close(m);
                m = -1;
            }
            pthread_mutex_lock(&ui);
            d->mirror = m;
            d->no_mirror = m < 0;
            memset(d->mirror_keys, 0, sizeof d->mirror_keys);
            pthread_mutex_unlock(&ui);
            if (m < 0)
                return 0;
        }
        if (d->grabbed || keys_down(d) || ioctl(d->fd, EVIOCGRAB, (void *)1) < 0)
            return 0;
        pthread_mutex_lock(&ui);
        d->grabbed = d->draining = 1;
        pthread_mutex_unlock(&ui);
        return 1;
    }
    if (!d->grabbed && d->mirror < 0 && !d->no_mirror)
        return 0;
    pthread_mutex_lock(&ui);
    int grabbed = d->grabbed, mirror = d->mirror;
    d->grabbed = d->draining = d->no_mirror = 0;
    d->mirror = -1;
    pthread_mutex_unlock(&ui);
    if (grabbed)
        ioctl(d->fd, EVIOCGRAB, (void *)0);
    if (mirror >= 0) {
        epoll_ctl(reader_epoll, EPOLL_CTL_DEL, mirror, NULL);
        ioctl(mirror, UI_DEV_DESTROY);
        close(mirror);
    }
    return 0;
}

/* Reader thread. Reads a node's events until none is left, then brings its
   grab in line with the hooks (sync_grab) and, after a grab, reads what
   came before it. A read that fails with anything but EAGAIN or EINTR, or
   that reads nothing, is a device that left. */
static void read_node(uint64_t id)
{
    struct input_event events[64];
    for (;;) {
        pthread_mutex_lock(&ui);
        struct node *d = node_by_id(id);
        int fd = d ? d->fd : -1;
        pthread_mutex_unlock(&ui);
        if (fd < 0)
            return;
        ssize_t got = read(fd, events, sizeof events);
        if (got < 0 && errno == EINTR)
            continue;
        if (got < 0 && errno == EAGAIN) {
            pthread_mutex_lock(&ui);
            int want = hooks != NULL, drained = d->draining;
            d->draining = 0;
            pthread_mutex_unlock(&ui);
            if (!drained && sync_grab(d, want))
                continue;
            return;
        }
        pthread_mutex_lock(&ui);
        d = node_by_id(id);
        if (d && got < (ssize_t)sizeof events[0]) {
            remove_node(d);
            d = NULL;
        }
        for (ssize_t k = 0; d && k < got / (ssize_t)sizeof events[0]; k++)
            node_event(d, &events[k]);
        pthread_mutex_unlock(&ui);
        if (!d)
            return;
    }
}

/* Reader thread. The lights the console sets on a node's copy are set on
   the node, as keyd sets its virtual keyboard's lights on the keyboards it
   grabbed (daemon.c 572-584, device.c 634-642), since the kernel gives a
   grabbed node no lights but its grabber's (input.c 412-427). Its sounds
   pass the same way: uinput hands the copy's reader every event the
   kernel passes to the copy (drivers/input/misc/uinput.c 75-97), and a
   sound always passes (input.c 288-295 and 321-322). */
static void read_mirror(uint64_t id)
{
    struct node *d = node_by_id(id);
    if (!d || d->mirror < 0)
        return;
    struct input_event events[16];
    for (;;) {
        ssize_t got = read(d->mirror, events, sizeof events);
        if (got < (ssize_t)sizeof events[0])
            return;
        for (ssize_t k = 0; k < got / (ssize_t)sizeof events[0]; k++)
            if (events[k].type == EV_LED || events[k].type == EV_SND) {
                struct input_event out;
                memset(&out, 0, sizeof out);
                out.type = events[k].type;
                out.code = events[k].code;
                out.value = events[k].value;
                ssize_t n = write(d->fd, &out, sizeof out);
                (void)n;
            }
    }
}

/* The reader: every listed node, the nodes' copies, the hidraw nodes a
   program reads, the wake and the watch in one epoll set. Once it runs, it alone adds and
   removes nodes, so a node's descriptor stays open while it reads it. */
static void *reader(void *arg)
{
    (void)arg;
    struct epoll_event ready[16];
    for (;;) {
        int n = epoll_wait(reader_epoll, ready, 16, pad_wait());
        if (n < 0) {
            if (errno == EINTR)
                continue;
            return NULL;
        }
        for (int i = 0; i < n; i++) {
            uint64_t id = ready[i].data.u64;
            if (!id) {
                read_watch();
            } else if (id == WAKE_KEY) {
                uint64_t count;
                ssize_t got = read(reader_wake, &count, sizeof count);
                (void)got;
                for (struct node *d = nodes, *next; d; d = next) {
                    next = d->next;
                    read_node(d->id);
                }
                sync_hid();
            } else if (id & MIRROR_KEY) {
                read_mirror(id & ~MIRROR_KEY);
            } else if (id & HID_KEY) {
                read_hid(id & ~HID_KEY);
            } else {
                read_node(id);
            }
        }
        pad_ticks();
    }
}

/* The reader starts at the first Raw Input call. It watches /dev/input
   before it lists the nodes there, as SDL does (SDL_sysjoystick.c
   1022-1043), so no node made between the two is missed, and it runs on a
   thread of its own from then on. The hidraw nodes in /dev are watched and
   listed the same way. /dev is watched before /dev/input, which may not be
   there yet (read_watch). */
static void reader_start(void)
{
    reader_epoll = epoll_create1(EPOLL_CLOEXEC);
    if (reader_epoll < 0)
        return;
    reader_inotify = inotify_init1(IN_NONBLOCK | IN_CLOEXEC);
    if (reader_inotify >= 0) {
        struct epoll_event watch = { .events = EPOLLIN };
        watch.data.u64 = 0;
        dev_watch = inotify_add_watch(reader_inotify, "/dev", IN_CREATE | IN_DELETE | IN_MOVE | IN_ATTRIB);
        if ((watch_input() < 0 && dev_watch < 0) ||
            epoll_ctl(reader_epoll, EPOLL_CTL_ADD, reader_inotify, &watch) < 0) {
            close(reader_inotify);
            reader_inotify = -1;
        }
    }
    int wake = eventfd(0, EFD_NONBLOCK | EFD_CLOEXEC);
    if (wake >= 0) {
        struct epoll_event watch = { .events = EPOLLIN };
        watch.data.u64 = WAKE_KEY;
        if (epoll_ctl(reader_epoll, EPOLL_CTL_ADD, wake, &watch) < 0) {
            close(wake);
            wake = -1;
        }
    }
    pthread_mutex_lock(&ui);
    reader_wake = wake;
    pthread_mutex_unlock(&ui);
    add_in_order("/dev/input", add_node);
    add_in_order("/dev", add_hid_node);
    pthread_t thread;
    pthread_attr_t attributes;
    pthread_attr_init(&attributes);
    pthread_attr_setdetachstate(&attributes, PTHREAD_CREATE_DETACHED);
    pthread_create(&thread, &attributes, reader, NULL);
    pthread_attr_destroy(&attributes);
}

/* Callers must not hold ui, which the start takes. */
static void start_reader(void)
{
    pthread_once(&reader_once, reader_start);
}

/* ---- All that keyboards and mice do, in order, for the program itself ---- */

/* Raw Input goes to one window for each usage (deliver), and it leaves out
   what a hook holds back. While a hook is set the nodes are grabbed, so
   nobody else can read them either. A program that hands the keyboards and
   mice on as they are reads this list instead (model/screen/BoxKeys.cs). It
   is filled before the hooks, and neither the hooks nor Raw Input see less
   for it. It is filled only while somebody listens.

   A frame's motion comes before its buttons, then its wheels, as Windows
   takes a mouse's record. Motion that nobody has read yet is added up, so a
   fast mouse fills no list. The lock is taken inside ui and takes no other
   one. */
struct box_input
{
    uint16_t step, flags;
    uint16_t code; /* a key's virtual key, or 0, or a button's number: 1 left, 2 middle, 3 right, 4 and 5 at the side */
    uint16_t scan; /* as key_map has it, or 0 */
    int32_t x, y;  /* for a key: its keyboard's Raw Input handle, and the locks before it, 1 Caps Lock and 2 NumLock */
};
_Static_assert(sizeof(struct box_input) == 16, "box_input");

enum { INPUT_KEY = 1, INPUT_BUTTON, INPUT_MOTION, INPUT_PLACE, INPUT_WHEEL, INPUT_DEVICES, INPUT_LOST };
#define INPUT_DOWN 1
#define INPUT_AGAIN 2
#define INPUT_ROOM 1024

static pthread_mutex_t told_lock = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t told_more = PTHREAD_COND_INITIALIZER;
static struct box_input told[INPUT_ROOM];
static unsigned told_first, told_count;
static int told_wanted;

static void tell(uint16_t step, uint16_t flags, uint16_t code, uint16_t scan, int32_t x, int32_t y)
{
    pthread_mutex_lock(&told_lock);
    if (told_wanted) {
        struct box_input *last = told_count ? &told[(told_first + told_count - 1) % INPUT_ROOM] : NULL;
        if (last && last->step == step && step == INPUT_MOTION) {
            last->x = add_motion(last->x, x);
            last->y = add_motion(last->y, y);
        } else if (last && last->step == step && step == INPUT_PLACE) {
            last->x = x;
            last->y = y;
        } else {
            /* Nobody has read for long, so what is down there now is not
               known to them. */
            if (told_count == INPUT_ROOM) {
                told_count = 1;
                told[told_first] = (struct box_input){ .step = INPUT_LOST };
            }
            told[(told_first + told_count++) % INPUT_ROOM] =
                (struct box_input){ .step = step, .flags = flags, .code = code, .scan = scan, .x = x, .y = y };
        }
        pthread_cond_signal(&told_more);
    }
    pthread_mutex_unlock(&told_lock);
}

/* Caller holds ui. So many keyboards and mice are there. */
static void tell_devices(void)
{
    int keyboards = 0, mice = 0;
    for (struct node *d = nodes; d; d = d->next) {
        keyboards += d->keyboard;
        mice += d->mouse || d->pad;
    }
    tell(INPUT_DEVICES, 0, 0, 0, keyboards, mice);
}

/* Caller holds ui. A key's repeat, and a press of a key that is down, are a
   press again. */
static void tell_key(struct node *d, unsigned code, const struct key_entry *e, int down, int again)
{
    if (code >= 256 || (!e->scan && !e->vk))
        return;
    uint8_t bit = (uint8_t)(1u << (code % 8)), *is = &d->told_keys[code / 8];
    if (!down && !(*is & bit))
        return;
    again = down && (again || *is & bit);
    if (down)
        *is |= bit;
    else
        *is &= (uint8_t)~bit;
    tell(INPUT_KEY, (uint16_t)((down ? INPUT_DOWN : 0) | (again ? INPUT_AGAIN : 0)), e->vk, e->scan,
         (int32_t)(intptr_t)d->keyboard_handle, (keystate[0x14] & 1) | (keystate[VK_NUMLOCK] & 1) << 1);
}

static void tell_button(struct node *d, size_t i, int down)
{
    static const uint16_t numbers[MOUSE_BUTTONS] = { 1, 3, 2, 4, 5 };
    if (((d->told_buttons >> i) & 1) == down)
        return;
    d->told_buttons ^= (uint8_t)(1u << i);
    tell(INPUT_BUTTON, down ? INPUT_DOWN : 0, numbers[i], 0, 0, 0);
}

/* Caller holds ui. The button waits for the frame's motion. */
static void tell_click(struct node *d, size_t i, int down)
{
    if (d->clicked == sizeof d->clicks)
        tell_frame(d);
    d->clicks[d->clicked++] = (uint8_t)(i | (down ? 0x80 : 0));
}

/* Caller holds ui. */
static void tell_frame(struct node *d)
{
    if (d->absolute) {
        if (d->moved)
            tell(INPUT_PLACE, 0, 0, 0, absolute_scale(d->ax, d->ax_min, d->ax_max),
                 absolute_scale(d->ay, d->ay_min, d->ay_max));
    } else if (d->dx || d->dy) {
        tell(INPUT_MOTION, 0, 0, 0, d->dx, d->dy);
    }
    unsigned clicked = d->clicked;
    d->clicked = 0;
    for (unsigned k = 0; k < clicked; k++)
        tell_button(d, d->clicks[k] & 0x7F, d->clicks[k] >> 7);
    if (d->wheel || d->hwheel)
        tell(INPUT_WHEEL, 0, 0, 0, d->hwheel, d->wheel);
}

/* Caller holds ui. The keys that are no longer down come up, and with NULL
   everything of the node does. */
static void tell_ups(struct node *d, const unsigned long *still)
{
    for (unsigned code = 0; code < 256; code++)
        if ((d->told_keys[code / 8] >> (code % 8)) & 1 && !(still && TEST_BIT(code, still))) {
            const struct key_entry e = key_of(d, code);
            tell_key(d, code, &e, 0, 0);
        }
    for (size_t i = 0; !still && i < MOUSE_BUTTONS; i++)
        tell_button(d, i, 0);
}

/* Begins or ends the list. A new one says first that nothing is known of what
   is down, and then how many devices there are. */
EXPORT void winshim_input_listen(int on)
{
    if (on)
        start_reader();
    pthread_mutex_lock(&ui);
    pthread_mutex_lock(&told_lock);
    told_wanted = on;
    told_first = told_count = 0;
    pthread_mutex_unlock(&told_lock);
    for (struct node *d = nodes; on && d; d = d->next) {
        memset(d->told_keys, 0, sizeof d->told_keys);
        d->told_buttons = 0;
    }
    tell(INPUT_LOST, 0, 0, 0, 0, 0);
    tell_devices();
    pthread_mutex_unlock(&ui);
}

/* Waits until there is something, gives up to room of it and returns how
   many. */
EXPORT int winshim_input_read(struct box_input *out, int room)
{
    int count = 0;
    pthread_mutex_lock(&told_lock);
    while (!told_count)
        pthread_cond_wait(&told_more, &told_lock);
    for (; count < room && told_count; told_count--) {
        out[count++] = told[told_first];
        told_first = (told_first + 1) % INPUT_ROOM;
    }
    pthread_mutex_unlock(&told_lock);
    return count;
}

/* ---- Raw Input: the HID collections, read from hidraw ---- */

/* Raw Input gives a program the input reports of any HID collection whose
   usage it registered, whole and with no driver in between (RIM_TYPEHID).
   PadForge reads media keys (page 0x0C usage 1, RawInputListener.cs
   1846-1852), precision touchpads (page 0x0D usage 5,
   PrecisionTouchpadReader.cs 562-605) and pens (page 0x0D usages 1 and 2,
   WindowsTabletReader.cs 268) this way, each through the collection's
   preparsed data and the HidP_ calls. A hidraw node gives the same bytes: a
   read returns one report, with its ID first when the device numbers its
   reports (Documentation/hid/hidraw.rst, read()).

   Each top-level collection is a device of its own, as Windows makes one
   for each (windows-driver-docs, hid/top-level-collections.md 14-18). The
   mouse and keyboard collections are left to the keyboards and mice, as on
   Windows, whose mouse and keyboard drivers own them, and the kernel's
   hid-input gives them event nodes.

   A game controller's collection (page 1 usages 4, 5 and 8, which
   RawInputListener.cs 1859-1879 registers) is listed when it has a relative
   value, such as a trackball's X or a spinner's Dial. The kernel gives such
   a value as a relative event (hid-input.c, the HID_MAIN_ITEM_RELATIVE cases
   of hidinput_configure_usage), which SDL's joystick driver counts as a ball
   and lists as no axis (SDL_sysjoystick.c 1318-1320), so the Engine adds the
   axis itself from the HID reports (SdlDeviceWrapper.cs 3023-3060 at 7c6027999). It files
   the values under the Raw Input name and asks for them by the path SDL
   opened (RelativeHidAxes.cs 71-74 and 243-262), so the collection's name
   here is its event node's path. A controller with no relative value is left
   out, since the Engine would read nothing from its reports.

   A node is listed from sysfs, with nothing opened. It is open for reading
   only while a usage of its collections is registered with RIDEV_INPUTSINK,
   so a touchpad is let go while PadForge reads none
   (PrecisionTouchpadReader.SetListening). A precision touchpad starts out
   sending its mouse reports until the host sets its Input Mode (Microsoft,
   touchpad configuration collection). Windows' touchpad driver sets it, and
   so does the kernel's hid-multitouch: at its probe, and with the surface
   and button switches each time the device is opened (hid-multitouch.c 1879
   and 2256-2259, hid-core.c 2489-2490). */
struct rawhid
{
    HANDLE handle;
    WCHAR *path;
    uint16_t page, usage;
    int number;           /* its place in the descriptor, from 1 */
    uint16_t length[256]; /* its input reports' lengths, the ID byte counted */
    struct preparsed *preparsed;
};

struct hidnode
{
    struct hidnode *next;
    uint64_t id;
    char name[16]; /* "hidrawN" */
    int fd;        /* open while a program reads one of its collections, or -1 */
    int numbered;  /* the device numbers its reports */
    uint16_t vid, pid, version;
    unsigned count;
    struct rawhid collection[];
};

static int is_hid_node(const char *name)
{
    size_t digits = strncmp(name, "hidraw", 6) ? 0 : strspn(name + 6, "0123456789");
    return digits && !name[6 + digits] && strlen(name) < sizeof((struct hidnode *)0)->name;
}

/* Caller holds ui. */
static struct rawhid *find_collection(HANDLE handle, struct hidnode **node)
{
    for (struct hidnode *h = hidnodes; h; h = h->next)
        for (unsigned i = 0; i < h->count; i++)
            if (h->collection[i].handle == handle) {
                if (node)
                    node[0] = h;
                return &h->collection[i];
            }
    return NULL;
}

/* Caller holds ui. Writes the collections from place AT of a list with
   room for ROOM entries, and returns the place after the last one. */
static uint32_t list_collections(RAWINPUTDEVICELIST *list, uint32_t at, uint32_t room)
{
    for (struct hidnode *h = hidnodes; h; h = h->next)
        for (unsigned i = 0; i < h->count; i++, at++)
            if (list && at < room) {
                list[at].hDevice = h->collection[i].handle;
                list[at].dwType = RIM_TYPEHID;
            }
    return at;
}

/* Caller holds ui. What GetRawInputDeviceInfoW answers for a collection
   (Wine's rawinput.c 379-449): its name, its ids, version and usage, or its
   preparsed data. Returns the length it takes, and writes it when HAVE is
   that much. The preparsed data is HidD_GetPreparsedData's, one block that
   the caller frees with the memory it gave (RawInputListener.cs 1838-1839 at b09a9a31c,
   PrecisionTouchpadReader.cs 826-827). */
static uint32_t collection_info(HANDLE handle, uint32_t command, void *data, uint32_t have)
{
    struct hidnode *h = NULL;
    const struct rawhid *c = find_collection(handle, &h);
    if (command == RIDI_DEVICENAME) {
        uint32_t len = (uint32_t)wide_len(c->path) + 1;
        if (data && len <= have)
            memcpy(data, c->path, len * sizeof(WCHAR));
        return len;
    }
    if (command == RIDI_DEVICEINFO) {
        RID_DEVICE_INFO info;
        memset(&info, 0, sizeof info);
        info.cbSize = sizeof info;
        info.dwType = RIM_TYPEHID;
        info.u.hid.dwVendorId = h->vid;
        info.u.hid.dwProductId = h->pid;
        info.u.hid.dwVersionNumber = h->version;
        info.u.hid.usUsagePage = c->page;
        info.u.hid.usUsage = c->usage;
        if (data && sizeof info <= have)
            memcpy(data, &info, sizeof info);
        return sizeof info;
    }
    if (data && c->preparsed->size <= have)
        memcpy(data, c->preparsed, c->preparsed->size);
    return c->preparsed->size;
}

/* Caller holds ui. The hidraw node of the collection a Raw Input name is
   for. Returns the collection's number in the node's descriptor, or 0 when
   no collection has the name. */
static int collection_node(const WCHAR *path, char *node, size_t size)
{
    for (struct hidnode *h = hidnodes; h; h = h->next)
        for (unsigned i = 0; i < h->count; i++)
            if (wide_equal(h->collection[i].path, path)) {
                snprintf(node, size, "/dev/%s", h->name);
                return h->collection[i].number;
            }
    return 0;
}

/* Caller holds ui. Tells the window a collection's usage is registered to
   with RIDEV_DEVNOTIFY that the device came or left: the change in wParam
   and the device's handle in lParam (Wine's queue.c 2157-2161). */
static void notify_change(const struct rawhid *c, int change)
{
    const RAWINPUTDEVICE *to = registered(c->page, c->usage);
    struct window *w = to && (to->dwFlags & RIDEV_DEVNOTIFY) ? find_window(to->hwndTarget) : NULL;
    if (w)
        post(w->queue, w->hwnd, WM_INPUT_DEVICE_CHANGE, change, (intptr_t)c->handle, NULL);
}

/* Caller holds ui. A usage registered with RIDEV_DEVNOTIFY hears of the
   devices already there as if they had just come (Wine's rawinput.c 603-625
   and 648). */
static void announce_collections(const RAWINPUTDEVICE *registration)
{
    for (struct hidnode *h = hidnodes; h; h = h->next)
        for (unsigned i = 0; i < h->count; i++)
            if (h->collection[i].page == registration->usUsagePage &&
                h->collection[i].usage == registration->usUsage)
                notify_change(&h->collection[i], GIDC_ARRIVAL);
}

/* Caller holds ui. A collection's Raw Input name, device_path's form with
   the HID interface class and Windows' &Col and the collection's number,
   which it adds when a device has more than one top-level collection
   (windows-driver-docs, hid/hidclass-hardware-ids-for-top-level-collections.md).
   The instance is a hash of what device_path's is, so the name stays the
   same across a restart. */
static WCHAR *collection_path(const struct hid_sysfs *s, int number, int several)
{
    const char *place = s->uniq[0] ? s->uniq : s->phys;
    uint32_t hash = 2166136261u;
    hash = fnv(hash, &s->bus, sizeof s->bus);
    hash = fnv(hash, &s->vid, sizeof s->vid);
    hash = fnv(hash, &s->pid, sizeof s->pid);
    hash = fnv(hash, place, strlen(place));
    if (s->uniq[0])
        hash = fnv(hash, interface_part(s->phys), strlen(interface_part(s->phys)));
    hash = fnv(hash, s->name, strlen(s->name));
    hash = fnv(hash, &number, sizeof number);
    char column[16] = "", text[192], node[64];
    if (several)
        snprintf(column, sizeof column, "&Col%02d", number);
    for (;; hash++) {
        if (s->bus == BUS_BLUETOOTH)
            snprintf(text, sizeof text,
                     "\\\\?\\HID#{00001124-0000-1000-8000-00805f9b34fb}_VID&0002%04x_PID&%04x%s#%08x&0&0000#"
                     "{4d1e55b2-f16f-11cf-88cb-001111000030}",
                     s->vid, s->pid, column, hash);
        else
            snprintf(text, sizeof text,
                     "\\\\?\\HID#VID_%04X&PID_%04X%s#%08x&0&0000#{4d1e55b2-f16f-11cf-88cb-001111000030}", s->vid,
                     s->pid, column, hash);
        WCHAR *path = widen(text);
        if (!path || !collection_node(path, node, sizeof node))
            return path;
        free(path);
    }
}

/* The pens' collections as a device set, or NULL when there is none. The
   tablet reader takes page 0x0D usages 1 and 2 (TabletReportDescriptor.cs
   89). */
static struct device_set *pen_collections(void)
{
    start_reader();
    pthread_mutex_lock(&ui);
    uint32_t count = 0;
    for (struct hidnode *h = hidnodes; h; h = h->next)
        count += h->count;
    struct device_set *d = count ? calloc(1, sizeof *d + count * sizeof d->path[0]) : NULL;
    for (struct hidnode *h = hidnodes; d && h; h = h->next)
        for (unsigned i = 0; i < h->count; i++) {
            const struct rawhid *c = &h->collection[i];
            if (c->page != 0x0D || (c->usage != 1 && c->usage != 2))
                continue;
            size_t bytes = (wide_len(c->path) + 1) * sizeof(WCHAR);
            WCHAR *path = malloc(bytes);
            if (path) {
                memcpy(path, c->path, bytes);
                d->path[d->count++] = path;
            }
        }
    pthread_mutex_unlock(&ui);
    if (d && !d->count) {
        free(d);
        d = NULL;
    }
    return d;
}

static void free_hid_node(struct hidnode *h)
{
    for (unsigned i = 0; i < h->count; i++) {
        free(h->collection[i].path);
        free(h->collection[i].preparsed);
    }
    free(h);
}

/* Whether a collection is one Raw Input lists as a HID device here (the
   section's comment). A game controller's needs a relative value too. */
static int listed_usage(uint16_t page, uint16_t usage)
{
    return page != 1 || (usage != 1 && usage != 2 && usage != 6 && usage != 7);
}

static int controller_usage(uint16_t page, uint16_t usage)
{
    return page == 1 && (usage == 4 || usage == 5 || usage == 8);
}

/* Whether a collection's input reports have a value that is a movement: bit
   2 of its main item (HID 1.11, Input, Output, and Feature Items). */
static int has_relative(const struct preparsed *p)
{
    const struct hid_cap *c = caps_of(p, HID_IN);
    for (uint32_t i = 0; i < p->count[HID_IN]; i++)
        if (!c[i].button && (c[i].bit_field & 0x04))
            return 1;
    return 0;
}

/* One bitmap of an input device's capabilities folder in sysfs. The kernel
   writes it as hexadecimal words with the highest first, and leaves out the
   empty ones above the highest (drivers/input/input.c,
   input_print_bitmap). */
static void sysfs_bits(const char *folder, const char *file, unsigned long *bits, size_t count)
{
    char text[1024], *word[64];
    size_t n = 0;
    memset(bits, 0, count * sizeof *bits);
    if (read_sysfs_line(folder, file, text, sizeof text) < 0)
        return;
    char *save = NULL;
    for (char *w = strtok_r(text, " \n", &save); w && n < 64; w = strtok_r(NULL, " \n", &save))
        word[n++] = w;
    for (size_t i = 0; i < n && i < count; i++)
        bits[i] = strtoul(word[n - 1 - i], NULL, 16);
}

/* The number of the event node SDL reads a game controller with relative
   axes from, or -1. Of the nodes of the HID device at FOLDER in sysfs, it is
   the lowest above AFTER that is like a joystick and has a relative axis.
   The kernel makes a HID device's event nodes before its hidraw node
   (drivers/hid/hid-core.c, hid_connect), so they are there when the hidraw
   node is, and hid-generic gives collections of different usages a node
   each, in the descriptor's order (HID_QUIRK_INPUT_PER_APP). */
static int joystick_beside(const char *folder, int after)
{
    char inputs[PATH_MAX + 16];
    snprintf(inputs, sizeof inputs, "%s/input", folder);
    DIR *dir = opendir(inputs);
    int best = -1;
    for (struct dirent *e = dir ? readdir(dir) : NULL; e; e = readdir(dir)) {
        if (strncmp(e->d_name, "input", 5))
            continue;
        char input[PATH_MAX + 16 + NAME_MAX + 1];
        snprintf(input, sizeof input, "%s/%s", inputs, e->d_name);
        unsigned long key[LONGS(KEY_CNT)], abs[LONGS(ABS_CNT)], rel[LONGS(REL_CNT)];
        sysfs_bits(input, "capabilities/key", key, LONGS(KEY_CNT));
        sysfs_bits(input, "capabilities/abs", abs, LONGS(ABS_CNT));
        sysfs_bits(input, "capabilities/rel", rel, LONGS(REL_CNT));
        if (!rel[0] || !joystick_bits(key, abs))
            continue;
        DIR *nodes_of = opendir(input);
        for (struct dirent *n = nodes_of ? readdir(nodes_of) : NULL; n; n = readdir(nodes_of))
            if (is_event_node(n->d_name) && strlen(n->d_name) < 16) {
                int number = atoi(n->d_name + 5);
                if (number > after && (best < 0 || number < best))
                    best = number;
            }
        if (nodes_of)
            closedir(nodes_of);
    }
    if (dir)
        closedir(dir);
    return best;
}

/* A HID device's report descriptor from sysfs, at most SIZE bytes. Returns
   its length, or 0. */
static size_t sysfs_descriptor(const char *path, uint8_t *d, size_t size)
{
    size_t n = 0;
    int fd = open(path, O_RDONLY | O_CLOEXEC);
    if (fd < 0)
        return 0;
    for (ssize_t got; n < size && (got = read(fd, d + n, size - n)) > 0;)
        n += (size_t)got;
    close(fd);
    return n;
}

/* Lists a hidraw node's collections. A node that cannot be read yet is
   tried again at its next IN_ATTRIB, as an event node is (add_node).
   Called on the reader thread, or by the start before that thread runs. */
static void add_hid_node(const char *name)
{
    if (!is_hid_node(name))
        return;
    pthread_mutex_lock(&ui);
    struct hidnode *h = hidnodes;
    while (h && strcmp(h->name, name))
        h = h->next;
    pthread_mutex_unlock(&ui);
    char path[PATH_MAX + 32];
    snprintf(path, sizeof path, "/dev/%s", name);
    if (h || access(path, R_OK) != 0)
        return;
    struct hid_sysfs s;
    snprintf(path, sizeof path, "/sys/class/hidraw/%s/device", name);
    if (hid_sysfs_at(path, &s) != 0)
        return;
    uint8_t whole[HID_MAX_DESCRIPTOR_SIZE], part[HID_MAX_DESCRIPTOR_SIZE];
    snprintf(path, sizeof path, "%s/report_descriptor", s.folder);
    size_t n = sysfs_descriptor(path, whole, sizeof whole);
    struct hid_layout *l = malloc(sizeof *l);
    int several = 0;
    if (!l || parse_layout(whole, n, l) != 0) {
        free(l);
        return;
    }
    int numbered = l->numbered;
    /* F_SETSIG, which carries the number (opened_collection), takes 1 to
       64. */
    for (size_t left = n; left && several < 64; several += left != 0) {
        memcpy(part, whole, n);
        left = cut_collection(part, n, several + 1);
    }
    h = calloc(1, sizeof *h + (size_t)several * sizeof h->collection[0]);
    int event = -1;
    for (int number = 1; h && number <= several; number++) {
        memcpy(part, whole, n);
        size_t size = cut_collection(part, n, number);
        if (parse_layout(part, size, l) != 0 || !listed_usage(l->usage_page, l->usage))
            continue;
        struct rawhid *c = &h->collection[h->count];
        c->preparsed = make_preparsed(part, size);
        if (!c->preparsed)
            continue;
        if (controller_usage(l->usage_page, l->usage)) {
            int next = has_relative(c->preparsed) ? joystick_beside(s.folder, event) : -1;
            if (next < 0) {
                free(c->preparsed);
                c->preparsed = NULL;
                continue;
            }
            event = next;
            snprintf(path, sizeof path, "/dev/input/event%d", event);
            c->path = widen(path);
        }
        c->page = l->usage_page;
        c->usage = l->usage;
        c->number = number;
        memcpy(c->length, l->length[HID_IN], sizeof c->length);
        h->count++;
    }
    free(l);
    if (!h || !h->count) {
        free(h);
        return;
    }
    snprintf(h->name, sizeof h->name, "%s", name);
    h->fd = -1;
    h->numbered = numbered;
    h->vid = s.vid;
    h->pid = s.pid;
    /* The version HidD_GetAttributes gives (hidraw_attributes). */
    char usb[PATH_MAX], bcd[32];
    if (s.bus == BUS_USB_ID && usb_device_of(s.folder, usb, sizeof usb) == 0 &&
        read_sysfs_line(usb, "bcdDevice", bcd, sizeof bcd) > 0)
        h->version = (uint16_t)strtoul(bcd, NULL, 16);
    pthread_mutex_lock(&ui);
    int failed = 0;
    for (unsigned i = 0; i < h->count; i++) {
        struct rawhid *c = &h->collection[i];
        if (!c->path)
            c->path = collection_path(&s, c->number, several > 1);
        c->handle = (HANDLE)next_device;
        next_device += 4;
        failed |= !c->path;
    }
    if (failed) {
        pthread_mutex_unlock(&ui);
        free_hid_node(h);
        return;
    }
    h->id = next_node++;
    struct hidnode **tail = &hidnodes;
    while (*tail)
        tail = &(*tail)->next;
    (*tail) = h;
    for (unsigned i = 0; i < h->count; i++)
        notify_change(&h->collection[i], GIDC_ARRIVAL);
    pthread_mutex_unlock(&ui);
}

/* Caller holds ui, on the reader thread. A hidraw node that left. */
static void remove_hid_node(struct hidnode *h)
{
    for (struct hidnode **p = &hidnodes; *p; p = &(*p)->next)
        if (*p == h) {
            (*p) = h->next;
            break;
        }
    for (unsigned i = 0; i < h->count; i++)
        notify_change(&h->collection[i], GIDC_REMOVAL);
    if (h->fd >= 0)
        close(h->fd);
    free_hid_node(h);
}

/* Reader thread. A change in /dev. */
static void hid_node_changed(const char *name, uint32_t mask)
{
    if (!is_hid_node(name))
        return;
    if (mask & (IN_CREATE | IN_MOVED_TO | IN_ATTRIB)) {
        add_hid_node(name);
        sync_hid();
    } else if (mask & (IN_DELETE | IN_MOVED_FROM)) {
        pthread_mutex_lock(&ui);
        struct hidnode *h = hidnodes;
        while (h && strcmp(h->name, name))
            h = h->next;
        if (h)
            remove_hid_node(h);
        pthread_mutex_unlock(&ui);
    }
}

/* Reader thread, which alone changes the list and a node's descriptor.
   Opens each node with a usage registered with RIDEV_INPUTSINK to a window
   that is there, and closes the others. */
static void sync_hid(void)
{
    for (struct hidnode *h = hidnodes; h; h = h->next) {
        int want = 0;
        pthread_mutex_lock(&ui);
        for (unsigned i = 0; i < h->count && !want; i++) {
            const RAWINPUTDEVICE *to = registered(h->collection[i].page, h->collection[i].usage);
            want = to && (to->dwFlags & RIDEV_INPUTSINK) && find_window(to->hwndTarget);
        }
        pthread_mutex_unlock(&ui);
        if (want && h->fd < 0) {
            char path[32];
            snprintf(path, sizeof path, "/dev/%s", h->name);
            h->fd = open(path, O_RDONLY | O_NONBLOCK | O_CLOEXEC);
            struct epoll_event watch = { .events = EPOLLIN };
            watch.data.u64 = h->id | HID_KEY;
            if (h->fd >= 0 && epoll_ctl(reader_epoll, EPOLL_CTL_ADD, h->fd, &watch) < 0) {
                close(h->fd);
                h->fd = -1;
            }
        } else if (!want && h->fd >= 0) {
            close(h->fd);
            h->fd = -1;
        }
    }
}

/* Reader thread. One report, given to the collection that has its ID as a
   record of that collection's input length, as Wine's HID class gives it
   (dlls/hidclass.sys/device.c 219-295 and 314-371): the ID first, a 0 when
   the device numbers no reports, and zeros after a shorter report. A report
   of no listed collection, or shorter than the descriptor makes it, is
   dropped. */
static void hid_report(struct hidnode *h, const uint8_t *data, size_t n)
{
    if (!n)
        return;
    uint8_t id = h->numbered ? data[0] : 0;
    const struct rawhid *c = NULL;
    for (unsigned i = 0; i < h->count && !c; i++)
        if (h->collection[i].length[id])
            c = &h->collection[i];
    size_t skip = h->numbered ? 0 : 1;
    if (!c || n + skip < c->length[id])
        return;
    size_t size = c->preparsed->caps.InputReportByteLength;
    struct record *r = calloc(1, sizeof *r + size);
    if (!r)
        return;
    r->type = RIM_TYPEHID;
    r->device = c->handle;
    r->hid_size = (uint32_t)size;
    memcpy(r->hid + skip, data, n + skip > size ? size - skip : n);
    pthread_mutex_lock(&ui);
    deliver(r, c->page, c->usage);
    pthread_mutex_unlock(&ui);
}

/* Reader thread. Reads a hidraw node's reports until none is left. A read
   that fails with anything but EAGAIN or EINTR is a device that left
   (drivers/hid/hidraw.c 341-352). */
static void read_hid(uint64_t id)
{
    static uint8_t report[16384]; /* the kernel's HID_MAX_BUFFER_SIZE */
    struct hidnode *h = hidnodes;
    while (h && h->id != id)
        h = h->next;
    while (h && h->fd >= 0) {
        ssize_t got = read(h->fd, report, sizeof report);
        if (got >= 0) {
            hid_report(h, report, (size_t)got);
        } else if (errno == EAGAIN) {
            return;
        } else if (errno != EINTR) {
            pthread_mutex_lock(&ui);
            remove_hid_node(h);
            pthread_mutex_unlock(&ui);
            return;
        }
    }
}

/* ---- Raw Input: a precision touchpad's pointer ---- */

/* Windows moves the pointer with a precision touchpad and clicks with its
   presses and taps, and Raw Input carries that as mouse input with no
   device (hDevice 0). PadForge turns the touchpad's mouse row to it
   (InputManager.Step1.UpdateDevices.cs 683-717), so that row is where a
   mapping finds the touchpad's click. The touchpad's own row has none
   (MappingDisplayResolver.cs 1998-2005). The box has no such pointer, so
   this gives its mouse input, read from the kernel's event node for the
   touchpad.

   The motion, the clicks and their timing are PadForge's, as it works them
   out for a touchpad it reads alone "as Windows' pointer gave them"
   (TouchpadPointer.cs, TouchpadMouse.cs and TouchpadMouseDevice.cs 14-22 in
   the Engine and the app), with Windows' default touchpad settings
   (TouchpadMouse.cs 14-15). Two-finger scrolling brings no Raw Input:
   Windows gives it to windows as messages, and thirty scrolls brought no Raw
   Input wheel event (TouchpadMouse.cs 69-75). The list for the program itself
   has it, in the units PadForge gives a touchpad it reads alone. */
#define PAD_SLOTS 16
#define PAD_LEFT 1
#define PAD_RIGHT 2
#define PAD_MIDDLE 4
/* TouchpadMouse.cs 54-67: the longest touch that is a tap and the most it
   may move, how long a tap's left click is held for a drag to follow, and a
   right click's hold. */
#define PAD_TAP_MS 180
#define PAD_TAP_MM 1.3
#define PAD_DRAG_HOLD_MS 230
#define PAD_CLICK_HOLD_MS 78
/* TouchpadMouse.WheelUnitsPerMm. */
#define PAD_WHEEL_PER_MM 12

struct pad
{
    int slot;      /* the one the next events are for */
    int click_pad; /* its left button is the pad itself */
    struct
    {
        int32_t id, x, y;                /* id is -1 with no finger there */
        int32_t last_id, last_x, last_y; /* at the last frame */
        int32_t start_x, start_y;        /* where the finger came down */
    } touch[PAD_SLOTS];
    int32_t min_x, min_y;
    double units_x, units_y; /* touchpad units to a millimeter */
    double width, height;    /* millimeters */
    double rest_x, rest_y;   /* motion short of a whole count */
    double rest_wheel;       /* and a turn short of a whole unit */
    int down, sent;          /* its own buttons, and the mouse's as last sent */
    /* The touch under way, from the first finger down to the last one up. */
    int touching, pressed, moved, dragging, fingers;
    int64_t since;
    int press, tap, tap_may_drag; /* a press's button, a tap's */
    int64_t tap_until;
};

static int64_t pad_now(void)
{
    return mono_ns() / 1000000;
}

/* The fingers and buttons the kernel has down now, at the start and after
   SYN_DROPPED. */
static void pad_read(int fd, struct pad *p)
{
    struct
    {
        uint32_t code;
        int32_t value[PAD_SLOTS];
    } id, x, y;
    memset(&id, 0xFF, sizeof id);
    memset(&x, 0, sizeof x);
    memset(&y, 0, sizeof y);
    id.code = ABS_MT_TRACKING_ID;
    x.code = ABS_MT_POSITION_X;
    y.code = ABS_MT_POSITION_Y;
    int ok = ioctl(fd, EVIOCGMTSLOTS(sizeof id), &id) >= 0 && ioctl(fd, EVIOCGMTSLOTS(sizeof x), &x) >= 0 &&
             ioctl(fd, EVIOCGMTSLOTS(sizeof y), &y) >= 0;
    struct input_absinfo slot;
    ok = ok && ioctl(fd, EVIOCGABS(ABS_MT_SLOT), &slot) >= 0;
    p->slot = ok ? slot.value : 0;
    for (int i = 0; i < PAD_SLOTS; i++) {
        p->touch[i].id = ok && i <= slot.maximum ? id.value[i] : -1;
        p->touch[i].x = x.value[i];
        p->touch[i].y = y.value[i];
    }
    unsigned long keys[LONGS(KEY_CNT)];
    memset(keys, 0, sizeof keys);
    ioctl(fd, EVIOCGKEY(sizeof keys), keys);
    p->down = (TEST_BIT(BTN_LEFT, keys) ? PAD_LEFT : 0) | (TEST_BIT(BTN_RIGHT, keys) ? PAD_RIGHT : 0) |
              (TEST_BIT(BTN_MIDDLE, keys) ? PAD_MIDDLE : 0);
}

/* The pointer of an event node, or NULL when the node is not a precision
   touchpad: a pointing touch surface whose HID device has a touchpad
   collection (page 0x0D usage 5), the one Windows drives this way. A
   controller's touchpad has none. The axes' resolution is in units to a
   millimeter, and an axis with none takes the size PadForge assumes
   (TouchpadPointer.cs 23-24 and 86-93). */
static struct pad *pad_of(int fd, const char *name)
{
    unsigned long props[LONGS(INPUT_PROP_CNT)], abs[LONGS(ABS_CNT)];
    memset(props, 0, sizeof props);
    memset(abs, 0, sizeof abs);
    ioctl(fd, EVIOCGPROP(sizeof props), props);
    ioctl(fd, EVIOCGBIT(EV_ABS, sizeof abs), abs);
    struct input_absinfo x, y;
    if (!TEST_BIT(INPUT_PROP_POINTER, props) || !TEST_BIT(ABS_MT_SLOT, abs) || !TEST_BIT(ABS_MT_TRACKING_ID, abs) ||
        ioctl(fd, EVIOCGABS(ABS_MT_POSITION_X), &x) < 0 || ioctl(fd, EVIOCGABS(ABS_MT_POSITION_Y), &y) < 0)
        return NULL;
    char path[128];
    snprintf(path, sizeof path, "/sys/class/input/%s/device/device/report_descriptor", name);
    uint8_t whole[HID_MAX_DESCRIPTOR_SIZE], part[HID_MAX_DESCRIPTOR_SIZE];
    size_t n = sysfs_descriptor(path, whole, sizeof whole);
    struct hid_layout *l = malloc(sizeof *l);
    int found = 0;
    for (int number = 1; l && n && !found; number++) {
        memcpy(part, whole, n);
        size_t size = cut_collection(part, n, number);
        if (!size)
            break;
        found = !parse_layout(part, size, l) && l->usage_page == 0x0D && l->usage == 0x05;
    }
    free(l);
    struct pad *p = found ? calloc(1, sizeof *p) : NULL;
    if (!p)
        return NULL;
    p->click_pad = (int)TEST_BIT(INPUT_PROP_BUTTONPAD, props);
    int64_t range_x = (int64_t)x.maximum - x.minimum + 1, range_y = (int64_t)y.maximum - y.minimum + 1;
    p->min_x = x.minimum;
    p->min_y = y.minimum;
    p->units_x = x.resolution > 0 ? x.resolution : range_x / 69 > 1 ? (double)(range_x / 69) : 1;
    p->units_y = y.resolution > 0 ? y.resolution : range_y / 50 > 1 ? (double)(range_y / 50) : 1;
    p->width = (double)(range_x - 1) / p->units_x;
    p->height = (double)(range_y - 1) / p->units_y;
    pad_read(fd, p);
    for (int i = 0; i < PAD_SLOTS; i++)
        p->touch[i].last_id = -1;
    return p;
}

/* Which button a click-pad's press is (TouchpadMouse.cs PressButton,
   Together and InRightButtonArea): right with two fingers together, middle
   with three, right with one finger in the bottom right area, and left
   otherwise. */
static int pad_press(const struct pad *p, int fingers, int first, int second)
{
    double x = ((double)p->touch[first].x - p->min_x) / p->units_x;
    double y = ((double)p->touch[first].y - p->min_y) / p->units_y;
    if (fingers == 2) {
        double x2 = ((double)p->touch[second].x - p->min_x) / p->units_x;
        double y2 = ((double)p->touch[second].y - p->min_y) / p->units_y;
        double across = x > x2 ? x - x2 : x2 - x, along = y > y2 ? y - y2 : y2 - y, bottom = p->height - 20;
        if (across <= 40 && along <= 30 && (along <= 20 || p->height < 50 || (y > bottom) == (y2 > bottom)))
            return PAD_RIGHT;
        fingers = 1;
    }
    if (fingers >= 3)
        return PAD_MIDDLE;
    double top = p->height * 0.15 > 10 ? p->height - 10 : p->height * 0.85;
    return fingers == 1 && y >= top && x > p->width * 0.5 ? PAD_RIGHT : PAD_LEFT;
}

/* The end of a touch (TouchpadMouse.cs End and Click): a short one that did
   not press or move clicks, left with one finger and right with two. */
static void pad_end(struct pad *p, int64_t now)
{
    int tap = !p->pressed && !p->moved && now - p->since <= PAD_TAP_MS, dragged = p->dragging;
    p->touching = p->dragging = 0;
    if (dragged)
        p->tap = 0;
    if (!tap || p->fingers > 2 || (dragged && p->fingers != 1))
        return;
    p->tap = p->fingers == 1 ? PAD_LEFT : PAD_RIGHT;
    p->tap_may_drag = p->fingers == 1 && !dragged;
    p->tap_until = now + (p->tap_may_drag ? PAD_DRAG_HOLD_MS : PAD_CLICK_HOLD_MS);
}

/* The mouse buttons down now (TouchpadMouse.cs Buttons), and a touchpad's
   own buttons beside the pad (TouchpadPointer.cs MouseButtons), which the
   kernel gives as left and right (hid-multitouch.c 990-999). */
static int pad_buttons(const struct pad *p, int64_t now)
{
    int buttons = p->press | (p->click_pad ? p->down & ~PAD_LEFT : p->down);
    if (p->dragging)
        buttons |= PAD_LEFT;
    else if (p->tap && now < p->tap_until)
        buttons |= p->tap;
    return buttons;
}

/* Takes the whole counts out of a motion. */
static int32_t whole_counts(double *rest)
{
    int64_t whole = (int64_t)rest[0];
    rest[0] -= (double)whole;
    return add_motion(0, whole);
}

/* Sends the motion's whole counts and the buttons that changed as a mouse's
   frame, whose record has no device since the node has no mouse handle.
   Caller holds ui, which a hook's call drops. */
static void pad_send(struct node *d, int buttons)
{
    struct pad *p = d->pad;
    int changed = buttons ^ p->sent;
    p->sent = buttons;
    d->dx = whole_counts(&p->rest_x);
    d->dy = whole_counts(&p->rest_y);
    /* PAD_LEFT, PAD_RIGHT and PAD_MIDDLE are the first three of
       mouse_buttons, a bit each. */
    for (size_t i = 0; i < 3; i++)
        if ((changed >> i) & 1)
            mouse_button(d, i, (buttons >> i) & 1);
    mouse_frame(d);
}

/* One frame of touches. One finger moves the pointer by its own motion, and
   every finger does while the pad is pressed, in counts of a mouse of 1000
   to the inch (TouchpadPointer.cs FrameMotion and CountsPerUnit). The rest
   is TouchpadMouse.cs Frame. Caller holds ui. */
static void pad_frame(struct node *d, int64_t now)
{
    struct pad *p = d->pad;
    int fingers = 0, first = 0, second = 0, stayed = 0, pressed = p->click_pad && (p->down & PAD_LEFT);
    double dx = 0, dy = 0;
    for (int i = PAD_SLOTS - 1; i >= 0; i--)
        if (p->touch[i].id >= 0) {
            second = first;
            first = i;
            fingers++;
        }
    if (fingers && !p->touching) {
        p->touching = 1;
        p->since = now;
        p->fingers = p->pressed = p->moved = 0;
        p->dragging = p->tap_may_drag && p->tap == PAD_LEFT && now < p->tap_until;
    }
    for (int i = 0; i < PAD_SLOTS; i++) {
        if (p->touch[i].id >= 0 && p->touch[i].id == p->touch[i].last_id) {
            double x = ((double)p->touch[i].x - p->touch[i].start_x) / p->units_x;
            double y = ((double)p->touch[i].y - p->touch[i].start_y) / p->units_y;
            if (x * x + y * y >= PAD_TAP_MM * PAD_TAP_MM)
                p->moved = 1;
            dx += (double)p->touch[i].x - p->touch[i].last_x;
            dy += (double)p->touch[i].y - p->touch[i].last_y;
            stayed++;
        } else {
            p->touch[i].start_x = p->touch[i].x;
            p->touch[i].start_y = p->touch[i].y;
        }
        p->touch[i].last_id = p->touch[i].id;
        p->touch[i].last_x = p->touch[i].x;
        p->touch[i].last_y = p->touch[i].y;
    }
    if (pressed || fingers == 1) {
        p->rest_x += dx * (1000 / 25.4) / p->units_x;
        p->rest_y += dy * (1000 / 25.4) / p->units_y;
    }
    /* Two fingers turn the wheel by their average motion, and toward the user
       is up (TouchpadMouse.cs Frame, with Windows' default direction). */
    if (!pressed && fingers == 2 && stayed == 2)
        p->rest_wheel += dy / 2 * PAD_WHEEL_PER_MM / p->units_y;
    if (fingers > p->fingers)
        p->fingers = fingers;
    if (pressed && !p->press) {
        p->pressed = 1;
        p->press = fingers ? pad_press(p, fingers, first, second) : PAD_LEFT;
    } else if (!pressed) {
        p->press = 0;
    }
    if (!fingers && p->touching)
        pad_end(p, now);
    pad_send(d, pad_buttons(p, now));
    int32_t wheel = whole_counts(&p->rest_wheel);
    if (wheel)
        tell(INPUT_WHEEL, 0, 0, 0, 0, wheel);
}

/* One event of a touchpad's node (Documentation/input/multi-touch-protocol.rst,
   Protocol Example B). Caller holds ui, which a hook's call drops. */
static void pad_event(struct node *d, const struct input_event *ev)
{
    struct pad *p = d->pad;
    if (ev->type == EV_SYN && ev->code == SYN_DROPPED) {
        d->dropping = 1;
    } else if (ev->type == EV_SYN && ev->code == SYN_REPORT) {
        if (d->dropping)
            pad_read(d->fd, p);
        d->dropping = 0;
        pad_frame(d, pad_now());
    } else if (d->dropping) {
        return;
    } else if (ev->type == EV_KEY && ev->value != 2) {
        int bit = ev->code == BTN_LEFT ? PAD_LEFT : ev->code == BTN_RIGHT ? PAD_RIGHT
                  : ev->code == BTN_MIDDLE                                ? PAD_MIDDLE
                                                                          : 0;
        p->down = ev->value ? p->down | bit : p->down & ~bit;
    } else if (ev->type == EV_ABS && ev->code == ABS_MT_SLOT) {
        p->slot = ev->value;
    } else if (ev->type == EV_ABS && p->slot >= 0 && p->slot < PAD_SLOTS) {
        if (ev->code == ABS_MT_TRACKING_ID)
            p->touch[p->slot].id = ev->value;
        else if (ev->code == ABS_MT_POSITION_X)
            p->touch[p->slot].x = ev->value;
        else if (ev->code == ABS_MT_POSITION_Y)
            p->touch[p->slot].y = ev->value;
    }
}

/* Caller holds ui. A touchpad that left lets go of its buttons, which no
   event of it will do now. */
static void pad_leaves(struct node *d)
{
    d->pad->rest_x = d->pad->rest_y = 0;
    pad_send(d, 0);
}

/* Reader thread. The time until a tap's click ends, in ms, or -1 when none
   is held. It is 0 for one whose time ran out since pad_ticks last looked,
   as no event may come to let it go. */
static int pad_wait(void)
{
    int64_t now = pad_now(), least = -1;
    for (struct node *d = nodes; d; d = d->next) {
        if (!d->pad || !d->pad->tap || d->pad->dragging)
            continue;
        int64_t left = d->pad->tap_until - now;
        if (left <= 0 && pad_buttons(d->pad, now) == d->pad->sent)
            continue;
        if (left < 0)
            left = 0;
        if (least < 0 || left < least)
            least = left;
    }
    return (int)least;
}

/* Reader thread. Ends the clicks whose time is up. */
static void pad_ticks(void)
{
    for (struct node *d = nodes; d; d = d->next) {
        if (!d->pad)
            continue;
        pthread_mutex_lock(&ui);
        int buttons = pad_buttons(d->pad, pad_now());
        if (buttons != d->pad->sent)
            pad_send(d, buttons);
        pthread_mutex_unlock(&ui);
    }
}

/* The foreground window, for PadForge's foreground probe (InputService.cs
   2962-2976) and the On-Screen Keyboard's layout (OskWindows.cs 108-113,
   KbmHidKeyMap.cs 512-521). The box has no window in front, so
   GetForegroundWindow returns NULL, as Windows does while no window has the
   activation. PadForge then reads itself as behind (InputService.cs 2970) and
   asks for thread 0's layout. */
EXPORT HANDLE GetForegroundWindow(void)
{
    return NULL;
}

/* GetWindowThreadProcessId, which PadForge asks about the window in front at
   every key Raw Input reports (MouseMotionConsume.cs 372-377, for
   InputHookManager.WentPast, 912-914). With none in front it hands over NULL.
   Windows 11 answers 0 and error 1400 for that, leaves process as it was, and
   does the same for a handle that is no window. PadForge then knows that no
   window of its own is in front. A window here is one of this process, on the
   thread that made it. */
EXPORT DWORD GetWindowThreadProcessId(HANDLE hwnd, DWORD *process)
{
    DWORD thread = 0;
    if (hwnd) {
        pthread_mutex_lock(&ui);
        struct window *w = find_window(hwnd);
        if (w)
            thread = w->queue->thread;
        pthread_mutex_unlock(&ui);
    }
    if (thread && process)
        *process = (DWORD)getpid();
    errno = thread ? 0 : ERROR_INVALID_WINDOW_HANDLE;
    return thread;
}

/* GetDoubleClickTime: the box has no Windows mouse settings. It returns
   500 ms, the time SDL takes on every platform but Windows (SDL_mouse.c
   55-60), for the Profiles page's starter tiles, where the second click of
   a double click adds no second profile (ProfilesPage.xaml.cs 88-103). */
EXPORT DWORD GetDoubleClickTime(void)
{
    return 500;
}

/* GetKeyboardLayout: one layout for every thread, the one the box's user
   picks for the computer (winshim_keyboard_layout, below), the US one unless
   they do: 0x04090409, its language in both halves as Wine forms a handle
   from a locale (get_locale_kbd_layout, MAKELONG(lcid, lcid),
   dlls/win32u/input.c 1055-1073 at 2df1ee2). Wine
   reads the box's environment, LANG=C.UTF-8 and LANGUAGE=C under
   padforge-embedded.service, as the same language: "C" names no Windows
   locale, so the user locale falls back to English (United States)
   (unix_to_win_locale and init_locale, dlls/ntdll/unix/env.c 636-680 and
   795-816). The keys reach the computer as HID usages, which it reads through
   its own layout. Its callers:
   - The generic key picture and Map Key Lights test the language for 0x0409
     (KeyTargetPickerViewModel.cs 255-261, MapKeyLightsViewModel.cs 205-206).
     The picture draws the ANSI board's 104 keys, and a key press that names
     two usages picks the first, as PadForge does on US English Windows. With
     no layout they drew the ISO board's 105 and picked the last.
   - KbmHidKeyMap's legends and lookups (KbmHidKeyMap.cs 174-195, 408-451 and
     501-521), the key picture's and the preview's (KeyLightsView.cs 283 and
     779, KBMPreviewView.xaml.cs 369, MapKeyLightsDialog.xaml.cs 122,
     MapKeyLightsViewModel.cs 124) and DirectInputKeys' import
     (DirectInputKeys.cs 148-155) hand it to MapVirtualKeyExW.
   - The On-Screen Keyboard builds its layout from the foreground window's
     once it reads one (InputService.OnScreenKeyboard.cs 102-114,
     InputManager.OnScreenKeyboard.cs 838-840 at 87cb34a07). The box has no foreground
     window (GetForegroundWindow, above), so that is this thread's, and the
     keyboard's texts come from ToUnicodeEx (OskWindows.cs 43-86). */
EXPORT HANDLE GetKeyboardLayout(DWORD thread)
{
    (void)thread;
    return layout_handle(layout_picked());
}

/* GetKeyboardLayoutList: the user's layouts, which on the box are the one
   above. A count of 0 asks for the number alone. PadForge's recorder reads
   the list to tell which keys of an analog keyboard type a letter or a
   digit (ProblemRecorderHost.cs 743), and an empty list would leave them
   readable in a recording. */
EXPORT int GetKeyboardLayoutList(int count, HANDLE *list)
{
    if (count > 0 && list) list[0] = GetKeyboardLayout(0);
    return 1;
}

/* MapVirtualKeyExW: the layouts below ToUnicodeEx answer with their own keys
   and characters, and any other as the US layout, as Wine answers a layout it
   has no tables for
   (dlls/win32u/input.c 1210-1221 at Wine 11.15, which falls back to
   kbdus_tables, 397-407). The tables hold the facts of Microsoft's US layout
   (Windows-driver-samples 197ba21, input/layout/kbdus/kbdus.c 28-82, 84-129
   and 193-287): each scan code's virtual key as kbd.h names it for keyboard
   type 4 (kbdus.h 19, Wine's include/kbd.h), and the character each key
   types unshifted. A script wrote them out and checked Microsoft's lists
   against Wine's. Each map type answers as Wine's does:
   - MAPVK_VK_TO_VSC (0) and MAPVK_VK_TO_VSC_EX (4): Shift, Control and Alt
     look up their left keys, and the numpad digits and point the keys that
     share their scan codes (1225-1243). The first scan code whose key is the
     code answers, the plain ones first, then the E0 ones, then the E1 one
     (1245-1247). The plain form gives 0 for the E1 key and the low byte for
     the rest, and the extended form puts 0xE0 or 0xE1 in the high byte
     (1249-1254).
   - MAPVK_VSC_TO_VK (1) and MAPVK_VSC_TO_VK_EX (3): a code with 0xE0 or 0xE1
     in its high byte reads the E0 or E1 keys (1256-1262), and the plain form
     gives the generic Shift, Control and Alt (1264-1271).
   - MAPVK_VK_TO_CHAR (2): a letter's code is its upper case character, and
     any other key gives the character it types unshifted (1274-1278).
   KbmHidKeyMap reads a key's legend and scan code through it (KbmHidKeyMap.cs
   408-475), and DirectInputKeys a scan code's key (DirectInputKeys.cs
   144-154). Resolve then gives the usages of PadForge's US positions for
   every key it gave before, and VK_ABNT_C1 and VK_ABNT_C2, which gave none,
   now give JIS Ro and keypad comma, as the US layout does on Windows
   (KbmHidKeyMap.cs 182-214). */
static const uint8_t us_vsc_to_vk[0x80] = {
    0x00, 0x1B, 0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x30, 0xBD, 0xBB, 0x08, 0x09,
    0x51, 0x57, 0x45, 0x52, 0x54, 0x59, 0x55, 0x49, 0x4F, 0x50, 0xDB, 0xDD, 0x0D, 0xA2, 0x41, 0x53,
    0x44, 0x46, 0x47, 0x48, 0x4A, 0x4B, 0x4C, 0xBA, 0xDE, 0xC0, 0xA0, 0xDC, 0x5A, 0x58, 0x43, 0x56,
    0x42, 0x4E, 0x4D, 0xBC, 0xBE, 0xBF, 0xA1, 0x6A, 0xA4, 0x20, 0x14, 0x70, 0x71, 0x72, 0x73, 0x74,
    0x75, 0x76, 0x77, 0x78, 0x79, 0x90, 0x91, 0x24, 0x26, 0x21, 0x6D, 0x25, 0x0C, 0x27, 0x6B, 0x23,
    0x28, 0x22, 0x2D, 0x2E, 0x2C, 0x00, 0xE2, 0x7A, 0x7B, 0x0C, 0xEE, 0xF1, 0xEA, 0xF9, 0xF5, 0xF3,
    0x00, 0x00, 0xFB, 0x2F, 0x7C, 0x7D, 0x7E, 0x7F, 0x80, 0x81, 0x82, 0x83, 0x84, 0x85, 0x86, 0xED,
    0x00, 0xE9, 0x00, 0xC1, 0x00, 0x00, 0x87, 0x00, 0x00, 0x00, 0x00, 0xEB, 0x09, 0x00, 0xC2, 0x00
};

static const uint8_t us_vsc_to_vk_e0[0x80] = {
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0xB1, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xB0, 0x00, 0x00, 0x0D, 0xA3, 0x00, 0x00,
    0xAD, 0xB7, 0xB3, 0x00, 0xB2, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xAE, 0x00,
    0xAF, 0x00, 0xAC, 0x00, 0x00, 0x6F, 0x00, 0x2C, 0xA5, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x03, 0x24, 0x26, 0x21, 0x00, 0x25, 0x00, 0x27, 0x00, 0x23,
    0x28, 0x22, 0x2D, 0x2E, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x5B, 0x5C, 0x5D, 0x00, 0x5F,
    0x00, 0x00, 0x00, 0x00, 0x00, 0xAA, 0xAB, 0xA8, 0xA9, 0xA7, 0xA6, 0xB6, 0xB4, 0xB5, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00
};

static const uint8_t us_vk_to_char[0x100] = {
    0x00, 0x00, 0x00, 0x03, 0x00, 0x00, 0x00, 0x00, 0x08, 0x09, 0x00, 0x00, 0x00, 0x0D, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1B, 0x00, 0x00, 0x00, 0x00,
    0x20, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x30, 0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x61, 0x62, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6A, 0x6B, 0x6C, 0x6D, 0x6E, 0x6F,
    0x70, 0x71, 0x72, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7A, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x30, 0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x2A, 0x2B, 0x00, 0x2D, 0x2E, 0x2F,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x3B, 0x3D, 0x2C, 0x2D, 0x2E, 0x2F,
    0x60, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x5B, 0x5C, 0x5D, 0x27, 0x00,
    0x00, 0x00, 0x5C, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00
};

/* The key at index 0x000-0x2FF as Wine's vsc2vk holds them: plain scan codes,
   then 0x100 and up for E0, then 0x200 and up for E1, where Pause is the one
   key (kbdus.c 126-129). */
static uint8_t us_key_at(uint32_t index)
{
    if (index < 0x80) return us_vsc_to_vk[index];
    if (index >= 0x100 && index < 0x180) return us_vsc_to_vk_e0[index - 0x100];
    return index == 0x21D ? 0x13 : 0;
}

/* The same index on a layout. */
static uint8_t key_at(const struct layout *l, uint32_t index)
{
    uint8_t vk;
    return layout_scan(l, index, &vk) ? vk : us_key_at(index);
}

EXPORT DWORD MapVirtualKeyExW(DWORD code, DWORD type, HANDLE layout)
{
    const struct layout *l = layout_of(layout);
    switch (type)
    {
    case 0:
    case 4:
    {
        uint32_t index;
        switch (code)
        {
        case 0x10: code = 0xA0; break;
        case 0x11: code = 0xA2; break;
        case 0x12: code = 0xA4; break;
        case 0x60: code = 0x2D; break;
        case 0x61: code = 0x23; break;
        case 0x62: code = 0x28; break;
        case 0x63: code = 0x22; break;
        case 0x64: code = 0x25; break;
        case 0x65: code = 0x0C; break;
        case 0x66: code = 0x27; break;
        case 0x67: code = 0x24; break;
        case 0x68: code = 0x26; break;
        case 0x69: code = 0x21; break;
        case 0x6E: code = 0x2E; break;
        }
        for (index = 0; index < 0x300; index++)
            if (key_at(l, index) == code) break;
        if (index >= 0x300) index = 0;
        if (type == 0) return index >= 0x200 ? 0 : (index & 0xFF);
        return index >= 0x100 ? index + 0xDF00 : index;
    }
    case 1:
    case 3:
    {
        uint8_t vk;
        /* Windows takes an extended scan code with its E0 or E1 byte above
           the code and answers 0 for any other code over 0xFF. Wine takes
           the index form as well (input.c 1210-1221), which Windows 11
           under its US layout does not. */
        if ((code & 0xFF00) == 0xE000) code = 0x100 | (code & 0xFF);
        else if ((code & 0xFF00) == 0xE100) code = 0x200 | (code & 0xFF);
        else if (code > 0xFF) return 0;
        vk = key_at(l, code);
        if (type == 1)
        {
            if (vk == 0xA0 || vk == 0xA1) vk = 0x10;
            else if (vk == 0xA2 || vk == 0xA3) vk = 0x11;
            else if (vk == 0xA4 || vk == 0xA5) vk = 0x12;
        }
        return vk;
    }
    case 2:
        if (code >= 0x100) return 0;
        if (code >= 'A' && code <= 'Z') return code;
        return l ? layout_unshifted(l, code) : us_vk_to_char[code];
    default:
        return 0;
    }
}

/* MapVirtualKeyW: the calling thread's layout, as Wine's passes it
   (dlls/user32/input.c 262-265 at Wine 11.15), the picked one on the box
   (GetKeyboardLayout, above). An analog
   keyboard row asks it for each key's virtual key as it opens
   (AnalogKeyboardDevice.cs 293-297 and 525-530, declared at 592-593), with
   the key's PS/2 set 1 scan code and 0xE0 above an extended key
   (AnalogKeyCodes.cs 185-221), and its held-key check asks GetAsyncKeyState
   about that key (514-523). */
EXPORT DWORD MapVirtualKeyW(DWORD code, DWORD type)
{
    return MapVirtualKeyExW(code, type, GetKeyboardLayout(0));
}

/* ToUnicodeEx: the character a key types on the US layout, or on one of the
   layouts below (layout_types), under the Shift, Ctrl, Alt and Caps Lock
   the state holds, as Wine answers from its US tables (NtUserToUnicodeEx,
   kbd_tables_get_mod_num and kbd_tables_vkey_to_wchar, dlls/win32u/input.c
   479-491, 519-556 and 1384-1405 at 2df1ee2). The table holds the characters
   of Microsoft's US layout for each of its shift states, from kbdus.c's
   aVkToWch3, aVkToWch4, aVkToWch2 and aVkToWch1 in the order its
   aVkToWcharTable searches them, and its modifier bits are aVkToBits' Shift 1,
   Ctrl 2 and Alt 4 with modification numbers 0 to 3 (Windows-driver-samples
   197ba21, input/layout/kbdus/kbdus.c 140-166 and 193-293). The answers:
   - No state or no room: 0, with nothing written.
   - A release, 0x8000 in the scan code: an empty string and a count of 1, as
     Wine's.
   - Ctrl with Alt: none, since the US layout has no AltGr.
   - Escape without Ctrl: Escape's character.
   - Ctrl without Alt on a letter: its control character, 1 to 26.
   - Otherwise the column of the state's Shift and Ctrl, with Caps Lock
     turning Shift around on the letters (CAPLOK). Alt alone is past the
     layout's three modifier bits and gives none, as does a column the key
     lacks.
   A character comes back with a terminator after it where there is room, and
   the count 1. The On-Screen Keyboard reads each character key's four levels
   through it (OskWindows.cs 59-86). The flags change nothing, since the US
   layout has no accents. */
#define US_WCH_NONE 0xF000
struct us_key_chars
{
    uint8_t vk, caplok, states;
    WCHAR wch[4];
};

static const struct us_key_chars us_key_chars[] = {
    /* aVkToWch3: none, Shift, Ctrl */
    { 0xDB, 0, 3, { '[', '{', 0x1B } },
    { 0xDD, 0, 3, { ']', '}', 0x1D } },
    { 0xDC, 0, 3, { '\\', '|', 0x1C } },
    { 0xE2, 0, 3, { '\\', '|', 0x1C } },
    { 0x08, 0, 3, { 0x08, 0x08, 0x7F } },
    { 0x1B, 0, 3, { 0x1B, 0x1B, 0x1B } },
    { 0x0D, 0, 3, { 0x0D, 0x0D, 0x0A } },
    { 0x20, 0, 3, { ' ', ' ', ' ' } },
    { 0x03, 0, 3, { 0x03, 0x03, 0x03 } },
    /* aVkToWch4: none, Shift, Ctrl, Shift with Ctrl */
    { '2', 0, 4, { '2', '@', US_WCH_NONE, 0x00 } },
    { '6', 0, 4, { '6', '^', US_WCH_NONE, 0x1E } },
    { 0xBD, 0, 4, { '-', '_', US_WCH_NONE, 0x1F } },
    /* aVkToWch2: none, Shift */
    { 0xC0, 0, 2, { '`', '~' } },
    { '1', 0, 2, { '1', '!' } },
    { '3', 0, 2, { '3', '#' } },
    { '4', 0, 2, { '4', '$' } },
    { '5', 0, 2, { '5', '%' } },
    { '7', 0, 2, { '7', '&' } },
    { '8', 0, 2, { '8', '*' } },
    { '9', 0, 2, { '9', '(' } },
    { '0', 0, 2, { '0', ')' } },
    { 0xBB, 0, 2, { '=', '+' } },
    { 'Q', 1, 2, { 'q', 'Q' } },
    { 'W', 1, 2, { 'w', 'W' } },
    { 'E', 1, 2, { 'e', 'E' } },
    { 'R', 1, 2, { 'r', 'R' } },
    { 'T', 1, 2, { 't', 'T' } },
    { 'Y', 1, 2, { 'y', 'Y' } },
    { 'U', 1, 2, { 'u', 'U' } },
    { 'I', 1, 2, { 'i', 'I' } },
    { 'O', 1, 2, { 'o', 'O' } },
    { 'P', 1, 2, { 'p', 'P' } },
    { 'A', 1, 2, { 'a', 'A' } },
    { 'S', 1, 2, { 's', 'S' } },
    { 'D', 1, 2, { 'd', 'D' } },
    { 'F', 1, 2, { 'f', 'F' } },
    { 'G', 1, 2, { 'g', 'G' } },
    { 'H', 1, 2, { 'h', 'H' } },
    { 'J', 1, 2, { 'j', 'J' } },
    { 'K', 1, 2, { 'k', 'K' } },
    { 'L', 1, 2, { 'l', 'L' } },
    { 0xBA, 0, 2, { ';', ':' } },
    { 0xDE, 0, 2, { '\'', '"' } },
    { 'Z', 1, 2, { 'z', 'Z' } },
    { 'X', 1, 2, { 'x', 'X' } },
    { 'C', 1, 2, { 'c', 'C' } },
    { 'V', 1, 2, { 'v', 'V' } },
    { 'B', 1, 2, { 'b', 'B' } },
    { 'N', 1, 2, { 'n', 'N' } },
    { 'M', 1, 2, { 'm', 'M' } },
    { 0xBC, 0, 2, { ',', '<' } },
    { 0xBE, 0, 2, { '.', '>' } },
    { 0xBF, 0, 2, { '/', '?' } },
    { 0x6E, 0, 2, { '.', '.' } },
    { 0x09, 0, 2, { 0x09, 0x09 } },
    { 0x6B, 0, 2, { '+', '+' } },
    { 0x6F, 0, 2, { '/', '/' } },
    { 0x6A, 0, 2, { '*', '*' } },
    { 0x6D, 0, 2, { '-', '-' } },
    /* aVkToWch1: none */
    { 0x60, 0, 1, { '0' } },
    { 0x61, 0, 1, { '1' } },
    { 0x62, 0, 1, { '2' } },
    { 0x63, 0, 1, { '3' } },
    { 0x64, 0, 1, { '4' } },
    { 0x65, 0, 1, { '5' } },
    { 0x66, 0, 1, { '6' } },
    { 0x67, 0, 1, { '7' } },
    { 0x68, 0, 1, { '8' } },
    { 0x69, 0, 1, { '9' } }
};

static WCHAR us_char_of(DWORD vk, const uint8_t *state)
{
    int alt = state[0x12] & 0x80, ctrl = state[0x11] & 0x80, caps = state[0x14] & 1;
    unsigned bits = 0, mod, caps_mod;
    size_t i;

    if (ctrl && alt) return US_WCH_NONE;
    if (!ctrl && vk == 0x1B) return 0x1B;
    if (ctrl && vk >= 'A' && vk <= 'Z') return (WCHAR)(vk - 'A' + 1);
    if (state[0x10] & 0x80) bits |= 1;
    if (ctrl) bits |= 2;
    if (alt) bits |= 4;
    if (bits > 3) return US_WCH_NONE;
    mod = bits;
    caps_mod = caps ? (bits ^ 1) : mod;
    for (i = 0; i < sizeof(us_key_chars) / sizeof(us_key_chars[0]); i++)
    {
        const struct us_key_chars *row = &us_key_chars[i];
        if (row->vk != vk) continue;
        if (row->states <= mod) return US_WCH_NONE;
        if (row->caplok && row->states > caps_mod) return row->wch[caps_mod];
        return row->wch[mod];
    }
    return US_WCH_NONE;
}

EXPORT int ToUnicodeEx(DWORD vk, DWORD scan, const uint8_t *state, WCHAR *buf, int size, DWORD flags, HANDLE layout)
{
    const struct layout *l = layout_of(layout);
    WCHAR ch;

    if (state == NULL || buf == NULL || size <= 0) return 0;
    if (l && !(scan & 0x8000)) return layout_types(l, vk, state, buf, size, flags);
    ch = (scan & 0x8000) ? 0 : us_char_of(vk, state);
    buf[0] = ch;
    if (size > 1) buf[1] = 0;
    if (ch != US_WCH_NONE) return 1;
    buf[0] = 0;
    return 0;
}

/* The keyboard layouts beside the US one. A computer reads a USB keyboard's
   keys through the layout it is set to, and PadForge asks Windows for that
   layout. The box cannot see it, so its user picks it (winshim_keyboard_layout)
   and the four calls above answer as Windows does with that layout. With the
   US layout picked, the default, layout_picked returns NULL and every call
   answers from the US tables.

   keylayouts.py reads the tables from Windows' own layout files, and
   keylayouts.py --check compares them with the ones here. Each layout holds
   what it changes in the US one:
   - scans: a plain scan code and its virtual key, up to 0xFFFF.
   - keys: the characters of a virtual key alone, with Shift, with AltGr and
     with both. NK is none and TX one of texts, a key's two characters. dead
     has a bit for each of the four that is an accent for the next key. caps
     holds kbd.h's bits (Windows SDK, um/kbd.h): with Caps Lock on, CAPLOK (1)
     turns Shift around, CAPLOKALTGR (4) does so under AltGr, and SGCAPS (2)
     takes the first two characters from the row that follows, marked 0xFF.
   - dead: an accent, then each letter it changes with what they make. */
struct layout_key
{
    uint8_t vk, caps, dead;
    WCHAR wch[4];
};

struct layout_dead
{
    WCHAR accent;
    const WCHAR *pairs;
};

struct layout_text
{
    uint8_t vk, level;
    const WCHAR *text;
};

struct layout
{
    uint32_t handle;
    const uint16_t (*scans)[2];
    const struct layout_key *keys;
    const struct layout_dead *dead;
    const struct layout_text *texts;
};

#define NK US_WCH_NONE
#define TX 0xF002

static const uint16_t no_scans[][2] = { { 0xFFFF, 0 } };
static const struct layout_key no_keys[] = { { 0 } };
static const struct layout_dead no_dead[] = { { 0 } };
static const struct layout_text no_texts[] = { { 0 } };

/* Made by keylayouts.py, from here to the end of layouts. */
static const uint16_t layout_al_scans[][2] = {
    { 0x15, 0x5A }, { 0x2C, 0x59 }, { 0xFFFF, 0 }
};
static const struct layout_key layout_al_keys[] = {
    { 0x30, 0, 4, { '0', ')', 0x2DD, NK } }, { 0x31, 0, 0, { '1', '!', '~', NK } },
    { 0x32, 0, 4, { '2', '"', 0x2C7, NK } }, { 0x33, 0, 4, { '3', '#', '^', NK } },
    { 0x34, 0, 4, { '4', '$', 0x2D8, NK } }, { 0x35, 0, 4, { '5', '%', 0xB0, NK } },
    { 0x36, 0, 4, { '6', '^', 0x2DB, NK } }, { 0x37, 0, 0, { '7', '&', '`', NK } },
    { 0x38, 0, 4, { '8', '*', 0x2D9, NK } }, { 0x39, 0, 4, { '9', '(', 0xB4, NK } },
    { 0x42, 1, 0, { 'b', 'B', '{', NK } }, { 0x44, 1, 0, { 'd', 'D', 0x110, NK } },
    { 0x46, 1, 0, { 'f', 'F', '[', NK } }, { 0x47, 1, 0, { 'g', 'G', ']', NK } },
    { 0x4B, 1, 0, { 'k', 'K', 0x142, NK } }, { 0x4C, 1, 0, { 'l', 'L', 0x141, NK } },
    { 0x4D, 1, 0, { 'm', 'M', 0xA7, NK } }, { 0x4E, 1, 0, { 'n', 'N', '}', NK } },
    { 0x51, 1, 0, { 'q', 'Q', '\\', NK } }, { 0x53, 1, 0, { 's', 'S', 0x111, NK } },
    { 0x56, 1, 0, { 'v', 'V', '@', NK } }, { 0x57, 1, 0, { 'w', 'W', '|', NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 1, 0, { 0xEB, 0xCB, '$', NK } },
    { 0xBB, 0, 4, { '=', '+', 0xB8, NK } }, { 0xBC, 0, 0, { ',', ';', '<', NK } },
    { 0xBD, 0, 4, { '-', '_', 0xA8, NK } }, { 0xBE, 0, 0, { '.', ':', '>', NK } },
    { 0xC0, 0, 0, { '\\', '|', NK, NK } }, { 0xDB, 1, 0, { 0xE7, 0xC7, 0xF7, NK } },
    { 0xDC, 0, 0, { ']', '}', 0xA4, NK } }, { 0xDD, 0, 0, { '@', '\'', 0xD7, NK } },
    { 0xDE, 0, 0, { '[', '{', 0xDF, NK } }, { 0xE2, 0, 0, { '<', '>', NK, NK } }, { 0 }
};
static const struct layout_dead layout_al_dead[] = {
    { '^', u"a\u00E2A\u00C2i\u00EEI\u00CEo\u00F4O\u00D4 ^" },
    { 0xA8, u"a\u00E4A\u00C4e\u00EBE\u00CBo\u00F6O\u00D6u\u00FCU\u00DC \u00A8" }, { 0xB0, u"u\u016FU\u016E \u00B0" },
    { 0xB4, u"a\u00E1A\u00C1s\u015BS\u015Ac\u0107C\u0106e\u00E9E\u00C9r\u0155R\u0154i\u00EDI\u00CDo\u00F3O\u00D3u\u00FAU\u00DAy\u00FDY\u00DDl\u013AL\u0139n\u0144N\u0143z\u017AZ\u0179 \u00B4" },
    { 0xB8, u"c\u00E7C\u00C7s\u015FS\u015Et\u0163T\u0162 \u00B8" },
    { 0x2C7, u"c\u010DC\u010Cd\u010FD\u010Ee\u011BE\u011Ar\u0159R\u0158l\u013EL\u013Dn\u0148N\u0147s\u0161S\u0160t\u0165T\u0164z\u017EZ\u017D \u02C7" },
    { 0x2D8, u"a\u0103A\u0102 \u02D8" }, { 0x2D9, u"z\u017CZ\u017B \u02D9" },
    { 0x2DB, u"a\u0105A\u0104e\u0119E\u0118 \u02DB" }, { 0x2DD, u"o\u0151O\u0150u\u0171U\u0170 \u02DD" }, { 0 }
};
static const struct layout_key layout_a1_keys[] = {
    { 0x30, 0, 0, { '0', '(', NK, NK } }, { 0x39, 0, 0, { '9', ')', NK, NK } },
    { 0x41, 0, 0, { 0x634, 0x650, NK, NK } }, { 0x42, 0, 0, { TX, TX, NK, NK } },
    { 0x43, 0, 0, { 0x624, '}', NK, NK } }, { 0x44, 0, 0, { 0x64A, ']', NK, NK } },
    { 0x45, 0, 0, { 0x62B, 0x64F, NK, NK } }, { 0x46, 0, 0, { 0x628, '[', NK, NK } },
    { 0x47, 0, 0, { 0x644, TX, NK, NK } }, { 0x48, 0, 0, { 0x627, 0x623, NK, NK } },
    { 0x49, 0, 0, { 0x647, 0xF7, NK, NK } }, { 0x4A, 0, 0, { 0x62A, 0x640, NK, NK } },
    { 0x4B, 0, 0, { 0x646, 0x60C, NK, NK } }, { 0x4C, 0, 0, { 0x645, '/', NK, NK } },
    { 0x4D, 0, 0, { 0x629, 0x2019, NK, NK } }, { 0x4E, 0, 0, { 0x649, 0x622, NK, NK } },
    { 0x4F, 0, 0, { 0x62E, 0xD7, NK, NK } }, { 0x50, 0, 0, { 0x62D, 0x61B, NK, NK } },
    { 0x51, 0, 0, { 0x636, 0x64E, NK, NK } }, { 0x52, 0, 0, { 0x642, 0x64C, NK, NK } },
    { 0x53, 0, 0, { 0x633, 0x64D, 0x20C1, NK } }, { 0x54, 0, 0, { 0x641, TX, NK, NK } },
    { 0x55, 0, 0, { 0x639, 0x2018, NK, NK } }, { 0x56, 0, 0, { 0x631, '{', NK, NK } },
    { 0x57, 0, 0, { 0x635, 0x64B, NK, NK } }, { 0x58, 0, 0, { 0x621, 0x652, NK, NK } },
    { 0x59, 0, 0, { 0x63A, 0x625, NK, NK } }, { 0x5A, 0, 0, { 0x626, '~', NK, NK } },
    { 0xBA, 0, 0, { 0x643, ':', NK, NK } }, { 0xBC, 0, 0, { 0x648, ',', NK, NK } },
    { 0xBE, 0, 0, { 0x632, '.', NK, NK } }, { 0xBF, 0, 0, { 0x638, 0x61F, NK, NK } },
    { 0xC0, 0, 0, { 0x630, 0x651, NK, NK } }, { 0xDB, 0, 0, { 0x62C, '<', NK, NK } },
    { 0xDD, 0, 0, { 0x62F, '>', NK, NK } }, { 0xDE, 0, 0, { 0x637, '"', NK, NK } }, { 0 }
};
static const struct layout_text layout_a1_texts[] = {
    { 0x42, 0, u"\u0644\u0627" }, { 0x42, 1, u"\u0644\u0622" }, { 0x47, 1, u"\u0644\u0623" },
    { 0x54, 1, u"\u0644\u0625" }, { 0 }
};
static const struct layout_key layout_a2_keys[] = {
    { 0x30, 0, 0, { '0', '(', NK, NK } }, { 0x34, 0, 0, { '4', '$', 0xA4, 0xA4 } },
    { 0x39, 0, 0, { '9', ')', NK, NK } }, { 0x41, 0, 0, { 0x634, '\\', NK, NK } }, { 0x42, 0, 0, { TX, TX, NK, NK } },
    { 0x43, 0, 0, { 0x624, 0x650, TX, TX } }, { 0x44, 0, 0, { 0x64A, ']', NK, NK } },
    { 0x45, 0, 0, { 0x62B, 0x64F, TX, TX } }, { 0x46, 0, 0, { 0x628, '[', NK, NK } },
    { 0x47, 0, 0, { 0x644, TX, NK, NK } }, { 0x48, 0, 0, { 0x627, 0x623, NK, NK } },
    { 0x49, 0, 0, { 0x647, 0xF7, NK, NK } }, { 0x4A, 0, 0, { 0x62A, 0x640, NK, NK } },
    { 0x4B, 0, 0, { 0x646, 0x60C, NK, NK } }, { 0x4C, 0, 0, { 0x645, '/', NK, NK } },
    { 0x4D, 0, 0, { 0x629, 0x2019, NK, NK } }, { 0x4E, 0, 0, { 0x649, 0x622, NK, NK } },
    { 0x4F, 0, 0, { 0x62E, 0xD7, NK, NK } }, { 0x50, 0, 0, { 0x62D, 0x61B, NK, NK } },
    { 0x51, 0, 0, { 0x636, 0x64E, TX, TX } }, { 0x52, 0, 0, { 0x642, 0x64C, TX, TX } },
    { 0x53, 0, 0, { 0x633, 0x00, 0x20C1, 0x20C1 } }, { 0x54, 0, 0, { 0x641, TX, NK, NK } },
    { 0x55, 0, 0, { 0x639, 0x2018, NK, NK } }, { 0x56, 0, 0, { 0x631, 0x64D, TX, TX } },
    { 0x57, 0, 0, { 0x635, 0x64B, TX, TX } }, { 0x58, 0, 0, { 0x621, 0x652, NK, NK } },
    { 0x59, 0, 0, { 0x63A, 0x625, NK, NK } }, { 0x5A, 0, 0, { 0x626, '~', NK, NK } },
    { 0xBA, 0, 0, { 0x643, ':', NK, NK } }, { 0xBC, 0, 0, { 0x648, ',', NK, NK } },
    { 0xBE, 0, 0, { 0x632, '.', NK, NK } }, { 0xBF, 0, 0, { 0x638, 0x61F, NK, NK } },
    { 0xC0, 0, 0, { '>', '<', NK, NK } }, { 0xDB, 0, 0, { 0x62C, '}', NK, NK } },
    { 0xDC, 0, 0, { 0x630, 0x651, NK, NK } }, { 0xDD, 0, 0, { 0x62F, '{', NK, NK } },
    { 0xDE, 0, 0, { 0x637, '"', NK, NK } }, { 0xE2, 0, 0, { 0x640, '|', NK, NK } }, { 0 }
};
static const struct layout_text layout_a2_texts[] = {
    { 0x42, 0, u"\u0644\u0627" }, { 0x42, 1, u"\u0644\u0622" }, { 0x43, 2, u"\u0651\u0650" },
    { 0x43, 3, u"\u0651\u0650" }, { 0x45, 2, u"\u0651\u064F" }, { 0x45, 3, u"\u0651\u064F" },
    { 0x47, 1, u"\u0644\u0623" }, { 0x51, 2, u"\u0651\u064E" }, { 0x51, 3, u"\u0651\u064E" },
    { 0x52, 2, u"\u0651\u064C" }, { 0x52, 3, u"\u0651\u064C" }, { 0x54, 1, u"\u0644\u0625" },
    { 0x56, 2, u"\u0651\u064D" }, { 0x56, 3, u"\u0651\u064D" }, { 0x57, 2, u"\u0651\u064B" },
    { 0x57, 3, u"\u0651\u064B" }, { 0 }
};
static const struct layout_key layout_a3_keys[] = {
    { 0x30, 0, 0, { 0xE0, '0', NK, NK } }, { 0x31, 0, 0, { '&', '1', NK, NK } },
    { 0x32, 0, 0, { 0xE9, '2', NK, NK } }, { 0x33, 0, 0, { '"', '3', NK, NK } },
    { 0x34, 0, 0, { '\'', '4', 0xA4, 0xA4 } }, { 0x35, 0, 0, { '(', '5', NK, NK } },
    { 0x36, 0, 0, { '-', '6', NK, NK } }, { 0x37, 0, 0, { 0xE8, '7', NK, NK } }, { 0x38, 0, 0, { '_', '8', NK, NK } },
    { 0x39, 0, 0, { 0xE7, '9', NK, NK } }, { 0x41, 0, 0, { 0x634, '\\', NK, NK } },
    { 0x42, 0, 0, { TX, TX, NK, NK } }, { 0x43, 0, 0, { 0x624, 0x650, TX, TX } },
    { 0x44, 0, 0, { 0x64A, ']', NK, NK } }, { 0x45, 0, 0, { 0x62B, 0x64F, TX, TX } },
    { 0x46, 0, 0, { 0x628, '[', NK, NK } }, { 0x47, 0, 0, { 0x644, TX, NK, NK } },
    { 0x48, 0, 0, { 0x627, 0x623, NK, NK } }, { 0x49, 0, 0, { 0x647, 0xF7, NK, NK } },
    { 0x4A, 0, 0, { 0x62A, 0x640, NK, NK } }, { 0x4B, 0, 0, { 0x646, 0x60C, NK, NK } },
    { 0x4C, 0, 0, { 0x645, '/', NK, NK } }, { 0x4D, 0, 0, { 0x629, 0x2019, NK, NK } },
    { 0x4E, 0, 0, { 0x649, 0x622, NK, NK } }, { 0x4F, 0, 0, { 0x62E, 0xD7, NK, NK } },
    { 0x50, 0, 0, { 0x62D, 0x61B, NK, NK } }, { 0x51, 0, 0, { 0x636, 0x64E, TX, TX } },
    { 0x52, 0, 0, { 0x642, 0x64C, TX, TX } }, { 0x53, 0, 0, { 0x633, 0x00, 0x20C1, 0x20C1 } },
    { 0x54, 0, 0, { 0x641, TX, NK, NK } }, { 0x55, 0, 0, { 0x639, 0x2018, NK, NK } },
    { 0x56, 0, 0, { 0x631, 0x64D, TX, TX } }, { 0x57, 0, 0, { 0x635, 0x64B, TX, TX } },
    { 0x58, 0, 0, { 0x621, 0x652, NK, NK } }, { 0x59, 0, 0, { 0x63A, 0x625, NK, NK } },
    { 0x5A, 0, 0, { 0x626, '~', NK, NK } }, { 0xBA, 0, 0, { 0x643, ':', NK, NK } },
    { 0xBC, 0, 0, { 0x648, ',', NK, NK } }, { 0xBD, 0, 0, { ')', 0xB0, NK, NK } },
    { 0xBE, 0, 0, { 0x632, '.', NK, NK } }, { 0xBF, 0, 0, { 0x638, 0x61F, NK, NK } },
    { 0xC0, 0, 0, { '>', '<', NK, NK } }, { 0xDB, 0, 0, { 0x62C, '}', NK, NK } },
    { 0xDC, 0, 0, { 0x630, 0x651, NK, NK } }, { 0xDD, 0, 0, { 0x62F, '{', NK, NK } },
    { 0xDE, 0, 0, { 0x637, '"', NK, NK } }, { 0 }
};
static const struct layout_key layout_blr_keys[] = {
    { 0x32, 0, 0, { '2', '"', NK, NK } }, { 0x33, 0, 0, { '3', 0x2116, NK, NK } },
    { 0x34, 0, 0, { '4', ';', NK, NK } }, { 0x36, 0, 0, { '6', ':', NK, NK } }, { 0x37, 0, 0, { '7', '?', NK, NK } },
    { 0x41, 1, 0, { 0x444, 0x424, NK, NK } }, { 0x42, 1, 0, { 0x456, 0x406, NK, NK } },
    { 0x43, 1, 0, { 0x441, 0x421, NK, NK } }, { 0x44, 1, 0, { 0x432, 0x412, NK, NK } },
    { 0x45, 1, 0, { 0x443, 0x423, NK, NK } }, { 0x46, 1, 0, { 0x430, 0x410, NK, NK } },
    { 0x47, 1, 0, { 0x43F, 0x41F, NK, NK } }, { 0x48, 1, 0, { 0x440, 0x420, NK, NK } },
    { 0x49, 1, 0, { 0x448, 0x428, NK, NK } }, { 0x4A, 1, 0, { 0x43E, 0x41E, NK, NK } },
    { 0x4B, 1, 0, { 0x43B, 0x41B, NK, NK } }, { 0x4C, 1, 0, { 0x434, 0x414, NK, NK } },
    { 0x4D, 1, 0, { 0x44C, 0x42C, NK, NK } }, { 0x4E, 1, 0, { 0x442, 0x422, NK, NK } },
    { 0x4F, 1, 0, { 0x45E, 0x40E, NK, NK } }, { 0x50, 1, 0, { 0x437, 0x417, NK, NK } },
    { 0x51, 1, 0, { 0x439, 0x419, NK, NK } }, { 0x52, 1, 0, { 0x43A, 0x41A, NK, NK } },
    { 0x53, 1, 0, { 0x44B, 0x42B, NK, NK } }, { 0x54, 1, 0, { 0x435, 0x415, NK, NK } },
    { 0x55, 1, 0, { 0x433, 0x413, NK, NK } }, { 0x56, 1, 0, { 0x43C, 0x41C, NK, NK } },
    { 0x57, 1, 0, { 0x446, 0x426, NK, NK } }, { 0x58, 1, 0, { 0x447, 0x427, NK, NK } },
    { 0x59, 1, 0, { 0x43D, 0x41D, NK, NK } }, { 0x5A, 1, 0, { 0x44F, 0x42F, NK, NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 1, 0, { 0x436, 0x416, NK, NK } },
    { 0xBC, 1, 0, { 0x431, 0x411, NK, NK } }, { 0xBE, 1, 0, { 0x44E, 0x42E, NK, NK } },
    { 0xBF, 0, 0, { '.', ',', NK, NK } }, { 0xC0, 1, 0, { 0x451, 0x401, NK, NK } },
    { 0xDB, 1, 0, { 0x445, 0x425, NK, NK } }, { 0xDC, 0, 0, { '\\', '/', NK, NK } },
    { 0xDD, 1, 0, { '\'', '\'', NK, NK } }, { 0xDE, 1, 0, { 0x44D, 0x42D, NK, NK } },
    { 0xE2, 0, 0, { '\\', '/', NK, NK } }, { 0 }
};
static const uint16_t layout_bene_scans[][2] = {
    { 0x0C, 0xDB }, { 0x0D, 0xBD }, { 0x10, 0x41 }, { 0x11, 0x5A }, { 0x1A, 0xDD }, { 0x1B, 0xBA }, { 0x1E, 0x51 },
    { 0x27, 0x4D }, { 0x28, 0xC0 }, { 0x29, 0xDE }, { 0x2C, 0x57 }, { 0x32, 0xBC }, { 0x33, 0xBE }, { 0x34, 0xBF },
    { 0x35, 0xBB }, { 0xFFFF, 0 }
};
static const struct layout_key layout_bene_keys[] = {
    { 0x30, 1, 0, { 0xE0, '0', '}', NK } }, { 0x31, 1, 0, { '&', '1', '|', NK } },
    { 0x32, 1, 0, { 0xE9, '2', '@', NK } }, { 0x33, 1, 0, { '"', '3', '#', NK } },
    { 0x34, 1, 0, { '\'', '4', '{', NK } }, { 0x35, 1, 0, { '(', '5', '[', NK } },
    { 0x36, 1, 0, { 0xA7, '6', '^', NK } }, { 0x37, 1, 0, { 0xE8, '7', NK, NK } },
    { 0x38, 1, 0, { '!', '8', NK, NK } }, { 0x39, 1, 0, { 0xE7, '9', '{', NK } },
    { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } }, { 0x6E, 0, 0, { ',', ',', NK, NK } },
    { 0xBA, 1, 0, { '$', '*', ']', NK } }, { 0xBB, 1, 12, { '=', '+', '~', '~' } },
    { 0xBC, 1, 0, { ',', '?', NK, NK } }, { 0xBD, 1, 0, { '-', '_', NK, NK } }, { 0xBE, 1, 0, { ';', '.', NK, NK } },
    { 0xBF, 1, 0, { ':', '/', NK, NK } }, { 0xC0, 1, 12, { 0xF9, '%', 0xB4, 0xB4 } },
    { 0xDB, 1, 0, { ')', 0xB0, NK, NK } }, { 0xDC, 1, 12, { 0xB5, 0xA3, '`', '`' } },
    { 0xDD, 1, 3, { '^', 0xA8, '[', NK } }, { 0xDE, 0, 0, { 0xB2, 0xB3, NK, NK } },
    { 0xE2, 0, 0, { '<', '>', '\\', NK } }, { 0 }
};
static const struct layout_dead layout_bene_dead[] = {
    { '^', u"a\u00E2e\u00EAi\u00EEo\u00F4u\u00FBA\u00C2E\u00CAI\u00CEO\u00D4U\u00DB ^" },
    { '`', u"a\u00E0e\u00E8i\u00ECo\u00F2u\u00F9A\u00C0E\u00C8I\u00CCO\u00D2U\u00D9 `" },
    { '~', u"a\u00E3o\u00F5n\u00F1A\u00C3O\u00D5N\u00D1 ~" },
    { 0xA8, u"a\u00E4e\u00EBi\u00EFo\u00F6u\u00FCy\u00FFA\u00C4E\u00CBI\u00CFO\u00D6U\u00DC \u00A8" },
    { 0xB4, u"a\u00E1e\u00E9i\u00EDo\u00F3u\u00FAy\u00FDA\u00C1E\u00C9I\u00CDO\u00D3U\u00DAY\u00DD \u00B4" }, { 0 }
};
static const struct layout_key layout_be_keys[] = {
    { 0x30, 1, 0, { 0xE0, '0', '}', NK } }, { 0x31, 1, 0, { '&', '1', '|', NK } },
    { 0x32, 1, 0, { 0xE9, '2', '@', NK } }, { 0x33, 1, 0, { '"', '3', '#', NK } },
    { 0x34, 1, 0, { '\'', '4', '{', NK } }, { 0x35, 1, 0, { '(', '5', '[', NK } },
    { 0x36, 1, 0, { 0xA7, '6', '^', NK } }, { 0x37, 1, 0, { 0xE8, '7', NK, NK } },
    { 0x38, 1, 0, { '!', '8', NK, NK } }, { 0x39, 1, 0, { 0xE7, '9', '{', NK } },
    { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } }, { 0xBA, 1, 0, { '$', '*', ']', NK } },
    { 0xBB, 1, 12, { '=', '+', '~', '~' } }, { 0xBC, 1, 0, { ',', '?', NK, NK } },
    { 0xBD, 1, 0, { '-', '_', NK, NK } }, { 0xBE, 1, 0, { ';', '.', NK, NK } }, { 0xBF, 1, 0, { ':', '/', NK, NK } },
    { 0xC0, 1, 12, { 0xF9, '%', 0xB4, 0xB4 } }, { 0xDB, 1, 0, { ')', 0xB0, NK, NK } },
    { 0xDC, 1, 12, { 0xB5, 0xA3, '`', '`' } }, { 0xDD, 1, 3, { '^', 0xA8, '[', NK } },
    { 0xDE, 0, 0, { 0xB2, 0xB3, NK, NK } }, { 0xE2, 0, 0, { '<', '>', '\\', NK } }, { 0 }
};
static const uint16_t layout_bulg_scans[][2] = {
    { 0x0D, 0xBE }, { 0x10, 0xBC }, { 0x33, 0xDF }, { 0x34, 0x51 }, { 0xFFFF, 0 }
};
static const struct layout_key layout_bulg_keys[] = {
    { 0x30, 0, 0, { '0', 0x2116, NK, NK } }, { 0x32, 0, 0, { '2', '?', NK, NK } },
    { 0x33, 0, 0, { '3', '+', NK, NK } }, { 0x34, 0, 0, { '4', '"', NK, NK } }, { 0x36, 0, 0, { '6', '=', NK, NK } },
    { 0x37, 0, 0, { '7', ':', NK, NK } }, { 0x38, 0, 0, { '8', '/', NK, NK } },
    { 0x39, 0, 0, { '9', 0x2013, NK, NK } }, { 0x41, 2, 0, { 0x44C, 0x45D, NK, NK } },
    { 0xFF, 0, 0, { 0x42C, 0x40D, NK, NK } }, { 0x42, 1, 0, { 0x444, 0x424, NK, NK } },
    { 0x43, 1, 0, { 0x44A, 0x42A, NK, NK } }, { 0x44, 1, 0, { 0x430, 0x410, NK, NK } },
    { 0x45, 1, 0, { 0x435, 0x415, NK, NK } }, { 0x46, 1, 0, { 0x43E, 0x41E, NK, NK } },
    { 0x47, 1, 0, { 0x436, 0x416, NK, NK } }, { 0x48, 1, 0, { 0x433, 0x413, NK, NK } },
    { 0x49, 1, 0, { 0x441, 0x421, NK, NK } }, { 0x4A, 1, 0, { 0x442, 0x422, NK, NK } },
    { 0x4B, 1, 0, { 0x43D, 0x41D, NK, NK } }, { 0x4C, 1, 0, { 0x432, 0x412, NK, NK } },
    { 0x4D, 1, 0, { 0x43F, 0x41F, NK, NK } }, { 0x4E, 1, 0, { 0x445, 0x425, NK, NK } },
    { 0x4F, 1, 0, { 0x434, 0x414, NK, NK } }, { 0x50, 1, 0, { 0x437, 0x417, NK, NK } },
    { 0x51, 1, 0, { 0x43B, 0x41B, NK, NK } }, { 0x52, 1, 0, { 0x438, 0x418, NK, NK } },
    { 0x53, 1, 0, { 0x44F, 0x42F, NK, NK } }, { 0x54, 1, 0, { 0x448, 0x428, NK, NK } },
    { 0x55, 1, 0, { 0x43A, 0x41A, NK, NK } }, { 0x56, 1, 0, { 0x44D, 0x42D, NK, NK } },
    { 0x57, 1, 0, { 0x443, 0x423, NK, NK } }, { 0x58, 1, 0, { 0x439, 0x419, NK, NK } },
    { 0x59, 1, 0, { 0x449, 0x429, NK, NK } }, { 0x5A, 1, 0, { 0x44E, 0x42E, NK, NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 1, 0, { 0x43C, 0x41C, NK, NK } },
    { 0xBB, 0, 0, { NK, NK, NK, NK } }, { 0xBC, 2, 0, { ',', 0x44B, NK, NK } },
    { 0xFF, 0, 0, { ',', 0x42B, NK, NK } }, { 0xBD, 0, 0, { '-', '$', NK, NK } },
    { 0xBE, 0, 0, { '.', 0x20AC, NK, NK } }, { 0xBF, 1, 0, { 0x431, 0x411, NK, NK } },
    { 0xC0, 0, 0, { '(', ')', NK, NK } }, { 0xDB, 1, 0, { 0x446, 0x426, NK, NK } },
    { 0xDC, 0, 0, { 0x201E, 0x201C, NK, NK } }, { 0xDD, 0, 0, { ';', 0xA7, NK, NK } },
    { 0xDE, 1, 0, { 0x447, 0x427, NK, NK } }, { 0xDF, 1, 0, { 0x440, 0x420, NK, NK } },
    { 0xE2, 1, 0, { 0x45D, 0x40D, NK, NK } }, { 0 }
};
static const struct layout_key layout_bgph1_keys[] = {
    { 0x33, 0, 0, { '3', 0x2116, NK, NK } }, { 0x36, 0, 0, { '6', 0x20AC, NK, NK } },
    { 0x37, 0, 0, { '7', 0xA7, NK, NK } }, { 0x41, 1, 0, { 0x430, 0x410, NK, NK } },
    { 0x42, 1, 0, { 0x431, 0x411, NK, NK } }, { 0x43, 1, 0, { 0x446, 0x426, NK, NK } },
    { 0x44, 1, 0, { 0x434, 0x414, NK, NK } }, { 0x45, 1, 0, { 0x435, 0x415, NK, NK } },
    { 0x46, 1, 0, { 0x444, 0x424, NK, NK } }, { 0x47, 1, 0, { 0x433, 0x413, NK, NK } },
    { 0x48, 1, 0, { 0x445, 0x425, NK, NK } }, { 0x49, 1, 0, { 0x438, 0x418, NK, NK } },
    { 0x4A, 1, 0, { 0x439, 0x419, NK, NK } }, { 0x4B, 1, 0, { 0x43A, 0x41A, NK, NK } },
    { 0x4C, 1, 0, { 0x43B, 0x41B, NK, NK } }, { 0x4D, 1, 0, { 0x43C, 0x41C, NK, NK } },
    { 0x4E, 1, 0, { 0x43D, 0x41D, NK, NK } }, { 0x4F, 1, 0, { 0x43E, 0x41E, NK, NK } },
    { 0x50, 1, 0, { 0x43F, 0x41F, NK, NK } }, { 0x51, 1, 0, { 0x44F, 0x42F, NK, NK } },
    { 0x52, 1, 0, { 0x440, 0x420, NK, NK } }, { 0x53, 1, 0, { 0x441, 0x421, NK, NK } },
    { 0x54, 1, 0, { 0x442, 0x422, NK, NK } }, { 0x55, 1, 0, { 0x443, 0x423, NK, NK } },
    { 0x56, 1, 0, { 0x436, 0x416, NK, NK } }, { 0x57, 1, 0, { 0x432, 0x412, NK, NK } },
    { 0x58, 2, 0, { 0x44C, 0x45D, NK, NK } }, { 0xFF, 0, 0, { 0x42C, 0x40D, NK, NK } },
    { 0x59, 1, 0, { 0x44A, 0x42A, NK, NK } }, { 0x5A, 1, 0, { 0x437, 0x417, NK, NK } },
    { 0x6E, 0, 0, { ',', '.', NK, NK } }, { 0xC0, 1, 0, { 0x447, 0x427, NK, NK } },
    { 0xDB, 1, 0, { 0x448, 0x428, NK, 0x42B } }, { 0xDC, 1, 0, { 0x44E, 0x42E, NK, NK } },
    { 0xDD, 1, 0, { 0x449, 0x429, NK, 0x42D } }, { 0xE2, 1, 0, { 0x44E, 0x42E, NK, NK } }, { 0 }
};
static const uint16_t layout_bgph_scans[][2] = {
    { 0x0C, 0xBF }, { 0x35, 0xBD }, { 0xFFFF, 0 }
};
static const struct layout_key layout_bgph_keys[] = {
    { 0x33, 0, 0, { '3', 0x2116, NK, NK } }, { 0x36, 0, 0, { '6', 0x20AC, NK, NK } },
    { 0x37, 0, 0, { '7', 0xA7, NK, NK } }, { 0x41, 1, 0, { 0x430, 0x410, NK, NK } },
    { 0x42, 1, 0, { 0x431, 0x411, NK, NK } }, { 0x43, 1, 0, { 0x446, 0x426, NK, NK } },
    { 0x44, 1, 0, { 0x434, 0x414, NK, NK } }, { 0x45, 1, 0, { 0x435, 0x415, NK, NK } },
    { 0x46, 1, 0, { 0x444, 0x424, NK, NK } }, { 0x47, 1, 0, { 0x433, 0x413, NK, NK } },
    { 0x48, 1, 0, { 0x445, 0x425, NK, NK } }, { 0x49, 1, 0, { 0x438, 0x418, NK, NK } },
    { 0x4A, 1, 0, { 0x439, 0x419, NK, NK } }, { 0x4B, 1, 0, { 0x43A, 0x41A, NK, NK } },
    { 0x4C, 1, 0, { 0x43B, 0x41B, NK, NK } }, { 0x4D, 1, 0, { 0x43C, 0x41C, NK, NK } },
    { 0x4E, 1, 0, { 0x43D, 0x41D, NK, NK } }, { 0x4F, 1, 0, { 0x43E, 0x41E, NK, NK } },
    { 0x50, 1, 0, { 0x43F, 0x41F, NK, NK } }, { 0x51, 1, 0, { 0x447, 0x427, NK, NK } },
    { 0x52, 1, 0, { 0x440, 0x420, NK, NK } }, { 0x53, 1, 0, { 0x441, 0x421, NK, NK } },
    { 0x54, 1, 0, { 0x442, 0x422, NK, NK } }, { 0x55, 1, 0, { 0x443, 0x423, NK, NK } },
    { 0x56, 1, 0, { 0x432, 0x412, NK, NK } }, { 0x57, 1, 0, { 0x448, 0x428, NK, NK } },
    { 0x58, 1, 0, { 0x436, 0x416, NK, NK } }, { 0x59, 1, 0, { 0x44A, 0x42A, NK, NK } },
    { 0x5A, 1, 0, { 0x437, 0x417, NK, NK } }, { 0x6E, 0, 0, { ',', '.', NK, NK } },
    { 0xBC, 0, 0, { ',', 0x201E, NK, NK } }, { 0xBD, 0, 0, { '/', '?', NK, NK } },
    { 0xBE, 0, 0, { '.', 0x201C, NK, NK } }, { 0xBF, 0, 0, { '-', 0x2013, NK, NK } },
    { 0xC0, 1, 0, { 0x44E, 0x42E, NK, NK } }, { 0xDB, 1, 0, { 0x44F, 0x42F, NK, NK } },
    { 0xDC, 2, 0, { 0x44C, 0x45D, NK, NK } }, { 0xFF, 0, 0, { 0x42C, 0x40D, NK, NK } },
    { 0xDD, 1, 0, { 0x449, 0x429, NK, NK } }, { 0xE2, 1, 0, { 0x45D, 0x40D, NK, NK } }, { 0 }
};
static const struct layout_key layout_bu_keys[] = {
    { 0x30, 0, 0, { '0', 0x2116, NK, NK } }, { 0x32, 0, 0, { '2', '?', NK, NK } },
    { 0x33, 0, 0, { '3', '+', NK, NK } }, { 0x34, 0, 0, { '4', '"', NK, NK } }, { 0x36, 0, 0, { '6', '=', NK, NK } },
    { 0x37, 0, 0, { '7', ':', NK, NK } }, { 0x38, 0, 0, { '8', '/', NK, NK } }, { 0x39, 0, 0, { '9', '_', NK, NK } },
    { 0x41, 1, 0, { 0x44C, 0x42C, NK, NK } }, { 0x42, 1, 0, { 0x444, 0x424, NK, NK } },
    { 0x43, 1, 0, { 0x44A, 0x42A, NK, NK } }, { 0x44, 1, 0, { 0x430, 0x410, NK, NK } },
    { 0x45, 1, 0, { 0x435, 0x415, NK, NK } }, { 0x46, 1, 0, { 0x43E, 0x41E, NK, NK } },
    { 0x47, 1, 0, { 0x436, 0x416, NK, NK } }, { 0x48, 1, 0, { 0x433, 0x413, NK, NK } },
    { 0x49, 1, 0, { 0x441, 0x421, NK, NK } }, { 0x4A, 1, 0, { 0x442, 0x422, NK, NK } },
    { 0x4B, 1, 0, { 0x43D, 0x41D, NK, NK } }, { 0x4C, 1, 0, { 0x432, 0x412, NK, NK } },
    { 0x4D, 1, 0, { 0x43F, 0x41F, NK, NK } }, { 0x4E, 1, 0, { 0x445, 0x425, NK, NK } },
    { 0x4F, 1, 0, { 0x434, 0x414, NK, NK } }, { 0x50, 1, 0, { 0x437, 0x417, NK, NK } },
    { 0x51, 1, 0, { 0x43B, 0x41B, NK, NK } }, { 0x52, 1, 0, { 0x438, 0x418, NK, NK } },
    { 0x53, 1, 0, { 0x44F, 0x42F, NK, NK } }, { 0x54, 1, 0, { 0x448, 0x428, NK, NK } },
    { 0x55, 1, 0, { 0x43A, 0x41A, NK, NK } }, { 0x56, 1, 0, { 0x44D, 0x42D, NK, NK } },
    { 0x57, 1, 0, { 0x443, 0x423, NK, NK } }, { 0x58, 1, 0, { 0x439, 0x419, NK, NK } },
    { 0x59, 1, 0, { 0x449, 0x429, NK, NK } }, { 0x5A, 1, 0, { 0x44E, 0x42E, NK, NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 1, 0, { 0x43C, 0x41C, NK, NK } },
    { 0xBB, 0, 0, { NK, NK, NK, NK } }, { 0xBC, 0, 0, { ',', 0x44B, NK, NK } },
    { 0xBD, 0, 0, { '-', 0x406, NK, NK } }, { 0xBE, 0, 0, { '.', 'V', NK, NK } },
    { 0xBF, 1, 0, { 0x431, 0x411, NK, NK } }, { 0xDB, 1, 0, { 0x446, 0x426, NK, NK } },
    { 0xDC, 0, 0, { '(', ')', NK, NK } }, { 0xDD, 0, 0, { ';', 0xA7, NK, NK } },
    { 0xDE, 1, 0, { 0x447, 0x427, NK, NK } }, { 0xDF, 1, 0, { 0x440, 0x420, NK, NK } }, { 0 }
};
static const uint16_t layout_ca_scans[][2] = {
    { 0x28, 0xC0 }, { 0x29, 0xDE }, { 0xFFFF, 0 }
};
static const struct layout_key layout_ca_keys[] = {
    { 0x30, 0, 0, { '0', ')', 0xBC, NK } }, { 0x31, 0, 0, { '1', '!', 0xB1, NK } },
    { 0x32, 0, 0, { '2', '"', '@', NK } }, { 0x33, 0, 0, { '3', '/', 0xA3, NK } },
    { 0x34, 0, 0, { '4', '$', 0xA2, NK } }, { 0x35, 0, 0, { '5', '%', 0xA4, NK } },
    { 0x36, 0, 0, { '6', '?', 0xAC, NK } }, { 0x37, 0, 0, { '7', '&', 0xA6, NK } },
    { 0x38, 0, 0, { '8', '*', 0xB2, NK } }, { 0x39, 0, 0, { '9', '(', 0xB3, NK } },
    { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } }, { 0x4D, 1, 0, { 'm', 'M', 0xB5, NK } },
    { 0x4F, 1, 0, { 'o', 'O', 0xA7, NK } }, { 0x50, 1, 0, { 'p', 'P', 0xB6, NK } },
    { 0xBA, 0, 0, { ';', ':', '~', NK } }, { 0xBB, 0, 0, { '=', '+', 0xBE, NK } },
    { 0xBC, 0, 0, { ',', '\'', 0xAF, NK } }, { 0xBD, 0, 0, { '-', '_', 0xBD, NK } },
    { 0xBE, 0, 0, { '.', '.', 0xAD, NK } }, { 0xBF, 1, 4, { 0xE9, 0xC9, 0xB4, NK } },
    { 0xC0, 0, 3, { '`', '`', '{', NK } }, { 0xDB, 0, 3, { '^', '^', '[', NK } },
    { 0xDC, 0, 0, { '<', '>', '}', NK } }, { 0xDD, 0, 3, { 0xB8, 0xA8, ']', NK } },
    { 0xDE, 0, 0, { '#', '|', '\\', NK } }, { 0xE2, 0, 0, { 0xAB, 0xBB, 0xB0, NK } }, { 0 }
};
static const struct layout_dead layout_ca_dead[] = {
    { '^', u"a\u00E2e\u00EAi\u00EEo\u00F4u\u00FBA\u00C2E\u00CAI\u00CEO\u00D4U\u00DB ^" },
    { '`', u"a\u00E0e\u00E8i\u00ECo\u00F2u\u00F9A\u00C0E\u00C8I\u00CCO\u00D2U\u00D9 `" },
    { 0xA8, u"a\u00E4e\u00EBi\u00EFo\u00F6u\u00FCy\u00FFA\u00C4E\u00CBI\u00CFO\u00D6U\u00DC \u00A8" },
    { 0xB4, u"a\u00E1e\u00E9i\u00EDo\u00F3u\u00FAy\u00FDA\u00C1E\u00C9I\u00CDO\u00D3U\u00DAY\u00DD \u00B4" },
    { 0xB8, u"c\u00E7C\u00C7 \u00B8" }, { 0 }
};
static const struct layout_key layout_fc_keys[] = {
    { 0x30, 0, 0, { '0', ')', '}', NK } }, { 0x31, 0, 0, { '1', '!', 0xB9, 0xA1 } },
    { 0x32, 0, 0, { '2', '"', '@', 0xB2 } }, { 0x33, 0, 0, { '3', '#', 0xB3, 0xA3 } },
    { 0x34, 0, 0, { '4', '$', 0xBC, 0xA4 } }, { 0x35, 0, 0, { '5', '%', 0xBD, NK } },
    { 0x36, 0, 0, { '6', '?', 0xBE, NK } }, { 0x37, 0, 0, { '7', '&', '{', NK } },
    { 0x38, 0, 0, { '8', '*', '[', NK } }, { 0x39, 0, 0, { '9', '(', ']', 0xB1 } },
    { 0x41, 5, 0, { 'a', 'A', 0xE6, 0xC6 } }, { 0x43, 1, 0, { 'c', 'C', 0xA2, 0xA9 } },
    { 0x44, 5, 0, { 'd', 'D', 0xF0, 0xD0 } }, { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } },
    { 0x46, 1, 0, { 'f', 'F', 0xAA, NK } }, { 0x4D, 1, 0, { 'm', 'M', 0xB5, 0xBA } },
    { 0x4F, 5, 0, { 'o', 'O', 0xF8, 0xD8 } }, { 0x50, 5, 0, { 'p', 'P', 0xFE, 0xDE } },
    { 0x52, 1, 0, { 'r', 'R', 0xB6, 0xAE } }, { 0x53, 1, 0, { 's', 'S', 0xDF, 0xA7 } },
    { 0x58, 1, 0, { 'x', 'X', 0xBB, NK } }, { 0x59, 1, 0, { 'y', 'Y', 0xA5, NK } },
    { 0x5A, 1, 0, { 'z', 'Z', 0xAB, NK } }, { 0xBA, 0, 12, { ';', ':', 0xB4, 0xB4 } },
    { 0xBB, 0, 4, { '=', '+', 0xB8, NK } }, { 0xBC, 0, 0, { ',', '\'', '<', NK } },
    { 0xBD, 0, 0, { '-', '_', '|', 0xBF } }, { 0xBE, 0, 0, { '.', '.', '>', NK } },
    { 0xBF, 1, 0, { 0xE9, 0xC9, '/', NK } }, { 0xC0, 1, 0, { 0xE8, 0xC8, NK, NK } },
    { 0xDB, 0, 3, { '^', '^', 0xB0, NK } }, { 0xDC, 1, 12, { 0xE0, 0xC0, '`', '`' } },
    { 0xDD, 1, 12, { 0xE7, 0xC7, '~', 0xA8 } }, { 0xDE, 0, 0, { 0xB0, 0xB0, 0xAC, NK } },
    { 0xE2, 1, 0, { 0xF9, 0xD9, '\\', '|' } }, { 0 }
};
static const struct layout_dead layout_fc_dead[] = {
    { '^', u"a\u00E2e\u00EAi\u00EEo\u00F4u\u00FBA\u00C2E\u00CAI\u00CEO\u00D4U\u00DB ^" },
    { '`', u"a\u00E0e\u00E8i\u00ECo\u00F2u\u00F9A\u00C0E\u00C8I\u00CCO\u00D2U\u00D9 `" },
    { '~', u"a\u00E3o\u00F5n\u00F1A\u00C3O\u00D5N\u00D1 ~" },
    { 0xA8, u"a\u00E4e\u00EBi\u00EFo\u00F6u\u00FCy\u00FFA\u00C4E\u00CBI\u00CFO\u00D6U\u00DC \u00A8" },
    { 0xB4, u"a\u00E1e\u00E9i\u00EDo\u00F3u\u00FAy\u00FDA\u00C1E\u00C9I\u00CDO\u00D3U\u00DAY\u00DD \u00B4" },
    { 0xB8, u"c\u00E7C\u00C7" }, { 0 }
};
static const uint16_t layout_cmk_scans[][2] = {
    { 0x12, 0x46 }, { 0x13, 0x50 }, { 0x14, 0x47 }, { 0x15, 0x4A }, { 0x16, 0x4C }, { 0x17, 0x55 }, { 0x18, 0x59 },
    { 0x19, 0xBA }, { 0x1F, 0x52 }, { 0x20, 0x53 }, { 0x21, 0x54 }, { 0x22, 0x44 }, { 0x24, 0x4E }, { 0x25, 0x45 },
    { 0x26, 0x49 }, { 0x27, 0x4F }, { 0x31, 0x4B }, { 0xFFFF, 0 }
};
static const struct layout_key layout_cmk_keys[] = {
    { 0x20, 0, 0, { 0x20, 0x20, 0x20, 0xA0 } }, { 0x30, 0, 0, { '0', ')', 0x2019, 0x201D } },
    { 0x31, 0, 0, { '1', '!', 0xA1, 0xB9 } }, { 0x32, 0, 0, { '2', '@', 0xBA, 0xB2 } },
    { 0x33, 0, 0, { '3', '#', 0xAA, 0xB3 } }, { 0x34, 0, 0, { '4', '$', 0xA2, 0xA3 } },
    { 0x35, 0, 0, { '5', '%', 0x20AC, 0xA5 } }, { 0x36, 4, 0, { '6', '^', 0x127, 0x126 } },
    { 0x37, 4, 0, { '7', '&', 0xF0, 0xD0 } }, { 0x38, 4, 0, { '8', '*', 0xFE, 0xDE } },
    { 0x39, 0, 0, { '9', '(', 0x2018, 0x201C } }, { 0x41, 5, 0, { 'a', 'A', 0xE1, 0xC1 } },
    { 0x42, 1, 4, { 'b', 'B', 0x2D8, NK } }, { 0x43, 5, 0, { 'c', 'C', 0xE7, 0xC7 } },
    { 0x44, 1, 4, { 'd', 'D', 0xA8, NK } }, { 0x45, 5, 0, { 'e', 'E', 0xE9, 0xC9 } },
    { 0x46, 5, 0, { 'f', 'F', 0xE3, 0xC3 } }, { 0x47, 1, 4, { 'g', 'G', 0x2DB, NK } },
    { 0x48, 1, 4, { 'h', 'H', 0x2C7, NK } }, { 0x49, 5, 0, { 'i', 'I', 0xED, 0xCD } },
    { 0x4A, 5, 0, { 'j', 'J', 0x111, 0x110 } }, { 0x4B, 1, 4, { 'k', 'K', 0x2DA, NK } },
    { 0x4C, 5, 0, { 'l', 'L', 0x142, 0x141 } }, { 0x4D, 1, 4, { 'm', 'M', 0xAF, NK } },
    { 0x4E, 5, 0, { 'n', 'N', 0xF1, 0xD1 } }, { 0x4F, 5, 0, { 'o', 'O', 0xF3, 0xD3 } },
    { 0x50, 5, 0, { 'p', 'P', 0xF8, 0xD8 } }, { 0x51, 5, 0, { 'q', 'Q', 0xE4, 0xC4 } },
    { 0x52, 1, 4, { 'r', 'R', '`', NK } }, { 0x53, 5, 0, { 's', 'S', 0xDF, 0x1E9E } },
    { 0x54, 1, 12, { 't', 'T', 0xB4, 0x2DD } }, { 0x55, 5, 0, { 'u', 'U', 0xFA, 0xDA } },
    { 0x56, 5, 0, { 'v', 'V', 0x153, 0x152 } }, { 0x57, 5, 0, { 'w', 'W', 0xE5, 0xC5 } },
    { 0x58, 1, 4, { 'x', 'X', '^', NK } }, { 0x59, 5, 0, { 'y', 'Y', 0xFC, 0xDC } },
    { 0x5A, 5, 0, { 'z', 'Z', 0xE6, 0xC6 } }, { 0xBA, 4, 0, { ';', ':', 0xF6, 0xD6 } },
    { 0xBB, 0, 0, { '=', '+', 0xD7, 0xF7 } }, { 0xBC, 0, 4, { ',', '<', 0xB8, NK } },
    { 0xBD, 0, 0, { '-', '_', 0x2013, 0x2014 } }, { 0xBE, 0, 4, { '.', '>', 0x2D9, NK } },
    { 0xBF, 0, 0, { '/', '?', 0xBF, NK } }, { 0xC0, 0, 4, { '`', '~', '~', NK } },
    { 0xDB, 0, 0, { '[', '{', 0xAB, 0x2039 } }, { 0xDC, 0, 4, { '\\', '|', '*', NK } },
    { 0xDD, 0, 0, { ']', '}', 0xBB, 0x203A } }, { 0xDE, 4, 0, { '\'', '"', 0xF5, 0xD5 } },
    { 0xE2, 0, 0, { '-', '_', 0x2013, 0x2014 } }, { 0 }
};
static const struct layout_dead layout_cmk_dead[] = {
    { '*', u"~\u2248c\u00A9r\u00AEn\u2116d\u00B0t\u2122m\u00B5p\u00B6.\u2026%\u2030+\u00B1<\u2264>\u2265=\u2260|\u00A6s\u00A7 ***" },
    { '^', u"a\u00E2c\u0109e\u00EAg\u011Dh\u0125i\u00EEj\u0135o\u00F4s\u015Du\u00FBw\u0175y\u0177z\u1E91\u00E1\u1EA5\u00E9\u1EBF\u00F3\u1ED1\u00E3\u1EAB\u00F5\u1ED7A\u00C2C\u0108E\u00CAG\u011CH\u0124I\u00CEJ\u0134O\u00D4S\u015CU\u00DBW\u0174Y\u0176Z\u1E90\u00C1\u1EA4\u00C9\u1EBE\u00D3\u1ED0\u00C3\u1EAA\u00D5\u1ED6 ^^^" },
    { '`', u"a\u00E0e\u00E8i\u00ECn\u01F9o\u00F2u\u00F9w\u1E81y\u1EF3\u00FC\u01DCA\u00C0E\u00C8I\u00CCN\u01F8O\u00D2U\u00D9W\u1E80Y\u1EF2\u00DC\u01DB ```" },
    { '~', u"a\u00E3e\u1EBDi\u0129n\u00F1o\u00F5u\u0169v\u1E7Dy\u1EF9\u00F3\u1E4D\u00FA\u1E79\u00F6\u1E4FA\u00C3E\u1EBCI\u0128N\u00D1O\u00D5U\u0168V\u1E7CY\u1EF8\u00D3\u1E4C\u00DA\u1E78\u00D6\u1E4E ~~~" },
    { 0xA8, u"a\u00E4e\u00EBh\u1E27i\u00EFo\u00F6t\u1E97u\u00FCw\u1E85x\u1E8Dy\u00FF\u00ED\u1E2F\u00FA\u01D8A\u00C4E\u00CBH\u1E26I\u00CFO\u00D6U\u00DCW\u1E84X\u1E8CY\u0178\u00CD\u1E2E\u00DA\u01D7 \u00A8\u00A8\u00A8" },
    { 0xAF, u"a\u0101\u00E6\u01E3e\u0113g\u1E21i\u012Bo\u014Du\u016By\u0233\u00E9\u1E17\u00F3\u1E53\u00E4\u01DF\u00F6\u022B\u00F5\u022D\u00FC\u01D6A\u0100\u00C6\u01E2E\u0112G\u1E20I\u012AO\u014CU\u016AY\u0232\u00C9\u1E16\u00D3\u1E52\u00C4\u01DE\u00D6\u022A\u00D5\u022C\u00DC\u01D5 \u00AF\u00AF\u00AF" },
    { 0xB4, u"a\u00E1\u00E6\u01FDc\u0107e\u00E9g\u01F5i\u00EDk\u1E31l\u013Am\u1E3Fn\u0144o\u00F3p\u1E55r\u0155s\u015Bu\u00FAw\u1E83y\u00FDz\u017A\u00E5\u01FB\u00E7\u1E09\u00F8\u01FF\u00F5\u1E4D\u00FC\u01D8A\u00C1\u00C6\u01FCC\u0106E\u00C9G\u01F4I\u00CDK\u1E30L\u0139M\u1E3EN\u0143O\u00D3P\u1E54R\u0154S\u015AU\u00DAW\u1E82Y\u00DDZ\u0179\u00C5\u01FA\u00C7\u1E08\u00D8\u01FE\u00DC\u01D7 \u00B4\u00B4\u00B4" },
    { 0xB8, u"c\u00E7d\u1E11e\u0229g\u0123h\u1E29k\u0137l\u013Cn\u0146r\u0157s\u015Ft\u0163\u0107\u1E09C\u00C7D\u1E10E\u0228G\u0122H\u1E28K\u0136L\u013BN\u0145R\u0156S\u015ET\u0162\u0106\u1E08 \u00B8\u00B8\u00B8" },
    { 0x2C7, u"a\u01CEc\u010Dd\u010Fe\u011Bg\u01E7h\u021Fi\u01D0j\u01F0k\u01E9l\u013En\u0148o\u01D2r\u0159s\u0161t\u0165u\u01D4z\u017E\u00FC\u01DAA\u01CDC\u010CD\u010EE\u011AG\u01E6H\u021EI\u01CFK\u01E8L\u013DN\u0147O\u01D1R\u0158S\u0160T\u0164U\u01D3Z\u017D\u00DC\u01D9 \u02C7\u02C7\u02C7" },
    { 0x2D8, u"a\u0103e\u0115g\u011Fi\u012Do\u014Fu\u016D\u00E1\u1EAF\u00E3\u1EB5A\u0102E\u0114G\u011EI\u012CO\u014EU\u016C\u00C1\u1EAE\u00C3\u1EB4 \u02D8\u02D8\u02D8" },
    { 0x2D9, u"a\u0227b\u1E03c\u010Bd\u1E0Be\u0117f\u1E1Fg\u0121h\u1E23m\u1E41n\u1E45o\u022Fp\u1E57r\u1E59s\u1E61t\u1E6Bw\u1E87x\u1E8By\u1E8Fz\u017C\u015B\u1E65A\u0226B\u1E02C\u010AD\u1E0AE\u0116F\u1E1EG\u0120H\u1E22I\u0130M\u1E40N\u1E44O\u022EP\u1E56R\u1E58S\u1E60T\u1E6AW\u1E86X\u1E8AY\u1E8EZ\u017B\u015A\u1E64i\u0131l\u0140L\u013F \u02D9\u02D9\u02D9" },
    { 0x2DA, u"a\u00E5u\u016Fw\u1E98y\u1E99\u00E1\u01FBA\u00C5U\u016E\u00C1\u01FA \u02DA\u02DA\u02DA" },
    { 0x2DB, u"a\u0105e\u0119i\u012Fo\u01EBu\u0173\u014D\u01EDA\u0104E\u0118I\u012EO\u01EAU\u0172 \u02DB\u02DB\u02DB" },
    { 0x2DD, u"o\u0151u\u0171O\u0150U\u0170 \u02DD\u02DD\u02DD" }, { 0 }
};
static const uint16_t layout_cr_scans[][2] = {
    { 0x0C, 0xBF }, { 0x15, 0x5A }, { 0x2C, 0x59 }, { 0x35, 0xBD }, { 0xFFFF, 0 }
};
static const struct layout_key layout_cr_keys[] = {
    { 0x30, 0, 4, { '0', '=', 0x2DD, NK } }, { 0x31, 0, 0, { '1', '!', '~', NK } },
    { 0x32, 0, 4, { '2', '"', 0x2C7, NK } }, { 0x33, 0, 4, { '3', '#', '^', NK } },
    { 0x34, 0, 4, { '4', '$', 0x2D8, NK } }, { 0x35, 0, 4, { '5', '%', 0xB0, NK } },
    { 0x36, 0, 4, { '6', '&', 0x2DB, NK } }, { 0x37, 0, 0, { '7', '/', '`', NK } },
    { 0x38, 0, 4, { '8', '(', 0x2D9, NK } }, { 0x39, 0, 4, { '9', ')', 0xB4, NK } },
    { 0x42, 1, 0, { 'b', 'B', '{', NK } }, { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } },
    { 0x46, 1, 0, { 'f', 'F', '[', NK } }, { 0x47, 1, 0, { 'g', 'G', ']', NK } },
    { 0x4B, 1, 0, { 'k', 'K', 0x142, NK } }, { 0x4C, 1, 0, { 'l', 'L', 0x141, NK } },
    { 0x4D, 1, 0, { 'm', 'M', 0xA7, NK } }, { 0x4E, 1, 0, { 'n', 'N', '}', NK } },
    { 0x51, 1, 0, { 'q', 'Q', '\\', NK } }, { 0x56, 1, 0, { 'v', 'V', '@', NK } },
    { 0x57, 1, 0, { 'w', 'W', '|', NK } }, { 0x6E, 0, 0, { ',', ',', NK, NK } },
    { 0xBA, 1, 0, { 0x10D, 0x10C, NK, NK } }, { 0xBB, 0, 4, { '+', '*', 0xB8, NK } },
    { 0xBC, 0, 0, { ',', ';', '<', NK } }, { 0xBE, 0, 0, { '.', ':', '>', NK } },
    { 0xBF, 0, 4, { '\'', '?', 0xA8, NK } }, { 0xC0, 0, 3, { 0xB8, 0xA8, NK, NK } },
    { 0xDB, 1, 0, { 0x161, 0x160, 0xF7, NK } }, { 0xDC, 1, 0, { 0x17E, 0x17D, 0xA4, NK } },
    { 0xDD, 1, 0, { 0x111, 0x110, 0xD7, NK } }, { 0xDE, 1, 0, { 0x107, 0x106, 0xDF, NK } },
    { 0xE2, 0, 0, { '<', '>', NK, NK } }, { 0 }
};
static const struct layout_dead layout_cr_dead[] = {
    { '^', u"I\u00CEi\u00EEO\u00D4o\u00F4A\u00C2a\u00E2 ^" },
    { 0xA8, u"E\u00CBe\u00EBU\u00DCu\u00FCO\u00D6o\u00F6A\u00C4a\u00E4 \u00A8" }, { 0xB0, u"U\u016Eu\u016F \u00B0" },
    { 0xB4, u"A\u00C1a\u00E1C\u0106c\u0107E\u00C9e\u00E9I\u00CDi\u00EDL\u0139l\u013AN\u0143n\u0144O\u00D3o\u00F3R\u0154r\u0155S\u015As\u015BU\u00DAu\u00FAY\u00DDy\u00FDZ\u0179z\u017A \u00B4" },
    { 0xB8, u"C\u00C7c\u00E7S\u015Es\u015F \u00B8" },
    { 0x2C7, u"c\u010DC\u010Cd\u010FD\u010Ee\u011BE\u011Al\u013EL\u013Dn\u0148N\u0147r\u0159R\u0158s\u0161S\u0160t\u0165T\u0164z\u017EZ\u017D \u02C7" },
    { 0x2D8, u"A\u0102a\u0103 \u02D8" }, { 0x2D9, u"Z\u017Bz\u017C \u02D9" },
    { 0x2DB, u"E\u0118e\u0119A\u0104a\u0105 \u02DB" }, { 0x2DD, u"U\u0170u\u0171O\u0150o\u0151 \u02DD" }, { 0 }
};
static const uint16_t layout_cz_scans[][2] = {
    { 0x0C, 0xBB }, { 0x0D, 0xBF }, { 0x15, 0x5A }, { 0x2C, 0x59 }, { 0x35, 0xBD }, { 0xFFFF, 0 }
};
static const struct layout_key layout_cz_keys[] = {
    { 0x30, 2, 4, { 0xE9, '0', 0x2DD, NK } }, { 0xFF, 0, 0, { 0xC9, '0', NK, NK } },
    { 0x31, 0, 0, { '+', '1', '~', NK } }, { 0x32, 2, 4, { 0x11B, '2', 0x2C7, NK } },
    { 0xFF, 0, 0, { 0x11A, '2', NK, NK } }, { 0x33, 2, 4, { 0x161, '3', '^', NK } },
    { 0xFF, 0, 0, { 0x160, '3', NK, NK } }, { 0x34, 2, 4, { 0x10D, '4', 0x2D8, NK } },
    { 0xFF, 0, 0, { 0x10C, '4', NK, NK } }, { 0x35, 2, 4, { 0x159, '5', 0xB0, NK } },
    { 0xFF, 0, 0, { 0x158, '5', NK, NK } }, { 0x36, 2, 4, { 0x17E, '6', 0x2DB, NK } },
    { 0xFF, 0, 0, { 0x17D, '6', NK, NK } }, { 0x37, 2, 4, { 0xFD, '7', '`', NK } },
    { 0xFF, 0, 0, { 0xDD, '7', NK, NK } }, { 0x38, 2, 4, { 0xE1, '8', 0x2D9, NK } },
    { 0xFF, 0, 0, { 0xC1, '8', NK, NK } }, { 0x39, 2, 4, { 0xED, '9', 0xB4, NK } },
    { 0xFF, 0, 0, { 0xCD, '9', NK, NK } }, { 0x42, 1, 0, { 'b', 'B', '{', NK } },
    { 0x43, 1, 0, { 'c', 'C', '&', NK } }, { 0x44, 1, 0, { 'd', 'D', 0x110, NK } },
    { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } }, { 0x46, 1, 0, { 'f', 'F', '[', NK } },
    { 0x47, 1, 0, { 'g', 'G', ']', NK } }, { 0x4B, 1, 0, { 'k', 'K', 0x142, NK } },
    { 0x4C, 1, 0, { 'l', 'L', 0x141, NK } }, { 0x4E, 1, 0, { 'n', 'N', '}', NK } },
    { 0x51, 1, 0, { 'q', 'Q', '\\', NK } }, { 0x53, 1, 0, { 's', 'S', 0x111, NK } },
    { 0x56, 1, 0, { 'v', 'V', '@', NK } }, { 0x57, 1, 0, { 'w', 'W', '|', NK } },
    { 0x58, 1, 0, { 'x', 'X', '#', NK } }, { 0x6E, 0, 0, { ',', ',', NK, NK } },
    { 0xBA, 2, 0, { 0x16F, '"', '$', NK } }, { 0xFF, 0, 0, { 0x16E, '"', NK, NK } },
    { 0xBB, 0, 4, { '=', '%', 0xA8, NK } }, { 0xBC, 0, 0, { ',', '?', '<', NK } },
    { 0xBD, 0, 0, { '-', '_', '*', NK } }, { 0xBE, 0, 0, { '.', ':', '>', NK } },
    { 0xBF, 0, 7, { 0xB4, 0x2C7, 0xB8, NK } }, { 0xC0, 0, 2, { ';', 0xB0, NK, NK } },
    { 0xDB, 2, 0, { 0xFA, '/', 0xF7, NK } }, { 0xFF, 0, 0, { 0xDA, '/', NK, NK } },
    { 0xDC, 0, 1, { 0xA8, '\'', 0xA4, NK } }, { 0xDD, 0, 0, { ')', '(', 0xD7, NK } },
    { 0xDE, 0, 0, { 0xA7, '!', 0xDF, NK } }, { 0 }
};
static const struct layout_dead layout_cz_dead[] = {
    { '^', u"a\u00E2A\u00C2e\u00EAE\u00CAi\u00EEI\u00CEo\u00F4O\u00D4u\u00FBU\u00DB ^" },
    { '`', u"a\u00E0A\u00C0e\u00E8E\u00C8i\u00ECI\u00CCo\u00F2O\u00D2u\u00F9U\u00D9 `" },
    { 0xA8, u"a\u00E4A\u00C4e\u00EBE\u00CBi\u00EFI\u00CFo\u00F6O\u00D6u\u00FCU\u00DCy\u00FFY\u0178 \u00A8" },
    { 0xB0, u"a\u00E5A\u00C5u\u016FU\u016E \u00B0" },
    { 0xB4, u"a\u00E1A\u00C1c\u0107C\u0106e\u00E9E\u00C9i\u00EDI\u00CDl\u013AL\u0139n\u0144N\u0143o\u00F3O\u00D3r\u0155R\u0154s\u015BS\u015Au\u00FAU\u00DAy\u00FDY\u00DDz\u017AZ\u0179 \u00B4" },
    { 0xB8, u"c\u00E7C\u00C7g\u0123G\u0122k\u0137K\u0136l\u013CL\u013Bn\u0146N\u0145r\u0157R\u0156s\u015FS\u015Et\u0163T\u0162 \u00B8" },
    { 0x2C7, u"c\u010DC\u010Cd\u010FD\u010Ee\u011BE\u011Al\u013EL\u013Dn\u0148N\u0147r\u0159R\u0158s\u0161S\u0160t\u0165T\u0164z\u017EZ\u017D \u02C7" },
    { 0x2D8, u"a\u0103A\u0102g\u011FG\u011E \u02D8" },
    { 0x2D9, u"e\u0117E\u0116i\u0131I\u0130z\u017CZ\u017B \u00B7" },
    { 0x2DB, u"a\u0105A\u0104e\u0119E\u0118i\u012FI\u012Eu\u0173U\u0172 \u02DB" },
    { 0x2DD, u"o\u0151O\u0150u\u0171U\u0170 \u02DD" }, { 0 }
};
static const struct layout_key layout_cz1_keys[] = {
    { 0x30, 2, 0, { 0xE9, '0', ')', NK } }, { 0xFF, 0, 0, { 0xC9, '0', NK, NK } },
    { 0x31, 0, 0, { '+', '1', '!', NK } }, { 0x32, 2, 0, { 0x11B, '2', '@', NK } },
    { 0xFF, 0, 0, { 0x11A, '2', NK, NK } }, { 0x33, 2, 0, { 0x161, '3', '#', NK } },
    { 0xFF, 0, 0, { 0x160, '3', NK, NK } }, { 0x34, 2, 0, { 0x10D, '4', '$', NK } },
    { 0xFF, 0, 0, { 0x10C, '4', NK, NK } }, { 0x35, 2, 0, { 0x159, '5', '%', NK } },
    { 0xFF, 0, 0, { 0x158, '5', NK, NK } }, { 0x36, 2, 0, { 0x17E, '6', '^', NK } },
    { 0xFF, 0, 0, { 0x17D, '6', NK, NK } }, { 0x37, 2, 0, { 0xFD, '7', '&', NK } },
    { 0xFF, 0, 0, { 0xDD, '7', NK, NK } }, { 0x38, 2, 0, { 0xE1, '8', '*', NK } },
    { 0xFF, 0, 0, { 0xC1, '8', NK, NK } }, { 0x39, 2, 0, { 0xED, '9', '(', NK } },
    { 0xFF, 0, 0, { 0xCD, '9', NK, NK } }, { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 2, 0, { 0x16F, '"', ';', ':' } },
    { 0xFF, 0, 0, { 0x16E, '"', NK, NK } }, { 0xBB, 0, 3, { 0xB4, 0x2C7, '=', '+' } },
    { 0xBC, 0, 0, { ',', '?', '<', 0xD7 } }, { 0xBD, 0, 0, { '=', '%', '-', '_' } },
    { 0xBE, 0, 0, { '.', ':', '>', 0xF7 } }, { 0xBF, 0, 0, { '-', '_', '/', '?' } },
    { 0xC0, 0, 2, { ';', 0xB0, '`', '~' } }, { 0xDB, 2, 0, { 0xFA, '/', '[', '{' } },
    { 0xFF, 0, 0, { 0xDA, '/', NK, NK } }, { 0xDC, 0, 1, { 0xA8, '\'', '\\', '|' } },
    { 0xDD, 0, 0, { ')', '(', ']', '}' } }, { 0xDE, 0, 8, { 0xA7, '!', 0xA4, '^' } },
    { 0xE2, 0, 8, { '\\', '|', 0xDF, 0x2DD } }, { 0 }
};
static const struct layout_dead layout_cz1_dead[] = {
    { '^', u"a\u00E2A\u00C2e\u00EAE\u00CAi\u00EEI\u00CEo\u00F4O\u00D4u\u00FBU\u00DB ^" },
    { 0xA8, u"a\u00E4A\u00C4e\u00EBE\u00CBi\u00EFI\u00CFo\u00F6O\u00D6u\u00FCU\u00DCy\u00FFY\u0178 \u00A8" },
    { 0xB0, u"a\u00E5A\u00C5u\u016FU\u016E \u00B0" },
    { 0xB4, u"a\u00E1A\u00C1s\u015BS\u015Ac\u0107C\u0106e\u00E9E\u00C9r\u0155R\u0154i\u00EDI\u00CDo\u00F3O\u00D3u\u00FAU\u00DAy\u00FDY\u00DDl\u013AL\u0139n\u0144N\u0143z\u017AZ\u0179 \u00B4" },
    { 0x2C7, u"c\u010DC\u010Cd\u010FD\u010Ee\u011BE\u011Ar\u0159R\u0158l\u013EL\u013Dn\u0148N\u0147s\u0161S\u0160t\u0165T\u0164z\u017EZ\u017D \u02C7" },
    { 0x2DD, u"o\u0151O\u0150u\u0171U\u0170 \u02DD" }, { 0 }
};
static const uint16_t layout_da_scans[][2] = {
    { 0x0C, 0xBB }, { 0x0D, 0xDB }, { 0x1A, 0xDD }, { 0x1B, 0xBA }, { 0x27, 0xC0 }, { 0x29, 0xDC }, { 0x2B, 0xBF },
    { 0x35, 0xBD }, { 0xFFFF, 0 }
};
static const struct layout_key layout_da_keys[] = {
    { 0x30, 0, 0, { '0', '=', '}', NK } }, { 0x32, 0, 0, { '2', '"', '@', NK } },
    { 0x33, 0, 0, { '3', '#', 0xA3, NK } }, { 0x34, 0, 0, { '4', 0xA4, '$', NK } },
    { 0x35, 0, 0, { '5', '%', 0x20AC, NK } }, { 0x36, 0, 0, { '6', '&', NK, NK } },
    { 0x37, 0, 0, { '7', '/', '{', NK } }, { 0x38, 0, 0, { '8', '(', '[', NK } },
    { 0x39, 0, 0, { '9', ')', ']', NK } }, { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } },
    { 0x4D, 1, 0, { 'm', 'M', 0xB5, NK } }, { 0x6E, 0, 0, { ',', ',', NK, NK } },
    { 0xBA, 0, 7, { 0xA8, '^', '~', NK } }, { 0xBB, 0, 0, { '+', '?', NK, NK } },
    { 0xBC, 0, 0, { ',', ';', NK, NK } }, { 0xBE, 0, 0, { '.', ':', NK, NK } }, { 0xBF, 0, 0, { '\'', '*', NK, NK } },
    { 0xC0, 1, 0, { 0xE6, 0xC6, NK, NK } }, { 0xDB, 0, 3, { 0xB4, '`', '|', NK } },
    { 0xDC, 0, 0, { 0xBD, 0xA7, NK, NK } }, { 0xDD, 1, 0, { 0xE5, 0xC5, NK, NK } },
    { 0xDE, 1, 0, { 0xF8, 0xD8, NK, NK } }, { 0xE2, 0, 0, { '<', '>', '\\', NK } }, { 0 }
};
static const uint16_t layout_ne_scans[][2] = {
    { 0x0C, 0xDB }, { 0x0D, 0xBF }, { 0x1A, 0xDD }, { 0x1B, 0xBA }, { 0x27, 0xBB }, { 0x28, 0xC0 }, { 0x29, 0xDE },
    { 0x35, 0xBD }, { 0xFFFF, 0 }
};
static const struct layout_key layout_ne_keys[] = {
    { 0x30, 0, 0, { '0', '\'', NK, NK } }, { 0x31, 0, 0, { '1', '!', 0xB9, NK } },
    { 0x32, 0, 0, { '2', '"', 0xB2, NK } }, { 0x33, 0, 0, { '3', '#', 0xB3, NK } },
    { 0x34, 0, 0, { '4', '$', 0xBC, NK } }, { 0x35, 0, 0, { '5', '%', 0xBD, NK } },
    { 0x36, 0, 0, { '6', '&', 0xBE, NK } }, { 0x37, 0, 0, { '7', '_', 0xA3, NK } },
    { 0x38, 0, 0, { '8', '(', '{', NK } }, { 0x39, 0, 0, { '9', ')', '}', NK } },
    { 0x43, 1, 0, { 'c', 'C', 0xA2, NK } }, { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } },
    { 0x4D, 1, 0, { 'm', 'M', 0xB5, NK } }, { 0x52, 1, 0, { 'r', 'R', 0xB6, NK } },
    { 0x53, 1, 0, { 's', 'S', 0xDF, NK } }, { 0x58, 1, 0, { 'x', 'X', 0xBB, NK } },
    { 0x5A, 1, 0, { 'z', 'Z', 0xAB, NK } }, { 0x6E, 0, 0, { ',', ',', NK, NK } },
    { 0xBA, 0, 0, { '*', '|', NK, NK } }, { 0xBB, 0, 0, { '+', 0xB1, NK, NK } }, { 0xBC, 0, 0, { ',', ';', NK, NK } },
    { 0xBD, 0, 0, { '-', '=', NK, NK } }, { 0xBE, 0, 0, { '.', ':', 0xB7, NK } },
    { 0xBF, 0, 6, { 0xB0, '~', 0xB8, NK } }, { 0xC0, 0, 3, { 0xB4, '`', NK, NK } },
    { 0xDB, 0, 0, { '/', '?', '\\', NK } }, { 0xDC, 0, 0, { '<', '>', NK, NK } },
    { 0xDD, 0, 3, { 0xA8, '^', NK, NK } }, { 0xDE, 0, 0, { '@', 0xA7, 0xAC, NK } },
    { 0xE2, 0, 0, { ']', '[', 0xA6, NK } }, { 0 }
};
static const struct layout_dead layout_ne_dead[] = {
    { '^', u"a\u00E2e\u00EAi\u00EEo\u00F4u\u00FBA\u00C2E\u00CAI\u00CEO\u00D4U\u00DB ^" },
    { '`', u"a\u00E0e\u00E8i\u00ECo\u00F2u\u00F9A\u00C0E\u00C8I\u00CCO\u00D2U\u00D9 `" },
    { '~', u"a\u00E3o\u00F5n\u00F1A\u00C3O\u00D5N\u00D1 ~" },
    { 0xA8, u"a\u00E4e\u00EBi\u00EFo\u00F6u\u00FCy\u00FFA\u00C4E\u00CBI\u00CFO\u00D6U\u00DC \u00A8" },
    { 0xB4, u"a\u00E1e\u00E9i\u00EDo\u00F3u\u00FAy\u00FDA\u00C1E\u00C9I\u00CDO\u00D3U\u00DAY\u00DD \u00B4" },
    { 0xB8, u"c\u00E7C\u00C7 \u00B8" }, { 0 }
};
static const uint16_t layout_est_scans[][2] = {
    { 0x1A, 0xC0 }, { 0x1B, 0xDB }, { 0x28, 0xBF }, { 0x29, 0xDE }, { 0x35, 0xDD }, { 0xFFFF, 0 }
};
static const struct layout_key layout_est_keys[] = {
    { 0x30, 0, 0, { '0', '=', '}', '}' } }, { 0x32, 0, 0, { '2', '"', '@', '@' } },
    { 0x33, 0, 0, { '3', '#', 0xA3, 0xA3 } }, { 0x34, 0, 0, { '4', 0xA4, '$', '$' } },
    { 0x35, 0, 0, { '5', '%', 0x20AC, NK } }, { 0x36, 0, 0, { '6', '&', NK, NK } },
    { 0x37, 0, 0, { '7', '/', '{', '{' } }, { 0x38, 0, 0, { '8', '(', '[', '[' } },
    { 0x39, 0, 0, { '9', ')', ']', ']' } }, { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } },
    { 0x53, 5, 0, { 's', 'S', 0x161, 0x160 } }, { 0x5A, 5, 0, { 'z', 'Z', 0x17E, 0x17D } },
    { 0x6E, 0, 0, { ',', '.', NK, NK } }, { 0xBA, 1, 0, { 0xF6, 0xD6, NK, NK } },
    { 0xBB, 0, 3, { 0xB4, '`', NK, NK } }, { 0xBC, 0, 0, { ',', ';', NK, NK } },
    { 0xBD, 0, 0, { '+', '?', '\\', '\\' } }, { 0xBE, 0, 0, { '.', ':', NK, NK } },
    { 0xBF, 1, 4, { 0xE4, 0xC4, '^', '^' } }, { 0xC0, 1, 0, { 0xFC, 0xDC, NK, NK } },
    { 0xDB, 1, 0, { 0xF5, 0xD5, 0xA7, 0xA7 } }, { 0xDC, 0, 0, { '\'', '*', 0xBD, 0xBD } },
    { 0xDD, 0, 0, { '-', '_', NK, NK } }, { 0xDE, 0, 3, { 0x2C7, '~', NK, NK } },
    { 0xE2, 0, 0, { '<', '>', '|', '|' } }, { 0 }
};
static const struct layout_dead layout_est_dead[] = {
    { '^', u"a\u00E2i\u00EEe\u00EAu\u00FBg\u011DA\u00C2I\u00CEE\u00CAU\u00DBG\u011C ^" },
    { '`', u"a\u00E0o\u00F2e\u00E8u\u00F9A\u00C0O\u00D2E\u00C8U\u00D9 `" }, { '~', u"o\u00F5O\u00D5 ~" },
    { 0xB4, u"n\u0144N\u0143c\u0107C\u0106o\u00F3O\u00D3e\u00E9E\u00C9s\u015BS\u015Az\u017AZ\u0179 \u00B4" },
    { 0x2C7, u"s\u0161S\u0160c\u010DC\u010Cz\u017EZ\u017D \u02C7" }, { 0 }
};
static const struct layout_key layout_fi_keys[] = {
    { 0x30, 0, 0, { '0', '=', '}', NK } }, { 0x32, 0, 0, { '2', '"', '@', NK } },
    { 0x33, 0, 0, { '3', '#', 0xA3, NK } }, { 0x34, 0, 0, { '4', 0xA4, '$', NK } },
    { 0x35, 0, 0, { '5', '%', 0x20AC, NK } }, { 0x36, 0, 0, { '6', '&', NK, NK } },
    { 0x37, 0, 0, { '7', '/', '{', NK } }, { 0x38, 0, 0, { '8', '(', '[', NK } },
    { 0x39, 0, 0, { '9', ')', ']', NK } }, { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } },
    { 0x4D, 1, 0, { 'm', 'M', 0xB5, NK } }, { 0x6E, 0, 0, { ',', ',', NK, NK } },
    { 0xBA, 0, 7, { 0xA8, '^', '~', NK } }, { 0xBB, 0, 0, { '+', '?', '\\', NK } },
    { 0xBC, 0, 0, { ',', ';', NK, NK } }, { 0xBE, 0, 0, { '.', ':', NK, NK } }, { 0xBF, 0, 0, { '\'', '*', NK, NK } },
    { 0xC0, 1, 0, { 0xF6, 0xD6, NK, NK } }, { 0xDB, 0, 3, { 0xB4, '`', NK, NK } },
    { 0xDC, 0, 0, { 0xA7, 0xBD, NK, NK } }, { 0xDD, 1, 0, { 0xE5, 0xC5, NK, NK } },
    { 0xDE, 1, 0, { 0xE4, 0xC4, NK, NK } }, { 0xE2, 0, 0, { '<', '>', '|', NK } }, { 0 }
};
static const uint16_t layout_fr_scans[][2] = {
    { 0x0C, 0xDB }, { 0x10, 0x41 }, { 0x11, 0x5A }, { 0x1A, 0xDD }, { 0x1B, 0xBA }, { 0x1E, 0x51 }, { 0x27, 0x4D },
    { 0x28, 0xC0 }, { 0x29, 0xDE }, { 0x2C, 0x57 }, { 0x32, 0xBC }, { 0x33, 0xBE }, { 0x34, 0xBF }, { 0x35, 0xDF },
    { 0xFFFF, 0 }
};
static const struct layout_key layout_fr_keys[] = {
    { 0x30, 1, 0, { 0xE0, '0', '@', NK } }, { 0x31, 1, 0, { '&', '1', NK, NK } },
    { 0x32, 1, 4, { 0xE9, '2', '~', NK } }, { 0x33, 1, 0, { '"', '3', '#', NK } },
    { 0x34, 1, 0, { '\'', '4', '{', NK } }, { 0x35, 1, 0, { '(', '5', '[', NK } },
    { 0x36, 1, 0, { '-', '6', '|', NK } }, { 0x37, 1, 4, { 0xE8, '7', '`', NK } },
    { 0x38, 1, 0, { '_', '8', '\\', NK } }, { 0x39, 1, 0, { 0xE7, '9', '^', NK } },
    { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } }, { 0xBA, 1, 0, { '$', 0xA3, 0xA4, NK } },
    { 0xBB, 1, 0, { '=', '+', '}', NK } }, { 0xBC, 1, 0, { ',', '?', NK, NK } }, { 0xBD, 0, 0, { NK, NK, NK, NK } },
    { 0xBE, 1, 0, { ';', '.', NK, NK } }, { 0xBF, 1, 0, { ':', '/', NK, NK } }, { 0xC0, 1, 0, { 0xF9, '%', NK, NK } },
    { 0xDB, 1, 0, { ')', 0xB0, ']', NK } }, { 0xDC, 1, 0, { '*', 0xB5, NK, NK } },
    { 0xDD, 1, 3, { '^', 0xA8, NK, NK } }, { 0xDE, 0, 0, { 0xB2, NK, NK, NK } },
    { 0xDF, 1, 0, { '!', 0xA7, NK, NK } }, { 0xE2, 0, 0, { '<', '>', NK, NK } }, { 0 }
};
static const struct layout_dead layout_fr_dead[] = {
    { '^', u"a\u00E2e\u00EAi\u00EEo\u00F4u\u00FBA\u00C2E\u00CAI\u00CEO\u00D4U\u00DB ^" },
    { '`', u"a\u00E0e\u00E8i\u00ECo\u00F2u\u00F9A\u00C0E\u00C8I\u00CCO\u00D2U\u00D9 `" },
    { '~', u"a\u00E3A\u00C3n\u00F1N\u00D1o\u00F5O\u00D5 ~" },
    { 0xA8, u"a\u00E4e\u00EBi\u00EFo\u00F6u\u00FCy\u00FFA\u00C4E\u00CBI\u00CFO\u00D6U\u00DC \u00A8" }, { 0 }
};
static const uint16_t layout_frna_scans[][2] = {
    { 0x0C, 0xDE }, { 0x0D, 0xDD }, { 0x10, 0x41 }, { 0x11, 0x5A }, { 0x1A, 0xBD }, { 0x1B, 0xBB }, { 0x1E, 0x51 },
    { 0x27, 0x4D }, { 0x28, 0xDB }, { 0x2C, 0x57 }, { 0x32, 0xBE }, { 0x34, 0xBF }, { 0x35, 0xBA }, { 0xFFFF, 0 }
};
static const struct layout_key layout_frna_keys[] = {
    { 0x20, 0, 0, { 0x20, 0x20, 0xA0, 0x202F } }, { 0x30, 1, 0, { 0xBB, '0', 0x201D, 0x203A } },
    { 0x31, 5, 0, { 0xE0, '1', 0xA7, 0xC0 } }, { 0x32, 5, 4, { 0xE9, '2', 0xB4, 0xC9 } },
    { 0x33, 5, 4, { 0xE8, '3', '`', 0xC8 } }, { 0x34, 5, 0, { 0xEA, '4', '&', 0xCA } },
    { 0x35, 1, 8, { '(', '5', '[', 0x2DD } }, { 0x36, 1, 8, { ')', '6', ']', 0x2F5 } },
    { 0x37, 1, 4, { 0x2018, '7', 0xAF, NK } }, { 0x38, 1, 0, { 0x2019, '8', '_', 0x2014 } },
    { 0x39, 1, 0, { 0xAB, '9', 0x201C, 0x2039 } }, { 0x41, 5, 0, { 'a', 'A', 0xE6, 0xC6 } },
    { 0x42, 1, 4, { 'b', 'B', '-', NK } }, { 0x43, 5, 0, { 'c', 'C', 0xE7, 0xC7 } },
    { 0x44, 1, 0, { 'd', 'D', '$', NK } }, { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } },
    { 0x46, 1, 4, { 'f', 'F', 0xA4, NK } }, { 0x47, 1, 4, { 'g', 'G', 0xB5, NK } },
    { 0x48, 1, 12, { 'h', 'H', 0x17F, 0x2CD } }, { 0x49, 1, 12, { 'i', 'I', 0x2D9, '.' } },
    { 0x4B, 1, 4, { 'k', 'K', '/', NK } }, { 0x4C, 1, 0, { 'l', 'L', '|', NK } },
    { 0x4D, 1, 0, { 'm', 'M', 0x221E, NK } }, { 0x4E, 1, 4, { 'n', 'N', '~', NK } },
    { 0x4F, 5, 0, { 'o', 'O', 0x153, 0x152 } }, { 0x50, 1, 0, { 'p', 'P', '%', 0x2030 } },
    { 0x51, 5, 0, { 'q', 'Q', 0x3B8, 0x3F4 } }, { 0x52, 1, 0, { 'r', 'R', 0xAE, NK } },
    { 0x53, 5, 0, { 's', 'S', 0xDF, 0x1E9E } }, { 0x54, 1, 0, { 't', 'T', '{', 0x2122 } },
    { 0x55, 5, 0, { 'u', 'U', 0xF9, 0xD9 } }, { 0x56, 1, 12, { 'v', 'V', 0xB8, 0x2DB } },
    { 0x57, 5, 0, { 'w', 'W', 0x292, 0x1B7 } }, { 0x58, 1, 0, { 'x', 'X', 0xA9, NK } },
    { 0x59, 1, 0, { 'y', 'Y', '}', NK } }, { 0x5A, 1, 0, { 'z', 'Z', 0xA3, NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 0, 0, { ';', '=', 0x2243, 0x2260 } },
    { 0xBB, 0, 0, { '+', 0xB1, 0x2020, 0x2021 } }, { 0xBC, 0, 8, { ',', '!', 0xA1, ',' } },
    { 0xBD, 0, 0, { '-', 0x2013, 0x2212, 0x2011 } }, { 0xBE, 0, 0, { '.', '?', 0xBF, NK } },
    { 0xBF, 0, 0, { ':', 0x2026, 0xB7, NK } }, { 0xC0, 0, 12, { '@', '#', 0x2D8, 0xB0 } },
    { 0xDB, 0, 0, { '/', '\\', 0xF7, 0x221A } }, { 0xDC, 0, 0, { '*', 0xBD, 0xD7, 0xBC } },
    { 0xDD, 0, 7, { '^', 0xA8, 0x2C7, NK } }, { 0xDE, 0, 8, { '\'', '"', 0xB0, 0x2DA } },
    { 0xE2, 0, 0, { '<', '>', 0x2A7D, 0x2A7E } }, { 0 }
};
static const struct layout_dead layout_frna_dead[] = {
    { ',', u"S\u0218T\u021As\u0219t\u021B ,,," },
    { '-', u"B\u0243D\u0110G\u01E4H\u0126I\u0197J\u0248L\u023DR\u024CT\u0166U\u0244Y\u024EZ\u01B5b\u0180d\u0111g\u01E5h\u0127j\u0249l\u019Ar\u024Dt\u0167y\u024Fz\u01B6 ---" },
    { '.', u"A\u1EA0B\u1E04D\u1E0CE\u1EB8H\u1E24I\u1ECAK\u1E32L\u1E36M\u1E42N\u1E46O\u1ECCR\u1E5AS\u1E62T\u1E6CU\u1EE4V\u1E7EW\u1E88Y\u1EF4Z\u1E92a\u1EA1b\u1E05d\u1E0De\u1EB9h\u1E25i\u1ECBk\u1E33l\u1E37m\u1E43n\u1E47o\u1ECDr\u1E5Bs\u1E63t\u1E6Du\u1EE5v\u1E7Fw\u1E89y\u1EF5z\u1E93 ..." },
    { '/', u"A\u023AC\u023BE\u0246L\u0141O\u00D8T\u023Ec\u023Ce\u0247l\u0142o\u00F8\u017F\u1E9C=\u2260\u2243\u2244<\u226E>\u226F\u2A7D\u2270\u2A7E\u2271 ///" },
    { '^', u"A\u00C2C\u0108E\u00CAG\u011CH\u0124I\u00CEJ\u0134O\u00D4S\u015CU\u00DBW\u0174Y\u0176Z\u1E90a\u00E2c\u0109e\u00EAg\u011Dh\u0125i\u00EEj\u0135o\u00F4s\u015Du\u00FBw\u0175y\u0177z\u1E910\u20701\u00B92\u00B23\u00B34\u20745\u20756\u20767\u20778\u20789\u2079 ^^^" },
    { '`', u"A\u00C0E\u00C8I\u00CCN\u01F8O\u00D2U\u00D9W\u1E80Y\u1EF2a\u00E0e\u00E8i\u00ECn\u01F9o\u00F2u\u00F9w\u1E81y\u1EF3 ```" },
    { '~', u"A\u00C3E\u1EBCI\u0128N\u00D1O\u00D5U\u0168V\u1E7CY\u1EF8a\u00E3e\u1EBDi\u0129n\u00F1o\u00F5u\u0169v\u1E7Dy\u1EF9-\u2243=\u2248<\u2272>\u2273 ~~~" },
    { 0xA4, u"A\u20B3B\u0E3FC\u20B5D\u20AFF\u20A3L\u20A4M\u2133P\u20A7R\u20B9S\u20B7T\u20AEb\u20BFc\u00A2d\u20ABe\u20A0f\u0192g\u20B2h\u20B4k\u20ADl\u20BAm\u20A5n\u20A6p\u20B1r\u20BDs\u20AAt\u20B8w\u20A9y\u00A5|\u20BE%\u20B0\u00AE\u20A8\u00C7\u20A1\u00E7\u20A2\u221E\u20BC \u00A4\u00A4\u00A4" },
    { 0xA8, u"A\u00C4E\u00CBH\u1E26I\u00CFO\u00D6U\u00DCW\u1E84X\u1E8CY\u0178a\u00E4e\u00EBh\u1E27i\u00EFo\u00F6t\u1E97u\u00FCw\u1E85x\u1E8Dy\u00FF \u00A8\u00A8\u00A8" },
    { 0xAF, u"A\u0100E\u0112G\u1E20I\u012AO\u014CU\u016AY\u0232a\u0101e\u0113g\u1E21i\u012Bo\u014Du\u016By\u0233\u00C6\u01E2\u00E6\u01E3 \u00AF\u00AF\u00AF" },
    { 0xB0, u"A\u0202E\u0206I\u020AO\u020ER\u0212U\u0216a\u0203e\u0207i\u020Bo\u020Fr\u0213u\u0217 \u00B0\u00B0\u00B0" },
    { 0xB4, u"A\u00C1C\u0106E\u00C9G\u01F4I\u00CDK\u1E30L\u0139M\u1E3EN\u0143O\u00D3P\u1E54R\u0154S\u015AU\u00DAW\u1E82Y\u00DDZ\u0179a\u00E1c\u0107e\u00E9g\u01F5i\u00EDk\u1E31l\u013Am\u1E3Fn\u0144o\u00F3p\u1E55r\u0155s\u015Bu\u00FAw\u1E83y\u00FDz\u017A\u00C6\u01FC\u00E6\u01FD \u00B4\u00B4\u00B4" },
    { 0xB5, u"A\u0391B\u0392C\u03A8D\u0394E\u0395F\u03A6G\u0393H\u0397I\u0399J\u039EK\u039AL\u039BM\u039CN\u039DO\u039FP\u03A0R\u03A1S\u03A3T\u03A4U\u0398V\u03A9X\u03A7Y\u03A5Z\u0396a\u03B1b\u03B2c\u03C8d\u03B4e\u03B5f\u03C6g\u03B3h\u03B7i\u03B9j\u03BEk\u03BAl\u03BBm\u03BCn\u03BDo\u03BFp\u03C0r\u03C1s\u03C3t\u03C4u\u03B8v\u03C9w\u03C2x\u03C7y\u03C5z\u03B6 \u00B5\u00B5\u00B5" },
    { 0xB8, u"C\u00C7D\u1E10E\u0228G\u0122H\u1E28K\u0136L\u013BN\u0145R\u0156S\u015ET\u0162c\u00E7d\u1E11e\u0229g\u0123h\u1E29k\u0137l\u013Cn\u0146r\u0157s\u015Ft\u0163 \u00B8\u00B8\u00B8" },
    { 0x17F, u"'\u02BC0\u00AB7\u203A8\u20399\u00BB<\u2264>\u2265D\u00D0E\u018FG\u014AI\u0130J\u0132T\u00DEa\u00AAd\u00F0e\u0259g\u014Bi\u0131j\u0133o\u00BAs\u017Ft\u00FE\u00A0\u2003\u2018\u201A\u2019\u2018\u00AB\u201E\u00BB\u201C \u017F\u017F\u017F" },
    { 0x2C7, u"A\u01CDC\u010CD\u010EE\u011AG\u01E6H\u021EI\u01CFK\u01E8L\u013DN\u0147O\u01D1R\u0158S\u0160T\u0164U\u01D3Z\u017D\u01B7\u01EEa\u01CEc\u010Dd\u010Fe\u011Bg\u01E7h\u021Fi\u01D0j\u01F0k\u01E9l\u013En\u0148o\u01D2r\u0159s\u0161t\u0165u\u01D4z\u017E\u0292\u01EF0\u20801\u20812\u20823\u20834\u20845\u20856\u20867\u20878\u20889\u2089 \u02C7\u02C7\u02C7" },
    { 0x2CD, u"B\u1E06D\u1E0EK\u1E34L\u1E3AN\u1E48R\u1E5ET\u1E6EZ\u1E94b\u1E07d\u1E0Fh\u1E96k\u1E35l\u1E3Bn\u1E49r\u1E5Ft\u1E6Fz\u1E95 \u02CD\u02CD\u02CD" },
    { 0x2D8, u"A\u0102E\u0114G\u011EI\u012CO\u014EU\u016Ca\u0103e\u0115g\u011Fi\u012Do\u014Fu\u016D \u02D8\u02D8\u02D8" },
    { 0x2D9, u"A\u0226B\u1E02C\u010AD\u1E0AE\u0116F\u1E1EG\u0120H\u1E22I\u0130L\u013FM\u1E40N\u1E44O\u022EP\u1E56R\u1E58S\u1E60T\u1E6AW\u1E86X\u1E8AY\u1E8EZ\u017Ba\u0227b\u1E03c\u010Bd\u1E0Be\u0117f\u1E1Fg\u0121h\u1E23i\u0131l\u0140m\u1E41n\u1E45o\u022Fp\u1E57r\u1E59s\u1E61t\u1E6Bw\u1E87x\u1E8By\u1E8Fz\u017C\u017F\u1E9B \u02D9\u02D9\u02D9" },
    { 0x2DA, u"A\u00C5U\u016Ea\u00E5u\u016Fw\u1E98y\u1E99 \u02DA\u02DA\u02DA" },
    { 0x2DB, u"A\u0104E\u0118I\u012EO\u01EAU\u0172a\u0105e\u0119i\u012Fo\u01EBu\u0173 \u02DB\u02DB\u02DB" },
    { 0x2DD, u"O\u0150U\u0170o\u0151u\u0171 \u02DD\u02DD\u02DD" },
    { 0x2F5, u"A\u0200E\u0204I\u0208O\u020CR\u0210U\u0214a\u0201e\u0205i\u0209o\u020Dr\u0211u\u0215 \u02F5\u02F5\u02F5" },
    { 0 }
};
static const uint16_t layout_frnb_scans[][2] = {
    { 0x10, 0x42 }, { 0x11, 0xBA }, { 0x12, 0x50 }, { 0x13, 0x4F }, { 0x14, 0xBF }, { 0x15, 0xDB }, { 0x16, 0x56 },
    { 0x17, 0x44 }, { 0x18, 0x4C }, { 0x19, 0x4A }, { 0x1A, 0x5A }, { 0x1B, 0x57 }, { 0x1F, 0x55 }, { 0x20, 0x49 },
    { 0x21, 0x45 }, { 0x22, 0xBC }, { 0x23, 0x43 }, { 0x24, 0x54 }, { 0x25, 0x53 }, { 0x26, 0x52 }, { 0x27, 0x4E },
    { 0x28, 0x4D }, { 0x29, 0xDE }, { 0x2C, 0xDD }, { 0x2D, 0x59 }, { 0x2E, 0x58 }, { 0x2F, 0xBE }, { 0x30, 0x4B },
    { 0x31, 0xC0 }, { 0x32, 0x51 }, { 0x33, 0x47 }, { 0x34, 0x48 }, { 0x35, 0x46 }, { 0xFFFF, 0 }
};
static const struct layout_key layout_frnb_keys[] = {
    { 0x20, 0, 0, { 0x20, 0x202F, '_', 0xA0 } }, { 0x30, 1, 0, { '*', '0', 0xD7, 0xBE } },
    { 0x31, 1, 0, { '"', '1', 0x2014, 0x201E } }, { 0x32, 1, 0, { 0xAB, '2', '<', 0x201C } },
    { 0x33, 1, 0, { 0xBB, '3', '>', 0x201D } }, { 0x34, 1, 0, { '(', '4', '[', 0x2A7D } },
    { 0x35, 1, 0, { ')', '5', ']', 0x2A7E } }, { 0x36, 1, 0, { '@', '6', '^', NK } },
    { 0x37, 1, 0, { '+', '7', 0xB1, NK } }, { 0x38, 1, 0, { '-', '8', 0x2212, 0xBC } },
    { 0x39, 1, 0, { '/', '9', 0xF7, 0xBD } }, { 0x41, 5, 0, { 'a', 'A', 0xE6, 0xC6 } },
    { 0x42, 1, 0, { 'b', 'B', '|', NK } }, { 0x43, 1, 4, { 'c', 'C', 0xB8, 0xA9 } },
    { 0x44, 1, 4, { 'd', 'D', 0x221E, NK } }, { 0x45, 1, 8, { 'e', 'E', 0x20AC, 0xA4 } },
    { 0x46, 1, 4, { 'f', 'F', 0x2DB, NK } }, { 0x47, 1, 4, { 'g', 'G', 0xB5, 0x2020 } },
    { 0x48, 1, 4, { 'h', 'H', '.', 0x2021 } }, { 0x49, 1, 12, { 'i', 'I', 0xA8, 0x2D9 } },
    { 0x4B, 1, 0, { 'k', 'K', '~', 0x2011 } }, { 0x4C, 1, 4, { 'l', 'L', '/', 0xA3 } },
    { 0x4D, 1, 4, { 'm', 'M', 0xAF, NK } }, { 0x4E, 1, 4, { 'n', 'N', '~', NK } },
    { 0x4F, 5, 0, { 'o', 'O', 0x153, 0x152 } }, { 0x50, 1, 0, { 'p', 'P', '&', 0xA7 } },
    { 0x51, 1, 4, { 'q', 'Q', 0x2DA, NK } }, { 0x52, 1, 4, { 'r', 'R', 0x2D8, 0xAE } },
    { 0x53, 1, 4, { 's', 'S', 0xDF, 0x17F } }, { 0x54, 1, 4, { 't', 'T', 0x1D49, 0x2122 } },
    { 0x55, 5, 0, { 'u', 'U', 0xF9, 0xD9 } }, { 0x56, 1, 4, { 'v', 'V', 0x2C7, NK } },
    { 0x58, 1, 0, { 'x', 'X', '}', 0x2019 } }, { 0x59, 1, 0, { 'y', 'Y', '{', 0x2018 } },
    { 0x5A, 1, 4, { 'z', 'Z', '-', NK } }, { 0x6E, 0, 0, { ',', ',', NK, NK } },
    { 0xBA, 1, 4, { 0xE9, 0xC9, 0xB4, NK } }, { 0xBB, 0, 0, { '%', '`', 0x2030, 0x2033 } },
    { 0xBC, 0, 8, { ',', ';', '\'', ',' } }, { 0xBD, 0, 0, { '=', 0xB0, 0x2260, 0x2032 } },
    { 0xBE, 0, 0, { '.', ':', 0x2026, 0xB7 } }, { 0xBF, 1, 4, { 0xE8, 0xC8, '`', '`' } },
    { 0xC0, 0, 0, { 0x2019, '?', 0xBF, NK } }, { 0xDB, 0, 1, { '^', '!', 0xA1, NK } },
    { 0xDC, 1, 0, { 0xE7, 0xC7, NK, NK } }, { 0xDD, 1, 0, { 0xE0, 0xC0, '\\', NK } },
    { 0xDE, 0, 0, { '$', '#', 0x2013, 0xB6 } }, { 0xE2, 1, 0, { 0xEA, 0xCA, '/', '^' } }, { 0 }
};
static const struct layout_dead layout_frnb_dead[] = {
    { ',', u"S\u0218T\u021As\u0219t\u021B ," },
    { '-', u"B\u0243D\u0110G\u01E4H\u0126I\u0197J\u0248L\u023DR\u024CT\u0166U\u0244Y\u024EZ\u01B5b\u0180d\u0111g\u01E5h\u0127j\u0249l\u019Ar\u024Dt\u0167y\u024Fz\u01B6 -" },
    { '.', u"A\u1EA0B\u1E04D\u1E0CE\u1EB8H\u1E24I\u1ECAK\u1E32L\u1E36M\u1E42N\u1E46O\u1ECCR\u1E5AS\u1E62T\u1E6CU\u1EE4V\u1E7EW\u1E88Y\u1EF4Z\u1E92a\u1EA1b\u1E05d\u1E0De\u1EB9h\u1E25i\u1ECBk\u1E33l\u1E37m\u1E43n\u1E47o\u1ECDr\u1E5Bs\u1E63t\u1E6Du\u1EE5v\u1E7Fw\u1E89y\u1EF5z\u1E93 ." },
    { '/', u"A\u023AC\u023BE\u0246L\u0141O\u00D8T\u023Ec\u023Ce\u0247l\u0142o\u00F8\u017F\u1E9C=\u2260\u2243\u2244<\u226E>\u226F\u2A7D\u2270\u2A7E\u2271 /" },
    { '^', u"A\u00C2C\u0108E\u00CAG\u011CH\u0124I\u00CEJ\u0134O\u00D4S\u015CU\u00DBW\u0174Y\u0176Z\u1E90a\u00E2c\u0109e\u00EAg\u011Dh\u0125i\u00EEj\u0135o\u00F4s\u015Du\u00FBw\u0175y\u0177z\u1E91 ^" },
    { '`', u"A\u00C0E\u00C8I\u00CCN\u01F8O\u00D2U\u00D9W\u1E80Y\u1EF2a\u00E0e\u00E8i\u00ECn\u01F9o\u00F2u\u00F9w\u1E81y\u1EF3 `" },
    { '~', u"A\u00C3E\u1EBCI\u0128N\u00D1O\u00D5U\u0168V\u1E7CY\u1EF8a\u00E3e\u1EBDi\u0129n\u00F1o\u00F5u\u0169v\u1E7Dy\u1EF9-\u2243=\u2248<\u2272>\u2273 ~" },
    { 0xA4, u"A\u20B3B\u0E3FC\u20B5D\u20AFF\u20A3L\u20A4M\u2133P\u20A7R\u20B9S\u20B7T\u20AEb\u20BFc\u00A2d\u20ABe\u20A0f\u0192g\u20B2h\u20B4k\u20ADl\u20BAm\u20A5n\u20A6p\u20B1r\u20BDs\u20AAt\u20B8w\u20A9y\u00A5|\u20BE%\u20B0\u00AE\u20A8\u00C7\u20A1\u00E7\u20A2\u221E\u20BC\u00A4\u00A4 \u00A4" },
    { 0xA8, u"A\u00C4E\u00CBH\u1E26I\u00CFO\u00D6U\u00DCW\u1E84X\u1E8CY\u0178a\u00E4e\u00EBh\u1E27i\u00EFo\u00F6t\u1E97u\u00FCw\u1E85x\u1E8Dy\u00FF \u00A8" },
    { 0xAF, u"A\u0100E\u0112G\u1E20I\u012AO\u014CU\u016AY\u0232a\u0101e\u0113g\u1E21i\u012Bo\u014Du\u016By\u0233\u00C6\u01E2\u00E6\u01E3 \u00AF" },
    { 0xB4, u"A\u00C1C\u0106E\u00C9G\u01F4I\u00CDK\u1E30L\u0139M\u1E3EN\u0143O\u00D3P\u1E54R\u0154S\u015AU\u00DAV\u01D7W\u1E82Y\u00DDZ\u0179\u00C6\u01FCa\u00E1c\u0107e\u00E9g\u01F5i\u00EDk\u1E31l\u013Am\u1E3Fn\u0144o\u00F3p\u1E55r\u0155s\u015Bu\u00FAv\u01D8w\u1E83y\u00FDz\u017A\u00E6\u01FD \u00B4" },
    { 0xB5, u"A\u0391B\u0392C\u03A8D\u0394E\u0395F\u03A6G\u0393H\u0397I\u0399J\u039EK\u039AL\u039BM\u039CN\u039DO\u039FP\u03A0R\u03A1S\u03A3T\u03A4U\u0398V\u03A9X\u03A7Y\u03A5Z\u0396a\u03B1b\u03B2c\u03C8d\u03B4e\u03B5f\u03C6g\u03B3h\u03B7i\u03B9j\u03BEk\u03BAl\u03BBm\u03BCn\u03BDo\u03BFp\u03C0r\u03C1s\u03C3t\u03C4u\u03B8v\u03C9w\u03C2x\u03C7y\u03C5z\u03B6 \u00B5" },
    { 0xB8, u"C\u00C7D\u1E10E\u0228G\u0122H\u1E28K\u0136L\u013BN\u0145R\u0156S\u015ET\u0162c\u00E7d\u1E11e\u0229g\u0123h\u1E29k\u0137l\u013Cn\u0146r\u0157s\u015Ft\u0163 \u00B8" },
    { 0xDF, u"\u00AB\u2039\u00BB\u203A-\u00ADd\u00F0D\u00D0j\u0133J\u0132e\u0259E\u018Fc\u03B8C\u03F4t\u00FET\u00DEs\u00DFS\u1E9E\u00DF\u00DF\u017F\u1E9En\u014BN\u014A\u00AF\u00BA\u2018\u02BB\u2019\u02BC\u02DB\u00AA\u202F\u2003 \u00DF" },
    { 0x2C7, u"A\u01CDC\u010CD\u010EE\u011AG\u01E6H\u021EI\u01CFK\u01E8L\u013DN\u0147O\u01D1R\u0158S\u0160T\u0164U\u01D3Z\u017D\u01B7\u01EEa\u01CEc\u010Dd\u010Fe\u011Bg\u01E7h\u021Fi\u01D0j\u01F0k\u01E9l\u013En\u0148o\u01D2r\u0159s\u0161t\u0165u\u01D4z\u017E\u0292\u01EF \u02C7" },
    { 0x2D8, u"A\u0102E\u0114G\u011EI\u012CO\u014EU\u016Ca\u0103e\u0115g\u011Fi\u012Do\u014Fu\u016D \u02D8" },
    { 0x2D9, u"A\u0226B\u1E02C\u010AD\u1E0AE\u0116F\u1E1EG\u0120H\u1E22I\u0130L\u013FM\u1E40N\u1E44O\u022EP\u1E56R\u1E58S\u1E60T\u1E6AW\u1E86X\u1E8AY\u1E8EZ\u017Ba\u0227b\u1E03c\u010Bd\u1E0Be\u0117f\u1E1Fg\u0121h\u1E23i\u0131l\u0140m\u1E41n\u1E45o\u022Fp\u1E57r\u1E59s\u1E61t\u1E6Bw\u1E87x\u1E8By\u1E8Fz\u017C\u017F\u1E9B \u02D9" },
    { 0x2DA, u"A\u00C5U\u016Ea\u00E5u\u016Fw\u1E98y\u1E99 \u02DA" },
    { 0x2DB, u"A\u0104E\u0118I\u012EO\u01EAU\u0172a\u0105e\u0119i\u012Fo\u01EBu\u0173 \u02DB" },
    { 0x1D49, u"0\u20701\u00B92\u00B23\u00B34\u20745\u20756\u20767\u20778\u20789\u2079(\u207D)\u207E+\u207A-\u207B=\u207C \u1D49" },
    { 0x221E, u"-\u221EV\u221A\u2A7D\u2264\u2A7E\u2265 \u221E" }, { 0 }
};
static const uint16_t layout_gr_scans[][2] = {
    { 0x0C, 0xDB }, { 0x0D, 0xDD }, { 0x15, 0x5A }, { 0x1A, 0xBA }, { 0x1B, 0xBB }, { 0x27, 0xC0 }, { 0x29, 0xDC },
    { 0x2B, 0xBF }, { 0x2C, 0x59 }, { 0x35, 0xBD }, { 0xFFFF, 0 }
};
static const struct layout_key layout_gr_keys[] = {
    { 0x30, 1, 0, { '0', '=', '}', NK } }, { 0x31, 1, 0, { '1', '!', NK, NK } },
    { 0x32, 1, 0, { '2', '"', 0xB2, NK } }, { 0x33, 1, 0, { '3', 0xA7, 0xB3, NK } },
    { 0x34, 1, 0, { '4', '$', NK, NK } }, { 0x35, 1, 0, { '5', '%', NK, NK } }, { 0x36, 1, 0, { '6', '&', NK, NK } },
    { 0x37, 1, 0, { '7', '/', '{', NK } }, { 0x38, 1, 0, { '8', '(', '[', NK } },
    { 0x39, 1, 0, { '9', ')', ']', NK } }, { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } },
    { 0x4D, 1, 0, { 'm', 'M', 0xB5, NK } }, { 0x51, 1, 0, { 'q', 'Q', '@', NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 1, 0, { 0xFC, 0xDC, NK, NK } },
    { 0xBB, 1, 0, { '+', '*', '~', NK } }, { 0xBC, 1, 0, { ',', ';', NK, NK } }, { 0xBE, 1, 0, { '.', ':', NK, NK } },
    { 0xBF, 1, 0, { '#', '\'', NK, NK } }, { 0xC0, 1, 0, { 0xF6, 0xD6, NK, NK } },
    { 0xDB, 1, 0, { 0xDF, '?', '\\', 0x1E9E } }, { 0xDC, 0, 1, { '^', 0xB0, NK, NK } },
    { 0xDD, 0, 3, { 0xB4, '`', NK, NK } }, { 0xDE, 1, 0, { 0xE4, 0xC4, NK, NK } },
    { 0xE2, 0, 0, { '<', '>', '|', NK } }, { 0 }
};
static const struct layout_dead layout_gr_dead[] = {
    { '^', u"a\u00E2e\u00EAi\u00EEo\u00F4u\u00FBA\u00C2E\u00CAI\u00CEO\u00D4U\u00DB ^" },
    { '`', u"a\u00E0e\u00E8i\u00ECo\u00F2u\u00F9A\u00C0E\u00C8I\u00CCO\u00D2U\u00D9 `" },
    { 0xB4, u"a\u00E1e\u00E9i\u00EDo\u00F3u\u00FAy\u00FDA\u00C1E\u00C9I\u00CDO\u00D3U\u00DAY\u00DD \u00B4" }, { 0 }
};
static const struct layout_key layout_gr1_keys[] = {
    { 0x30, 0, 0, { '0', '=', '}', '}' } }, { 0x32, 0, 0, { '2', '"', 0xB2, 0xB2 } },
    { 0x33, 0, 0, { '3', 0xA7, 0xB3, 0xB3 } }, { 0x36, 0, 0, { '6', '&', NK, NK } },
    { 0x37, 0, 0, { '7', '/', '{', '{' } }, { 0x38, 0, 0, { '8', '(', '[', '[' } },
    { 0x39, 0, 0, { '9', ')', ']', ']' } }, { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } },
    { 0x4D, 1, 0, { 'm', 'M', 0xB5, 0xB5 } }, { 0x51, 1, 0, { 'q', 'Q', '@', '@' } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 1, 0, { 0xFC, 0xDC, NK, NK } },
    { 0xBB, 0, 0, { '+', '*', '~', '~' } }, { 0xBC, 0, 0, { ',', ';', NK, NK } },
    { 0xBE, 0, 0, { '.', ':', NK, NK } }, { 0xBF, 0, 0, { '#', '\'', NK, NK } },
    { 0xC0, 1, 0, { 0xF6, 0xD6, NK, NK } }, { 0xDB, 0, 0, { 0xDF, '?', '\\', 0x1E9E } },
    { 0xDC, 0, 1, { '^', 0xB0, NK, NK } }, { 0xDD, 0, 3, { 0xB4, '`', NK, NK } },
    { 0xDE, 1, 0, { 0xE4, 0xC4, NK, NK } }, { 0xE2, 0, 0, { '<', '>', '|', '|' } }, { 0 }
};
static const struct layout_key layout_he_keys[] = {
    { 0x30, 0, 0, { '0', ')', 0xB0, NK } }, { 0x32, 0, 0, { '2', '@', 0xB2, NK } },
    { 0x33, 0, 0, { '3', '#', 0xB3, NK } }, { 0x34, 0, 0, { '4', '$', 0xA3, NK } },
    { 0x35, 0, 0, { '5', '%', 0xA7, NK } }, { 0x36, 0, 0, { '6', '^', 0xB6, NK } },
    { 0x38, 0, 0, { '8', '*', 0xA4, NK } }, { 0x39, 0, 0, { '9', '(', 0xA6, NK } },
    { 0x41, 1, 0, { 0x3B1, 0x391, NK, NK } }, { 0x42, 1, 0, { 0x3B2, 0x392, NK, NK } },
    { 0x43, 1, 0, { 0x3C8, 0x3A8, 0xA9, NK } }, { 0x44, 1, 0, { 0x3B4, 0x394, NK, NK } },
    { 0x45, 1, 0, { 0x3B5, 0x395, 0x20AC, NK } }, { 0x46, 1, 0, { 0x3C6, 0x3A6, NK, NK } },
    { 0x47, 1, 0, { 0x3B3, 0x393, NK, NK } }, { 0x48, 1, 0, { 0x3B7, 0x397, NK, NK } },
    { 0x49, 1, 0, { 0x3B9, 0x399, NK, NK } }, { 0x4A, 1, 0, { 0x3BE, 0x39E, NK, NK } },
    { 0x4B, 1, 0, { 0x3BA, 0x39A, NK, NK } }, { 0x4C, 1, 0, { 0x3BB, 0x39B, NK, NK } },
    { 0x4D, 1, 0, { 0x3BC, 0x39C, NK, NK } }, { 0x4E, 1, 0, { 0x3BD, 0x39D, NK, NK } },
    { 0x4F, 1, 0, { 0x3BF, 0x39F, NK, NK } }, { 0x50, 1, 0, { 0x3C0, 0x3A0, NK, NK } },
    { 0x51, 0, 0, { ';', ':', NK, NK } }, { 0x52, 1, 0, { 0x3C1, 0x3A1, 0xAE, NK } },
    { 0x53, 1, 0, { 0x3C3, 0x3A3, NK, NK } }, { 0x54, 1, 0, { 0x3C4, 0x3A4, NK, NK } },
    { 0x55, 1, 0, { 0x3B8, 0x398, NK, NK } }, { 0x56, 1, 0, { 0x3C9, 0x3A9, NK, NK } },
    { 0x57, 0, 2, { 0x3C2, 0x385, NK, NK } }, { 0x58, 1, 0, { 0x3C7, 0x3A7, NK, NK } },
    { 0x59, 1, 0, { 0x3C5, 0x3A5, 0xA5, NK } }, { 0x5A, 1, 0, { 0x3B6, 0x396, NK, NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 0, 7, { 0x384, 0xA8, 0x385, NK } },
    { 0xBB, 0, 0, { '=', '+', 0xBD, NK } }, { 0xBD, 0, 0, { '-', '_', 0xB1, NK } },
    { 0xDB, 0, 0, { '[', '{', 0xAB, NK } }, { 0xDC, 0, 0, { '\\', '|', 0xAC, NK } },
    { 0xDD, 0, 0, { ']', '}', 0xBB, NK } }, { 0xE2, 0, 0, { '<', '>', NK, NK } }, { 0 }
};
static const struct layout_dead layout_he_dead[] = {
    { 0xA8, u"\u03B9\u03CA\u03C5\u03CB\u0399\u03AA\u03A5\u03AB \u00A8" },
    { 0x384, u"\u03B1\u03AC\u03B5\u03AD\u03B9\u03AF\u03BF\u03CC\u03C5\u03CD\u03C9\u03CE\u03B7\u03AE\u0391\u0386\u0395\u0388\u0399\u038A\u039F\u038C\u03A5\u038E\u03A9\u038F\u0397\u0389 \u0384" },
    { 0x385, u"\u03B9\u0390\u03C5\u03B0 \u0385" }, { 0 }
};
static const struct layout_key layout_heb_keys[] = {
    { 0x30, 2, 0, { '0', '(', NK, NK } }, { 0xFF, 0, 0, { '0', 0x5C1, NK, NK } },
    { 0x31, 2, 0, { '1', '!', NK, NK } }, { 0xFF, 0, 0, { '1', 0x5B1, NK, NK } },
    { 0x32, 2, 0, { '2', '@', NK, NK } }, { 0xFF, 0, 0, { '2', 0x5B2, NK, NK } },
    { 0x33, 2, 0, { '3', '#', NK, NK } }, { 0xFF, 0, 0, { '3', 0x5B3, NK, NK } },
    { 0x34, 2, 0, { '4', '$', 0x20AA, NK } }, { 0xFF, 0, 0, { '4', 0x5B4, NK, NK } },
    { 0x35, 2, 0, { '5', '%', NK, NK } }, { 0xFF, 0, 0, { '5', 0x5B5, NK, NK } },
    { 0x36, 2, 0, { '6', '^', NK, NK } }, { 0xFF, 0, 0, { '6', 0x5B6, NK, NK } },
    { 0x37, 2, 0, { '7', '&', NK, NK } }, { 0xFF, 0, 0, { '7', 0x5B7, NK, NK } },
    { 0x38, 2, 0, { '8', '*', NK, NK } }, { 0xFF, 0, 0, { '8', 0x5B8, NK, NK } },
    { 0x39, 2, 0, { '9', ')', NK, NK } }, { 0xFF, 0, 0, { '9', 0x5C2, NK, NK } },
    { 0x41, 1, 0, { 0x5E9, 'A', NK, NK } }, { 0x42, 1, 0, { 0x5E0, 'B', NK, NK } },
    { 0x43, 1, 0, { 0x5D1, 'C', NK, NK } }, { 0x44, 1, 0, { 0x5D2, 'D', NK, NK } },
    { 0x45, 1, 0, { 0x5E7, 'E', 0x20AC, NK } }, { 0x46, 1, 0, { 0x5DB, 'F', NK, NK } },
    { 0x47, 1, 0, { 0x5E2, 'G', NK, NK } }, { 0x48, 1, 0, { 0x5D9, 'H', 0x5F2, NK } },
    { 0x49, 1, 0, { 0x5DF, 'I', NK, NK } }, { 0x4A, 1, 0, { 0x5D7, 'J', 0x5F1, NK } },
    { 0x4B, 1, 0, { 0x5DC, 'K', NK, NK } }, { 0x4C, 1, 0, { 0x5DA, 'L', NK, NK } },
    { 0x4D, 1, 0, { 0x5E6, 'M', NK, NK } }, { 0x4E, 1, 0, { 0x5DE, 'N', NK, NK } },
    { 0x4F, 1, 0, { 0x5DD, 'O', NK, NK } }, { 0x50, 1, 0, { 0x5E4, 'P', NK, NK } },
    { 0x51, 1, 0, { '/', 'Q', NK, NK } }, { 0x52, 1, 0, { 0x5E8, 'R', NK, NK } },
    { 0x53, 1, 0, { 0x5D3, 'S', NK, NK } }, { 0x54, 1, 0, { 0x5D0, 'T', NK, NK } },
    { 0x55, 1, 0, { 0x5D5, 'U', 0x5F0, NK } }, { 0x56, 1, 0, { 0x5D4, 'V', NK, NK } },
    { 0x57, 1, 0, { '\'', 'W', NK, NK } }, { 0x58, 1, 0, { 0x5E1, 'X', NK, NK } },
    { 0x59, 1, 0, { 0x5D8, 'Y', NK, NK } }, { 0x5A, 1, 0, { 0x5D6, 'Z', NK, NK } },
    { 0xBA, 2, 0, { 0x5E3, ':', NK, NK } }, { 0xFF, 0, 0, { ';', 0x5E3, NK, NK } },
    { 0xBB, 2, 0, { '=', '+', NK, NK } }, { 0xFF, 0, 0, { '=', 0x5BC, NK, NK } },
    { 0xBC, 2, 0, { 0x5EA, '>', NK, NK } }, { 0xFF, 0, 0, { ',', 0x5EA, NK, NK } },
    { 0xBD, 2, 0, { '-', '_', 0x5BF, NK } }, { 0xFF, 0, 0, { '-', 0x5B9, NK, NK } },
    { 0xBE, 2, 0, { 0x5E5, '<', NK, NK } }, { 0xFF, 0, 0, { '.', 0x5E5, NK, NK } },
    { 0xBF, 2, 0, { '.', '?', NK, NK } }, { 0xFF, 0, 0, { '/', '.', NK, NK } }, { 0xC0, 2, 0, { ';', '~', NK, NK } },
    { 0xFF, 0, 0, { ';', 0x5B0, NK, NK } }, { 0xDB, 2, 0, { ']', '}', NK, NK } },
    { 0xFF, 0, 0, { '[', ']', NK, NK } }, { 0xDC, 2, 0, { '\\', '|', NK, NK } },
    { 0xFF, 0, 0, { '\\', 0x5BB, NK, NK } }, { 0xDD, 2, 0, { '[', '{', NK, NK } },
    { 0xFF, 0, 0, { ']', '[', NK, NK } }, { 0xDE, 2, 0, { ',', '"', NK, NK } }, { 0xFF, 0, 0, { '\'', ',', NK, NK } },
    { 0 }
};
static const struct layout_key layout_hebl3_keys[] = {
    { 0x30, 0, 0, { '0', '(', 0x200F, NK } }, { 0x33, 0, 0, { '3', '#', 0x20AC, NK } },
    { 0x34, 0, 0, { '4', '$', 0x20AA, NK } }, { 0x35, 0, 0, { '5', '%', 0xB0, NK } },
    { 0x36, 0, 0, { '6', '^', 0x5AB, NK } }, { 0x37, 0, 0, { '7', '&', 0x5BD, NK } },
    { 0x38, 0, 0, { '8', '*', 0xD7, NK } }, { 0x39, 0, 0, { '9', ')', 0x200E, NK } },
    { 0x41, 1, 0, { 0x5E9, 'A', 0x5B0, NK } }, { 0x42, 1, 0, { 0x5E0, 'B', NK, 0x5C6 } },
    { 0x43, 1, 0, { 0x5D1, 'C', 0x5B1, 0x34F } }, { 0x44, 1, 0, { 0x5D2, 'D', NK, NK } },
    { 0x45, 1, 0, { 0x5E7, 'E', 0x5B8, NK } }, { 0x46, 1, 0, { 0x5DB, 'F', NK, NK } },
    { 0x47, 1, 0, { 0x5E2, 'G', 0x5F1, NK } }, { 0x48, 1, 0, { 0x5D9, 'H', 0x5F2, NK } },
    { 0x49, 1, 0, { 0x5DF, 'I', NK, NK } }, { 0x4A, 1, 0, { 0x5D7, 'J', 0x5B4, 0x200D } },
    { 0x4B, 1, 0, { 0x5DC, 'K', NK, NK } }, { 0x4C, 1, 0, { 0x5DA, 'L', 0x201D, 0x201C } },
    { 0x4D, 1, 0, { 0x5E6, 'M', 0x5B5, NK } }, { 0x4E, 1, 0, { 0x5DE, 'N', NK, 0x200C } },
    { 0x4F, 1, 0, { 0x5DD, 'O', NK, NK } }, { 0x50, 1, 0, { 0x5E4, 'P', 0x5B7, NK } },
    { 0x51, 1, 0, { '/', 'Q', 0x5C2, NK } }, { 0x52, 1, 0, { 0x5E8, 'R', 0x5B3, NK } },
    { 0x53, 1, 0, { 0x5D3, 'S', 0x5BC, NK } }, { 0x54, 1, 0, { 0x5D0, 'T', NK, NK } },
    { 0x55, 1, 0, { 0x5D5, 'U', 0x5B9, 0x5BA } }, { 0x56, 1, 0, { 0x5D4, 'V', NK, NK } },
    { 0x57, 1, 0, { '\'', 'W', 0x5C1, NK } }, { 0x58, 1, 0, { 0x5E1, 'X', 0x5B6, NK } },
    { 0x59, 1, 0, { 0x5D8, 'Y', 0x5F0, NK } }, { 0x5A, 1, 0, { 0x5D6, 'Z', NK, NK } },
    { 0xBA, 2, 0, { 0x5E3, ':', 0x201E, 0x201D } }, { 0xFF, 0, 0, { ';', 0x00, NK, NK } },
    { 0xBB, 0, 0, { '=', '+', 0x2013, NK } }, { 0xBC, 2, 0, { 0x5EA, '>', 0x2019, 0x2018 } },
    { 0xFF, 0, 0, { ',', 0x00, NK, NK } }, { 0xBD, 0, 0, { '-', '_', 0x5BE, NK } },
    { 0xBE, 2, 0, { 0x5E5, '<', 0x201A, 0x2019 } }, { 0xFF, 0, 0, { '.', 0x00, NK, NK } },
    { 0xBF, 2, 0, { '.', '?', 0xF7, NK } }, { 0xFF, 0, 0, { '/', 0x00, NK, NK } },
    { 0xC0, 0, 0, { ';', '~', 0x5F3, NK } }, { 0xDB, 0, 0, { ']', '}', 0x5B2, NK } },
    { 0xDC, 0, 0, { '\\', '|', 0x5BB, NK } }, { 0xDD, 0, 0, { '[', '{', 0x5BF, NK } },
    { 0xDE, 2, 0, { ',', '"', 0x5F4, NK } }, { 0xFF, 0, 0, { '\'', 0x00, NK, NK } }, { 0 }
};
static const uint16_t layout_hu_scans[][2] = {
    { 0x0B, 0xC0 }, { 0x0C, 0xBF }, { 0x15, 0x5A }, { 0x29, 0x30 }, { 0x2C, 0x59 }, { 0x35, 0xBD }, { 0xFFFF, 0 }
};
static const struct layout_key layout_hu_keys[] = {
    { 0x30, 0, 0, { '0', 0xA7, NK, NK } }, { 0x31, 0, 0, { '1', '\'', '~', NK } },
    { 0x32, 0, 4, { '2', '"', 0x2C7, NK } }, { 0x33, 0, 4, { '3', '+', '^', NK } },
    { 0x34, 0, 4, { '4', '!', 0x2D8, NK } }, { 0x35, 0, 4, { '5', '%', 0xB0, NK } },
    { 0x36, 0, 4, { '6', '/', 0x2DB, NK } }, { 0x37, 0, 0, { '7', '=', '`', NK } },
    { 0x38, 0, 4, { '8', '(', 0x2D9, NK } }, { 0x39, 0, 4, { '9', ')', 0xB4, NK } },
    { 0x41, 1, 0, { 'a', 'A', 0xE4, NK } }, { 0x42, 1, 0, { 'b', 'B', '{', NK } },
    { 0x43, 1, 0, { 'c', 'C', '&', NK } }, { 0x44, 1, 0, { 'd', 'D', 0x110, NK } },
    { 0x45, 1, 0, { 'e', 'E', 0xC4, NK } }, { 0x46, 1, 0, { 'f', 'F', '[', NK } },
    { 0x47, 1, 0, { 'g', 'G', ']', NK } }, { 0x49, 1, 0, { 'i', 'I', 0xCD, NK } },
    { 0x4A, 1, 0, { 'j', 'J', 0xED, NK } }, { 0x4B, 1, 0, { 'k', 'K', 0x142, NK } },
    { 0x4C, 1, 0, { 'l', 'L', 0x141, NK } }, { 0x4D, 1, 0, { 'm', 'M', '<', NK } },
    { 0x4E, 1, 0, { 'n', 'N', '}', NK } }, { 0x51, 1, 0, { 'q', 'Q', '\\', NK } },
    { 0x53, 1, 0, { 's', 'S', 0x111, NK } }, { 0x55, 1, 0, { 'u', 'U', 0x20AC, NK } },
    { 0x56, 1, 0, { 'v', 'V', '@', NK } }, { 0x57, 1, 0, { 'w', 'W', '|', NK } },
    { 0x58, 1, 0, { 'x', 'X', '#', NK } }, { 0x59, 1, 0, { 'y', 'Y', '>', NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 1, 0, { 0xE9, 0xC9, '$', NK } },
    { 0xBB, 1, 4, { 0xF3, 0xD3, 0xB8, NK } }, { 0xBC, 0, 0, { ',', '?', ';', NK } },
    { 0xBD, 0, 0, { '-', '_', '*', NK } }, { 0xBE, 0, 0, { '.', ':', '>', NK } },
    { 0xBF, 1, 4, { 0xFC, 0xDC, 0xA8, NK } }, { 0xC0, 1, 4, { 0xF6, 0xD6, 0x2DD, NK } },
    { 0xDB, 1, 0, { 0x151, 0x150, 0xF7, NK } }, { 0xDC, 1, 0, { 0x171, 0x170, 0xA4, NK } },
    { 0xDD, 1, 0, { 0xFA, 0xDA, 0xD7, NK } }, { 0xDE, 1, 0, { 0xE1, 0xC1, 0xDF, NK } },
    { 0xE2, 1, 0, { 0xED, 0xCD, '<', NK } }, { 0 }
};
static const struct layout_dead layout_hu_dead[] = {
    { '^', u"A\u00C2I\u00CEO\u00D4a\u00E2i\u00EEo\u00F4 ^" },
    { 0xA8, u"A\u00C4E\u00CBO\u00D6U\u00DCa\u00E4e\u00EBo\u00F6u\u00FC \u00A8" }, { 0xB0, u"U\u016Eu\u016F \u00B0" },
    { 0xB4, u"R\u0154A\u00C1L\u0139C\u0106E\u00C9I\u00CDN\u0143O\u00D3U\u00DAY\u00DDS\u015AZ\u0179r\u0155a\u00E1l\u013Ac\u0107e\u00E9i\u00EDn\u0144o\u00F3u\u00FAy\u00FDs\u015Bz\u017A \u00B4" },
    { 0xB8, u"S\u015EC\u00C7T\u0162s\u015Fc\u00E7t\u0163 \u00B8" },
    { 0x2C7, u"T\u0164Z\u017DC\u010CE\u011AD\u010ER\u0158S\u0160N\u0147t\u0165z\u017Ec\u010De\u011Bd\u010Fr\u0159s\u0161n\u0148 \u02C7" },
    { 0x2D8, u"A\u0102a\u0103 \u02D8" }, { 0x2D9, u"z\u017CZ\u017B \u02D9" },
    { 0x2DB, u"A\u0104E\u0118a\u0105e\u0119 \u02DB" }, { 0x2DD, u"O\u0150U\u0170o\u0151u\u0171 \u02DD" }, { 0 }
};
static const uint16_t layout_hu1_scans[][2] = {
    { 0x0B, 0xC0 }, { 0x29, 0x30 }, { 0xFFFF, 0 }
};
static const struct layout_key layout_hu1_keys[] = {
    { 0x30, 1, 0, { 0xED, 0xCD, '0', NK } }, { 0x31, 0, 0, { '1', '\'', '~', NK } },
    { 0x32, 0, 0, { '2', '"', 0x2C7, NK } }, { 0x33, 0, 0, { '3', '+', '^', NK } },
    { 0x34, 0, 0, { '4', '!', 0x2D8, NK } }, { 0x35, 0, 0, { '5', '%', 0xB0, NK } },
    { 0x36, 0, 0, { '6', '/', 0x2DB, NK } }, { 0x37, 0, 0, { '7', '=', '`', NK } },
    { 0x38, 0, 0, { '8', '(', 0x2D9, NK } }, { 0x39, 0, 0, { '9', ')', 0xB4, NK } },
    { 0x41, 1, 0, { 'a', 'A', 0xE4, NK } }, { 0x42, 1, 0, { 'b', 'B', '{', NK } },
    { 0x43, 1, 0, { 'c', 'C', '&', NK } }, { 0x44, 1, 0, { 'd', 'D', 0x110, NK } },
    { 0x45, 1, 0, { 'e', 'E', 0xC4, NK } }, { 0x46, 1, 0, { 'f', 'F', '[', NK } },
    { 0x47, 1, 0, { 'g', 'G', ']', NK } }, { 0x49, 1, 0, { 'i', 'I', 0xCD, NK } },
    { 0x4A, 1, 0, { 'j', 'J', 0xED, NK } }, { 0x4B, 1, 0, { 'k', 'K', 0x142, NK } },
    { 0x4C, 1, 0, { 'l', 'L', 0x141, NK } }, { 0x4D, 1, 0, { 'm', 'M', '<', NK } },
    { 0x4E, 1, 0, { 'n', 'N', '}', NK } }, { 0x51, 1, 0, { 'q', 'Q', '\\', NK } },
    { 0x52, 1, 0, { 'r', 'R', 0xA7, NK } }, { 0x53, 1, 0, { 's', 'S', 0x111, NK } },
    { 0x54, 1, 0, { 't', 'T', 0xA4, NK } }, { 0x55, 1, 0, { 'u', 'U', 0x20AC, NK } },
    { 0x56, 1, 0, { 'v', 'V', '@', NK } }, { 0x57, 1, 0, { 'w', 'W', '|', NK } },
    { 0x58, 1, 0, { 'x', 'X', '#', NK } }, { 0x5A, 1, 0, { 'z', 'Z', '>', NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 1, 0, { 0xE9, 0xC9, '$', NK } },
    { 0xBB, 1, 0, { 0xF3, 0xD3, NK, NK } }, { 0xBC, 0, 0, { ',', '?', ';', NK } },
    { 0xBD, 1, 0, { 0xFC, 0xDC, NK, NK } }, { 0xBE, 0, 0, { '.', ':', '>', NK } },
    { 0xBF, 0, 0, { '-', '_', '*', NK } }, { 0xC0, 1, 0, { 0xF6, 0xD6, 0x2DD, NK } },
    { 0xDB, 1, 0, { 0x151, 0x150, 0xF7, NK } }, { 0xDC, 1, 0, { 0x171, 0x170, '\\', NK } },
    { 0xDD, 1, 0, { 0xFA, 0xDA, 0xD7, NK } }, { 0xDE, 1, 0, { 0xE1, 0xC1, 0xDF, NK } },
    { 0xE2, 1, 0, { 0xED, 0xCD, '<', NK } }, { 0 }
};
static const struct layout_key layout_ic_keys[] = {
    { 0x30, 0, 0, { '0', '=', '}', NK } }, { 0x32, 0, 0, { '2', '"', NK, NK } },
    { 0x35, 0, 0, { '5', '%', 0x20AC, NK } }, { 0x36, 0, 0, { '6', '&', NK, NK } },
    { 0x37, 0, 0, { '7', '/', '{', NK } }, { 0x38, 0, 0, { '8', '(', '[', NK } },
    { 0x39, 0, 0, { '9', ')', ']', NK } }, { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } },
    { 0x4D, 1, 0, { 'm', 'M', 0xB5, NK } }, { 0x51, 1, 0, { 'q', 'Q', '@', NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 0, 0, { '\'', '?', '~', NK } },
    { 0xBB, 1, 0, { 0xF6, 0xD6, '\\', NK } }, { 0xBC, 0, 0, { ',', ';', NK, NK } },
    { 0xBD, 1, 0, { 0xFE, 0xDE, NK, NK } }, { 0xBE, 0, 0, { '.', ':', NK, NK } },
    { 0xBF, 0, 4, { '+', '*', '`', NK } }, { 0xC0, 1, 0, { 0xE6, 0xC6, NK, NK } },
    { 0xDB, 0, 0, { '-', '_', NK, NK } }, { 0xDC, 0, 3, { 0xB0, 0xA8, 0xB0, NK } },
    { 0xDD, 1, 0, { 0xF0, 0xD0, NK, NK } }, { 0xDE, 0, 5, { 0xB4, '\'', '^', NK } },
    { 0xE2, 0, 0, { '<', '>', '|', NK } }, { 0 }
};
static const struct layout_dead layout_ic_dead[] = {
    { '^', u"a\u00E2e\u00EAi\u00EEo\u00F4u\u00FBA\u00C2E\u00CAI\u00CEO\u00D4U\u00DB ^" },
    { '`', u"a\u00E0e\u00E8i\u00ECo\u00F2u\u00F9A\u00C0E\u00C8I\u00CCO\u00D2U\u00D9 `" },
    { 0xA8, u"a\u00E4e\u00EBi\u00EFo\u00F6u\u00FCy\u00FFA\u00C4E\u00CBI\u00CFO\u00D6U\u00DC \u00A8" },
    { 0xB0, u"a\u00E5A\u00C5 \u00B0" },
    { 0xB4, u"a\u00E1e\u00E9i\u00EDo\u00F3u\u00FAy\u00FDA\u00C1E\u00C9I\u00CDO\u00D3U\u00DAY\u00DD \u00B4" }, { 0 }
};
static const uint16_t layout_it_scans[][2] = {
    { 0x0C, 0xDB }, { 0x0D, 0xDD }, { 0x1A, 0xBA }, { 0x1B, 0xBB }, { 0x27, 0xC0 }, { 0x29, 0xDC }, { 0x2B, 0xBF },
    { 0x35, 0xBD }, { 0xFFFF, 0 }
};
static const struct layout_key layout_it_keys[] = {
    { 0x30, 0, 0, { '0', '=', NK, NK } }, { 0x32, 0, 0, { '2', '"', NK, NK } }, { 0x33, 0, 0, { '3', 0xA3, NK, NK } },
    { 0x35, 0, 0, { '5', '%', 0x20AC, NK } }, { 0x36, 0, 0, { '6', '&', NK, NK } },
    { 0x37, 0, 0, { '7', '/', NK, NK } }, { 0x38, 0, 0, { '8', '(', NK, NK } }, { 0x39, 0, 0, { '9', ')', NK, NK } },
    { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } }, { 0xBA, 0, 0, { 0xE8, 0xE9, '[', '{' } },
    { 0xBB, 0, 0, { '+', '*', ']', '}' } }, { 0xBC, 0, 0, { ',', ';', NK, NK } },
    { 0xBE, 0, 0, { '.', ':', NK, NK } }, { 0xBF, 0, 0, { 0xF9, 0xA7, NK, NK } },
    { 0xC0, 0, 0, { 0xF2, 0xE7, '@', NK } }, { 0xDB, 0, 0, { '\'', '?', NK, NK } },
    { 0xDD, 0, 0, { 0xEC, '^', NK, NK } }, { 0xDE, 0, 0, { 0xE0, 0xB0, '#', NK } },
    { 0xE2, 0, 0, { '<', '>', NK, NK } }, { 0 }
};
static const struct layout_key layout_it142_keys[] = {
    { 0x30, 0, 0, { '0', '=', '}', NK } }, { 0x32, 0, 0, { '2', '"', NK, NK } },
    { 0x33, 0, 0, { '3', 0xA3, '#', NK } }, { 0x35, 0, 0, { '5', '%', 0x20AC, NK } },
    { 0x36, 0, 0, { '6', '&', NK, NK } }, { 0x37, 0, 0, { '7', '/', '{', NK } },
    { 0x38, 0, 0, { '8', '(', '[', NK } }, { 0x39, 0, 0, { '9', ')', ']', NK } },
    { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } }, { 0x51, 1, 0, { 'q', 'Q', '@', NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 0, 0, { 0xE8, 0xE9, NK, NK } },
    { 0xBB, 0, 0, { '+', '*', '~', NK } }, { 0xBC, 0, 0, { ',', ';', NK, NK } }, { 0xBE, 0, 0, { '.', ':', NK, NK } },
    { 0xBF, 0, 0, { 0xF9, 0xA7, '`', NK } }, { 0xC0, 0, 0, { 0xF2, 0xE7, NK, NK } },
    { 0xDB, 0, 0, { '\'', '?', NK, NK } }, { 0xDD, 0, 0, { 0xEC, '^', NK, NK } },
    { 0xDE, 0, 0, { 0xE0, 0xB0, NK, NK } }, { 0xE2, 0, 0, { '<', '>', NK, NK } }, { 0 }
};
static const uint16_t layout_106_scans[][2] = {
    { 0x0D, 0xDE }, { 0x1A, 0xC0 }, { 0x1B, 0xDB }, { 0x27, 0xBB }, { 0x28, 0xBA }, { 0x29, 0xF3 }, { 0x2B, 0xDD },
    { 0x56, 0x00 }, { 0x5A, 0xFC }, { 0x5B, 0xFC }, { 0x5C, 0xFC }, { 0x5E, 0x00 }, { 0x5F, 0xFC }, { 0x62, 0x00 },
    { 0x63, 0x00 }, { 0x6F, 0x00 }, { 0x71, 0x00 }, { 0x73, 0xE2 }, { 0x79, 0x1C }, { 0x7B, 0x1D }, { 0x7D, 0xDC },
    { 0x7F, 0xEC }, { 0xFFFF, 0 }
};
static const struct layout_key layout_106_keys[] = {
    { 0x30, 0, 0, { '0', NK, NK, NK } }, { 0x32, 0, 0, { '2', '"', NK, NK } }, { 0x36, 0, 0, { '6', '&', NK, NK } },
    { 0x37, 0, 0, { '7', '\'', NK, NK } }, { 0x38, 0, 0, { '8', '(', NK, NK } }, { 0x39, 0, 0, { '9', ')', NK, NK } },
    { 0xBA, 0, 0, { ':', '*', NK, NK } }, { 0xBB, 0, 0, { ';', '+', NK, NK } }, { 0xBD, 0, 0, { '-', '=', NK, NK } },
    { 0xC0, 0, 0, { '@', '`', NK, NK } }, { 0xDE, 0, 0, { '^', '~', NK, NK } }, { 0xE2, 0, 0, { '\\', '_', NK, NK } },
    { 0 }
};
static const uint16_t layout_101a_scans[][2] = {
    { 0x61, 0xFB }, { 0x62, 0x2F }, { 0x63, 0x00 }, { 0x7F, 0xEC }, { 0xFFFF, 0 }
};
static const struct layout_key layout_la_keys[] = {
    { 0x30, 0, 0, { '0', '=', NK, NK } }, { 0x32, 0, 0, { '2', '"', NK, NK } }, { 0x36, 0, 0, { '6', '&', NK, NK } },
    { 0x37, 0, 0, { '7', '/', NK, NK } }, { 0x38, 0, 0, { '8', '(', NK, NK } }, { 0x39, 0, 0, { '9', ')', NK, NK } },
    { 0x51, 1, 0, { 'q', 'Q', '@', NK } }, { 0xBA, 0, 3, { 0xB4, 0xA8, NK, NK } },
    { 0xBB, 0, 0, { '+', '*', '~', NK } }, { 0xBC, 0, 0, { ',', ';', NK, NK } }, { 0xBE, 0, 0, { '.', ':', NK, NK } },
    { 0xBF, 0, 4, { '}', ']', '`', NK } }, { 0xC0, 1, 0, { 0xF1, 0xD1, NK, NK } },
    { 0xDB, 0, 0, { '\'', '?', '\\', NK } }, { 0xDC, 0, 0, { '|', 0xB0, 0xAC, NK } },
    { 0xDD, 0, 0, { 0xBF, 0xA1, NK, NK } }, { 0xDE, 0, 4, { '{', '[', '^', NK } },
    { 0xE2, 0, 0, { '<', '>', NK, NK } }, { 0 }
};
static const struct layout_dead layout_la_dead[] = {
    { '^', u"a\u00E2e\u00EAi\u00EEo\u00F4u\u00FBA\u00C2E\u00CAI\u00CEO\u00D4U\u00DB ^" },
    { '`', u"a\u00E0e\u00E8i\u00ECo\u00F2u\u00F9A\u00C0E\u00C8I\u00CCO\u00D2U\u00D9 `" },
    { 0xA8, u"a\u00E4e\u00EBi\u00EFo\u00F6u\u00FCy\u00FFA\u00C4E\u00CBI\u00CFO\u00D6U\u00DC \u00A8" },
    { 0xB4, u"a\u00E1e\u00E9i\u00EDo\u00F3u\u00FAy\u00FDA\u00C1E\u00C9I\u00CDO\u00D3U\u00DAY\u00DDC\u00C7c\u00E7 \u00B4" },
    { 0 }
};
static const struct layout_key layout_lv1_keys[] = {
    { 0x31, 0, 0, { '1', '!', 0xA0, NK } }, { 0x32, 0, 0, { '2', '@', 0xAB, NK } },
    { 0x33, 0, 0, { '3', '#', 0xBB, NK } }, { 0x34, 0, 0, { '4', '$', 0x20AC, 0xA7 } },
    { 0x35, 0, 0, { '5', '%', NK, 0xB0 } }, { 0x36, 0, 0, { '6', '^', 0x2019, NK } },
    { 0x37, 0, 0, { '7', '&', NK, 0xB1 } }, { 0x38, 0, 0, { '8', '*', NK, 0xD7 } },
    { 0x41, 5, 0, { 'a', 'A', 0x101, 0x100 } }, { 0x43, 5, 0, { 'c', 'C', 0x10D, 0x10C } },
    { 0x45, 5, 0, { 'e', 'E', 0x113, 0x112 } }, { 0x47, 5, 0, { 'g', 'G', 0x123, 0x122 } },
    { 0x49, 5, 0, { 'i', 'I', 0x12B, 0x12A } }, { 0x4B, 5, 0, { 'k', 'K', 0x137, 0x136 } },
    { 0x4C, 5, 0, { 'l', 'L', 0x13C, 0x13B } }, { 0x4E, 5, 0, { 'n', 'N', 0x146, 0x145 } },
    { 0x4F, 5, 0, { 'o', 'O', 0xF5, 0xD5 } }, { 0x52, 5, 0, { 'r', 'R', 0x157, 0x156 } },
    { 0x53, 5, 0, { 's', 'S', 0x161, 0x160 } }, { 0x55, 5, 0, { 'u', 'U', 0x16B, 0x16A } },
    { 0x5A, 5, 0, { 'z', 'Z', 0x17E, 0x17D } }, { 0xBD, 0, 0, { '-', '_', 0x2013, 0x2014 } },
    { 0xC0, 0, 8, { '`', '~', 0xAD, '~' } }, { 0xDC, 0, 4, { '\\', '|', 0xB0, NK } },
    { 0xDE, 0, 12, { '\'', '"', 0xB4, 0xA8 } }, { 0 }
};
static const struct layout_dead layout_lv1_dead[] = {
    { '~', u"o\u00F5O\u00D5 ~" }, { 0xA8, u"a\u00E4u\u00FCo\u00F6A\u00C4U\u00DCO\u00D6 \u00A8" },
    { 0xB0, u"a\u00E5A\u00C5e\u0117E\u0116z\u017CZ\u017Bg\u0121 \u00B0" },
    { 0xB4, u"n\u0144c\u0107o\u00F3e\u00E9s\u015Bz\u017AN\u0143C\u0106O\u00D3E\u00C9S\u015AZ\u0179 \u00B4" }, { 0 }
};
static const struct layout_key layout_lvst_keys[] = {
    { 0x31, 0, 0, { '1', '!', 0xA0, NK } }, { 0x32, 0, 0, { '2', '@', 0xAB, NK } },
    { 0x33, 0, 0, { '3', '#', 0xBB, NK } }, { 0x34, 0, 0, { '4', '$', 0x20AC, 0xA7 } },
    { 0x35, 0, 0, { '5', '%', NK, 0xB0 } }, { 0x36, 0, 0, { '6', '^', 0x2019, NK } },
    { 0x37, 0, 0, { '7', '&', NK, 0xB1 } }, { 0x38, 0, 0, { '8', '*', NK, 0xD7 } },
    { 0x41, 5, 0, { 'a', 'A', 0x101, 0x100 } }, { 0x43, 5, 0, { 'c', 'C', 0x10D, 0x10C } },
    { 0x45, 5, 0, { 'e', 'E', 0x113, 0x112 } }, { 0x47, 5, 0, { 'g', 'G', 0x123, 0x122 } },
    { 0x49, 5, 0, { 'i', 'I', 0x12B, 0x12A } }, { 0x4B, 5, 0, { 'k', 'K', 0x137, 0x136 } },
    { 0x4C, 5, 0, { 'l', 'L', 0x13C, 0x13B } }, { 0x4E, 5, 0, { 'n', 'N', 0x146, 0x145 } },
    { 0x4F, 5, 0, { 'o', 'O', 0x14D, 0x14C } }, { 0x52, 5, 0, { 'r', 'R', 0x157, 0x156 } },
    { 0x53, 5, 0, { 's', 'S', 0x161, 0x160 } }, { 0x55, 5, 0, { 'u', 'U', 0x16B, 0x16A } },
    { 0x5A, 5, 0, { 'z', 'Z', 0x17E, 0x17D } }, { 0x6E, 0, 0, { ',', ',', '.', '.' } },
    { 0xBD, 0, 0, { '-', '_', 0x2013, 0x2014 } }, { 0xC0, 0, 0, { '`', '~', 0xAD, NK } },
    { 0xDE, 0, 15, { '\'', '"', 0xB4, 0xA8 } }, { 0 }
};
static const struct layout_dead layout_lvst_dead[] = {
    { '"', u"a\u0100c\u010Ce\u0112g\u0122i\u012Ak\u0136l\u013Bn\u0145o\u014Cr\u0156s\u0160u\u016Az\u017D4\u00A75\u00B07\u00B18\u00D7-\x2014" u"A\u0100C\u010CE\u0112G\u0122I\u012AK\u0136L\u013BN\u0145O\u014CR\u0156S\u0160U\u016AZ\u017D$\u00A7%\u00B0&\u00B1*\u00D7_\x2014" u" \"" },
    { '\'', u"a\u0101c\u010De\u0113g\u0123i\u012Bk\u0137l\u013Cn\u0146o\u014Dr\u0157s\u0161u\u016Bz\u017E`\u00AD1\u00A02\u00AB3\u00BB6\u2019-\u2013A\u0100C\u010CE\u0112G\u0122I\u012AK\u0136L\u013BN\u0145O\u014CR\u0156S\u0160U\u016AZ\u017D$\u00A7%\u00B0&\u00B1*\u00D7_\x2014" u" '" },
    { 0xA8, u"a\u0100c\u010Ce\u0112g\u0122i\u012Ak\u0136l\u013Bn\u0145o\u014Cr\u0156s\u0160u\u016Az\u017D4\u00A75\u00B07\u00B18\u00D7-\x2014" u"A\u0100C\u010CE\u0112G\u0122I\u012AK\u0136L\u013BN\u0145O\u014CR\u0156S\u0160U\u016AZ\u017D$\u00A7%\u00B0&\u00B1*\u00D7_\x2014" u" \u00A8" },
    { 0xB4, u"a\u0101c\u010De\u0113g\u0123i\u012Bk\u0137l\u013Cn\u0146o\u014Dr\u0157s\u0161u\u016Bz\u017E`\u00AD1\u00A02\u00AB3\u00BB6\u2019-\u2013A\u0100C\u010CE\u0112G\u0122I\u012AK\u0136L\u013BN\u0145O\u014CR\u0156S\u0160U\u016AZ\u017D$\u00A7%\u00B0&\u00B1*\u00D7_\x2014" u" \u00B4" },
    { 0 }
};
static const struct layout_key layout_lt1_keys[] = {
    { 0x30, 0, 0, { '0', ')', '0', NK } }, { 0x31, 1, 0, { 0x105, 0x104, '1', '!' } },
    { 0x32, 1, 0, { 0x10D, 0x10C, '2', '@' } }, { 0x33, 1, 0, { 0x119, 0x118, '3', '#' } },
    { 0x34, 1, 0, { 0x117, 0x116, '4', '$' } }, { 0x35, 1, 0, { 0x12F, 0x12E, '5', '%' } },
    { 0x36, 1, 0, { 0x161, 0x160, '6', '^' } }, { 0x37, 1, 0, { 0x173, 0x172, '7', '&' } },
    { 0x38, 1, 0, { 0x16B, 0x16A, '8', '*' } }, { 0x39, 0, 0, { '9', '(', '9', NK } },
    { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } }, { 0x6E, 0, 0, { ',', ',', NK, NK } },
    { 0xBB, 1, 0, { 0x17E, 0x17D, '=', '+' } }, { 0 }
};
static const struct layout_key layout_lt_keys[] = {
    { 0x30, 0, 0, { ')', '0', '}', NK } }, { 0x31, 0, 0, { '!', '1', NK, NK } }, { 0x32, 0, 0, { '"', '2', NK, NK } },
    { 0x33, 0, 0, { '/', '3', NK, NK } }, { 0x34, 0, 0, { ';', '4', NK, NK } }, { 0x35, 0, 0, { ':', '5', NK, NK } },
    { 0x36, 0, 0, { ',', '6', NK, NK } }, { 0x37, 0, 0, { '.', '7', '{', NK } },
    { 0x38, 0, 0, { '?', '8', '[', NK } }, { 0x39, 0, 0, { '(', '9', ']', NK } },
    { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } }, { 0x51, 1, 0, { 0x105, 0x104, NK, NK } },
    { 0x57, 1, 0, { 0x17E, 0x17D, NK, NK } }, { 0x58, 1, 0, { 0x16B, 0x16A, NK, NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 1, 0, { 0x173, 0x172, NK, NK } },
    { 0xBB, 0, 0, { '+', '=', NK, NK } }, { 0xBC, 1, 0, { 0x10D, 0x10C, NK, NK } },
    { 0xBD, 0, 0, { '_', '-', NK, NK } }, { 0xBE, 1, 0, { 0x161, 0x160, NK, NK } },
    { 0xBF, 1, 0, { 0x119, 0x118, NK, NK } }, { 0xDB, 1, 0, { 0x12F, 0x12E, NK, NK } },
    { 0xDC, 0, 0, { '|', '\\', NK, NK } }, { 0xDD, 0, 0, { 0x201C, 0x201D, NK, NK } },
    { 0xDE, 1, 0, { 0x117, 0x116, NK, NK } }, { 0 }
};
static const uint16_t layout_sf_scans[][2] = {
    { 0x0C, 0xDB }, { 0x0D, 0xDD }, { 0x15, 0x5A }, { 0x1A, 0xBA }, { 0x1B, 0xC0 }, { 0x27, 0xDE }, { 0x28, 0xDC },
    { 0x29, 0xBF }, { 0x2B, 0xDF }, { 0x2C, 0x59 }, { 0x35, 0xBD }, { 0xFFFF, 0 }
};
static const struct layout_key layout_sf_keys[] = {
    { 0x30, 0, 0, { '0', '=', NK, NK } }, { 0x31, 0, 0, { '1', '+', 0xA6, NK } },
    { 0x32, 0, 0, { '2', '"', '@', NK } }, { 0x33, 0, 0, { '3', '*', '#', NK } },
    { 0x34, 0, 0, { '4', 0xE7, 0xB0, NK } }, { 0x35, 0, 0, { '5', '%', 0xA7, NK } },
    { 0x36, 0, 0, { '6', '&', 0xAC, NK } }, { 0x37, 0, 0, { '7', '/', '|', NK } },
    { 0x38, 0, 0, { '8', '(', 0xA2, NK } }, { 0x39, 0, 0, { '9', ')', NK, NK } },
    { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } }, { 0xBA, 0, 0, { 0xE8, 0xFC, '[', NK } },
    { 0xBB, 0, 0, { NK, NK, NK, NK } }, { 0xBC, 0, 0, { ',', ';', NK, NK } }, { 0xBE, 0, 0, { '.', ':', NK, NK } },
    { 0xBF, 0, 0, { 0xA7, 0xB0, NK, NK } }, { 0xC0, 0, 1, { 0xA8, '!', ']', NK } },
    { 0xDB, 0, 4, { '\'', '?', 0xB4, NK } }, { 0xDC, 0, 0, { 0xE0, 0xE4, '{', NK } },
    { 0xDD, 0, 7, { '^', '`', '~', NK } }, { 0xDE, 0, 0, { 0xE9, 0xF6, NK, NK } },
    { 0xDF, 0, 0, { '$', 0xA3, '}', NK } }, { 0xE2, 0, 0, { '<', '>', '\\', NK } }, { 0 }
};
static const struct layout_dead layout_sf_dead[] = {
    { '^', u"a\u00E2e\u00EAi\u00EEo\u00F4u\u00FBA\u00C2E\u00CAI\u00CEO\u00D4U\u00DB ^" },
    { '`', u"a\u00E0e\u00E8i\u00ECo\u00F2u\u00F9A\u00C0E\u00C8I\u00CCO\u00D2U\u00D9 `" },
    { '~', u"a\u00E3o\u00F5n\u00F1A\u00C3O\u00D5N\u00D1 ~" },
    { 0xA8, u"a\u00E4e\u00EBi\u00EFo\u00F6u\u00FCy\u00FFA\u00C4E\u00CBI\u00CFO\u00D6U\u00DC \"" },
    { 0xB4, u"a\u00E1e\u00E9i\u00EDo\u00F3u\u00FAy\u00FDA\u00C1E\u00C9I\u00CDO\u00D3U\u00DAY\u00DD \u00B4" }, { 0 }
};
static const struct layout_key layout_mac_keys[] = {
    { 0x32, 0, 0, { '2', 0x201E, NK, NK } }, { 0x33, 0, 0, { '3', 0x201C, NK, NK } },
    { 0x34, 0, 0, { '4', 0x2019, NK, NK } }, { 0x36, 0, 0, { '6', 0x2018, NK, NK } },
    { 0x41, 1, 0, { 0x430, 0x410, NK, NK } }, { 0x42, 1, 0, { 0x431, 0x411, '{', NK } },
    { 0x43, 1, 0, { 0x446, 0x426, NK, NK } }, { 0x44, 1, 0, { 0x434, 0x414, NK, NK } },
    { 0x45, 1, 0, { 0x435, 0x415, 0x20AC, NK } }, { 0x46, 1, 0, { 0x444, 0x424, '[', NK } },
    { 0x47, 1, 0, { 0x433, 0x413, ']', NK } }, { 0x48, 1, 0, { 0x445, 0x425, NK, NK } },
    { 0x49, 1, 0, { 0x438, 0x418, NK, NK } }, { 0x4A, 1, 0, { 0x458, 0x408, NK, NK } },
    { 0x4B, 1, 0, { 0x43A, 0x41A, NK, NK } }, { 0x4C, 1, 0, { 0x43B, 0x41B, NK, NK } },
    { 0x4D, 1, 0, { 0x43C, 0x41C, 0xA7, NK } }, { 0x4E, 1, 0, { 0x43D, 0x41D, '}', NK } },
    { 0x4F, 1, 0, { 0x43E, 0x41E, NK, NK } }, { 0x50, 1, 0, { 0x43F, 0x41F, NK, NK } },
    { 0x51, 1, 0, { 0x459, 0x409, NK, NK } }, { 0x52, 1, 0, { 0x440, 0x420, NK, NK } },
    { 0x53, 1, 0, { 0x441, 0x421, NK, NK } }, { 0x54, 1, 0, { 0x442, 0x422, NK, NK } },
    { 0x55, 1, 0, { 0x443, 0x423, NK, NK } }, { 0x56, 1, 0, { 0x432, 0x412, '@', NK } },
    { 0x57, 1, 0, { 0x45A, 0x40A, NK, NK } }, { 0x58, 1, 0, { 0x45F, 0x40F, NK, NK } },
    { 0x59, 1, 0, { 0x455, 0x405, NK, NK } }, { 0x5A, 1, 0, { 0x437, 0x417, NK, NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 1, 0, { 0x447, 0x427, 0x40B, NK } },
    { 0xBC, 0, 0, { ',', ';', NK, NK } }, { 0xBE, 0, 0, { '.', ':', NK, NK } },
    { 0xDB, 1, 0, { 0x448, 0x428, 0x402, NK } }, { 0xDC, 1, 0, { 0x436, 0x416, NK, NK } },
    { 0xDD, 1, 0, { 0x453, 0x403, 0x452, NK } }, { 0xDE, 1, 0, { 0x45C, 0x40C, 0x45B, NK } },
    { 0xE2, 1, 0, { 0x451, 0x401, NK, NK } }, { 0 }
};
static const struct layout_key layout_no_keys[] = {
    { 0x30, 0, 0, { '0', '=', '}', NK } }, { 0x32, 0, 0, { '2', '"', '@', NK } },
    { 0x33, 0, 0, { '3', '#', 0xA3, NK } }, { 0x34, 0, 0, { '4', 0xA4, '$', NK } },
    { 0x35, 0, 0, { '5', '%', 0x20AC, NK } }, { 0x36, 0, 0, { '6', '&', NK, NK } },
    { 0x37, 0, 0, { '7', '/', '{', NK } }, { 0x38, 0, 0, { '8', '(', '[', NK } },
    { 0x39, 0, 0, { '9', ')', ']', NK } }, { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } },
    { 0x4D, 1, 0, { 'm', 'M', 0xB5, NK } }, { 0x6E, 0, 0, { ',', ',', NK, NK } },
    { 0xBA, 0, 7, { 0xA8, '^', '~', NK } }, { 0xBB, 0, 0, { '+', '?', NK, NK } },
    { 0xBC, 0, 0, { ',', ';', NK, NK } }, { 0xBE, 0, 0, { '.', ':', NK, NK } }, { 0xBF, 0, 0, { '\'', '*', NK, NK } },
    { 0xC0, 1, 0, { 0xF8, 0xD8, NK, NK } }, { 0xDB, 0, 6, { '\\', '`', 0xB4, NK } },
    { 0xDC, 0, 0, { '|', 0xA7, NK, NK } }, { 0xDD, 1, 0, { 0xE5, 0xC5, NK, NK } },
    { 0xDE, 1, 0, { 0xE6, 0xC6, NK, NK } }, { 0xE2, 0, 0, { '<', '>', NK, NK } }, { 0 }
};
static const struct layout_key layout_pl_keys[] = {
    { 0x30, 0, 4, { '0', '=', 0x2DD, NK } }, { 0x31, 0, 0, { '1', '!', '~', NK } },
    { 0x32, 0, 4, { '2', '"', 0x2C7, NK } }, { 0x33, 0, 4, { '3', '#', '^', NK } },
    { 0x34, 0, 4, { '4', 0xA4, 0x2D8, NK } }, { 0x35, 0, 4, { '5', '%', 0xB0, NK } },
    { 0x36, 0, 4, { '6', '&', 0x2DB, NK } }, { 0x37, 0, 0, { '7', '/', '`', NK } },
    { 0x38, 0, 4, { '8', '(', 0xB7, NK } }, { 0x39, 0, 4, { '9', ')', 0xB4, NK } },
    { 0x42, 1, 0, { 'b', 'B', '{', NK } }, { 0x44, 1, 0, { 'd', 'D', 0x110, NK } },
    { 0x4D, 1, 0, { 'm', 'M', 0xA7, NK } }, { 0x4E, 1, 0, { 'n', 'N', '}', NK } },
    { 0x51, 1, 0, { 'q', 'Q', '\\', NK } }, { 0x53, 1, 0, { 's', 'S', 0x111, NK } },
    { 0x55, 1, 0, { 'u', 'U', 0x20AC, NK } }, { 0x56, 1, 0, { 'v', 'V', '@', NK } },
    { 0x57, 1, 0, { 'w', 'W', 0xA6, NK } }, { 0x6E, 0, 0, { ',', ',', NK, NK } },
    { 0xBA, 1, 0, { 0x142, 0x141, '$', NK } }, { 0xBB, 0, 4, { '+', '?', 0xA8, NK } },
    { 0xBC, 0, 0, { ',', ';', '<', NK } }, { 0xBE, 0, 0, { '.', ':', '>', NK } },
    { 0xBF, 0, 4, { '\'', '*', 0xB8, NK } }, { 0xC0, 0, 3, { 0x2DB, 0xB7, NK, NK } },
    { 0xDB, 0, 0, { 0x17C, 0x144, 0xF7, NK } }, { 0xDC, 0, 0, { 0xF3, 0x17A, NK, NK } },
    { 0xDD, 0, 0, { 0x15B, 0x107, 0xD7, NK } }, { 0xDE, 0, 0, { 0x105, 0x119, 0xDF, NK } },
    { 0xE2, 0, 0, { '<', '>', NK, NK } }, { 0 }
};
static const struct layout_dead layout_pl_dead[] = {
    { '^', u"A\u00C2I\u00CEO\u00D4a\u00E2i\u00EEo\u00F4 ^" },
    { 0xA8, u"A\u00C4E\u00CBO\u00D6U\u00DCa\u00E4e\u00EBo\u00F6u\u00FC \u00A8" }, { 0xB0, u"U\u016Eu\u016F \u00B0" },
    { 0xB4, u"R\u0154A\u00C1L\u0139C\u0106E\u00C9I\u00CDN\u0143O\u00D3U\u00DAY\u00DDS\u015AZ\u0179r\u0155a\u00E1l\u013Ac\u0107e\u00E9i\u00EDn\u0144o\u00F3u\u00FAy\u00FDs\u015Bz\u017A \u00B4" },
    { 0xB7, u"Z\u017Bz\u017C \u00B7" }, { 0xB8, u"S\u015EC\u00C7T\u0162s\u015Fc\u00E7t\u0163 \u00B8" },
    { 0x2C7, u"T\u0164Z\u017DC\u010CE\u011AD\u010ER\u0158S\u0160N\u0147t\u0165z\u017Ec\u010De\u011Bd\u010Fr\u0159s\u0161n\u0148 \u02C7" },
    { 0x2D8, u"A\u0102a\u0103 \u02D8" }, { 0x2DB, u"A\u0104E\u0118a\u0105e\u0119 \u02DB" },
    { 0x2DD, u"O\u0150U\u0170o\u0151u\u0171 \u02DD" }, { 0 }
};
static const struct layout_key layout_pl1_keys[] = {
    { 0x41, 5, 0, { 'a', 'A', 0x105, 0x104 } }, { 0x43, 5, 0, { 'c', 'C', 0x107, 0x106 } },
    { 0x45, 5, 0, { 'e', 'E', 0x119, 0x118 } }, { 0x4C, 5, 0, { 'l', 'L', 0x142, 0x141 } },
    { 0x4E, 5, 0, { 'n', 'N', 0x144, 0x143 } }, { 0x4F, 5, 0, { 'o', 'O', 0xF3, 0xD3 } },
    { 0x53, 5, 0, { 's', 'S', 0x15B, 0x15A } }, { 0x55, 1, 0, { 'u', 'U', 0x20AC, NK } },
    { 0x58, 5, 0, { 'x', 'X', 0x17A, 0x179 } }, { 0x5A, 5, 0, { 'z', 'Z', 0x17C, 0x17B } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xC0, 0, 2, { '`', '~', NK, NK } }, { 0 }
};
static const struct layout_dead layout_pl1_dead[] = {
    { '~', u"e\u0119o\u00F3a\u0105s\u015Bl\u0142z\u017Cx\u017Ac\u0107n\u0144E\u0118O\u00D3A\u0104S\u015AL\u0141Z\u017BX\u0179C\u0106N\u0143 ~" },
    { 0 }
};
static const uint16_t layout_po_scans[][2] = {
    { 0x0C, 0xDB }, { 0x0D, 0xDD }, { 0x1A, 0xBB }, { 0x1B, 0xBA }, { 0x27, 0xC0 }, { 0x29, 0xDC }, { 0x2B, 0xBF },
    { 0x35, 0xBD }, { 0xFFFF, 0 }
};
static const struct layout_key layout_po_keys[] = {
    { 0x30, 0, 0, { '0', '=', '}', NK } }, { 0x32, 0, 0, { '2', '"', '@', NK } },
    { 0x33, 0, 0, { '3', '#', 0xA3, NK } }, { 0x34, 0, 0, { '4', '$', 0xA7, NK } },
    { 0x35, 0, 0, { '5', '%', 0x20AC, NK } }, { 0x36, 0, 0, { '6', '&', NK, NK } },
    { 0x37, 0, 0, { '7', '/', '{', NK } }, { 0x38, 0, 0, { '8', '(', '[', NK } },
    { 0x39, 0, 0, { '9', ')', ']', NK } }, { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } },
    { 0xBA, 0, 3, { 0xB4, '`', ']', NK } }, { 0xBB, 0, 4, { '+', '*', 0xA8, NK } },
    { 0xBC, 0, 0, { ',', ';', NK, NK } }, { 0xBE, 0, 0, { '.', ':', NK, NK } }, { 0xBF, 0, 3, { '~', '^', NK, NK } },
    { 0xC0, 1, 0, { 0xE7, 0xC7, NK, NK } }, { 0xDB, 0, 0, { '\'', '?', NK, NK } },
    { 0xDD, 0, 0, { 0xAB, 0xBB, NK, NK } }, { 0xDE, 0, 0, { 0xBA, 0xAA, NK, NK } },
    { 0xE2, 0, 0, { '<', '>', NK, NK } }, { 0 }
};
static const struct layout_key layout_br_keys[] = {
    { 0x31, 0, 0, { '1', '!', 0xB9, NK } }, { 0x32, 0, 0, { '2', '@', 0xB2, NK } },
    { 0x33, 0, 0, { '3', '#', 0xB3, NK } }, { 0x34, 0, 0, { '4', '$', 0xA3, NK } },
    { 0x35, 0, 0, { '5', '%', 0xA2, NK } }, { 0x36, 0, 2, { '6', 0xA8, 0xAC, NK } },
    { 0x43, 1, 0, { 'c', 'C', 0x20A2, NK } }, { 0x45, 1, 0, { 'e', 'E', 0xB0, NK } },
    { 0x51, 1, 0, { 'q', 'Q', '/', NK } }, { 0x57, 1, 0, { 'w', 'W', '?', NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 1, 0, { 0xE7, 0xC7, NK, NK } },
    { 0xBB, 0, 0, { '=', '+', 0xA7, NK } }, { 0xBF, 0, 0, { ';', ':', NK, NK } },
    { 0xC0, 0, 0, { '\'', '"', NK, NK } }, { 0xC1, 0, 0, { '/', '?', 0xB0, NK } },
    { 0xC2, 0, 0, { '.', '.', NK, NK } }, { 0xDB, 0, 3, { 0xB4, '`', NK, NK } },
    { 0xDC, 0, 0, { ']', '}', 0xBA, NK } }, { 0xDD, 0, 0, { '[', '{', 0xAA, NK } },
    { 0xDE, 0, 3, { '~', '^', NK, NK } }, { 0 }
};
static const struct layout_key layout_ro_keys[] = {
    { 0x20, 0, 0, { 0x20, 0x20, 0x20, NK } }, { 0x30, 0, 4, { '0', '=', 0x2DD, NK } },
    { 0x31, 0, 0, { '1', '!', '~', NK } }, { 0x32, 0, 4, { '2', '"', 0x2C7, NK } },
    { 0x33, 0, 4, { '3', '#', '^', NK } }, { 0x34, 0, 4, { '4', 0xA4, 0x2D8, NK } },
    { 0x35, 0, 4, { '5', '%', 0xB0, NK } }, { 0x36, 0, 4, { '6', '&', 0x2DB, NK } },
    { 0x37, 0, 0, { '7', '/', '`', NK } }, { 0x38, 0, 4, { '8', '(', 0xB7, NK } },
    { 0x39, 0, 4, { '9', ')', 0xB4, NK } }, { 0x42, 1, 0, { 'b', 'B', '{', NK } },
    { 0x44, 1, 0, { 'd', 'D', 0x110, NK } }, { 0x4B, 1, 0, { 'k', 'K', 0x142, NK } },
    { 0x4C, 1, 0, { 'l', 'L', 0x141, NK } }, { 0x4D, 1, 0, { 'm', 'M', 0xA7, NK } },
    { 0x4E, 1, 0, { 'n', 'N', '}', NK } }, { 0x51, 1, 0, { 'q', 'Q', '\\', NK } },
    { 0x53, 1, 0, { 's', 'S', 0x111, NK } }, { 0x56, 1, 0, { 'v', 'V', '@', NK } },
    { 0x57, 1, 0, { 'w', 'W', '|', NK } }, { 0x6E, 0, 0, { ',', ',', NK, NK } },
    { 0xBA, 1, 0, { 0x15F, 0x15E, '$', NK } }, { 0xBB, 0, 4, { '\'', '*', 0xB8, NK } },
    { 0xBC, 0, 0, { ',', ';', '<', NK } }, { 0xBD, 0, 4, { '+', '?', 0xA8, NK } },
    { 0xBE, 0, 0, { '.', ':', '>', NK } }, { 0xBF, 0, 0, { '-', '_', NK, NK } }, { 0xC0, 0, 0, { ']', '[', NK, NK } },
    { 0xDB, 1, 0, { 0x103, 0x102, 0xF7, NK } }, { 0xDC, 1, 0, { 0xE2, 0xC2, NK, NK } },
    { 0xDD, 1, 0, { 0xEE, 0xCE, 0xD7, NK } }, { 0xDE, 1, 0, { 0x163, 0x162, 0xDF, NK } },
    { 0xE2, 0, 0, { '<', '>', 0x1C, NK } }, { 0 }
};
static const struct layout_dead layout_ro_dead[] = {
    { '^', u"a\u00E2i\u00EEo\u00F4A\u00C2I\u00CEO\u00D4 ^" },
    { 0xA8, u"a\u00E4e\u00EBu\u00FCo\u00F6A\u00C4E\u00CBU\u00DCO\u00D6 \u00A8" }, { 0xB0, u"u\u016FU\u016E \u00B0" },
    { 0xB4, u"n\u0144c\u0107y\u00FDa\u00E1s\u015Bl\u013Ae\u00E9r\u0155u\u00FAi\u00EDz\u017Ao\u00F3N\u0143C\u0106Y\u00DDA\u00C1S\u015AL\u0139E\u00C9R\u0154U\u00DAI\u00CDZ\u0179O\u00D3 \u00B4" },
    { 0xB7, u"z\u017CZ\u017B \u00B7" }, { 0xB8, u"c\u00E7s\u0219t\u0163C\u00C7S\u0218T\u0162 \u00B8" },
    { 0x2C7, u"n\u0148c\u010Dd\u010Fs\u0161l\u013Ee\u011Br\u0159t\u0165z\u017EN\u0147C\u010CD\u010ES\u0160L\u013DE\u011AR\u0158T\u0164Z\u017D \u02C7" },
    { 0x2D8, u"a\u0103A\u0102 \u02D8" }, { 0x2DB, u"a\u0105e\u0119A\u0104E\u0118 \u02DB" },
    { 0x2DD, u"u\u0171o\u0151U\u0170O\u0150 \u02DD" }, { 0 }
};
static const struct layout_key layout_ropr_keys[] = {
    { 0x30, 0, 4, { '0', ')', 0x2DD, NK } }, { 0x31, 0, 4, { '1', '!', '~', NK } },
    { 0x32, 0, 4, { '2', '@', 0x2C7, NK } }, { 0x33, 0, 4, { '3', '#', '^', NK } },
    { 0x34, 0, 4, { '4', '$', 0x2D8, NK } }, { 0x35, 0, 4, { '5', '%', 0xB0, NK } },
    { 0x36, 0, 4, { '6', '^', 0x2DB, NK } }, { 0x37, 0, 4, { '7', '&', '`', NK } },
    { 0x38, 0, 4, { '8', '*', 0x2D9, NK } }, { 0x39, 0, 4, { '9', '(', 0xB4, NK } },
    { 0x41, 5, 0, { 'a', 'A', 0x103, 0x102 } }, { 0x43, 1, 0, { 'c', 'C', 0xA9, NK } },
    { 0x44, 5, 0, { 'd', 'D', 0x111, 0x110 } }, { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } },
    { 0x49, 5, 0, { 'i', 'I', 0xEE, 0xCE } }, { 0x4C, 5, 0, { 'l', 'L', 0x142, 0x141 } },
    { 0x50, 1, 0, { 'p', 'P', 0xA7, NK } }, { 0x51, 5, 0, { 'q', 'Q', 0xE2, 0xC2 } },
    { 0x53, 5, 0, { 's', 'S', 0x219, 0x218 } }, { 0x54, 5, 0, { 't', 'T', 0x21B, 0x21A } },
    { 0x57, 1, 0, { 'w', 'W', 0xDF, NK } }, { 0x6E, 0, 0, { '.', '.', ',', ',' } },
    { 0xBB, 0, 4, { '=', '+', 0xB8, 0xB1 } }, { 0xBC, 0, 0, { ',', '<', 0xAB, NK } },
    { 0xBD, 0, 4, { '-', '_', 0xA8, 0x2013 } }, { 0xBE, 0, 0, { '.', '>', 0xBB, NK } },
    { 0xDB, 0, 0, { '[', '{', 0x201E, NK } }, { 0xDD, 0, 0, { ']', '}', 0x201D, NK } }, { 0 }
};
static const struct layout_dead layout_ropr_dead[] = {
    { '^', u"a\u00E2e\u00EAu\u00FBi\u00EEo\u00F4A\u00C2E\u00CAU\u00DBI\u00CEO\u00D4 ^" },
    { '`', u"a\u00E0e\u00E8u\u00F9i\u00ECo\u00F2A\u00C0E\u00C8U\u00D9I\u00CCO\u00D2 `" }, { '~', u" ~" },
    { 0xA8, u"a\u00E4e\u00EBu\u00FCi\u00EFy\u00FFo\u00F6A\u00C4E\u00CBU\u00DCI\u00CFY\u0178O\u00D6 \u00A8" },
    { 0xB0, u"u\u016FU\u016E \u00B0" },
    { 0xB4, u"n\u0144c\u0107z\u017Aa\u00E1s\u015Bl\u013Ae\u00E9r\u0155u\u00FAi\u00EDy\u00FDo\u00F3N\u0143C\u0106Z\u0179A\u00C1S\u015AL\u0139E\u00C9R\u0154U\u00DAI\u00CDY\u00DDO\u00D3 \u00B4" },
    { 0xB8, u"c\u00E7s\u015Ft\u0163C\u00C7S\u015ET\u0162 \u00B8" },
    { 0x2C7, u"n\u0148c\u010Dz\u017Ed\u010Fs\u0161l\u013Ee\u011Br\u0159t\u0165N\u0147C\u010CZ\u017DD\u010ES\u0160L\u013DE\u011AR\u0158T\u0164 \u02C7" },
    { 0x2D8, u"a\u0103A\u0102 \u02D8" }, { 0x2D9, u"z\u017CZ\u017B \u00B7" },
    { 0x2DB, u"a\u0105e\u0119A\u0104E\u0118 \u02DB" }, { 0x2DD, u"u\u0171o\u0151U\u0170O\u0150 \u02DD" }, { 0 }
};
static const struct layout_key layout_rost_keys[] = {
    { 0x30, 0, 4, { '0', ')', 0x2DD, NK } }, { 0x31, 0, 4, { '1', '!', '~', NK } },
    { 0x32, 0, 4, { '2', '@', 0x2C7, NK } }, { 0x33, 0, 4, { '3', '#', '^', NK } },
    { 0x34, 0, 4, { '4', '$', 0x2D8, NK } }, { 0x35, 0, 4, { '5', '%', 0xB0, NK } },
    { 0x36, 0, 4, { '6', '^', 0x2DB, NK } }, { 0x37, 0, 4, { '7', '&', '`', NK } },
    { 0x38, 0, 4, { '8', '*', 0x2D9, NK } }, { 0x39, 0, 4, { '9', '(', 0xB4, NK } },
    { 0x43, 1, 0, { 'c', 'C', 0xA9, NK } }, { 0x44, 5, 0, { 'd', 'D', 0x111, 0x110 } },
    { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } }, { 0x4C, 5, 0, { 'l', 'L', 0x142, 0x141 } },
    { 0x50, 1, 0, { 'p', 'P', 0xA7, NK } }, { 0x53, 1, 0, { 's', 'S', 0xDF, NK } },
    { 0x6E, 0, 0, { ',', ',', '.', '.' } }, { 0xBA, 1, 0, { 0x219, 0x218, ';', ':' } },
    { 0xBB, 0, 4, { '=', '+', 0xB8, 0xB1 } }, { 0xBC, 0, 0, { ',', ';', '<', 0xAB } },
    { 0xBD, 0, 4, { '-', '_', 0xA8, 0x2013 } }, { 0xBE, 0, 0, { '.', ':', '>', 0xBB } },
    { 0xC0, 0, 0, { 0x201E, 0x201D, '`', '~' } }, { 0xDB, 1, 0, { 0x103, 0x102, '[', '{' } },
    { 0xDC, 1, 0, { 0xE2, 0xC2, '\\', '|' } }, { 0xDD, 1, 0, { 0xEE, 0xCE, ']', '}' } },
    { 0xDE, 1, 0, { 0x21B, 0x21A, '\'', '"' } }, { 0 }
};
static const struct layout_key layout_ru_keys[] = {
    { 0x32, 0, 0, { '2', '"', NK, NK } }, { 0x33, 0, 0, { '3', 0x2116, NK, NK } },
    { 0x34, 0, 0, { '4', ';', NK, NK } }, { 0x36, 0, 0, { '6', ':', NK, NK } }, { 0x37, 0, 0, { '7', '?', NK, NK } },
    { 0x38, 0, 0, { '8', '*', 0x20BD, NK } }, { 0x41, 1, 0, { 0x444, 0x424, NK, NK } },
    { 0x42, 1, 0, { 0x438, 0x418, NK, NK } }, { 0x43, 1, 0, { 0x441, 0x421, NK, NK } },
    { 0x44, 1, 0, { 0x432, 0x412, NK, NK } }, { 0x45, 1, 0, { 0x443, 0x423, NK, NK } },
    { 0x46, 1, 0, { 0x430, 0x410, NK, NK } }, { 0x47, 1, 0, { 0x43F, 0x41F, NK, NK } },
    { 0x48, 1, 0, { 0x440, 0x420, NK, NK } }, { 0x49, 1, 0, { 0x448, 0x428, NK, NK } },
    { 0x4A, 1, 0, { 0x43E, 0x41E, NK, NK } }, { 0x4B, 1, 0, { 0x43B, 0x41B, NK, NK } },
    { 0x4C, 1, 0, { 0x434, 0x414, NK, NK } }, { 0x4D, 1, 0, { 0x44C, 0x42C, NK, NK } },
    { 0x4E, 1, 0, { 0x442, 0x422, NK, NK } }, { 0x4F, 1, 0, { 0x449, 0x429, NK, NK } },
    { 0x50, 1, 0, { 0x437, 0x417, NK, NK } }, { 0x51, 1, 0, { 0x439, 0x419, NK, NK } },
    { 0x52, 1, 0, { 0x43A, 0x41A, NK, NK } }, { 0x53, 1, 0, { 0x44B, 0x42B, NK, NK } },
    { 0x54, 1, 0, { 0x435, 0x415, NK, NK } }, { 0x55, 1, 0, { 0x433, 0x413, NK, NK } },
    { 0x56, 1, 0, { 0x43C, 0x41C, NK, NK } }, { 0x57, 1, 0, { 0x446, 0x426, NK, NK } },
    { 0x58, 1, 0, { 0x447, 0x427, NK, NK } }, { 0x59, 1, 0, { 0x43D, 0x41D, NK, NK } },
    { 0x5A, 1, 0, { 0x44F, 0x42F, NK, NK } }, { 0x6E, 0, 0, { ',', ',', NK, NK } },
    { 0xBA, 1, 0, { 0x436, 0x416, NK, NK } }, { 0xBC, 1, 0, { 0x431, 0x411, NK, NK } },
    { 0xBE, 1, 0, { 0x44E, 0x42E, NK, NK } }, { 0xBF, 0, 0, { '.', ',', NK, NK } },
    { 0xC0, 1, 0, { 0x451, 0x401, NK, NK } }, { 0xDB, 1, 0, { 0x445, 0x425, NK, NK } },
    { 0xDC, 0, 0, { '\\', '/', NK, NK } }, { 0xDD, 1, 0, { 0x44A, 0x42A, NK, NK } },
    { 0xDE, 1, 0, { 0x44D, 0x42D, NK, NK } }, { 0xE2, 0, 0, { '\\', '/', NK, NK } }, { 0 }
};
static const struct layout_key layout_ru1_keys[] = {
    { 0x30, 0, 0, { '%', '0', NK, NK } }, { 0x31, 0, 0, { 0x2116, '1', NK, NK } },
    { 0x32, 0, 0, { '-', '2', NK, NK } }, { 0x33, 0, 0, { '/', '3', NK, NK } }, { 0x34, 0, 0, { '"', '4', NK, NK } },
    { 0x35, 0, 0, { ':', '5', NK, NK } }, { 0x36, 0, 0, { ',', '6', NK, NK } }, { 0x37, 0, 0, { '.', '7', NK, NK } },
    { 0x38, 0, 0, { '_', '8', 0x20BD, NK } }, { 0x39, 0, 0, { '?', '9', NK, NK } },
    { 0x41, 1, 0, { 0x444, 0x424, NK, NK } }, { 0x42, 1, 0, { 0x438, 0x418, NK, NK } },
    { 0x43, 1, 0, { 0x441, 0x421, NK, NK } }, { 0x44, 1, 0, { 0x432, 0x412, NK, NK } },
    { 0x45, 1, 0, { 0x443, 0x423, NK, NK } }, { 0x46, 1, 0, { 0x430, 0x410, NK, NK } },
    { 0x47, 1, 0, { 0x43F, 0x41F, NK, NK } }, { 0x48, 1, 0, { 0x440, 0x420, NK, NK } },
    { 0x49, 1, 0, { 0x448, 0x428, NK, NK } }, { 0x4A, 1, 0, { 0x43E, 0x41E, NK, NK } },
    { 0x4B, 1, 0, { 0x43B, 0x41B, NK, NK } }, { 0x4C, 1, 0, { 0x434, 0x414, NK, NK } },
    { 0x4D, 1, 0, { 0x44C, 0x42C, NK, NK } }, { 0x4E, 1, 0, { 0x442, 0x422, NK, NK } },
    { 0x4F, 1, 0, { 0x449, 0x429, NK, NK } }, { 0x50, 1, 0, { 0x437, 0x417, NK, NK } },
    { 0x51, 1, 0, { 0x439, 0x419, NK, NK } }, { 0x52, 1, 0, { 0x43A, 0x41A, NK, NK } },
    { 0x53, 1, 0, { 0x44B, 0x42B, NK, NK } }, { 0x54, 1, 0, { 0x435, 0x415, NK, NK } },
    { 0x55, 1, 0, { 0x433, 0x413, NK, NK } }, { 0x56, 1, 0, { 0x43C, 0x41C, NK, NK } },
    { 0x57, 1, 0, { 0x446, 0x426, NK, NK } }, { 0x58, 1, 0, { 0x447, 0x427, NK, NK } },
    { 0x59, 1, 0, { 0x43D, 0x41D, NK, NK } }, { 0x5A, 1, 0, { 0x44F, 0x42F, NK, NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 1, 0, { 0x436, 0x416, NK, NK } },
    { 0xBB, 0, 0, { ';', '\\', NK, NK } }, { 0xBC, 1, 0, { 0x431, 0x411, NK, NK } },
    { 0xBD, 0, 0, { '!', '=', NK, NK } }, { 0xBE, 1, 0, { 0x44E, 0x42E, NK, NK } },
    { 0xBF, 1, 0, { 0x451, 0x401, NK, NK } }, { 0xC0, 0, 0, { '|', '+', NK, NK } },
    { 0xDB, 1, 0, { 0x445, 0x425, NK, NK } }, { 0xDC, 0, 0, { ')', '(', NK, NK } },
    { 0xDD, 1, 0, { 0x44A, 0x42A, NK, NK } }, { 0xDE, 1, 0, { 0x44D, 0x42D, NK, NK } },
    { 0xE2, 0, 0, { ')', '(', NK, NK } }, { 0 }
};
static const struct layout_key layout_ycc_keys[] = {
    { 0x30, 0, 0, { '0', '=', NK, NK } }, { 0x32, 0, 0, { '2', '"', NK, NK } }, { 0x36, 0, 0, { '6', '&', NK, NK } },
    { 0x37, 0, 0, { '7', '/', NK, NK } }, { 0x38, 0, 0, { '8', '(', NK, NK } }, { 0x39, 0, 0, { '9', ')', NK, NK } },
    { 0x41, 1, 0, { 0x430, 0x410, NK, NK } }, { 0x42, 1, 0, { 0x431, 0x411, NK, NK } },
    { 0x43, 1, 0, { 0x446, 0x426, NK, NK } }, { 0x44, 1, 0, { 0x434, 0x414, NK, NK } },
    { 0x45, 1, 0, { 0x435, 0x415, 0x20AC, NK } }, { 0x46, 1, 0, { 0x444, 0x424, NK, NK } },
    { 0x47, 1, 0, { 0x433, 0x413, NK, NK } }, { 0x48, 1, 0, { 0x445, 0x425, NK, NK } },
    { 0x49, 1, 0, { 0x438, 0x418, NK, NK } }, { 0x4A, 1, 0, { 0x458, 0x408, NK, NK } },
    { 0x4B, 1, 0, { 0x43A, 0x41A, NK, NK } }, { 0x4C, 1, 0, { 0x43B, 0x41B, NK, NK } },
    { 0x4D, 1, 0, { 0x43C, 0x41C, NK, NK } }, { 0x4E, 1, 0, { 0x43D, 0x41D, NK, NK } },
    { 0x4F, 1, 0, { 0x43E, 0x41E, NK, NK } }, { 0x50, 1, 0, { 0x43F, 0x41F, NK, NK } },
    { 0x51, 1, 0, { 0x459, 0x409, NK, NK } }, { 0x52, 1, 0, { 0x440, 0x420, NK, NK } },
    { 0x53, 1, 0, { 0x441, 0x421, NK, NK } }, { 0x54, 1, 0, { 0x442, 0x422, NK, NK } },
    { 0x55, 1, 0, { 0x443, 0x423, NK, NK } }, { 0x56, 1, 0, { 0x432, 0x412, NK, NK } },
    { 0x57, 1, 0, { 0x45A, 0x40A, NK, NK } }, { 0x58, 1, 0, { 0x45F, 0x40F, NK, NK } },
    { 0x59, 1, 0, { 0x437, 0x417, NK, NK } }, { 0x5A, 1, 0, { 0x455, 0x405, NK, NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 1, 0, { 0x447, 0x427, NK, NK } },
    { 0xBB, 0, 0, { '+', '*', NK, NK } }, { 0xBC, 0, 0, { ',', ';', '<', NK } },
    { 0xBD, 0, 1, { '\'', '?', NK, NK } }, { 0xBE, 0, 0, { '.', ':', '>', NK } },
    { 0xBF, 0, 0, { '-', '_', NK, NK } }, { 0xDB, 1, 0, { 0x448, 0x428, NK, NK } },
    { 0xDC, 1, 0, { 0x436, 0x416, NK, NK } }, { 0xDD, 1, 0, { 0x452, 0x402, NK, NK } },
    { 0xDE, 1, 0, { 0x45B, 0x40B, NK, NK } }, { 0xE2, 0, 0, { '<', '>', NK, NK } }, { 0 }
};
static const struct layout_dead layout_ycc_dead[] = {
    { '\'', u"\u0433\u0453\u043A\u045C\u0413\u0403\u041A\u040C '" }, { 0 }
};
static const struct layout_key layout_ycl_keys[] = {
    { 0x30, 0, 4, { '0', '=', 0x2DD, NK } }, { 0x31, 0, 0, { '1', '!', '~', NK } },
    { 0x32, 0, 4, { '2', '"', 0x2C7, NK } }, { 0x33, 0, 4, { '3', '#', '^', NK } },
    { 0x34, 0, 4, { '4', '$', 0x2D8, NK } }, { 0x35, 0, 4, { '5', '%', 0xB0, NK } },
    { 0x36, 0, 4, { '6', '&', 0x2DB, NK } }, { 0x37, 0, 0, { '7', '/', '`', NK } },
    { 0x38, 0, 4, { '8', '(', 0x2D9, NK } }, { 0x39, 0, 4, { '9', ')', 0xB4, NK } },
    { 0x42, 1, 0, { 'b', 'B', '{', NK } }, { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } },
    { 0x46, 1, 0, { 'f', 'F', '[', NK } }, { 0x47, 1, 0, { 'g', 'G', ']', NK } },
    { 0x4B, 1, 0, { 'k', 'K', 0x142, NK } }, { 0x4C, 1, 0, { 'l', 'L', 0x141, NK } },
    { 0x4D, 1, 0, { 'm', 'M', 0xA7, NK } }, { 0x4E, 1, 0, { 'n', 'N', '}', NK } },
    { 0x51, 1, 0, { 'q', 'Q', '\\', NK } }, { 0x56, 1, 0, { 'v', 'V', '@', NK } },
    { 0x57, 1, 0, { 'w', 'W', '|', NK } }, { 0x6E, 0, 0, { ',', ',', NK, NK } },
    { 0xBA, 1, 0, { 0x10D, 0x10C, NK, NK } }, { 0xBB, 0, 4, { '+', '*', 0xB8, NK } },
    { 0xBC, 0, 0, { ',', ';', '<', NK } }, { 0xBE, 0, 0, { '.', ':', '>', NK } },
    { 0xBF, 0, 4, { '\'', '?', 0xA8, NK } }, { 0xC0, 0, 1, { 0x201A, '~', NK, NK } },
    { 0xDB, 1, 0, { 0x161, 0x160, 0xF7, NK } }, { 0xDC, 1, 0, { 0x17E, 0x17D, 0xA4, NK } },
    { 0xDD, 1, 0, { 0x111, 0x110, 0xD7, NK } }, { 0xDE, 1, 0, { 0x107, 0x106, 0xDF, NK } },
    { 0xE2, 0, 0, { '<', '>', NK, NK } }, { 0 }
};
static const struct layout_dead layout_ycl_dead[] = {
    { '^', u"a\u00E2i\u00EEo\u00F4A\u00C2I\u00CEO\u00D4 ^" },
    { 0xA8, u"a\u00E4e\u00EBu\u00FCo\u00F6A\u00C4E\u00CBU\u00DCO\u00D6 \u00A8" }, { 0xB0, u"u\u016FU\u016E \u00B0" },
    { 0xB4, u"n\u0144c\u0107y\u00FDa\u00E1s\u015Bl\u013Ae\u00E9r\u0155u\u00FAi\u00EDz\u017Ao\u00F3N\u0143C\u0106Y\u00DDA\u00C1S\u015AL\u0139E\u00C9R\u0154U\u00DAI\u00CDZ\u0179O\u00D3 \u00B4" },
    { 0xB8, u"c\u00E7s\u015FC\u00C7S\u015E \u00B8" },
    { 0x2C7, u"n\u0148c\u010Dd\u010Fs\u0161l\u013Ee\u011Br\u0159t\u0165z\u017EN\u0147C\u010CD\u010ES\u0160L\u013DE\u011AR\u0158T\u0164Z\u017D \u02C7" },
    { 0x2D8, u"a\u0103A\u0102 \u02D8" }, { 0x2D9, u"z\u017CZ\u017B \u02D9" },
    { 0x2DB, u"a\u0105e\u0119A\u0104E\u0118 \u02DB" }, { 0x2DD, u"u\u0171o\u0151U\u0170O\u0150 \u02DD" },
    { 0x201A, u"c\u00E7s\u015FC\u00C7S\u015E \u201A" }, { 0 }
};
static const uint16_t layout_sl_scans[][2] = {
    { 0x0C, 0xBF }, { 0x0D, 0xDF }, { 0x15, 0x5A }, { 0x2C, 0x59 }, { 0x35, 0xBD }, { 0xFFFF, 0 }
};
static const struct layout_key layout_sl_keys[] = {
    { 0x30, 0, 4, { 0xE9, '0', 0x2DD, NK } }, { 0x31, 0, 0, { '+', '1', '~', NK } },
    { 0x32, 0, 4, { 0x13E, '2', 0x2C7, NK } }, { 0x33, 0, 4, { 0x161, '3', '^', NK } },
    { 0x34, 0, 4, { 0x10D, '4', 0x2D8, NK } }, { 0x35, 0, 4, { 0x165, '5', 0xB0, NK } },
    { 0x36, 0, 4, { 0x17E, '6', 0x2DB, NK } }, { 0x37, 0, 0, { 0xFD, '7', '`', NK } },
    { 0x38, 0, 4, { 0xE1, '8', 0x2D9, NK } }, { 0x39, 0, 4, { 0xED, '9', 0xB4, NK } },
    { 0x42, 1, 0, { 'b', 'B', '{', NK } }, { 0x43, 1, 0, { 'c', 'C', '&', NK } },
    { 0x44, 1, 0, { 'd', 'D', 0x110, NK } }, { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } },
    { 0x46, 1, 0, { 'f', 'F', '[', NK } }, { 0x47, 1, 0, { 'g', 'G', ']', NK } },
    { 0x4B, 1, 0, { 'k', 'K', 0x142, NK } }, { 0x4C, 1, 0, { 'l', 'L', 0x141, NK } },
    { 0x4E, 1, 0, { 'n', 'N', '}', NK } }, { 0x50, 1, 0, { 'p', 'P', '\'', NK } },
    { 0x51, 1, 0, { 'q', 'Q', '\\', NK } }, { 0x53, 1, 0, { 's', 'S', 0x111, NK } },
    { 0x56, 1, 0, { 'v', 'V', '@', NK } }, { 0x57, 1, 0, { 'w', 'W', '|', NK } },
    { 0x58, 1, 0, { 'x', 'X', '#', NK } }, { 0x59, 1, 0, { 'y', 'Y', '>', NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 0, 0, { 0xF4, '"', '$', NK } }, { 0xBB, 0, 0, { NK, NK, NK, NK } },
    { 0xBC, 0, 0, { ',', '?', '<', NK } }, { 0xBD, 0, 0, { '-', '_', '*', NK } },
    { 0xBE, 0, 0, { '.', ':', '>', NK } }, { 0xBF, 0, 4, { '=', '%', 0xA8, NK } },
    { 0xC0, 0, 2, { ';', 0xB0, NK, NK } }, { 0xDB, 0, 0, { 0xFA, '/', 0xF7, NK } },
    { 0xDC, 0, 0, { 0x148, ')', 0xA4, NK } }, { 0xDD, 0, 0, { 0xE4, '(', 0xD7, NK } },
    { 0xDE, 0, 0, { 0xA7, '!', 0xDF, NK } }, { 0xDF, 0, 7, { 0xB4, 0x2C7, 0xB8, NK } },
    { 0xE2, 0, 0, { '&', '*', '<', NK } }, { 0 }
};
static const struct layout_dead layout_sl_dead[] = {
    { '^', u"a\u00E2i\u00EEo\u00F4A\u00C2I\u00CEO\u00D4 ^" },
    { 0xA8, u"a\u00E4A\u00C4o\u00F6O\u00D6u\u00FCU\u00DC \u00A8" }, { 0xB0, u"u\u016FU\u016E \u00B0" },
    { 0xB4, u"a\u00E1A\u00C1c\u0107C\u0106e\u00E9E\u00C9i\u00EDI\u00CDl\u013AL\u0139n\u0144N\u0143o\u00F3O\u00D3r\u0155R\u0154s\u015BS\u015Au\u00FAU\u00DAy\u00FDY\u00DDz\u017AZ\u0179 \u00B4" },
    { 0xB8, u"c\u00E7C\u00C7s\u015FS\u015Et\u0163T\u0162 \u00B8" },
    { 0x2C7, u"c\u010DC\u010Cd\u010FD\u010Ee\u011BE\u011Al\u013EL\u013Dn\u0148N\u0147r\u0159R\u0158s\u0161S\u0160t\u0165T\u0164z\u017EZ\u017D \u02C7" },
    { 0x2D8, u"a\u0103A\u0102 \u02D8" }, { 0x2D9, u"z\u017CZ\u017B \u00B7" },
    { 0x2DB, u"a\u0105A\u0104e\u0119E\u0118 \u02DB" }, { 0x2DD, u"o\u0151O\u0150u\u0171U\u0170 \u02DD" }, { 0 }
};
static const struct layout_key layout_sl1_keys[] = {
    { 0x30, 0, 4, { 0xE9, '0', 0x2DD, NK } }, { 0x31, 0, 0, { '+', '1', '~', NK } },
    { 0x32, 0, 4, { 0x13E, '2', 0x2C7, NK } }, { 0x33, 0, 4, { 0x161, '3', '^', NK } },
    { 0x34, 0, 4, { 0x10D, '4', 0x2D8, NK } }, { 0x35, 0, 4, { 0x165, '5', 0xB0, NK } },
    { 0x36, 0, 4, { 0x17E, '6', 0x2DB, NK } }, { 0x37, 0, 0, { 0xFD, '7', '`', NK } },
    { 0x38, 0, 4, { 0xE1, '8', 0x2D9, NK } }, { 0x39, 0, 4, { 0xED, '9', 0xB4, NK } },
    { 0x42, 1, 0, { 'b', 'B', '{', NK } }, { 0x43, 1, 0, { 'c', 'C', '&', NK } },
    { 0x44, 1, 0, { 'd', 'D', 0x110, NK } }, { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } },
    { 0x46, 1, 0, { 'f', 'F', '[', NK } }, { 0x47, 1, 0, { 'g', 'G', ']', NK } },
    { 0x4B, 1, 0, { 'k', 'K', 0x142, NK } }, { 0x4C, 1, 0, { 'l', 'L', 0x141, NK } },
    { 0x4E, 1, 0, { 'n', 'N', '}', NK } }, { 0x50, 1, 0, { 'p', 'P', '\'', NK } },
    { 0x51, 1, 0, { 'q', 'Q', '\\', NK } }, { 0x53, 1, 0, { 's', 'S', 0x111, NK } },
    { 0x56, 1, 0, { 'v', 'V', '@', NK } }, { 0x57, 1, 0, { 'w', 'W', '|', NK } },
    { 0x58, 1, 0, { 'x', 'X', '#', NK } }, { 0x5A, 1, 0, { 'z', 'Z', '>', NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 0, 0, { 0xF4, '"', '$', NK } },
    { 0xBB, 0, 7, { 0xB4, 0x2C7, 0xB8, NK } }, { 0xBC, 0, 0, { ',', '?', '<', NK } },
    { 0xBD, 0, 4, { '=', '%', 0xA8, NK } }, { 0xBE, 0, 0, { '.', ':', '>', NK } },
    { 0xBF, 0, 0, { '-', '_', '*', NK } }, { 0xC0, 0, 2, { ';', 0xB0, NK, NK } },
    { 0xDB, 0, 0, { 0xFA, '/', 0xF7, NK } }, { 0xDC, 0, 0, { 0x148, ')', 0xA4, NK } },
    { 0xDD, 0, 0, { 0xE4, '(', 0xD7, NK } }, { 0xDE, 0, 0, { 0xA7, '!', 0xDF, NK } },
    { 0xE2, 0, 0, { '&', '*', '<', NK } }, { 0 }
};
static const struct layout_key layout_sp_keys[] = {
    { 0x30, 0, 0, { '0', '=', NK, NK } }, { 0x31, 0, 0, { '1', '!', '|', NK } },
    { 0x32, 0, 0, { '2', '"', '@', NK } }, { 0x33, 0, 0, { '3', 0xB7, '#', NK } },
    { 0x34, 0, 4, { '4', '$', '~', NK } }, { 0x35, 0, 0, { '5', '%', 0x20AC, NK } },
    { 0x36, 0, 0, { '6', '&', 0xAC, NK } }, { 0x37, 0, 0, { '7', '/', NK, NK } },
    { 0x38, 0, 0, { '8', '(', NK, NK } }, { 0x39, 0, 0, { '9', ')', NK, NK } },
    { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } }, { 0xBA, 0, 3, { '`', '^', '[', NK } },
    { 0xBB, 0, 0, { '+', '*', ']', NK } }, { 0xBC, 0, 0, { ',', ';', NK, NK } }, { 0xBE, 0, 0, { '.', ':', NK, NK } },
    { 0xBF, 1, 0, { 0xE7, 0xC7, '}', NK } }, { 0xC0, 1, 0, { 0xF1, 0xD1, NK, NK } },
    { 0xDB, 0, 0, { '\'', '?', NK, NK } }, { 0xDC, 0, 0, { 0xBA, 0xAA, '\\', NK } },
    { 0xDD, 0, 0, { 0xA1, 0xBF, NK, NK } }, { 0xDE, 0, 3, { 0xB4, 0xA8, '{', NK } },
    { 0xE2, 0, 0, { '<', '>', NK, NK } }, { 0 }
};
static const struct layout_dead layout_sp_dead[] = {
    { '^', u"a\u00E2e\u00EAi\u00EEo\u00F4u\u00FBA\u00C2E\u00CAI\u00CEO\u00D4U\u00DB ^" },
    { '`', u"a\u00E0e\u00E8i\u00ECo\u00F2u\u00F9A\u00C0E\u00C8I\u00CCO\u00D2U\u00D9 `" },
    { '~', u"a\u00E3n\u00F1o\u00F5A\u00C3N\u00D1O\u00D5 ~" },
    { 0xA8, u"a\u00E4e\u00EBi\u00EFo\u00F6u\u00FCy\u00FFA\u00C4E\u00CBI\u00CFO\u00D6U\u00DC \u00A8" },
    { 0xB4, u"a\u00E1e\u00E9i\u00EDo\u00F3u\u00FAy\u00FDA\u00C1E\u00C9I\u00CDO\u00D3U\u00DAY\u00DD \u00B4" }, { 0 }
};
static const uint16_t layout_es_scans[][2] = {
    { 0x0D, 0xDB }, { 0x1A, 0xDD }, { 0x1B, 0xBA }, { 0x27, 0xC0 }, { 0x29, 0xDC }, { 0x2B, 0xBF }, { 0x35, 0xDF },
    { 0xFFFF, 0 }
};
static const struct layout_key layout_es_keys[] = {
    { 0x30, 0, 0, { '0', 0x20A7, '\\', NK } }, { 0x31, 0, 0, { '1', 0xAA, '|', NK } },
    { 0x32, 0, 0, { '2', '"', '@', NK } }, { 0x33, 0, 0, { '3', '/', '#', NK } },
    { 0x34, 0, 0, { '4', '(', 0xBC, NK } }, { 0x35, 0, 0, { '5', ')', 0xBD, NK } },
    { 0x36, 0, 0, { '6', 0xA1, 0xAC, NK } }, { 0x37, 0, 0, { '7', '!', '_', NK } },
    { 0x38, 0, 0, { '8', 0xBF, '#', NK } }, { 0x39, 0, 0, { '9', '?', 0xA7, NK } },
    { 0x41, 1, 0, { 'a', 'A', '$', NK } }, { 0x44, 1, 0, { 'd', 'D', '@', NK } },
    { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } }, { 0x46, 1, 0, { 'f', 'F', '[', NK } },
    { 0x47, 1, 0, { 'g', 'G', ']', NK } }, { 0x48, 1, 0, { 'h', 'H', '|', NK } },
    { 0x4A, 1, 0, { 'j', 'J', 0xA3, NK } }, { 0x4B, 1, 0, { 'k', 'K', 0xB1, NK } },
    { 0x53, 1, 0, { 's', 'S', '&', NK } }, { 0xBA, 0, 3, { '`', '`', ']', NK } }, { 0xBB, 0, 0, { NK, NK, NK, NK } },
    { 0xBC, 0, 0, { ',', ';', NK, NK } }, { 0xBD, 0, 0, { '-', '+', '*', NK } },
    { 0xBE, 0, 4, { '.', ':', '^', NK } }, { 0xBF, 0, 3, { 0xB4, 0xB4, '}', NK } },
    { 0xC0, 1, 0, { 0xF1, 0xD1, '~', NK } }, { 0xDB, 0, 7, { 0xA8, 0xA8, '~', NK } },
    { 0xDC, 0, 0, { '\'', 0xB7, '\\', NK } }, { 0xDD, 1, 0, { 0xF7, 0xD7, '[', NK } },
    { 0xDE, 1, 0, { 0xE7, 0xC7, '{', NK } }, { 0xDF, 0, 0, { '=', '%', NK, NK } },
    { 0xE2, 0, 0, { '<', '>', NK, NK } }, { 0 }
};
static const struct layout_dead layout_es_dead[] = {
    { '^', u"a\u00E2e\u00EAi\u00EEo\u00F4u\u00FBA\u00C2E\u00CAI\u00CEO\u00D4U\u00DB ^" },
    { '`', u"a\u00E0e\u00E8i\u00ECo\u00F2u\u00F9A\u00C0E\u00C8I\u00CCO\u00D2U\u00D9 `" },
    { '~', u"a\u00E3n\u00F1o\u00F5A\u00C3N\u00D1O\u00D5 ~" },
    { 0xA8, u"a\u00E4e\u00EBi\u00EFo\u00F6u\u00FCy\u00FFA\u00C4E\u00CBI\u00CFO\u00D6U\u00DC \u00A8" },
    { 0xB4, u"a\u00E1e\u00E9i\u00EDo\u00F3u\u00FAy\u00FDA\u00C1E\u00C9I\u00CDO\u00D3U\u00DA \u00B4" }, { 0 }
};
static const struct layout_key layout_sg_keys[] = {
    { 0x30, 0, 0, { '0', '=', NK, NK } }, { 0x31, 0, 0, { '1', '+', 0xA6, NK } },
    { 0x32, 0, 0, { '2', '"', '@', NK } }, { 0x33, 0, 0, { '3', '*', '#', NK } },
    { 0x34, 0, 0, { '4', 0xE7, 0xB0, NK } }, { 0x35, 0, 0, { '5', '%', 0xA7, NK } },
    { 0x36, 0, 0, { '6', '&', 0xAC, NK } }, { 0x37, 0, 0, { '7', '/', '|', NK } },
    { 0x38, 0, 0, { '8', '(', 0xA2, NK } }, { 0x39, 0, 0, { '9', ')', NK, NK } },
    { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } }, { 0xBA, 2, 0, { 0xFC, 0xE8, '[', NK } },
    { 0xFF, 0, 0, { 0xDC, 0xC8, NK, NK } }, { 0xBB, 0, 0, { NK, NK, NK, NK } }, { 0xBC, 0, 0, { ',', ';', NK, NK } },
    { 0xBE, 0, 0, { '.', ':', NK, NK } }, { 0xBF, 0, 0, { 0xA7, 0xB0, NK, NK } },
    { 0xC0, 0, 1, { 0xA8, '!', ']', NK } }, { 0xDB, 0, 4, { '\'', '?', 0xB4, NK } },
    { 0xDC, 2, 0, { 0xE4, 0xE0, '{', NK } }, { 0xFF, 0, 0, { 0xC4, 0xC0, NK, NK } },
    { 0xDD, 0, 7, { '^', '`', '~', NK } }, { 0xDE, 2, 0, { 0xF6, 0xE9, NK, NK } },
    { 0xFF, 0, 0, { 0xD6, 0xC9, NK, NK } }, { 0xDF, 0, 0, { '$', 0xA3, '}', NK } },
    { 0xE2, 0, 0, { '<', '>', '\\', NK } }, { 0 }
};
static const struct layout_key layout_th0_keys[] = {
    { 0x30, 1, 0, { 0xE08, 0xE57, NK, NK } }, { 0x31, 1, 0, { 0xE45, '+', NK, NK } },
    { 0x32, 1, 0, { '/', 0xE51, NK, NK } }, { 0x33, 1, 0, { '-', 0xE52, NK, NK } },
    { 0x34, 1, 0, { 0xE20, 0xE53, NK, NK } }, { 0x35, 1, 0, { 0xE16, 0xE54, NK, NK } },
    { 0x36, 1, 0, { 0xE38, 0xE39, NK, NK } }, { 0x37, 1, 0, { 0xE36, 0xE3F, NK, NK } },
    { 0x38, 1, 0, { 0xE04, 0xE55, NK, NK } }, { 0x39, 1, 0, { 0xE15, 0xE56, NK, NK } },
    { 0x41, 1, 0, { 0xE1F, 0xE24, NK, NK } }, { 0x42, 1, 0, { 0xE34, 0xE3A, NK, NK } },
    { 0x43, 1, 0, { 0xE41, 0xE09, NK, NK } }, { 0x44, 1, 0, { 0xE01, 0xE0F, NK, NK } },
    { 0x45, 1, 0, { 0xE33, 0xE0E, NK, NK } }, { 0x46, 1, 0, { 0xE14, 0xE42, NK, NK } },
    { 0x47, 1, 0, { 0xE40, 0xE0C, NK, NK } }, { 0x48, 1, 0, { 0xE49, 0xE47, NK, NK } },
    { 0x49, 1, 0, { 0xE23, 0xE13, NK, NK } }, { 0x4A, 1, 0, { 0xE48, 0xE4B, NK, NK } },
    { 0x4B, 1, 0, { 0xE32, 0xE29, NK, NK } }, { 0x4C, 1, 0, { 0xE2A, 0xE28, NK, NK } },
    { 0x4D, 1, 0, { 0xE17, '?', NK, NK } }, { 0x4E, 1, 0, { 0xE37, 0xE4C, NK, NK } },
    { 0x4F, 1, 0, { 0xE19, 0xE2F, NK, NK } }, { 0x50, 1, 0, { 0xE22, 0xE0D, NK, NK } },
    { 0x51, 1, 0, { 0xE46, 0xE50, NK, NK } }, { 0x52, 1, 0, { 0xE1E, 0xE11, NK, NK } },
    { 0x53, 1, 0, { 0xE2B, 0xE06, NK, NK } }, { 0x54, 1, 0, { 0xE30, 0xE18, NK, NK } },
    { 0x55, 1, 0, { 0xE35, 0xE4A, NK, NK } }, { 0x56, 1, 0, { 0xE2D, 0xE2E, NK, NK } },
    { 0x57, 1, 0, { 0xE44, '"', NK, NK } }, { 0x58, 1, 0, { 0xE1B, ')', NK, NK } },
    { 0x59, 1, 0, { 0xE31, 0xE4D, NK, NK } }, { 0x5A, 1, 0, { 0xE1C, '(', NK, NK } },
    { 0xBA, 1, 0, { 0xE27, 0xE0B, NK, NK } }, { 0xBB, 1, 0, { 0xE0A, 0xE59, NK, NK } },
    { 0xBC, 1, 0, { 0xE21, 0xE12, NK, NK } }, { 0xBD, 1, 0, { 0xE02, 0xE58, NK, NK } },
    { 0xBE, 1, 0, { 0xE43, 0xE2C, NK, NK } }, { 0xBF, 1, 0, { 0xE1D, 0xE26, NK, NK } },
    { 0xC0, 1, 0, { '_', '%', NK, NK } }, { 0xDB, 1, 0, { 0xE1A, 0xE10, NK, NK } },
    { 0xDC, 1, 0, { 0xE03, 0xE05, NK, NK } }, { 0xDD, 1, 0, { 0xE25, ',', NK, NK } },
    { 0xDE, 1, 0, { 0xE07, '.', NK, NK } }, { 0xE2, 1, 0, { 0xE03, 0xE05, NK, NK } }, { 0 }
};
static const uint16_t layout_tuf_scans[][2] = {
    { 0x0C, 0xBB }, { 0x0D, 0xBD }, { 0x10, 0x46 }, { 0x11, 0x47 }, { 0x12, 0xBA }, { 0x13, 0x49 }, { 0x14, 0x4F },
    { 0x15, 0x44 }, { 0x16, 0x52 }, { 0x17, 0x4E }, { 0x18, 0x48 }, { 0x1A, 0x51 }, { 0x1B, 0x57 }, { 0x1E, 0x55 },
    { 0x1F, 0xDB }, { 0x20, 0x45 }, { 0x21, 0x41 }, { 0x22, 0xDD }, { 0x23, 0x54 }, { 0x24, 0x4B }, { 0x25, 0x4D },
    { 0x27, 0x59 }, { 0x2B, 0x58 }, { 0x2C, 0x4A }, { 0x2D, 0xDC }, { 0x2E, 0x56 }, { 0x2F, 0x43 }, { 0x30, 0xBF },
    { 0x31, 0x5A }, { 0x32, 0x53 }, { 0x33, 0x42 }, { 0x35, 0xBC }, { 0xFFFF, 0 }
};
static const struct layout_key layout_tuf_keys[] = {
    { 0x30, 0, 0, { '0', '=', '}', NK } }, { 0x31, 0, 0, { '1', '!', 0xB9, 0xA1 } },
    { 0x32, 0, 0, { '2', '"', 0xB2, NK } }, { 0x33, 0, 2, { '3', '^', '#', 0xB3 } },
    { 0x34, 0, 0, { '4', '$', 0xBC, 0xA4 } }, { 0x35, 0, 0, { '5', '%', 0xBD, NK } },
    { 0x36, 0, 0, { '6', '&', 0xBE, NK } }, { 0x37, 0, 0, { '7', '\'', '{', NK } },
    { 0x38, 0, 0, { '8', '(', '[', NK } }, { 0x39, 0, 0, { '9', ')', ']', NK } },
    { 0x41, 1, 0, { 'a', 'A', NK, 0xAA } }, { 0x42, 1, 0, { 'b', 'B', 0xD7, NK } },
    { 0x44, 1, 0, { 'd', 'D', 0xA5, NK } }, { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } },
    { 0x46, 1, 0, { 'f', 'F', '@', NK } }, { 0x48, 5, 0, { 'h', 'H', 0xF8, 0xD8 } },
    { 0x49, 1, 0, { 0x131, 'I', 0xB6, 0xAE } }, { 0x4A, 1, 0, { 'j', 'J', 0xAB, '<' } },
    { 0x50, 1, 0, { 'p', 'P', 0xA3, NK } }, { 0x51, 1, 4, { 'q', 'Q', 0xA8, NK } },
    { 0x53, 1, 0, { 's', 'S', 0xB5, 0xBA } }, { 0x54, 1, 0, { 't', 'T', 0x20BA, NK } },
    { 0x55, 5, 0, { 'u', 'U', 0xE6, 0xC6 } }, { 0x56, 1, 0, { 'v', 'V', 0xA2, 0xA9 } },
    { 0x57, 1, 4, { 'w', 'W', '~', NK } }, { 0x58, 1, 4, { 'x', 'X', '`', NK } },
    { 0x59, 1, 4, { 'y', 'Y', 0xB4, NK } }, { 0x6E, 0, 0, { ',', ',', NK, NK } },
    { 0xBA, 1, 0, { 0x11F, 0x11E, NK, NK } }, { 0xBB, 0, 0, { '/', '?', '\\', 0xBF } },
    { 0xBC, 0, 0, { ',', ';', 0xAD, NK } }, { 0xBD, 0, 0, { '-', '_', '|', NK } },
    { 0xBE, 0, 0, { '.', ':', 0xF7, NK } }, { 0xBF, 1, 0, { 0xE7, 0xC7, NK, NK } },
    { 0xC0, 0, 0, { '+', '*', 0xAC, NK } }, { 0xDB, 5, 0, { 'i', 0x130, 0xDF, 0xA7 } },
    { 0xDC, 1, 0, { 0xF6, 0xD6, 0xBB, '>' } }, { 0xDD, 1, 0, { 0xFC, 0xDC, NK, NK } },
    { 0xDE, 1, 0, { 0x15F, 0x15E, NK, NK } }, { 0xE2, 0, 0, { '<', '>', '|', 0xA6 } }, { 0 }
};
static const struct layout_dead layout_tuf_dead[] = {
    { '^', u"a\u00E2e\u00EAi\u00EE\u0131\u00EEo\u00F4u\u00FBA\u00C2E\u00CAI\u00CE\u0130\u00CEO\u00D4U\u00DB ^" },
    { '`', u"a\u00E0e\u00E8i\u00EC\u0131\u00ECo\u00F2u\u00F9A\u00C0E\u00C8I\u00CC\u0130\u00CCO\u00D2U\u00D9 `" },
    { '~', u"a\u00E3o\u00F5n\u00F1A\u00C3O\u00D5N\u00D1 ~" },
    { 0xA8, u"a\u00E4e\u00EBi\u00EF\u0131\u00EFo\u00F6u\u00FCy\u00FFA\u00C4E\u00CBI\u00CF\u0130\u00CFO\u00D6U\u00DC \u00A8" },
    { 0xB4, u"a\u00E1e\u00E9i\u00ED\u0131\u00EDo\u00F3u\u00FAA\u00C1E\u00C9I\u00CD\u0130\u00CDO\u00D3U\u00DA \u00B4" },
    { 0 }
};
static const uint16_t layout_tuq_scans[][2] = {
    { 0x0C, 0xDF }, { 0x0D, 0xBD }, { 0x2B, 0xBC }, { 0x33, 0xBF }, { 0x34, 0xDC }, { 0x35, 0xBE }, { 0xFFFF, 0 }
};
static const struct layout_key layout_tuq_keys[] = {
    { 0x30, 0, 0, { '0', '=', '}', NK } }, { 0x31, 0, 0, { '1', '!', '>', NK } },
    { 0x32, 0, 0, { '2', '\'', 0xA3, NK } }, { 0x33, 0, 2, { '3', '^', '#', NK } },
    { 0x34, 0, 0, { '4', '+', '$', NK } }, { 0x35, 0, 0, { '5', '%', 0xBD, NK } },
    { 0x36, 0, 0, { '6', '&', NK, NK } }, { 0x37, 0, 0, { '7', '/', '{', NK } },
    { 0x38, 0, 0, { '8', '(', '[', NK } }, { 0x39, 0, 0, { '9', ')', ']', NK } },
    { 0x41, 5, 0, { 'a', 'A', 0xE6, 0xC6 } }, { 0x45, 1, 0, { 'e', 'E', 0x20AC, NK } },
    { 0x49, 5, 0, { 0x131, 'I', 'i', 0x130 } }, { 0x51, 1, 0, { 'q', 'Q', '@', NK } },
    { 0x53, 1, 0, { 's', 'S', 0xDF, NK } }, { 0x54, 1, 0, { 't', 'T', 0x20BA, NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 1, 4, { 0x15F, 0x15E, 0xB4, NK } },
    { 0xBB, 0, 0, { NK, NK, NK, NK } }, { 0xBC, 0, 4, { ',', ';', '`', NK } }, { 0xBD, 0, 0, { '-', '_', '|', NK } },
    { 0xBE, 0, 0, { '.', ':', NK, NK } }, { 0xBF, 1, 0, { 0xF6, 0xD6, NK, NK } },
    { 0xC0, 0, 0, { '"', 0xE9, '<', NK } }, { 0xDB, 1, 4, { 0x11F, 0x11E, 0xA8, NK } },
    { 0xDC, 1, 0, { 0xE7, 0xC7, NK, NK } }, { 0xDD, 1, 4, { 0xFC, 0xDC, '~', NK } },
    { 0xDE, 1, 0, { 'i', 0x130, NK, NK } }, { 0xDF, 0, 0, { '*', '?', '\\', NK } },
    { 0xE2, 0, 0, { '<', '>', '|', NK } }, { 0 }
};
static const struct layout_dead layout_tuq_dead[] = {
    { '^', u"a\u00E2e\u00EAi\u00EE\u0131\u00EEo\u00F4u\u00FBA\u00C2E\u00CAI\u00CE\u0130\u00CEO\u00D4U\u00DB ^" },
    { '`', u"a\u00E0e\u00E8i\u00EC\u0131\u00ECo\u00F2u\u00F9A\u00C0E\u00C8I\u00CC\u0130\u00CCO\u00D2U\u00D9 `" },
    { '~', u"a\u00E3o\u00F5n\u00F1A\u00C3O\u00D5N\u00D1 ~" },
    { 0xA8, u"a\u00E4e\u00EBi\u00EF\u0131\u00EFo\u00F6u\u00FCA\u00C4E\u00CBI\u00CF\u0130\u00CFO\u00D6U\u00DC \u00A8" },
    { 0xB4, u"a\u00E1e\u00E9i\u00ED\u0131\u00EDo\u00F3u\u00FAA\u00C1E\u00C9I\u00CD\u0130\u00CDO\u00D3U\u00DA \u00B4" },
    { 0 }
};
static const struct layout_key layout_ur_keys[] = {
    { 0x32, 0, 0, { '2', '"', NK, NK } }, { 0x33, 0, 0, { '3', 0x2116, NK, NK } },
    { 0x34, 0, 0, { '4', ';', NK, NK } }, { 0x36, 0, 0, { '6', ':', NK, NK } }, { 0x37, 0, 0, { '7', '?', NK, NK } },
    { 0x41, 1, 0, { 0x444, 0x424, NK, NK } }, { 0x42, 1, 0, { 0x438, 0x418, NK, NK } },
    { 0x43, 1, 0, { 0x441, 0x421, NK, NK } }, { 0x44, 1, 0, { 0x432, 0x412, NK, NK } },
    { 0x45, 1, 0, { 0x443, 0x423, NK, NK } }, { 0x46, 1, 0, { 0x430, 0x410, NK, NK } },
    { 0x47, 1, 0, { 0x43F, 0x41F, NK, NK } }, { 0x48, 1, 0, { 0x440, 0x420, NK, NK } },
    { 0x49, 1, 0, { 0x448, 0x428, NK, NK } }, { 0x4A, 1, 0, { 0x43E, 0x41E, NK, NK } },
    { 0x4B, 1, 0, { 0x43B, 0x41B, NK, NK } }, { 0x4C, 1, 0, { 0x434, 0x414, NK, NK } },
    { 0x4D, 1, 0, { 0x44C, 0x42C, NK, NK } }, { 0x4E, 1, 0, { 0x442, 0x422, NK, NK } },
    { 0x4F, 1, 0, { 0x449, 0x429, NK, NK } }, { 0x50, 1, 0, { 0x437, 0x417, NK, NK } },
    { 0x51, 1, 0, { 0x439, 0x419, NK, NK } }, { 0x52, 1, 0, { 0x43A, 0x41A, NK, NK } },
    { 0x53, 1, 0, { 0x456, 0x406, NK, NK } }, { 0x54, 1, 0, { 0x435, 0x415, NK, NK } },
    { 0x55, 5, 0, { 0x433, 0x413, 0x491, 0x490 } }, { 0x56, 1, 0, { 0x43C, 0x41C, NK, NK } },
    { 0x57, 1, 0, { 0x446, 0x426, NK, NK } }, { 0x58, 1, 0, { 0x447, 0x427, NK, NK } },
    { 0x59, 1, 0, { 0x43D, 0x41D, NK, NK } }, { 0x5A, 1, 0, { 0x44F, 0x42F, NK, NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 1, 0, { 0x436, 0x416, NK, NK } },
    { 0xBC, 1, 0, { 0x431, 0x411, NK, NK } }, { 0xBE, 1, 0, { 0x44E, 0x42E, NK, NK } },
    { 0xBF, 0, 0, { '.', ',', NK, NK } }, { 0xC0, 1, 0, { 0x451, 0x401, NK, NK } },
    { 0xDB, 1, 0, { 0x445, 0x425, NK, NK } }, { 0xDC, 0, 0, { '\\', '/', NK, NK } },
    { 0xDD, 1, 0, { 0x457, 0x407, NK, NK } }, { 0xDE, 1, 0, { 0x454, 0x404, NK, NK } },
    { 0xE2, 1, 0, { 0x491, 0x490, NK, NK } }, { 0 }
};
static const struct layout_key layout_ur1_keys[] = {
    { 0x32, 0, 0, { '2', '"', NK, NK } }, { 0x33, 0, 0, { '3', 0x2116, NK, NK } },
    { 0x34, 0, 0, { '4', ';', NK, NK } }, { 0x36, 0, 0, { '6', ':', NK, NK } }, { 0x37, 0, 0, { '7', '?', NK, NK } },
    { 0x41, 1, 0, { 0x444, 0x424, NK, NK } }, { 0x42, 1, 0, { 0x438, 0x418, NK, NK } },
    { 0x43, 1, 0, { 0x441, 0x421, NK, NK } }, { 0x44, 1, 0, { 0x432, 0x412, NK, NK } },
    { 0x45, 1, 0, { 0x443, 0x423, NK, NK } }, { 0x46, 1, 0, { 0x430, 0x410, NK, NK } },
    { 0x47, 1, 0, { 0x43F, 0x41F, NK, NK } }, { 0x48, 1, 0, { 0x440, 0x420, NK, NK } },
    { 0x49, 1, 0, { 0x448, 0x428, NK, NK } }, { 0x4A, 1, 0, { 0x43E, 0x41E, NK, NK } },
    { 0x4B, 1, 0, { 0x43B, 0x41B, NK, NK } }, { 0x4C, 1, 0, { 0x434, 0x414, NK, NK } },
    { 0x4D, 1, 0, { 0x44C, 0x42C, NK, NK } }, { 0x4E, 1, 0, { 0x442, 0x422, NK, NK } },
    { 0x4F, 1, 0, { 0x449, 0x429, NK, NK } }, { 0x50, 1, 0, { 0x437, 0x417, NK, NK } },
    { 0x51, 1, 0, { 0x439, 0x419, NK, NK } }, { 0x52, 1, 0, { 0x43A, 0x41A, NK, NK } },
    { 0x53, 1, 0, { 0x456, 0x406, NK, NK } }, { 0x54, 1, 0, { 0x435, 0x415, NK, NK } },
    { 0x55, 1, 0, { 0x433, 0x413, 0x491, 0x490 } }, { 0x56, 1, 0, { 0x43C, 0x41C, NK, NK } },
    { 0x57, 1, 0, { 0x446, 0x426, NK, NK } }, { 0x58, 1, 0, { 0x447, 0x427, NK, NK } },
    { 0x59, 1, 0, { 0x43D, 0x41D, NK, NK } }, { 0x5A, 1, 0, { 0x44F, 0x42F, NK, NK } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 1, 0, { 0x436, 0x416, NK, NK } },
    { 0xBC, 1, 0, { 0x431, 0x411, NK, NK } }, { 0xBE, 1, 0, { 0x44E, 0x42E, NK, NK } },
    { 0xBF, 0, 0, { '.', ',', NK, NK } }, { 0xC0, 0, 0, { '\'', 0x20B4, NK, NK } },
    { 0xDB, 1, 0, { 0x445, 0x425, NK, NK } }, { 0xDC, 0, 0, { '\\', '/', NK, NK } },
    { 0xDD, 1, 0, { 0x457, 0x407, NK, NK } }, { 0xDE, 1, 0, { 0x454, 0x404, NK, NK } },
    { 0xE2, 1, 0, { 0x491, 0x490, NK, NK } }, { 0 }
};
static const uint16_t layout_uk_scans[][2] = {
    { 0x28, 0xC0 }, { 0x29, 0xDF }, { 0x2B, 0xDE }, { 0x56, 0xDC }, { 0xFFFF, 0 }
};
static const struct layout_key layout_uk_keys[] = {
    { 0x32, 0, 0, { '2', '"', NK, NK } }, { 0x33, 0, 0, { '3', 0xA3, NK, NK } },
    { 0x34, 0, 0, { '4', '$', 0x20AC, NK } }, { 0x41, 5, 0, { 'a', 'A', 0xE1, 0xC1 } },
    { 0x45, 5, 0, { 'e', 'E', 0xE9, 0xC9 } }, { 0x49, 5, 0, { 'i', 'I', 0xED, 0xCD } },
    { 0x4F, 5, 0, { 'o', 'O', 0xF3, 0xD3 } }, { 0x55, 5, 0, { 'u', 'U', 0xFA, 0xDA } },
    { 0xC0, 0, 0, { '\'', '@', NK, NK } }, { 0xDE, 0, 0, { '#', '~', '\\', '|' } },
    { 0xDF, 0, 0, { '`', 0xAC, 0xA6, NK } }, { 0xE2, 0, 0, { NK, NK, NK, NK } }, { 0 }
};
static const struct layout_key layout_ukx_keys[] = {
    { 0x32, 0, 4, { '2', '"', 0xA8, NK } }, { 0x33, 0, 0, { '3', 0xA3, NK, NK } },
    { 0x34, 0, 0, { '4', '$', 0x20AC, NK } }, { 0x36, 0, 4, { '6', '^', '^', NK } },
    { 0x41, 5, 0, { 'a', 'A', 0xE1, 0xC1 } }, { 0x43, 5, 0, { 'c', 'C', 0xE7, 0xC7 } },
    { 0x45, 5, 0, { 'e', 'E', 0xE9, 0xC9 } }, { 0x49, 5, 0, { 'i', 'I', 0xED, 0xCD } },
    { 0x4F, 5, 0, { 'o', 'O', 0xF3, 0xD3 } }, { 0x55, 5, 0, { 'u', 'U', 0xFA, 0xDA } },
    { 0x57, 5, 0, { 'w', 'W', 0x1E83, 0x1E82 } }, { 0x59, 5, 0, { 'y', 'Y', 0xFD, 0xDD } },
    { 0xC0, 0, 4, { '\'', '@', 0xB4, '`' } }, { 0xDD, 0, 0, { ']', '}', NK, '|' } },
    { 0xDE, 0, 4, { '#', '~', '~', '\\' } }, { 0xDF, 0, 1, { '`', 0xAC, 0xA6, NK } },
    { 0xE2, 0, 0, { NK, NK, NK, NK } }, { 0 }
};
static const struct layout_dead layout_ukx_dead[] = {
    { '^', u"a\u00E2A\u00C2e\u00EAE\u00CAi\u00EEI\u00CEo\u00F4O\u00D4u\u00FBU\u00DBw\u0175W\u0174y\u0177Y\u0176 ^" },
    { '`', u"a\u00E0A\u00C0e\u00E8E\u00C8i\u00ECI\u00CCo\u00F2O\u00D2u\u00F9U\u00D9w\u1E81W\u1E80y\u1EF3Y\u1EF2 `" },
    { '~', u"a\u00E3A\u00C3n\u00F1N\u00D1o\u00F5O\u00D5 ~" },
    { 0xA8, u"a\u00E4A\u00C4e\u00EBE\u00CBi\u00EFI\u00CFo\u00F6O\u00D6u\u00FCU\u00DCw\u1E85W\u1E84y\u00FFY\u0178 \u00A8" },
    { 0xB4, u"a\u00E1A\u00C1e\u00E9E\u00C9i\u00EDI\u00CDo\u00F3O\u00D3u\u00FAU\u00DAw\u1E83W\u1E82y\u00FDY\u00DD \u00B4" },
    { 0 }
};
static const uint16_t layout_dv_scans[][2] = {
    { 0x0C, 0xDB }, { 0x0D, 0xDD }, { 0x10, 0xDE }, { 0x11, 0xBC }, { 0x12, 0xBE }, { 0x13, 0x50 }, { 0x14, 0x59 },
    { 0x15, 0x46 }, { 0x16, 0x47 }, { 0x17, 0x43 }, { 0x18, 0x52 }, { 0x19, 0x4C }, { 0x1A, 0xBF }, { 0x1B, 0xBB },
    { 0x1F, 0x4F }, { 0x20, 0x45 }, { 0x21, 0x55 }, { 0x22, 0x49 }, { 0x23, 0x44 }, { 0x24, 0x48 }, { 0x25, 0x54 },
    { 0x26, 0x4E }, { 0x27, 0x53 }, { 0x28, 0xBD }, { 0x2C, 0xBA }, { 0x2D, 0x51 }, { 0x2E, 0x4A }, { 0x2F, 0x4B },
    { 0x30, 0x58 }, { 0x31, 0x42 }, { 0x33, 0x57 }, { 0x34, 0x56 }, { 0x35, 0x5A }, { 0xFFFF, 0 }
};
static const struct layout_key layout_usx_keys[] = {
    { 0x30, 0, 0, { '0', ')', 0x2019, NK } }, { 0x31, 0, 0, { '1', '!', 0xA1, 0xB9 } },
    { 0x32, 0, 0, { '2', '@', 0xB2, NK } }, { 0x33, 0, 0, { '3', '#', 0xB3, NK } },
    { 0x34, 0, 0, { '4', '$', 0xA4, 0xA3 } }, { 0x35, 0, 0, { '5', '%', 0x20AC, NK } },
    { 0x36, 0, 2, { '6', '^', 0xBC, NK } }, { 0x37, 0, 0, { '7', '&', 0xBD, NK } },
    { 0x38, 0, 0, { '8', '*', 0xBE, NK } }, { 0x39, 0, 0, { '9', '(', 0x2018, NK } },
    { 0x41, 5, 0, { 'a', 'A', 0xE1, 0xC1 } }, { 0x43, 1, 0, { 'c', 'C', 0xA9, 0xA2 } },
    { 0x44, 5, 0, { 'd', 'D', 0xF0, 0xD0 } }, { 0x45, 5, 0, { 'e', 'E', 0xE9, 0xC9 } },
    { 0x49, 5, 0, { 'i', 'I', 0xED, 0xCD } }, { 0x4C, 5, 0, { 'l', 'L', 0xF8, 0xD8 } },
    { 0x4D, 1, 0, { 'm', 'M', 0xB5, NK } }, { 0x4E, 5, 0, { 'n', 'N', 0xF1, 0xD1 } },
    { 0x4F, 5, 0, { 'o', 'O', 0xF3, 0xD3 } }, { 0x50, 5, 0, { 'p', 'P', 0xF6, 0xD6 } },
    { 0x51, 5, 0, { 'q', 'Q', 0xE4, 0xC4 } }, { 0x52, 1, 0, { 'r', 'R', 0xAE, NK } },
    { 0x53, 1, 0, { 's', 'S', 0xDF, 0xA7 } }, { 0x54, 5, 0, { 't', 'T', 0xFE, 0xDE } },
    { 0x55, 5, 0, { 'u', 'U', 0xFA, 0xDA } }, { 0x57, 5, 0, { 'w', 'W', 0xE5, 0xC5 } },
    { 0x59, 5, 0, { 'y', 'Y', 0xFC, 0xDC } }, { 0x5A, 5, 0, { 'z', 'Z', 0xE6, 0xC6 } },
    { 0xBA, 0, 0, { ';', ':', 0xB6, 0xB0 } }, { 0xBB, 0, 0, { '=', '+', 0xD7, 0xF7 } },
    { 0xBC, 4, 0, { ',', '<', 0xE7, 0xC7 } }, { 0xBD, 0, 0, { '-', '_', 0xA5, NK } },
    { 0xBF, 0, 0, { '/', '?', 0xBF, NK } }, { 0xC0, 0, 3, { '`', '~', NK, NK } },
    { 0xDB, 0, 0, { '[', '{', 0xAB, NK } }, { 0xDC, 0, 0, { '\\', '|', 0xAC, 0xA6 } },
    { 0xDD, 0, 0, { ']', '}', 0xBB, NK } }, { 0xDE, 0, 3, { '\'', '"', 0xB4, 0xA8 } }, { 0 }
};
static const struct layout_dead layout_usx_dead[] = {
    { '"', u"a\u00E4e\u00EBi\u00EFo\u00F6u\u00FCy\u00FFA\u00C4E\u00CBI\u00CFO\u00D6U\u00DC \"" },
    { '\'', u"a\u00E1e\u00E9i\u00EDo\u00F3u\u00FAy\u00FDA\u00C1E\u00C9I\u00CDO\u00D3U\u00DAY\u00DD 'c\u00E7C\u00C7" },
    { '^', u"a\u00E2e\u00EAi\u00EEo\u00F4u\u00FBA\u00C2E\u00CAI\u00CEO\u00D4U\u00DB ^" },
    { '`', u"a\u00E0e\u00E8i\u00ECo\u00F2u\u00F9A\u00C0E\u00C8I\u00CCO\u00D2U\u00D9 `" },
    { '~', u"a\u00E3o\u00F5n\u00F1A\u00C3O\u00D5N\u00D1 ~" }, { 0 }
};
static const struct layout_key layout_vntc_keys[] = {
    { 0x30, 1, 0, { 0x111, 0x110, '0', ')' } }, { 0x31, 1, 0, { 0x103, 0x102, '1', '!' } },
    { 0x32, 1, 0, { 0xE2, 0xC2, '2', '@' } }, { 0x33, 1, 0, { 0xEA, 0xCA, '3', '#' } },
    { 0x34, 1, 0, { 0xF4, 0xD4, '4', '$' } }, { 0x35, 0, 0, { 0x300, 0x300, '5', '%' } },
    { 0x36, 0, 0, { 0x309, 0x309, '6', '^' } }, { 0x37, 0, 0, { 0x303, 0x303, '7', '&' } },
    { 0x38, 1, 0, { 0x301, 0x301, '8', '*' } }, { 0x39, 0, 0, { 0x323, 0x323, '9', '(' } },
    { 0x41, 5, 0, { 'a', 'A', 'a', 'A' } }, { 0x42, 5, 0, { 'b', 'B', 'b', 'B' } },
    { 0x43, 5, 0, { 'c', 'C', 'c', 'C' } }, { 0x44, 5, 0, { 'd', 'D', 'd', 'D' } },
    { 0x45, 5, 0, { 'e', 'E', 'e', 'E' } }, { 0x46, 5, 0, { 'f', 'F', 'f', 'F' } },
    { 0x47, 5, 0, { 'g', 'G', 'g', 'G' } }, { 0x48, 5, 0, { 'h', 'H', 'h', 'H' } },
    { 0x49, 5, 0, { 'i', 'I', 'i', 'I' } }, { 0x4A, 5, 0, { 'j', 'J', 'j', 'J' } },
    { 0x4B, 5, 0, { 'k', 'K', 'k', 'K' } }, { 0x4C, 5, 0, { 'l', 'L', 'l', 'L' } },
    { 0x4D, 5, 0, { 'm', 'M', 'm', 'M' } }, { 0x4E, 5, 0, { 'n', 'N', 'n', 'N' } },
    { 0x4F, 5, 0, { 'o', 'O', 'o', 'O' } }, { 0x50, 5, 0, { 'p', 'P', 'p', 'P' } },
    { 0x51, 5, 0, { 'q', 'Q', 'q', 'Q' } }, { 0x52, 5, 0, { 'r', 'R', 'r', 'R' } },
    { 0x53, 5, 0, { 's', 'S', 's', 'S' } }, { 0x54, 5, 0, { 't', 'T', 't', 'T' } },
    { 0x55, 5, 0, { 'u', 'U', 'u', 'U' } }, { 0x56, 5, 0, { 'v', 'V', 'v', 'V' } },
    { 0x57, 5, 0, { 'w', 'W', 'w', 'W' } }, { 0x58, 5, 0, { 'x', 'X', 'x', 'X' } },
    { 0x59, 5, 0, { 'y', 'Y', 'y', 'Y' } }, { 0x5A, 5, 0, { 'z', 'Z', 'z', 'Z' } },
    { 0x6E, 0, 0, { ',', ',', NK, NK } }, { 0xBA, 0, 0, { ';', ':', ';', ':' } },
    { 0xBB, 0, 0, { 0x20AB, '+', '=', '+' } }, { 0xBC, 0, 0, { ',', '<', ',', '<' } },
    { 0xBD, 0, 0, { '-', '_', '-', '_' } }, { 0xBE, 0, 0, { '.', '>', '.', '>' } },
    { 0xBF, 0, 0, { '/', '?', '/', '?' } }, { 0xC0, 0, 0, { '`', '~', '`', '~' } },
    { 0xDB, 1, 0, { 0x1B0, 0x1AF, '[', '{' } }, { 0xDC, 0, 0, { '\\', '|', '\\', '|' } },
    { 0xDD, 1, 0, { 0x1A1, 0x1A0, ']', '}' } }, { 0xDE, 0, 0, { '\'', '"', '\'', '"' } },
    { 0xE2, 0, 0, { '\\', '|', '\\', '|' } }, { 0 }
};
static const struct layout layouts[] = {
    { 0x041C041C, layout_al_scans, layout_al_keys, layout_al_dead, no_texts }, /* 0000041C Albanian */
    { 0x04010401, no_scans, layout_a1_keys, no_dead, layout_a1_texts }, /* 00000401 Arabic */
    { 0xF0280401, no_scans, layout_a2_keys, no_dead, layout_a2_texts }, /* 00010401 Arabic */
    { 0xF0290401, no_scans, layout_a3_keys, no_dead, layout_a2_texts }, /* 00020401 Arabic */
    { 0x04230423, no_scans, layout_blr_keys, no_dead, no_texts }, /* 00000423 Belarusian */
    { 0xF01E080C, layout_bene_scans, layout_bene_keys, layout_bene_dead, no_texts }, /* 0001080C Belgian */
    { 0x08130813, layout_bene_scans, layout_be_keys, layout_bene_dead, no_texts }, /* 00000813 Belgian */
    { 0x080C080C, layout_bene_scans, layout_be_keys, layout_bene_dead, no_texts }, /* 0000080C Belgian French */
    { 0xF0AA0402, layout_bulg_scans, layout_bulg_keys, no_dead, no_texts }, /* 00030402 Bulgarian */
    { 0xF0AF0402, no_scans, layout_bgph1_keys, no_dead, no_texts }, /* 00040402 Bulgarian */
    { 0xF0A30402, layout_bgph_scans, layout_bgph_keys, no_dead, no_texts }, /* 00020402 Bulgarian */
    { 0x04020402, layout_bulg_scans, layout_bu_keys, no_dead, no_texts }, /* 00000402 Bulgarian */
    { 0x10091009, layout_ca_scans, layout_ca_keys, layout_ca_dead, no_texts }, /* 00001009 Canadian French */
    { 0x0C0C0C0C, layout_ca_scans, layout_fc_keys, layout_fc_dead, no_texts }, /* 00000C0C Canadian French */
    { 0xF0D30409, layout_cmk_scans, layout_cmk_keys, layout_cmk_dead, no_texts }, /* 00060409 Colemak */
    { 0x041A041A, layout_cr_scans, layout_cr_keys, layout_cr_dead, no_texts }, /* 0000041A Croatian */
    { 0x04050405, layout_cz_scans, layout_cz_keys, layout_cz_dead, no_texts }, /* 00000405 Czech */
    { 0xF0050405, no_scans, layout_cz1_keys, layout_cz1_dead, no_texts }, /* 00010405 Czech */
    { 0x04060406, layout_da_scans, layout_da_keys, layout_bene_dead, no_texts }, /* 00000406 Danish */
    { 0x04130413, layout_ne_scans, layout_ne_keys, layout_ne_dead, no_texts }, /* 00000413 Dutch */
    { 0x04250425, layout_est_scans, layout_est_keys, layout_est_dead, no_texts }, /* 00000425 Estonian */
    { 0x040B040B, layout_da_scans, layout_fi_keys, layout_bene_dead, no_texts }, /* 0000040B Finnish */
    { 0x040C040C, layout_fr_scans, layout_fr_keys, layout_fr_dead, no_texts }, /* 0000040C French */
    { 0xF0CE040C, layout_frna_scans, layout_frna_keys, layout_frna_dead, no_texts }, /* 0001040C French */
    { 0xF0CF040C, layout_frnb_scans, layout_frnb_keys, layout_frnb_dead, no_texts }, /* 0002040C French */
    { 0x04070407, layout_gr_scans, layout_gr_keys, layout_gr_dead, no_texts }, /* 00000407 German */
    { 0xF0120407, layout_gr_scans, layout_gr1_keys, layout_gr_dead, no_texts }, /* 00010407 German */
    { 0x04080408, no_scans, layout_he_keys, layout_he_dead, no_texts }, /* 00000408 Greek */
    { 0x040D040D, no_scans, layout_heb_keys, no_dead, no_texts }, /* 0000040D Hebrew */
    { 0xF03D040D, no_scans, layout_hebl3_keys, no_dead, no_texts }, /* 0002040D Hebrew */
    { 0x040E040E, layout_hu_scans, layout_hu_keys, layout_hu_dead, no_texts }, /* 0000040E Hungarian */
    { 0xF006040E, layout_hu1_scans, layout_hu1_keys, no_dead, no_texts }, /* 0001040E Hungarian 101-key */
    { 0x040F040F, layout_da_scans, layout_ic_keys, layout_ic_dead, no_texts }, /* 0000040F Icelandic */
    { 0x04100410, layout_it_scans, layout_it_keys, no_dead, no_texts }, /* 00000410 Italian */
    { 0xF0030410, layout_it_scans, layout_it142_keys, no_dead, no_texts }, /* 00010410 Italian */
    { 0x04110411, layout_106_scans, layout_106_keys, no_dead, no_texts }, /* 00000411 Japanese */
    { 0x04120412, layout_101a_scans, no_keys, no_dead, no_texts }, /* 00000412 Korean */
    { 0x080A080A, layout_it_scans, layout_la_keys, layout_la_dead, no_texts }, /* 0000080A Latin American */
    { 0xF0150426, no_scans, layout_lv1_keys, layout_lv1_dead, no_texts }, /* 00010426 Latvian */
    { 0xF0B10426, no_scans, layout_lvst_keys, layout_lvst_dead, no_texts }, /* 00020426 Latvian */
    { 0xF0270427, no_scans, layout_lt1_keys, no_dead, no_texts }, /* 00010427 Lithuanian */
    { 0x04270427, no_scans, layout_lt_keys, no_dead, no_texts }, /* 00000427 Lithuanian IBM */
    { 0x046E046E, layout_sf_scans, layout_sf_keys, layout_sf_dead, no_texts }, /* 0000046E Luxembourgish */
    { 0x042F042F, no_scans, layout_mac_keys, no_dead, no_texts }, /* 0000042F Macedonian */
    { 0x04140414, layout_da_scans, layout_no_keys, layout_bene_dead, no_texts }, /* 00000414 Norwegian */
    { 0xF0070415, layout_cz_scans, layout_pl_keys, layout_pl_dead, no_texts }, /* 00010415 Polish */
    { 0x04150415, no_scans, layout_pl1_keys, layout_pl1_dead, no_texts }, /* 00000415 Polish */
    { 0x08160816, layout_po_scans, layout_po_keys, layout_bene_dead, no_texts }, /* 00000816 Portuguese */
    { 0x04160416, no_scans, layout_br_keys, layout_bene_dead, no_texts }, /* 00000416 Portuguese */
    { 0xF0100416, no_scans, layout_br_keys, layout_bene_dead, no_texts }, /* 00010416 Portuguese */
    { 0x04180418, layout_al_scans, layout_ro_keys, layout_ro_dead, no_texts }, /* 00000418 Romanian */
    { 0xF0A60418, no_scans, layout_ropr_keys, layout_ropr_dead, no_texts }, /* 00020418 Romanian */
    { 0xF0A50418, no_scans, layout_rost_keys, layout_ropr_dead, no_texts }, /* 00010418 Romanian */
    { 0x04190419, no_scans, layout_ru_keys, no_dead, no_texts }, /* 00000419 Russian */
    { 0xF0080419, no_scans, layout_ru1_keys, no_dead, no_texts }, /* 00010419 Russian */
    { 0x0C1A0C1A, no_scans, layout_ycc_keys, layout_ycc_dead, no_texts }, /* 00000C1A Serbian */
    { 0x081A081A, layout_cr_scans, layout_ycl_keys, layout_ycl_dead, no_texts }, /* 0000081A Serbian */
    { 0x041B041B, layout_sl_scans, layout_sl_keys, layout_sl_dead, no_texts }, /* 0000041B Slovak */
    { 0xF013041B, no_scans, layout_sl1_keys, layout_al_dead, no_texts }, /* 0001041B Slovak */
    { 0x04240424, layout_cr_scans, layout_cr_keys, layout_cr_dead, no_texts }, /* 00000424 Slovenian */
    { 0x040A040A, layout_it_scans, layout_sp_keys, layout_sp_dead, no_texts }, /* 0000040A Spanish */
    { 0xF086040A, layout_es_scans, layout_es_keys, layout_es_dead, no_texts }, /* 0001040A Spanish Variation */
    { 0x041D041D, layout_da_scans, layout_fi_keys, layout_bene_dead, no_texts }, /* 0000041D Swedish */
    { 0x100C100C, layout_sf_scans, layout_sf_keys, layout_sf_dead, no_texts }, /* 0000100C Swiss French */
    { 0x08070807, layout_sf_scans, layout_sg_keys, layout_bene_dead, no_texts }, /* 00000807 Swiss German */
    { 0x041E041E, no_scans, layout_th0_keys, no_dead, no_texts }, /* 0000041E Thai Kedmanee */
    { 0xF014041F, layout_tuf_scans, layout_tuf_keys, layout_tuf_dead, no_texts }, /* 0001041F Turkish F */
    { 0x041F041F, layout_tuq_scans, layout_tuq_keys, layout_tuq_dead, no_texts }, /* 0000041F Turkish Q */
    { 0x04220422, no_scans, layout_ur_keys, no_dead, no_texts }, /* 00000422 Ukrainian */
    { 0xF0A80422, no_scans, layout_ur1_keys, no_dead, no_texts }, /* 00020422 Ukrainian */
    { 0x08090809, layout_uk_scans, layout_uk_keys, no_dead, no_texts }, /* 00000809 United Kingdom */
    { 0x04520452, layout_uk_scans, layout_ukx_keys, layout_ukx_dead, no_texts }, /* 00000452 United Kingdom Extended */
    { 0xF0020409, layout_dv_scans, no_keys, no_dead, no_texts }, /* 00010409 United States-Dvorak */
    { 0xF0010409, no_scans, layout_usx_keys, layout_usx_dead, no_texts }, /* 00020409 United States-International */
    { 0x042A042A, no_scans, layout_vntc_keys, no_dead, no_texts }, /* 0000042A Vietnamese */
};

/* The picked layout, NULL for the US one. */
static const struct layout *picked_layout;

static const struct layout *layout_picked(void)
{
    return __atomic_load_n(&picked_layout, __ATOMIC_ACQUIRE);
}

/* A handle's layout, NULL for the US one. Windows takes no handle as the
   calling thread's layout, and one it does not know answers here as the US
   layout. */
static const struct layout *layout_of(HANDLE handle)
{
    uint32_t low = (uint32_t)(uintptr_t)handle;
    if (low == 0)
        return layout_picked();
    for (size_t i = 0; i < sizeof layouts / sizeof layouts[0]; i++)
        if (layouts[i].handle == low)
            return &layouts[i];
    return NULL;
}

/* Windows hands out a layout's handle with its top bit carried up to 64 bits,
   as it does any 32-bit handle. */
static HANDLE layout_handle(const struct layout *l)
{
    return (HANDLE)(intptr_t)(int32_t)(l ? l->handle : 0x04090409u);
}

/* Whether a layout gives a scan code another virtual key than the US one,
   and which. */
static int layout_scan(const struct layout *l, uint32_t scan, uint8_t *vk)
{
    if (l == NULL || scan > 0x7F)
        return 0;
    for (size_t i = 0; l->scans[i][0] != 0xFFFF; i++)
        if (l->scans[i][0] == scan) {
            vk[0] = (uint8_t)l->scans[i][1];
            return 1;
        }
    return 0;
}

/* What a virtual key types at a level: 0 alone, 1 with Shift, 2 with AltGr, 3
   with both. *dead tells an accent that waits. A key the layout leaves alone
   types what it types on the US one, which has no AltGr. */
static WCHAR layout_char(const struct layout *l, DWORD vk, unsigned level, int caps, int *dead)
{
    dead[0] = 0;
    if (vk == 0 || vk >= 0xFF)
        return NK;
    for (const struct layout_key *k = l->keys; k->vk; k++) {
        if (k->vk != vk)
            continue;
        if (caps && (k->caps & 2) && level < 2)
            k++;
        else if (caps && (k->caps & (level < 2 ? 1 : 4)))
            level ^= 1;
        dead[0] = (k->dead >> level) & 1;
        return k->wch[level];
    }
    for (size_t i = 0; level < 2 && i < sizeof us_key_chars / sizeof us_key_chars[0]; i++) {
        const struct us_key_chars *row = &us_key_chars[i];
        if (row->vk != vk)
            continue;
        if (caps && row->caplok)
            level ^= 1;
        return level < row->states ? row->wch[level] : NK;
    }
    return NK;
}

/* MAPVK_VK_TO_CHAR for a key that is no letter: what it types alone, with the
   top bit set for an accent, or 0. */
static DWORD layout_unshifted(const struct layout *l, DWORD vk)
{
    int dead;
    WCHAR ch = layout_char(l, vk, 0, 0, &dead);
    if (ch == NK || ch == TX)
        return 0;
    return dead ? 0x80000000u | ch : ch;
}

/* The accent this thread's last dead key left for the next key. */
static __thread WCHAR waiting_accent;

/* ToUnicodeEx on a layout other than the US one, as Microsoft's page for the
   call describes it. Ctrl with Alt is AltGr. Ctrl alone gives a letter's
   control character and nothing for the other keys, and Alt alone nothing. A
   dead key writes its accent and returns -1. The next key that types gives
   the character the two make, or, where they make none, the accent and its
   own, and then the count is 2. Flag 4 leaves the waiting accent as it was
   (Windows 10, version 1607). */
static int layout_types(const struct layout *l, DWORD vk, const uint8_t *state, WCHAR *buf, int size, DWORD flags)
{
    int ctrl = state[0x11] & 0x80, alt = state[0x12] & 0x80, dead = 0, count = 0;
    WCHAR out[4], ch = NK, accent = waiting_accent;

    if (ctrl && !alt) {
        if (vk >= 'A' && vk <= 'Z')
            ch = (WCHAR)(vk - 'A' + 1);
    } else if (!alt || ctrl) {
        unsigned level = (state[0x10] & 0x80 ? 1 : 0) + (ctrl ? 2 : 0);
        ch = layout_char(l, vk, level, state[0x14] & 1, &dead);
        for (const struct layout_text *t = l->texts; ch == TX && t->vk; t++)
            if (t->vk == vk && t->level == level)
                while (count < 2 && t->text[count]) {
                    out[count + 1] = t->text[count];
                    count++;
                }
    }
    if (ch == NK || (ch == TX && count == 0)) {
        buf[0] = 0;
        return 0;
    }
    if (dead && !accent) {
        if (!(flags & 4))
            waiting_accent = ch;
        buf[0] = ch;
        if (size > 1)
            buf[1] = 0;
        return -1;
    }
    if (count == 0)
        out[++count] = ch;
    const WCHAR *from = out + 1;
    if (accent) {
        WCHAR made = 0;
        for (const struct layout_dead *d = l->dead; count == 1 && d->accent; d++)
            for (const WCHAR *p = d->pairs; d->accent == accent && *p; p += 2)
                if (p[0] == ch)
                    made = p[1];
        if (made) {
            out[1] = made;
        } else {
            out[0] = accent;
            from = out;
            count++;
        }
        if (!(flags & 4))
            waiting_accent = 0;
    }
    if (count > size)
        count = size;
    memcpy(buf, from, (size_t)count * sizeof *buf);
    if (count < size)
        buf[count] = 0;
    return count;
}

/* The layout the box's user picks for the computer, by Windows' handle,
   0x04090409 for the US one (model/KeyboardLayouts.cs). A layout that is not
   among the ones above returns FALSE and changes nothing. */
EXPORT BOOL winshim_keyboard_layout(DWORD handle)
{
    const struct layout *l = handle ? layout_of((HANDLE)(uintptr_t)handle) : NULL;
    if (l == NULL && handle != 0x04090409u)
        return 0;
    __atomic_store_n(&picked_layout, l, __ATOMIC_RELEASE);
    return 1;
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

/* GetShellWindow: no shell runs on the box, so it returns NULL, as Windows
   does without a shell process. PadForge finds the signed-in user through the
   process that owns the shell's window (WindowsLightingState.cs 188-222),
   and takes NULL for no user. */
EXPORT HANDLE GetShellWindow(void)
{
    return NULL;
}

/* winscard: the calls PadForge reads NFC tags with (WinScard.cs 127-160), on
   pcsc-lite, Debian's smart card service, whose library has the same calls.
   The library is looked for once, by name. A box without it, or without its
   service, answers SCARD_E_NO_SERVICE, as Windows does with the Smart Card
   service stopped (WinScard.cs 87): NfcReaderService.Start then starts nothing
   (NfcReaderService.cs 43-50), and Step 1 tries again five seconds later
   (InputManager.Step1.UpdateDevices.cs 3245-3257 at 7c6027999).

   What differs is the form of the values, at pcsc-lite 2.3.3, Debian 13's. Its
   DWORD is an unsigned long, and its LONG and its two handles are longs
   (wintypes.h 90-92, pcsclite.h 52-55). Its names are UTF-8. A reader state
   holds 33 bytes of a card's ATR where Windows' holds 36, and a transmit's
   header is two longs (pcsclite.h 59-84). Its error values are Windows' in
   their low 32 bits, and its states, protocols and share modes are Windows'
   numbers (107-277). It knows the name \\?PnP?\Notification, which wakes the
   wait when a reader comes or goes (winscard_clnt.c 1780 and 1865), and keeps
   its count of those in that entry's high 16 bits (1802-1821), which PadForge
   hands back with the state (NfcReaderService.cs 186). */
#define SCARD_E_INVALID_PARAMETER ((int32_t)0x80100004u)
#define SCARD_E_NO_MEMORY ((int32_t)0x80100006u)
#define SCARD_E_INSUFFICIENT_BUFFER ((int32_t)0x80100008u)
#define SCARD_E_UNKNOWN_READER ((int32_t)0x80100009u)
#define SCARD_E_TIMEOUT ((int32_t)0x8010000Au)
#define SCARD_E_NO_SERVICE ((int32_t)0x8010001Du)
#define SCARD_STATE_CHANGED 2u

typedef long pcsc_long;
typedef unsigned long pcsc_dword;

struct pcsc_state {
    const char *reader;
    void *user;
    pcsc_dword current, event, atr_size;
    uint8_t atr[33];
};

struct pcsc_header {
    pcsc_dword protocol, size;
};

struct card_state {
    const WCHAR *reader;
    void *user;
    DWORD current, event, atr_size;
    uint8_t atr[36];
};

struct card_header {
    DWORD protocol, size;
};

static struct {
    pcsc_long (*establish)(pcsc_dword, const void *, const void *, pcsc_long *);
    pcsc_long (*release)(pcsc_long);
    pcsc_long (*valid)(pcsc_long);
    pcsc_long (*cancel)(pcsc_long);
    pcsc_long (*list)(pcsc_long, const char *, char *, pcsc_dword *);
    pcsc_long (*connect)(pcsc_long, const char *, pcsc_dword, pcsc_dword, pcsc_long *, pcsc_dword *);
    pcsc_long (*disconnect)(pcsc_long, pcsc_dword);
    pcsc_long (*transmit)(pcsc_long, const struct pcsc_header *, const uint8_t *, pcsc_dword, struct pcsc_header *,
                          uint8_t *, pcsc_dword *);
    pcsc_long (*wait)(pcsc_long, pcsc_dword, struct pcsc_state *, pcsc_dword);
} pcsc;

static pthread_once_t pcsc_once = PTHREAD_ONCE_INIT;
static int pcsc_loaded;

static void pcsc_load(void)
{
    const struct {
        const char *name;
        void **call;
    } calls[] = {
        {"SCardEstablishContext", (void **)&pcsc.establish},
        {"SCardReleaseContext", (void **)&pcsc.release},
        {"SCardIsValidContext", (void **)&pcsc.valid},
        {"SCardCancel", (void **)&pcsc.cancel},
        {"SCardListReaders", (void **)&pcsc.list},
        {"SCardConnect", (void **)&pcsc.connect},
        {"SCardDisconnect", (void **)&pcsc.disconnect},
        {"SCardTransmit", (void **)&pcsc.transmit},
        {"SCardGetStatusChange", (void **)&pcsc.wait},
    };
    void *library = dlopen("libpcsclite.so.1", RTLD_NOW | RTLD_LOCAL);
    if (library == NULL)
        return;
    for (size_t i = 0; i < sizeof calls / sizeof calls[0]; i++) {
        void *call = dlsym(library, calls[i].name);
        if (call == NULL)
            return;
        memcpy(calls[i].call, &call, sizeof call);
    }
    pcsc_loaded = 1;
}

static int pcsc_ready(void)
{
    pthread_once(&pcsc_once, pcsc_load);
    return pcsc_loaded;
}

EXPORT int32_t SCardEstablishContext(DWORD scope, const void *reserved1, const void *reserved2, intptr_t *context)
{
    pcsc_long made = 0;

    if (context == NULL) return SCARD_E_INVALID_PARAMETER;
    (*context) = 0;
    if (!pcsc_ready()) return SCARD_E_NO_SERVICE;
    pcsc_long answer = pcsc.establish(scope, reserved1, reserved2, &made);
    (*context) = made;
    return (int32_t)answer;
}

EXPORT int32_t SCardReleaseContext(intptr_t context)
{
    return pcsc_ready() ? (int32_t)pcsc.release(context) : SCARD_E_NO_SERVICE;
}

EXPORT int32_t SCardIsValidContext(intptr_t context)
{
    return pcsc_ready() ? (int32_t)pcsc.valid(context) : SCARD_E_NO_SERVICE;
}

EXPORT int32_t SCardCancel(intptr_t context)
{
    return pcsc_ready() ? (int32_t)pcsc.cancel(context) : SCARD_E_NO_SERVICE;
}

/* The readers' names, each with its null, and a null after the last. With no
   buffer it gives the count of characters they need (WinScard.cs 172-176). It
   makes no buffer of its own (SCARD_AUTOALLOCATE) and reads no groups, which
   PadForge asks for neither. The service holds 16 readers of 128 bytes at the
   most (pcsclite.h 285-287). */
EXPORT int32_t SCardListReadersW(intptr_t context, const WCHAR *groups, WCHAR *readers, DWORD *count)
{
    char names[8192];
    pcsc_dword size = sizeof names;
    size_t need = 1, room;

    (void)groups;
    if (count == NULL) return SCARD_E_INVALID_PARAMETER;
    room = *count;
    (*count) = 0;
    if (!pcsc_ready()) return SCARD_E_NO_SERVICE;
    pcsc_long answer = pcsc.list(context, NULL, names, &size);
    if (answer != 0) return (int32_t)answer;
    for (const char *s = names; *s; s += strlen(s) + 1) {
        WCHAR *w = widen(s);
        if (w == NULL) return SCARD_E_NO_MEMORY;
        size_t n = wide_len(w) + 1;
        if (readers != NULL && need + n <= room) memcpy(readers + need - 1, w, n * sizeof *w);
        need += n;
        free(w);
    }
    (*count) = (DWORD)need;
    if (readers == NULL) return 0;
    if (need > room) return SCARD_E_INSUFFICIENT_BUFFER;
    readers[need - 1] = 0;
    return 0;
}

EXPORT int32_t SCardConnectW(intptr_t context, const WCHAR *reader, DWORD share, DWORD protocols, intptr_t *card,
                             DWORD *protocol)
{
    pcsc_long made = 0;
    pcsc_dword used = 0;

    if (reader == NULL || card == NULL || protocol == NULL) return SCARD_E_INVALID_PARAMETER;
    (*card) = 0;
    (*protocol) = 0;
    if (!pcsc_ready()) return SCARD_E_NO_SERVICE;
    char *name = utf8_path(reader);
    if (name == NULL) return SCARD_E_UNKNOWN_READER;
    pcsc_long answer = pcsc.connect(context, name, share, protocols, &made, &used);
    free(name);
    (*card) = made;
    (*protocol) = (DWORD)used;
    return (int32_t)answer;
}

EXPORT int32_t SCardDisconnect(intptr_t card, DWORD disposition)
{
    return pcsc_ready() ? (int32_t)pcsc.disconnect(card, disposition) : SCARD_E_NO_SERVICE;
}

EXPORT int32_t SCardTransmit(intptr_t card, const struct card_header *send_header, const uint8_t *send,
                             DWORD send_size, struct card_header *answer_header, uint8_t *answer, DWORD *answer_size)
{
    struct pcsc_header out, in = {0, sizeof in};

    if (send_header == NULL || answer_size == NULL) return SCARD_E_INVALID_PARAMETER;
    if (!pcsc_ready()) return SCARD_E_NO_SERVICE;
    out.protocol = send_header->protocol;
    out.size = sizeof out;
    pcsc_dword size = *answer_size;
    pcsc_long result = pcsc.transmit(card, &out, send, send_size, answer_header ? &in : NULL, answer, &size);
    (*answer_size) = (DWORD)size;
    if (answer_header != NULL) {
        answer_header->protocol = (DWORD)in.protocol;
        answer_header->size = sizeof *answer_header;
    }
    return (int32_t)result;
}

/* The wait for a reader or a card. A timeout of INFINITE is the same 32 bits
   in pcsc-lite (pcsclite.h 280), which waits for it with no end, and
   SCardCancel from another thread ends it (winscard_clnt.c 2127-2160). The
   states come back when the wait ends with success, as NfcReaderService reads
   them (NfcReaderService.cs 186-198).

   Windows answers at once when an entry's state is not the one passed, and the
   notice entry's is never 0 (NfcReaderService.cs 89-95), so PadForge's first
   wait returns and it lists the readers a second time. pcsc-lite compares the
   notice's count only when the last one was not 0 (winscard_clnt.c 1814-1817)
   and takes the readers there as known (1826-1829). With no reader in the
   first list, one that came between that list and the wait stayed unseen until
   another came or went. A reader in the list ends the first wait by itself. A
   notice passed with no count is therefore asked with no wait and answered as
   changed. */
EXPORT int32_t SCardGetStatusChangeW(intptr_t context, DWORD timeout, struct card_state *states, DWORD count)
{
    int32_t result = 0;
    DWORD i, notice = count;

    if (states == NULL && count > 0) return SCARD_E_INVALID_PARAMETER;
    if (!pcsc_ready()) return SCARD_E_NO_SERVICE;
    struct pcsc_state *s = calloc(count ? count : 1, sizeof *s);
    if (s == NULL) return SCARD_E_NO_MEMORY;
    for (i = 0; i < count; i++) {
        s[i].reader = utf8_path(states[i].reader);
        s[i].current = states[i].current;
        if (s[i].reader == NULL) result = SCARD_E_UNKNOWN_READER;
        else if (s[i].current >> 16 == 0 && strcasecmp(s[i].reader, "\\\\?PnP?\\Notification") == 0) notice = i;
    }
    if (result == 0) result = (int32_t)pcsc.wait(context, notice < count ? 0 : timeout, s, count);
    if (result == SCARD_E_TIMEOUT && notice < count) {
        if (s[notice].event >> 16 != 0) {
            s[notice].event |= SCARD_STATE_CHANGED;
            result = 0;
        } else if (timeout != 0) {
            result = (int32_t)pcsc.wait(context, timeout, s, count);
        }
    }
    for (i = 0; i < count; i++) {
        if (result == 0) {
            pcsc_dword n = s[i].atr_size < sizeof s[i].atr ? s[i].atr_size : sizeof s[i].atr;
            states[i].event = (DWORD)s[i].event;
            states[i].atr_size = (DWORD)n;
            memcpy(states[i].atr, s[i].atr, n);
        }
        free((char *)s[i].reader);
    }
    free(s);
    return result;
}

/* ---- setupapi, advapi32 and kernel32: the serial ports ---- */

/* PadForge lists the PC's COM ports with SetupDi's port class, and reads
   each port's name, instance ID and friendly name (SerialControllers.cs
   176-202 and 204-250). The box answers from /sys/class/tty: the ports of
   USB adapters and controllers (ttyACM and ttyUSB), and a board's own UART,
   which Windows lists as a Communications Port. A UART the kernel writes
   its console to is left out, since the kernel reads and writes it.

   A port's instance ID has Windows' form, from the device's own
   descriptors:
   - USB\VID_vvvv&PID_pppp\serial for a USB device of one function. A serial
     number Windows would refuse, with a comma or a byte below 0x20 or above
     0x7F, counts as none (windows-driver-docs
     usbcon/usb-faq--introductory-level.yml 515-517), and a space becomes the
     character _ (ReactOS's ntoskrnl/io/pnpmgr/devaction.c 187-190). With no
     serial number the last part names the USB socket the device is in.
   - USB\VID_vvvv&PID_pppp&MI_nn\... for one function of a composite device,
     by the rule in usbcon/enumeration-of-the-composite-parent-device.md:
     device class 0, or EF, 02, 01, with several interfaces and one
     configuration.
   The ID so stays with the device through a replug and a restart, and
   PadForge keeps it as the port's key (SerialControllers.PortKey).

   Windows gives a port its COM number from a database it keeps. The box has
   none: the number is a sum over the instance ID, from COM3 to COM256, so
   the same port has the same number after a replug or a restart. Two ports
   whose sums meet take the next free number in the order of their IDs.

   The descriptive name is the product name the USB device gives itself.
   Windows shows the name its driver's INF gives, USB Serial Device for one
   with none of its own, which is the name here for a device that gives no
   product name. */
#ifndef SYS_CLASS_TTY
#define SYS_CLASS_TTY "/sys/class/tty"
#endif
#ifndef DEV_FOLDER
#define DEV_FOLDER "/dev"
#endif
#define SERIAL_PORTS_MAX 64
#define ERROR_INVALID_DATA 13
#define REG_SZ 1u

struct serial_port
{
    char node[32];      /* ttyACM0 */
    char instance[201]; /* 200 characters, Windows' MAX_DEVICE_ID_LEN */
    char label[128];    /* its descriptive name, UTF-8 */
    uint16_t vendor, product;
    int number;         /* its COM number */
};

/* A sysfs attribute's first line, or an empty string. */
static int sys_attr(const char *folder, const char *name, char *text, size_t size)
{
    char path[PATH_MAX + 64];
    snprintf(path, sizeof path, "%s/%s", folder, name);
    text[0] = 0;
    FILE *f = fopen(path, "re");
    if (!f)
        return 0;
    if (!fgets(text, (int)size, f))
        text[0] = 0;
    fclose(f);
    text[strcspn(text, "\n")] = 0;
    return text[0] != 0;
}

static uint32_t text_sum(const char *s)
{
    uint32_t c = 0xFFFFFFFFu;
    for (; *s; s++) {
        c ^= (uint8_t)*s;
        for (int bit = 0; bit < 8; bit++)
            c = (c >> 1) ^ (0xEDB88320u & (0u - (c & 1u)));
    }
    return ~c;
}

/* Takes the last component off a path. */
static int path_up(char *path)
{
    char *slash = strrchr(path, '/');
    if (!slash || slash == path)
        return 0;
    slash[0] = 0;
    return 1;
}

/* Fills in a USB port from its interface's folder in sysfs. */
static int usb_port(const char *interface, struct serial_port *p, int nth)
{
    char usb[PATH_MAX], text[256], serial[128], last[160], place[PATH_MAX];
    snprintf(usb, sizeof usb, "%s", interface);
    if (!path_up(usb) || !sys_attr(usb, "idVendor", text, sizeof text))
        return 0;
    p->vendor = (uint16_t)strtoul(text, NULL, 16);
    sys_attr(usb, "idProduct", text, sizeof text);
    p->product = (uint16_t)strtoul(text, NULL, 16);

    /* The socket: its controller's folder with the hubs' ports, and the
       last port number. A bus number may change at a restart and is left
       out. */
    char controller[PATH_MAX], devpath[64];
    sys_attr(usb, "devpath", devpath, sizeof devpath);
    snprintf(controller, sizeof controller, "%s", usb);
    while (path_up(controller)) {
        const char *name = strrchr(controller, '/');
        if (name && !strncmp(name, "/usb", 4) && name[4] >= '0' && name[4] <= '9') {
            path_up(controller);
            break;
        }
    }
    char *dot = strrchr(devpath, '.');
    const char *socket = dot ? dot + 1 : devpath;
    snprintf(place, sizeof place, "%.*s#%.*s", (int)sizeof place - 70, controller, dot ? (int)(dot - devpath) : 0,
             devpath);

    int valid = sys_attr(usb, "serial", serial, sizeof serial);
    for (char *s = serial; *s; s++) {
        if ((uint8_t)*s < 0x20 || (uint8_t)*s > 0x7F || *s == ',')
            valid = 0;
        else if (*s == ' ' || *s == '\\')
            (*s) = '_';
    }
    if (valid)
        snprintf(last, sizeof last, "%s", serial);
    else
        snprintf(last, sizeof last, "5&%08X&0&%s", text_sum(place), socket);
    snprintf(p->instance, sizeof p->instance, "USB\\VID_%04X&PID_%04X\\%s", p->vendor, p->product, last);

    char class[8], subclass[8], protocol[8];
    sys_attr(usb, "bDeviceClass", class, sizeof class);
    sys_attr(usb, "bDeviceSubClass", subclass, sizeof subclass);
    sys_attr(usb, "bDeviceProtocol", protocol, sizeof protocol);
    sys_attr(usb, "bNumInterfaces", text, sizeof text);
    int interfaces = atoi(text);
    sys_attr(usb, "bNumConfigurations", text, sizeof text);
    int composite = (!strcmp(class, "00")
                     || (!strcmp(class, "ef") && !strcmp(subclass, "02") && !strcmp(protocol, "01")))
        && interfaces > 1 && atoi(text) == 1;
    if (composite) {
        sys_attr(interface, "bInterfaceNumber", text, sizeof text);
        unsigned function = (unsigned)strtoul(text, NULL, 16);
        uint32_t parent = text_sum(p->instance);
        snprintf(p->instance, sizeof p->instance, "USB\\VID_%04X&PID_%04X&MI_%02X\\6&%08X&0&%04X", p->vendor,
                 p->product, function, parent, function);
    }
    /* An adapter with several ports on one interface. */
    if (nth) {
        size_t n = strlen(p->instance);
        snprintf(p->instance + n, sizeof p->instance - n, "&%04X", (unsigned)nth);
    }
    if (!sys_attr(usb, "product", p->label, sizeof p->label))
        snprintf(p->label, sizeof p->label, "USB Serial Device");
    return 1;
}

/* Fills in the port a tty's name stands for. Returns 0 for a tty that is
   no serial port of the box. */
static int serial_port_of(const char *node, struct serial_port *p)
{
    char link[PATH_MAX + 64], folder[PATH_MAX], text[64];
    memset(p, 0, sizeof *p);
    snprintf(p->node, sizeof p->node, "%s", node);
    snprintf(link, sizeof link, SYS_CLASS_TTY "/%s/device", node);
    if (!realpath(link, folder))
        return 0;
    if (!strncmp(node, "ttyACM", 6) || !strncmp(node, "ttyUSB", 6)) {
        int nth = sys_attr(folder, "port_number", text, sizeof text) ? atoi(text) : 0;
        for (int up = 0; up < 3; up++) {
            if (sys_attr(folder, "bInterfaceNumber", text, sizeof text))
                return usb_port(folder, p, nth);
            if (!path_up(folder))
                break;
        }
        return 0;
    }
    /* The serial core gives each of its ports a type, 0 for one with no
       chip behind it. */
    snprintf(link, sizeof link, SYS_CLASS_TTY "/%s", node);
    if (!sys_attr(link, "type", text, sizeof text) || atoi(text) == 0)
        return 0;
    sys_attr(link, "iomem_base", text, sizeof text);
    snprintf(p->instance, sizeof p->instance, "ACPI\\PNP0501\\%s", !strncasecmp(text, "0x", 2) ? text + 2 : node);
    snprintf(p->label, sizeof p->label, "Communications Port");
    return 1;
}

static int by_instance(const void *a, const void *b)
{
    int c = strcasecmp(((const struct serial_port *)a)->instance, ((const struct serial_port *)b)->instance);
    return c ? c : strcmp(((const struct serial_port *)a)->node, ((const struct serial_port *)b)->node);
}

/* The ports present now, in the order of their instance IDs. */
static int list_serial_ports(struct serial_port *list, int max)
{
    char console[256];
    int n = 0;
    sys_attr(SYS_CLASS_TTY "/console", "active", console, sizeof console);
    DIR *d = opendir(SYS_CLASS_TTY);
    if (!d)
        return 0;
    for (struct dirent *e; n < max && (e = readdir(d));) {
        if (strncmp(e->d_name, "tty", 3) || strlen(e->d_name) >= sizeof list[n].node)
            continue;
        int taken = 0;
        for (const char *c = console; *c && !taken;) {
            size_t length = strcspn(c, " ");
            taken = length == strlen(e->d_name) && !strncmp(c, e->d_name, length);
            c += length;
            c += strspn(c, " ");
        }
        if (!taken && serial_port_of(e->d_name, &list[n]))
            n++;
    }
    closedir(d);
    qsort(list, (size_t)n, sizeof list[0], by_instance);
    for (int i = 0; i < n; i++) {
        char upper[sizeof list[i].instance];
        size_t c = 0;
        for (; list[i].instance[c]; c++) {
            char ch = list[i].instance[c];
            upper[c] = ch >= 'a' && ch <= 'z' ? (char)(ch - 32) : ch;
        }
        upper[c] = 0;
        int number = 3 + (int)(text_sum(upper) % 254);
        for (int k = 0; k < i; k++) {
            if (list[k].number == number) {
                number = number == 256 ? 3 : number + 1;
                k = -1;
            }
        }
        list[i].number = number;
    }
    return n;
}

/* A port as BoxSerialPorts gives it. sdlbox/serial.c declares the same. */
struct box_serial_port
{
    char com[16];       /* COM57 */
    char instance[208]; /* its instance ID */
    char node[48];      /* /dev/ttyACM0 */
    uint16_t vendor, product;
};

/* The box's layer over SDL reads the ports here for its serial reader
   (sdlbox/serial.c), as the SDL fork's driver reads them on Windows from the
   port class (SDL_serialjoystick.c SERIAL_ReadPortNode, at 7bd9f13988), so
   PadForge's list and the reader's are one. Windows has no such call.
   Returns how many it wrote, at most COUNT. */
EXPORT uint32_t BoxSerialPorts(struct box_serial_port *list, uint32_t count)
{
    struct serial_port *ports = calloc(SERIAL_PORTS_MAX, sizeof *ports);
    if (!list || !ports) {
        free(ports);
        return 0;
    }
    uint32_t n = (uint32_t)list_serial_ports(ports, SERIAL_PORTS_MAX);
    if (n > count)
        n = count;
    for (uint32_t i = 0; i < n; i++) {
        memset(&list[i], 0, sizeof list[i]);
        snprintf(list[i].com, sizeof list[i].com, "COM%d", ports[i].number);
        snprintf(list[i].instance, sizeof list[i].instance, "%s", ports[i].instance);
        snprintf(list[i].node, sizeof list[i].node, DEV_FOLDER "/%s", ports[i].node);
        list[i].vendor = ports[i].vendor;
        list[i].product = ports[i].product;
    }
    free(ports);
    return n;
}

/* The device sets SetupDiGetClassDevsW made of the ports, and the registry
   keys SetupDiOpenDevRegKey opened on them. A caller's handle is one of
   these pointers. */
struct port_set
{
    struct port_set *next;
    int count;
    struct serial_port ports[];
};

struct port_key
{
    struct port_key *next;
    int number;
};

static pthread_mutex_t port_lock = PTHREAD_MUTEX_INITIALIZER;
static struct port_set *port_sets;
static struct port_key *port_keys;

/* A set of the ports present now when the class asked for is the serial
   ports' (GUID_DEVINTERFACE_COMPORT, SerialControllers.cs 253), or NULL. */
static HANDLE port_set_new(const GUID *class_guid)
{
    static const GUID com_port = { 0x86E0D1E0, 0x8089, 0x11D0, { 0x9C, 0xE4, 0x08, 0x00, 0x3E, 0x30, 0x1F, 0x73 } };
    if (!class_guid || memcmp(class_guid, &com_port, sizeof com_port))
        return NULL;
    struct port_set *s = calloc(1, sizeof *s + SERIAL_PORTS_MAX * sizeof s->ports[0]);
    if (!s)
        return NULL;
    s->count = list_serial_ports(s->ports, SERIAL_PORTS_MAX);
    pthread_mutex_lock(&port_lock);
    s->next = port_sets;
    port_sets = s;
    pthread_mutex_unlock(&port_lock);
    return s;
}

static int port_set_has(HANDLE set)
{
    pthread_mutex_lock(&port_lock);
    struct port_set *s = port_sets;
    while (s && (HANDLE)s != set)
        s = s->next;
    pthread_mutex_unlock(&port_lock);
    return s != NULL;
}

static int port_set_free(HANDLE set)
{
    pthread_mutex_lock(&port_lock);
    struct port_set **p = &port_sets;
    while (*p && (HANDLE)*p != set)
        p = &(*p)->next;
    struct port_set *s = *p;
    if (s)
        (*p) = s->next;
    pthread_mutex_unlock(&port_lock);
    free(s);
    return s != NULL;
}

static BOOL port_set_enum(HANDLE set, DWORD index, void *device)
{
    static const GUID ports_class = { 0x4D36E978, 0xE325, 0x11CE, { 0xBF, 0xC1, 0x08, 0x00, 0x2B, 0xE1, 0x03, 0x18 } };
    const struct port_set *s = set;
    SP_DEVINFO_DATA *data = device;
    if (!data || data->cbSize != sizeof *data) {
        errno = ERROR_INVALID_USER_BUFFER;
        return 0;
    }
    if (index >= (DWORD)s->count) {
        errno = ERROR_NO_MORE_ITEMS;
        return 0;
    }
    data->ClassGuid = ports_class;
    data->DevInst = index + 1;
    data->Reserved = 0;
    errno = 0;
    return 1;
}

/* The port a set's device data names, or NULL with the error set. */
static const struct serial_port *port_in_set(HANDLE set, const SP_DEVINFO_DATA *data)
{
    const struct port_set *s = set;
    if (!port_set_has(set)) {
        errno = ERROR_INVALID_HANDLE;
        return NULL;
    }
    if (!data || data->cbSize != sizeof *data || data->DevInst < 1 || data->DevInst > (DWORD)s->count) {
        errno = ERROR_INVALID_PARAMETER;
        return NULL;
    }
    return &s->ports[data->DevInst - 1];
}

static BOOL port_instance_id(HANDLE set, const SP_DEVINFO_DATA *data, WCHAR *id, DWORD size, DWORD *required)
{
    const struct serial_port *p = port_in_set(set, data);
    if (!p)
        return 0;
    DWORD need = (DWORD)strlen(p->instance) + 1;
    if (required)
        required[0] = need;
    if (!id || size < need) {
        errno = ERROR_INSUFFICIENT_BUFFER;
        return 0;
    }
    for (DWORD i = 0; i < need; i++)
        id[i] = (WCHAR)p->instance[i];
    errno = 0;
    return 1;
}

/* A port's friendly name, the descriptive name with the COM name after it
   as Windows writes it, and its description. Any other property is one the
   device does not have (ERROR_INVALID_DATA). */
EXPORT BOOL SetupDiGetDeviceRegistryPropertyW(HANDLE set, SP_DEVINFO_DATA *data, DWORD property, DWORD *type,
                                              uint8_t *buffer, DWORD size, DWORD *required)
{
    const struct serial_port *p = port_in_set(set, data);
    if (!p)
        return 0;
    char text[sizeof p->label + 16];
    if (property == 0x0C) /* SPDRP_FRIENDLYNAME */
        snprintf(text, sizeof text, "%s (COM%d)", p->label, p->number);
    else if (property == 0x00) /* SPDRP_DEVICEDESC */
        snprintf(text, sizeof text, "%s", p->label);
    else {
        errno = ERROR_INVALID_DATA;
        return 0;
    }
    WCHAR *wide = widen(text);
    if (!wide) {
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return 0;
    }
    DWORD need = (DWORD)((wide_len(wide) + 1) * sizeof(WCHAR));
    if (type)
        type[0] = REG_SZ;
    if (required)
        required[0] = need;
    int fits = buffer && size >= need;
    if (fits)
        memcpy(buffer, wide, need);
    free(wide);
    errno = fits ? 0 : ERROR_INSUFFICIENT_BUFFER;
    return fits;
}

/* A port's device key, whose one value is PortName. */
EXPORT HANDLE SetupDiOpenDevRegKey(HANDLE set, SP_DEVINFO_DATA *data, DWORD scope, DWORD profile, DWORD key_type,
                                   DWORD access)
{
    (void)scope;
    (void)profile;
    (void)access;
    const struct serial_port *p = port_in_set(set, data);
    if (!p)
        return (HANDLE)(intptr_t)-1;
    struct port_key *k = key_type == 1 /* DIREG_DEV */ ? calloc(1, sizeof *k) : NULL;
    if (!k) {
        errno = key_type == 1 ? ERROR_NOT_ENOUGH_MEMORY : ERROR_FILE_NOT_FOUND;
        return (HANDLE)(intptr_t)-1;
    }
    k->number = p->number;
    pthread_mutex_lock(&port_lock);
    k->next = port_keys;
    port_keys = k;
    pthread_mutex_unlock(&port_lock);
    errno = 0;
    return k;
}

/* The registry's calls give their error as the result. */
EXPORT int32_t RegQueryValueExW(HANDLE key, const WCHAR *name, DWORD *reserved, DWORD *type, uint8_t *data,
                                DWORD *size)
{
    (void)reserved;
    int number = 0;
    pthread_mutex_lock(&port_lock);
    for (const struct port_key *k = port_keys; k; k = k->next)
        if ((HANDLE)k == key)
            number = k->number;
    pthread_mutex_unlock(&port_lock);
    if (!number)
        return ERROR_INVALID_HANDLE;
    const char *want = "PortName";
    size_t i = 0;
    while (name && want[i] && (name[i] | 0x20) == (want[i] | 0x20))
        i++;
    if (!name || want[i] || name[i])
        return ERROR_FILE_NOT_FOUND;
    if (data && !size)
        return ERROR_INVALID_PARAMETER;
    char text[16];
    WCHAR wide[16];
    DWORD n = (DWORD)snprintf(text, sizeof text, "COM%d", number) + 1;
    for (DWORD c = 0; c < n; c++)
        wide[c] = (WCHAR)text[c];
    if (type)
        type[0] = REG_SZ;
    DWORD room = size ? size[0] : 0, need = n * (DWORD)sizeof(WCHAR);
    if (size)
        size[0] = need;
    if (!data)
        return 0;
    if (room < need)
        return 234; /* ERROR_MORE_DATA */
    memcpy(data, wide, need);
    return 0;
}

EXPORT int32_t RegCloseKey(HANDLE key)
{
    pthread_mutex_lock(&port_lock);
    struct port_key **p = &port_keys;
    while (*p && (HANDLE)*p != key)
        p = &(*p)->next;
    struct port_key *k = *p;
    if (k)
        (*p) = k->next;
    pthread_mutex_unlock(&port_lock);
    free(k);
    return k ? 0 : ERROR_INVALID_HANDLE;
}

/* The descriptors CreateFileW opened on a port, with the timeouts
   SetCommTimeouts gave each. .NET closes such a descriptor itself, so an
   entry stands until its number is opened as a port again, and the file's
   device and inode tell whether the number still is that port. */
struct open_port
{
    struct open_port *next;
    int fd;
    dev_t device;
    ino_t inode;
    DWORD timeouts[5]; /* COMMTIMEOUTS, in its order */
};

static struct open_port *open_ports;

/* The entry a descriptor's number has now. Called under port_lock. */
static struct open_port *open_port_of(int fd)
{
    struct stat st;
    struct open_port *o = open_ports;
    while (o && o->fd != fd)
        o = o->next;
    if (!o || fstat(fd, &st) != 0 || !S_ISCHR(st.st_mode) || st.st_rdev != o->device || st.st_ino != o->inode)
        return NULL;
    return o;
}

/* The descriptor a handle holds when it is a port CreateFileW opened, or
   -1. */
static int port_fd(HANDLE h)
{
    int fd = file_fd(h);
    if (fd < 0)
        return -1;
    pthread_mutex_lock(&port_lock);
    int is = open_port_of(fd) != NULL;
    pthread_mutex_unlock(&port_lock);
    return is ? fd : -1;
}

/* CloseHandle for a port CreateFileW opened, for the box's reader of serial
   controllers. A port that stays open keeps its claim, and its next open is
   refused. A terminal whose other end stays open would keep the claim past
   the close, so it is given back first. The close can wait for bytes on
   their way out, so it runs outside port_lock. Returns 1 when the handle was
   one. */
static int close_port_fd(HANDLE handle)
{
    int fd = file_fd(handle);
    if (fd < 0)
        return 0;
    pthread_mutex_lock(&port_lock);
    struct open_port *o = open_port_of(fd), **at = &open_ports;
    while (o && *at != o)
        at = &(*at)->next;
    if (o)
        *at = o->next;
    pthread_mutex_unlock(&port_lock);
    if (!o)
        return 0;
    free(o);
    ioctl(fd, TIOCNXCL);
    close(fd);
    return 1;
}

/* Windows' error for a port's failed call. A port whose device is gone
   answers EIO. */
static DWORD port_error(int e)
{
    return e == EIO ? ERROR_DEVICE_NOT_CONNECTED : hid_error(e);
}

/* Opens the port a COM name stands for, \\.\COM5 or COM5. Windows gives a
   port to one opener at a time and refuses the next with
   ERROR_ACCESS_DENIED, which TIOCEXCL does here. A name no port has gives
   ERROR_FILE_NOT_FOUND. The open waits up to 50 ms for udev to give the node
   its group, as open_hid_path does. The line passes bytes unchanged from the
   start: a tty begins with echo on, which would send what a device says
   back to it. The speed stays as it was until SetCommState sets it. */
static HANDLE open_port_path(const WCHAR *name, int *taken)
{
    static const WCHAR device[] = { '\\', '\\', '.', '\\', 0 };
    taken[0] = 0;
    if (!name)
        return NULL;
    const WCHAR *w = name;
    int prefix = 0;
    while (device[prefix] && w[prefix] == device[prefix])
        prefix++;
    if (!device[prefix])
        w += prefix;
    if ((w[0] | 0x20) != 'c' || (w[1] | 0x20) != 'o' || (w[2] | 0x20) != 'm' || w[3] < '1' || w[3] > '9')
        return NULL;
    int number = 0, digits = 0;
    for (w += 3; *w >= '0' && *w <= '9' && digits < 5; w++, digits++)
        number = number * 10 + (*w - '0');
    if (*w)
        return NULL;
    taken[0] = 1;

    struct serial_port *ports = calloc(SERIAL_PORTS_MAX, sizeof *ports);
    if (!ports) {
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return (HANDLE)(intptr_t)-1;
    }
    char path[64] = "";
    int n = list_serial_ports(ports, SERIAL_PORTS_MAX);
    for (int i = 0; i < n; i++)
        if (ports[i].number == number)
            snprintf(path, sizeof path, DEV_FOLDER "/%s", ports[i].node);
    free(ports);
    if (!path[0]) {
        errno = ERROR_FILE_NOT_FOUND;
        return (HANDLE)(intptr_t)-1;
    }

    struct open_port *entry = calloc(1, sizeof *entry);
    if (!entry) {
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return (HANDLE)(intptr_t)-1;
    }
    /* The open and its claim on the port are one step for the process. */
    pthread_mutex_lock(&port_lock);
    int fd = -1;
    for (int attempt = 0; attempt < 50; attempt++) {
        fd = open(path, O_RDWR | O_NOCTTY | O_NONBLOCK | O_CLOEXEC);
        if (fd >= 0 || errno != EACCES)
            break;
        usleep(1000);
    }
    int failed = errno;
    struct stat st;
    struct termios2 line;
    if (fd >= 0 && (fstat(fd, &st) != 0 || ioctl(fd, TIOCEXCL) != 0 || ioctl(fd, TCGETS2, &line) != 0)) {
        failed = errno;
        close(fd);
        fd = -1;
    }
    if (fd < 0) {
        pthread_mutex_unlock(&port_lock);
        free(entry);
        errno = failed == EBUSY || failed == EACCES || failed == EPERM ? ERROR_ACCESS_DENIED : ERROR_FILE_NOT_FOUND;
        return (HANDLE)(intptr_t)-1;
    }
    line.c_iflag = IGNBRK;
    line.c_oflag = 0;
    line.c_lflag = 0;
    line.c_cflag |= CREAD | CLOCAL;
    line.c_cc[VMIN] = 1;
    line.c_cc[VTIME] = 0;
    ioctl(fd, TCSETS2, &line);

    struct open_port *o = open_ports;
    while (o && o->fd != fd)
        o = o->next;
    if (o)
        free(entry);
    else {
        o = entry;
        o->fd = fd;
        o->next = open_ports;
        open_ports = o;
    }
    o->device = st.st_rdev;
    o->inode = st.st_ino;
    memset(o->timeouts, 0, sizeof o->timeouts);
    pthread_mutex_unlock(&port_lock);
    errno = 0;
    return (HANDLE)(intptr_t)fd;
}

/* DCB (winbase.h), 28 bytes. The bits of flags: 0 binary, 2 CTS holds the
   output, 4-5 DTR, 8 XON and XOFF hold the output, 9 they hold the input,
   12-13 RTS. DTR and RTS are 0 off, 1 on and 2 handshake, and RTS alone
   has 3, on while bytes go out. */
typedef struct
{
    DWORD length, baud, flags;
    uint16_t reserved, xon_limit, xoff_limit;
    uint8_t byte_size, parity, stop_bits;
    char xon, xoff, error, eof, event;
    uint16_t reserved1;
} DCB;

/* Raises or drops one of a port's lines. A port with no such lines, as an
   adapter with only its two data wires has, answers EINVAL or ENOTTY, and
   Windows' driver takes the request for such a port. */
static int port_line(int fd, int bit, int on)
{
    if (ioctl(fd, on ? TIOCMBIS : TIOCMBIC, &bit) == 0 || errno == EINVAL || errno == ENOTTY)
        return 1;
    return 0;
}

/* The calls that set and read a port's line, for FlydigiScreenSender.cs
   (SerialOtaLink.Open) and OwnLightingChannels.cs (OpenSerial). Each fails
   with ERROR_INVALID_HANDLE on a handle that is no open port. What each DCB
   field becomes follows Wine's dlls/ntdll/unix/serial.c (set_baud_rate,
   set_line_control and set_handflow, 494-790). A Linux port has no RTS that
   follows its output by itself, so that setting is refused, as Wine's is
   (656-658). SetupComm's buffer sizes are the driver's own on Linux. */
EXPORT BOOL SetupComm(HANDLE file, DWORD in_size, DWORD out_size)
{
    (void)in_size;
    (void)out_size;
    int fd = port_fd(file);
    errno = fd < 0 ? ERROR_INVALID_HANDLE : 0;
    return fd >= 0;
}

EXPORT BOOL GetCommState(HANDLE file, DCB *dcb)
{
    int fd = port_fd(file), lines = 0;
    struct termios2 t;
    if (fd < 0 || !dcb) {
        errno = fd < 0 ? ERROR_INVALID_HANDLE : ERROR_INVALID_PARAMETER;
        return 0;
    }
    if (ioctl(fd, TCGETS2, &t) != 0) {
        errno = port_error(errno);
        return 0;
    }
    if (ioctl(fd, TIOCMGET, &lines) != 0)
        lines = TIOCM_DTR | TIOCM_RTS;
    memset(dcb, 0, sizeof *dcb);
    dcb->length = sizeof *dcb;
    dcb->baud = t.c_ospeed;
    dcb->flags = 1u | (t.c_cflag & CRTSCTS ? 1u << 2 : 0) | (lines & TIOCM_DTR ? 1u << 4 : 0)
        | (t.c_iflag & IXON ? 1u << 8 : 0) | (t.c_iflag & IXOFF ? 1u << 9 : 0)
        | (t.c_cflag & CRTSCTS ? 2u << 12 : lines & TIOCM_RTS ? 1u << 12 : 0);
    dcb->byte_size = (uint8_t)((t.c_cflag & CSIZE) == CS5 ? 5 : (t.c_cflag & CSIZE) == CS6 ? 6
                               : (t.c_cflag & CSIZE) == CS7 ? 7 : 8);
    dcb->parity = (uint8_t)(!(t.c_cflag & PARENB) ? 0 : (t.c_cflag & PARODD ? 1 : 2) + (t.c_cflag & CMSPAR ? 2 : 0));
    dcb->stop_bits = (uint8_t)(!(t.c_cflag & CSTOPB) ? 0 : dcb->byte_size == 5 ? 1 : 2);
    dcb->xon = (char)t.c_cc[VSTART];
    dcb->xoff = (char)t.c_cc[VSTOP];
    errno = 0;
    return 1;
}

EXPORT BOOL SetCommState(HANDLE file, const DCB *dcb)
{
    static const tcflag_t sizes[4] = { CS5, CS6, CS7, CS8 };
    int fd = port_fd(file);
    struct termios2 t;
    if (fd < 0 || !dcb) {
        errno = fd < 0 ? ERROR_INVALID_HANDLE : ERROR_INVALID_PARAMETER;
        return 0;
    }
    unsigned dtr = (dcb->flags >> 4) & 3u, rts = (dcb->flags >> 12) & 3u;
    if (!dcb->baud || dcb->byte_size < 5 || dcb->byte_size > 8 || dcb->parity > 4 || dcb->stop_bits > 2 || dtr == 3
        || rts == 3) {
        errno = rts == 3 ? ERROR_NOT_SUPPORTED : ERROR_INVALID_PARAMETER;
        return 0;
    }
    if (ioctl(fd, TCGETS2, &t) != 0) {
        errno = port_error(errno);
        return 0;
    }
    t.c_iflag = IGNBRK | (dcb->parity ? INPCK : 0) | (dcb->flags & (1u << 8) ? IXON : 0)
        | (dcb->flags & (1u << 9) ? IXOFF : 0);
    t.c_oflag = 0;
    t.c_lflag = 0;
    t.c_cflag &= ~(tcflag_t)(CBAUD | (CBAUD << IBSHIFT) | CSIZE | CSTOPB | PARENB | PARODD | CMSPAR | CRTSCTS);
    t.c_cflag |= BOTHER | CREAD | CLOCAL | sizes[dcb->byte_size - 5];
    if (dcb->stop_bits)
        t.c_cflag |= CSTOPB;
    if (dcb->parity)
        t.c_cflag |= PARENB | (dcb->parity == 1 || dcb->parity == 3 ? PARODD : 0) | (dcb->parity >= 3 ? CMSPAR : 0);
    if ((dcb->flags & (1u << 2)) || rts == 2)
        t.c_cflag |= CRTSCTS;
    t.c_ispeed = t.c_ospeed = dcb->baud;
    t.c_cc[VMIN] = 1;
    t.c_cc[VTIME] = 0;
    t.c_cc[VSTART] = (cc_t)dcb->xon;
    t.c_cc[VSTOP] = (cc_t)dcb->xoff;
    if (ioctl(fd, TCSETS2, &t) != 0 || !port_line(fd, TIOCM_DTR, dtr != 0) || !port_line(fd, TIOCM_RTS, rts != 0)) {
        errno = port_error(errno);
        return 0;
    }
    errno = 0;
    return 1;
}

EXPORT BOOL SetCommTimeouts(HANDLE file, const DWORD *timeouts)
{
    int fd = file_fd(file);
    if (!timeouts) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    pthread_mutex_lock(&port_lock);
    struct open_port *o = fd < 0 ? NULL : open_port_of(fd);
    if (o)
        memcpy(o->timeouts, timeouts, sizeof o->timeouts);
    pthread_mutex_unlock(&port_lock);
    errno = o ? 0 : ERROR_INVALID_HANDLE;
    return o != NULL;
}

/* SETRTS 3, CLRRTS 4, SETDTR 5, CLRDTR 6, SETBREAK 8 and CLRBREAK 9
   (winbase.h). */
EXPORT BOOL EscapeCommFunction(HANDLE file, DWORD function)
{
    int fd = port_fd(file), done;
    if (fd < 0) {
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    switch (function) {
    case 3: case 4:
        done = port_line(fd, TIOCM_RTS, function == 3);
        break;
    case 5: case 6:
        done = port_line(fd, TIOCM_DTR, function == 5);
        break;
    case 8: case 9:
        done = ioctl(fd, function == 8 ? TIOCSBRK : TIOCCBRK) == 0;
        break;
    default:
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    errno = done ? 0 : port_error(errno);
    return done;
}

/* PURGE_TXCLEAR 4 and PURGE_RXCLEAR 8 drop what waits to go out and what
   came in. PURGE_TXABORT 1 and PURGE_RXABORT 2 end overlapped requests, and
   a port has none here (port_read, below). */
EXPORT BOOL PurgeComm(HANDLE file, DWORD flags)
{
    int fd = port_fd(file);
    if (fd < 0) {
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    if (((flags & 4) && ioctl(fd, TCFLSH, TCOFLUSH) != 0) || ((flags & 8) && ioctl(fd, TCFLSH, TCIFLUSH) != 0)) {
        errno = port_error(errno);
        return 0;
    }
    errno = 0;
    return 1;
}

/* OwnLightingChannels.cs asks this to learn whether the port is still there
   (SerialConnected). COMSTAT (winbase.h) is the flags, the bytes that came
   in and the bytes still to go out. Linux keeps no per-handle error bits, so
   none are reported. */
EXPORT BOOL ClearCommError(HANDLE file, DWORD *errors, DWORD *status)
{
    int fd = port_fd(file), in = 0, out = 0;
    if (errors)
        errors[0] = 0;
    if (fd < 0) {
        errno = ERROR_INVALID_HANDLE;
        return 0;
    }
    if (ioctl(fd, FIONREAD, &in) != 0 || ioctl(fd, TIOCOUTQ, &out) != 0) {
        errno = port_error(errno);
        return 0;
    }
    if (status) {
        status[0] = 0;
        status[1] = (DWORD)in;
        status[2] = (DWORD)out;
    }
    errno = 0;
    return 1;
}

/* A request's whole time in milliseconds from its two timeouts, or -1 for
   no limit (Wine's dlls/ntdll/unix/file.c get_io_timeouts, 5863-5885). */
static int64_t port_limit(DWORD multiplier, DWORD constant, DWORD length)
{
    if (!multiplier && !constant)
        return -1;
    return (int64_t)constant + (multiplier == 0xFFFFFFFFu ? 0 : (int64_t)multiplier * length);
}

static void port_timeouts(int fd, DWORD *timeouts)
{
    memset(timeouts, 0, 5 * sizeof timeouts[0]);
    pthread_mutex_lock(&port_lock);
    const struct open_port *o = open_port_of(fd);
    if (o)
        memcpy(timeouts, o->timeouts, sizeof o->timeouts);
    pthread_mutex_unlock(&port_lock);
}

/* ReadFile on a port, by COMMTIMEOUTS' rules: the read ends when the buffer
   is full, when its whole time is over, or when the interval passes after a
   byte with no other. An interval of MAXDWORD with no other timeout takes
   what waits, and one of MAXDWORD with a multiplier of MAXDWORD ends at the
   first bytes. A read whose time ends succeeds with the bytes it has. The
   request ends within the call, with or without an OVERLAPPED. */
static BOOL port_read(int fd, void *buffer, DWORD length, DWORD *count, OVERLAPPED *ov)
{
    DWORD t[5], got = 0;
    port_timeouts(fd, t);
    int64_t limit = port_limit(t[1], t[2], length), interval = t[0] ? (int64_t)t[0] : -1;
    int first = t[0] == 0xFFFFFFFFu && t[1] == 0xFFFFFFFFu;
    if (t[0] == 0xFFFFFFFFu && !t[1] && !t[2])
        limit = 0;
    int64_t start = mono_ns(), last = start;
    overlapped_event(ov, 0);
    if (!buffer && length)
        return io_done(ov, ERROR_INVALID_PARAMETER, 0);
    while (got < length) {
        ssize_t n = read(fd, (uint8_t *)buffer + got, length - got);
        if (n < 0 && errno == EINTR)
            continue;
        if (n == 0 || (n < 0 && errno != EAGAIN))
            return io_done(ov, n ? port_error(errno) : ERROR_DEVICE_NOT_CONNECTED, 0);
        int64_t now = mono_ns();
        if (n > 0) {
            got += (DWORD)n;
            last = now;
            continue;
        }
        if (got && first)
            break;
        int64_t wait = -1;
        if (limit >= 0)
            wait = limit - (now - start) / 1000000;
        if (got && interval >= 0) {
            int64_t gap = interval - (now - last) / 1000000;
            if (wait < 0 || gap < wait)
                wait = limit >= 0 && wait <= 0 ? 0 : gap > 0 ? gap : 0;
            if (gap <= 0)
                break;
        }
        if (limit >= 0 && wait <= 0)
            break;
        struct pollfd p = { .fd = fd, .events = POLLIN };
        poll(&p, 1, wait < 0 ? -1 : wait > INT_MAX ? INT_MAX : (int)wait);
    }
    if (count)
        count[0] = got;
    return io_done(ov, 0, got);
}

/* WriteFile on a port. It returns when the bytes have left for the device,
   as Windows' port driver completes a write, or when its time is over, with
   the count that went out and the rest dropped. */
static BOOL port_write(int fd, const void *buffer, DWORD length, DWORD *count, OVERLAPPED *ov)
{
    DWORD t[5], put = 0;
    port_timeouts(fd, t);
    int64_t limit = port_limit(t[3], t[4], length), start = mono_ns();
    overlapped_event(ov, 0);
    if (!buffer && length)
        return io_done(ov, ERROR_INVALID_PARAMETER, 0);
    for (;;) {
        int out = 0;
        if (put < length) {
            ssize_t n = write(fd, (const uint8_t *)buffer + put, length - put);
            if (n < 0 && errno == EINTR)
                continue;
            if (n < 0 && errno != EAGAIN)
                return io_done(ov, port_error(errno), 0);
            if (n > 0) {
                put += (DWORD)n;
                continue;
            }
        } else if (ioctl(fd, TIOCOUTQ, &out) != 0)
            return io_done(ov, port_error(errno), 0);
        else if (out <= 0)
            break;
        int64_t left = limit < 0 ? 1 : limit - (mono_ns() - start) / 1000000;
        if (left <= 0) {
            ioctl(fd, TIOCOUTQ, &out);
            ioctl(fd, TCFLSH, TCOFLUSH);
            put = out > 0 && (DWORD)out < put ? put - (DWORD)out : out > 0 ? 0 : put;
            break;
        }
        if (put < length) {
            struct pollfd p = { .fd = fd, .events = POLLOUT };
            poll(&p, 1, limit < 0 ? 1000 : left > INT_MAX ? INT_MAX : (int)left);
        } else
            usleep(500);
    }
    if (count)
        count[0] = put;
    return io_done(ov, 0, put);
}

/* .NET binds a call declared with no EntryPoint by its exact name on Linux. On
   Windows it binds a CharSet.Unicode declaration to the W export and a default
   one to the A export, and Windows' libraries export only those. PadForge
   declares these calls by their plain names (CreateFile in Ds3DirectService.cs
   and five other files, SetupDiGetClassDevs in seven,
   SetupDiGetDeviceInterfaceDetail in five, SetupDiGetDeviceInstanceId in four,
   GetModuleHandle in three, GetMonitorInfo in two, SystemParametersInfo in
   OskWindows.cs, PostThreadMessage and GetRawInputDeviceInfo in
   PrecisionTouchpadReader.cs, MapVirtualKeyEx in DirectInputKeys.cs,
   MapVirtualKey in InputManager.Step4b.EvaluateMacros.cs), so each plain name
   answers as its W form. GetMonitorInfo,
   SystemParametersInfo, PostThreadMessage, GetRawInputDeviceInfo,
   MapVirtualKeyEx and MapVirtualKey are declared with the default character
   set and bind their A forms on Windows. None of those answers carries text but
   the characters of MapVirtualKeyEx and MapVirtualKey, which are ASCII on the
   US layout and so the same in both forms, and a Raw Input name, which that
   reader asks GetRawInputDeviceInfoW for (PrecisionTouchpadReader.cs
   1714-1726). */
EXPORT HANDLE CreateFile(const WCHAR *name, DWORD access, DWORD share, void *security, DWORD disposition,
                         DWORD flags, HANDLE template_file)
{
    return CreateFileW(name, access, share, security, disposition, flags, template_file);
}

EXPORT HANDLE SetupDiGetClassDevs(const GUID *class_guid, const WCHAR *enumerator, HANDLE parent, DWORD flags)
{
    return SetupDiGetClassDevsW(class_guid, enumerator, parent, flags);
}

EXPORT BOOL SetupDiGetDeviceInterfaceDetail(HANDLE set, const SP_DEVICE_INTERFACE_DATA *interface_data, void *detail,
                                            DWORD size, DWORD *required, SP_DEVINFO_DATA *device)
{
    return SetupDiGetDeviceInterfaceDetailW(set, interface_data, detail, size, required, device);
}

EXPORT BOOL SetupDiGetDeviceInstanceId(HANDLE set, const SP_DEVINFO_DATA *device, WCHAR *id, DWORD size,
                                       DWORD *required)
{
    return SetupDiGetDeviceInstanceIdW(set, device, id, size, required);
}

EXPORT DWORD MapVirtualKeyEx(DWORD code, DWORD type, HANDLE layout)
{
    return MapVirtualKeyExW(code, type, layout);
}

EXPORT uint32_t GetRawInputDeviceInfo(HANDLE handle, uint32_t command, void *data, uint32_t *size)
{
    return GetRawInputDeviceInfoW(handle, command, data, size);
}

EXPORT HANDLE GetModuleHandle(const WCHAR *name)
{
    return GetModuleHandleW(name);
}

EXPORT BOOL GetMonitorInfo(void *monitor, void *info)
{
    return GetMonitorInfoW(monitor, info);
}

EXPORT BOOL SystemParametersInfo(DWORD action, DWORD param, void *value, DWORD ini)
{
    return SystemParametersInfoW(action, param, value, ini);
}

EXPORT BOOL PostThreadMessage(DWORD thread, uint32_t message, intptr_t wparam, intptr_t lparam)
{
    return PostThreadMessageW(thread, message, wparam, lparam);
}

/* A macro's key step, a menu cell's key and a Text Block's Enter and Tab ask
   it for the key's scan code (InputManager.Step4b.EvaluateMacros.cs
   9004-9009 and 9099-9104). */
EXPORT DWORD MapVirtualKey(DWORD code, DWORD type)
{
    return MapVirtualKeyW(code, type);
}

/* ---- winusb: a DualShock 3 and a Navigation controller ---- */

/* PadForge reads these two pads itself. On a PC their driver is WinUSB, and
   Ds3DirectService reads the input pipe and sends the HID requests SET_REPORT
   and GET_REPORT on the control pipe (Ds3DirectService.cs 659-723, 997-1008,
   1075-1136 and 1299-1311 at b09a9a31c). On the box the pad's hidraw node takes the same
   calls: a read of the pipe is a read of the node, and the two requests are
   its ioctls. The node hands a report over as the pad sent it, the pressures
   among them, where the event node hid-sony makes has two of the twelve
   (hid-sony.c 695-740 at rpi-6.18.y c9052a6). Ds3Node.cs finds the node, and
   CreateFileW above opens it.

   hid-sony changes two things. It has read reports 0xF2 and 0xF5, which sets
   the pad going, before the node is there (sixaxis_set_operational_usb,
   1131-1178, called from sony_input_configured), and over Bluetooth it has
   sent report 0xF4 (1180-1196). So the 0xF4 PadForge starts a pad with
   (Ds3DirectService.cs 911-945) counts as sent. hidraw would also put the
   report's ID before its four bytes, which WinUSB does not (usbhid/hid-core.c
   906-943). And hid-sony turns each of a DualShock 3's four motion words
   around in the report itself (925-942), before hidraw has it (hid-core.c
   2171 and 2099). They are turned back here, since PadForge reads them high
   byte first, as the pad sends them. */
#define ERROR_SEM_TIMEOUT 121
#define PIPE_TRANSFER_TIMEOUT 3u
#define HID_REPORT_TYPE_OUTPUT 2
#define HID_REPORT_TYPE_FEATURE 3
#define DS3_REPORT_SIZE 49
#define DS3_ENABLE 0xF4

/* WINUSB_SETUP_PACKET, passed by value (winusb.h, as PadForge declares it). */
typedef struct
{
    uint8_t RequestType, Request;
    uint16_t Value, Index, Length;
} WINUSB_SETUP_PACKET;

_Static_assert(sizeof(WINUSB_SETUP_PACKET) == 8, "WINUSB_SETUP_PACKET");

typedef struct
{
    uint8_t bLength, bDescriptorType, bInterfaceNumber, bAlternateSetting, bNumEndpoints;
    uint8_t bInterfaceClass, bInterfaceSubClass, bInterfaceProtocol, iInterface;
} USB_INTERFACE_DESCRIPTOR;

typedef struct
{
    int32_t PipeType;
    uint8_t PipeId;
    uint16_t MaximumPacketSize;
    uint8_t Interval;
} WINUSB_PIPE_INFORMATION;

_Static_assert(sizeof(USB_INTERFACE_DESCRIPTOR) == 9, "USB_INTERFACE_DESCRIPTOR");
_Static_assert(sizeof(WINUSB_PIPE_INFORMATION) == 12, "WINUSB_PIPE_INFORMATION");

/* The interface handle. The node's descriptor stays the caller's, who closes
   it after WinUsb_Free as on Windows (Ds3DirectService.cs 1385-1386). */
struct winusb_pad
{
    int fd;
    int sony;      /* hid-sony has the pad */
    int turned;    /* and turned its motion words around */
    DWORD timeout; /* the pipe's, in milliseconds, 0 for none */
};

/* Whether hid-sony drives the HID device behind a node: the name its driver
   link ends in. */
static int driven_by_sony(int fd)
{
    struct stat st;
    char link[96], target[PATH_MAX];
    if (fstat(fd, &st) != 0)
        return 0;
    snprintf(link, sizeof link, "/sys/dev/char/%u:%u/device/driver", major(st.st_rdev), minor(st.st_rdev));
    ssize_t n = readlink(link, target, sizeof target - 1);
    if (n <= 0)
        return 0;
    target[n] = 0;
    const char *name = strrchr(target, '/');
    return name && !strcmp(name + 1, "sony");
}

EXPORT BOOL WinUsb_Initialize(HANDLE device, HANDLE *interface)
{
    int fd = hid_fd(device);
    struct hidraw_devinfo id;
    if (fd < 0 || !interface) {
        errno = fd < 0 ? ERROR_INVALID_HANDLE : ERROR_INVALID_PARAMETER;
        return 0;
    }
    if (ioctl(fd, HIDIOCGRAWINFO, &id) < 0) {
        errno = hid_error(errno);
        return 0;
    }
    struct winusb_pad *pad = calloc(1, sizeof *pad);
    if (!pad) {
        errno = ERROR_NOT_ENOUGH_MEMORY;
        return 0;
    }
    pad->fd = fd;
    pad->sony = driven_by_sony(fd);
    pad->turned = pad->sony && (uint16_t)id.vendor == 0x054C && (uint16_t)id.product == 0x0268;
    interface[0] = pad;
    errno = 0;
    return 1;
}

EXPORT BOOL WinUsb_Free(HANDLE interface)
{
    free(interface);
    errno = 0;
    return 1;
}

/* The interface as far as PadForge asks: it looks for the one interrupt pipe
   that brings input, and hands its address back to WinUsb_ReadPipe. */
EXPORT BOOL WinUsb_QueryInterfaceSettings(HANDLE interface, uint8_t alternate, USB_INTERFACE_DESCRIPTOR *settings)
{
    if (!interface || !settings) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    if (alternate) {
        errno = ERROR_NO_MORE_ITEMS;
        return 0;
    }
    settings[0] = (USB_INTERFACE_DESCRIPTOR){ .bLength = 9, .bDescriptorType = 4, .bNumEndpoints = 1, .bInterfaceClass = 3 };
    errno = 0;
    return 1;
}

EXPORT BOOL WinUsb_QueryPipe(HANDLE interface, uint8_t alternate, uint8_t index, WINUSB_PIPE_INFORMATION *pipe)
{
    if (!interface || !pipe) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    if (alternate || index) {
        errno = ERROR_NO_MORE_ITEMS;
        return 0;
    }
    pipe[0] = (WINUSB_PIPE_INFORMATION){ .PipeType = 3, .PipeId = 0x81, .MaximumPacketSize = 64, .Interval = 1 };
    errno = 0;
    return 1;
}

EXPORT BOOL WinUsb_SetPipePolicy(HANDLE interface, uint8_t pipe, DWORD policy, DWORD length, const void *value)
{
    struct winusb_pad *pad = interface;
    (void)pipe;
    if (!pad || !value || policy != PIPE_TRANSFER_TIMEOUT || length < sizeof pad->timeout) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    memcpy(&pad->timeout, value, sizeof pad->timeout);
    errno = 0;
    return 1;
}

/* One input report, its ID first. With none within the pipe's timeout the
   read fails with ERROR_SEM_TIMEOUT, on which PadForge looks whether it
   should stop and reads again (Ds3DirectService.cs 1159-1160). .NET's own
   signals end a wait early (EINTR), which reads as the same. A pad that is
   gone fails with ERROR_GEN_FAILURE, since hidraw answers EIO for it
   (hidraw.c, hidraw_read), and PadForge then lets it go. */
EXPORT BOOL WinUsb_ReadPipe(HANDLE interface, uint8_t pipe, uint8_t *buffer, DWORD length, DWORD *transferred,
                            OVERLAPPED *ov)
{
    const struct winusb_pad *pad = interface;
    (void)pipe;
    (void)ov;
    if (transferred)
        transferred[0] = 0;
    if (!pad || !buffer) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    struct pollfd p = { .fd = pad->fd, .events = POLLIN };
    int ready = poll(&p, 1, pad->timeout ? (int)pad->timeout : -1);
    ssize_t n = ready > 0 ? read(pad->fd, buffer, length) : 0;
    if (ready < 0 || n < 0) {
        errno = errno == EINTR || errno == EAGAIN ? ERROR_SEM_TIMEOUT : (int)hid_error(errno);
        return 0;
    }
    if (n == 0) {
        errno = ready ? ERROR_GEN_FAILURE : ERROR_SEM_TIMEOUT;
        return 0;
    }
    if (pad->turned && n == DS3_REPORT_SIZE && buffer[0] == 1)
        for (int i = 41; i < DS3_REPORT_SIZE; i += 2) {
            uint8_t low = buffer[i];
            buffer[i] = buffer[i + 1];
            buffer[i + 1] = low;
        }
    if (transferred)
        transferred[0] = (DWORD)n;
    errno = 0;
    return 1;
}

/* SET_REPORT (0x21, 0x09) of an output or a feature report, and GET_REPORT
   (0xA1, 0x01) of a feature report, on the control pipe (HID 1.11, 7.2). The
   report's type and ID are the setup's value. hidraw takes the ID as the
   first byte, and hid-sony's quirks have the kernel send an output report to
   these pads on the control pipe without it (hid-sony.c 1929-1930 and
   1945-1962), so the pad gets the bytes PadForge gives. */
EXPORT BOOL WinUsb_ControlTransfer(HANDLE interface, WINUSB_SETUP_PACKET setup, uint8_t *buffer, DWORD length,
                                   DWORD *transferred, OVERLAPPED *ov)
{
    const struct winusb_pad *pad = interface;
    int set = setup.RequestType == 0x21 && setup.Request == 0x09;
    int get = setup.RequestType == 0xA1 && setup.Request == 0x01;
    int type = setup.Value >> 8, id = setup.Value & 0xFF;
    uint8_t report[256];
    int n;
    (void)ov;
    if (transferred)
        transferred[0] = 0;
    if (!pad || !buffer || !length || length >= sizeof report) {
        errno = ERROR_INVALID_PARAMETER;
        return 0;
    }
    if (!(set && (type == HID_REPORT_TYPE_OUTPUT || type == HID_REPORT_TYPE_FEATURE))
        && !(get && type == HID_REPORT_TYPE_FEATURE)) {
        errno = ERROR_NOT_SUPPORTED;
        return 0;
    }
    report[0] = (uint8_t)id;
    if (set)
        memcpy(report + 1, buffer, length);
    if (set && type == HID_REPORT_TYPE_FEATURE && id == DS3_ENABLE && pad->sony)
        n = (int)length;
    else
        do
            n = ioctl(pad->fd,
                      get                              ? HIDIOCGFEATURE(length)
                      : type == HID_REPORT_TYPE_OUTPUT ? HIDIOCSOUTPUT(length + 1)
                                                       : HIDIOCSFEATURE(length + 1),
                      report);
        while (n < 0 && errno == EINTR);
    if (n < 0) {
        errno = hid_error(errno);
        return 0;
    }
    if (get)
        memcpy(buffer, report, (size_t)n);
    if (transferred)
        transferred[0] = get ? (DWORD)n : length;
    errno = 0;
    return 1;
}

/* ---- shell32 ---- */

/* SHGetKnownFolderPath, for the problem recorder's review, whose save box
   opens in the user's Downloads folder the first time (PadForge's
   RecordingFolder.cs 67-75, MainWindow.ProblemRecording.cs 319). The box's
   user has no Downloads folder: a saved recording goes to the page's
   computer. The call fails with E_FAIL (winerror.h) and no path, and
   PadForge then names no folder (RecordingFolder.cs 72). */
EXPORT int32_t SHGetKnownFolderPath(const void *folder_id, DWORD flags, HANDLE token, WCHAR **path)
{
    (void)folder_id;
    (void)flags;
    (void)token;
    if (path != NULL)
        path[0] = NULL;
    return (int32_t)0x80004005u;
}
