// The access code of the box's page, on the box's own display. A code that
// nobody has used yet stands on the first page, beside the address. One that
// has opened the page is kept back, since a display is seen by everybody in the
// room. Somebody who asks for it with a controller in hand stands at the box and
// sees it for a minute.
//
// The code goes into no log and no file of the display's.
using System.Collections.Generic;
using PadForge.Common.Input.OnScreenKeyboard;

namespace BoxModel;

/// <param name="access">The access code, and whether it has opened the page
/// once.</param>
internal sealed class ScreenCode(Func<(string Code, bool Used)> access) : IScreenPart
{
    internal const string Entry = "access-code";
    /// <summary>How long the code stays.</summary>
    internal const int ShownMs = 60_000;

    private long _until;

    public IEnumerable<ScreenRow> Entries(ScreenFacts f)
        => access() is { Used: true, Code.Length: > 0 } ? [new(Entry, "Show the Access Code")] : [];

    public void Open(string entry, ScreenFacts f, long now) => _until = now + ShownMs;

    public ScreenPage Page(ScreenFacts f, long now)
    {
        if (now >= _until || access().Code is not { Length: > 0 } code) return null;
        return new ScreenPage("access-code", ScreenGround.Full, ScreenWords.Code)
        {
            Line = "It opens PadForge in a browser. This display shows it for " + ScreenWords.Clock((_until - now + 999) / 1000) + ".",
            Address = f.Address,
            Code = code,
            Hints = f.Holds ? [new(OskInput.East, "Back")] : ScreenFlow.TakeThem,
        };
    }

    public void Press(PadKey key, ScreenRow picked, ScreenFacts f, long now)
    {
        if (key is PadKey.Back or PadKey.Accept or PadKey.Both) Close();
    }

    public void Close() => _until = 0;

    public void Dispose() { }
}
