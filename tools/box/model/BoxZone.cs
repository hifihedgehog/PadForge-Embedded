// The box's time zone. A card that was not set up in Raspberry Pi Imager
// runs on the zone of the image's builder, and nothing on the box asks for
// another. The computer or phone that shows the page knows where it is, so
// the box takes the zone of the browser that opened the page last. The clock
// of the screen overlay and of a keyboard's screen shows it.
#nullable disable
using System;
using System.Text.RegularExpressions;

namespace BoxModel
{
    internal static class BoxZone
    {
        // A name of the tz database, such as America/Argentina/Ushuaia.
        private static readonly Regex s_name = new(@"^[A-Za-z][A-Za-z0-9_+\-]*(/[A-Za-z0-9_+\-]+){0,2}$");

        /// <summary>Whether the system knows a zone by this name.</summary>
        internal static bool Knows(string name) =>
            name is { Length: <= 64 } && s_name.IsMatch(name) && TimeZoneInfo.TryFindSystemTimeZoneById(name, out _);

        /// <summary>Makes a zone the program's local time. .NET reads the zone
        /// from TZ before it reads /etc/localtime, and keeps it until it is
        /// told to read it again. False when the system does not know
        /// it.</summary>
        internal static bool Take(string name)
        {
            if (!Knows(name)) return false;
            if (Environment.GetEnvironmentVariable("TZ") == name) return true;
            Environment.SetEnvironmentVariable("TZ", name);
            TimeZoneInfo.ClearCachedData();
            return true;
        }
    }
}
