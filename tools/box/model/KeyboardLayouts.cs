// The keyboard layout of the computer the box plugs into. Windows tells
// PadForge the layout it reads keys through, and PadForge sends each key from
// the place that layout has it (KbmHidKeyMap.cs, Resolve). The box cannot see
// the computer's layout, so its user picks it, and it is the US one until
// they do. The shim then answers PadForge's layout calls as Windows does with
// that layout (winshim.c, winshim_keyboard_layout). PadForge has no such
// setting. Its two words are the box's own, in the interface's language
// (PlatformWords.cs, the keys that start with Box_KeyboardLayout).
using System.ComponentModel;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using PadForge.Resources.Strings;
using PadForge.Services;

namespace BoxModel
{
    /// <summary>The layouts and the one picked, kept in keyboard-layout.json
    /// beside PadForge's settings file. The box drives one computer, so it has
    /// one pick.</summary>
    public static class KeyboardLayouts
    {
        /// <summary>A layout: Windows' handle for it, and the name Windows
        /// shows it under, which it does in English here.</summary>
        internal sealed record Layout(uint Handle, string Name);

        public const uint Us = 0x04090409;
        const string FileName = "keyboard-layout.json", Key = "Layout";

        // Made by keylayouts.py --list, as the shim's tables are.
        internal static readonly Layout[] All =
        {
            new(0x04090409, "US"),
            new(0x041C041C, "Albanian"),
            new(0x04010401, "Arabic (101)"),
            new(0xF0280401, "Arabic (102)"),
            new(0xF0290401, "Arabic (102) AZERTY"),
            new(0x04230423, "Belarusian"),
            new(0xF01E080C, "Belgian (Comma)"),
            new(0x08130813, "Belgian (Period)"),
            new(0x080C080C, "Belgian French"),
            new(0xF0AA0402, "Bulgarian"),
            new(0xF0AF0402, "Bulgarian (Phonetic Traditional)"),
            new(0xF0A30402, "Bulgarian (Phonetic)"),
            new(0x04020402, "Bulgarian (Typewriter)"),
            new(0x10091009, "Canadian French"),
            new(0x0C0C0C0C, "Canadian French (Legacy)"),
            new(0xF0D30409, "Colemak"),
            new(0x041A041A, "Croatian"),
            new(0x04050405, "Czech"),
            new(0xF0050405, "Czech (QWERTY)"),
            new(0x04060406, "Danish"),
            new(0x04130413, "Dutch"),
            new(0x04250425, "Estonian"),
            new(0x040B040B, "Finnish"),
            new(0x040C040C, "French (Legacy, AZERTY)"),
            new(0xF0CE040C, "French (Standard, AZERTY)"),
            new(0xF0CF040C, "French (Standard, B\u00C9PO)"),
            new(0x04070407, "German"),
            new(0xF0120407, "German (IBM)"),
            new(0x04080408, "Greek"),
            new(0x040D040D, "Hebrew"),
            new(0xF03D040D, "Hebrew (Standard)"),
            new(0x040E040E, "Hungarian"),
            new(0xF006040E, "Hungarian 101-key"),
            new(0x040F040F, "Icelandic"),
            new(0x04100410, "Italian"),
            new(0xF0030410, "Italian (142)"),
            new(0x04110411, "Japanese"),
            new(0x04120412, "Korean"),
            new(0x080A080A, "Latin American"),
            new(0xF0150426, "Latvian (QWERTY)"),
            new(0xF0B10426, "Latvian (Standard)"),
            new(0xF0270427, "Lithuanian"),
            new(0x04270427, "Lithuanian IBM"),
            new(0x046E046E, "Luxembourgish"),
            new(0x042F042F, "Macedonian (North Macedonia)"),
            new(0x04140414, "Norwegian"),
            new(0xF0070415, "Polish (214)"),
            new(0x04150415, "Polish \u0028Programmers)"),
            new(0x08160816, "Portuguese"),
            new(0x04160416, "Portuguese (Brazilian ABNT)"),
            new(0xF0100416, "Portuguese (Brazilian ABNT2)"),
            new(0x04180418, "Romanian (Legacy)"),
            new(0xF0A60418, "Romanian \u0028Programmers)"),
            new(0xF0A50418, "Romanian (Standard)"),
            new(0x04190419, "Russian"),
            new(0xF0080419, "Russian (Typewriter)"),
            new(0x0C1A0C1A, "Serbian (Cyrillic)"),
            new(0x081A081A, "Serbian (Latin)"),
            new(0x041B041B, "Slovak"),
            new(0xF013041B, "Slovak (QWERTY)"),
            new(0x04240424, "Slovenian"),
            new(0x040A040A, "Spanish"),
            new(0xF086040A, "Spanish Variation"),
            new(0x041D041D, "Swedish"),
            new(0x100C100C, "Swiss French"),
            new(0x08070807, "Swiss German"),
            new(0x041E041E, "Thai Kedmanee"),
            new(0xF014041F, "Turkish F"),
            new(0x041F041F, "Turkish Q"),
            new(0x04220422, "Ukrainian"),
            new(0xF0A80422, "Ukrainian (Enhanced)"),
            new(0x08090809, "United Kingdom"),
            new(0x04520452, "United Kingdom Extended"),
            new(0xF0020409, "United States-Dvorak"),
            new(0xF0010409, "United States-International"),
            new(0x042A042A, "Vietnamese"),
        };

        static readonly List<(WeakReference<object> Who, Action<object> Tell)> s_watchers = new();
        static volatile uint s_current = Us;

        [DllImport("user32.dll")]
        static extern bool winshim_keyboard_layout(uint handle);

        static string FilePath =>
            Path.Combine(Path.GetDirectoryName(Path.GetFullPath(SettingsService.FindSettingsFile())) ?? ".", FileName);

        /// <summary>Windows' handle for the picked layout.</summary>
        internal static uint Current => s_current;

        internal static string IdOf(uint handle) => handle.ToString("X8", CultureInfo.InvariantCulture);

        static Layout Find(string id) => Array.Find(All, l => IdOf(l.Handle) == id);

        internal static string NameOf(uint handle) => Array.Find(All, l => l.Handle == handle)?.Name ?? IdOf(handle);

        /// <summary>Puts the kept pick in force, before anything asks for a
        /// layout. With no file, or one that holds no layout of these, the US
        /// one is in force.</summary>
        internal static void Load()
        {
            uint handle = Us;
            try
            {
                string path = FilePath;
                if (File.Exists(path) && JsonSerializer.Deserialize<Dictionary<string, string>>(File.ReadAllText(path)) is { } kept
                    && kept.TryGetValue(Key, out var id) && Find(id) is { } layout)
                    handle = layout.Handle;
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException) { }
            Use(handle);
        }

        static bool Use(uint handle)
        {
            if (!winshim_keyboard_layout(handle)) return false;
            s_current = handle;
            return true;
        }

        /// <summary>Puts a layout in force, keeps it, and tells whoever drew
        /// something from the last one. The page's calls run on the model
        /// thread, and so does this. The file is written through a temporary
        /// one, as Xbox360Layouts writes its own, and one that cannot be
        /// written leaves the pick in force until the program stops.</summary>
        internal static void Pick(string id)
        {
            if (Find(id) is not { } layout || layout.Handle == s_current || !Use(layout.Handle)) return;
            try
            {
                string path = FilePath, tmp = path + ".tmp";
                using (var f = new FileStream(tmp, FileMode.Create, FileAccess.Write))
                {
                    JsonSerializer.Serialize(f, new Dictionary<string, string> { [Key] = id });
                    f.Flush(flushToDisk: true);
                }
                File.Move(tmp, path, overwrite: true);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
            foreach (var (who, tell) in s_watchers.ToArray())
                if (who.TryGetTarget(out var target)) tell(target);
        }

        /// <summary>Calls <paramref name="tell"/> with
        /// <paramref name="who"/> after each new pick, for as long as
        /// something else holds it. The call is given who, so that it need not
        /// hold it itself. Runs on the model thread.</summary>
        internal static void Watch<T>(T who, Action<T> tell) where T : class
        {
            s_watchers.RemoveAll(w => !w.Who.TryGetTarget(out _));
            s_watchers.Add((new WeakReference<object>(who), o => tell((T)o)));
        }
    }

    /// <summary>A layout as the page lists it.</summary>
    public sealed class KeyboardLayoutChoice
    {
        public string Id { get; init; }
        public string Name { get; init; }
    }

    /// <summary>The pick on the Settings page, as the page reads and sets it:
    /// its title, its line of help, the layouts and the one picked.</summary>
    public sealed class KeyboardLayoutPick : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        internal KeyboardLayoutPick()
        {
            // Strings holds this weakly (Strings.Designer.cs 46, 71), and so
            // do the layouts. The settings hold it.
            Strings.CultureChanged += Reword;
            KeyboardLayouts.Watch(this, p => p.Raise(nameof(Layout)));
        }

        public string Label => Strings.Get("Box_KeyboardLayout");

        public string Description => Strings.Get("Box_KeyboardLayout_Desc");

        public IReadOnlyList<KeyboardLayoutChoice> Choices { get; } = Array.ConvertAll(KeyboardLayouts.All,
            l => new KeyboardLayoutChoice { Id = KeyboardLayouts.IdOf(l.Handle), Name = l.Name });

        /// <summary>The picked layout's id. An id that is no layout's leaves
        /// the pick as it was, and the page hears it again.</summary>
        public string Layout
        {
            get => KeyboardLayouts.IdOf(KeyboardLayouts.Current);
            set
            {
                string before = Layout;
                KeyboardLayouts.Pick(value);
                if (Layout == before) Raise(nameof(Layout));
            }
        }

        /// <summary>The row's reset: the US layout.</summary>
        internal void Reset() => Layout = KeyboardLayouts.IdOf(KeyboardLayouts.Us);

        void Reword()
        {
            Raise(nameof(Label));
            Raise(nameof(Description));
        }

        void Raise(string name) => PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(name));
    }
}

namespace PadForge.ViewModels
{
    public partial class SettingsViewModel
    {
        BoxModel.KeyboardLayoutPick _computerKeyboard;

        /// <summary>The pick of the computer's keyboard layout, which the
        /// Settings page shows (KeyboardLayouts.cs).</summary>
        public BoxModel.KeyboardLayoutPick ComputerKeyboard => _computerKeyboard ??= new BoxModel.KeyboardLayoutPick();
    }
}
