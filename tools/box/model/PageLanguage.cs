// The language of the pages the box serves before anyone has signed in: the
// Wi-Fi setup view, the first visit's view and the page server's two
// refusals (PageServer.cs). PadForge has no such page. Its window opens in
// Windows' display language (App.xaml.cs 278-284), and the box has no
// display, so these open in the language of the browser that asks, English
// where PadForge's table of languages has no row for it
// (LanguageCatalog.cs). A language picked in PadForge's settings comes
// first, as a saved one comes before Windows' (App.xaml.cs 534-550).
//
// The two views are files of their own (web/setup.html and
// web/first-visit.html) that hold their English. The box puts the
// language's words into an empty data element of theirs, as JSON whose
// encoder writes every quote, angle bracket and ampersand as an escape, so
// no text can end the element, and sets the html element's lang and dir.
using System.Globalization;
using System.Net.Http.Headers;
using System.Text.Json;
using PadForge.Common;
using PadForge.Resources.Strings;

namespace BoxModel;

internal static class PageLanguage
{
    /// <summary>How much of a header is read: its characters, its languages
    /// and one language's characters. A browser sends the few languages its
    /// user listed. Anyone can send anything.</summary>
    const int MaxHeader = 1024, MaxTags = 32, MaxTag = 35;

    /// <summary>What a view's file holds for the box to fill in.</summary>
    const string RootElement = "<html lang=\"en\">",
        WordsStart = "<script type=\"application/json\" id=\"words\">", WordsEnd = "</script>";

    /// <summary>PadForge's own words in the two views: Password, Connect,
    /// Copy Address and Access Code.</summary>
    static readonly string[] s_padForgeKeys =
        { "RemoteLink_PasswordLabel", "RemoteLink_Connect", "Extras_CopyAddress", "Dashboard_WebAccessCode" };

    /// <summary>The language a page opens in: the one picked in PadForge's
    /// settings (<paramref name="picked"/>, empty with no pick), else the
    /// browser's, else English.</summary>
    internal static LanguageInfo Of(string picked, string acceptLanguage) =>
        LanguageCatalog.Find(picked) ?? Asked(acceptLanguage) ?? LanguageCatalog.English;

    /// <summary>The row of the first language an Accept-Language header asks
    /// for that PadForge's table has, by the header's weights and then in
    /// its order, or null. A part that is no language with a weight is
    /// passed over, as are the wildcard and a weight of 0, which refuses its
    /// language.</summary>
    internal static LanguageInfo Asked(string header)
    {
        if (string.IsNullOrEmpty(header)) return null;
        if (header.Length > MaxHeader)
        {
            // The part the limit cuts is left out whole.
            int last = header.LastIndexOf(',', MaxHeader);
            if (last < 0) return null;
            header = header[..last];
        }
        var asked = new List<(string Tag, double Weight)>();
        foreach (string part in header.Split(',').Take(MaxTags))
            if (StringWithQualityHeaderValue.TryParse(part, out var one) && (one.Quality ?? 1) > 0 && Cased(one.Value) is string tag)
                asked.Add((tag, one.Quality ?? 1));
        foreach (var (tag, _) in asked.OrderByDescending(a => a.Weight))
            if (Row(tag) is LanguageInfo row) return row;
        return null;
    }

    /// <summary>A tag in the case PadForge's table and its aliases write
    /// one, de, zh-TW or zh-Hant, or null for text that is no tag.</summary>
    static string Cased(string tag)
    {
        if (tag.Length > MaxTag) return null;
        string[] parts = tag.ToLowerInvariant().Split('-');
        for (int i = 0; i < parts.Length; i++)
        {
            string p = parts[i];
            if (p.Length is 0 or > 8 || !p.All(char.IsAsciiLetterOrDigit)) return null;
            if (i > 0 && p.Length == 2) parts[i] = p.ToUpperInvariant();
            else if (i > 0 && p.Length == 4) parts[i] = char.ToUpperInvariant(p[0]) + p[1..];
        }
        return string.Join('-', parts);
    }

    /// <summary>The row a tag is shown in, as LanguageCatalog.Resolve finds
    /// it for a culture: its own, else the nearest parent's. The parent of
    /// every tag but one kind is the tag less its last part, which needs no
    /// culture, and .NET keeps each culture it makes for good, so a culture
    /// is made only for Chinese with a region, 676 names at most, whose
    /// parent is the region's script (zh-TW reads zh-Hant).
    /// CoreCheck --languages holds this to Resolve.</summary>
    internal static LanguageInfo Row(string tag)
    {
        if (tag.Length == 5 && tag.StartsWith("zh-", StringComparison.Ordinal) && tag[3..].All(char.IsAsciiLetterUpper))
            return LanguageCatalog.Resolve(CultureInfo.GetCultureInfo(tag));
        while (true)
        {
            if (LanguageCatalog.Find(tag) is LanguageInfo row) return row;
            int cut = tag.LastIndexOf('-');
            if (cut < 0) return null;
            tag = tag[..cut];
        }
    }

    /// <summary>A text in a language: the box's own (PlatformWords.BoxWord),
    /// else PadForge's.</summary>
    internal static string Word(string key, LanguageInfo language) =>
        PlatformWords.BoxWord(key, language.Culture) ?? Strings.ResourceManager.GetString(key, language.Culture) ?? key;

    /// <summary>The direction a page in a language is laid out in, for its
    /// html element.</summary>
    internal static string Direction(LanguageInfo language) => language.IsRightToLeft ? "rtl" : "ltr";

    /// <summary>The starts of the keys of the setup view's words: its own, the
    /// display's Wi-Fi pages', whose sentences on a join that failed it shares,
    /// and those of its button for somebody who stands at the box
    /// (AtBox.cs).</summary>
    internal static readonly string[] SetUpKeys =
        ["Box_SetUp_", "Box_Screen_Wifi_", "Box_AtBox_", "Box_Screen_ShowCode", "Box_Screen_First_EngineStopped", "Box_FirstVisit_Open"];

    /// <summary>A view's file in a language, with the box's words whose keys
    /// start with one of <paramref name="keys"/> and PadForge's four.</summary>
    internal static string Fill(string view, LanguageInfo language, params string[] keys) =>
        Fill(view, language, keys.SelectMany(PlatformWords.BoxKeys).Concat(s_padForgeKeys).ToDictionary(k => k, k => Word(k, language)));

    /// <summary>A view's file with a language's words put in. A file without
    /// its two places is left as it is, in its own English.</summary>
    internal static string Fill(string view, LanguageInfo language, Dictionary<string, string> words)
    {
        if (!view.Contains(RootElement, StringComparison.Ordinal) || !view.Contains(WordsStart + "{}" + WordsEnd, StringComparison.Ordinal))
            return view;
        return view
            .Replace(RootElement, $"<html lang=\"{language.Tag}\" dir=\"{Direction(language)}\">", StringComparison.Ordinal)
            .Replace(WordsStart + "{}" + WordsEnd, WordsStart + JsonSerializer.Serialize(words) + WordsEnd, StringComparison.Ordinal);
    }
}
