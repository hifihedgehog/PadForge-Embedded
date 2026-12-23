// Icon files for BoxPictures. Skia decodes the pictures in an icon, and takes
// the first of the largest size. Windows gives the one with the most colors
// first, which PadForge then takes (Common/Crosshairs/CrosshairPictures.cs). An
// older icon often holds a size in 16 colors, in 256 and in all of them. An
// icon of 32 bits may also carry an empty alpha channel and say by its mask
// alone what is clear, and Windows goes by the mask then.
using System;

namespace BoxModel
{
    static class BoxIcons
    {
        const int Head = 6, Entry = 16, DibHead = 40;

        internal static bool Is(byte[] file) =>
            file.Length > Head + Entry && file[0] == 0 && file[1] == 0 && file[2] is 1 or 2 && file[3] == 0 && U16(file, 4) > 0;

        static int U16(byte[] file, int at) => file[at] | file[at + 1] << 8;

        static uint U32(byte[] file, int at) => (uint)(U16(file, at) | U16(file, at + 2) << 16);

        static bool IsPng(byte[] file, int at) => U32(file, at) == 0x474E5089;

        /// <summary>The icon with its largest picture alone, and among pictures
        /// of one size with the one of the most colors. Pictures that run past
        /// the file's end do not count.</summary>
        internal static byte[] Best(byte[] file)
        {
            int best = -1, count = U16(file, 4);
            long most = 0;
            for (int i = 0; i < count && Head + (i + 1) * Entry <= file.Length; i++)
            {
                int entry = Head + i * Entry;
                uint length = U32(file, entry + 8), at = U32(file, entry + 12);
                if (length < DibHead || (long)at + length > file.Length) continue;
                int p = (int)at;
                bool png = IsPng(file, p);
                long width = png ? (uint)(file[p + 18] << 8 | file[p + 19]) : U32(file, p + 4);
                long height = png ? (uint)(file[p + 22] << 8 | file[p + 23]) : U32(file, p + 8) / 2;
                long rank = width * height << 8 | (uint)(png ? 32 : Math.Min(255, U16(file, p + 14)));
                if (rank > most) (best, most) = (entry, rank);
            }
            if (best < 0) return file;
            int size = (int)U32(file, best + 8);
            var one = new byte[Head + Entry + size];
            (one[2], one[4]) = (1, 1);
            Array.Copy(file, best, one, Head, 12);
            one[Head + 12] = Head + Entry;
            Array.Copy(file, U32(file, best + 12), one, Head + Entry, size);
            return one;
        }

        /// <summary>Gives the pixels of an icon out of <see cref="Best"/> the
        /// alpha its mask states, when its own alpha is empty.</summary>
        internal static void ByMask(byte[] icon, byte[] pixels, int width, int height)
        {
            const int dib = Head + Entry;
            long colors = dib + DibHead, mask = colors + 4L * width * height;
            int row = (width + 31) / 32 * 4;
            if (IsPng(icon, dib) || U32(icon, dib) != DibHead || U16(icon, dib + 14) != 32 || mask + (long)row * height > icon.Length) return;
            for (int i = 3; i < pixels.Length; i += 4) if (pixels[i] != 0) return;
            // Both run from the last row up.
            for (int y = 0; y < height; y++)
                for (int x = 0; x < width; x++)
                {
                    int up = height - 1 - y, d = (y * width + x) * 4;
                    if ((icon[mask + up * row + x / 8] >> 7 - x % 8 & 1) != 0) continue;
                    Array.Copy(icon, colors + (up * (long)width + x) * 4, pixels, d, 3);
                    pixels[d + 3] = 255;
                }
        }
    }
}
