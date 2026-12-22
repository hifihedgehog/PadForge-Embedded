// The pipes PadForge serves to other programs, on the box (PadForge
// Services/ExternalControlService.cs and Services/Automation/AutomationPipe.cs).
// .NET serves a named pipe on Linux as a Unix socket at
// /tmp/CoreFxPipe_NAME (NamedPipeServerStream.Unix.cs and PipeStream.Unix.cs
// 185-227 of .NET 10.0.16), so a program on the box itself reaches them by the
// names it uses on Windows. The kernel says who connected: SO_PEERCRED gives
// the process, the user and the group (unix(7)), where Windows gives a token.
//
// Who may connect: the socket's file is made with the box's umask, 0755, and a
// connect needs the right to write the file (unix(7)), so only the box's own
// user and root reach it. The checks PadForge makes of a client's token
// (AutomationClientIdentity.Judge) run on what the kernel said.
#nullable disable
using System.Globalization;
using System.IO;
using System.IO.Pipes;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace BoxModel;

/// <summary>The pipes' server ends and their clients' users.</summary>
internal static class BoxPipes
{
    /// <summary>A pipe's name as this box serves it: PadForge's own on the
    /// installed box, whose page is on port 8088 (corecheck/Program.cs), and
    /// with the page's port after it on a second copy that runs beside it, so
    /// two copies on one board do not take each other's name.</summary>
    internal static string NameOf(string pipe)
        => PageServer.HeldPort is 0 or InstalledPagePort ? pipe
            : pipe + "." + PageServer.HeldPort.ToString(CultureInfo.InvariantCulture);

    private const int InstalledPagePort = 8088;

    /// <summary>A Linux user as PadForge's checks compare users: the text form
    /// of a SID, under the authority Samba gives Unix users
    /// (S-1-22-1-uid).</summary>
    internal static string UserOf(uint user) => "S-1-22-1-" + user.ToString(CultureInfo.InvariantCulture);

    /// <summary>The user the box runs as.</summary>
    internal static string OwnUser => UserOf(geteuid());

    /// <summary>root, whom PadForge's checks take in the place of the
    /// desktop's user: the person at the box signs in and uses sudo.</summary>
    internal static string RootUser => UserOf(0);

    /// <summary>The process and the user at the other end of a connected pipe,
    /// or null.</summary>
    internal static (int Process, uint User)? PeerOf(SafePipeHandle pipe)
    {
        if (pipe == null || pipe.IsInvalid || pipe.IsClosed) return null;
        bool held = false;
        try
        {
            pipe.DangerousAddRef(ref held);
            var peer = new int[3];
            int size = 12;
            if (getsockopt((int)pipe.DangerousGetHandle(), SOL_SOCKET, SO_PEERCRED, peer, ref size) != 0 || size != 12) return null;
            return (peer[0], unchecked((uint)peer[1]));
        }
        catch (ObjectDisposedException) { return null; }
        finally
        {
            if (held) pipe.DangerousRelease();
        }
    }

    /// <summary>One server end of a pipe, as PadForge's CreateServer makes it
    /// but for Windows' access list. A first end of a name whose socket's file
    /// a stopped box left behind takes the file away first: .NET refuses a
    /// first end while the file is there.</summary>
    internal static NamedPipeServerStream Serve(string pipeName, bool firstOfItsName, int bufferSize)
    {
        if (firstOfItsName) ClearLeftover(pipeName);
        return new NamedPipeServerStream(pipeName, PipeDirection.InOut, NamedPipeServerStream.MaxAllowedServerInstances,
            PipeTransmissionMode.Byte,
            firstOfItsName ? PipeOptions.Asynchronous | PipeOptions.FirstPipeInstance : PipeOptions.Asynchronous,
            bufferSize, bufferSize);
    }

    /// <summary>Where .NET puts a pipe's socket (PipeStream.Unix.cs
    /// 185-227).</summary>
    internal static string PathOf(string pipeName)
        => Path.IsPathRooted(pipeName) ? pipeName : Path.Combine(Path.GetTempPath(), "CoreFxPipe_" + pipeName);

    /// <summary>Deletes a socket's file nobody serves: a connection to it is
    /// refused. One that answers is another program's and stays, which PadForge
    /// then reports as a name that is taken.</summary>
    private static void ClearLeftover(string pipeName)
    {
        string path = PathOf(pipeName);
        if (!File.Exists(path)) return;
        try
        {
            using var probe = new Socket(AddressFamily.Unix, SocketType.Stream, ProtocolType.Unspecified);
            probe.Connect(new UnixDomainSocketEndPoint(path));
        }
        catch (SocketException e) when (e.SocketErrorCode == SocketError.ConnectionRefused)
        {
            try { File.Delete(path); }
            catch (Exception x) when (x is IOException or UnauthorizedAccessException) { }
        }
        catch (SocketException) { }
    }

    /// <summary>asm-generic/socket.h.</summary>
    private const int SOL_SOCKET = 1, SO_PEERCRED = 17;

    [DllImport("libc", SetLastError = true)]
    private static extern int getsockopt(int socket, int level, int option, [Out] int[] value, ref int size);

    [DllImport("libc")]
    private static extern uint geteuid();
}

/// <summary>What the kernel says of a running program (proc(5)), in the place
/// of the queries PadForge makes of a Windows process.</summary>
internal static class BoxPrograms
{
    /// <summary>A process's program file, or null. The link in /proc is closed
    /// to the box for a program of root's, whose command line names it: a
    /// program that runs as root could change the box itself, so its own word
    /// is taken. Any other program's word is not.</summary>
    internal static string PathOf(int process)
    {
        if (process <= 0) return null;
        try
        {
            string link = new FileInfo(Of(process, "exe")).LinkTarget;
            if (!string.IsNullOrEmpty(link)) return link;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        if (!RunsAsRoot(process)) return null;
        string first = ArgumentsOf(process).FirstOrDefault();
        if (string.IsNullOrEmpty(first)) return null;
        // A login shell's name starts with a dash.
        first = first.TrimStart('-');
        if (first.Contains('/')) return Path.IsPathRooted(first) ? Resolved(first) : null;
        foreach (string folder in s_programFolders)
            if (Resolved(folder + first) is { } found) return found;
        return null;
    }

    private static readonly string[] s_programFolders = { "/usr/local/sbin/", "/usr/local/bin/", "/usr/sbin/", "/usr/bin/", "/sbin/", "/bin/" };

    private static string Resolved(string path)
    {
        try
        {
            if (!File.Exists(path)) return null;
            return new FileInfo(path).ResolveLinkTarget(returnFinalTarget: true)?.FullName ?? Path.GetFullPath(path);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException) { return null; }
    }

    /// <summary>A process's command line, word by word as it was
    /// started.</summary>
    internal static List<string> ArgumentsOf(int process)
    {
        var words = new List<string>();
        if (process <= 0) return words;
        try
        {
            byte[] line = File.ReadAllBytes(Of(process, "cmdline"));
            int start = 0;
            for (int i = 0; i <= line.Length; i++)
            {
                if (i < line.Length && line[i] != 0) continue;
                if (i > start || i < line.Length) words.Add(Encoding.UTF8.GetString(line, start, i - start));
                start = i + 1;
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        return words;
    }

    /// <summary>The process that started one, or 0. Linux gives the children
    /// of a process that ended to another at once, so the number never names a
    /// younger program (proc(5), ppid).</summary>
    internal static int ParentOf(int process)
        => Stat(process, 1) is { } word && int.TryParse(word, NumberStyles.None, CultureInfo.InvariantCulture, out int parent) ? parent : 0;

    /// <summary>When a process started, in the kernel's ticks since the board
    /// did, or 0 when it is gone.</summary>
    internal static long StartOf(int process)
        => Stat(process, 19) is { } word && long.TryParse(word, NumberStyles.None, CultureInfo.InvariantCulture, out long ticks) ? ticks : 0;

    /// <summary>A program file's name with no version at its end, as python3.13
    /// is python: what PadForge's list of interpreters is looked up
    /// with.</summary>
    internal static string PlainName(string image) => image?.ToLowerInvariant().TrimEnd('0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '-');

    /// <summary>A word of /proc/PID/stat after the program's name, whose
    /// parentheses can hold spaces: 0 is the state.</summary>
    private static string Stat(int process, int index)
    {
        if (process <= 0) return null;
        try
        {
            string line = File.ReadAllText(Of(process, "stat"));
            var words = line.Substring(line.LastIndexOf(')') + 1).Split(' ', StringSplitOptions.RemoveEmptyEntries);
            return index < words.Length ? words[index] : null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
    }

    private static bool RunsAsRoot(int process)
    {
        try
        {
            foreach (string line in File.ReadLines(Of(process, "status")))
                if (line.StartsWith("Uid:", StringComparison.Ordinal))
                {
                    // The real, effective, saved and file system users.
                    var users = line.Substring(4).Split((char[])null, StringSplitOptions.RemoveEmptyEntries);
                    return users.Length >= 2 && users[1] == "0";
                }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        return false;
    }

    private static string Of(int process, string file) => "/proc/" + process.ToString(CultureInfo.InvariantCulture) + "/" + file;
}
