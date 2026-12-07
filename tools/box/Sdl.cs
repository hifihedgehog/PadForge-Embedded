using System.Runtime.InteropServices;

namespace BoxBridge;

/// <summary>The few SDL3 calls the box makes, into the SDL fork's Linux
/// build (SDL3/SDL_init.h, SDL_events.h, SDL_gamepad.h, SDL_hints.h). SDL3
/// returns C bool, one byte on this ABI.</summary>
static class Sdl
{
    const string Lib = "SDL3";

    public const uint INIT_GAMEPAD = 0x00002000;

    // SDL_GamepadType, SDL_gamepad.h.
    public const int TypeXbox360 = 2, TypeXboxOne = 3;

    /// <summary>Loads SDL from <paramref name="path"/> for every call below.</summary>
    public static void Load(string path) => Native.Map(Lib, path);

    [DllImport(Lib)] [return: MarshalAs(UnmanagedType.U1)]
    public static extern bool SDL_Init(uint flags);

    [DllImport(Lib)]
    public static extern void SDL_Quit();

    [DllImport(Lib)] [return: MarshalAs(UnmanagedType.U1)]
    public static extern bool SDL_SetHint([MarshalAs(UnmanagedType.LPUTF8Str)] string name, [MarshalAs(UnmanagedType.LPUTF8Str)] string value);

    [DllImport(Lib)]
    public static extern void SDL_PumpEvents();

    [DllImport(Lib)]
    public static extern IntPtr SDL_GetGamepads(out int count);

    [DllImport(Lib)]
    public static extern void SDL_free(IntPtr mem);

    [DllImport(Lib)]
    public static extern IntPtr SDL_OpenGamepad(uint instanceId);

    [DllImport(Lib)]
    public static extern void SDL_CloseGamepad(IntPtr gamepad);

    [DllImport(Lib)] [return: MarshalAs(UnmanagedType.U1)]
    public static extern bool SDL_GamepadConnected(IntPtr gamepad);

    [DllImport(Lib)]
    public static extern IntPtr SDL_GetGamepadNameForID(uint instanceId);

    [DllImport(Lib)]
    public static extern IntPtr SDL_GetJoystickNameForID(uint instanceId);

    [DllImport(Lib)]
    public static extern IntPtr SDL_GetGamepadPathForID(uint instanceId);

    /// <summary>What a gamepad is called: SDL's gamepad name, the device's
    /// own name and its device path.</summary>
    public static string Describe(uint id) =>
        $"'{Text(SDL_GetGamepadNameForID(id))}' / '{Text(SDL_GetJoystickNameForID(id))}' at {Text(SDL_GetGamepadPathForID(id))}";

    [DllImport(Lib)]
    public static extern IntPtr SDL_GetGamepadName(IntPtr gamepad);

    [DllImport(Lib)]
    public static extern int SDL_GetGamepadType(IntPtr gamepad);

    [DllImport(Lib)]
    public static extern ushort SDL_GetGamepadVendor(IntPtr gamepad);

    [DllImport(Lib)]
    public static extern ushort SDL_GetGamepadProduct(IntPtr gamepad);

    [DllImport(Lib)]
    public static extern short SDL_GetGamepadAxis(IntPtr gamepad, int axis);

    [DllImport(Lib)] [return: MarshalAs(UnmanagedType.U1)]
    public static extern bool SDL_GetGamepadButton(IntPtr gamepad, int button);

    [DllImport(Lib)]
    public static extern int SDL_GetNumGamepadTouchpads(IntPtr gamepad);

    // SDL_SensorType, SDL_sensor.h 134-141.
    public const int SensorAccel = 1, SensorGyro = 2, SensorAccelL = 3, SensorGyroL = 4;

    [DllImport(Lib)] [return: MarshalAs(UnmanagedType.U1)]
    public static extern bool SDL_GamepadHasSensor(IntPtr gamepad, int type);

    // SDL_PROP_JOYSTICK_CAP_RUMBLE_BOOLEAN and _TRIGGER_RUMBLE_BOOLEAN,
    // SDL_joystick.h 775-776, which SDL_gamepad.h 817-818 names again for a
    // gamepad.
    public const string PropCapRumble = "SDL.joystick.cap.rumble";
    public const string PropCapTriggerRumble = "SDL.joystick.cap.trigger_rumble";

    /// <summary>The gamepad's joystick's properties (SDL_gamepad.c
    /// 3964-3976).</summary>
    [DllImport(Lib)]
    public static extern uint SDL_GetGamepadProperties(IntPtr gamepad);

    [DllImport(Lib)] [return: MarshalAs(UnmanagedType.U1)]
    public static extern bool SDL_GetBooleanProperty(uint props, [MarshalAs(UnmanagedType.LPUTF8Str)] string name,
        [MarshalAs(UnmanagedType.U1)] bool defaultValue);

    /// <summary>The gamepad's joystick's path (SDL_gamepad.c 3999-4007).</summary>
    [DllImport(Lib)]
    public static extern IntPtr SDL_GetGamepadPath(IntPtr gamepad);

    [DllImport(Lib)] [return: MarshalAs(UnmanagedType.U1)]
    public static extern bool SDL_RumbleGamepad(IntPtr gamepad, ushort low, ushort high, uint durationMs);

    [DllImport(Lib)] [return: MarshalAs(UnmanagedType.U1)]
    public static extern bool SDL_RumbleGamepadTriggers(IntPtr gamepad, ushort left, ushort right, uint durationMs);

    [DllImport(Lib)]
    static extern IntPtr SDL_GetError();

    public static string Error => Marshal.PtrToStringUTF8(SDL_GetError()) ?? "";

    public static string Text(IntPtr utf8) => Marshal.PtrToStringUTF8(utf8) ?? "";

    /// <summary>The instance IDs of the gamepads SDL has now.</summary>
    public static uint[] Gamepads()
    {
        IntPtr list = SDL_GetGamepads(out int count);
        if (list == IntPtr.Zero) return Array.Empty<uint>();
        try
        {
            var ids = new uint[count];
            for (int i = 0; i < count; i++) ids[i] = (uint)Marshal.ReadInt32(list, 4 * i);
            return ids;
        }
        finally { SDL_free(list); }
    }

    /// <summary>One reading of <paramref name="gamepad"/>, a pad with
    /// <paramref name="touchpads"/> touchpads.</summary>
    public static PadInput Read(IntPtr gamepad, bool xbox, int touchpads)
    {
        var p = new PadInput
        {
            LeftX = SDL_GetGamepadAxis(gamepad, 0),
            LeftY = SDL_GetGamepadAxis(gamepad, 1),
            RightX = SDL_GetGamepadAxis(gamepad, 2),
            RightY = SDL_GetGamepadAxis(gamepad, 3),
            LeftTrigger = SDL_GetGamepadAxis(gamepad, 4),
            RightTrigger = SDL_GetGamepadAxis(gamepad, 5),
            XboxMisc1 = xbox,
            Touchpads = Math.Clamp(touchpads, 0, 3),
        };
        for (int b = 0; b < SdlButton.Count; b++)
            if (SDL_GetGamepadButton(gamepad, b)) p.Buttons |= 1u << b;
        return p;
    }
}
