/* The events SDL_blegattjoystick.c waits on: set by one thread, waited for by
   another, and reset as the wait ends (core/windows/SDL_windows.h). And the
   clock of the reader's own threads. */
#include "core/windows/SDL_windows.h"

#include <time.h>

#include "ble.h"

struct ble_event {
    SDL_Mutex *lock;
    SDL_Condition *changed;
    bool set;
};

Uint64 ble_ticks(void)
{
    struct timespec now;
    clock_gettime(CLOCK_MONOTONIC, &now);
    return (Uint64)now.tv_sec * 1000 + (Uint64)now.tv_nsec / 1000000;
}

HANDLE ble_event_create(void)
{
    HANDLE event = SDL_calloc(1, sizeof(*event));
    if (!event)
        return NULL;
    event->lock = SDL_CreateMutex();
    event->changed = SDL_CreateCondition();
    if (!event->lock || !event->changed) {
        ble_event_destroy(event);
        return NULL;
    }
    return event;
}

void ble_event_set(HANDLE event)
{
    if (!event)
        return;
    SDL_LockMutex(event->lock);
    event->set = true;
    SDL_SignalCondition(event->changed);
    SDL_UnlockMutex(event->lock);
}

void ble_event_wait(HANDLE event, DWORD milliseconds)
{
    if (!event)
        return;
    Uint64 end = ble_ticks() + milliseconds;
    SDL_LockMutex(event->lock);
    while (!event->set) {
        if (milliseconds == INFINITE) {
            SDL_WaitCondition(event->changed, event->lock);
            continue;
        }
        Uint64 now = ble_ticks();
        if (now >= end)
            break;
        SDL_WaitConditionTimeout(event->changed, event->lock, (Sint32)SDL_min(end - now, 1000));
    }
    event->set = false;
    SDL_UnlockMutex(event->lock);
}

void ble_event_destroy(HANDLE event)
{
    if (!event)
        return;
    SDL_DestroyCondition(event->changed);
    SDL_DestroyMutex(event->lock);
    SDL_free(event);
}
