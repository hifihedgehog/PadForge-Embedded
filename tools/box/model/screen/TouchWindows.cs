// The windows of PadForge's Touch Controller on the box's own display. On a PC
// each group of controls, the grip and its menu is a layered window over the
// game, and TouchControllerOverlay.cs, which is compiled as it is, makes them,
// draws them and reads their touches through the calls in OverlayNative.cs.
// These are the same calls for the box: the windows are pictures that the
// display's thread lays over a PC's picture (TouchLayer), and their messages
// come from a touch panel (TouchDesk.cs).
//
// OverlayNative's constants and structures are PadForge's lines (lines.json
// OverlayNative.Values.cs).
using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using BoxModel;
using PadForge.Services.TouchController;
using SkiaSharp;

namespace BoxModel
{
    /// <summary>One of the windows. Its fields belong to TouchWindows' lock, but
    /// for the queue.</summary>
    internal sealed class TouchWindow
    {
        internal IntPtr Handle;
        internal TouchQueue Queue;
        internal ScreenRect Place;
        internal bool Shown;
        /// <summary>What stands on it: 32 bits a pixel, blue first, the color
        /// multiplied by the opacity.</summary>
        internal byte[] Pixels;
    }

    /// <summary>The messages of a thread with windows, and its timer.</summary>
    internal sealed class TouchQueue
    {
        [ThreadStatic] private static TouchQueue t_own;

        /// <summary>The queue of the thread that asks.</summary>
        internal static TouchQueue Own => t_own ??= new TouchQueue();

        internal readonly record struct Message(IntPtr Window, uint What, IntPtr WParam, IntPtr LParam, OverlayNative.POINTER_INFO Pointer = default);

        private readonly LinkedList<Message> _waiting = new();
        private (IntPtr Window, UIntPtr Id, long Every, long Due)? _timer;

        /// <summary>The message that was taken last. Its pointer is what
        /// GetPointerInfo tells of.</summary>
        internal Message Taken { get; private set; }

        private static long Now => System.Diagnostics.Stopwatch.GetTimestamp() / (System.Diagnostics.Stopwatch.Frequency / 1000);

        internal void Post(Message message)
        {
            lock (_waiting)
            {
                // Windows keeps the newest place alone of a pointer that moved
                // more than once since it was asked.
                if (message.What == OverlayNative.WM_POINTERUPDATE)
                    for (var at = _waiting.Last; at != null; at = at.Previous)
                    {
                        if (at.Value.Window != message.Window || at.Value.Pointer.pointerId != message.Pointer.pointerId) continue;
                        if (at.Value.What != OverlayNative.WM_POINTERUPDATE) break;
                        at.Value = message;
                        return;
                    }
                _waiting.AddLast(message);
                Monitor.Pulse(_waiting);
            }
        }

        internal void Time(IntPtr window, UIntPtr id, long every)
        {
            lock (_waiting) _timer = (window, id, every, Now + every);
        }

        internal void NoTime() { lock (_waiting) _timer = null; }

        /// <summary>Waits for the next message.</summary>
        internal Message Take()
        {
            lock (_waiting)
                while (true)
                {
                    if (_waiting.First is { } first)
                    {
                        _waiting.RemoveFirst();
                        return Taken = first.Value;
                    }
                    if (_timer is not { } timer)
                    {
                        Monitor.Wait(_waiting);
                        continue;
                    }
                    long left = timer.Due - Now;
                    if (left > 0) Monitor.Wait(_waiting, (int)Math.Min(left, int.MaxValue));
                    else
                    {
                        // It goes on until it is set anew or ended.
                        _timer = timer with { Due = Now + Math.Max(1, timer.Every) };
                        return Taken = new Message(timer.Window, OverlayNative.WM_TIMER, (IntPtr)(long)(ulong)timer.Id, IntPtr.Zero);
                    }
                }
        }
    }

    /// <summary>All of the windows, on one display.</summary>
    internal static class TouchWindows
    {
        private static readonly object s_gate = new();
        private static readonly List<TouchWindow> s_windows = []; // the lowest first
        private static int s_handles;
        private static ScreenRect s_moved; // what looks different since it was asked last

        /// <summary>Has the display's thread look again.</summary>
        internal static volatile Action Wake;

        /// <summary>The refresh rate of the display that is on, in
        /// hertz.</summary>
        internal static volatile int Hertz;

        /// <summary>The whole drawing on the display that is on or was last. A
        /// pad is placed on it, also while its display is off.</summary>
        internal static ScreenRect Display
        {
            get { lock (s_gate) return s_display; }
            set { lock (s_gate) s_display = value; }
        }

        private static ScreenRect s_display = new(0, 0, 1920, 1080);

        internal static TouchWindow Add(ScreenRect place)
        {
            var window = new TouchWindow { Queue = TouchQueue.Own, Place = place, Pixels = new byte[Math.Max(0, place.Width) * Math.Max(0, place.Height) * 4] };
            lock (s_gate)
            {
                window.Handle = ++s_handles;
                s_windows.Add(window);
            }
            return window;
        }

        internal static bool Remove(IntPtr handle) => Change(handle, w =>
        {
            s_windows.Remove(w);
            return w.Shown ? w.Place : default;
        });

        internal static bool Show(IntPtr handle) => Change(handle, w =>
        {
            if (w.Shown) return default;
            w.Shown = true;
            return w.Place;
        });

        /// <summary>Puts a window over the others.</summary>
        internal static bool Raise(IntPtr handle) => Change(handle, w =>
        {
            if (s_windows[^1] == w) return default;
            s_windows.Remove(w);
            s_windows.Add(w);
            return w.Shown && s_windows.Any(o => o != w && o.Shown && Meet(o.Place, w.Place)) ? w.Place : default;
        });

        /// <summary>Takes a part of a window's new picture, in the window's
        /// pixels.</summary>
        internal static unsafe bool Draw(IntPtr handle, byte* from, int stride, ScreenRect part) => Change(handle, w =>
        {
            part = part.Within(w.Place.Width, w.Place.Height);
            for (int y = part.Y; y < part.Y + part.Height; y++)
                new ReadOnlySpan<byte>(from + (long)y * stride + part.X * 4, part.Width * 4).CopyTo(w.Pixels.AsSpan((y * w.Place.Width + part.X) * 4));
            return w.Shown && !part.Empty ? new ScreenRect(w.Place.X + part.X, w.Place.Y + part.Y, part.Width, part.Height) : default;
        });

        private static bool Change(IntPtr handle, Func<TouchWindow, ScreenRect> change)
        {
            ScreenRect moved;
            lock (s_gate)
            {
                if (s_windows.Find(w => w.Handle == handle) is not { } window) return false;
                moved = change(window);
                s_moved = s_moved.With(moved);
            }
            if (!moved.Empty) Wake?.Invoke();
            return true;
        }

        private static bool Meet(ScreenRect a, ScreenRect b) => a.X < b.X + b.Width && b.X < a.X + a.Width && a.Y < b.Y + b.Height && b.Y < a.Y + a.Height;

        internal static TouchQueue QueueOf(IntPtr handle)
        {
            lock (s_gate) return s_windows.Find(w => w.Handle == handle)?.Queue;
        }

        /// <summary>The window that a finger there lands on. Windows gives a
        /// touch to the highest one whose pixel there is not wholly clear, and
        /// PadForge draws its controls' shapes so (PadRenderer,
        /// ApplyHitRule).</summary>
        internal static IntPtr At(double x, double y)
        {
            int left = (int)Math.Floor(x), top = (int)Math.Floor(y);
            lock (s_gate)
                for (int i = s_windows.Count - 1; i >= 0; i--)
                {
                    var (w, p) = (s_windows[i], s_windows[i].Place);
                    if (!w.Shown || left < p.X || top < p.Y || left >= p.X + p.Width || top >= p.Y + p.Height) continue;
                    if (w.Pixels[((top - p.Y) * p.Width + left - p.X) * 4 + 3] > 0) return w.Handle;
                }
            return IntPtr.Zero;
        }

        /// <summary>Where the windows lie, and what of that looks different since
        /// the last question.</summary>
        internal static (ScreenRect Place, ScreenRect Moved) Look()
        {
            lock (s_gate)
            {
                ScreenRect all = default;
                foreach (var w in s_windows)
                    if (w.Shown) all = all.With(w.Place);
                var moved = s_moved;
                s_moved = default;
                return (all, moved);
            }
        }

        internal static unsafe void Draw(SKCanvas canvas)
        {
            lock (s_gate)
                foreach (var w in s_windows)
                {
                    if (!w.Shown || w.Pixels.Length == 0 || canvas.QuickReject(new SKRect(w.Place.X, w.Place.Y, w.Place.X + w.Place.Width, w.Place.Y + w.Place.Height))) continue;
                    fixed (byte* pixels = w.Pixels)
                    {
                        using var image = SKImage.FromPixels(new SKImageInfo(w.Place.Width, w.Place.Height, SKColorType.Bgra8888, SKAlphaType.Premul), (IntPtr)pixels, w.Place.Width * 4);
                        canvas.DrawImage(image, w.Place.X, w.Place.Y, SKSamplingOptions.Default);
                    }
                }
        }
    }

    /// <summary>The Touch Controller as something that fingers land on.</summary>
    internal sealed class TouchPads : ITouchTarget
    {
        // The window each finger landed on. The desk calls one at a time.
        private readonly Dictionary<uint, IntPtr> _held = [];

        public bool Takes(double x, double y) => TouchWindows.At(x, y) != IntPtr.Zero;

        public void Down(TouchPoint p)
        {
            _held[p.Finger] = TouchWindows.At(p.X, p.Y);
            Post(OverlayNative.WM_POINTERDOWN, p);
        }

        public void Move(TouchPoint p) => Post(OverlayNative.WM_POINTERUPDATE, p);

        public void Up(TouchPoint p)
        {
            Post(OverlayNative.WM_POINTERUP, p);
            _held.Remove(p.Finger);
        }

        public void Lose(uint finger)
        {
            Post(OverlayNative.WM_POINTERCAPTURECHANGED, new TouchPoint(finger, 0, 0, false, 0));
            _held.Remove(finger);
        }

        private void Post(uint what, TouchPoint p)
        {
            if (!_held.TryGetValue(p.Finger, out var window)) return;
            TouchWindows.QueueOf(window)?.Post(new TouchQueue.Message(window, what, (IntPtr)(long)p.Finger, IntPtr.Zero, new OverlayNative.POINTER_INFO
            {
                pointerId = p.Finger, pointerFlags = p.Palm ? 0 : OverlayNative.POINTER_FLAG_CONFIDENCE, sourceDevice = p.Panel, hwndTarget = window,
                ptPixelLocation = new OverlayNative.POINT { X = (int)Math.Floor(p.X), Y = (int)Math.Floor(p.Y) },
            }));
        }
    }

    /// <summary>The Touch Controller as it is seen: over a PC's picture that has
    /// the display to itself.</summary>
    internal sealed class TouchLayer : IScreenLayer
    {
        private bool _over;

        internal TouchLayer(Action wake) => TouchWindows.Wake = wake;

        public ScreenRect Place { get; private set; }
        public ScreenRect Changed { get; private set; }

        public bool Look(ScreenStage stage, long now)
        {
            var (place, moved) = TouchWindows.Look();
            bool over = stage.Page == null && !stage.Picture.Empty;
            Changed = over ? _over ? moved : place : default;
            Place = over ? place : default;
            _over = over;
            return !Changed.Empty;
        }

        public void Draw(SKCanvas canvas) => TouchWindows.Draw(canvas);

        /// <summary>A window wakes the display when it has something
        /// new.</summary>
        public int Rests(long now) => int.MaxValue;

        public void Dispose() => TouchWindows.Wake = null;
    }
}

namespace PadForge.Services.TouchController
{
    /// <summary>The Windows calls of OverlayNative.cs on the box. A call that is
    /// about something the box does not have answers as Windows does where there
    /// is nothing to do.</summary>
    internal static unsafe partial class OverlayNative
    {
        // A window's picture is drawn in memory first. Its two handles are the
        // memory's own.
        private sealed class Memory
        {
            internal IntPtr Bits;
            internal int Width;
        }

        private static readonly Dictionary<IntPtr, Memory> s_pictures = [];
        private static readonly Dictionary<IntPtr, IntPtr> s_contexts = []; // the picture in each
        private static int s_objects;
        private static WndProc s_procedure;

        internal static ushort RegisterClassEx(ref WNDCLASSEX wc)
        {
            s_procedure = Marshal.GetDelegateForFunctionPointer<WndProc>(wc.lpfnWndProc);
            return 1;
        }

        internal static IntPtr CreateWindowEx(int exStyle, string className, string windowName, int style,
            int x, int y, int width, int height, IntPtr parent, IntPtr menu, IntPtr instance, IntPtr param)
            => TouchWindows.Add(new ScreenRect(x, y, width, height)).Handle;

        internal static bool DestroyWindow(IntPtr hwnd) => TouchWindows.Remove(hwnd);
        internal static bool ShowWindow(IntPtr hwnd, int cmd) => TouchWindows.Show(hwnd);
        internal static bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int cx, int cy, uint flags) => TouchWindows.Raise(hwnd);
        internal static IntPtr DefWindowProc(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam) => IntPtr.Zero;

        // The messages.

        internal static int GetMessage(out MSG msg, IntPtr hwnd, uint min, uint max)
        {
            var m = TouchQueue.Own.Take();
            msg = new MSG { hwnd = m.Window, message = m.What, wParam = m.WParam, lParam = m.LParam };
            return m.What == WM_QUIT ? 0 : 1;
        }

        internal static bool TranslateMessage(ref MSG msg) => false;
        internal static IntPtr DispatchMessage(ref MSG msg) => s_procedure(msg.hwnd, msg.message, msg.wParam, msg.lParam);

        internal static bool PostMessage(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam)
        {
            if (TouchWindows.QueueOf(hwnd) is not { } queue) return false;
            queue.Post(new TouchQueue.Message(hwnd, msg, wParam, lParam));
            return true;
        }

        internal static UIntPtr SetTimer(IntPtr hwnd, UIntPtr id, uint elapse, IntPtr proc)
        {
            TouchQueue.Own.Time(hwnd, id, elapse);
            return id;
        }

        internal static bool KillTimer(IntPtr hwnd, UIntPtr id)
        {
            TouchQueue.Own.NoTime();
            return true;
        }

        // SetTimer is as fine as a waitable timer here, so PadForge's loop runs
        // without one, as on a Windows that has none (BoxTouch).
        internal static bool PeekMessage(out MSG msg, IntPtr hwnd, uint min, uint max, uint remove) { msg = default; return false; }
        internal static uint MsgWaitForMultipleObjectsEx(uint count, IntPtr[] handles, uint milliseconds, uint wakeMask, uint flags) => WAIT_OBJECT_0;
        internal static IntPtr CreateWaitableTimerExW(IntPtr attributes, string name, uint flags, uint access) => IntPtr.Zero;
        internal static bool SetWaitableTimerEx(IntPtr timer, ref long dueTime, int period, IntPtr completion, IntPtr arg, IntPtr wakeContext, uint tolerableDelay) => false;
        internal static bool CloseHandle(IntPtr handle) => false;

        // The touches. A panel sends no mouse message.

        internal static bool GetPointerInfo(uint pointerId, out POINTER_INFO info)
        {
            info = TouchQueue.Own.Taken.Pointer;
            return info.pointerId == pointerId;
        }

        internal static IntPtr GetMessageExtraInfo() => IntPtr.Zero;
        internal static IntPtr SetCapture(IntPtr hwnd) => IntPtr.Zero;
        internal static bool ReleaseCapture() => true;

        // Windows' own marks for a touch, its gestures and its recordings.

        internal static bool SetWindowFeedbackSetting(IntPtr hwnd, int feedback, uint flags, uint size, ref int configuration) => true;
        internal static bool SetProp(IntPtr hwnd, string name, IntPtr data) => true;
        internal static IntPtr RemoveProp(IntPtr hwnd, string name) => IntPtr.Zero;
        internal static bool SetWindowDisplayAffinity(IntPtr hwnd, uint affinity) => true;

        // The display. No game covers the pad on it.

        internal static IntPtr GetForegroundWindow() => IntPtr.Zero;
        internal static IntPtr MonitorFromWindow(IntPtr hwnd, uint flags) => 1;
        internal static IntPtr MonitorFromRect(ref RECT rect, uint flags) => 1;
        internal static bool GetMonitorInfo(IntPtr monitor, ref MONITORINFO info) => false;
        internal static bool GetMonitorInfoEx(IntPtr monitor, ref MONITORINFOEX info) => true;

        internal static bool EnumDisplaySettings(string device, int mode, ref DEVMODE devMode)
        {
            devMode.dmDisplayFrequency = (uint)TouchWindows.Hertz;
            return true;
        }

        internal static int SHQueryUserNotificationState(out int state)
        {
            state = 5; // QUNS_ACCEPTS_NOTIFICATIONS
            return 0;
        }

        // The pictures.

        internal static IntPtr CreateCompatibleDC(IntPtr hdc)
        {
            lock (s_pictures)
            {
                s_contexts[++s_objects] = IntPtr.Zero;
                return s_objects;
            }
        }

        internal static bool DeleteDC(IntPtr hdc) { lock (s_pictures) return s_contexts.Remove(hdc); }

        /// <summary>The one it replaces. A new context has Windows' own, which is
        /// never drawn on.</summary>
        internal static IntPtr SelectObject(IntPtr hdc, IntPtr obj)
        {
            lock (s_pictures)
            {
                if (!s_contexts.TryGetValue(hdc, out var before)) return IntPtr.Zero;
                s_contexts[hdc] = obj == -1 ? IntPtr.Zero : obj;
                return before == IntPtr.Zero ? -1 : before;
            }
        }

        internal static IntPtr CreateDIBSection(IntPtr hdc, ref BITMAPINFOHEADER header, uint usage, out IntPtr bits, IntPtr section, uint offset)
        {
            lock (s_pictures)
            {
                bits = (IntPtr)NativeMemory.AllocZeroed((nuint)header.biWidth * (nuint)Math.Abs(header.biHeight) * 4);
                s_pictures[++s_objects] = new Memory { Bits = bits, Width = header.biWidth };
                return s_objects;
            }
        }

        internal static bool DeleteObject(IntPtr obj)
        {
            lock (s_pictures)
            {
                if (!s_pictures.Remove(obj, out var picture)) return false;
                NativeMemory.Free((void*)picture.Bits);
                return true;
            }
        }

        internal static bool UpdateLayeredWindowIndirect(IntPtr hwnd, ref UPDATELAYEREDWINDOWINFO info)
        {
            Memory picture;
            lock (s_pictures)
                if (!s_contexts.TryGetValue(info.hdcSrc, out var drawn) || !s_pictures.TryGetValue(drawn, out picture)) return false;
            var size = *(SIZE*)info.psize;
            var part = new ScreenRect(0, 0, size.Cx, size.Cy);
            if (info.prcDirty != IntPtr.Zero)
            {
                var dirty = *(RECT*)info.prcDirty;
                part = new ScreenRect(dirty.Left, dirty.Top, dirty.Right - dirty.Left, dirty.Bottom - dirty.Top);
            }
            return TouchWindows.Draw(hwnd, (byte*)picture.Bits, picture.Width * 4, part);
        }

        internal static IntPtr GetModuleHandle(string name) => 1;
    }
}
