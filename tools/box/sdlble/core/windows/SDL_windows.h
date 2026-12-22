/* Stands in for the SDL fork's src/core/windows/SDL_windows.h: the Windows
   names its Bluetooth LE drivers use. SDL_blegattjoystick.c waits on two
   events that reset as one wait ends, and SDL_ble_switch2joystick.c sleeps
   while it waits for the joystick lock. events.c holds the events. */
#ifndef BLE_WINDOWS_H
#define BLE_WINDOWS_H

#include "SDL_internal.h"

typedef struct ble_event *HANDLE;
typedef Uint32 DWORD;

#define INFINITE 0xFFFFFFFFu
#define TRUE 1
#define FALSE 0

#define CreateEvent(security, manual, initial, name) ble_event_create()
#define SetEvent(event) ble_event_set(event)
#define WaitForSingleObject(event, milliseconds) ble_event_wait((event), (milliseconds))
#define CloseHandle(event) ble_event_destroy(event)
#define Sleep(milliseconds) SDL_Delay(milliseconds)

HANDLE ble_event_create(void);
void ble_event_set(HANDLE event);
void ble_event_wait(HANDLE event, DWORD milliseconds);
void ble_event_destroy(HANDLE event);

#endif
