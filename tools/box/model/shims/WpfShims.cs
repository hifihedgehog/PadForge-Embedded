// The WPF boundary. PadForge's files compile whole for plain net10.0 against
// these declarations of the WPF types they name. Each type carries [WpfShim],
// and the channel leaves out every member whose type is one of them
// (Graph.cs, Members.WpfType), so none of these reaches the page.
//
// What each does on the box:
// - Dispatcher runs on the model thread, which plays PadForge's UI thread
//   (BoxCore.cs): BeginInvoke and InvokeAsync queue work there, Invoke runs it
//   there and waits, and DispatcherTimer ticks there. Each piece of work and
//   each tick runs with the dispatcher's DispatcherSynchronizationContext, so
//   code after an await returns to the model thread, as in WPF.
//   Application.Current is the box's one application, whose Dispatcher is the
//   model thread's.
// - DependencyObject keeps each property's value in a table and calls the
//   property's changed callback, as WPF's property system does for a local
//   value. No binding, style, inheritance or animation runs.
// - The media types hold the values they are made with and draw nothing.
//   Color and its operations are WPF's arithmetic.
// - CollectionViewSource.GetDefaultView keeps one view for each list, for
//   each thread, as WPF's ViewManager does. The view filters but does not
//   group.
// - WeakEventManager holds the target of a handler weakly, as WPF's does.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;

namespace BoxModel
{
    [AttributeUsage(AttributeTargets.Class | AttributeTargets.Interface | AttributeTargets.Struct | AttributeTargets.Enum | AttributeTargets.Delegate)]
    public sealed class WpfShimAttribute : Attribute { }
}

namespace System.Windows.Threading
{
    [BoxModel.WpfShim]
    public enum DispatcherPriority
    {
        Invalid = -1, Inactive = 0, SystemIdle, ApplicationIdle, ContextIdle, Background,
        Input, Loaded, Render, DataBind, Normal, Send,
    }

    [BoxModel.WpfShim]
    public enum DispatcherOperationStatus { Pending, Aborted, Completed, Executing }

    [BoxModel.WpfShim]
    public sealed class DispatcherOperation
    {
        readonly TaskCompletionSource<object> _done = new(TaskCreationOptions.RunContinuationsAsynchronously);
        internal Delegate Method;
        internal object[] Args;
        /// <summary>Whether the task alone tells a failure: InvokeAsync's
        /// operations keep the exception for whoever waits on them, and
        /// UnhandledException is not raised for it (WPF's
        /// DispatcherOperation.cs 519-529).</summary>
        internal bool TaskTellsFailure;
        public DispatcherOperationStatus Status { get; internal set; }
        public DispatcherPriority Priority { get; internal set; } = DispatcherPriority.Normal;
        public object Result { get; private set; }
        public Task Task => _done.Task;
        public DispatcherOperationStatus Wait() { try { _done.Task.Wait(); } catch { } return Status; }
        public DispatcherOperationStatus Wait(TimeSpan timeout) { try { _done.Task.Wait(timeout); } catch { } return Status; }
        public bool Abort()
        {
            if (Status != DispatcherOperationStatus.Pending) return false;
            Status = DispatcherOperationStatus.Aborted;
            _done.TrySetCanceled();
            return true;
        }
        public System.Runtime.CompilerServices.TaskAwaiter GetAwaiter() => ((Task)_done.Task).GetAwaiter();

        internal void Run()
        {
            if (Status != DispatcherOperationStatus.Pending) return;
            Status = DispatcherOperationStatus.Executing;
            try
            {
                Result = Method.DynamicInvoke(Args);
                Status = DispatcherOperationStatus.Completed;
                _done.TrySetResult(Result);
            }
            catch (System.Reflection.TargetInvocationException e) when (e.InnerException != null)
            {
                Status = DispatcherOperationStatus.Completed;
                _done.TrySetException(e.InnerException);
                if (!TaskTellsFailure) Dispatcher.Report(e.InnerException);
            }
            catch (Exception e)
            {
                Status = DispatcherOperationStatus.Completed;
                _done.TrySetException(e);
                Dispatcher.Report(e);
            }
        }
    }

    [BoxModel.WpfShim]
    public sealed class DispatcherOperation<T>
    {
        readonly DispatcherOperation _op;
        Task<T> _task;
        internal DispatcherOperation(DispatcherOperation op) { _op = op; }
        public DispatcherPriority Priority => _op.Priority;
        public DispatcherOperationStatus Status => _op.Status;
        public T Result => _op.Result is T value ? value : default;
        public bool Abort() => _op.Abort();
        /// <summary>WPF's operation has this one task (DispatcherOperation.cs
        /// 721 and 729-735), so the work's exception and a cancel reach
        /// whoever waits on it (451-475).</summary>
        public Task<T> Task => _task ??= Of(_op);
        static async Task<T> Of(DispatcherOperation op)
        {
            await op.Task.ConfigureAwait(false);
            return (T)op.Result;
        }
        public System.Runtime.CompilerServices.TaskAwaiter<T> GetAwaiter() => Task.GetAwaiter();
    }

    /// <summary>A dispatcher bound to one thread. The box makes one for its
    /// model thread (BoxModel.Host), which runs <see cref="RunPending"/> and
    /// <see cref="RunTimers"/> in its loop. A dispatcher made by
    /// <see cref="CurrentDispatcher"/> on another thread is never run, as a
    /// WPF dispatcher on a thread with no message loop never is.</summary>
    [BoxModel.WpfShim]
    public sealed class Dispatcher
    {
        [ThreadStatic] static Dispatcher t_current;
        readonly Queue<DispatcherOperation> _queue = new();
        readonly List<DispatcherTimer> _timers = new();
        /// <summary>Set by the box: where work that throws on the dispatcher
        /// is reported, as WPF raises UnhandledException.</summary>
        public static Action<Exception> UnhandledReport;
        /// <summary>Set by the box: wakes the thread that runs the queue.</summary>
        public Action Wake;
        /// <summary>Set by the box: waits on the thread that runs the queue
        /// until <see cref="Wake"/> is called or the span passes, as the
        /// box's loop waits between rounds (BoxCore.Pump).</summary>
        public Action<TimeSpan> Idle;
        // The frames pushed and not yet left, and whether ExitAllFrames asked
        // them to end (WPF's Dispatcher.cs 2811-2812 and 323-335, dotnet/wpf at
        // 3cff265, MIT).
        int _frameDepth;
        internal bool _exitAllFrames;

        /// <summary>Whether a frame is pushed: a dialog waits in its
        /// ShowDialog, which WPF tells as ComponentDispatcher.IsThreadModal
        /// (Window.cs 5573-5581 and ComponentDispatcher.cs 57, dotnet/wpf at
        /// 3cff265, MIT).</summary>
        internal bool WaitsInAFrame => _frameDepth > 0;

        public Thread Thread { get; }
        public DispatcherHooks Hooks { get; } = new();
        public bool HasShutdownStarted { get; private set; }
        public bool HasShutdownFinished { get; private set; }

        /// <summary>The context each piece of work runs with (WPF's
        /// Dispatcher.cs 1733 and 2850).</summary>
        internal readonly DispatcherSynchronizationContext _defaultDispatcherSynchronizationContext;

        Dispatcher(Thread thread)
        {
            Thread = thread;
            _defaultDispatcherSynchronizationContext = new DispatcherSynchronizationContext(this);
        }

        /// <summary>Runs <paramref name="work"/> with this dispatcher's
        /// context and puts the thread's own context back after, as WPF's
        /// DispatcherOperation.InvokeImpl does around each operation
        /// (DispatcherOperation.cs 488-541).</summary>
        void InContext(Action work)
        {
            var old = SynchronizationContext.Current;
            try
            {
                SynchronizationContext.SetSynchronizationContext(_defaultDispatcherSynchronizationContext);
                work();
            }
            finally
            {
                SynchronizationContext.SetSynchronizationContext(old);
            }
        }

        public static Dispatcher CurrentDispatcher => t_current ??= new Dispatcher(Thread.CurrentThread);

        /// <summary>The dispatcher of the thread that calls it, made for it
        /// if it has none: the box calls this on its model thread first.</summary>
        public static Dispatcher ForThisThread() => CurrentDispatcher;

        public static Dispatcher FromThread(Thread thread) =>
            t_current != null && t_current.Thread == thread ? t_current : null;

        internal static void Report(Exception e) => UnhandledReport?.Invoke(e);

        public bool CheckAccess() => Thread.CurrentThread == Thread;

        public void VerifyAccess()
        {
            if (!CheckAccess()) throw new InvalidOperationException("The calling thread cannot access this object because a different thread owns it.");
        }

        DispatcherOperation Queue(Delegate method, object[] args, DispatcherPriority priority = DispatcherPriority.Normal, bool taskTellsFailure = false)
        {
            var op = new DispatcherOperation { Method = method, Args = args, Priority = priority, TaskTellsFailure = taskTellsFailure };
            lock (_queue) _queue.Enqueue(op);
            Wake?.Invoke();
            return op;
        }

        public DispatcherOperation BeginInvoke(Delegate method, params object[] args) => Queue(method, args);
        public DispatcherOperation BeginInvoke(DispatcherPriority priority, Delegate method) => Queue(method, null, priority);
        public DispatcherOperation BeginInvoke(DispatcherPriority priority, Delegate method, object arg) => Queue(method, new[] { arg }, priority);
        public DispatcherOperation BeginInvoke(Delegate method, DispatcherPriority priority, params object[] args) => Queue(method, args, priority);
        public DispatcherOperation BeginInvoke(Action action) => Queue(action, null);

        public DispatcherOperation InvokeAsync(Action callback) => Queue(callback, null);
        public DispatcherOperation InvokeAsync(Action callback, DispatcherPriority priority) => Queue(callback, null, priority);
        public DispatcherOperation InvokeAsync(Action callback, DispatcherPriority priority, CancellationToken token) => Queue(callback, null, priority);
        public DispatcherOperation<T> InvokeAsync<T>(Func<T> callback) => InvokeAsync(callback, DispatcherPriority.Normal);
        public DispatcherOperation<T> InvokeAsync<T>(Func<T> callback, DispatcherPriority priority) => new(Queue(callback, null, priority, taskTellsFailure: true));

        public void Invoke(Action callback)
        {
            if (CheckAccess()) { callback(); return; }
            var op = Queue(callback, null);
            op.Task.GetAwaiter().GetResult();
        }

        public void Invoke(Action callback, DispatcherPriority priority) => Invoke(callback);
        public void Invoke(Action callback, DispatcherPriority priority, CancellationToken token, TimeSpan timeout) => Invoke(callback);

        public T Invoke<T>(Func<T> callback)
        {
            if (CheckAccess()) return callback();
            var op = Queue(callback, null);
            op.Task.GetAwaiter().GetResult();
            return (T)op.Result;
        }

        public T Invoke<T>(Func<T> callback, DispatcherPriority priority) => Invoke(callback);

        public object Invoke(Delegate method, params object[] args)
        {
            if (CheckAccess()) return method.DynamicInvoke(args);
            var op = Queue(method, args);
            op.Task.GetAwaiter().GetResult();
            return op.Result;
        }

        public object Invoke(DispatcherPriority priority, Delegate method) => Invoke(method);
        public object Invoke(DispatcherPriority priority, Delegate method, object arg) => Invoke(method, arg);

        public void InvokeShutdown() { HasShutdownStarted = true; HasShutdownFinished = true; }
        public void BeginInvokeShutdown(DispatcherPriority priority) => InvokeShutdown();

#pragma warning disable CS0067
        public event DispatcherUnhandledExceptionEventHandler UnhandledException;
        public event EventHandler ShutdownStarted;
        public event EventHandler ShutdownFinished;
#pragma warning restore CS0067

        /// <summary>The box's loop: runs the work queued so far, in order. A
        /// call from another thread does nothing.</summary>
        public int RunPending()
        {
            if (!CheckAccess()) return 0;
            int ran = 0;
            while (true)
            {
                DispatcherOperation op;
                lock (_queue)
                {
                    if (_queue.Count == 0) break;
                    op = _queue.Dequeue();
                }
                InContext(op.Run);
                ran++;
            }
            return ran;
        }

        /// <summary>WPF's PushFrame (Dispatcher.cs 297-317, PushFrameImpl
        /// 2046-2095): runs the dispatcher's work and timers in a loop of its
        /// own until <paramref name="frame"/> says to stop, with the
        /// dispatcher's context set, as WPF's message loop does. The box's
        /// loop is BoxCore.Pump's round: the work queued so far, the timers
        /// due, then a wait until work arrives or the next timer is due, 50
        /// ms at most. A frame pushed inside a frame ends first, as in
        /// WPF.</summary>
        public static void PushFrame(DispatcherFrame frame)
        {
            ArgumentNullException.ThrowIfNull(frame);
            var dispatcher = CurrentDispatcher;
            if (dispatcher.HasShutdownFinished) throw new InvalidOperationException("The dispatcher has shut down.");
            if (frame.Dispatcher != dispatcher) throw new InvalidOperationException("The frame belongs to another dispatcher.");
            dispatcher._frameDepth++;
            var old = SynchronizationContext.Current;
            try
            {
                SynchronizationContext.SetSynchronizationContext(dispatcher._defaultDispatcherSynchronizationContext);
                while (frame.Continue)
                {
                    dispatcher.RunPending();
                    var next = dispatcher.RunTimers();
                    if (!frame.Continue) break;
                    var round = TimeSpan.FromMilliseconds(50);
                    var wait = next is { } due && due < round ? due : round;
                    if (wait < TimeSpan.FromMilliseconds(1)) wait = TimeSpan.FromMilliseconds(1);
                    if (dispatcher.Idle != null) dispatcher.Idle(wait);
                    else Thread.Sleep(wait);
                }
            }
            finally
            {
                SynchronizationContext.SetSynchronizationContext(old);
                // WPF clears the request once the last frame is left
                // (2088-2093).
                if (--dispatcher._frameDepth == 0) dispatcher._exitAllFrames = false;
            }
        }

        /// <summary>WPF's ExitAllFrames (323-335): every frame pushed on the
        /// calling thread's dispatcher ends, and a wake goes to its
        /// loop.</summary>
        public static void ExitAllFrames()
        {
            var dispatcher = CurrentDispatcher;
            if (dispatcher._frameDepth > 0)
            {
                dispatcher._exitAllFrames = true;
                dispatcher.BeginInvoke(DispatcherPriority.Send, (Action)delegate { });
            }
        }

        internal void Add(DispatcherTimer timer) { lock (_timers) if (!_timers.Contains(timer)) _timers.Add(timer); Wake?.Invoke(); }
        internal void Remove(DispatcherTimer timer) { lock (_timers) _timers.Remove(timer); }

        /// <summary>The box's loop: ticks every running timer that is due,
        /// and returns the time until the next one is, or null.</summary>
        public TimeSpan? RunTimers()
        {
            if (!CheckAccess()) return null;
            DispatcherTimer[] due;
            lock (_timers) due = _timers.ToArray();
            long now = System.Diagnostics.Stopwatch.GetTimestamp();
            // WPF raises Tick from a dispatcher operation
            // (DispatcherTimer.cs 247-250 and 277-286), so it runs with the
            // operation's context.
            foreach (var t in due) InContext(() => t.TickIfDue(now));
            TimeSpan? next = null;
            now = System.Diagnostics.Stopwatch.GetTimestamp();
            lock (_timers)
            {
                foreach (var t in _timers)
                {
                    var left = t.Left(now);
                    if (next == null || left < next) next = left;
                }
            }
            return next;
        }
    }

    /// <summary>WPF's DispatcherSynchronizationContext
    /// (WindowsBase/System/Windows/Threading/DispatcherSynchronizationContext.cs):
    /// Post queues the callback on the dispatcher at the context's priority
    /// (69-77). Send runs it on the dispatcher's thread and waits, at once
    /// when the caller is that thread (50-64).</summary>
    [BoxModel.WpfShim]
    public sealed class DispatcherSynchronizationContext : SynchronizationContext
    {
        readonly Dispatcher _dispatcher;
        readonly DispatcherPriority _priority;

        public DispatcherSynchronizationContext() : this(Dispatcher.CurrentDispatcher, DispatcherPriority.Normal) { }
        public DispatcherSynchronizationContext(Dispatcher dispatcher) : this(dispatcher, DispatcherPriority.Normal) { }

        public DispatcherSynchronizationContext(Dispatcher dispatcher, DispatcherPriority priority)
        {
            ArgumentNullException.ThrowIfNull(dispatcher);
            _dispatcher = dispatcher;
            _priority = priority;
        }

        public override void Send(SendOrPostCallback d, object state)
        {
            if (_dispatcher.CheckAccess()) d(state);
            else _dispatcher.Invoke(d, state);
        }

        public override void Post(SendOrPostCallback d, object state) => _dispatcher.BeginInvoke(_priority, d, state);

        public override SynchronizationContext CreateCopy() => new DispatcherSynchronizationContext(_dispatcher, _priority);
    }

    [BoxModel.WpfShim]
    public delegate void DispatcherUnhandledExceptionEventHandler(object sender, DispatcherUnhandledExceptionEventArgs e);

    [BoxModel.WpfShim]
    public sealed class DispatcherUnhandledExceptionEventArgs : EventArgs
    {
        public Exception Exception { get; init; }
        public bool Handled { get; set; }
    }

    /// <summary>WPF's DispatcherTimer on the box's dispatcher: Tick is raised
    /// on the dispatcher's thread once Interval has passed since Start or
    /// the last tick.</summary>
    [BoxModel.WpfShim]
    public class DispatcherTimer
    {
        readonly Dispatcher _dispatcher;
        TimeSpan _interval;
        long _dueAt;

        public DispatcherTimer() : this(DispatcherPriority.Background) { }
        public DispatcherTimer(DispatcherPriority priority) : this(priority, Dispatcher.CurrentDispatcher) { }
        public DispatcherTimer(DispatcherPriority priority, Dispatcher dispatcher) { _dispatcher = dispatcher ?? Dispatcher.CurrentDispatcher; }
        public DispatcherTimer(TimeSpan interval, DispatcherPriority priority, EventHandler callback, Dispatcher dispatcher)
            : this(priority, dispatcher)
        {
            Interval = interval;
            Tick += callback;
            Start();
        }

        public Dispatcher Dispatcher => _dispatcher;
        public object Tag { get; set; }

        public TimeSpan Interval
        {
            get => _interval;
            set
            {
                _interval = value;
                if (IsEnabled) _dueAt = System.Diagnostics.Stopwatch.GetTimestamp() + Ticks(value);
            }
        }

        public bool IsEnabled
        {
            get => _enabled;
            set { if (value) Start(); else Stop(); }
        }
        bool _enabled;

        public event EventHandler Tick;

        static long Ticks(TimeSpan t) => (long)(t.TotalSeconds * System.Diagnostics.Stopwatch.Frequency);

        /// <summary>A running timer keeps its time, as WPF's does
        /// (DispatcherTimer.cs 161-172, dotnet/wpf at 3cff265). The question
        /// card starts its clock at every refresh.</summary>
        public void Start()
        {
            if (_enabled) return;
            _dueAt = System.Diagnostics.Stopwatch.GetTimestamp() + Ticks(_interval);
            _enabled = true;
            _dispatcher.Add(this);
        }

        public void Stop()
        {
            _enabled = false;
            _dispatcher.Remove(this);
        }

        internal TimeSpan Left(long now) =>
            TimeSpan.FromSeconds(Math.Max(0, _dueAt - now) / (double)System.Diagnostics.Stopwatch.Frequency);

        internal void TickIfDue(long now)
        {
            if (!_enabled || now < _dueAt) return;
            _dueAt = now + Ticks(_interval);
            try { Tick?.Invoke(this, EventArgs.Empty); }
            catch (Exception e) { Dispatcher.Report(e); }
        }
    }

    /// <summary>WPF's DispatcherObject: an object bound to the dispatcher of
    /// the thread that made it.</summary>
    [BoxModel.WpfShim]
    public abstract class DispatcherObject
    {
        protected DispatcherObject() { Dispatcher = Dispatcher.CurrentDispatcher; }
        public Dispatcher Dispatcher { get; }
        public bool CheckAccess() => Dispatcher.CheckAccess();
        public void VerifyAccess() => Dispatcher.VerifyAccess();
    }

    /// <summary>WPF's DispatcherFrame (DispatcherFrame.cs 9-89, dotnet/wpf
    /// at 3cff265, MIT), a loop that Dispatcher.PushFrame runs until
    /// Continue reads false. A frame made to exit when asked also ends once
    /// ExitAllFrames is called or the dispatcher starts to shut down
    /// (47-73). Setting Continue posts a wake to the loop (75-84).</summary>
    [BoxModel.WpfShim]
    public class DispatcherFrame : DispatcherObject
    {
        readonly bool _exitWhenRequested;
        bool _continue;

        public DispatcherFrame() : this(true) { }

        public DispatcherFrame(bool exitWhenRequested)
        {
            _exitWhenRequested = exitWhenRequested;
            _continue = true;
        }

        public bool Continue
        {
            get
            {
                bool shouldContinue = _continue;
                if (shouldContinue && _exitWhenRequested
                    && (Dispatcher._exitAllFrames || Dispatcher.HasShutdownStarted))
                    shouldContinue = false;
                return shouldContinue;
            }
            set
            {
                _continue = value;
                Dispatcher.BeginInvoke(DispatcherPriority.Send, (Action)delegate { });
            }
        }
    }
}

namespace System.Windows
{
    [BoxModel.WpfShim]
    public class Application : Threading.DispatcherObject
    {
        static readonly object s_lock = new();
        static Application s_current;
        /// <summary>The first application made: PadForge's App, which the box
        /// makes on its model thread (BoxModel.BoxCore), so its Dispatcher
        /// is that thread's.</summary>
        public static Application Current => s_current;

        /// <summary>Application.cs 101-117: the first application made is
        /// Current, and a second throws.</summary>
        public Application()
        {
            lock (s_lock)
            {
                if (s_current != null)
                    throw new InvalidOperationException("Cannot create more than one System.Windows.Application instance in the same AppDomain.");
                s_current = this;
            }
        }
        public ResourceDictionary Resources { get; set; } = new();
        public Window MainWindow { get; set; }
        public object FindResource(object key) => Resources.Contains(key) ? Resources[key] : throw new ResourceReferenceKeyNotFoundException();
        public object TryFindResource(object key) => Resources.Contains(key) ? Resources[key] : null;
        public void Shutdown() { }
        public void Shutdown(int exitCode) { }
        public List<Window> Windows { get; } = new();
        /// <summary>WPF's GetResourceStream for PadForge's Resource files,
        /// which only the web controller reads on the box
        /// (WebControllerServer.cs 2121-2172). The box carries the 2D models
        /// in the art folder beside its page, under img/ by their paths
        /// (PageServer.AssetsRoot, tools/box-install/payload.sh), and the
        /// others it needs in its own assembly as PadForge.Resource.PATH
        /// (BoxModel.csproj). A part it carries in neither gives null, as
        /// WPF's gives none for a part the program lacks.</summary>
        public static Resources.StreamResourceInfo GetResourceStream(Uri uriResource)
        {
            string part = ResourcePart(uriResource);
            if (part == null) return null;
            var embedded = typeof(Application).Assembly.GetManifestResourceStream("PadForge.Resource." + part);
            if (embedded != null) return new Resources.StreamResourceInfo(embedded, ContentTypeOf(part));
            string root = BoxModel.PageServer.AssetsRoot;
            if (string.IsNullOrEmpty(root)) return null;
            string img = System.IO.Path.GetFullPath(System.IO.Path.Combine(root, "img"));
            string file = System.IO.Path.GetFullPath(System.IO.Path.Combine(img, part));
            if (!file.StartsWith(img + System.IO.Path.DirectorySeparatorChar, StringComparison.Ordinal) || !System.IO.File.Exists(file)) return null;
            return new Resources.StreamResourceInfo(System.IO.File.OpenRead(file), ContentTypeOf(part));
        }

        /// <summary>A resource's path in the program: a relative URI's text,
        /// or a pack URI's path, with no step up out of it.</summary>
        static string ResourcePart(Uri uri)
        {
            if (uri == null) return null;
            string s = uri.IsAbsoluteUri ? (uri.Scheme == "pack" ? Uri.UnescapeDataString(uri.AbsolutePath) : null) : uri.OriginalString;
            if (string.IsNullOrEmpty(s)) return null;
            s = s.Replace('\\', '/').TrimStart('/');
            return s.Length == 0 || s.Contains("..", StringComparison.Ordinal) ? null : s;
        }

        static string ContentTypeOf(string part) =>
            part.EndsWith(".png", StringComparison.OrdinalIgnoreCase) ? "image/png" : "application/octet-stream";
    }

    [BoxModel.WpfShim]
    public class ResourceReferenceKeyNotFoundException : InvalidOperationException { }
}

namespace System.Windows.Markup
{
    /// <summary>XamlParseException.cs 31-192, which WPF throws when XAML fails
    /// to load. PadForge's crash log adds its file and line (App.xaml.cs
    /// 685-692). The box loads no XAML, so none is thrown.</summary>
    [BoxModel.WpfShim]
    public class XamlParseException : SystemException
    {
        public int LineNumber { get; }
        public int LinePosition { get; }
        public Uri BaseUri { get; }
    }
}

namespace System.Windows
{

    /// <summary>WPF's WindowState (Window.cs 7955-7963, dotnet/wpf at
    /// 3cff265, MIT).</summary>
    [BoxModel.WpfShim]
    public enum WindowState { Normal = 0, Minimized = 1, Maximized = 2 }

    [BoxModel.WpfShim]
    public class Window : FrameworkElement
    {
        // A window is collapsed until it is shown (WPF Window.cs 53-58). The box
        // shows none, so a window's IsVisible stays false.
        public Window() => Visibility = Visibility.Collapsed;

        /// <summary>The window an element is in, which WPF reads from a
        /// property each window passes down its tree (Window.cs 522-532).
        /// The box builds no tree, so no element is in a window.</summary>
        /// <summary>The window an element is in. The box draws no element,
        /// so it finds none, but for an element that stands for one of
        /// PadForge's pages in its main window, which is
        /// Application.Current.MainWindow (FrameworkElement.InMainWindow, set
        /// for the box's pad pages in SelectedDeviceCaps.cs).</summary>
        public static Window GetWindow(DependencyObject dependencyObject)
        {
            ArgumentNullException.ThrowIfNull(dependencyObject);
            return dependencyObject is FrameworkElement { InMainWindow: true } ? Application.Current?.MainWindow : null;
        }

        public string Title { get; set; }
        public double Left { get; set; } = double.NaN;
        public double Top { get; set; } = double.NaN;

        /// <summary>WPF's WindowState (PresentationFramework/System/Windows/
        /// Window.cs 1462, dotnet/wpf at 3cff265, MIT), Normal unless set.
        /// The box's windows are drawn by the page, which maximizes
        /// none.</summary>
        public WindowState WindowState { get; set; }
        public event EventHandler SourceInitialized { add { } remove { } }
        public bool IsActive { get; set; }
        bool? _dialogResult;
        bool _showingAsDialog, _showingBeside, _isClosing;

        /// <summary>WPF's DialogResult (Window.cs 1334-1384). On a window
        /// the page shows as a dialog (ShowAsDialog), a new value closes the
        /// window unless it is closing already. Elsewhere it holds the value,
        /// which the lines after a ShowDialog read once the page has answered
        /// (CopyFrom.cs).</summary>
        public bool? DialogResult
        {
            get => _dialogResult;
            set
            {
                if (!_showingAsDialog)
                {
                    _dialogResult = value;
                    return;
                }
                if (_dialogResult == value) return;
                _dialogResult = value;
                if (!_isClosing) Close();
            }
        }

        public Window Owner { get; set; }
        public void Show() { }
        public void Hide() { }
        // ShowDialog answers the result the dialog closed with, and false when
        // it closed with none (WPF Window.cs 470 and 4437-4440). The box shows
        // no window, so a dialog nobody answers closes at once with none. A
        // dialog the page shows runs the lines from its ShowDialog on once the
        // page's answer has set DialogResult (CopyFrom.cs).
        public bool? ShowDialog() => DialogResult ?? false;

        /// <summary>The page shows this window as a dialog: ShowDialog's
        /// window is up, and its Loaded runs (FrameworkElement's Loaded, which
        /// WPF raises once the window is shown).</summary>
        internal void ShowAsDialog()
        {
            _showingAsDialog = true;
            RaiseLoaded();
        }

        /// <summary>Whether the window is up as a dialog: from ShowAsDialog
        /// until Close.</summary>
        internal bool ShowsAsDialog => _showingAsDialog;

        /// <summary>The page shows this window beside PadForge's main window,
        /// as WPF's Show does (Window.cs 157-170): the window is up, its
        /// Loaded runs, and the main window stays live. It stays up until
        /// Close.</summary>
        internal void ShowBeside()
        {
            _showingBeside = true;
            RaiseLoaded();
        }

        /// <summary>WPF's Close: a window the page shows, as a dialog or
        /// beside the main window, raises Closing, and unless a handler
        /// cancels it, closes once and raises Closed (WmClose 4334-4387,
        /// OnClosed 2055-2060). A canceled close leaves the window up with
        /// no DialogResult (4373-4386), and a Closing handler that throws
        /// closes the window and throws on (4362-4366). The box shows no
        /// other window, so Close does nothing for it.</summary>
        public void Close()
        {
            if (!(_showingAsDialog || _showingBeside) || _isClosing) return;
            _isClosing = true;
            var e = new System.ComponentModel.CancelEventArgs(false);
            try
            {
                OnClosing(e);
            }
            catch
            {
                Closes();
                throw;
            }
            if (e.Cancel)
            {
                _isClosing = false;
                _dialogResult = null;
                return;
            }
            Closes();
        }

        void Closes()
        {
            try
            {
                OnClosed(EventArgs.Empty);
            }
            finally
            {
                _showingAsDialog = false;
                _showingBeside = false;
                _isClosing = false;
                Unloads();
            }
        }

        public bool Activate() => false;
        protected virtual void OnSourceInitialized(EventArgs e) { }

        public event EventHandler Closed;

        protected virtual void OnClosed(EventArgs e) => Closed?.Invoke(this, e);

        /// <summary>Raised as the window starts to close, which a handler
        /// can cancel (Window.cs 1674-1678 and 2038-2043, OnClosing).</summary>
        public event System.ComponentModel.CancelEventHandler Closing;

        protected virtual void OnClosing(System.ComponentModel.CancelEventArgs e) => Closing?.Invoke(this, e);
    }

    [BoxModel.WpfShim]
    public delegate void PropertyChangedCallback(DependencyObject d, DependencyPropertyChangedEventArgs e);

    [BoxModel.WpfShim]
    public delegate object CoerceValueCallback(DependencyObject d, object baseValue);

    [BoxModel.WpfShim]
    public delegate bool ValidateValueCallback(object value);

    [BoxModel.WpfShim]
    public readonly struct DependencyPropertyChangedEventArgs
    {
        public DependencyPropertyChangedEventArgs(DependencyProperty property, object oldValue, object newValue)
        {
            Property = property; OldValue = oldValue; NewValue = newValue;
        }
        public DependencyProperty Property { get; }
        public object OldValue { get; }
        public object NewValue { get; }
    }

    [BoxModel.WpfShim]
    public class PropertyMetadata
    {
        public PropertyMetadata() { }
        public PropertyMetadata(object defaultValue) { DefaultValue = defaultValue; }
        public PropertyMetadata(PropertyChangedCallback propertyChangedCallback) { PropertyChangedCallback = propertyChangedCallback; }
        public PropertyMetadata(object defaultValue, PropertyChangedCallback propertyChangedCallback)
        {
            DefaultValue = defaultValue; PropertyChangedCallback = propertyChangedCallback;
        }
        public PropertyMetadata(object defaultValue, PropertyChangedCallback propertyChangedCallback, CoerceValueCallback coerceValueCallback)
            : this(defaultValue, propertyChangedCallback) { CoerceValueCallback = coerceValueCallback; }
        public object DefaultValue { get; set; }
        public PropertyChangedCallback PropertyChangedCallback { get; set; }
        public CoerceValueCallback CoerceValueCallback { get; set; }
    }

    [Flags]
    [BoxModel.WpfShim]
    public enum FrameworkPropertyMetadataOptions
    {
        None = 0, AffectsMeasure = 1, AffectsArrange = 2, AffectsParentMeasure = 4, AffectsParentArrange = 8,
        AffectsRender = 16, Inherits = 32, OverridesInheritanceBehavior = 64, NotDataBindable = 128,
        BindsTwoWayByDefault = 256, Journal = 1024, SubPropertiesDoNotAffectRender = 2048,
    }

    [BoxModel.WpfShim]
    public class FrameworkPropertyMetadata : PropertyMetadata
    {
        public FrameworkPropertyMetadata() { }
        public FrameworkPropertyMetadata(object defaultValue) : base(defaultValue) { }
        public FrameworkPropertyMetadata(PropertyChangedCallback propertyChangedCallback) : base(propertyChangedCallback) { }
        public FrameworkPropertyMetadata(object defaultValue, PropertyChangedCallback propertyChangedCallback) : base(defaultValue, propertyChangedCallback) { }
        public FrameworkPropertyMetadata(object defaultValue, FrameworkPropertyMetadataOptions flags) : base(defaultValue) { Options = flags; }
        public FrameworkPropertyMetadata(object defaultValue, FrameworkPropertyMetadataOptions flags, PropertyChangedCallback propertyChangedCallback)
            : base(defaultValue, propertyChangedCallback) { Options = flags; }
        public FrameworkPropertyMetadata(object defaultValue, FrameworkPropertyMetadataOptions flags, PropertyChangedCallback propertyChangedCallback, CoerceValueCallback coerceValueCallback)
            : base(defaultValue, propertyChangedCallback, coerceValueCallback) { Options = flags; }
        public FrameworkPropertyMetadataOptions Options { get; }
    }

    /// <summary>A registered property: its name, type, owner and metadata,
    /// as WPF's registry keeps them.</summary>
    [BoxModel.WpfShim]
    public sealed class DependencyProperty
    {
        public static readonly object UnsetValue = new();
        DependencyProperty(string name, Type propertyType, Type ownerType, PropertyMetadata metadata, bool attached)
        {
            Name = name; PropertyType = propertyType; OwnerType = ownerType; DefaultMetadata = metadata ?? new PropertyMetadata();
            IsAttached = attached;
            if (DefaultMetadata.DefaultValue == null && propertyType.IsValueType)
                DefaultMetadata.DefaultValue = Activator.CreateInstance(propertyType);
        }
        public string Name { get; }
        public Type PropertyType { get; }
        public Type OwnerType { get; }
        public PropertyMetadata DefaultMetadata { get; }
        public bool IsAttached { get; }
        public static DependencyProperty Register(string name, Type propertyType, Type ownerType) => new(name, propertyType, ownerType, null, false);
        public static DependencyProperty Register(string name, Type propertyType, Type ownerType, PropertyMetadata typeMetadata) => new(name, propertyType, ownerType, typeMetadata, false);
        public static DependencyProperty Register(string name, Type propertyType, Type ownerType, PropertyMetadata typeMetadata, ValidateValueCallback validateValueCallback) => new(name, propertyType, ownerType, typeMetadata, false);
        public static DependencyProperty RegisterAttached(string name, Type propertyType, Type ownerType) => new(name, propertyType, ownerType, null, true);
        public static DependencyProperty RegisterAttached(string name, Type propertyType, Type ownerType, PropertyMetadata defaultMetadata) => new(name, propertyType, ownerType, defaultMetadata, true);
        public static DependencyProperty RegisterAttached(string name, Type propertyType, Type ownerType, PropertyMetadata defaultMetadata, ValidateValueCallback validateValueCallback) => new(name, propertyType, ownerType, defaultMetadata, true);
        public override string ToString() => Name;
    }

    /// <summary>WPF's DependencyObject with local values only.</summary>
    [BoxModel.WpfShim]
    public class DependencyObject : Threading.DispatcherObject
    {
        readonly Dictionary<DependencyProperty, object> _values = new();

        public object GetValue(DependencyProperty dp) =>
            _values.TryGetValue(dp, out var v) ? v : dp.DefaultMetadata.DefaultValue;

        public void SetValue(DependencyProperty dp, object value)
        {
            object old = GetValue(dp);
            if (dp.DefaultMetadata.CoerceValueCallback is { } coerce) value = coerce(this, value);
            _values[dp] = value;
            if (!Equals(old, value)) Changed(dp, old, value);
        }

        public void SetCurrentValue(DependencyProperty dp, object value) => SetValue(dp, value);

        public void ClearValue(DependencyProperty dp)
        {
            object old = GetValue(dp);
            _values.Remove(dp);
            object now = GetValue(dp);
            if (!Equals(old, now)) Changed(dp, old, now);
        }

        // Watchers that a DependencyPropertyDescriptor adds for one property
        // of this object. WPF runs the property's changed callback first and
        // then tells the property's dependents, a watcher among them
        // (WindowsBase/System/Windows/DependencyObject.cs NotifyPropertyChange
        // 1710, 1713 and 1734, MS/Internal/ComponentModel/
        // PropertyChangeTracker.cs 22-29).
        Dictionary<DependencyProperty, EventHandler> _watchers;

        void Changed(DependencyProperty dp, object old, object now)
        {
            dp.DefaultMetadata.PropertyChangedCallback?.Invoke(this, new DependencyPropertyChangedEventArgs(dp, old, now));
            if (_watchers != null && _watchers.TryGetValue(dp, out var watcher)) watcher?.Invoke(this, EventArgs.Empty);
        }

        internal void AddWatcher(DependencyProperty dp, EventHandler handler)
        {
            _watchers ??= new();
            _watchers.TryGetValue(dp, out var watcher);
            _watchers[dp] = watcher + handler;
        }

        internal void RemoveWatcher(DependencyProperty dp, EventHandler handler)
        {
            if (_watchers == null || !_watchers.TryGetValue(dp, out var watcher)) return;
            watcher -= handler;
            if (watcher == null) _watchers.Remove(dp);
            else _watchers[dp] = watcher;
        }

        public object ReadLocalValue(DependencyProperty dp) => _values.TryGetValue(dp, out var v) ? v : DependencyProperty.UnsetValue;

        public void CoerceValue(DependencyProperty dp) { }
        public void InvalidateProperty(DependencyProperty dp) { }
    }

    [BoxModel.WpfShim]
    public abstract class Freezable : DependencyObject
    {
        public bool IsFrozen { get; private set; }
        public bool CanFreeze => true;
        public void Freeze() => IsFrozen = true;
        // A clone can be changed, as WPF's can, even when its source is
        // frozen.
        public Freezable Clone()
        {
            var copy = (Freezable)MemberwiseClone();
            copy.IsFrozen = false;
            return copy;
        }
        public Freezable CloneCurrentValue() => Clone();
        public Freezable GetAsFrozen() => this;
        public Freezable GetCurrentValueAsFrozen() => this;
    }

    [BoxModel.WpfShim]
    public enum Visibility { Visible, Hidden, Collapsed }

    [BoxModel.WpfShim]
    public enum FlowDirection { LeftToRight, RightToLeft }

    [BoxModel.WpfShim]
    public enum HorizontalAlignment { Left, Center, Right, Stretch }

    [BoxModel.WpfShim]
    public enum VerticalAlignment { Top, Center, Bottom, Stretch }

    [BoxModel.WpfShim]
    public enum TextAlignment { Left, Right, Center, Justify }

    [BoxModel.WpfShim]
    public readonly struct FontWeight : IEquatable<FontWeight>
    {
        public FontWeight(int weight) { Weight = weight; }
        public int Weight { get; }
        public int ToOpenTypeWeight() => Weight;
        public static FontWeight FromOpenTypeWeight(int weight) => new(weight);
        public bool Equals(FontWeight other) => Weight == other.Weight;
        public override bool Equals(object obj) => obj is FontWeight w && Equals(w);
        public override int GetHashCode() => Weight;
        public static bool operator ==(FontWeight a, FontWeight b) => a.Weight == b.Weight;
        public static bool operator !=(FontWeight a, FontWeight b) => a.Weight != b.Weight;
    }

    [BoxModel.WpfShim]
    public static class FontWeights
    {
        public static FontWeight Thin => new(100);
        public static FontWeight Light => new(300);
        public static FontWeight Normal => new(400);
        public static FontWeight Regular => new(400);
        public static FontWeight Medium => new(500);
        public static FontWeight SemiBold => new(600);
        public static FontWeight Bold => new(700);
        public static FontWeight Black => new(900);
    }

    [BoxModel.WpfShim]
    public readonly struct FontStyle
    {
        internal FontStyle(int style) { Style = style; }
        internal int Style { get; }
    }

    [BoxModel.WpfShim]
    public static class FontStyles
    {
        public static FontStyle Normal => new(0);
        public static FontStyle Oblique => new(1);
        public static FontStyle Italic => new(2);
    }

    [BoxModel.WpfShim]
    public readonly struct FontStretch
    {
        internal FontStretch(int stretch) { Stretch = stretch; }
        internal int Stretch { get; }
    }

    [BoxModel.WpfShim]
    public static class FontStretches
    {
        public static FontStretch Normal => new(5);
        public static FontStretch Condensed => new(3);
        public static FontStretch Expanded => new(7);
    }

    [BoxModel.WpfShim]
    public struct Point
    {
        public Point(double x, double y) { X = x; Y = y; }
        public double X { get; set; }
        public double Y { get; set; }
        public static Vector operator -(Point a, Point b) => new(a.X - b.X, a.Y - b.Y);
        public static Point operator +(Point p, Vector v) => new(p.X + v.X, p.Y + v.Y);
        public static Point operator -(Point p, Vector v) => new(p.X - v.X, p.Y - v.Y);
        public static bool operator ==(Point a, Point b) => a.X == b.X && a.Y == b.Y;
        public static bool operator !=(Point a, Point b) => !(a == b);
        public override bool Equals(object obj) => obj is Point p && p == this;
        public override int GetHashCode() => HashCode.Combine(X, Y);
        public override string ToString() => string.Create(CultureInfo.InvariantCulture, $"{X},{Y}");
    }

    [BoxModel.WpfShim]
    public struct Vector
    {
        public Vector(double x, double y) { X = x; Y = y; }
        public double X { get; set; }
        public double Y { get; set; }
        public double Length => Math.Sqrt(X * X + Y * Y);
        public double LengthSquared => X * X + Y * Y;
        public void Normalize() { double l = Length; X /= l; Y /= l; }
        public static Vector operator +(Vector a, Vector b) => new(a.X + b.X, a.Y + b.Y);
        public static Vector operator -(Vector a, Vector b) => new(a.X - b.X, a.Y - b.Y);
        public static Vector operator -(Vector a) => new(-a.X, -a.Y);
        public static Vector operator *(Vector a, double s) => new(a.X * s, a.Y * s);
        public static Vector operator *(double s, Vector a) => new(a.X * s, a.Y * s);
        public static Vector operator /(Vector a, double s) => new(a.X / s, a.Y / s);
        public static double operator *(Vector a, Vector b) => a.X * b.X + a.Y * b.Y;
        public static double CrossProduct(Vector a, Vector b) => a.X * b.Y - a.Y * b.X;
        public static double AngleBetween(Vector a, Vector b) => Math.Atan2(CrossProduct(a, b), a * b) * (180 / Math.PI);
    }

    [BoxModel.WpfShim]
    public struct Size
    {
        public Size(double width, double height) { Width = width; Height = height; }
        public double Width { get; set; }
        public double Height { get; set; }
        public static Size Empty => new(double.NegativeInfinity, double.NegativeInfinity);
        public bool IsEmpty => Width < 0;
        public static bool operator ==(Size a, Size b) => a.Width == b.Width && a.Height == b.Height;
        public static bool operator !=(Size a, Size b) => !(a == b);
        public override bool Equals(object obj) => obj is Size s && s == this;
        public override int GetHashCode() => HashCode.Combine(Width, Height);
    }

    [BoxModel.WpfShim]
    public struct Rect
    {
        public Rect(double x, double y, double width, double height) { X = x; Y = y; Width = width; Height = height; }
        public Rect(Point location, Size size) : this(location.X, location.Y, size.Width, size.Height) { }
        public Rect(Point a, Point b) : this(Math.Min(a.X, b.X), Math.Min(a.Y, b.Y), Math.Abs(a.X - b.X), Math.Abs(a.Y - b.Y)) { }
        public Rect(Size size) : this(0, 0, size.Width, size.Height) { }
        public double X { get; set; }
        public double Y { get; set; }
        public double Width { get; set; }
        public double Height { get; set; }
        public double Left => X;
        public double Top => Y;
        public double Right => X + Width;
        public double Bottom => Y + Height;
        public Point TopLeft => new(X, Y);
        public Point BottomRight => new(Right, Bottom);
        public Size Size => new(Width, Height);
        public static Rect Empty => new(double.PositiveInfinity, double.PositiveInfinity, double.NegativeInfinity, double.NegativeInfinity);
        public bool IsEmpty => Width < 0;
        public bool Contains(Point p) => p.X >= X && p.X <= Right && p.Y >= Y && p.Y <= Bottom;
        public bool Contains(double x, double y) => Contains(new Point(x, y));
        public bool IntersectsWith(Rect r) => !IsEmpty && !r.IsEmpty && r.Left <= Right && r.Right >= Left && r.Top <= Bottom && r.Bottom >= Top;
        public void Inflate(double w, double h) { X -= w; Y -= h; Width += 2 * w; Height += 2 * h; }
        public static Rect Union(Rect a, Rect b)
        {
            if (a.IsEmpty) return b;
            if (b.IsEmpty) return a;
            double l = Math.Min(a.Left, b.Left), t = Math.Min(a.Top, b.Top);
            return new Rect(l, t, Math.Max(a.Right, b.Right) - l, Math.Max(a.Bottom, b.Bottom) - t);
        }
        public void Union(Rect r) => this = Union(this, r);
        public static Rect Intersect(Rect a, Rect b)
        {
            if (!a.IntersectsWith(b)) return Empty;
            double l = Math.Max(a.Left, b.Left), t = Math.Max(a.Top, b.Top);
            return new Rect(l, t, Math.Min(a.Right, b.Right) - l, Math.Min(a.Bottom, b.Bottom) - t);
        }
        public void Intersect(Rect r) => this = Intersect(this, r);
        public static bool operator ==(Rect a, Rect b) => a.X == b.X && a.Y == b.Y && a.Width == b.Width && a.Height == b.Height;
        public static bool operator !=(Rect a, Rect b) => !(a == b);
        public override bool Equals(object obj) => obj is Rect r && r == this;
        public override int GetHashCode() => HashCode.Combine(X, Y, Width, Height);
    }

    [BoxModel.WpfShim]
    public struct Int32Rect
    {
        public Int32Rect(int x, int y, int width, int height) { X = x; Y = y; Width = width; Height = height; }
        public int X { get; set; }
        public int Y { get; set; }
        public int Width { get; set; }
        public int Height { get; set; }
        public static Int32Rect Empty => default;
        public bool IsEmpty => Width == 0 && Height == 0;
        public bool HasArea => Width > 0 && Height > 0;
    }

    [BoxModel.WpfShim]
    public struct Thickness
    {
        public Thickness(double uniform) { Left = Top = Right = Bottom = uniform; }
        public Thickness(double left, double top, double right, double bottom) { Left = left; Top = top; Right = right; Bottom = bottom; }
        public double Left { get; set; }
        public double Top { get; set; }
        public double Right { get; set; }
        public double Bottom { get; set; }
    }

    [BoxModel.WpfShim]
    public class ResourceDictionary : IEnumerable
    {
        readonly Dictionary<object, object> _items = new();
        /// <summary>A key's value: the dictionary's own, else its merged
        /// dictionaries', the last first (ResourceDictionary.cs 492-524).
        /// Contains answers for the merged ones too (770-797), and Remove
        /// takes only an own entry away.</summary>
        public object this[object key]
        {
            get
            {
                if (_items.TryGetValue(key, out var v) && v != null) return v;
                for (int i = MergedDictionaries.Count - 1; i > -1; i--)
                    if (MergedDictionaries[i]?[key] is { } merged) return merged;
                return null;
            }
            set => _items[key] = value;
        }
        public bool Contains(object key)
        {
            if (_items.ContainsKey(key)) return true;
            for (int i = MergedDictionaries.Count - 1; i > -1; i--)
                if (MergedDictionaries[i]?.Contains(key) == true) return true;
            return false;
        }
        public void Add(object key, object value) => _items[key] = value;
        public void Remove(object key) => _items.Remove(key);
        public int Count => _items.Count;
        public ICollection Keys => _items.Keys;
        public Collection<ResourceDictionary> MergedDictionaries { get; } = new();
        public Uri Source { get; set; }
        public IEnumerator GetEnumerator() => _items.GetEnumerator();

        // ThemeManager.cs 305-338 holds a change between BeginInit and EndInit
        // so the elements hear of it once. The box's dictionary tells no
        // element of a change, so there is nothing to hold back.
        public void BeginInit() { }
        public void EndInit() { }
    }

    [BoxModel.WpfShim]
    public class Collection<T> : System.Collections.ObjectModel.Collection<T> { }

    /// <summary>WPF's RoutedPropertyChangedEventArgs
    /// (PresentationFramework/System/Windows/
    /// RoutedPropertyChangedEventArgs.cs 20-64, dotnet/wpf at 3cff265, MIT):
    /// a property's old and new values.</summary>
    [BoxModel.WpfShim]
    public class RoutedPropertyChangedEventArgs<T> : RoutedEventArgs
    {
        public RoutedPropertyChangedEventArgs(T oldValue, T newValue)
        {
            OldValue = oldValue;
            NewValue = newValue;
        }

        public T OldValue { get; }
        public T NewValue { get; }
    }

    [BoxModel.WpfShim]
    public class RoutedEventArgs : EventArgs
    {
        public RoutedEventArgs() { }
        public RoutedEventArgs(RoutedEvent routedEvent) { RoutedEvent = routedEvent; }
        public RoutedEvent RoutedEvent { get; set; }
        public bool Handled { get; set; }
        public object Source { get; set; }
        public object OriginalSource { get; set; }
    }

    [BoxModel.WpfShim]
    public sealed class RoutedEvent
    {
        public string Name { get; init; }
    }

    [BoxModel.WpfShim]
    public delegate void RoutedEventHandler(object sender, RoutedEventArgs e);

    /// <summary>An element that takes input (PresentationCore/System/Windows/
    /// IInputElement.cs, dotnet/wpf, MIT), which UIElement is. The box
    /// reads no input through it, so it carries no members.</summary>
    [BoxModel.WpfShim]
    public interface IInputElement { }

    [BoxModel.WpfShim]
    public class UIElement : Media.Visual, IInputElement
    {
        public Visibility Visibility { get; set; }
        public bool IsVisible => Visibility == Visibility.Visible;
        public bool IsEnabled { get; set; } = true;
        public bool IsHitTestVisible { get; set; } = true;
        public bool Focusable { get; set; }
        public bool IsKeyboardFocused => false;
        public bool IsKeyboardFocusWithin => false;
        public double Opacity { get; set; } = 1;
        public Size RenderSize { get; set; }
        public Size DesiredSize { get; set; }
        public Media.Transform RenderTransform { get; set; }

        /// <summary>WPF's OpacityMask and Effect (UIElement.cs 2713 and
        /// 2777, dotnet/wpf at 3cff265, MIT), which the box holds as set and
        /// draws nothing with.</summary>
        public Media.Brush OpacityMask { get; set; }
        public Media.Effects.Effect Effect { get; set; }
        public bool Focus() => false;

        /// <summary>WPF's LostFocus (PresentationCore/System/Windows/
        /// UIElement.cs 3479-3488, dotnet/wpf at 3cff265, MIT), which the box
        /// raises when the page says its control gave up the keyboard focus
        /// (RaiseLostFocus), since the page holds the keyboard.</summary>
        public event RoutedEventHandler LostFocus;
        internal void RaiseLostFocus() => LostFocus?.Invoke(this, new RoutedEventArgs());

        public void InvalidateVisual() { }
        public void InvalidateMeasure() { }
        public void InvalidateArrange() { }
        public void UpdateLayout() { }
        public void Measure(Size availableSize) { }
        public void Arrange(Rect finalRect) { }
        public Point TranslatePoint(Point point, UIElement relativeTo) => point;

        /// <summary>WPF's mouse and touch capture (UIElement.cs 2463-2477 and
        /// 4549-4574). The page holds the pointer on the surface it draws from
        /// the press to the release (TouchpadRecorder.cs), so the capture is
        /// the page's, and the box says it held.</summary>
        public bool CaptureMouse() => true;
        public void ReleaseMouseCapture() { }
        public bool IsMouseCaptured => false;

        /// <summary>WPF's touches (UIElement.cs 3843-3887). The box sends a
        /// finger to a window of its own display (TouchSurface.cs).</summary>
        protected virtual void OnTouchDown(Input.TouchEventArgs e) { }
        protected virtual void OnTouchMove(Input.TouchEventArgs e) { }
        protected virtual void OnTouchUp(Input.TouchEventArgs e) { }

        public bool CaptureTouch(Input.TouchDevice touchDevice)
        {
            ArgumentNullException.ThrowIfNull(touchDevice);
            return true;
        }

        public bool ReleaseTouchCapture(Input.TouchDevice touchDevice)
        {
            ArgumentNullException.ThrowIfNull(touchDevice);
            return true;
        }

        protected virtual void OnRender(Media.DrawingContext drawingContext) { }

        /// <summary>What OnRender draws at the element's size, for a picture
        /// that is made of the element (BoxModel.BoxPictures). WPF keeps the
        /// drawing of the last layout. The box lays nothing out, so it asks
        /// each time.</summary>
        internal List<BoxModel.BoxPictures.Step> Rendered()
        {
            var to = new Media.RecordingContext();
            OnRender(to);
            to.Close();
            return to.Steps;
        }

        protected virtual Size MeasureCore(Size availableSize) => default;
        protected virtual void ArrangeCore(Rect finalRect) { }
        protected virtual Automation.Peers.AutomationPeer OnCreateAutomationPeer() => null;
        protected virtual void OnDpiChanged(DpiScale oldDpi, DpiScale newDpi) { }
        public void BeginAnimation(DependencyProperty dp, Media.Animation.AnimationTimeline animation) { }
    }

    [BoxModel.WpfShim]
    public class FrameworkElement : UIElement
    {
        /// <summary>Whether this element stands for a page of PadForge's main
        /// window, which Window.GetWindow then finds.</summary>
        internal bool InMainWindow { get; set; }
        public object DataContext { get; set; }
        public object Tag { get; set; }
        public string Name { get; set; }
        public double Width { get; set; } = double.NaN;
        public double Height { get; set; } = double.NaN;
        public double ActualWidth { get; set; }
        public double ActualHeight { get; set; }
        public double MinWidth { get; set; }
        public double MinHeight { get; set; }
        public double MaxWidth { get; set; } = double.PositiveInfinity;
        public double MaxHeight { get; set; } = double.PositiveInfinity;
        public Thickness Margin { get; set; }
        public HorizontalAlignment HorizontalAlignment { get; set; }
        public VerticalAlignment VerticalAlignment { get; set; }
        public FlowDirection FlowDirection { get; set; }
        /// <summary>WPF's IsLoaded (FrameworkElement.cs 5658-5692, dotnet/wpf
        /// at 3cff265, MIT): true for a root connected to its presentation
        /// source (BroadcastEventHelper.cs 715-745), from before Loaded is
        /// raised. The box raises Loaded for a window the page shows and
        /// for the theme gallery (RaiseLoaded), and a window that closes is
        /// no longer loaded (Window's Closes).</summary>
        public bool IsLoaded => _isLoaded;
        bool _isLoaded;
        internal void Unloads() => _isLoaded = false;
        public DependencyObject Parent { get; set; }
        public ResourceDictionary Resources { get; set; } = new();
        public object ToolTip { get; set; }
        public object FindResource(object key) => Resources.Contains(key) ? Resources[key] : Application.Current?.FindResource(key);
        public object TryFindResource(object key) => Resources.Contains(key) ? Resources[key] : Application.Current?.TryFindResource(key);
        public object FindName(string name) => null;
        /// <summary>WPF asks the scroller above the element to show it
        /// (FrameworkElement.cs 3274-3281). The box lays nothing out and
        /// scrolls nothing, so the request goes to the part that listens for
        /// it (ItemContainerGenerator.Containers), or nowhere.</summary>
        public void BringIntoView() => AskedIntoView?.Invoke();
        internal Action AskedIntoView;
        public Controls.ContextMenu ContextMenu { get; set; }
        public DependencyObject TemplatedParent => null;
        // A resource reference takes the resource's value now. The box has
        // no theme change to follow. The key is kept, since the box holds
        // few of PadForge's resources and the page draws from the key.
        public void SetResourceReference(DependencyProperty dp, object name)
        {
            (_resourceKeys ??= new())[dp] = name;
            var value = TryFindResource(name);
            if (value != null) SetValue(dp, value);
        }
        Dictionary<DependencyProperty, object> _resourceKeys;
        /// <summary>The key of the last resource reference set on dp, or
        /// null.</summary>
        internal object ResourceKeyOf(DependencyProperty dp) =>
            _resourceKeys != null && _resourceKeys.TryGetValue(dp, out var key) ? key : null;
        protected virtual Size MeasureOverride(Size availableSize) => default;
        protected virtual Size ArrangeOverride(Size finalSize) => finalSize;
        protected virtual int VisualChildrenCount => 0;
        protected virtual Media.Visual GetVisualChild(int index) => throw new ArgumentOutOfRangeException(nameof(index));
        protected void AddVisualChild(Media.Visual child) { }
        protected void RemoveVisualChild(Media.Visual child) { }
        public virtual void OnApplyTemplate() { }
        protected DependencyObject GetTemplateChild(string childName) => null;
        protected virtual IEnumerator LogicalChildren => null;
        internal IEnumerator LogicalChildrenOf => LogicalChildren;
        public static readonly DependencyProperty StyleProperty =
            DependencyProperty.Register("Style", typeof(Style), typeof(FrameworkElement));
        public Style Style { get; set; }
        /// <summary>Loaded, which the box raises for a window the page shows
        /// (Window.ShowAsDialog).</summary>
        internal void RaiseLoaded()
        {
            _isLoaded = true;
            Loaded?.Invoke(this, new RoutedEventArgs());
        }

        /// <summary>The binding on a property of this element
        /// (PresentationFramework/System/Windows/FrameworkElement.cs
        /// 2737-2740).</summary>
        public Data.BindingExpression GetBindingExpression(DependencyProperty dp) => Data.BindingOperations.GetBindingExpression(this, dp);

#pragma warning disable CS0067
        public event RoutedEventHandler Loaded;
        public event RoutedEventHandler Unloaded;
        public event SizeChangedEventHandler SizeChanged;
        public event DependencyPropertyChangedEventHandler DataContextChanged;
        public event DependencyPropertyChangedEventHandler IsVisibleChanged;
#pragma warning restore CS0067
    }

    [BoxModel.WpfShim]
    public delegate void DependencyPropertyChangedEventHandler(object sender, DependencyPropertyChangedEventArgs e);

    [BoxModel.WpfShim]
    public delegate void SizeChangedEventHandler(object sender, SizeChangedEventArgs e);

    [BoxModel.WpfShim]
    public class SizeChangedEventArgs : RoutedEventArgs
    {
        public Size NewSize { get; init; }
        public Size PreviousSize { get; init; }
    }

    /// <summary>WPF's weak events (WindowsBase/System/Windows/
    /// WeakEventManagerT.cs and WeakEventManager.cs, dotnet/wpf at 3cff265,
    /// MIT): a source holds the target of a handler weakly, so an object that
    /// listens and that nothing else holds is collected. The handler lives as
    /// long as its target (AddHandlerToCWT, 628-658), and a handler with no
    /// target, a static method's, stays. WPF drops the entries of targets that
    /// are gone in a pass its dispatcher runs soon after a handler was added
    /// (292-293). Here they go when the event is raised, and when their list
    /// has doubled since they last went. WPF keeps one manager for each
    /// thread. Here one list serves every thread, and the handlers run on the
    /// thread that raises the event, as in WPF.</summary>
    [BoxModel.WpfShim]
    public static class WeakEventManager<TEventSource, TEventArgs> where TEventArgs : EventArgs
    {
        /// <summary>The handlers of one event of one source.</summary>
        sealed class Listeners
        {
            readonly List<WeakReference<EventHandler<TEventArgs>>> _handlers = new();
            readonly System.Runtime.CompilerServices.ConditionalWeakTable<object, List<EventHandler<TEventArgs>>> _ofTarget = new();
            int _pruneAt = 64;

            /// <summary>What stands for the target of a handler that has none.</summary>
            static readonly object s_noTarget = new();

            public void Add(EventHandler<TEventArgs> handler)
            {
                lock (_handlers)
                {
                    if (_handlers.Count >= _pruneAt) Prune();
                    _handlers.Add(new WeakReference<EventHandler<TEventArgs>>(handler));
                    _ofTarget.GetValue(handler.Target ?? s_noTarget, _ => new()).Add(handler);
                }
            }

            /// <summary>Removes the handler added last that equals this one
            /// (RemoveHandler, 660-705). True when none is left.</summary>
            public bool Remove(EventHandler<TEventArgs> handler)
            {
                lock (_handlers)
                {
                    for (int i = _handlers.Count - 1; i >= 0; i--)
                        if (_handlers[i].TryGetTarget(out var h) && h == handler)
                        {
                            _handlers.RemoveAt(i);
                            break;
                        }
                    if (_ofTarget.TryGetValue(handler.Target ?? s_noTarget, out var kept)) kept.Remove(handler);
                    return _handlers.Count == 0;
                }
            }

            /// <summary>Takes the event and gives it to each handler, in the
            /// order they were added (DeliverEvent, 337-366). One added or
            /// removed meanwhile counts from the next event on.</summary>
            public void Deliver(object sender, TEventArgs e)
            {
                var now = new List<EventHandler<TEventArgs>>();
                lock (_handlers)
                {
                    Prune();
                    foreach (var r in _handlers)
                        if (r.TryGetTarget(out var h)) now.Add(h);
                }
                foreach (var h in now) h(sender, e);
            }

            void Prune()
            {
                _handlers.RemoveAll(r => !r.TryGetTarget(out _));
                _pruneAt = Math.Max(64, _handlers.Count * 2);
            }
        }

        static readonly System.Runtime.CompilerServices.ConditionalWeakTable<object, Dictionary<string, (Listeners List, Delegate Taken)>> s_sources = new();
        static readonly object s_noSource = new();

        static System.Reflection.EventInfo EventOf(string eventName) => typeof(TEventSource).GetEvent(eventName)
            ?? throw new ArgumentException($"'{eventName}' event not found on type '{typeof(TEventSource).FullName}'.");

        public static void AddHandler(TEventSource source, string eventName, EventHandler<TEventArgs> handler)
        {
            ArgumentNullException.ThrowIfNull(handler);
            var info = EventOf(eventName);
            var events = s_sources.GetValue((object)source ?? s_noSource, _ => new());
            lock (events)
            {
                if (!events.TryGetValue(eventName, out var on))
                {
                    var list = new Listeners();
                    events[eventName] = on = (list, Delegate.CreateDelegate(info.EventHandlerType, list, nameof(Listeners.Deliver)));
                    info.AddEventHandler(source, on.Taken);
                }
                on.List.Add(handler);
            }
        }

        public static void RemoveHandler(TEventSource source, string eventName, EventHandler<TEventArgs> handler)
        {
            ArgumentNullException.ThrowIfNull(handler);
            var info = EventOf(eventName);
            if (!s_sources.TryGetValue((object)source ?? s_noSource, out var events)) return;
            lock (events)
            {
                if (!events.TryGetValue(eventName, out var on) || !on.List.Remove(handler)) return;
                info.RemoveEventHandler(source, on.Taken);
                events.Remove(eventName);
            }
        }
    }
}

namespace System.Windows.Media
{
    [BoxModel.WpfShim]
    public abstract class Visual : DependencyObject
    {
        /// <summary>WPF's TransformToVisual (PresentationCore/System/Windows/
        /// Media/Visual.cs 4357-4364, dotnet/wpf at 3cff265, MIT), which
        /// throws when the two visuals share no ancestor, with WPF's words
        /// (Strings.resx 2410-2411). The box builds no visual tree, so no
        /// two visuals share one.</summary>
        public GeneralTransform TransformToVisual(Visual visual) =>
            throw new InvalidOperationException("The specified Visual and this Visual do not share a common ancestor, so there is no valid transformation between the two Visuals.");
    }

    [BoxModel.WpfShim]
    public static class VisualTreeHelper
    {
        public static DependencyObject GetParent(DependencyObject reference) => (reference as FrameworkElement)?.Parent;
        public static int GetChildrenCount(DependencyObject reference) => 0;
        public static DependencyObject GetChild(DependencyObject reference, int childIndex) => throw new ArgumentOutOfRangeException(nameof(childIndex));

        /// <summary>The scale of the display a visual is on. The box's own
        /// display has one unit to a pixel.</summary>
        public static DpiScale GetDpi(Visual visual) => new(1, 1);
    }

    /// <summary>WPF's Color: four bytes and the sRGB arithmetic.</summary>
    [BoxModel.WpfShim]
    public struct Color : IEquatable<Color>
    {
        public byte A { get; set; }
        public byte R { get; set; }
        public byte G { get; set; }
        public byte B { get; set; }
        public float ScA { get => A / 255f; set => A = (byte)Math.Clamp(Math.Round(value * 255), 0, 255); }
        public static Color FromRgb(byte r, byte g, byte b) => new() { A = 255, R = r, G = g, B = b };
        public static Color FromArgb(byte a, byte r, byte g, byte b) => new() { A = a, R = r, G = g, B = b };
        public bool Equals(Color other) => A == other.A && R == other.R && G == other.G && B == other.B;
        public override bool Equals(object obj) => obj is Color c && Equals(c);
        public override int GetHashCode() => (A << 24) | (R << 16) | (G << 8) | B;
        public static bool operator ==(Color a, Color b) => a.Equals(b);
        public static bool operator !=(Color a, Color b) => !a.Equals(b);
        public override string ToString() => $"#{A:X2}{R:X2}{G:X2}{B:X2}";
    }

    /// <summary>WPF's ColorConverter.ConvertFromString (PresentationCore/
    /// System/Windows/Media/ColorConverter.cs 51-59, dotnet/wpf, MIT) for
    /// the numeric forms. Null gives null. Text that trims to # and 3, 4, 6
    /// or 8 more characters reads as #RGB, #ARGB, #RRGGBB or #AARRGGBB
    /// (Knowncolors.cs MatchColor, Parsers.cs ParseHexColor 38-77), and a
    /// character that is not a hex digit throws FormatException
    /// (ParseHexChar 17-36). The box reads no color names and no sc# or
    /// ContextColor forms, which WPF does, and throws FormatException for
    /// them.</summary>
    [BoxModel.WpfShim]
    public sealed class ColorConverter
    {
        public static object ConvertFromString(string value)
        {
            if (value == null) return null;
            string trimmed = value.Trim();
            if (trimmed.Length is 4 or 5 or 7 or 9 && trimmed[0] == '#') return ParseHexColor(trimmed);
            throw new FormatException("Token is not valid.");
        }

        static int ParseHexChar(char c)
        {
            if (c >= '0' && c <= '9') return c - '0';
            if (c >= 'a' && c <= 'f') return c - 'a' + 10;
            if (c >= 'A' && c <= 'F') return c - 'A' + 10;
            throw new FormatException("Token is not valid.");
        }

        static Color ParseHexColor(string trimmedColor)
        {
            int a = 255, r, g, b;
            if (trimmedColor.Length > 7)
            {
                a = ParseHexChar(trimmedColor[1]) * 16 + ParseHexChar(trimmedColor[2]);
                r = ParseHexChar(trimmedColor[3]) * 16 + ParseHexChar(trimmedColor[4]);
                g = ParseHexChar(trimmedColor[5]) * 16 + ParseHexChar(trimmedColor[6]);
                b = ParseHexChar(trimmedColor[7]) * 16 + ParseHexChar(trimmedColor[8]);
            }
            else if (trimmedColor.Length > 5)
            {
                r = ParseHexChar(trimmedColor[1]) * 16 + ParseHexChar(trimmedColor[2]);
                g = ParseHexChar(trimmedColor[3]) * 16 + ParseHexChar(trimmedColor[4]);
                b = ParseHexChar(trimmedColor[5]) * 16 + ParseHexChar(trimmedColor[6]);
            }
            else if (trimmedColor.Length > 4)
            {
                a = ParseHexChar(trimmedColor[1]); a += a * 16;
                r = ParseHexChar(trimmedColor[2]); r += r * 16;
                g = ParseHexChar(trimmedColor[3]); g += g * 16;
                b = ParseHexChar(trimmedColor[4]); b += b * 16;
            }
            else
            {
                r = ParseHexChar(trimmedColor[1]); r += r * 16;
                g = ParseHexChar(trimmedColor[2]); g += g * 16;
                b = ParseHexChar(trimmedColor[3]); b += b * 16;
            }
            return Color.FromArgb((byte)a, (byte)r, (byte)g, (byte)b);
        }
    }

    [BoxModel.WpfShim]
    public static class Colors
    {
        public static Color Transparent => Color.FromArgb(0, 255, 255, 255);
        public static Color Black => Color.FromRgb(0, 0, 0);
        public static Color White => Color.FromRgb(255, 255, 255);
        public static Color Red => Color.FromRgb(255, 0, 0);
        public static Color Green => Color.FromRgb(0, 128, 0);
        public static Color Lime => Color.FromRgb(0, 255, 0);
        public static Color Blue => Color.FromRgb(0, 0, 255);
        public static Color Yellow => Color.FromRgb(255, 255, 0);
        public static Color Orange => Color.FromRgb(255, 165, 0);
        public static Color Gray => Color.FromRgb(128, 128, 128);
        public static Color DarkGray => Color.FromRgb(169, 169, 169);
        public static Color LightGray => Color.FromRgb(211, 211, 211);
    }

    [BoxModel.WpfShim]
    public abstract class Brush : Freezable
    {
        public double Opacity { get; set; } = 1;
        public Transform Transform { get; set; }
    }

    [BoxModel.WpfShim]
    public sealed class SolidColorBrush : Brush
    {
        Color _color;
        string _colorKey;
        public SolidColorBrush() { }
        public SolidColorBrush(Color color) { _color = color; }
        /// <summary>A brush whose Color is a DynamicResource: it takes the
        /// key's color in force each time it is read, as WPF's resource
        /// reference keeps the property on the key's value
        /// (ResourceReferenceExpression.cs, dotnet/wpf, MIT), until a color
        /// is set over it (BoxModel.StockLooks).</summary>
        internal SolidColorBrush(string colorKey) { _colorKey = colorKey; }
        public Color Color
        {
            get => _colorKey != null && System.Windows.Application.Current?.TryFindResource(_colorKey) is Color c ? c : _color;
            set { _color = value; _colorKey = null; }
        }
        public new SolidColorBrush Clone() => (SolidColorBrush)base.Clone();
    }

    [BoxModel.WpfShim]
    public static class Brushes
    {
        public static SolidColorBrush Transparent => new(Colors.Transparent);
        public static SolidColorBrush Black => new(Colors.Black);
        public static SolidColorBrush White => new(Colors.White);
        public static SolidColorBrush Red => new(Colors.Red);
        public static SolidColorBrush Gray => new(Colors.Gray);
    }

    /// <summary>WPF's GeneralTransform (PresentationCore/System/Windows/
    /// Media/GeneralTransform.cs 19, dotnet/wpf at 3cff265, MIT) as far as
    /// the lines use it: a point's place (Transform, 40-50, which throws
    /// with WPF's words, Strings.resx 787-788, when TryTransform cannot
    /// place it), the bounds a rectangle takes (58) and
    /// the inverse (64). Visual.TransformToVisual is the only maker of one
    /// the lines call, and on the box it makes none.</summary>
    [BoxModel.WpfShim]
    public abstract class GeneralTransform : Freezable
    {
        public abstract bool TryTransform(Point inPoint, out Point result);

        public Point Transform(Point point)
        {
            if (!TryTransform(point, out var transformedPoint))
                throw new InvalidOperationException("The transform is not defined for the point.");
            return transformedPoint;
        }

        public abstract Rect TransformBounds(Rect rect);
        public abstract GeneralTransform Inverse { get; }
    }

    [BoxModel.WpfShim]
    public abstract class Transform : Freezable
    {
        public static Transform Identity => new MatrixTransform();
    }

    [BoxModel.WpfShim]
    public sealed class MatrixTransform : Transform
    {
        public MatrixTransform() { }
        public MatrixTransform(Matrix matrix) { Matrix = matrix; }
        public MatrixTransform(double m11, double m12, double m21, double m22, double offsetX, double offsetY)
        {
            Matrix = new Matrix(m11, m12, m21, m22, offsetX, offsetY);
        }
        public Matrix Matrix { get; set; } = Matrix.Identity;
    }

    [BoxModel.WpfShim]
    public sealed class TranslateTransform : Transform
    {
        public TranslateTransform() { }
        public TranslateTransform(double x, double y) { X = x; Y = y; }
        public double X { get; set; }
        public double Y { get; set; }
    }

    [BoxModel.WpfShim]
    public sealed class ScaleTransform : Transform
    {
        public ScaleTransform() { }
        public ScaleTransform(double x, double y) { ScaleX = x; ScaleY = y; }
        public ScaleTransform(double x, double y, double cx, double cy) { ScaleX = x; ScaleY = y; CenterX = cx; CenterY = cy; }
        public double ScaleX { get; set; } = 1;
        public double ScaleY { get; set; } = 1;
        public double CenterX { get; set; }
        public double CenterY { get; set; }
    }

    [BoxModel.WpfShim]
    public sealed class RotateTransform : Transform
    {
        public RotateTransform() { }
        public RotateTransform(double angle) { Angle = angle; }
        public RotateTransform(double angle, double cx, double cy) { Angle = angle; CenterX = cx; CenterY = cy; }
        public double Angle { get; set; }
        public double CenterX { get; set; }
        public double CenterY { get; set; }
    }

    [BoxModel.WpfShim]
    public abstract class ImageSource : Freezable
    {
        public virtual double Width => 0;
        public virtual double Height => 0;

        // A picture's metadata (ImageSource.cs 55). On the box a GIF's
        // frames carry what FlydigiScreenPictures reads (BitmapFrame), and
        // any other picture carries none.
        public virtual ImageMetadata Metadata => null;
    }

    /// <summary>A picture's metadata (ImageMetadata.cs 14).</summary>
    [BoxModel.WpfShim]
    public abstract class ImageMetadata : Freezable { }

    [BoxModel.WpfShim]
    public sealed class FontFamily
    {
        public FontFamily() { }
        public FontFamily(string familyName) { Source = familyName; }
        public FontFamily(Uri baseUri, string familyName) { BaseUri = baseUri; Source = familyName; }
        public Uri BaseUri { get; }
        public string Source { get; }
        public override string ToString() => Source;
    }

    [BoxModel.WpfShim]
    public sealed class Typeface
    {
        public Typeface(string typefaceName) { FontFamily = new FontFamily(typefaceName); }
        public Typeface(FontFamily fontFamily, FontStyle style, FontWeight weight, FontStretch stretch)
        {
            FontFamily = fontFamily; Style = style; Weight = weight; Stretch = stretch;
        }
        public FontFamily FontFamily { get; }
        public FontStyle Style { get; }
        public FontWeight Weight { get; }
        public FontStretch Stretch { get; }
    }

    [BoxModel.WpfShim]
    public sealed class NumberSubstitution { }

    /// <summary>A text laid out in lines as WPF lays it out, over the fonts
    /// the box has: BoxModel.BoxText says how it compares with WPF. The
    /// checks on the arguments and on MaxTextWidth and MaxTextHeight are
    /// WPF's (FormattedText.cs 199-208, 1245-1310), and a change to the
    /// layout's inputs drops the lengths, as InvalidateMetrics does.</summary>
    [BoxModel.WpfShim]
    public sealed class FormattedText
    {
        public FormattedText(string textToFormat, CultureInfo culture, FlowDirection flowDirection, Typeface typeface,
            double emSize, Brush foreground, double pixelsPerDip)
        {
            ArgumentNullException.ThrowIfNull(textToFormat);
            ArgumentNullException.ThrowIfNull(typeface);
            ArgumentOutOfRangeException.ThrowIfNegativeOrZero(emSize);
            Text = textToFormat; Typeface = typeface; EmSize = emSize; Foreground = foreground;
            _weight = typeface.Weight;
            _culture = culture;
        }
        public FormattedText(string textToFormat, CultureInfo culture, FlowDirection flowDirection, Typeface typeface,
            double emSize, Brush foreground, NumberSubstitution numberSubstitution, double pixelsPerDip)
            : this(textToFormat, culture, flowDirection, typeface, emSize, foreground, pixelsPerDip) { }
        public string Text { get; }
        public Typeface Typeface { get; }
        public double EmSize { get; }
        public Brush Foreground { get; private set; }

        readonly CultureInfo _culture;
        FontWeight _weight;
        double _maxTextWidth, _maxTextHeight = double.MaxValue, _minWidth = double.MinValue;
        TextAlignment _alignment;
        TextTrimming _trimming = TextTrimming.WordEllipsis;
        BoxModel.BoxText.Layout _layout;

        BoxModel.BoxText.Request Request => new()
        {
            Text = Text, Culture = _culture, Family = Typeface.FontFamily, Weight = _weight, EmSize = EmSize,
            MaxWidth = _maxTextWidth, MaxHeight = _maxTextHeight, Alignment = _alignment, Trimming = _trimming,
            Foreground = Foreground,
        };

        /// <summary>The lines as they stand now. DrawText keeps this object,
        /// which nothing changes once it is made.</summary>
        internal BoxModel.BoxText.Layout Layout => _layout ??= BoxModel.BoxText.Lay(Request);

        void Invalidate() { _layout = null; _minWidth = double.MinValue; }

        public double Width => Layout.Width;
        public double WidthIncludingTrailingWhitespace => Layout.WidthWithSpaces;
        public double Height => Layout.Height;
        public double Baseline => Layout.Baseline;
        public double Extent => Layout.Height;
        public double MinWidth => _minWidth != double.MinValue ? _minWidth : (_minWidth = BoxModel.BoxText.MinWidth(Request));
        public TextTrimming Trimming { get => _trimming; set { _trimming = value; Invalidate(); } }
        public double MaxTextWidth
        {
            get => _maxTextWidth;
            set { ArgumentOutOfRangeException.ThrowIfNegative(value); _maxTextWidth = value; Invalidate(); }
        }
        public double MaxTextHeight
        {
            get => _maxTextHeight;
            set
            {
                if (value <= 0 || double.IsNaN(value)) throw new ArgumentOutOfRangeException(nameof(value));
                _maxTextHeight = value;
                Invalidate();
            }
        }
        public TextAlignment TextAlignment { get => _alignment; set { _alignment = value; Invalidate(); } }
        public void SetFontWeight(FontWeight weight) { _weight = weight; Invalidate(); }
        public void SetForegroundBrush(Brush brush) { Foreground = brush; Invalidate(); }

        /// <summary>The text's outline (BoxTextOutline.cs).</summary>
        public Geometry BuildGeometry(Point origin) => BoxModel.BoxText.OutlineOf(Layout, origin);
    }

    [BoxModel.WpfShim]
    public enum PenLineCap { Flat, Square, Round, Triangle }

    [BoxModel.WpfShim]
    public enum PenLineJoin { Miter, Bevel, Round }

    [BoxModel.WpfShim]
    public sealed class DashStyle : Freezable
    {
        public DashStyle() { }
        public DashStyle(IEnumerable<double> dashes, double offset) { Dashes = new DoubleCollection(dashes); Offset = offset; }
        public DoubleCollection Dashes { get; set; } = new();
        public double Offset { get; set; }
    }

    [BoxModel.WpfShim]
    public static class DashStyles
    {
        public static DashStyle Solid => new();
        public static DashStyle Dash => new(new double[] { 2, 2 }, 1);
        public static DashStyle Dot => new(new double[] { 0, 2 }, 0);
    }

    [BoxModel.WpfShim]
    public sealed class DoubleCollection : List<double>
    {
        public DoubleCollection() { }
        public DoubleCollection(IEnumerable<double> items) : base(items) { }
    }

    [BoxModel.WpfShim]
    public sealed class Pen : Freezable
    {
        public Pen() { }
        public Pen(Brush brush, double thickness) { Brush = brush; Thickness = thickness; }
        public Brush Brush { get; set; }
        public double Thickness { get; set; }
        public DashStyle DashStyle { get; set; }
        public PenLineCap StartLineCap { get; set; }
        public PenLineCap EndLineCap { get; set; }
        public PenLineCap DashCap { get; set; }
        public PenLineJoin LineJoin { get; set; }
        public double MiterLimit { get; set; } = 10;
    }

    /// <summary>A drawing surface that records what is drawn on it, for
    /// RenderTargetBitmap to draw (BoxModel.BoxPictures).</summary>
    [BoxModel.WpfShim]
    public abstract class DrawingContext : IDisposable
    {
        internal readonly List<BoxModel.BoxPictures.Step> Steps = new();
        internal Action<List<BoxModel.BoxPictures.Step>> Closed;
        bool _closed;
        void Add(BoxModel.BoxPictures.Step step)
        {
            if (!_closed) Steps.Add(step);
        }
        public void DrawRectangle(Brush brush, Pen pen, Rect rectangle) =>
            Add(new BoxModel.BoxPictures.ShapeStep { Fill = brush, Pen = pen, Rect = rectangle });
        public void DrawRoundedRectangle(Brush brush, Pen pen, Rect rectangle, double radiusX, double radiusY) =>
            Add(new BoxModel.BoxPictures.ShapeStep { Fill = brush, Pen = pen, Rect = rectangle, RadiusX = radiusX, RadiusY = radiusY });
        public void DrawEllipse(Brush brush, Pen pen, Point center, double radiusX, double radiusY) =>
            Add(new BoxModel.BoxPictures.ShapeStep
            {
                Ellipse = true, Fill = brush, Pen = pen, Rect = new Rect(center.X - radiusX, center.Y - radiusY, radiusX * 2, radiusY * 2),
            });
        public void DrawLine(Pen pen, Point point0, Point point1) => Add(new BoxModel.BoxPictures.LineStep { Pen = pen, From = point0, To = point1 });
        public void DrawGeometry(Brush brush, Pen pen, Geometry geometry)
        {
            if (geometry != null) Add(new BoxModel.BoxPictures.GeometryStep { Fill = brush, Pen = pen, Shape = geometry });
        }
        public void DrawImage(ImageSource imageSource, Rect rectangle) => Add(new BoxModel.BoxPictures.ImageStep { Image = imageSource, Rect = rectangle });
        public void DrawText(FormattedText formattedText, Point origin)
        {
            ArgumentNullException.ThrowIfNull(formattedText);
            Add(new BoxModel.BoxPictures.TextStep { Layout = formattedText.Layout, At = origin });
        }
        public void PushTransform(Transform transform) => Add(new BoxModel.BoxPictures.PushStep { Transform = transform });
        public void PushClip(Geometry clipGeometry) => Add(new BoxModel.BoxPictures.PushStep { Clip = clipGeometry });
        public void PushOpacity(double opacity) => Add(new BoxModel.BoxPictures.PushStep { Opacity = opacity });
        public void PushOpacityMask(Brush opacityMask) => Add(new BoxModel.BoxPictures.PushStep { Mask = opacityMask });
        public void Pop() => Add(new BoxModel.BoxPictures.PopStep());
        public void Close()
        {
            if (_closed) return;
            _closed = true;
            Closed?.Invoke(Steps);
        }
        public void Dispose() => Close();
    }

    [BoxModel.WpfShim]
    sealed class RecordingContext : DrawingContext { }

    /// <summary>A visual whose drawing is what its last RenderOpen recorded,
    /// once that closed, as WPF's replaces a visual's content on
    /// Close.</summary>
    [BoxModel.WpfShim]
    public class DrawingVisual : ContainerVisual
    {
        internal List<BoxModel.BoxPictures.Step> Steps;
        public DrawingContext RenderOpen() => new RecordingContext { Closed = steps => Steps = steps };
        public Effects.Effect Effect { get; set; }
        public Transform Transform { get; set; }
    }

    [BoxModel.WpfShim]
    public readonly struct PixelFormat : IEquatable<PixelFormat>
    {
        internal PixelFormat(string name, int bits) { Name = name; BitsPerPixel = bits; }
        internal string Name { get; }
        public int BitsPerPixel { get; }
        public bool Equals(PixelFormat other) => Name == other.Name;
        public override bool Equals(object obj) => obj is PixelFormat p && Equals(p);
        public override int GetHashCode() => Name?.GetHashCode() ?? 0;
        public static bool operator ==(PixelFormat a, PixelFormat b) => a.Equals(b);
        public static bool operator !=(PixelFormat a, PixelFormat b) => !a.Equals(b);
        public override string ToString() => Name;
    }

    [BoxModel.WpfShim]
    public static class PixelFormats
    {
        public static PixelFormat Default => new("Default", 0);
        public static PixelFormat Pbgra32 => new("Pbgra32", 32);
        public static PixelFormat Bgra32 => new("Bgra32", 32);
        public static PixelFormat Bgr32 => new("Bgr32", 32);
        public static PixelFormat Bgr24 => new("Bgr24", 24);
        public static PixelFormat Rgb24 => new("Rgb24", 24);
        public static PixelFormat Gray8 => new("Gray8", 8);
        public static PixelFormat Gray16 => new("Gray16", 16);
        public static PixelFormat Indexed8 => new("Indexed8", 8);
        public static PixelFormat BlackWhite => new("BlackWhite", 1);
    }

    [BoxModel.WpfShim]
    public abstract class Geometry : Freezable
    {
        public static Geometry Parse(string source) => new PathGeometry { Data = source };
        public static Geometry Empty => new PathGeometry();
        public Transform Transform { get; set; }
        public virtual Rect Bounds => BoxModel.BoxGeometry.BoundsOf(this);
        public Rect GetRenderBounds(Pen pen) => BoxModel.BoxGeometry.RenderBoundsOf(this, pen);
        public PathGeometry GetWidenedPathGeometry(Pen pen) => BoxModel.BoxGeometry.WidenedOf(this, pen);
    }

    [BoxModel.WpfShim]
    public sealed class EllipseGeometry : Geometry
    {
        public EllipseGeometry() { }
        public EllipseGeometry(Point center, double radiusX, double radiusY)
        {
            Center = center; RadiusX = radiusX; RadiusY = radiusY;
        }
        public EllipseGeometry(Rect rect) { Center = new Point(rect.X + rect.Width / 2, rect.Y + rect.Height / 2); RadiusX = rect.Width / 2; RadiusY = rect.Height / 2; }
        public Point Center { get; set; }
        public double RadiusX { get; set; }
        public double RadiusY { get; set; }
    }

    [BoxModel.WpfShim]
    public sealed class RectangleGeometry : Geometry
    {
        public RectangleGeometry() { }
        public RectangleGeometry(Rect rect) { Rect = rect; }
        public RectangleGeometry(Rect rect, double radiusX, double radiusY) { Rect = rect; RadiusX = radiusX; RadiusY = radiusY; }
        public Rect Rect { get; set; }
        public double RadiusX { get; set; }
        public double RadiusY { get; set; }
    }

    [BoxModel.WpfShim]
    public sealed class LineGeometry : Geometry
    {
        public LineGeometry() { }
        public LineGeometry(Point startPoint, Point endPoint) { StartPoint = startPoint; EndPoint = endPoint; }
        public Point StartPoint { get; set; }
        public Point EndPoint { get; set; }
    }

    [BoxModel.WpfShim]
    public sealed class PathGeometry : Geometry
    {
        public PathGeometry() { }
        public PathGeometry(IEnumerable<PathFigure> figures) { Figures.AddRange(figures); }
        public string Data { get; set; }
        public FillRule FillRule { get; set; }
        public List<PathFigure> Figures { get; } = new();
    }

    /// <summary>WPF's StreamGeometry, for PadForge's code that builds a path
    /// in code (MouseFamilyPreview.ArcOf). The box draws no geometry, so the
    /// context records nothing, and a page that draws the path works it out
    /// from what the code reads.</summary>
    [BoxModel.WpfShim]
    public sealed class StreamGeometry : Geometry
    {
        public StreamGeometryContext Open() => new StreamGeometryContext();
    }

    [BoxModel.WpfShim]
    public sealed class StreamGeometryContext : IDisposable
    {
        public void BeginFigure(Point startPoint, bool isFilled, bool isClosed) { }
        public void LineTo(Point point, bool isStroked, bool isSmoothJoin) { }
        public void ArcTo(Point point, Size size, double rotationAngle, bool isLargeArc, SweepDirection sweepDirection,
            bool isStroked, bool isSmoothJoin) { }
        public void Close() { }
        public void Dispose() { }
    }

    /// <summary>WPF's SweepDirection (PresentationCore, Counterclockwise 0 and
    /// Clockwise 1).</summary>
    [BoxModel.WpfShim]
    public enum SweepDirection { Counterclockwise, Clockwise }

    [BoxModel.WpfShim]
    public sealed class GeometryGroup : Geometry
    {
        public FillRule FillRule { get; set; }
        public List<Geometry> Children { get; } = new();
    }

    [BoxModel.WpfShim]
    public enum FillRule { EvenOdd, Nonzero }

    [BoxModel.WpfShim]
    public sealed class PathFigure
    {
        public Point StartPoint { get; set; }
        public bool IsClosed { get; set; }
        public bool IsFilled { get; set; }
        public List<PathSegment> Segments { get; } = new();
    }

    [BoxModel.WpfShim]
    public abstract class PathSegment { }

    [BoxModel.WpfShim]
    public sealed class LineSegment : PathSegment
    {
        public LineSegment() { }
        public LineSegment(Point point, bool isStroked) { Point = point; IsStroked = isStroked; }
        public Point Point { get; set; }
        public bool IsStroked { get; set; }
    }

    [BoxModel.WpfShim]
    public sealed class PointCollection : List<Point>
    {
        public PointCollection() { }
        public PointCollection(IEnumerable<Point> points) : base(points) { }
    }
}

namespace System.Windows.Media.Imaging
{
    [BoxModel.WpfShim]
    public sealed class BitmapPalette { }

    /// <summary>Holds its size, format and pixels. A frame of a file and a
    /// picture made from another fill their pixels the first time they are
    /// read (PixelsNow), as WPF decodes and converts when the pixels are
    /// copied.</summary>
    [BoxModel.WpfShim]
    public class BitmapSource : ImageSource
    {
        protected BitmapSource() { }
        public int PixelWidth { get; protected set; }
        public int PixelHeight { get; protected set; }
        public double DpiX { get; protected set; } = 96;
        public double DpiY { get; protected set; } = 96;
        public PixelFormat Format { get; protected set; }
        public virtual BitmapPalette Palette => null;
        /// <summary>Volatile, so a thread that finds the pixels another
        /// one filled finds their Stride too.</summary>
        internal volatile byte[] Pixels;
        internal int Stride;
        /// <summary>Fills Stride and Pixels the first time they are read. One
        /// that throws stays, so the next read throws again, as a WPF
        /// picture that does not decode does.</summary>
        internal Action<BitmapSource> Pending;
        internal byte[] PixelsNow
        {
            get
            {
                if (Pixels == null && Pending != null)
                {
                    lock (this)
                    {
                        if (Pixels == null && Pending is { } fill)
                        {
                            fill(this);
                            Pending = null;
                        }
                    }
                }
                return Pixels;
            }
        }
        public override double Width => PixelWidth * 96 / DpiX;
        public override double Height => PixelHeight * 96 / DpiY;

        public static BitmapSource Create(int pixelWidth, int pixelHeight, double dpiX, double dpiY, PixelFormat pixelFormat,
            BitmapPalette palette, Array pixels, int stride)
        {
            var b = new BitmapSource
            {
                PixelWidth = pixelWidth, PixelHeight = pixelHeight, DpiX = dpiX, DpiY = dpiY, Format = pixelFormat, Stride = stride,
            };
            b.Pixels = BoxModel.BoxPictures.BytesOf(pixels);
            return b;
        }

        public void CopyPixels(Array pixels, int stride, int offset) =>
            BoxModel.BoxPictures.CopyOut(this, Int32Rect.Empty, pixels, stride, offset);

        public void CopyPixels(Int32Rect sourceRect, Array pixels, int stride, int offset) =>
            BoxModel.BoxPictures.CopyOut(this, sourceRect, pixels, stride, offset);
    }

    /// <summary>A picture drawn from visuals: each Render draws over what it
    /// holds, as WPF's does (BoxModel.BoxPictures.Render). WPF takes
    /// Pbgra32 alone, and Default for it.</summary>
    [BoxModel.WpfShim]
    public sealed class RenderTargetBitmap : BitmapSource
    {
        public RenderTargetBitmap(int pixelWidth, int pixelHeight, double dpiX, double dpiY, PixelFormat pixelFormat)
        {
            if (pixelFormat.Equals(PixelFormats.Default)) pixelFormat = PixelFormats.Pbgra32;
            PixelWidth = pixelWidth; PixelHeight = pixelHeight; DpiX = dpiX; DpiY = dpiY; Format = pixelFormat;
            Stride = pixelWidth * Math.Max(1, pixelFormat.BitsPerPixel / 8);
            Pixels = new byte[Stride * pixelHeight];
        }
        public void Render(Visual visual)
        {
            if (Format.Equals(PixelFormats.Pbgra32)) BoxModel.BoxPictures.Render(this, visual);
        }
        public void Clear() => Array.Clear(Pixels);
    }
}

namespace System.Windows.Media.Media3D
{
    [BoxModel.WpfShim]
    public class Viewport3D : FrameworkElement
    {
        public List<Visual3D> Children { get; } = new();
    }

    [BoxModel.WpfShim]
    public abstract class Visual3D : DependencyObject { }

    [BoxModel.WpfShim]
    public class ModelVisual3D : Visual3D
    {
        public List<Visual3D> Children { get; } = new();
    }
}

namespace System.Windows.Data
{
    /// <summary>CollectionViewSource.cs 665-667 and 804-813 with ViewManager.cs
    /// 493-572 (dotnet/wpf): every caller asking for a collection's default
    /// view gets the same view, kept by the thread's binding engine
    /// (DataBindEngine.cs 164-174, one per thread), so a filter one caller
    /// sets is the filter every caller sees. A list's view is a
    /// ListCollectionView. A source that is not a collection has none.
    /// WPF also makes views of IListSource, ICollectionViewFactory and plain
    /// enumerables. None of PadForge's calls on the box passes one, so the box
    /// refuses them.</summary>
    [BoxModel.WpfShim]
    public static class CollectionViewSource
    {
        [ThreadStatic]
        private static System.Runtime.CompilerServices.ConditionalWeakTable<object, System.ComponentModel.ICollectionView> t_views;

        public static System.ComponentModel.ICollectionView GetDefaultView(object source)
        {
            if (source is not IEnumerable) return null;
            var views = t_views ??= new();
            if (views.TryGetValue(source, out var view)) return view;
            if (source is not IList list)
                throw new NotSupportedException("The box makes default views of lists only, not of " + source.GetType().FullName + ".");
            view = new ListCollectionView(list);
            views.Add(source, view);
            return view;
        }
    }

    /// <summary>PropertyGroupDescription (PresentationFramework/System/
    /// Windows/Data/PropertyGroupDescription.cs, dotnet/wpf, MIT): an item's
    /// group is named by one of its properties.</summary>
    [BoxModel.WpfShim]
    public class PropertyGroupDescription : System.ComponentModel.GroupDescription
    {
        static readonly System.Collections.Concurrent.ConcurrentDictionary<(Type, string), System.Reflection.PropertyInfo> s_properties = new();

        public PropertyGroupDescription() { }
        public PropertyGroupDescription(string propertyName) { PropertyName = propertyName; }
        public string PropertyName { get; set; }
        /// <summary>How two names that are strings compare: Ordinal unless
        /// set (268).</summary>
        public StringComparison StringComparison { get; set; } = StringComparison.Ordinal;

        /// <summary>GroupNameFromItem (187-220): the item's property of that
        /// name, or the item itself when no name is set. The box reads one
        /// public property by name, where WPF walks a property path, and has
        /// no converter: PadForge's group descriptions name one property each
        /// and set none. A property the item does not have names the group
        /// null.</summary>
        public override object GroupNameFromItem(object item, int level, CultureInfo culture)
        {
            if (string.IsNullOrEmpty(PropertyName)) return item;
            if (item == null) return null;
            var p = s_properties.GetOrAdd((item.GetType(), PropertyName),
                k => k.Item1.GetProperty(k.Item2, System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.Instance));
            return p?.GetValue(item);
        }

        /// <summary>NamesMatch (225-238): two strings by StringComparison,
        /// anything else by Equals.</summary>
        public override bool NamesMatch(object groupName, object itemName)
        {
            if (groupName is string s1 && itemName is string s2) return string.Equals(s1, s2, StringComparison);
            return Equals(groupName, itemName);
        }
    }

    [BoxModel.WpfShim]
    public interface IValueConverter
    {
        object Convert(object value, Type targetType, object parameter, CultureInfo culture);
        object ConvertBack(object value, Type targetType, object parameter, CultureInfo culture);
    }

    /// <summary>A view over a list: ListCollectionView with CollectionView
    /// (PresentationFramework/System/Windows/Data, dotnet/wpf, MIT), for the
    /// views PadForge makes on the box. Line numbers are
    /// ListCollectionView.cs's unless a file is named.
    ///
    /// <para>As in WPF, a view with a filter or a custom sort shows a list of
    /// its own: the source's items that pass the filter, in the source's
    /// order, then sorted (UsesLocalArray, 2277-2280, and PrepareLocalArray,
    /// 2536-2591). A view with neither shows the source itself (2549-2553).
    /// A view with a group description shows its items in groups, one for
    /// each name the description gives, made in the order of the items
    /// (PrepareGroups, 2920-2978). Setting the filter or the sort, changing
    /// the group descriptions and Refresh make the view again and raise
    /// Reset (CollectionView.cs 209-224 and 1258-1268, and 92-170 and
    /// 2995-3003 here). The view hears the source's changes
    /// (CollectionView.cs 94-106). It belongs to the thread that made it,
    /// as a DispatcherObject (CollectionView.cs 30), and refuses a change
    /// of the source on another thread, since PadForge gives its lists no
    /// cross-thread access (CollectionView.cs 1158-1166).</para>
    ///
    /// <para>One difference. WPF follows each change of the source item by
    /// item (ProcessCollectionChanged, 1654 on). The box makes the view
    /// again from the source and raises Reset when it came out different,
    /// and a view no one listens to is made again when it is next read. The
    /// two show the same once a view's owner has refreshed it after its rows
    /// changed: PadForge's views do not filter live, their owners refresh
    /// them (DevicesViewModel.SyncViews), and the box reads them after the
    /// owner's turn.</para>
    ///
    /// <para>Not ported: sort descriptions, live shaping, more than one
    /// level of groups, currency, adding and editing through the view, and
    /// DeferRefresh's wait. PadForge's files on the box use none of them.
    /// A view asked for sort descriptions or a second level refuses.</para></summary>
    [BoxModel.WpfShim]
    public class ListCollectionView : System.Windows.Threading.DispatcherObject, System.ComponentModel.ICollectionView
    {
        readonly IList _source;
        Predicate<object> _filter;
        IComparer _customSort;
        /// <summary>The items the view shows when it does not group: the
        /// source, or the view's own list (InternalList).</summary>
        IList _internal;
        readonly System.Collections.ObjectModel.ObservableCollection<object> _groupsRW = new();
        readonly System.Collections.ObjectModel.ReadOnlyObservableCollection<object> _groupsRO;
        /// <summary>The source changed while no one listened: the view is
        /// made again when it is next read.</summary>
        bool _stale;

        public ListCollectionView(IList list)
        {
            _source = list ?? throw new ArgumentNullException(nameof(list));
            _internal = list;
            _groupsRO = new System.Collections.ObjectModel.ReadOnlyObservableCollection<object>(_groupsRW);
            GroupDescriptions.CollectionChanged += (_, _) => Refresh();
            if (list is System.Collections.Specialized.INotifyCollectionChanged incc)
                incc.CollectionChanged += OnSourceChanged;
        }

        public IEnumerable SourceCollection => _source;
        public System.Collections.ObjectModel.ObservableCollection<System.ComponentModel.GroupDescription> GroupDescriptions { get; } = new();
        public System.ComponentModel.SortDescriptionCollection SortDescriptions { get; } = new();
        public Predicate<object> Filter
        {
            get => _filter;
            set { _filter = value; Refresh(); }
        }
        public IComparer CustomSort
        {
            get => _customSort;
            set { _customSort = value; Refresh(); }
        }
        public bool IsLiveSorting { get; set; }
        public bool IsLiveFiltering { get; set; }
        public bool IsLiveGrouping { get; set; }
        public event System.Collections.Specialized.NotifyCollectionChangedEventHandler CollectionChanged;

        bool UsesLocalArray => _customSort != null || _filter != null;
        bool IsGrouping => GroupDescriptions.Count > 0;

        /// <summary>RefreshOverride (92-170): the view made again, and Reset.</summary>
        public void Refresh()
        {
            Make(out var list, out var groups);
            Take(list, groups);
            CollectionChanged?.Invoke(this, new System.Collections.Specialized.NotifyCollectionChangedEventArgs(
                System.Collections.Specialized.NotifyCollectionChangedAction.Reset));
        }

        public IDisposable DeferRefresh() => new Nothing();

        /// <summary>Count (494-502): the items the view shows, each group's
        /// counted while it groups.</summary>
        public int Count
        {
            get
            {
                Fresh();
                if (!IsGrouping) return _internal.Count;
                int n = 0;
                foreach (System.Windows.Data.CollectionViewGroup g in _groupsRW) n += g.ItemCount;
                return n;
            }
        }

        /// <summary>Groups (252-255): the groups while the view groups, else
        /// null.</summary>
        public System.Collections.ObjectModel.ReadOnlyObservableCollection<object> Groups
        {
            get
            {
                Fresh();
                return IsGrouping ? _groupsRO : null;
            }
        }

        /// <summary>InternalGetEnumerator (2262-2272): the items, group by
        /// group while the view groups.</summary>
        public IEnumerator GetEnumerator()
        {
            Fresh();
            return IsGrouping ? Leaves().GetEnumerator() : _internal.GetEnumerator();
        }

        IEnumerable<object> Leaves()
        {
            foreach (System.Windows.Data.CollectionViewGroup g in _groupsRW)
                foreach (var o in g.Items) yield return o;
        }

        void OnSourceChanged(object sender, System.Collections.Specialized.NotifyCollectionChangedEventArgs e)
        {
            if (!CheckAccess())
                throw new NotSupportedException("This type of CollectionView does not support changes to its SourceCollection from a thread different from the Dispatcher thread.");
            if (!UsesLocalArray && !IsGrouping)
            {
                // The view is the source (2549-2553), so the source's change
                // is the view's.
                CollectionChanged?.Invoke(this, e);
                return;
            }
            if (CollectionChanged == null)
            {
                _stale = true;
                return;
            }
            Make(out var list, out var groups);
            _stale = false;
            if (Same(list, groups)) return;
            Take(list, groups);
            CollectionChanged.Invoke(this, new System.Collections.Specialized.NotifyCollectionChangedEventArgs(
                System.Collections.Specialized.NotifyCollectionChangedAction.Reset));
        }

        void Fresh()
        {
            if (!_stale) return;
            _stale = false;
            Make(out var list, out var groups);
            if (!Same(list, groups)) Take(list, groups);
        }

        /// <summary>PrepareLocalArray (2536-2591) with PrepareGroups
        /// (2920-2978): the items the view shows, and its groups while it
        /// groups.</summary>
        void Make(out IList list, out List<System.Windows.Data.CollectionViewGroup> groups)
        {
            if (SortDescriptions.Count > 0)
                throw new NotSupportedException("The box's list view sorts by CustomSort only.");
            if (GroupDescriptions.Count > 1)
                throw new NotSupportedException("The box's list view groups at one level only.");
            if (!UsesLocalArray) list = _source;
            else
            {
                var local = new ArrayList(_source.Count);
                for (int k = 0, n = _source.Count; k < n; ++k)
                {
                    object item = _source[k];
                    if (_filter == null || _filter(item)) local.Add(item);
                }
                if (_customSort != null) local.Sort(_customSort);
                list = local;
            }
            groups = IsGrouping ? MakeGroups(list, GroupDescriptions[0]) : null;
        }

        /// <summary>The groups of the items, by AddToSubgroups and
        /// AddToSubgroup (MS/Internal/Data/CollectionViewGroupRoot.cs 475-570)
        /// as they load: an item joins the group its name matches, else a new
        /// one, and an item whose name is a collection joins one group for
        /// each name in it. Each group holds its items in the view's order.</summary>
        static List<System.Windows.Data.CollectionViewGroup> MakeGroups(IList list, System.ComponentModel.GroupDescription by)
        {
            var groups = new List<System.Windows.Data.CollectionViewGroup>();
            foreach (var item in list)
            {
                object name = by.GroupNameFromItem(item, 0, null);
                if (name is ICollection names)
                    foreach (var one in names) AddTo(groups, by, one, item);
                else
                    AddTo(groups, by, name, item);
            }
            return groups;
        }

        /// <summary>A new group goes before the first group the description's
        /// CustomSort puts after it, else last (CollectionViewGroupInternal.cs
        /// 172-183 and 383-424, with the comparer PrepareComparer makes,
        /// 2424-2429).</summary>
        static void AddTo(List<System.Windows.Data.CollectionViewGroup> groups, System.ComponentModel.GroupDescription by, object name, object item)
        {
            foreach (Group g in groups)
                if (by.NamesMatch(g.Name, name))
                {
                    g.Add(item);
                    return;
                }
            var made = new Group(name);
            int at = groups.Count;
            if (by.CustomSort != null)
                for (at = 0; at < groups.Count; ++at)
                    if (by.CustomSort.Compare(made, groups[at]) < 0) break;
            groups.Insert(at, made);
            made.Add(item);
        }

        /// <summary>Whether the view made again shows what the view shows:
        /// the same groups by name with the same items, or the same items.</summary>
        bool Same(IList list, List<System.Windows.Data.CollectionViewGroup> groups)
        {
            if (groups != null)
            {
                if (groups.Count != _groupsRW.Count) return false;
                for (int i = 0; i < groups.Count; i++)
                {
                    var now = (System.Windows.Data.CollectionViewGroup)_groupsRW[i];
                    if (!Equals(now.Name, groups[i].Name) || !SameItems(now.Items, groups[i].Items)) return false;
                }
                return true;
            }
            return _groupsRW.Count == 0 && (ReferenceEquals(list, _internal) || SameItems(_internal, list));
        }

        static bool SameItems(IList a, IList b)
        {
            if (a.Count != b.Count) return false;
            for (int i = 0; i < a.Count; i++)
                if (!ReferenceEquals(a[i], b[i])) return false;
            return true;
        }

        void Take(IList list, List<System.Windows.Data.CollectionViewGroup> groups)
        {
            _internal = list;
            _stale = false;
            if (_groupsRW.Count > 0) _groupsRW.Clear();
            if (groups != null)
                foreach (var g in groups) _groupsRW.Add(g);
        }

        /// <summary>A group at the bottom level: CollectionViewGroupInternal
        /// (MS/Internal/Data/CollectionViewGroupInternal.cs) with no groups
        /// under it. Its count grows with each item, as ChangeCounts makes
        /// it.</summary>
        sealed class Group : System.Windows.Data.CollectionViewGroup
        {
            public Group(object name) : base(name) { }
            public override bool IsBottomLevel => true;

            internal void Add(object item)
            {
                ProtectedItems.Add(item);
                ProtectedItemCount++;
            }
        }

        sealed class Nothing : IDisposable { public void Dispose() { } }
    }
}

namespace System.ComponentModel
{
    /// <summary>ICollectionView (WindowsBase/System/ComponentModel/
    /// ICollectionView.cs 20), cut to the members PadForge's files call.</summary>
    [BoxModel.WpfShim]
    public interface ICollectionView : IEnumerable, System.Collections.Specialized.INotifyCollectionChanged
    {
        System.Collections.ObjectModel.ObservableCollection<GroupDescription> GroupDescriptions { get; }
        Predicate<object> Filter { get; set; }
        IEnumerable SourceCollection { get; }
        System.Collections.ObjectModel.ReadOnlyObservableCollection<object> Groups { get; }
        void Refresh();
    }

    /// <summary>GroupDescription (WindowsBase/System/ComponentModel/
    /// GroupDescription.cs, dotnet/wpf, MIT): how items fall into groups
    /// (154) and whether a name is a group's (159-162), and the order of the
    /// groups by CustomSort (130). The explicit group names (86) and the
    /// sort descriptions are not ported.</summary>
    [BoxModel.WpfShim]
    public abstract class GroupDescription
    {
        public IComparer CustomSort { get; set; }
        public abstract object GroupNameFromItem(object item, int level, CultureInfo culture);
        public virtual bool NamesMatch(object groupName, object itemName) => Equals(groupName, itemName);
    }

    [BoxModel.WpfShim]
    public enum ListSortDirection { Ascending, Descending }

    [BoxModel.WpfShim]
    public struct SortDescription
    {
        public SortDescription(string propertyName, ListSortDirection direction) { PropertyName = propertyName; Direction = direction; }
        public string PropertyName { get; set; }
        public ListSortDirection Direction { get; set; }
    }

    [BoxModel.WpfShim]
    public class SortDescriptionCollection : System.Collections.ObjectModel.Collection<SortDescription> { }
}

namespace System.Windows.Controls
{
    [BoxModel.WpfShim]
    public class Control : FrameworkElement
    {
        /// <summary>WPF's Padding (Control.cs 365 and 385-389), which the
        /// page draws.</summary>
        public Thickness Padding { get; set; }
        public Media.Brush Background { get; set; }
        public Media.Brush Foreground { get; set; }
        public Media.FontFamily FontFamily { get; set; }
        public double FontSize { get; set; }
    }

    [BoxModel.WpfShim]
    public class ContentControl : Control
    {
        public object Content { get; set; }
    }

    /// <summary>A scroll view (PresentationFramework/System/Windows/Controls/
    /// ScrollViewer.cs, dotnet/wpf, MIT) as a ContentControl. The box lays
    /// nothing out, so it holds what the lines set on it.</summary>
    [BoxModel.WpfShim]
    public class ScrollViewer : ContentControl
    {
    }

    /// <summary>WPF's ScrollChangedEventArgs (PresentationFramework/System/
    /// Windows/Controls/ScrollChangedEventArgs.cs 17, dotnet/wpf at 3cff265,
    /// MIT) as far as the lines read it: the offset, the extent and the
    /// view (VerticalOffset 62, ViewportHeight 95, ExtentHeight 128), taken
    /// by WPF's internal constructor (30-38). The box lays nothing out, so
    /// the page gives the values of the list it scrolls.</summary>
    [BoxModel.WpfShim]
    public class ScrollChangedEventArgs : RoutedEventArgs
    {
        readonly Vector _offset;
        readonly Size _extent;
        readonly Size _viewport;

        internal ScrollChangedEventArgs(Vector offset, Vector offsetChange, Size extent, Vector extentChange, Size viewport, Vector viewportChange)
        {
            _offset = offset;
            _extent = extent;
            _viewport = viewport;
        }

        public double VerticalOffset => _offset.Y;
        public double ViewportHeight => _viewport.Height;
        public double ExtentHeight => _extent.Height;
    }

    [BoxModel.WpfShim]
    public class ItemsControl : Control
    {
        IEnumerable _itemsSource;

        public static readonly DependencyProperty ItemsSourceProperty =
            DependencyProperty.Register("ItemsSource", typeof(IEnumerable), typeof(ItemsControl));

        /// <summary>WPF's ItemsSource (ItemsControl.cs 137-213). While it is
        /// set, Items lists its items, as WPF's ItemCollection reads them
        /// from the source (taken here when the source is set), and a new
        /// source runs OnItemsSourceChanged.</summary>
        public IEnumerable ItemsSource
        {
            get => _itemsSource;
            set
            {
                if (ReferenceEquals(_itemsSource, value)) return;
                var old = _itemsSource;
                _itemsSource = value;
                Items.Clear();
                if (value != null)
                    foreach (var item in value) Items.Add(item);
                OnItemsSourceChanged(old, value);
            }
        }

        protected virtual void OnItemsSourceChanged(IEnumerable oldValue, IEnumerable newValue) { }

        /// <summary>The item property a row shows (DisplayMemberPathProperty
        /// 358-363), which the page reads.</summary>
        public string DisplayMemberPath { get; set; } = string.Empty;

        public ItemContainerGenerator ItemContainerGenerator { get; } = new();
        public System.Collections.ObjectModel.ObservableCollection<object> Items { get; } = new();
    }

    [BoxModel.WpfShim]
    public class Panel : FrameworkElement
    {
        public List<UIElement> Children { get; } = new();

        /// <summary>WPF's ZIndex (Panel.cs 900-929, dotnet/wpf at 3cff265,
        /// MIT), the order a panel's children draw in, 0 unless set. The
        /// page draws in the order it reads.</summary>
        public static readonly DependencyProperty ZIndexProperty =
            DependencyProperty.RegisterAttached("ZIndex", typeof(int), typeof(Panel), new FrameworkPropertyMetadata(0));

        public static void SetZIndex(UIElement element, int value)
        {
            ArgumentNullException.ThrowIfNull(element);
            element.SetValue(ZIndexProperty, value);
        }

        public static int GetZIndex(UIElement element)
        {
            ArgumentNullException.ThrowIfNull(element);
            return (int)element.GetValue(ZIndexProperty);
        }
    }

    /// <summary>A grid (Grid.cs 30, dotnet/wpf, MIT) as the panel it is.
    /// The box lays nothing out, so its rows and columns are not
    /// here.</summary>
    [BoxModel.WpfShim]
    public class Grid : Panel { }
}

namespace System.Windows.Controls.Primitives
{
    /// <summary>A popup (PresentationFramework/System/Windows/Controls/
    /// Primitives/Popup.cs, dotnet/wpf, MIT) as far as its child, its
    /// placement and its open state go, with WPF's defaults: Placement
    /// Bottom (431-437), StaysOpen true (525-531), PopupAnimation None
    /// (755-760) and AllowsTransparency false (794-797). The box draws no
    /// popup. Each change of IsOpen goes to Popups, which gives the page a
    /// popup whose child it shows (IconPicker.cs).</summary>
    [BoxModel.WpfShim]
    public class Popup : FrameworkElement
    {
        bool _isOpen;

        public bool IsOpen
        {
            get => _isOpen;
            set
            {
                if (_isOpen == value) return;
                _isOpen = value;
                BoxModel.Popups.IsOpenChanged(this);
            }
        }

        public UIElement Child { get; set; }
        public UIElement PlacementTarget { get; set; }
        public PlacementMode Placement { get; set; } = PlacementMode.Bottom;
        public bool StaysOpen { get; set; } = true;
        public PopupAnimation PopupAnimation { get; set; }
        public bool AllowsTransparency { get; set; }
    }

    /// <summary>PlacementMode.cs (dotnet/wpf, MIT), in its order.</summary>
    [BoxModel.WpfShim]
    public enum PlacementMode { Absolute, Relative, Bottom, Center, Right, AbsolutePoint, RelativePoint, Mouse, MousePoint, Left, Top, Custom }

    /// <summary>PopupAnimation.cs (dotnet/wpf, MIT), in its order.</summary>
    [BoxModel.WpfShim]
    public enum PopupAnimation { None, Fade, Slide, Scroll }

    [BoxModel.WpfShim]
    public abstract class ButtonBase : ContentControl
    {
        public System.Windows.Input.ICommand Command { get; set; }
        public object CommandParameter { get; set; }
    }

    /// <summary>WPF's ToggleButton (PresentationFramework/System/Windows/
    /// Controls/Primitives/ToggleButton.cs, dotnet/wpf at 3cff265, MIT) as
    /// far as its check goes: IsChecked, false until set (IsCheckedProperty
    /// 113-121), whose change raises Checked for true, Unchecked for false
    /// and Indeterminate for null before the set returns (OnIsCheckedChanged
    /// 153-176), and a set to the value it holds raises nothing, as WPF
    /// raises a property's callback only for a change. Toggle is OnToggle
    /// (323-335), what a click on it does (OnClick 245-249).</summary>
    [BoxModel.WpfShim]
    public class ToggleButton : ButtonBase
    {
        bool? _isChecked = false;

        public bool? IsChecked
        {
            get => _isChecked;
            set
            {
                if (_isChecked == value) return;
                _isChecked = value;
                var e = new RoutedEventArgs();
                if (value == true) Checked?.Invoke(this, e);
                else if (value == false) Unchecked?.Invoke(this, e);
                else Indeterminate?.Invoke(this, e);
            }
        }

        public bool IsThreeState { get; set; }

        public event RoutedEventHandler Checked;
        public event RoutedEventHandler Unchecked;
        public event RoutedEventHandler Indeterminate;

        /// <summary>OnToggle (323-335): checked goes to null when the button
        /// has three states and to false when it has two, and false or null
        /// goes to true or false as IsChecked.HasValue says.</summary>
        internal void Toggle() => IsChecked = IsChecked == true ? (IsThreeState ? null : false) : IsChecked.HasValue;
    }

    /// <summary>A uniform grid (Primitives/UniformGrid.cs 22, dotnet/wpf at
    /// 3cff265, MIT) as the panel it is, with its Columns (84-88). The box
    /// lays nothing out.</summary>
    [BoxModel.WpfShim]
    public class UniformGrid : System.Windows.Controls.Panel
    {
        public int Columns { get; set; }
    }
}
