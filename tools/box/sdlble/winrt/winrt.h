/* Stands in for the Windows SDK's Bluetooth headers, which
   SDL_ble_switch2joystick.c includes by name. The driver leaves Bluetooth to
   the transport (joystick/windows/SDL_ble_gatt.h) and calls Windows itself
   only to release what the transport gave it, to take a callback off again
   and to ask a device for its third interface. gatt.c does each of those. */
#ifndef BLE_WINRT_H
#define BLE_WINRT_H

#include "SDL_internal.h"

typedef Sint32 HRESULT;
#define FAILED(result) ((result) < 0)

typedef struct _GUID
{
    Uint32 Data1;
    Uint16 Data2, Data3;
    Uint8 Data4[8];
} GUID;

#define DEFINE_GUID(name, d1, d2, d3, ...) \
    static const GUID name __attribute__((unused)) = { d1, d2, d3, { __VA_ARGS__ } }

typedef struct EventRegistrationToken
{
    Sint64 value;
} EventRegistrationToken;

typedef struct __x_ABI_CWindows_CDevices_CBluetooth_CIBluetoothLEDevice
    __x_ABI_CWindows_CDevices_CBluetooth_CIBluetoothLEDevice;
typedef struct __x_ABI_CWindows_CDevices_CBluetooth_CIBluetoothLEDevice3
    __x_ABI_CWindows_CDevices_CBluetooth_CIBluetoothLEDevice3;
typedef struct __x_ABI_CWindows_CDevices_CBluetooth_CGenericAttributeProfile_CIGattDeviceService3
    __x_ABI_CWindows_CDevices_CBluetooth_CGenericAttributeProfile_CIGattDeviceService3;
typedef struct __x_ABI_CWindows_CDevices_CBluetooth_CGenericAttributeProfile_CIGattCharacteristic
    __x_ABI_CWindows_CDevices_CBluetooth_CGenericAttributeProfile_CIGattCharacteristic;

#define __x_ABI_CWindows_CDevices_CBluetooth_CIBluetoothLEDevice_QueryInterface(device, id, out) \
    ((void)(id), ble_device_interface((device), (out)))
#define __x_ABI_CWindows_CDevices_CBluetooth_CIBluetoothLEDevice_Release(device) ble_device_release(device)
#define __x_ABI_CWindows_CDevices_CBluetooth_CIBluetoothLEDevice3_Release(device) ble_device_release(device)
#define __x_ABI_CWindows_CDevices_CBluetooth_CIBluetoothLEDevice_remove_ConnectionStatusChanged(device, token) \
    ble_device_unwatch((device), (token).value)
#define __x_ABI_CWindows_CDevices_CBluetooth_CGenericAttributeProfile_CIGattDeviceService3_Release(service) \
    ble_service_release(service)
#define __x_ABI_CWindows_CDevices_CBluetooth_CGenericAttributeProfile_CIGattCharacteristic_Release(characteristic) \
    ble_characteristic_release(characteristic)
#define __x_ABI_CWindows_CDevices_CBluetooth_CGenericAttributeProfile_CIGattCharacteristic_remove_ValueChanged( \
    characteristic, token)                                                                                      \
    ble_characteristic_unwatch((characteristic), (token).value)

HRESULT ble_device_interface(void *device, void **out);
void ble_device_release(void *device);
void ble_device_unwatch(void *device, Sint64 token);
void ble_service_release(void *service);
void ble_characteristic_release(void *characteristic);
void ble_characteristic_unwatch(void *characteristic, Sint64 token);

#endif
