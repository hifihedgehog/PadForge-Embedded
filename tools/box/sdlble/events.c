/* The events SDL_blegattjoystick.c waits on: set by one thread, waited for by
   another, and reset as the wait ends (core/windows/SDL_windows.h). */
#include "core/windows/SDL_windows.h"

struct ble_event {
    SDL_Mutex *lock;
    SDL_Condition *changed;
    bool set;
};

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
    Uint64 end = SDL_GetTicks() + milliseconds;
    SDL_LockMutex(event->lock);
    while (!event->set) {
        if (milliseconds == INFINITE) {
            SDL_WaitCondition(event->changed, event->lock);
            continue;
        }
        Uint64 now = SDL_GetTicks();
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
