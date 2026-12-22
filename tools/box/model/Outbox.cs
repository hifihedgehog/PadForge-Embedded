namespace BoxModel;

/// <summary>The model's messages waiting for one page's socket. The model's
/// thread queues them (CoreHost) and never waits, and the socket's
/// send loop (PageServer.Live) sends them in order, since a .NET WebSocket takes one
/// send at a time.
///
/// The queue holds at most <see cref="MaxChars"/> characters beside room for
/// the largest message so far, which is taken whatever its size when nothing
/// else fills the queue. The page's graph, its first message, grows by about
/// a million characters with each controller, and a Keyboard + Mouse
/// controller driven by a keyboard comes to the page as one message of
/// 5.4 million, so either alone passes that bound. A page that
/// takes messages slower than they come fills the rest, and is cut off: the
/// message that would pass the bound is refused, the queue is emptied, the
/// model closes the page's connection, and the send loop closes the socket.
/// The page reconnects and gets a fresh graph, which holds everything it
/// missed, so nothing that was queued is sent.
///
/// When the model's connection for the page fails, it posts
/// Connection.FailedMark after its last message. The mark is not queued:
/// the send loop sends what was queued before it, then closes the socket
/// with 1011.</summary>
public sealed class Outbox
{
    /// <summary>About six graphs of the largest slot tried so far: an
    /// Extended slot's graph is 647,672 bytes and the box's Xbox 360 slot's
    /// 494,349. In the box's runs a live value's change was at most 80
    /// characters and a change that brought a new object in full 6,299. A
    /// page took about 540 changes a second, 36 KB, while a controller's stick
    /// moved, so a page that stops reading is cut off after about two
    /// minutes.</summary>
    public const int MaxChars = 4 * 1024 * 1024;

    readonly Queue<string> _queue = new();
    readonly SemaphoreSlim _signal = new(0, 1);
    readonly TaskCompletionSource _refused = new(TaskCreationOptions.RunContinuationsAsynchronously);
    long _chars, _largest;
    bool _full, _failed;

    /// <summary>True once a message was refused. Nothing is queued after.</summary>
    public bool Full
    {
        get { lock (_queue) return _full; }
    }

    /// <summary>True once the model's connection for the page failed, which
    /// the connection posts as Connection.FailedMark. It sends nothing after.</summary>
    public bool Failed
    {
        get { lock (_queue) return _failed; }
    }

    /// <summary>Completes when a message is refused. Its waiters run on the
    /// thread pool, never on the model's thread that posted.</summary>
    public Task Refused => _refused.Task;

    /// <summary>Queues a message for the socket. False when it would pass the
    /// bound. The failure mark is taken, not queued, and returns true, since
    /// the page did not fall behind.</summary>
    public bool Post(string text)
    {
        lock (_queue)
        {
            if (_full) return false;
            if (ReferenceEquals(text, BoxModel.Channel.Connection.FailedMark))
            {
                _failed = true;
                if (_signal.CurrentCount == 0) _signal.Release();
                return true;
            }
            _largest = Math.Max(_largest, text.Length);
            if (_chars + text.Length > _largest + MaxChars)
            {
                _full = true;
                _queue.Clear();
                _chars = 0;
                _refused.TrySetResult();
            }
            else
            {
                _queue.Enqueue(text);
                _chars += text.Length;
            }
            if (_signal.CurrentCount == 0) _signal.Release();
            return !_full;
        }
    }

    public bool TryTake(out string text)
    {
        lock (_queue)
        {
            if (_queue.Count == 0)
            {
                text = "";
                return false;
            }
            text = _queue.Dequeue();
            _chars -= text.Length;
            return true;
        }
    }

    /// <summary>Waits until a message is queued or refused, or the time
    /// passes.</summary>
    public Task WaitAsync(int milliseconds, CancellationToken ct) => _signal.WaitAsync(milliseconds, ct);
}
