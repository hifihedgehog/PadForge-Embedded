// The box's budget for PadForge's polling rate pick. PadForge picks the
// fastest of its levels up to Responsive, 1000 Hz, whose passes take at most
// 0.5 percent of the whole processor (PollingRateLevels.cs 63-101 at
// ac1b8cc8a), a budget for a PC that runs games beside PadForge. The box runs
// nothing beside it, so the box's budget is half
// of one core for the pass work, with a rate set by hand as the user's
// override.
// PadForge's Pick and Fits take the budget as a share of all logical
// processors together (SharePercent and Fits, lines 70-85), so the box passes
// half of one of them: 12.5 percent on a four-core board. The box's copies of
// InputService.RatePick.cs and PollingRateLevels.cs pass it where PadForge's
// own lines pass the default (lines.json: InputService.RatePick.cs 136-137 and
// PollingRateLevels.cs 220-221), so How It Was Picked states the budget the
// pick used.
//
// The ceiling stays PadForge's 1000 Hz (PickCapHz, line 64). A full-speed USB
// link carries at most one report a millisecond, and the pick runs when the
// engine starts, often before a device is on the port, when the box has no
// link speed to read. A rate set by hand still goes up to 10000 Hz.
namespace BoxModel;

internal static class BoxRatePick
{
    /// <summary>Half of one of <paramref name="processors"/> logical
    /// processors, as a share of all of them, in percent.</summary>
    internal static double BudgetPercent(int processors) => 50.0 / Math.Max(1, processors);
}
