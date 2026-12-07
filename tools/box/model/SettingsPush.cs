// Tier 1 of PadForge's two-tier autosave (#331), on the box's model thread.
//
// In PadForge an edit marks the settings dirty (SettingsService.MarkDirty,
// SettingsService.cs 7038), and MarkDirtyOnUiThread (7102-7172) starts a
// 250 ms DispatcherTimer. Each tick pushes the view models into the slots'
// PadSettings and MappingSets (7143-7145). A mark starts the timer but never
// restarts it (7128-7131 and 7170-7171), so a long burst of edits still gets
// a push every 250 ms. A tick that finds no mark in the last 2 s stops the
// timer (PersistQuietMs, 7098, and 7153-7156), and tier 2 then saves the file
// when a mark is waiting (7157-7166). The box saves the slot's settings file
// (Slot.Save).
//
// The box has no WPF dispatcher (WpfShims.cs: Application.Current is null and
// DispatcherTimer.Start throws), so this class keeps the timer's state and the
// model thread runs each tick once it is due. The timing is WPF's
// DispatcherTimer's (dotnet/wpf, src/Microsoft.DotNet.Wpf/src/WindowsBase/
// System/Windows/Threading/DispatcherTimer.cs): Start sets the first tick one
// interval out (161-172, Restart at 237-266), a Start while the timer runs
// does nothing, and after each tick the next one is due one interval after
// the handler returns (FireTick, 277-296). A tick that comes late runs once.
using System;
using System.Diagnostics;
using PadForge.Services;

namespace BoxModel;

/// <summary>The slot's SettingsService and PadForge's edit wiring, with the
/// tier-1 timer. Make one per slot, after <see cref="Slot.Build"/>: the
/// constructor wires the slot's pads for good. Call <see cref="MarkDirty"/>
/// and <see cref="RunDue"/> on the thread that owns the view models. PadForge's
/// mark moves to the UI thread first (MarkDirtyCore, SettingsService.cs
/// 7082-7089), and this one does not: the wiring marks from the thread that
/// set the property, and the box sets every property on the model thread.</summary>
public sealed class SettingsPush
{
    /// <summary>The timer's interval, SettingsService.cs 7137.</summary>
    public const int IntervalMs = 250;

    /// <summary>PersistQuietMs, SettingsService.cs 7098: the time with no
    /// mark after which a tick stops the timer.</summary>
    public const int QuietMs = 2000;

    static readonly long Interval = Stopwatch.Frequency * IntervalMs / 1000;
    static readonly long Quiet = Stopwatch.Frequency * QuietMs / 1000;

    readonly Action<string> _log;
    readonly Slot _slot;
    readonly string _file;

    /// <summary>_lastDirtyTickMs (SettingsService.cs 7094 and 7108), as a
    /// Stopwatch timestamp.</summary>
    long _lastMark;

    /// <summary>The slot's SettingsService, made as MainWindow makes it
    /// (MainWindow.xaml.cs 373).</summary>
    public SettingsService Settings { get; }

    /// <summary>The Stopwatch timestamp the next tick is due at, or
    /// long.MaxValue while the timer is stopped.</summary>
    public long DueAt { get; private set; } = long.MaxValue;

    /// <summary>SettingsService.IsDirty: a mark set it (7078), and a save
    /// that wrote the file clears it (5254).</summary>
    public bool IsDirty { get; private set; }

    /// <param name="slot">The built slot. Its main view model holds the pad
    /// the wiring marks for.</param>
    /// <param name="file">The slot's settings file, which tier 2 saves, or
    /// null to save nothing.</param>
    /// <param name="log">Takes the line PadForge's tick writes when the push
    /// fails (SettingsService.cs 7147-7151), and the status lines of a
    /// save (5258-5259 and 5264).</param>
    public SettingsPush(Slot slot, string file, Action<string> log)
    {
        ArgumentNullException.ThrowIfNull(slot);
        _slot = slot;
        _file = file;
        _log = log ?? (_ => { });
        Settings = new SettingsService(slot.Main) { Push = this };
        // The constructor's pad loop (MainWindow.xaml.cs 1412-1751). The
        // handlers it adds to the pad hold the window object.
        _ = new PadForge.MainWindow(slot.Main, Settings, slot.Input);
    }

    /// <summary>SettingsService.MarkDirty for the box (SettingsService.cs
    /// 7038). It takes IsDirty from MarkDirtyCore (7078) and the parts of
    /// MarkDirtyOnUiThread that time the push: the mark's time (7108), and
    /// the timer started when it is stopped (7170-7171).</summary>
    /// <remarks>Three parts of MarkDirtyCore (7064-7090) are left out. The
    /// mirror check (7067-7069): MirrorOnly (6987-7011) wraps the rows'
    /// reload when a pad page binds (MainWindow.xaml.cs 7009) and in the
    /// assistant (MainWindow.Assistant.cs 409), and the box reloads the rows
    /// only in Slot.Build, before this wiring exists. A port that reloads
    /// them later brings MirrorOnly and the check with it. The
    /// interface-state flag (7077): only a mark of the cards' open state
    /// sets it (MarkViewStateDirty, 7062), and it decides whether a save
    /// announces itself (7162). The model has no cards' state, and every box
    /// save writes its line to the log. InvalidateAssignmentSnapshot
    /// (7080), whose AssignmentRevision (139-141) only the assistant
    /// (MainWindow.Assistant.cs 459 and 714) and Remote Link's assignment
    /// requests (RemoteAssignmentService.cs 48 and 61) read, and the model
    /// has neither. Left out of MarkDirtyOnUiThread: the Settings page's
    /// HasUnsavedChanges (7107), which the model's MainViewModel does not
    /// have.</remarks>
    public void MarkDirty()
    {
        IsDirty = true;
        _lastMark = Stopwatch.GetTimestamp();
        if (DueAt == long.MaxValue)
            DueAt = _lastMark + Interval;
    }

    /// <summary>Runs the tick when it is due at <paramref name="now"/>, a
    /// Stopwatch timestamp. The tick is the timer's Tick handler,
    /// SettingsService.cs 7139-7167, up to the stop.</summary>
    public void RunDue(long now)
    {
        if (now < DueAt) return;
        try
        {
            // Tier 1: engine-visible push (7143-7145).
            Settings.UpdatePadSettingsFromViewModels();
            Settings.PushUiExtraSourcesIntoSlotMappingSets();
        }
        catch (Exception ex)
        {
            // 7147-7151, where PadForge writes it with Debug.WriteLine.
            _log("Tier-1 settings push failed: " + ex.Message);
        }

        // The quiet test reads the clock after the push, as 7153 does.
        long after = Stopwatch.GetTimestamp();
        if (after - _lastMark < Quiet)
        {
            DueAt = after + Interval;
            return;
        }

        // _autoSaveTimer.Stop() (7156), then tier 2 (7157-7166). AutoSaved
        // (7165) has two listeners, both the window's (MainWindow.xaml.cs
        // 486-492 and 759): the default profile's snapshot with the device
        // hiding, and the Touch Controller's labels. The model has none of
        // them.
        DueAt = long.MaxValue;
        SaveIfDirty();
    }

    /// <summary>Tier 2's save when a mark waits (7157-7164), which PadForge's
    /// window also runs as it closes (MainWindow.xaml.cs 3719-3721).</summary>
    public void SaveIfDirty()
    {
        if (IsDirty) Save();
    }

    /// <summary>SettingsService.Save (5106) to the slot's file: the view
    /// models pushed into the PadSettings first (SaveToFile, 5145), then
    /// the slot's settings written whole (Slot.Save, after 5149-5249). A
    /// save that wrote the file clears IsDirty (5254), and one that failed
    /// leaves it set and says why (5262-5266).</summary>
    void Save()
    {
        if (_file == null) return;
        try
        {
            Settings.UpdatePadSettingsFromViewModels();
            _slot.Save(_file);
            IsDirty = false;
            _log("model: Settings saved to " + System.IO.Path.GetFileName(_file) + ".");
        }
        catch (Exception ex)
        {
            _log("model: Error saving settings: " + ex.Message);
        }
    }
}
