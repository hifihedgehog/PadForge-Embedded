using System.Buffers.Binary;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;

namespace PadForge.Engine;

/// <summary>
/// Sends a datagram now or never. A plain send waits while the socket's buffer
/// is full, and on Linux anybody in the network can fill the buffer of a socket
/// that answers them. The kernel keeps what goes to an address of its own
/// network that does not answer for three seconds, and for each such address as
/// much as a whole buffer holds (net/core/neighbour.c 1252, net/ipv4/arp.c 173
/// and net/core/sock.c 3673 at raspberrypi-linux c9052a6). Two requests with
/// made-up senders are enough. The Motion Server answers from the input loop,
/// so every controller would stand still while it waits. Remote Link sends its
/// own datagrams from the same socket as its answers to strangers, and .NET
/// keeps each answer that nobody waits for in memory until the buffer has room.
/// </summary>
public static class SendNow
{
    private const int DontWait = 0x40, NoSignal = 0x4000, TryAgain = 11;

    [DllImport("libc", EntryPoint = "sendto", SetLastError = true)]
    private static extern nint Send(SafeSocketHandle socket, ref byte data, nint size, int flags, ref byte to, int toSize);

    /// <returns>False when the network refuses the datagram. One that finds the
    /// buffer full is lost, as any datagram can be.</returns>
    public static bool To(Socket socket, ReadOnlySpan<byte> data, EndPoint to)
    {
        if (!OperatingSystem.IsLinux() || to is not IPEndPoint { AddressFamily: AddressFamily.InterNetwork } end)
        {
            socket.SendTo(data, to);
            return true;
        }
        // struct sockaddr_in
        Span<byte> name = stackalloc byte[16];
        name.Clear();
        name[0] = (byte)AddressFamily.InterNetwork;
        BinaryPrimitives.WriteUInt16BigEndian(name[2..], (ushort)end.Port);
        end.Address.TryWriteBytes(name[4..], out _);
        return Send(socket.SafeHandle, ref MemoryMarshal.GetReference(data), data.Length, DontWait | NoSignal,
                ref MemoryMarshal.GetReference(name), name.Length) >= 0
            || Marshal.GetLastPInvokeError() == TryAgain;
    }
}
