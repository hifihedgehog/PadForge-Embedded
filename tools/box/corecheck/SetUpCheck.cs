// CoreCheck --wifi, beside WifiCheck.cs: what a new box needs on its own
// display before anybody has opened its page. All networks, passwords and codes
// here are made up.
using BoxModel;
using PadForge.Common.Input.OnScreenKeyboard;

static class SetUpCheck
{
    static int s_failed;

    static void Is(string what, string got, string wanted)
    {
        if (got != wanted) s_failed++;
        Console.WriteLine((got == wanted ? "ok   " : "FAIL ") + what + (got == wanted ? "" : $": {got}, not {wanted}"));
    }

    static void Is(string what, bool holds) => Is(what, holds ? "so" : "not so", "so");

    sealed class NoOrders : IScreenOrders
    {
        public void Watch(string fingerprint) { }
        public void Stop() { }
        public void View(ScreenView view) { }
        public void Take() { }
        public void Give() { }
    }

    const string Address = "http://padforge-embedded-c758.local:8088/";

    static ScreenFacts Facts() => new() { LinkRuns = true, EngineRuns = true, Decodes = true, Controllers = 1, Address = Address, Holds = true };

    static string Rows(ScreenPage page) => string.Join(", ", page.Rows.Select(r => (r.Id == page.Picked ? ">" : "") + r.Text + (r.Value.Length > 0 ? " = " + r.Value : "")));

    internal static int Run()
    {
        s_failed = 0;
        TheCode();
        Console.WriteLine(s_failed == 0 ? "all hold" : s_failed + " failed");
        return s_failed == 0 ? 0 : 1;
    }

    /// <summary>Pages for the drawing (DisplayPictures.cs).</summary>
    internal static List<(string Name, ScreenPage Page)> Samples()
    {
        var all = new List<(string, ScreenPage)> { ("first-code", new ScreenFlow(new NoOrders()).Page(Facts() with { Code = "120987" }, 0)) };
        var flow = new ScreenFlow(new NoOrders(), [new ScreenCode(() => ("120987", true))]);
        flow.Page(Facts(), 0);
        flow.Press(PadKey.Accept, Facts(), 1000);
        all.Add(("code", flow.Page(Facts(), 1000)));
        return all;
    }

    static void TheCode()
    {
        (string Code, bool Used) code = ("120987", false);
        var flow = new ScreenFlow(new NoOrders(), [new ScreenCode(() => code)]);
        var f = Facts() with { Code = "120987" };
        var first = flow.Page(f, 0);
        Is("a code nobody used stands on the first page, and no row leads to it", first.Code + " " + first.Rows.Count, "120987 0");
        code.Used = true;
        f = Facts();
        first = flow.Page(f, 1000);
        Is("a used one is kept back", first.Code.Length == 0);
        Is("and a row leads to it", Rows(first), ">Show the Access Code");
        flow.Press(PadKey.Accept, f, 2000);
        var page = flow.Page(f, 2000);
        Is("a press shows it", page.Id + " " + page.Code + " " + page.Address + " " + page.Line, $"access-code 120987 {Address} It opens PadForge in a browser. This display shows it for 1:00.");
        Is("for a minute", flow.Page(f, 61_999).Code == "120987" && flow.Page(f, 62_000).Id == "start");
        flow.Press(PadKey.Accept, f, 70_000);
        flow.Press(PadKey.Back, f, 71_000);
        Is("or until back is pressed", flow.Page(f, 71_000).Id, "start");
        flow.Press(PadKey.Accept, f, 80_000);
        flow.Page(f with { Play = new ScreenPlay("P", "PC") }, 81_000);
        Is("a picture that begins takes it away for good", flow.Page(f, 82_000).Id, "start");
        code = ("", true);
        Is("without a code there is no row", flow.Page(f, 83_000).Rows.Count == 0);
    }
}
