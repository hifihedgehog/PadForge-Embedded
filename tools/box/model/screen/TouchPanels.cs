// The touch panels of the displays on the box. Such a display has HDMI for the
// picture and USB for the touch. Linux gives the touch as an input device that
// says with INPUT_PROP_DIRECT that its places are places on a screen, and that
// has a slot for each finger (Documentation/input/multi-touch-protocol.rst,
// protocol B, and event-codes.rst 333-350 in the kernel's source).
//
// One thread reads all of them. It watches /dev/input before it lists the nodes
// there, as SDL does (SDL_sysjoystick.c 1035-1056), so a panel may come and go
// at any time. Without a panel it sleeps.
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using PadForge.Engine.Menus;

namespace BoxModel;

internal enum TouchStep
{
    Down, Move, Up,
    /// <summary>The panel is gone, and nobody knows what its fingers
    /// did.</summary>
    Lost,
}

/// <summary>What one finger did on a panel.</summary>
/// <param name="Finger">Its number, which no other finger has while this one is
/// down, on any panel.</param>
/// <param name="X">Its place on the panel, from 0 at the left edge to 1 at the
/// right one.</param>
/// <param name="Palm">The panel takes it for the side of a hand.</param>
/// <param name="Panel">The panel's own number.</param>
internal readonly record struct TouchNews(TouchStep Step, uint Finger, double X, double Y, bool Palm, int Panel);

/// <summary>Reads one panel's events: what the slots hold, and what the fingers
/// in them did since the frame before.</summary>
internal sealed class TouchSlots
{
    // The kernel's event: a time of two words, then the type, the code and the
    // value (include/uapi/linux/input.h 29-48). The codes are those of
    // input-event-codes.h.
    internal static readonly int EventSize = 2 * IntPtr.Size + 8;
    internal const int EV_SYN = 0, EV_ABS = 3, SYN_REPORT = 0, SYN_DROPPED = 3;
    internal const int ABS_MT_SLOT = 0x2f, ABS_MT_POSITION_X = 0x35, ABS_MT_POSITION_Y = 0x36, ABS_MT_TOOL_TYPE = 0x37, ABS_MT_TRACKING_ID = 0x39;
    internal const int MT_TOOL_PALM = 2;

    private struct Slot
    {
        internal int Id, X, Y;
        internal bool Palm;
        internal uint Finger;
    }

    private static int s_fingers;

    private readonly int _panel, _left, _right, _top, _bottom;
    private readonly Slot[] _now, _before;
    private readonly Func<int, int[]> _ask;
    private readonly Action<TouchNews> _news;
    private readonly Action _frame;
    private int _slot;
    private bool _dropped;

    /// <param name="slots">How many fingers the panel tells apart.</param>
    /// <param name="x">The smallest and the largest value of a place along the
    /// panel, and <paramref name="y"/> down it.</param>
    /// <param name="ask">Gives the value that each slot holds for a code now, and
    /// for ABS_MT_SLOT the slot in use alone, or null.</param>
    /// <param name="frame">Called once <paramref name="news"/> has been told of
    /// every finger of one moment.</param>
    internal TouchSlots(int panel, int slots, (int Least, int Most) x, (int Least, int Most) y, Func<int, int[]> ask, Action<TouchNews> news, Action frame = null)
    {
        (_panel, _left, _right, _top, _bottom, _ask, _news, _frame) = (panel, x.Least, x.Most, y.Least, y.Most, ask, news, frame);
        _now = new Slot[Math.Clamp(slots, 1, 64)];
        for (int i = 0; i < _now.Length; i++) _now[i].Id = -1;
        _before = (Slot[])_now.Clone();
    }

    internal int Slots => _now.Length;

    /// <summary>Takes whole events as the kernel gives them.</summary>
    internal void Feed(ReadOnlySpan<byte> events)
    {
        for (; events.Length >= EventSize; events = events[EventSize..])
        {
            var e = events[(2 * IntPtr.Size)..];
            int type = MemoryMarshal.Read<ushort>(e), code = MemoryMarshal.Read<ushort>(e[2..]), value = MemoryMarshal.Read<int>(e[4..]);
            if (type == EV_SYN)
            {
                if (code == SYN_DROPPED) _dropped = true;
                else if (code == SYN_REPORT)
                {
                    // Events were lost, so what this frame said does not count
                    // and the slots are asked for (event-codes.rst 113-118).
                    if (_dropped) Again();
                    else Report();
                }
                continue;
            }
            if (type != EV_ABS || _dropped) continue;
            if (code == ABS_MT_SLOT) _slot = value;
            else if ((uint)_slot < (uint)_now.Length) Take(ref _now[_slot], code, value);
        }
    }

    private static void Take(ref Slot slot, int code, int value)
    {
        if (code == ABS_MT_TRACKING_ID) slot.Id = value;
        else if (code == ABS_MT_POSITION_X) slot.X = value;
        else if (code == ABS_MT_POSITION_Y) slot.Y = value;
        else if (code == ABS_MT_TOOL_TYPE) slot.Palm = value == MT_TOOL_PALM;
    }

    /// <summary>Asks for what the slots hold now: at the start, and after events
    /// were lost.</summary>
    internal void Again()
    {
        _dropped = false;
        foreach (int code in (int[])[ABS_MT_TRACKING_ID, ABS_MT_POSITION_X, ABS_MT_POSITION_Y, ABS_MT_TOOL_TYPE])
        {
            var values = _ask(code);
            for (int i = 0; values != null && i < Math.Min(values.Length, _now.Length); i++) Take(ref _now[i], code, values[i]);
        }
        if (_ask(ABS_MT_SLOT) is [var slot, ..]) _slot = slot;
        Report();
    }

    /// <summary>The panel is gone.</summary>
    internal void Lose()
    {
        for (int i = 0; i < _now.Length; i++)
        {
            if (_before[i].Id >= 0) Say(TouchStep.Lost, _before[i]);
            _before[i].Id = _now[i].Id = -1;
        }
        _frame?.Invoke();
    }

    private void Report()
    {
        // Who lifts comes first, so that a slot another finger has taken in the
        // same frame is free.
        for (int i = 0; i < _now.Length; i++)
            if (_before[i].Id >= 0 && _now[i].Id != _before[i].Id) Say(TouchStep.Up, _before[i]);
        for (int i = 0; i < _now.Length; i++)
        {
            ref var slot = ref _now[i];
            ref var before = ref _before[i];
            if (slot.Id < 0) { before = slot; continue; }
            bool comes = slot.Id != before.Id;
            if (comes) slot.Finger = Next();
            if (comes || (slot.X, slot.Y, slot.Palm) != (before.X, before.Y, before.Palm)) Say(comes ? TouchStep.Down : TouchStep.Move, slot);
            before = slot;
        }
        _frame?.Invoke();
    }

    /// <summary>A pointer's number has 16 bits in Windows' messages, which
    /// PadForge's touch windows read (OverlayNative.PointerIdOf). 0 is none, and
    /// all ones is the mouse.</summary>
    private static uint Next()
    {
        while (true)
            if ((uint)Interlocked.Increment(ref s_fingers) % 0xFFFF is > 0 and var number) return number;
    }

    private void Say(TouchStep step, in Slot slot)
        => _news(new TouchNews(step, slot.Finger, Part(slot.X, _left, _right), Part(slot.Y, _top, _bottom), slot.Palm, _panel));

    private static double Part(int at, int least, int most) => most > least ? Math.Clamp((double)(at - least) / (most - least), 0, 1) : 0;
}

/// <summary>Finds the panels and reads them.</summary>
internal sealed unsafe class TouchPanels : IDisposable
{
    private const string Folder = "/dev/input";

    // The calls and their numbers: open(2), inotify(7) and poll(2) with the
    // values of the kernel's uapi headers, and input.h's requests, which are
    // _IOC(_IOC_READ, 'E', number, size).
    private const int O_NONBLOCK = 0x800, O_CLOEXEC = 0x80000, EINTR = 4, EAGAIN = 11;
    private const uint IN_ATTRIB = 0x4, IN_MOVED_FROM = 0x40, IN_MOVED_TO = 0x80, IN_CREATE = 0x100, IN_DELETE = 0x200;
    private const short POLLIN = 1;
    private const int INPUT_PROP_DIRECT = 1;

    [StructLayout(LayoutKind.Sequential)]
    private struct PollFd
    {
        internal int Fd;
        internal short Events, Revents;
    }

    /// <summary>struct input_absinfo.</summary>
    [StructLayout(LayoutKind.Sequential)]
    private struct Range
    {
        internal int Value, Least, Most, Fuzz, Flat, Resolution;
    }

    [DllImport("libc", SetLastError = true)] private static extern int open([MarshalAs(UnmanagedType.LPUTF8Str)] string path, int flags);
    [DllImport("libc", SetLastError = true)] private static extern int close(int fd);
    [DllImport("libc", SetLastError = true)] private static extern nint read(int fd, byte* into, nuint count);
    [DllImport("libc", SetLastError = true)] private static extern nint write(int fd, ulong* value, nuint count);
    [DllImport("libc", SetLastError = true)] private static extern int ioctl(int fd, nuint request, void* argument);
    [DllImport("libc", SetLastError = true)] private static extern int poll(PollFd* fds, nuint count, int timeout);
    [DllImport("libc", SetLastError = true)] private static extern int eventfd(uint initial, int flags);
    [DllImport("libc", SetLastError = true)] private static extern int inotify_init1(int flags);
    [DllImport("libc", SetLastError = true)] private static extern int inotify_add_watch(int fd, [MarshalAs(UnmanagedType.LPUTF8Str)] string path, uint mask);

    private static nuint Asks(int number, int size) => (nuint)(2u << 30 | (uint)size << 16 | (uint)'E' << 8 | (uint)number);

    private sealed record Panel(int Fd, string Node, int Number, TouchSlots Slots);

    private readonly Action<TouchNews> _news;
    private readonly Func<long, long> _due;
    private readonly Action _changed;
    private readonly Action<string> _log;
    private readonly Action _frame;
    private readonly List<Panel> _panels = [];
    private int _wake = -1, _watch = -1, _numbers;
    private Thread _thread;
    private volatile bool _stop;
    private volatile int _count;

    /// <param name="news">Takes what each finger did, on the reader's
    /// thread.</param>
    /// <param name="due">Told the time when the thread wakes, and gives back when
    /// it has to wake next at the latest, both in MenuClock's milliseconds. Also
    /// on the reader's thread.</param>
    /// <param name="changed">A panel came or went.</param>
    /// <param name="log">Takes each line.</param>
    /// <param name="frame">Called on the reader's thread once every finger of one
    /// moment was told.</param>
    internal TouchPanels(Action<TouchNews> news, Func<long, long> due, Action changed, Action<string> log, Action frame = null)
        => (_news, _due, _changed, _log, _frame) = (news, due, changed, log, frame);

    /// <summary>How many panels are there. Any thread may ask.</summary>
    internal int Count => _count;

    /// <summary>Begins to look for panels, where there is a Linux to
    /// ask.</summary>
    internal void Start()
    {
        if (!OperatingSystem.IsLinux() || (_wake = eventfd(0, O_NONBLOCK | O_CLOEXEC)) < 0) return;
        _thread = new Thread(Run) { IsBackground = true, Name = "touch panels" };
        _thread.Start();
    }

    /// <summary>Has the thread ask again when it is due.</summary>
    internal void Wake()
    {
        ulong one = 1;
        if (_wake >= 0) write(_wake, &one, 8);
    }

    public void Dispose()
    {
        _stop = true;
        Wake();
        _thread?.Join(2000);
    }

    // ----- the thread ------------------------------------------------------

    private void Run()
    {
        _watch = inotify_init1(O_NONBLOCK | O_CLOEXEC);
        if (_watch >= 0) inotify_add_watch(_watch, Folder, IN_CREATE | IN_DELETE | IN_MOVED_FROM | IN_MOVED_TO | IN_ATTRIB);
        try
        {
            foreach (string path in Directory.GetFiles(Folder, "event*")) Try(Path.GetFileName(path));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        var buffer = new byte[4096];
        var fds = new PollFd[2];
        while (!_stop)
        {
            long now = MenuClock.NowMs, due = _due(now);
            int wait = due == long.MaxValue ? -1 : (int)Math.Clamp(due - now, 0, 60_000);
            var panels = _panels.ToArray();
            if (fds.Length != 2 + panels.Length) fds = new PollFd[2 + panels.Length];
            fds[0] = new PollFd { Fd = _wake, Events = POLLIN };
            fds[1] = new PollFd { Fd = _watch, Events = POLLIN };
            for (int i = 0; i < panels.Length; i++) fds[2 + i] = new PollFd { Fd = panels[i].Fd, Events = POLLIN };
            int found;
            fixed (PollFd* p = fds) found = poll(p, (nuint)fds.Length, wait);
            if (found < 0)
            {
                if (Marshal.GetLastPInvokeError() == EINTR) continue;
                _log("touch: the panels cannot be read: " + Marshal.GetLastPInvokeErrorMessage());
                break;
            }
            if (fds[0].Revents != 0)
                fixed (byte* p = buffer) read(_wake, p, 8);
            for (int i = 0; i < panels.Length; i++)
                if (fds[2 + i].Revents != 0) Read(panels[i], buffer);
            if (fds[1].Revents != 0) Hear(buffer);
        }
        foreach (var panel in _panels.ToArray()) Drop(panel);
        if (_watch >= 0) close(_watch);
    }

    private void Read(Panel panel, byte[] buffer)
    {
        while (true)
        {
            nint got;
            fixed (byte* p = buffer) got = read(panel.Fd, p, (nuint)(buffer.Length / TouchSlots.EventSize * TouchSlots.EventSize));
            if (got > 0)
            {
                panel.Slots.Feed(buffer.AsSpan(0, (int)got));
                if (got == buffer.Length / TouchSlots.EventSize * TouchSlots.EventSize) continue;
                return;
            }
            int error = got == 0 ? 0 : Marshal.GetLastPInvokeError();
            if (error == EINTR) continue;
            // The kernel says ENODEV for a panel that was unplugged.
            if (error != EAGAIN) Drop(panel);
            return;
        }
    }

    /// <summary>A node was made or has new permissions, or it is
    /// gone.</summary>
    private void Hear(byte[] buffer)
    {
        while (true)
        {
            nint got;
            fixed (byte* p = buffer) got = read(_watch, p, (nuint)buffer.Length);
            if (got <= 0) return;
            // struct inotify_event: the watch, the mask, a cookie, the length of
            // the name and the name.
            for (int at = 0; at + 16 <= got;)
            {
                uint mask = BitConverter.ToUInt32(buffer, at + 4);
                int length = BitConverter.ToInt32(buffer, at + 12);
                string name = Encoding.ASCII.GetString(buffer, at + 16, length).TrimEnd('\0');
                at += 16 + length;
                if (!name.StartsWith("event", StringComparison.Ordinal)) continue;
                if ((mask & (IN_DELETE | IN_MOVED_FROM)) == 0) Try(name);
                else if (_panels.Find(p => p.Node == name) is { } gone) Drop(gone);
            }
        }
    }

    /// <summary>Reads the node from now on if it is a panel. The kernel's own
    /// list says what each one is, so that no other device is opened.</summary>
    private void Try(string node)
    {
        if (_panels.Exists(p => p.Node == node)) return;
        string device = "/sys/class/input/" + node + "/device/";
        if (!Has(device + "properties", INPUT_PROP_DIRECT)) return;
        foreach (int code in (int[])[TouchSlots.ABS_MT_SLOT, TouchSlots.ABS_MT_POSITION_X, TouchSlots.ABS_MT_POSITION_Y, TouchSlots.ABS_MT_TRACKING_ID])
            if (!Has(device + "capabilities/abs", code)) return;
        int fd = open(Folder + "/" + node, O_NONBLOCK | O_CLOEXEC);
        // udev gives a new node its permissions a moment after it is made, and
        // that is heard too.
        if (fd < 0) return;
        var (slot, x, y) = (RangeOf(fd, TouchSlots.ABS_MT_SLOT), RangeOf(fd, TouchSlots.ABS_MT_POSITION_X), RangeOf(fd, TouchSlots.ABS_MT_POSITION_Y));
        int number = ++_numbers;
        var slots = new TouchSlots(number, slot.Most + 1, (x.Least, x.Most), (y.Least, y.Most), code => Ask(fd, code, slot.Most + 1), _news, _frame);
        _panels.Add(new Panel(fd, node, number, slots));
        _count = _panels.Count;
        _log("touch: " + NameOf(device) + " is a touch panel for " + (slots.Slots == 1 ? "1 finger" : slots.Slots + " fingers"));
        _changed();
        slots.Again();
    }

    private void Drop(Panel panel)
    {
        if (!_panels.Remove(panel)) return;
        close(panel.Fd);
        _count = _panels.Count;
        panel.Slots.Lose();
        if (_stop) return;
        _log("touch: a touch panel is gone");
        _changed();
    }

    private static Range RangeOf(int fd, int code)
    {
        Range range;
        return ioctl(fd, Asks(0x40 + code, sizeof(Range)), &range) < 0 ? default : range;
    }

    /// <summary>What each slot holds for a code (EVIOCGMTSLOTS, input.h 148-171),
    /// and for ABS_MT_SLOT the slot in use.</summary>
    private static int[] Ask(int fd, int code, int slots)
    {
        if (code == TouchSlots.ABS_MT_SLOT) return [RangeOf(fd, code).Value];
        var values = new int[1 + Math.Clamp(slots, 1, 64)];
        values[0] = code;
        fixed (int* p = values)
            return ioctl(fd, Asks(0x0a, values.Length * sizeof(int)), p) < 0 ? null : values[1..];
    }

    /// <summary>Whether a list of bits in sysfs has one. It is written in words of
    /// the kernel's size, the highest first.</summary>
    private static bool Has(string file, int bit)
    {
        try
        {
            string[] words = File.ReadAllText(file).Trim().Split(' ');
            int size = 8 * IntPtr.Size, at = words.Length - 1 - bit / size;
            return at >= 0 && ulong.TryParse(words[at], System.Globalization.NumberStyles.HexNumber, null, out ulong word) && (word >> bit % size & 1) != 0;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }
    }

    private static string NameOf(string device)
    {
        try { return File.ReadAllText(device + "name").Trim(); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return "a device"; }
    }
}
