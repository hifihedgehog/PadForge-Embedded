// The words and the order of the dates and times the box shows. PadForge
// writes them in the form of Windows' region (CultureInfo.CurrentCulture),
// and nobody picks a region on the box. The card's system has none, whose
// dates read "Thursday, 17 December 2026" on every page, and Raspberry Pi OS
// starts with Great Britain's. So they follow the interface's language, in
// the form of its first country: "Thursday, December 17, 2026" in English and
// "Donnerstag, 17. Dezember 2026" in German. The British order comes with
// British English. Numbers keep the system's form.
#nullable disable
using System;
using System.Globalization;
using PadForge.Resources.Strings;

namespace BoxModel
{
    internal static class BoxDates
    {
        private static readonly CultureInfo s_system = CultureInfo.CurrentCulture;

        /// <summary>Takes the form of the interface's language now and at
        /// each change of it. For the box's start, before the settings are
        /// read.</summary>
        internal static void Follow()
        {
            Take();
            Strings.CultureChanged += Take;
        }

        /// <summary>The system's culture with the dates and times of
        /// <paramref name="language"/>. No language is English.</summary>
        internal static CultureInfo Of(CultureInfo language)
        {
            var culture = (CultureInfo)s_system.Clone();
            string name = string.IsNullOrEmpty(language?.Name) ? "en-US" : language.Name;
            try { culture.DateTimeFormat = CultureInfo.CreateSpecificCulture(name).DateTimeFormat; }
            catch (ArgumentException) { culture.DateTimeFormat = CultureInfo.CreateSpecificCulture("en-US").DateTimeFormat; }
            return culture;
        }

        private static void Take() =>
            CultureInfo.CurrentCulture = CultureInfo.DefaultThreadCurrentCulture = Of(CultureInfo.CurrentUICulture);
    }
}
