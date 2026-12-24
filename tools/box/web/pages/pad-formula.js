// The Custom formula editor under a mapping row's sources: PadForge's
// FormulaEditor (Views/PadPage.xaml 1776-2071, bb59658c8) and the code
// behind its chips and recipes (Views/PadPage.xaml.cs 6807-6862,
// 6993-7031). A name column, then the formula's box with its reset and its
// check under it, the pieces to insert, and the recipes that replace the
// whole formula.
//
// The page parses nothing. The box runs PadForge's MappingItem, and the
// check and its color, the letters the row has, their tooltips and whether
// the editor shows at all are its members as the box sends them
// (ViewModels/MappingItem.cs at b09a9a31c, 1995-2001, 2122-2154, 2334-2406,
// 2427-2430 and 2582-2597).
//
// BoxFormula.mount(host, row) builds the editor in host for row, the
// graph's MappingItem, and returns { unmount }. unmount takes away the
// editor's element and every listener and timer it added, on the page and
// on the model, and may be called more than once.
(function (global) {
    "use strict";

    // PadForge's words (Resources/Strings/Strings.resx, line by key).
    var W = BoxWords({
        ResetLabel_Formula: "Formula", // 5799
        Pad_Formula_TextBox_Tooltip: "Click chips below to build a formula, or drag chips into the box. a, b, c… stand for this row’s sources in order.", // 2473
        Pad_Formula_Insert: "Insert", // 2474
        Pad_Formula_StarterRecipes: "Starter Recipes", // 2475
        Pad_Formula_Chip_TouchpadFlag_A: "1 while source A is touching (touchpad passthrough rows only)", // 2484
        Pad_Formula_Chip_TouchpadFlag_B: "1 while source B is touching", // 2485
        Pad_Formula_Chip_TouchpadFlag_C: "1 while source C is touching", // 2486
        Pad_Formula_Chip_TouchpadFlag_D: "1 while source D is touching", // 2487
        Pad_Formula_Chip_Add: "Add", // 2488
        Pad_Formula_Chip_Subtract: "Subtract", // 2489
        Pad_Formula_Chip_Multiply: "Multiply", // 2490
        Pad_Formula_Chip_Divide: "Divide", // 2491
        Pad_Formula_Chip_NegateA: "Negate the first source", // 2492
        Pad_Formula_Chip_OpenGroup: "Open group", // 2493
        Pad_Formula_Chip_CloseGroup: "Close group", // 2494
        Pad_Formula_Chip_Half: "0.5: half", // 2495
        Pad_Formula_Chip_LessThan: "Less than", // 2496
        Pad_Formula_Chip_GreaterThan: "Greater than", // 2497
        Pad_Formula_Chip_LessOrEqual: "Less than or equal", // 2498
        Pad_Formula_Chip_GreaterOrEqual: "Greater than or equal", // 2499
        Pad_Formula_Chip_Equal: "Equal to", // 2500
        Pad_Formula_Chip_NotEqual: "Not equal to", // 2501
        Pad_Formula_Chip_And_Face: "and", // 2507
        Pad_Formula_Chip_BothConditions: "Both conditions true", // 2502
        Pad_Formula_Chip_Or_Face: "or", // 2508
        Pad_Formula_Chip_EitherCondition: "Either condition true", // 2503
        Pad_Formula_Chip_Not_Face: "not", // 2509
        Pad_Formula_Chip_FlipBool: "Flip true/false", // 2504
        Pad_Formula_Chip_If_Face: "if?", // 2510
        Pad_Formula_Chip_If: "If, with pattern (condition) ? then : else", // 2505
        Pad_Formula_Chip_Else_Face: "else:", // 2511
        Pad_Formula_Chip_Else: "Else half of an if-then-else", // 2506
        Pad_Formula_Chip_Abs: "Magnitude (drops the sign)", // 2512
        Pad_Formula_Chip_Min: "Smaller of two values", // 2513
        Pad_Formula_Chip_Max: "Larger of two values", // 2514
        Pad_Formula_Chip_Clamp: "Keep within a range: clamp(value, low, high)", // 2515
        Pad_Formula_Chip_Sign: "-1, 0, or +1 from input’s sign", // 2516
        Pad_Formula_Chip_Lerp: "Blend two values: lerp(a, b, mix0to1)", // 2517
        Pad_Formula_Chip_Round: "Round to nearest whole number", // 2518
        Pad_Formula_Chip_Sqrt: "Square root", // 2519
        Pad_Formula_Chip_Pow: "Raise to a power: pow(value, exponent). A response curve.", // 2520
        Pad_Formula_Chip_Hypot: "Distance from center for a pair: hypot(x, y). The input to a radial dead zone.", // 2521
        Pad_Formula_Chip_Deadzone: "Rescale past a dead zone: deadzone(value, inner, outer). Inside inner reads 0, outer reads full, sign kept.", // 2522
        Pad_Formula_Chip_Floor: "Round down: floor(value).", // 2523
        Pad_Formula_Chip_Ceil: "Round up: ceil(value).", // 2524
        Pad_Formula_Chip_Sin: "Sine of an angle in radians: sin(angle).", // 2525
        Pad_Formula_Chip_Cos: "Cosine of an angle in radians: cos(angle).", // 2526
        Pad_Formula_Chip_Tan: "Tangent of an angle in radians: tan(angle).", // 2527
        Pad_Formula_Chip_Atan2: "Angle of a pair in radians: atan2(y, x). Pairs with hypot for stick direction.", // 2528
        Pad_Formula_Preset_HalfScale_Name: "Half Scale", // 2529
        Pad_Formula_Preset_HalfScale_Tooltip: "A at half strength", // 2530
        Pad_Formula_Preset_QuarterScale_Name: "Quarter Scale", // 2531
        Pad_Formula_Preset_QuarterScale_Tooltip: "A at quarter strength", // 2532
        Pad_Formula_Preset_ReverseA_Name: "Reverse a", // 2533
        Pad_Formula_Preset_ReverseA_Tooltip: "Flip A’s sign", // 2534
        Pad_Formula_Preset_CapTo1_Name: "Cap to ±1", // 2535
        Pad_Formula_Preset_CapTo1_Tooltip: "Sum A + B but never exceed ±1", // 2536
        Pad_Formula_Preset_WeightedBlend_Name: "Weighted Blend", // 2537
        Pad_Formula_Preset_WeightedBlend_Tooltip: "70% of A + 30% of B", // 2538
        Pad_Formula_Preset_Difference_Name: "Difference", // 2539
        Pad_Formula_Preset_Difference_Tooltip: "A minus B", // 2540
        Pad_Formula_Preset_AUnlessIdle_Name: "a Unless Idle", // 2541
        Pad_Formula_Preset_AUnlessIdle_Tooltip: "Use A, but if A is at rest, fall back to B", // 2542
        Pad_Formula_Preset_ThresholdGate_Name: "Threshold Gate", // 2543
        Pad_Formula_Preset_ThresholdGate_Tooltip: "Fire fully if A is past halfway, otherwise zero. Turns an axis into a button.", // 2544
        Pad_Formula_Preset_BothPressed_Name: "Both Pressed", // 2545
        Pad_Formula_Preset_BothPressed_Tooltip: "Fire only when A and B are both pushed", // 2546
        Pad_Formula_Preset_StrongerWins_Name: "Stronger Wins", // 2547
        Pad_Formula_Preset_StrongerWins_Tooltip: "Whichever of A or B is pushed harder, with sign", // 2548
        Macro_Expression_Recipe_Single: "a alone", // 2616
        Macro_Expression_Recipe_Single_Tooltip: "Fire when variable a goes from 0 to 1.", // 2617
        Macro_Expression_Recipe_Both: "a and b", // 2618
        Macro_Expression_Recipe_Both_Tooltip: "Fire only when both a and b are active. Classic chord.", // 2619
        Macro_Expression_Recipe_Either: "a or b", // 2620
        Macro_Expression_Recipe_Either_Tooltip: "Fire when either a OR b is active.", // 2621
        Macro_Expression_Recipe_AButNotB: "a but not b", // 2622
        Macro_Expression_Recipe_AButNotB_Tooltip: "Fire when a is active and b is not.", // 2623
        Macro_Expression_Recipe_AxisOverHalf: "Axis past 50%", // 2624
        Macro_Expression_Recipe_AxisOverHalf_Tooltip: "Fire when stick axis a is deflected more than 50% from rest." // 2625
    });

    // The chips (PadPage.xaml 1856-1996), in their order. face is the
    // chip's words, or faceKey the key of its words. tag is the text it
    // puts in the box. tip is the key of its tooltip, or tipMember the
    // row's member that holds it. letter is the index under which a
    // letter shows (IndexLessThanVisibilityConverter.cs 22-29), touch marks
    // the four touch flags, shown on a touchpad axis
    // (BoolToVisibilityConverter.cs 15-25), and gap is the Border 6 wide
    // between two groups.
    var CHIPS = [
        { face: "a", tag: "a", tipMember: "VariableATooltip", letter: 0 }, // 1856
        { face: "b", tag: "b", tipMember: "VariableBTooltip", letter: 1 }, // 1857
        { face: "c", tag: "c", tipMember: "VariableCTooltip", letter: 2 }, // 1858
        { face: "d", tag: "d", tipMember: "VariableDTooltip", letter: 3 }, // 1859
        { face: "e", tag: "e", letter: 4 }, // 1860
        { face: "f", tag: "f", letter: 5 }, // 1861
        { face: "g", tag: "g", letter: 6 }, // 1862
        { face: "h", tag: "h", letter: 7 }, // 1863
        { face: "i", tag: "i", letter: 8 }, // 1864
        { face: "j", tag: "j", letter: 9 }, // 1865
        { face: "k", tag: "k", letter: 10 }, // 1866
        { face: "l", tag: "l", letter: 11 }, // 1867
        { face: "m", tag: "m", letter: 12 }, // 1868
        { face: "n", tag: "n", letter: 13 }, // 1869
        { face: "o", tag: "o", letter: 14 }, // 1870
        { face: "p", tag: "p", letter: 15 }, // 1871
        { face: "q", tag: "q", letter: 16 }, // 1872
        { face: "r", tag: "r", letter: 17 }, // 1873
        { face: "s", tag: "s", letter: 18 }, // 1874
        { face: "t", tag: "t", letter: 19 }, // 1875
        { face: "u", tag: "u", letter: 20 }, // 1876
        { face: "v", tag: "v", letter: 21 }, // 1877
        { face: "w", tag: "w", letter: 22 }, // 1878
        { face: "x", tag: "x", letter: 23 }, // 1879
        { face: "y", tag: "y", letter: 24 }, // 1880
        { face: "z", tag: "z", letter: 25 }, // 1881
        { face: "aD", tag: "aD", tip: "Pad_Formula_Chip_TouchpadFlag_A", touch: true }, // 1891
        { face: "bD", tag: "bD", tip: "Pad_Formula_Chip_TouchpadFlag_B", touch: true }, // 1895
        { face: "cD", tag: "cD", tip: "Pad_Formula_Chip_TouchpadFlag_C", touch: true }, // 1899
        { face: "dD", tag: "dD", tip: "Pad_Formula_Chip_TouchpadFlag_D", touch: true }, // 1903
        { gap: true }, // 1908
        { face: "+", tag: " + ", tip: "Pad_Formula_Chip_Add" }, // 1909
        { face: "−", tag: " - ", tip: "Pad_Formula_Chip_Subtract" }, // 1911
        { face: "×", tag: " * ", tip: "Pad_Formula_Chip_Multiply" }, // 1913
        { face: "÷", tag: " / ", tip: "Pad_Formula_Chip_Divide" }, // 1915
        { face: "−a", tag: "-a", tip: "Pad_Formula_Chip_NegateA" }, // 1917
        { face: "(", tag: "(", tip: "Pad_Formula_Chip_OpenGroup" }, // 1919
        { face: ")", tag: ")", tip: "Pad_Formula_Chip_CloseGroup" }, // 1921
        { gap: true }, // 1924
        { face: "0", tag: "0" }, // 1925
        { face: "½", tag: "0.5", tip: "Pad_Formula_Chip_Half" }, // 1927
        { face: "1", tag: "1" }, // 1929
        { face: "2", tag: "2" }, // 1931
        { gap: true }, // 1934
        { face: "<", tag: " < ", tip: "Pad_Formula_Chip_LessThan" }, // 1935
        { face: ">", tag: " > ", tip: "Pad_Formula_Chip_GreaterThan" }, // 1937
        { face: "≤", tag: " <= ", tip: "Pad_Formula_Chip_LessOrEqual" }, // 1939
        { face: "≥", tag: " >= ", tip: "Pad_Formula_Chip_GreaterOrEqual" }, // 1941
        { face: "=", tag: " == ", tip: "Pad_Formula_Chip_Equal" }, // 1943
        { face: "≠", tag: " != ", tip: "Pad_Formula_Chip_NotEqual" }, // 1945
        { gap: true }, // 1948
        { faceKey: "Pad_Formula_Chip_And_Face", tag: " && ", tip: "Pad_Formula_Chip_BothConditions" }, // 1949
        { faceKey: "Pad_Formula_Chip_Or_Face", tag: " || ", tip: "Pad_Formula_Chip_EitherCondition" }, // 1951
        { faceKey: "Pad_Formula_Chip_Not_Face", tag: "!", tip: "Pad_Formula_Chip_FlipBool" }, // 1953
        { faceKey: "Pad_Formula_Chip_If_Face", tag: " ? ", tip: "Pad_Formula_Chip_If" }, // 1955
        { faceKey: "Pad_Formula_Chip_Else_Face", tag: " : ", tip: "Pad_Formula_Chip_Else" }, // 1957
        { gap: true }, // 1960
        { face: "abs", tag: "abs(", tip: "Pad_Formula_Chip_Abs" }, // 1961
        { face: "min", tag: "min(", tip: "Pad_Formula_Chip_Min" }, // 1963
        { face: "max", tag: "max(", tip: "Pad_Formula_Chip_Max" }, // 1965
        { face: "clamp", tag: "clamp(", tip: "Pad_Formula_Chip_Clamp" }, // 1967
        { face: "sign", tag: "sign(", tip: "Pad_Formula_Chip_Sign" }, // 1969
        { face: "lerp", tag: "lerp(", tip: "Pad_Formula_Chip_Lerp" }, // 1971
        { face: "round", tag: "round(", tip: "Pad_Formula_Chip_Round" }, // 1973
        { face: "sqrt", tag: "sqrt(", tip: "Pad_Formula_Chip_Sqrt" }, // 1975
        { face: "pow", tag: "pow(", tip: "Pad_Formula_Chip_Pow" }, // 1977
        { face: "hypot", tag: "hypot(", tip: "Pad_Formula_Chip_Hypot" }, // 1979
        { face: "deadzone", tag: "deadzone(", tip: "Pad_Formula_Chip_Deadzone" }, // 1981
        { face: "floor", tag: "floor(", tip: "Pad_Formula_Chip_Floor" }, // 1983
        { face: "ceil", tag: "ceil(", tip: "Pad_Formula_Chip_Ceil" }, // 1985
        { face: "sin", tag: "sin(", tip: "Pad_Formula_Chip_Sin" }, // 1987
        { face: "cos", tag: "cos(", tip: "Pad_Formula_Chip_Cos" }, // 1989
        { face: "tan", tag: "tan(", tip: "Pad_Formula_Chip_Tan" }, // 1991
        { face: "atan2", tag: "atan2(", tip: "Pad_Formula_Chip_Atan2" }, // 1993
        { face: ",", tag: ", " } // 1995
    ];

    // The starter recipes (PadPage.xaml 2008-2070): the key of each one's
    // words, the formula it puts in the box and the key of its tooltip.
    var RECIPES = [
        { name: "Pad_Formula_Preset_HalfScale_Name", tag: "a * 0.5", tip: "Pad_Formula_Preset_HalfScale_Tooltip" }, // 2008
        { name: "Pad_Formula_Preset_QuarterScale_Name", tag: "a * 0.25", tip: "Pad_Formula_Preset_QuarterScale_Tooltip" }, // 2012
        { name: "Pad_Formula_Preset_ReverseA_Name", tag: "-a", tip: "Pad_Formula_Preset_ReverseA_Tooltip" }, // 2016
        { name: "Pad_Formula_Preset_CapTo1_Name", tag: "clamp(a + b, -1, 1)", tip: "Pad_Formula_Preset_CapTo1_Tooltip" }, // 2020
        { name: "Pad_Formula_Preset_WeightedBlend_Name", tag: "a * 0.7 + b * 0.3", tip: "Pad_Formula_Preset_WeightedBlend_Tooltip" }, // 2024
        { name: "Pad_Formula_Preset_Difference_Name", tag: "a - b", tip: "Pad_Formula_Preset_Difference_Tooltip" }, // 2028
        { name: "Pad_Formula_Preset_AUnlessIdle_Name", tag: "a != 0 ? a : b", tip: "Pad_Formula_Preset_AUnlessIdle_Tooltip" }, // 2032
        { name: "Pad_Formula_Preset_ThresholdGate_Name", tag: "(a > 0.5) ? 1 : 0", tip: "Pad_Formula_Preset_ThresholdGate_Tooltip" }, // 2036
        { name: "Pad_Formula_Preset_BothPressed_Name", tag: "(a > 0) && (b > 0) ? 1 : 0", tip: "Pad_Formula_Preset_BothPressed_Tooltip" }, // 2040
        { name: "Pad_Formula_Preset_StrongerWins_Name", tag: "max(abs(a), abs(b)) * sign(a + b)", tip: "Pad_Formula_Preset_StrongerWins_Tooltip" }, // 2044
        { name: "Macro_Expression_Recipe_Single", tag: "a", tip: "Macro_Expression_Recipe_Single_Tooltip" }, // 2051
        { name: "Macro_Expression_Recipe_Both", tag: "a && b", tip: "Macro_Expression_Recipe_Both_Tooltip" }, // 2055
        { name: "Macro_Expression_Recipe_Either", tag: "a || b", tip: "Macro_Expression_Recipe_Either_Tooltip" }, // 2059
        { name: "Macro_Expression_Recipe_AButNotB", tag: "a && !b", tip: "Macro_Expression_Recipe_AButNotB_Tooltip" }, // 2063
        { name: "Macro_Expression_Recipe_AxisOverHalf", tag: "abs(a) > 0.5", tip: "Macro_Expression_Recipe_AxisOverHalf_Tooltip" } // 2067
    ];

    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined) e.textContent = text;
        return e;
    }

    function str(v) { return typeof v === "string" ? v : ""; }

    // A chip or a recipe: PadForge's plain Button (App.xaml 326-329) as the
    // shared controls draw it, with its tooltip in its title.
    function button(cls, face, tip) {
        var b = el("button", "ui-button " + cls, face);
        b.type = "button";
        if (tip) b.title = tip;
        return b;
    }

    function mount(host, row) {
        if (!host || !row) return { unmount: function () { } };
        var m = global.padforge && global.padforge.model;
        var held = [];          // [target, type, fn, options] for each listener
        var offs = [];          // the model's listeners
        var timer = 0;
        var gone = false;
        // The formulas this editor asked the box to write whose answers
        // have not come back, oldest first.
        var sent = [];
        // Whether a key was the input the page took last, as WPF's
        // KeyboardNavigation.IsKeyboardMostRecentInputDevice asks
        // (KeyboardNavigation.cs 809-812): a key going down or up makes it
        // the keyboard, a mouse button or the wheel the mouse
        // (KeyboardDevice.cs 730, 746, MouseDevice.cs 1721, 1757, 1765).
        var keys = false;
        // The box's selection while the focus is elsewhere. WPF keeps it
        // when the box takes the focus again (TextEditor.cs 1656-1701).
        var kept = [0, 0, "none"];

        function listen(target, type, fn, options) {
            target.addEventListener(type, fn, options);
            held.push([target, type, fn, options]);
        }

        var root = el("div", "pf-formula");

        // Row 0 (1795-1805): the name, then the box with its reset docked
        // at the right, the box first in the Tab order. A WPF TextBox
        // checks no spelling and completes and capitalizes nothing.
        root.appendChild(el("span", "pf-label pf-name", W.ResetLabel_Formula));
        var line = el("div", "pf-boxline");
        var box = el("input", "pf-box");
        box.type = "text";
        box.spellcheck = false;
        box.setAttribute("autocomplete", "off");
        box.setAttribute("autocapitalize", "off");
        box.setAttribute("aria-label", W.ResetLabel_Formula);
        box.title = W.Pad_Formula_TextBox_Tooltip;
        line.appendChild(box);
        var reset = el("button", "ui-button quiet-reset");
        reset.type = "button";
        reset.setAttribute("data-ui", "SettingResetButton");
        reset.setAttribute("data-setting-label", W.ResetLabel_Formula);
        line.appendChild(reset);
        root.appendChild(line);

        // Row 1 (1806-1827): the check.
        var status = el("div", "pf-status");
        root.appendChild(status);

        // Row 2 (1828-1997): Insert and the chips. A chip is clicked to
        // put its text in at the caret, or dragged into the box, which
        // takes it where it lands (1838-1846, PadPage.xaml.cs 6833-6862).
        root.appendChild(el("span", "pf-label pf-insert", W.Pad_Formula_Insert));
        var chips = el("div", "pf-chips");
        var letters = [], flags = [], tipped = [];
        CHIPS.forEach(function (c) {
            if (c.gap) {
                chips.appendChild(el("span", "pf-gap"));
                return;
            }
            var b = button("pf-chip", c.faceKey ? W[c.faceKey] : c.face, c.tip ? W[c.tip] : "");
            b.draggable = true;
            listen(b, "click", function () { insert(c.tag); });
            listen(b, "dragstart", function (e) {
                e.dataTransfer.setData("text/plain", c.tag);
                e.dataTransfer.effectAllowed = "copy";
            });
            if (c.letter !== undefined) letters.push({ el: b, index: c.letter });
            if (c.tipMember) tipped.push({ el: b, member: c.tipMember });
            if (c.touch) flags.push(b);
            chips.appendChild(b);
        });
        root.appendChild(chips);

        // Row 3 (1998-2071): Starter Recipes.
        root.appendChild(el("span", "pf-label pf-recipes-label", W.Pad_Formula_StarterRecipes));
        var recipes = el("div", "pf-recipes");
        RECIPES.forEach(function (r) {
            var b = button("pf-recipe", W[r.name], W[r.tip]);
            listen(b, "click", function () { replace(r.tag); });
            recipes.appendChild(b);
        });
        root.appendChild(recipes);

        // A text set from code, by the page or by a binding, leaves the
        // caret at the start (TextBox.cs 1574-1576, 1649-1660).
        function show(t) {
            box.value = t;
            box.setSelectionRange(0, 0);
            keep();
        }

        function keep() {
            kept = [box.selectionStart || 0, box.selectionEnd || 0, box.selectionDirection || "none"];
        }

        // UpdateSourceTrigger=PropertyChanged (1800): each change of the
        // text goes to the box at once.
        function write(t) {
            if (!m || gone || row.$id === undefined) return;
            sent.push(t);
            m.set(row, "CombineExpression", t);
        }

        // The box answers each write in turn with the text written. An
        // answer is passed over while a later write is still out, so a
        // slow answer never takes back what was typed after it. Any other
        // value is a change from elsewhere, such as a reset, and shows as
        // a binding shows it.
        function heard() {
            var t = str(row.CombineExpression);
            var at = sent.indexOf(t);
            if (at >= 0) {
                sent.splice(0, at + 1);
                if (sent.length) return;
            } else {
                sent.length = 0;
            }
            if (t !== box.value) show(t);
        }

        function focusBox() {
            keep();
            box.focus();
        }

        // FormulaChip_Click (PadPage.xaml.cs 6821-6831): the chip's text
        // goes in at the caret, which is the selection's start, the caret
        // goes after it and the box takes the focus.
        function insert(tag) {
            var caret = box.selectionStart || 0;
            var current = box.value;
            var at = Math.min(caret, current.length);
            var text = current.slice(0, at) + tag + current.slice(at);
            show(text);
            write(text);
            var to = Math.min(caret + tag.length, text.length);
            box.setSelectionRange(to, to);
            focusBox();
        }

        // FormulaPreset_Click (6993-7001): the recipe replaces the formula,
        // the caret goes to its end and the box takes the focus. The same
        // formula again is no change and writes nothing.
        function replace(formula) {
            if (formula !== box.value) {
                show(formula);
                write(formula);
            }
            box.setSelectionRange(formula.length, formula.length);
            focusBox();
        }

        listen(box, "input", function () { write(box.value); });

        // The keyboard's ring, EmberFocusVisual (App.xaml 1537-1553), which
        // WPF-UI's TextBox takes (TextBox.xaml 27 at 4.3.0), draws when the
        // box takes the focus while a key was the input used last
        // (KeyboardNavigation.cs 832-847), and when Alt goes down while it
        // has the focus, a key the box leaves to the window (1183,
        // 1222-1226). The arrows move the caret, which handles them
        // (TextEditorSelection.cs 44-45, 48-49, 1967-1983), so they draw
        // nothing. Tab brings the focus in with the whole text selected in
        // a browser, after the focus event, and the box puts back the
        // selection it had a moment later.
        var capture = { capture: true, passive: true };
        listen(document, "keydown", function (e) {
            keys = true;
            if (e.key === "Alt" && document.activeElement === box) box.classList.add("kb");
        }, capture);
        listen(document, "keyup", function () { keys = true; }, capture);
        ["pointerdown", "pointerup", "wheel"].forEach(function (type) {
            listen(document, type, function () { keys = false; }, capture);
        });
        listen(box, "focus", function () {
            box.classList.toggle("kb", keys);
            if (!keys) return;
            var k = kept;
            global.clearTimeout(timer);
            timer = global.setTimeout(function () {
                timer = 0;
                if (!gone && document.activeElement === box) box.setSelectionRange(k[0], k[1], k[2]);
            }, 0);
        });
        listen(box, "blur", function () {
            box.classList.remove("kb");
            keep();
        });

        // SettingResetButton (1797): ResetSettingCommand with the setting's
        // name, usable while the box offers the command, whose CanExecute
        // takes CombineExpression (SettingResetCommands.cs 1173-1178). The
        // box answers with the cleared formula (1240-1242).
        listen(reset, "click", function () {
            if (m && !gone && !reset.disabled) m.invoke(row, "ResetSettingCommand", "CombineExpression");
        });

        // Visibility from ShouldShowCustomExpression (1784).
        function paintShown() { root.hidden = row.ShouldShowCustomExpression !== true; }

        // The check's words and color (1806-1826). The error's trigger
        // comes after the warning's, so an error wins.
        function paintStatus() {
            status.textContent = str(row.CombineExpressionStatus);
            status.classList.toggle("warning", row.IsCombineExpressionWarning === true);
            status.classList.toggle("invalid", row.IsCombineExpressionInvalid === true);
        }

        function paintLetters() {
            var count = Number.isInteger(row.VariableCount) ? row.VariableCount : 0;
            letters.forEach(function (l) { l.el.hidden = !(l.index < count); });
        }

        function paintTips() {
            tipped.forEach(function (t) {
                var tip = str(row[t.member]);
                if (tip) t.el.title = tip;
                else t.el.removeAttribute("title");
            });
        }

        function paintFlags() {
            var on = row.IsTouchpadAxisTarget === true;
            flags.forEach(function (b) { b.hidden = !on; });
        }

        function paintReset() {
            var cmds = Array.isArray(row.$commands) ? row.$commands : [];
            reset.disabled = cmds.indexOf("ResetSettingCommand") < 0;
        }

        function hear(prop, fn) {
            if (m && row.$id !== undefined) offs.push(m.on(row, prop, fn));
        }
        hear("CombineExpression", heard);
        ["CombineExpressionStatus", "IsCombineExpressionWarning", "IsCombineExpressionInvalid"].forEach(function (p) {
            hear(p, paintStatus);
        });
        hear("ShouldShowCustomExpression", paintShown);
        hear("VariableCount", paintLetters);
        ["VariableATooltip", "VariableBTooltip", "VariableCTooltip", "VariableDTooltip"].forEach(function (p) {
            hear(p, paintTips);
        });
        hear("IsTouchpadAxisTarget", paintFlags);
        hear("$commands", paintReset);

        paintShown();
        paintStatus();
        paintLetters();
        paintTips();
        paintFlags();
        paintReset();
        host.appendChild(root);
        show(str(row.CombineExpression));
        if (global.BoxUI) global.BoxUI.upgrade(root);

        function unmount() {
            if (gone) return;
            gone = true;
            while (offs.length) {
                try { offs.pop()(); } catch (e) { if (global.console) console.error(e); }
            }
            held.forEach(function (l) { l[0].removeEventListener(l[1], l[2], l[3]); });
            held = [];
            global.clearTimeout(timer);
            timer = 0;
            sent = [];
            if (root.parentNode) root.parentNode.removeChild(root);
        }

        return { unmount: unmount };
    }

    global.BoxFormula = { mount: mount };
})(window);
