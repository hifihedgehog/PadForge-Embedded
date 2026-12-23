// The words of the language the box's interface is in, for the page's word
// tables. PadForge's window reads every word from its string table in the
// interface's culture (Strings.Designer.cs, Get), which the language picker
// sets through Strings.ChangeCulture (SettingsViewModel.cs 102-119). The page
// keeps PadForge's English words in tables of its own, keyed by the same
// names (web/data/words.js), so the box answers /words.js with
// the culture's text for every name whose text there differs from the
// English, beside a mark of the English text it stands for. The page puts a
// word in place of an entry only when the entry's English carries that mark,
// so an entry the page words its own way keeps its words. A name a
// translation leaves out reads English, as it does in PadForge
// (LanguageCatalog.cs 47-51). A name the box words its own way
// (PlatformWords.BoxWord) takes the box's words, in English too, and a name
// only the box has goes with them.
using System.Collections;
using System.Globalization;
using System.IO;
using System.Resources;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Unicode;
using PadForge.Common;
using PadForge.Resources.Strings;

namespace BoxModel;

static class PageWords
{
    sealed record Made(string Culture, string Script);

    static volatile Made _last;

    /// <summary>The build this program is, for the page to tell whether it
    /// came from the same one (shell/shell.js, comesFromOther): the first
    /// digits of the id the compiler gives the assembly by what is in it. The
    /// build's commit is in there (StampBoxBuildIdentity in
    /// BoxModel.csproj), so two builds that differ in the page alone have
    /// two ids.</summary>
    internal static readonly string Build = typeof(PageWords).Module.ModuleVersionId.ToString("N")[..12];

    /// <summary>The culture of the interface. Strings.ChangeCulture sets the
    /// default culture, which a thread reads when it has none of its own. A
    /// request's thread can carry an older one from the flow that started
    /// the server, so the default comes first. With no language picked and
    /// no browser's recorded (PageServer.cs, TakeFirstLanguage) the default is
    /// unset, and the culture is the one the box started under, as the
    /// picker's getter reads it (SettingsViewModel.cs 104-113).</summary>
    internal static CultureInfo Culture => CultureInfo.DefaultThreadCurrentUICulture ?? CultureInfo.CurrentUICulture;

    /// <summary>The script the page loads before its tables: the language's
    /// tag and direction, whether it is drawn in Aurebesh, the culture its
    /// words are in, the program's build, and the words. The last one made is
    /// kept until the culture changes.</summary>
    internal static string Script()
    {
        CultureInfo ui = Culture;
        Made last = _last;
        if (last != null && last.Culture == ui.Name) return last.Script;
        string script = Make(ui);
        _last = new Made(ui.Name, script);
        return script;
    }

    static string Make(CultureInfo ui)
    {
        LanguageInfo row = LanguageCatalog.Resolve(ui) ?? LanguageCatalog.English;
        ResourceManager rm = Strings.ResourceManager;
        ResourceSet english = rm.GetResourceSet(CultureInfo.InvariantCulture, true, false);
        var words = new SortedDictionary<string, string[]>(StringComparer.Ordinal);
        if (english != null)
        {
            foreach (DictionaryEntry e in english)
            {
                if (e.Key is not string key || e.Value is not string text) continue;
                // The box's words for a key stand in for the language's
                // own where the box has them (PlatformWords.Of).
                string own = PlatformWords.Of(key, ui) ?? rm.GetString(key, ui);
                if (own != null && own != text) words[key] = new[] { Mark(text), own };
            }
        }
        // The keys only the box has are in no string table of PadForge's, so
        // their mark is of the box's own English, which the page's tables hold.
        foreach (string key in PlatformWords.BoxKeys(""))
        {
            if (english?.GetString(key) != null) continue;
            string text = PlatformWords.BoxWord(key, CultureInfo.InvariantCulture);
            string own = PlatformWords.BoxWord(key, ui);
            if (text != null && own != null && own != text) words[key] = new[] { Mark(text), own };
        }
        using var bytes = new MemoryStream();
        using (var w = new Utf8JsonWriter(bytes, new JsonWriterOptions { Encoder = JavaScriptEncoder.Create(UnicodeRanges.All) }))
        {
            w.WriteStartObject();
            w.WriteString("tag", row?.Tag ?? LanguageCatalog.EnglishTag);
            w.WriteString("culture", row?.Culture.Name ?? ui.Name);
            w.WriteString("dir", row?.IsRightToLeft == true ? "rtl" : "ltr");
            w.WriteBoolean("aurebesh", row?.IsAurebesh == true);
            w.WriteString("build", Build);
            w.WriteStartObject("words");
            foreach (var pair in words)
            {
                w.WriteStartArray(pair.Key);
                w.WriteStringValue(pair.Value[0]);
                w.WriteStringValue(pair.Value[1]);
                w.WriteEndArray();
            }
            w.WriteEndObject();
            w.WriteEndObject();
        }
        return "window.BoxStrings = " + Encoding.UTF8.GetString(bytes.ToArray()) + ";\n";
    }

    /// <summary>The mark of an English text: FNV-1a over its UTF-16 code
    /// units, as eight hex digits, which web/data/words.js works out the
    /// same way.</summary>
    internal static string Mark(string text)
    {
        uint h = 2166136261;
        foreach (char c in text)
        {
            h ^= c;
            h = unchecked(h * 16777619);
        }
        return h.ToString("x8", CultureInfo.InvariantCulture);
    }
}
