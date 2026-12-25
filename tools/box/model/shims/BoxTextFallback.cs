// The characters the family's faces lack, for the box's text (BoxText.cs):
// which font draws them, how they join and which way they run.
//
// Fonts. On Windows WPF looks a character up in the family's faces and then
// in Global User Interface, a table that names Windows' fonts by Unicode
// range and language (GlobalUserInterface.CompositeFont 20-1870 in WPF,
// every one at Scale 1.0). The box takes that table's order with fonts
// Debian carries. Noto Sans (fonts-noto-core) has a bold face for each
// script but the Han, Kana and Hangul ones, which come from two fonts of
// one weight: WenQuanYi Micro Hei (fonts-wqy-microhei) for Chinese and
// Korean, and Motoya L Cedar (fonts-motoya-l-cedar) for Japanese. The table
// draws Han in Yu Gothic, a Japanese font, under every interface language
// but Chinese and Korean (lines 834-864), so Motoya comes first there. A
// fallback has the text's own size and stands on its baseline, and the
// line's height stays the first face's (Typeface.cs 273-281,
// TextShapeableCharacters.cs 477-494).
//
// This build of Skia has no fontconfig (native/linuxnodeps/build.cake 10 in
// SkiaSharp). On a board its font manager lists the fonts under
// /usr/share/fonts, but SKFontManager.MatchCharacter answers with none for
// any character, so the files are named here by path.
//
// A combining mark or a joiner stays in its base's face (TypefaceMap.cs 347
// and 409). A letter of a script other than Latin takes the script's own
// font first, since Selawik holds a few Greek letters as signs.
//
// Shaping. HarfBuzz joins Arabic letters, forms Indic clusters and places
// marks, as DirectWrite does for WPF, with the interface language given.
//
// Direction. ICU gives each character's bidirectional level in a paragraph
// that runs left to right, the direction PadForge's screens ask for
// (KeyboardScreenRenderer.cs 71 at 87cb34a07), and a line is put in visual order from
// those levels. WPF starts its pass anew at each line, as if the line began
// the paragraph (TextStore.cs 885 and 2606-2682), and reads on past the
// line's end, so the box does too (Rest). WPF's pass (MS/internal/TextFormatting/
// Bidi.cs) is older than Unicode's rule for paired brackets, so the brackets
// are given to ICU as another neutral character. A line's trailing space
// that falls inside it, between two directions, counts in its width, and one
// at either edge does not (measured in WPF).
//
// Digits. Under Arabic, Persian and Burmese, the three of PadForge's
// languages whose number format asks for it, WPF draws a text's digits as
// that language writes them (WithDigits), and so does the box.
//
// Line breaks. A line may break where Unicode's pair table allows it, each
// character's class from ICU, with the letters of Thai, Lao, Khmer and
// Myanmar breaking at spaces alone, as WPF breaks them, unless the text asks
// for ICU's dictionaries (FindWords). Over the 65,319
// pairs of neighbors in PadForge's Japanese, Chinese and Korean strings this
// gives the answer WPF gives for each one.
//
// A simulated bold does not widen a Han, Kana or Hangul glyph's advance,
// which is the em, as in Yu Gothic Bold and Malgun Gothic Bold.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using SkiaSharp;

namespace BoxModel
{
    static partial class BoxText
    {
        /// <summary>Where Debian's font packages put their TrueType files.
        /// CoreCheck --pictures can name another folder.</summary>
        internal static string DebianFonts = "/usr/share/fonts/truetype";

        const string Chinese = "wqy/wqy-microhei.ttc", Japanese = "motoya-l-cedar/MTLc3m.ttf";

        /// <summary>The font of each script, by its ISO 15924 tag.</summary>
        internal static readonly Dictionary<string, string> ScriptFonts = new()
        {
            ["Latn"] = "noto/NotoSans-Bold.ttf", ["Grek"] = "noto/NotoSans-Bold.ttf", ["Cyrl"] = "noto/NotoSans-Bold.ttf",
            ["Armn"] = "noto/NotoSansArmenian-Bold.ttf", ["Geor"] = "noto/NotoSansGeorgian-Bold.ttf",
            ["Hebr"] = "noto/NotoSansHebrew-Bold.ttf", ["Arab"] = "noto/NotoSansArabic-Bold.ttf",
            ["Syrc"] = "noto/NotoSansSyriac-Regular.ttf", ["Thaa"] = "noto/NotoSansThaana-Bold.ttf",
            ["Nkoo"] = "noto/NotoSansNKo-Regular.ttf", ["Ethi"] = "noto/NotoSansEthiopic-Bold.ttf",
            ["Deva"] = "noto/NotoSansDevanagari-Bold.ttf", ["Beng"] = "noto/NotoSansBengali-Bold.ttf",
            ["Guru"] = "noto/NotoSansGurmukhi-Bold.ttf", ["Gujr"] = "noto/NotoSansGujarati-Bold.ttf",
            ["Orya"] = "noto/NotoSansOriya-Bold.ttf", ["Taml"] = "noto/NotoSansTamil-Bold.ttf",
            ["Telu"] = "noto/NotoSansTelugu-Bold.ttf", ["Knda"] = "noto/NotoSansKannada-Bold.ttf",
            ["Mlym"] = "noto/NotoSansMalayalam-Bold.ttf", ["Sinh"] = "noto/NotoSansSinhala-Bold.ttf",
            ["Thai"] = "noto/NotoLoopedThai-Bold.ttf", ["Laoo"] = "noto/NotoLoopedLao-Bold.ttf",
            ["Khmr"] = "noto/NotoSansKhmer-Bold.ttf", ["Mymr"] = "noto/NotoSansMyanmar-Bold.ttf",
            ["Tibt"] = "noto/NotoSerifTibetan-Bold.ttf", ["Mong"] = "noto/NotoSansMongolian-Regular.ttf",
            ["Cher"] = "noto/NotoSansCherokee-Bold.ttf", ["Cans"] = "noto/NotoSansCanadianAboriginal-Bold.ttf",
            ["Tfng"] = "noto/NotoSansTifinagh-Regular.ttf", ["Runr"] = "noto/NotoSansRunic-Regular.ttf",
            ["Java"] = "noto/NotoSansJavanese-Bold.ttf", ["Hani"] = Chinese, ["Hira"] = Chinese, ["Kana"] = Chinese,
            ["Bopo"] = Chinese, ["Hang"] = Chinese,
        };

        // For a character its script's font lacks and for signs, after the
        // family's faces and the script's.
        static readonly string[] Signs =
        {
            "noto/NotoSans-Bold.ttf", "noto/NotoSansSymbols-Bold.ttf", "noto/NotoSansSymbols2-Regular.ttf", "noto/NotoSansMath-Regular.ttf",
        };

        /// <summary>Every font file named above, for the same check.</summary>
        internal static IEnumerable<string> FontFiles => new SortedSet<string>(ScriptFonts.Values.Concat(Signs).Append(Japanese));

        static readonly Dictionary<(string File, bool Light), Face> Fallbacks = new();
        static bool _toldFonts, _toldShaping;

        /// <summary>A fallback font, loaded at its first use, or null when
        /// its package is not installed, which is logged once.</summary>
        /// <param name="light">For a regular text: the font's regular file, or a
        /// font of one weight as it is.</param>
        internal static Face Fallback(string file, bool light = false)
        {
            lock (Fallbacks)
            {
                if (Fallbacks.TryGetValue((file, light), out Face face)) return face;
                string path = Path.Combine(DebianFonts, file);
                if (light) face = LoadFile(path.Replace("-Bold", "-Regular"));
                if (face != null) face.Light = true;
                else
                {
                    face = LoadFile(path);
                    if (face != null && !light && !file.Contains("-Bold")) face.Thicken = true;
                }
                if (face == null && !_toldFonts)
                {
                    _toldFonts = true;
                    Console.Error.WriteLine("text: " + path + " did not load, so the characters of its script draw as missing glyphs");
                }
                return Fallbacks[(file, light)] = face;
            }
        }

        static bool IsWide(string script) => script is "Hani" or "Hira" or "Kana" or "Bopo" or "Hang";

        /// <summary>The fonts to try for a character of a script, after the
        /// family's own, in WPF's order for the language.</summary>
        static IEnumerable<string> FilesFor(int codePoint, string script, CultureInfo culture)
        {
            bool chinese = false;
            for (var c = culture; c != null && c.Name.Length > 0; c = c.Parent)
                if (c.Name is "zh" or "ko") chinese = true;
            if (IsWide(script))
            {
                yield return chinese ? Chinese : Japanese;
                yield return chinese ? Japanese : Chinese;
            }
            else if (ScriptFonts.TryGetValue(script, out string own)) yield return own;
            // WPF's table goes by range, so a sign that several scripts
            // share, such as the Arabic comma or the danda, has the font of
            // the block it stands in.
            string block = codePoint switch
            {
                >= 0x600 and <= 0x6FF => "Arab", >= 0x900 and <= 0x97F => "Deva", >= 0xE00 and <= 0xE7F => "Thai",
                >= 0x10A0 and <= 0x10FF => "Geor", _ => null,
            };
            if (block != null) yield return ScriptFonts[block];
            foreach (string file in Signs) yield return file;
            yield return chinese ? Chinese : Japanese;
            yield return chinese ? Japanese : Chinese;
        }

        // ---- ICU, which .NET itself needs on the box ----

        static unsafe class Icu
        {
            static readonly delegate* unmanaged<nint> Open;
            static readonly delegate* unmanaged<nint, void> CloseBidi;
            static readonly delegate* unmanaged<nint, char*, int, byte, byte*, int*, void> SetPara;
            static readonly delegate* unmanaged<nint, int*, byte*> GetLevels;
            static readonly delegate* unmanaged<int, int, int> Property;
            static readonly delegate* unmanaged<int, byte*, char*, int, int*, nint> OpenBreaks;
            static readonly delegate* unmanaged<nint, int> NextBreak;
            static readonly delegate* unmanaged<nint, void> CloseBreaks;

            internal static readonly bool Ready;

            // libicuuc.so.76 names its functions ubidi_open_76. Windows' own
            // copy, icu.dll, which the check on a PC uses, adds no number.
            static Icu()
            {
                nint library = 0;
                string suffix = "";
                if (OperatingSystem.IsWindows()) NativeLibrary.TryLoad("icu.dll", out library);
                else
                    for (int v = 99; v >= 60 && library == 0; v--)
                        if (NativeLibrary.TryLoad("libicuuc.so." + v, out library)) suffix = "_" + v;
                if (library == 0) return;
                if (!NativeLibrary.TryGetExport(library, "ubidi_open" + suffix, out nint open)
                    || !NativeLibrary.TryGetExport(library, "ubidi_close" + suffix, out nint close)
                    || !NativeLibrary.TryGetExport(library, "ubidi_setPara" + suffix, out nint para)
                    || !NativeLibrary.TryGetExport(library, "ubidi_getLevels" + suffix, out nint levels)
                    || !NativeLibrary.TryGetExport(library, "u_getIntPropertyValue" + suffix, out nint property)) return;
                Open = (delegate* unmanaged<nint>)open;
                CloseBidi = (delegate* unmanaged<nint, void>)close;
                SetPara = (delegate* unmanaged<nint, char*, int, byte, byte*, int*, void>)para;
                GetLevels = (delegate* unmanaged<nint, int*, byte*>)levels;
                Property = (delegate* unmanaged<int, int, int>)property;
                Ready = true;
                if (!NativeLibrary.TryGetExport(library, "ubrk_open" + suffix, out nint breaks)
                    || !NativeLibrary.TryGetExport(library, "ubrk_next" + suffix, out nint next)
                    || !NativeLibrary.TryGetExport(library, "ubrk_close" + suffix, out nint closeBreaks)) return;
                NextBreak = (delegate* unmanaged<nint, int>)next;
                CloseBreaks = (delegate* unmanaged<nint, void>)closeBreaks;
                OpenBreaks = (delegate* unmanaged<int, byte*, char*, int, int*, nint>)breaks;
            }

            const int BreakLines = 2, SouthEastAsian = 24;

            /// <summary>A letter of a script that is written without spaces
            /// between words (the class SA).</summary>
            internal static bool HasNoSpaces(int codePoint) => Ready && Property(codePoint, LineBreak) == SouthEastAsian;

            /// <summary>Where a line may begin, by ICU's dictionaries, as
            /// places in the text. Empty when it cannot tell.</summary>
            internal static HashSet<int> LineStarts(string text, string language)
            {
                var starts = new HashSet<int>();
                if (OpenBreaks == null) return starts;
                byte[] name = Encoding.ASCII.GetBytes(language + "\0");
                fixed (char* p = text)
                fixed (byte* locale = name)
                {
                    int error = 0;
                    nint breaks = OpenBreaks(BreakLines, locale, p, text.Length, &error);
                    if (error > 0 || breaks == 0) return starts;
                    for (int at = NextBreak(breaks); at >= 0; at = NextBreak(breaks)) starts.Add(at);
                    CloseBreaks(breaks);
                }
                return starts;
            }

            const int LineBreak = 0x1008, BracketType = 0x1015;

            /// <summary>A character's line break class, one of the numbers
            /// of ULineBreak in ICU's uchar.h.</summary>
            internal static int BreakClass(int codePoint) => Property(codePoint, LineBreak);

            /// <summary>Each character's bidirectional level in a paragraph
            /// that runs left to right, or the other way, or null when ICU
            /// refuses.</summary>
            internal static byte[] Levels(string text, bool rightToLeft = false)
            {
                char[] plain = text.ToCharArray();
                for (int i = 0; i < plain.Length; i++) if (Property(plain[i], BracketType) != 0) plain[i] = '!';
                nint bidi = Open();
                if (bidi == 0) return null;
                try
                {
                    int error = 0;
                    var levels = new byte[plain.Length];
                    fixed (char* p = plain)
                    {
                        SetPara(bidi, p, plain.Length, (byte)(rightToLeft ? 1 : 0), null, &error);
                        if (error > 0) return null;
                        byte* l = GetLevels(bidi, &error);
                        if (error > 0 || l == null) return null;
                        for (int i = 0; i < levels.Length; i++) levels[i] = l[i];
                    }
                    return levels;
                }
                finally { CloseBidi(bidi); }
            }
        }

        // ---- Line breaks ----

        // The classes of Unicode's pair table (UAX #14 before its rule for
        // brackets between letters, LB30), as ICU numbers them.
        const int Al = 2, Ba = 4, Bb = 5, Cl = 8, Cm = 9, Ex = 11, Gl = 12, Hy = 13, Id = 14, In = 15, Is = 16, Ns = 18, Nu = 19,
            Op = 20, Po = 21, Pr = 22, Qu = 23, Sy = 27, Zw = 28, Wj = 30;

        /// <summary>A character's class in the pair table, with the classes
        /// WPF does not tell apart folded together.</summary>
        internal static int BreakClass(int codePoint)
        {
            if (!Icu.Ready)
                return codePoint switch { '-' => Hy, 0x200B => Zw, 0x2010 or 0x2013 => Ba, >= '0' and <= '9' => Nu, _ => Al };
            int c = Icu.BreakClass(codePoint);
            return c switch
            {
                36 => Cl,                                   // CP, closing parentheses
                37 => Ns,                                   // CJ, small kana
                7 or 31 or 32 or 33 or 34 or 35 or 40 or 41 => Id,  // CB, Hangul, emoji
                42 or 46 or 47 => Cm,                       // ZWJ, VF, VI
                Ba or Bb or Cl or Cm or Ex or Gl or Hy or Id or In or Is or Ns or Nu or Op or Po or Pr or Qu or Sy or Zw or Wj => c,
                _ => Al,                                    // AL, AI, HL, SA, XX and the rest
            };
        }

        /// <summary>Whether a line may break between two neighbors of these
        /// classes with no space between them.</summary>
        internal static bool MayBreak(int before, int after)
        {
            if (before == Zw) return true;
            if (after is Cl or Ex or Sy or Is or Wj or Zw or Gl or Ns or Hy or Ba or Qu or Cm) return false;
            return before switch
            {
                Op or Qu or Gl or Wj or Bb => false,
                Sy or Hy => after != Nu,
                Cl => after != Po,
                Is => after is not (Nu or Al),
                Pr => after is not (Op or Nu or Al or Id),
                Po => after is not (Nu or Al),
                Nu => after is not (Pr or Po or Nu or Al or In),
                Al or Cm => after is not (Nu or Al or In),
                Id => after is not (Po or In),
                In => after != In,
                _ => true,
            };
        }

        /// <summary>Lets a line break between two words of a script without
        /// spaces.</summary>
        static void BreakBetweenWords(string text, Cell[] p, CultureInfo culture)
        {
            HashSet<int> starts = null;
            for (int i = 0; i + 1 < p.Length; i++)
            {
                if (p[i].BreakAfter || p[i + 1].Space || !Icu.HasNoSpaces(p[i].CodePoint) || !Icu.HasNoSpaces(p[i + 1].CodePoint)) continue;
                starts ??= Icu.LineStarts(text, culture.TwoLetterISOLanguageName);
                p[i].BreakAfter = starts.Contains(p[i + 1].At);
            }
        }

        // ---- Digits ----

        // The letters of Arabic and Syriac, which set the context below.
        static bool IsArabic(char c) => c is >= (char)0x600 and <= (char)0x77F or >= (char)0x860 and <= (char)0x8FF
            or >= (char)0xFB50 and <= (char)0xFDFF or >= (char)0xFE70 and <= (char)0xFEFE;

        /// <summary>What a language does with a text's digits, nothing when
        /// Digits is null.</summary>
        sealed record DigitRule(string Culture, bool Context, string[] Digits, string Percent, string Group, string Point);

        // The last language's rule, replaced whole.
        static volatile DigitRule _digitRule;

        /// <summary>DigitState's answer for a language, from its number
        /// format (GetDigitCulture, 141-204, and GetTraditionalCulture,
        /// 234-290, in MS/internal/TextFormatting/NumberSubstitution.cs). On
        /// the box .NET gives each of PadForge's languages the format it has
        /// on Windows.</summary>
        static DigitRule RuleFor(CultureInfo culture)
        {
            var rule = _digitRule;
            if (rule != null && rule.Culture == culture.Name) return rule;
            var specific = culture;
            if (culture.IsNeutralCulture)
            {
                try { specific = CultureInfo.CreateSpecificCulture(culture.Name); }
                catch (ArgumentException) { specific = CultureInfo.InvariantCulture; }
            }
            var format = specific.NumberFormat;
            int language = specific.LCID & 0xFF;
            if (format.DigitSubstitution == DigitShapes.NativeNational)
                rule = new(culture.Name, false, format.NativeDigits, format.PercentSymbol, format.NumberGroupSeparator, format.NumberDecimalSeparator);
            else if (format.DigitSubstitution == DigitShapes.Context && language is 0x01 or 0x29)
                rule = new(culture.Name, true, Enumerable.Range(language == 0x01 ? 0x660 : 0x6F0, 10).Select(c => ((char)c).ToString()).ToArray(),
                    ((char)0x66A).ToString(), ((char)0x66C).ToString(), ((char)0x66B).ToString());
            else rule = new(culture.Name, false, null, null, null, null);
            // Khmer's national digits are 0 to 9, which WPF leaves alone with
            // their separators (HasLatinDigits, 206-216). So does the box
            // where the font that has the digits is missing.
            int zero = rule.Digits?[0][0] ?? 0;
            string file = zero is 0x660 or 0x6F0 ? ScriptFonts["Arab"] : zero == 0x1040 ? ScriptFonts["Mymr"] : null;
            if (file == null || Fallback(file)?.Has(zero) != true) rule = new(culture.Name, false, null, null, null, null);
            return _digitRule = rule;
        }

        /// <summary>A paragraph with its digits as WPF draws them under the
        /// language (DigitMap in the same file, and TextStore.cs 1300-1410).
        /// Arabic and Persian take their own digits after an Arabic letter,
        /// with their percent sign and separators in the same stretch. A
        /// language whose number format asks for its national digits, as
        /// Burmese's does, takes them everywhere.</summary>
        static string WithDigits(string text, CultureInfo culture, bool arabic)
        {
            if (text.AsSpan().IndexOfAnyInRange('0', '9') < 0) return text;
            var rule = RuleFor(culture);
            if (rule.Digits == null) return text;
            var shown = text.ToCharArray();
            void Map(int from, int to)
            {
                for (int i = from; i < to; i++)
                {
                    string s = shown[i] switch
                    {
                        >= '0' and <= '9' => rule.Digits[shown[i] - '0'], '%' => rule.Percent, ',' => rule.Group, '.' => rule.Point, _ => null,
                    };
                    if (s != null && s.Length == 1) shown[i] = s[0];
                }
            }
            if (!rule.Context)
            {
                Map(0, shown.Length);
                return new string(shown);
            }
            // Each stretch of one level, cut where the letter before a
            // number changes from an Arabic one to another or back.
            byte[] levels = Icu.Ready ? Icu.Levels(text) : null;
            for (int start = 0; start < text.Length;)
            {
                int end = start + 1, from = start;
                while (end < text.Length && (levels == null || levels[end] == levels[start])) end++;
                bool? was = null;
                for (int i = start; i < end; i++)
                {
                    if (text[i] is >= '0' and <= '9')
                    {
                        if (was == arabic) continue;
                        if (was == true) Map(from, i);
                        if (was != null) from = i;
                        was = arabic;
                    }
                    else if (char.IsLetter(text, i)) arabic = IsArabic(text[i]);
                }
                if (was == true) Map(from, end);
                start = end;
            }
            return new string(shown);
        }

        // ---- Shaping ----

        /// <summary>One glyph of a shaped run: the first character of its
        /// cluster, and its place from the run's left edge and up from the
        /// baseline, in ems.</summary>
        internal struct Glyph
        {
            internal ushort Id;
            internal int CodePoint;
            internal double X, Y;
        }

        static bool IsRightToLeft(int c) => c is >= 0x590 and <= 0x8FF or 0x200F or >= 0x202A and <= 0x202E or >= 0x2066 and <= 0x2069
            or >= 0xFB1D and <= 0xFDFF or >= 0xFE70 and <= 0xFEFE or >= 0x10800 and <= 0x10FFF or >= 0x1E800 and <= 0x1EFFF;

        /// <summary>A character that shapes or orders its neighbors and is
        /// never seen itself (Default_Ignorable_Code_Point).</summary>
        static bool IsUnseen(int c) => c is 0xAD or 0x34F or 0x61C or >= 0x200B and <= 0x200F or >= 0x202A and <= 0x202E
            or >= 0x2060 and <= 0x206F or >= 0xFE00 and <= 0xFE0F or 0xFEFF or >= 0xE0000 and <= 0xE0FFF;

        static bool IsMark(int c) => CharUnicodeInfo.GetUnicodeCategory(c) is UnicodeCategory.NonSpacingMark or UnicodeCategory.SpacingCombiningMark
            or UnicodeCategory.EnclosingMark or UnicodeCategory.Format;

        /// <summary>Whether a paragraph needs a fallback font, joined glyphs
        /// or another direction. Every other one takes its glyphs one by one
        /// from the family's faces.</summary>
        static bool NeedsShaping(string text, List<Face> faces)
        {
            foreach (var rune in text.EnumerateRunes())
            {
                int c = rune.Value;
                if (c < 0x300 && (c is >= 0x20 and < 0x7F || faces[0].Has(c))) continue;
                if (c == '\t') continue;
                if (IsRightToLeft(c) || IsMark(c)) return true;
                // An emoji's skin color, and the two letters of a flag, are one
                // glyph with what stands beside them.
                if (c is >= 0x1F3FB and <= 0x1F3FF or >= 0x1F1E6 and <= 0x1F1FF) return true;
                bool has = false;
                foreach (var f in faces) if (f.Has(c)) { has = true; break; }
                if (!has) return true;
            }
            return false;
        }

        static bool HasRightToLeft(string text)
        {
            foreach (var rune in (text ?? "").EnumerateRunes())
                if (IsRightToLeft(rune.Value) && Rune.IsLetter(rune)) return true;
            return false;
        }

        static volatile bool _shaping = true;

        /// <summary>A paragraph's cells with their widths in ems, or null
        /// when HarfBuzz's library does not load. The last few are kept,
        /// since PadForge lays a text out at one size after another to find the
        /// largest that fits (KeyboardScreenRenderer.cs 66-103).</summary>
        static Cell[] ShapedCells(string source, string text, List<Face> faces, CultureInfo culture, bool rightToLeft)
        {
            if (!_shaping) return null;
            lock (Kept)
            {
                foreach (var k in Kept)
                    if (k.Source == source && k.Text == text && k.Culture == culture.Name && k.First == faces[0] && k.Count == faces.Count && k.RightToLeft == rightToLeft)
                        return k.Cells;
            }
            Cell[] cells;
            try { cells = Shape(source, text, faces, culture, rightToLeft); }
            catch (Exception ex) when (ex is DllNotFoundException or TypeInitializationException or BadImageFormatException or EntryPointNotFoundException)
            {
                _shaping = false;
                if (!_toldShaping)
                {
                    _toldShaping = true;
                    Console.Error.WriteLine("text: HarfBuzz did not load, so the box draws the family's own characters alone: " + ex.Message);
                }
                return null;
            }
            lock (Kept)
            {
                if (Kept.Count >= 32) Kept.RemoveAt(0);
                Kept.Add(new KeptCells { Source = source, Text = text, Culture = culture.Name, First = faces[0], Count = faces.Count, RightToLeft = rightToLeft, Cells = cells });
            }
            return cells;
        }

        sealed class KeptCells
        {
            internal string Source, Text, Culture;
            internal Face First;
            internal int Count;
            internal bool RightToLeft;
            internal Cell[] Cells;
        }

        static readonly List<KeptCells> Kept = new();

        static string ScriptOf(int codePoint) => TagName(HarfBuzzSharp.UnicodeFunctions.Default.GetScript(codePoint));

        static string TagName(uint tag) => new(new[] { (char)(tag >> 24), (char)(tag >> 16 & 255), (char)(tag >> 8 & 255), (char)(tag & 255) });

        static Cell[] Shape(string source, string text, List<Face> faces, CultureInfo culture, bool rightToLeft)
        {
            var cells = new List<Cell>();
            bool turned = false;
            for (int i = 0; i < text.Length;)
            {
                int length = StringInfo.GetNextTextElementLength(text.AsSpan(i));
                int c = char.IsSurrogatePair(text, i) ? char.ConvertToUtf32(text[i], text[i + 1]) : char.IsSurrogate(text[i]) ? 0xFFFD : text[i];
                // A mark of another script than its base's, such as a Bengali
                // vowel sign after a Latin word, has no font with both, so it
                // stands alone. A sign with a mark, such as a dotted circle,
                // is of the mark's script.
                string of = ScriptOf(c);
                for (int j = i + (c > 0xFFFF ? 2 : 1); j < i + length; j++)
                {
                    string mark = char.IsSurrogate(text[j]) ? "Zyyy" : ScriptOf(text[j]);
                    if (mark is "Zyyy" or "Zinh" || mark == of) continue;
                    if (of is "Zyyy" or "Zinh") { of = mark; continue; }
                    length = j - i;
                    break;
                }
                turned |= IsRightToLeft(c);
                cells.Add(new Cell { CodePoint = c, At = i, Length = length, Space = c == ' ' || c == '\t', Script = of, Class = BreakClass(c) });
                i += length;
            }
            var p = cells.ToArray();
            // A sign or a mark on its own belongs to the script before it,
            // or at the start to the one after it.
            string script = null;
            foreach (var cell in p) if (cell.Script is not ("Zyyy" or "Zinh" or "Zzzz")) { script = cell.Script; break; }
            byte[] levels = turned && Icu.Ready ? Icu.Levels(source, rightToLeft) : null;
            for (int i = 0; i < p.Length; i++)
            {
                bool own = p[i].Script is not ("Zyyy" or "Zinh" or "Zzzz");
                if (own) script = p[i].Script;
                p[i].Face = FaceFor(text, p[i], own, script ?? "Latn", faces, culture);
                p[i].Script = script ?? "Latn";
                p[i].Level = levels == null ? (byte)0 : levels[p[i].At];
                p[i].Shaped = (p[i].Level & 1) != 0 || p[i].Length > 1 || !faces.Contains(p[i].Face) || IsMark(p[i].CodePoint);
            }
            for (int s = 0; s < p.Length;)
            {
                int e = SegmentEnd(p, s, p.Length);
                if (!p[s].Shaped)
                    for (int i = s; i < e; i++) p[i].Width = p[i].Face.Advance(p[i].CodePoint);
                else
                {
                    var widths = new double[e - s];
                    var starts = new bool[e - s];
                    GlyphsOf(text, p, s, e, culture.Name, widths, starts);
                    for (int i = s; i < e; i++) { p[i].Width = widths[i - s]; p[i].Joined = !starts[i - s]; }
                }
                s = e;
            }
            return p;
        }

        // Where the stretch from start ends that one call to HarfBuzz can
        // shape, or whose glyphs are taken one by one.
        static int SegmentEnd(Cell[] p, int start, int end)
        {
            int e = start + 1;
            while (e < end && p[e].Face == p[start].Face && p[e].Shaped == p[start].Shaped && p[e].Level == p[start].Level
                && p[e].Script == p[start].Script) e++;
            return e;
        }

        /// <summary>The face that draws a cell. Signs and Latin letters take
        /// the family's faces first, as WPF does, and another script's
        /// letters its own font first. The emoji font comes before the others
        /// in the two ranges where WPF's table begins with it, and after them
        /// elsewhere.</summary>
        static Face FaceFor(string text, in Cell cell, bool own, string script, List<Face> faces, CultureInfo culture)
        {
            string part = text.Substring(cell.At, cell.Length);
            bool family = !own || script == "Latn";
            if (family) foreach (var f in faces) if (f.HasAll(part)) return f;
            bool emoji = _emoji?.HasAll(part) == true;
            if (emoji && cell.CodePoint is >= 0x1F000 and <= 0x1F6FF or >= 0x1F900 and <= 0x1F9FF) return _emoji;
            foreach (string file in FilesFor(cell.CodePoint, script, culture))
                if (Fallback(file, faces[0].Light) is Face f && f.HasAll(part)) return f;
            if (emoji) return _emoji;
            if (!family) foreach (var f in faces) if (f.HasAll(part)) return f;
            // No face has the whole cluster: the first with its base.
            foreach (var f in faces) if (f.Has(cell.CodePoint)) return f;
            foreach (string file in FilesFor(cell.CodePoint, script, culture))
                if (Fallback(file, faces[0].Light) is Face f && f.Has(cell.CodePoint)) return f;
            return _emoji?.Has(cell.CodePoint) == true ? _emoji : faces[0];
        }

        /// <summary>Shapes cells start to end, one segment, and gives its
        /// glyphs from left to right. Each cell's width in ems goes to
        /// <paramref name="widths"/>, and <paramref name="starts"/> says
        /// whether a glyph starts at it, which a letter drawn as part of the
        /// one before it lacks.</summary>
        static List<Glyph> GlyphsOf(string text, Cell[] p, int start, int end, string language, double[] widths, bool[] starts)
        {
            var glyphs = new List<Glyph>();
            var face = p[start].Face;
            int from = p[start].At, to = p[end - 1].At + p[end - 1].Length;
            using var buffer = new HarfBuzzSharp.Buffer();
            buffer.AddUtf16(text.AsSpan(), from, to - from);
            buffer.Direction = (p[start].Level & 1) != 0 ? HarfBuzzSharp.Direction.RightToLeft : HarfBuzzSharp.Direction.LeftToRight;
            buffer.Script = HarfBuzzSharp.Script.Parse(p[start].Script);
            buffer.Language = new HarfBuzzSharp.Language(language.Length > 0 ? language : "en");
            face.ShapeInto(buffer);
            var infos = buffer.GetGlyphInfoSpan();
            var places = buffer.GetGlyphPositionSpan();
            double x = 0, em = face.UnitsPerEm;
            int cell = start;
            for (int g = 0; g < infos.Length; g++)
            {
                int at = (int)infos[g].Cluster;
                while (cell > start && p[cell].At > at) cell--;
                while (cell + 1 < end && p[cell + 1].At <= at) cell++;
                if (widths != null) { widths[cell - start] += places[g].XAdvance / em; starts[cell - start] = true; }
                glyphs.Add(new Glyph { Id = (ushort)infos[g].Codepoint, CodePoint = p[cell].CodePoint, X = x + places[g].XOffset / em, Y = places[g].YOffset / em });
                x += places[g].XAdvance / em;
            }
            return glyphs;
        }

        /// <summary>The paragraph from one of its characters on, read anew, as
        /// WPF reads each line.</summary>
        static Paragraph Rest(Paragraph p, int at, in Request r, List<Face> faces)
        {
            p.Rests ??= new();
            if (p.Rests.TryGetValue(at, out var rest)) return rest;
            bool arabic = p.Arabic;
            for (int i = 0; i < at; i++) if (char.IsLetter(p.Source, i)) arabic = IsArabic(p.Source[i]);
            return p.Rests[at] = ParagraphOf(p.Source.Substring(at), r, faces, arabic);
        }

        /// <summary>A line whose paragraph was shaped: its segments, shaped
        /// again as they stand on the line, in the order they are seen: the
        /// runs are turned from the highest level down (rule L2 of UAX
        /// #9).</summary>
        static Line ShapedLine(Paragraph paragraph, int start, int end, in Request r, List<Face> faces)
        {
            var p = paragraph.Cells;
            int last = end;
            while (last > start && p[last - 1].Space) last--;
            var parts = new List<(int Start, int End, int Level)>();
            for (int s = start; s < end;)
            {
                int e = SegmentEnd(p, s, s < last ? last : end);
                // A space at the line's end stands where the paragraph ends.
                parts.Add((s, e, r.RightToLeft && s >= last ? 1 : p[s].Level));
                s = e;
            }
            int high = 0;
            foreach (var part in parts) high = Math.Max(high, part.Level);
            for (int level = high; level > 0; level--)
                for (int i = 0; i < parts.Count;)
                {
                    int j = i;
                    while (j < parts.Count && parts[j].Level >= level) j++;
                    if (j > i) parts.Reverse(i, j - i);
                    i = j + 1;
                }
            // The trailing spaces at the line's left edge hang before its
            // start and those at its right edge after its end.
            int first = 0, after = parts.Count;
            while (first < after && parts[first].Start >= last) first++;
            while (after > first && parts[after - 1].Start >= last) after--;
            var line = new Line();
            int seen = 0;
            foreach (var (s, e, _) in parts)
            {
                var run = new Run { Text = "", Face = p[s].Face };
                if (!p[s].Shaped)
                    for (int i = s; i < e; i++)
                    {
                        run.Text += char.ConvertFromUtf32(p[i].CodePoint);
                        run.Width += p[i].Width * r.EmSize;
                    }
                else
                {
                    var widths = new double[e - s];
                    run.Glyphs = GlyphsOf(paragraph.Text, p, s, e, r.Culture?.Name ?? "", widths, new bool[e - s]);
                    foreach (double w in widths) run.Width += w * r.EmSize;
                }
                line.Runs.Add(run);
                if (seen < first) line.Lead -= run.Width;
                else line.WidthWithSpaces += run.Width;
                if (seen >= first && seen < after) line.Width += run.Width;
                seen++;
            }
            Size(line, faces, r.EmSize);
            return line;
        }

        /// <summary>The characters of a layout that draw as a missing glyph,
        /// glyph 0 of a font, for CoreCheck --pictures.</summary>
        internal static void Unseen(Layout layout, SortedSet<int> into)
        {
            foreach (var line in layout.Lines)
                foreach (var run in line.Runs)
                    if (run.Glyphs == null)
                    {
                        foreach (var rune in run.Text.EnumerateRunes()) if (!run.Face.Has(rune.Value)) into.Add(rune.Value);
                    }
                    else
                        foreach (var g in run.Glyphs) if (g.Id == 0) into.Add(g.CodePoint);
        }

        /// <summary>Whether the family's own face has every Latin, Greek and
        /// Cyrillic letter of a text.</summary>
        internal static bool HasLetters(string text, System.Windows.Media.FontFamily family)
        {
            var faces = FacesOf(family, System.Windows.FontWeights.Normal);
            foreach (var rune in text.EnumerateRunes())
                if (rune.Value is >= 0xC0 and < 0x530 or >= 0x1E00 and < 0x2000 && Rune.IsLetter(rune) && !faces.Exists(f => f.Has(rune.Value))) return false;
            return true;
        }

        /// <summary>The font files a layout's runs come from, in the order
        /// they are seen, for the same check.</summary>
        internal static string FontsOf(Layout layout)
        {
            var names = new List<string>();
            foreach (var line in layout.Lines)
                foreach (var run in line.Runs)
                    if (names.Count == 0 || names[^1] != Path.GetFileName(run.Face.Path)) names.Add(Path.GetFileName(run.Face.Path));
            return string.Join(", ", names);
        }

        /// <summary>Fills a shaped run's glyphs. They are drawn as one
        /// outline, since joined letters overlap and two smooth edges on the
        /// same line would leave a seam. Without an edge none is made
        /// bold.</summary>
        static void DrawGlyphs(SKCanvas canvas, SKFont font, Run run, double x, double baseline, double emSize, SKPaint paint, SKPaint edge, double grown)
        {
            using var all = new SKPathBuilder { FillType = SKPathFillType.Winding };
            bool thick = edge != null && (run.Face.Thicken || run.Face.Embolden);
            foreach (var g in run.Glyphs)
            {
                using var path = font.GetGlyphPath(g.Id);
                if (path == null || path.IsEmpty) continue;
                float dx = (float)(x + g.X * emSize), dy = (float)(baseline - g.Y * emSize);
                if (!thick) { all.AddPath(path, dx, dy); continue; }
                // The stroke adds half of the growth on every side, and the
                // glyph moves by that half right and up.
                dx += (float)(grown / 2);
                dy -= (float)(grown / 2);
                using var outline = edge.GetFillPath(path);
                using var bold = outline?.Op(path, SKPathOp.Union);
                using var moved = new SKPathBuilder { FillType = (bold ?? path).FillType };
                moved.AddPath(bold ?? path, dx, dy);
                using var one = moved.Detach();
                canvas.DrawPath(one, paint);
            }
            using var whole = all.Detach();
            if (!whole.IsEmpty) canvas.DrawPath(whole, paint);
        }
    }
}
