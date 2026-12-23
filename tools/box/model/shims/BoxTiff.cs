// TIFF files for BoxPictures, since Skia has no decoder for them. PadForge
// takes a TIFF for a crosshair's picture, and Windows' own decoder reads it
// there (Common/Crosshairs/CrosshairPictures.cs).
//
// The format is Adobe's TIFF 6.0 with its later codes for Deflate. This reads
// what picture editors write: gray, RGB and palette pictures of 1 to 16 bits a
// sample, with alpha or without, in strips or tiles, plain or packed by LZW,
// Deflate or PackBits. A file packed as a fax or as a JPEG gives no picture,
// and one that is cut off or damaged gives none either.
using System;
using System.IO;
using System.IO.Compression;

namespace BoxModel
{
    static class BoxTiff
    {
        /// <summary>One picture of a file, as its directory describes it.</summary>
        sealed class Page
        {
            internal int Width, Height, Bits = 1, Samples = 1, Color, Packing = 1, Extra;
            internal bool Apart, Differences;
            // A strip is a block as wide as the picture.
            internal int BlockWidth, BlockHeight;
            internal long[] Starts, Lengths, Palette;
        }

        /// <summary>Whether a file starts as a TIFF does.</summary>
        internal static bool Is(byte[] file) => file.Length > 8
            && (file[0] == 'I' && file[1] == 'I' && file[2] == 42 && file[3] == 0 || file[0] == 'M' && file[1] == 'M' && file[2] == 0 && file[3] == 42);

        /// <summary>The size of the file's largest picture, or zeros when this
        /// reads none of them.</summary>
        internal static (int Width, int Height) SizeOf(byte[] file)
        {
            try { return Largest(file) is { } page ? (page.Width, page.Height) : default; }
            catch (Exception e) when (Broken(e)) { return default; }
        }

        /// <summary>The largest picture as straight Bgra32.</summary>
        internal static byte[] Decode(byte[] file)
        {
            try { return Pixels(file, Largest(file) ?? throw new FileFormatException("The TIFF holds no picture the box reads.")); }
            catch (Exception e) when (Broken(e)) { throw new FileFormatException("The TIFF does not decode: " + e.GetType().Name + "."); }
        }

        static bool Broken(Exception e) =>
            e is IndexOutOfRangeException or ArgumentException or OverflowException or InvalidDataException or IOException;

        /// <summary>The most tiles or strips a picture may come in: as many
        /// as the largest picture has at 16 by 16 pixels, the format's
        /// smallest tile. Each costs its own start of an unpacker.</summary>
        const long MostBlocks = BoxPictures.PixelBudget >> 8;

        // ---- The directory ----

        static int U16(byte[] file, long at) => file[0] == 'I' ? file[at] | file[at + 1] << 8 : file[at] << 8 | file[at + 1];

        static long U32(byte[] file, long at) => file[0] == 'I'
            ? (uint)U16(file, at) | (long)U16(file, at + 2) << 16 : (long)U16(file, at) << 16 | (uint)U16(file, at + 2);

        static Page Largest(byte[] file)
        {
            Page largest = null;
            // Each list of a file has bytes of its own, but for a palette or
            // the like that its pictures share. So the lists together are not
            // many times as long as the file, unless it is made to keep the
            // box at work.
            long left = 16L * file.Length;
            long at = U32(file, 4);
            // A file whose directories run in a ring ends here too.
            for (int pages = 0; at != 0 && pages < 64; pages++)
            {
                int entries = U16(file, at);
                var page = Read(file, at + 2, entries, ref left);
                if (page != null && (largest == null || (long)page.Width * page.Height > (long)largest.Width * largest.Height)) largest = page;
                long next = at + 2 + 12L * entries;
                at = next + 4 <= file.Length ? U32(file, next) : 0;
            }
            return largest;
        }

        static long[] Values(byte[] file, long entry, ref long left)
        {
            int size = U16(file, entry + 2) switch { 1 => 1, 3 => 2, 4 => 4, _ => 0 };
            long count = U32(file, entry + 4);
            // The longest list of use here gives each block of four planes.
            if (size == 0 || count > 4 * MostBlocks || count * size > file.Length) return [];
            if ((left -= count * size) < 0) throw new InvalidDataException();
            long at = count * size <= 4 ? entry + 8 : U32(file, entry + 8);
            var values = new long[count];
            for (int i = 0; i < count; i++)
                values[i] = size == 1 ? file[at + i] : size == 2 ? U16(file, at + 2 * i) : U32(file, at + 4L * i);
            return values;
        }

        /// <summary>A directory's picture, or null for one of a kind this does
        /// not read.</summary>
        static Page Read(byte[] file, long first, int entries, ref long left)
        {
            var page = new Page { Color = -1, BlockHeight = int.MaxValue };
            int predictor = 1;
            bool even = true;
            for (int i = 0; i < entries; i++)
            {
                long entry = first + 12L * i;
                var v = Values(file, entry, ref left);
                if (v.Length == 0) continue;
                int one = (int)Math.Min(int.MaxValue, v[0]);
                switch (U16(file, entry))
                {
                    case 256: page.Width = one; break;
                    case 257: page.Height = one; break;
                    case 258: page.Bits = one; even = Array.TrueForAll(v, b => b == v[0]); break;
                    case 259: page.Packing = one; break;
                    case 262: page.Color = one; break;
                    case 273: case 324: page.Starts = v; break;
                    case 277: page.Samples = one; break;
                    case 278: case 323: page.BlockHeight = one; break;
                    case 279: case 325: page.Lengths = v; break;
                    case 284: page.Apart = one == 2; break;
                    case 317: predictor = one; break;
                    case 320: page.Palette = v; break;
                    case 322: page.BlockWidth = one; break;
                    case 338: page.Extra = one; break;
                }
            }
            if (page.Width <= 0 || page.Height <= 0 || page.Starts == null || page.BlockHeight <= 0 || !even) return null;
            // Tiles have a width and a height of their own. Strips go down to
            // the picture's end.
            bool strips = page.BlockWidth <= 0;
            if (strips) (page.BlockWidth, page.BlockHeight) = (page.Width, Math.Min(page.BlockHeight, page.Height));
            else if (page.BlockHeight == int.MaxValue || page.BlockWidth > 1 << 16 || page.BlockHeight > 1 << 16) return null;
            page.Lengths ??= Array.ConvertAll(page.Starts, s => file.Length - s);
            page.Differences = predictor == 2;
            bool bits = page.Color switch
            {
                0 or 1 => page.Bits is 1 or 2 or 4 or 8 or 16 && page.Samples is 1 or 2,
                2 => page.Bits is 8 or 16 && page.Samples is 3 or 4,
                3 => page.Bits is 1 or 2 or 4 or 8 && page.Samples == 1 && page.Palette?.Length >= 3 << page.Bits,
                _ => false,
            };
            return bits && predictor is 1 or 2 && page.Packing is 1 or 5 or 8 or 32773 or 32946 && page.Lengths.Length >= page.Starts.Length ? page : null;
        }

        // ---- The pixels ----

        static byte[] Pixels(byte[] file, Page page)
        {
            if ((long)page.Width * page.Height > BoxPictures.PixelBudget) throw new OverflowException("The picture is larger than the box decodes.");
            var o = new byte[checked(page.Width * page.Height * 4)];
            int across = (page.Width + page.BlockWidth - 1) / page.BlockWidth, down = (page.Height + page.BlockHeight - 1) / page.BlockHeight;
            int planes = page.Apart ? page.Samples : 1, each = page.Apart ? 1 : page.Samples;
            int row = checked(page.BlockWidth * each * page.Bits + 7) / 8;
            // Tiles reach past the picture's edge, all of one row of them by
            // less than a tile. Tiles that together reach past it by more
            // than 16 million pixels, or that are more than any picture
            // needs, come only from a file made to keep the box at work.
            if ((long)across * page.BlockWidth * page.Height > (long)page.Width * page.Height + (16 << 20) || (long)across * down > MostBlocks)
                throw new OverflowException("The tiles are larger or more than the box decodes.");
            // A palette's values are 16 bits. Some writers put 8 there.
            bool wide = page.Palette != null && Array.Exists(page.Palette, v => v > 255);
            int colors = 1 << page.Bits;
            bool alpha = page.Color == 2 ? page.Samples == 4 : page.Samples == 2;
            var block = new byte[planes][];
            for (int by = 0; by < down; by++)
                for (int bx = 0; bx < across; bx++)
                {
                    int top = by * page.BlockHeight, left = bx * page.BlockWidth;
                    int high = Math.Min(page.BlockHeight, page.Height - top), wideHere = Math.Min(page.BlockWidth, page.Width - left);
                    for (int p = 0; p < planes; p++)
                    {
                        long n = p * (long)across * down + by * (long)across + bx;
                        block[p] = Unpack(page.Packing, file, (int)page.Starts[n], (int)page.Lengths[n], checked(row * high));
                        if (page.Differences) Add(file, block[p], row, high, each, page.Bits);
                    }
                    for (int y = 0; y < high; y++)
                        for (int x = 0; x < wideHere; x++)
                        {
                            int d = ((top + y) * page.Width + left + x) * 4;
                            int Sample(int s) => page.Apart ? One(file, block[s], y * row, x, page.Bits) : One(file, block[0], y * row, x * each + s, page.Bits);
                            int Full(int s) => page.Bits == 8 ? Sample(s) : page.Bits == 16 ? Sample(s) >> 8 : Sample(s) * 255 / (colors - 1);
                            byte r, g, b;
                            if (page.Color == 2) (r, g, b) = ((byte)Full(0), (byte)Full(1), (byte)Full(2));
                            else if (page.Color == 3)
                            {
                                int c = Sample(0), shift = wide ? 8 : 0;
                                (r, g, b) = ((byte)(page.Palette[c] >> shift), (byte)(page.Palette[c + colors] >> shift), (byte)(page.Palette[c + 2 * colors] >> shift));
                            }
                            else r = g = b = (byte)(page.Color == 0 ? 255 - Full(0) : Full(0));
                            byte a = alpha ? (byte)Full(page.Samples - 1) : (byte)255;
                            // Alpha of kind 1 has been put into the colors.
                            if (alpha && page.Extra == 1)
                                (r, g, b) = (BoxPictures.Unpremultiply(r, a), BoxPictures.Unpremultiply(g, a), BoxPictures.Unpremultiply(b, a));
                            (o[d], o[d + 1], o[d + 2], o[d + 3]) = (b, g, r, a);
                        }
                }
            return o;
        }

        /// <summary>One sample of a row, the first in a byte's upper bits.</summary>
        static int One(byte[] file, byte[] block, int row, int index, int bits) => bits switch
        {
            8 => block[row + index],
            16 => file[0] == 'I' ? block[row + 2 * index] | block[row + 2 * index + 1] << 8 : block[row + 2 * index] << 8 | block[row + 2 * index + 1],
            _ => block[row + index * bits / 8] >> 8 - bits - index * bits % 8 & (1 << bits) - 1,
        };

        /// <summary>Horizontal differencing undone: each sample is its
        /// difference from the one before it in its row.</summary>
        static void Add(byte[] file, byte[] block, int row, int high, int each, int bits)
        {
            if (bits is not (8 or 16)) throw new InvalidDataException();
            int low = file[0] == 'I' ? 0 : 1;
            for (int y = 0; y < high; y++)
            {
                int start = y * row;
                if (bits == 8)
                    for (int i = start + each; i < start + row; i++) block[i] += block[i - each];
                else
                    for (int i = start + 2 * each; i + 1 < start + row; i += 2)
                    {
                        int from = i - 2 * each;
                        int sum = (block[i + low] | block[i + 1 - low] << 8) + (block[from + low] | block[from + 1 - low] << 8);
                        (block[i + low], block[i + 1 - low]) = ((byte)sum, (byte)(sum >> 8));
                    }
            }
        }

        static byte[] Unpack(int packing, byte[] file, int start, int count, int length)
        {
            var from = file.AsSpan(start, count);
            var to = new byte[length];
            int got;
            switch (packing)
            {
                case 1:
                    from[..length].CopyTo(to);
                    got = length;
                    break;
                case 5:
                    got = Lzw(from, to);
                    break;
                case 32773:
                    got = PackBits(from, to);
                    break;
                default:
                    using (var packed = new ZLibStream(new MemoryStream(file, start, count), CompressionMode.Decompress))
                        got = packed.ReadAtLeast(to, length, throwOnEndOfStream: false);
                    break;
            }
            return got == length ? to : throw new InvalidDataException();
        }

        /// <summary>A count, then that many bytes as they are, or one byte that
        /// many times. Returns how many bytes came out.</summary>
        static int PackBits(ReadOnlySpan<byte> from, byte[] to)
        {
            int d = 0;
            for (int at = 0; at < from.Length && d < to.Length;)
            {
                int n = (sbyte)from[at++];
                if (n >= 0)
                    for (int i = 0; i <= n && at < from.Length && d < to.Length; i++) to[d++] = from[at++];
                else if (n != -128 && at < from.Length)
                {
                    byte b = from[at++];
                    for (int i = 0; i <= -n && d < to.Length; i++) to[d++] = b;
                }
            }
            return d;
        }

        /// <summary>LZW as TIFF writes it: codes from the upper bits on, 9 bits
        /// at first and one more just before the table needs it. Every string
        /// of the table is the one before it in the output and a byte more, so
        /// the table holds where each starts. Returns how many bytes came
        /// out.</summary>
        static int Lzw(ReadOnlySpan<byte> from, byte[] to)
        {
            const int Clear = 256, End = 257, Most = 4096;
            Span<int> starts = stackalloc int[Most], lengths = stackalloc int[Most];
            int at = 0, d = 0, held = 0, bits = 0, width = 9, next = End + 1, lastStart = 0, lastLength = 0;
            while (d < to.Length)
            {
                for (; bits < width; bits += 8)
                {
                    if (at >= from.Length) return d;
                    held = held << 8 | from[at++];
                }
                int code = held >> bits - width;
                bits -= width;
                held &= (1 << bits) - 1;
                if (code == End) return d;
                if (code == Clear)
                {
                    (width, next, lastLength) = (9, End + 1, 0);
                    continue;
                }
                int start = d, length = 1;
                if (code < Clear) to[d++] = (byte)code;
                else
                {
                    if (lastLength == 0 || code > next) throw new InvalidDataException();
                    bool newest = code == next;
                    int s = newest ? lastStart : starts[code];
                    length = newest ? lastLength + 1 : lengths[code];
                    for (int i = 0; i < length && d < to.Length; i++) to[d++] = to[s + i];
                }
                if (lastLength > 0 && next < Most)
                {
                    (starts[next], lengths[next]) = (lastStart, lastLength + 1);
                    next++;
                    if (next == (1 << width) - 1 && width < 12) width++;
                }
                (lastStart, lastLength) = (start, length);
            }
            return d;
        }
    }
}
