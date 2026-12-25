// CoreCheck --padpage: what the page of one controller gets from the box in
// place of what a WPF control does in PadForge. The outline of a stick's
// measured reach goes out as text, the Layer picker of the Engage card goes to
// Base when its layer is deleted, and the saved inputs of the cards go out in
// PadForge's words. It needs no device and no library.
#nullable disable
using System.Globalization;
using BoxModel.Channel;
using PadForge.Common;
using PadForge.Engine.Data;
using PadForge.Resources.Strings;
using PadForge.ViewModels;

static class PadPageCheck
{
    static int s_failed;

    static void Is(string what, string got, string wanted)
    {
        if (got != wanted) s_failed++;
        Console.WriteLine((got == wanted ? "ok   " : "FAIL ") + what + (got == wanted ? "" : $"\n       is     {got}\n       wanted {wanted}"));
    }

    internal static int Run()
    {
        CultureInfo.CurrentUICulture = new CultureInfo("en-US");
        // A culture with a decimal comma, which no text for the page may have.
        CultureInfo.CurrentCulture = new CultureInfo("de-DE");
        var pad = new PadViewModel(0);
        Outline();
        Layer(pad);
        Words(pad);
        Console.WriteLine(s_failed == 0 ? "RESULT all of it holds" : $"RESULT {s_failed} failed");
        return s_failed == 0 ? 0 : 1;
    }

    static void Outline()
    {
        var stick = new StickConfigItem(0, "Left", supportsBoundaryCalibration: true);
        var member = Members.Of(typeof(StickConfigItem), Policy.View).Find(nameof(StickConfigItem.BoundaryPolygonPoints));
        Is("the outline of a stick goes to the page as text", member?.Type.Name, "String");
        if (member == null) return;
        Is("a stick that was not measured has none", (string)member.Get(stick), "");
        var map = StickBoundary.NewMap();
        for (int i = 0; i < map.Length; i++) map[i] = i % 90 == 0 ? 1 : 0.875;
        stick.BoundaryMap = StickBoundary.Serialize(map);
        var pairs = ((string)member.Get(stick)).Split(' ');
        Is("a measured one has a pair for each direction", pairs.Length.ToString(), StickBoundary.SampleCount.ToString());
        Is("the first is at the right", pairs[0], "200,100");
        Is("each is two numbers with a point", pairs.All(p => p.Split(',') is { Length: 2 } xy
            && xy.All(n => double.TryParse(n, NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out double d) && d is >= 0 and <= 200))
            ? "so" : string.Join(' ', pairs), "so");
    }

    static void Layer(PadViewModel pad)
    {
        ShiftActivator Layer(string mask) => new() { LayerMask = mask, LayerName = mask };
        pad.WireGyroLayer();
        pad.RebuildLayerTabs([Layer("Layer1"), Layer("Layer2"), Layer("Layer3")]);
        pad.GyroActivationLayer = "Layer2";
        pad.RebuildLayerTabs([Layer("Layer2"), Layer("Layer3")]);
        Is("the picked layer stays when another is deleted", pad.GyroActivationLayer, "Layer2");
        pad.RebuildLayerTabs([Layer("Layer3"), Layer("Layer4"), Layer("Layer2")]);
        Is("and when the layers are put in another order", pad.GyroActivationLayer, "Layer2");
        pad.RebuildLayerTabs([Layer("Layer3")]);
        Is("the card goes to Base when its layer is deleted", pad.GyroActivationLayer, "Base");
        pad.GyroActivationMode = "Hold";
        var entries = GyroActivation.Parse(pad.GyroActivation);
        Is("what is set then is Base's", string.Join(" ", entries?.Keys.ToArray() ?? []), "Base");
        pad.RebuildLayerTabs(null);
    }

    static void Words(PadViewModel pad)
    {
        var raised = new List<string>();
        pad.WireInputWords();
        // The pad follows a config from the moment a device brings it.
        pad.DeviceConfig = new DeviceSlotConfig();
        pad.PropertyChanged += (_, e) => { if (e.PropertyName.EndsWith("Words", StringComparison.Ordinal)) raised.Add(e.PropertyName); };
        foreach (var (saved, words) in new[] { ("Touchpad 0 Click", "Touchpad 1: Touchpad Click"), ("Touchpad 1 Finger 0 X", "Touchpad 2 Finger 1 X"), ("Button 4", "Button 4"), ("", "") })
        {
            pad.LeftTriggerRouteActivator = pad.RightTriggerRouteActivator = pad.GyroAimEngageButton
                = pad.MouseGestureCustomEngageButton = pad.DeviceConfig.AudioMirrorEngageButton = saved;
            foreach (var (name, got) in new[]
            {
                ("the left trigger's activator", pad.LeftTriggerRouteActivatorWords), ("the right trigger's", pad.RightTriggerRouteActivatorWords),
                ("Aim Engage", pad.GyroAimEngageButtonWords), ("the custom gesture", pad.MouseGestureCustomEngageButtonWords),
                ("the mirror's input", pad.AudioMirrorEngageButtonWords),
            }) Is($"{name}, \"{saved}\" in words", got, words);
        }
        Is("each change tells the page", raised.Count.ToString(), "20");
        raised.Clear();
        pad.DeviceConfig = new DeviceSlotConfig { AudioMirrorEngageButton = "Touchpad 0 Click" };
        Is("another device's input is told too", string.Join(" ", raised) + ": " + pad.AudioMirrorEngageButtonWords,
            nameof(pad.AudioMirrorEngageButtonWords) + ": Touchpad 1: Touchpad Click");
        raised.Clear();
        pad.SettingsSyncDirty = false;
        Strings.ChangeCulture(new CultureInfo("de"));
        Is("a new language tells all five, and marks no setting as changed", raised.Distinct().Count() + " " + pad.SettingsSyncDirty, "5 False");
        Is("the words are in it", pad.AudioMirrorEngageButtonWords != "Touchpad 1: Touchpad Click" ? "so" : "not so", "so");
        Strings.ChangeCulture(new CultureInfo("en-US"));
    }
}
