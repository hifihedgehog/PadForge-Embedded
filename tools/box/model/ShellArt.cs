// The 3D art as the shells' rules read it, on the box. PadForge reads it out of
// its program (ControllerModelBase.cs, ShellAtlasMap.cs). The box does not
// compile the models: a page draws them, and the packed art lies among the
// page's files (pack3d.py). models/appearances.json has the looks each model
// class brings itself, and models/shells.json each family's atlas, the box
// that a picture from the front or from the back spans, and the pictures of
// its regions.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text.Json;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Media.Media3D;
using BoxModel;

namespace PadForge.Models3D
{
    /// <summary>The looks of the controllers. PadForge's own lines add the
    /// shells of its catalog to them (lines.json
    /// ControllerModelBase.Looks.cs).</summary>
    public abstract partial class ControllerModelBase
    {
        static readonly Lazy<Dictionary<string, (string[], string[])>> s_own = new(() =>
        {
            var own = new Dictionary<string, (string[], string[])>(StringComparer.Ordinal);
            using var list = Common.Shells.ShellAtlasMap.Read("appearances.json");
            if (list != null)
                foreach (var family in list.RootElement.EnumerateObject())
                    own[family.Name] = (Texts(family.Value, "ids"), Texts(family.Value, "names"));
            return own;

            static string[] Texts(JsonElement of, string name) => of.GetProperty(name).Deserialize<string[]>();
        });

        /// <summary>The looks a model class lists itself, or nulls for one
        /// that lists none.</summary>
        static (string[] Ids, string[] Names) OwnAppearances(string family) => s_own.Value.TryGetValue(family, out var own) ? own : (null, null);
    }
}

namespace PadForge.Common.Shells
{
    internal enum ShellAtlas { Body }

    /// <summary>What a family's art says about its shells: whether it has an
    /// atlas, the box of its body, and for the template the region and the
    /// fine shading of each texel.</summary>
    internal sealed class ShellAtlasMap
    {
        /// <summary>A family's art. Body is null for a family that has a
        /// color for each part and no atlas.</summary>
        internal sealed record Family(string Body, Rect3D Frame, string Regions, string Detail);

        static readonly Lazy<Dictionary<string, Family>> s_families = new(() =>
        {
            var families = new Dictionary<string, Family>(StringComparer.OrdinalIgnoreCase);
            using var list = Read("shells.json");
            if (list != null)
                foreach (var entry in list.RootElement.EnumerateObject())
                {
                    string Text(string name) => entry.Value.TryGetProperty(name, out var text) && text.ValueKind == JsonValueKind.String ? text.GetString() : null;
                    double[] box = entry.Value.GetProperty("box").Deserialize<double[]>();
                    families[entry.Name] = new Family(Text("body"), new Rect3D(box[0], 0, box[2], box[1] - box[0], 0, box[3] - box[2]), Text("regions"), Text("detail"));
                }
            return families;
        });

        /// <summary>One of the packed art's lists, or null when it is not
        /// there.</summary>
        internal static JsonDocument Read(string name)
        {
            if (Folder == null) return null;
            try { return JsonDocument.Parse(File.ReadAllBytes(Path.Combine(Folder, name))); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException) { return null; }
        }

        static string Folder => string.IsNullOrEmpty(PageServer.AssetsRoot) ? null : Path.Combine(PageServer.AssetsRoot, "models");

        /// <summary>A family's art, or null for a key that is no family's or
        /// one whose art is not there.</summary>
        internal static Family Of(string family) => family != null && s_families.Value.TryGetValue(family, out var art) ? art : null;

        /// <summary>The frame a front and a back picture are cut to: X runs
        /// to the right and Z up as one looks at the front. Empty for a
        /// family without art.</summary>
        internal static Rect3D FrameOf(string family) => Of(family)?.Frame ?? Rect3D.Empty;

        internal int Width, Height;
        internal byte[] Regions, Detail;

        /// <summary>A family's map, or null for one without an
        /// atlas.</summary>
        internal static ShellAtlasMap For(string family, ShellAtlas atlas)
        {
            if (Of(family) is not { Regions: not null, Detail: not null } art) return null;
            try
            {
                byte[] regions = Gray(art.Regions, out int width, out int height), detail = Gray(art.Detail, out int across, out int down);
                return regions == null || detail == null || across != width || down != height ? null
                    : new ShellAtlasMap { Width = width, Height = height, Regions = regions, Detail = detail };
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
        }

        /// <summary>One of the gray pictures, a byte for each texel.</summary>
        static byte[] Gray(string file, out int width, out int height)
        {
            width = height = 0;
            BitmapSource picture = BoundedBitmap.FromBytes(File.ReadAllBytes(Path.Combine(Folder, Path.GetFileName(file))), 4096, 4096, scaleUp: false);
            if (picture == null) return null;
            if (picture.Format != PixelFormats.Bgra32) picture = new FormatConvertedBitmap(picture, PixelFormats.Bgra32, null, 0);
            (width, height) = (picture.PixelWidth, picture.PixelHeight);
            var texels = new byte[width * height * 4];
            picture.CopyPixels(texels, width * 4, 0);
            var gray = new byte[width * height];
            for (int i = 0; i < gray.Length; i++) gray[i] = texels[i * 4];
            return gray;
        }
    }
}
