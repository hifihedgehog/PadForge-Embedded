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
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;

namespace BoxModel
{
    static class BoxTiff
    {
        /// <summary>One picture of a file, as its directory describes it.</summary>
        sealed class Page
        {
            internal int Width, Height, Turn, Bits = 1, Samples = 1, Color, Packing = 1, Extra;
            internal bool Apart, Differences;
            // A strip is a block as wide as the picture.
            internal int BlockWidth, BlockHeight;
            internal long[] Starts, Lengths, Palette;
        }

        /// <summary>Whether a file starts as a TIFF does.</summary>
        internal static bool Is(byte[] file) => file.Length > 8
            && (file[0] == 'I' && file[1] == 'I' && file[2] == 42 && file[3] == 0 || file[0] == 'M' && file[1] == 'M' && file[2] == 0 && file[3] == 42);

        /// <summary>The size of the file's largest picture and how it stands
        /// (BoxPictures.Picture.Turn), or zeros when this reads none of
        /// them.</summary>
        internal static (int Width, int Height, int Turn) SizeOf(byte[] file)
        {
            try { return Largest(file) is { } page ? (page.Width, page.Height, page.Turn) : default; }
            catch (Exception e) when (Broken(e)) { return default; }
        }

        /// <summary>The largest picture as straight Bgra32.</summary>
        internal static byte[] Decode(byte[] file)
        {
            try { return Pixels(file, Largest(file) ?? throw new FileFormatException("The TIFF holds no picture the box reads.")); }
            catch (Exception e) when (Broken(e)) { throw new FileFormatException("The TIFF does not decode: " + e.GetType().Name + "."); }
        }

        // What a file's lists may hold beyond the file's own size: directories
        // may share a palette.
        const int SharedLists = 1 << 17;

        static bool Broken(Exception e) =>
            e is IndexOutOfRangeException or ArgumentException or OverflowException or InvalidDataException or IOException;

        // The most strips or tiles, since each has its price however little it
        // holds: the largest picture in tiles of 16 by 16, the smallest there
        // are. No list of use here is longer.
        const long MostBlocks = BoxPictures.PixelBudget / 256;

        // The most pixels that tiles may hold beside the picture: as many as a
        // column of tiles of 256 by 256 along a picture of 65536 rows.
        const long MostBeside = 256 << 16;

        // ---- The directory ----

        static int U16(byte[] file, long at) => file[0] == 'I' ? file[at] | file[at + 1] << 8 : file[at] << 8 | file[at + 1];

        static long U32(byte[] file, long at) => file[0] == 'I'
            ? (uint)U16(file, at) | (long)U16(file, at + 2) << 16 : (long)U16(file, at) << 16 | (uint)U16(file, at + 2);

        static Page Largest(byte[] file)
        {
            Page largest = null;
            long at = U32(file, 4), left = (long)file.Length + SharedLists;
            // Directories that run in a ring are read once.
            var seen = new HashSet<long>();
            while (at != 0 && seen.Count < 64 && seen.Add(at))
            {
                int entries = U16(file, at);
                var page = Read(file, at + 2, entries, ref left);
                if (page != null && (largest == null || (long)page.Width * page.Height > (long)largest.Width * largest.Height)) largest = page;
                long next = at + 2 + 12L * entries;
                at = next + 4 <= file.Length ? U32(file, next) : 0;
            }
            return largest;
        }

        /// <summary>An entry's list. The file's lists together hold no more
        /// than <paramref name="left"/> bytes, so a file whose entries name the
        /// same bytes over and over ends soon.</summary>
        static long[] Values(byte[] file, long entry, ref long left)
        {
            int size = U16(file, entry + 2) switch { 1 => 1, 3 => 2, 4 => 4, _ => 0 };
            long count = U32(file, entry + 4);
            if (size == 0 || count > MostBlocks || count * size > file.Length) return [];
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
                    case 274: page.Turn = one; break;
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
            long picture = (long)page.Width * page.Height;
            if (picture > BoxPictures.PixelBudget) throw new OverflowException("The picture is larger than the box decodes.");
            long across = ((long)page.Width + page.BlockWidth - 1) / page.BlockWidth, down = ((long)page.Height + page.BlockHeight - 1) / page.BlockHeight;
            int planes = page.Apart ? page.Samples : 1, each = page.Apart ? 1 : page.Samples;
            // A tile is unpacked as wide as it is, and only as far down as the
            // picture goes.
            if (across * page.BlockWidth * page.Height - picture > MostBeside || across * down * planes > MostBlocks)
                throw new OverflowException("The picture's tiles are larger or more than the box decodes.");
            var o = new byte[checked(page.Width * page.Height * 4)];
            int row = checked(page.BlockWidth * each * page.Bits + 7) / 8;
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
                        long n = p * across * down + by * across + bx;
                        // No packer writes more than twice the bytes it is
                        // given. A block that goes on holds nothing more.
                        int length = checked(row * high), packed = (int)Math.Min(page.Lengths[n], 2L * length + 1024);
                        block[p] = Unpack(page.Packing, new ArraySegment<byte>(file, (int)page.Starts[n], packed), length);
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

        static byte[] Unpack(int packing, ArraySegment<byte> from, int length)
        {
            var to = new byte[length];
            int got;
            switch (packing)
            {
                case 1:
                    from[..length].CopyTo(to, 0);
                    got = length;
                    break;
                case 5:
                    got = Lzw(from, to);
                    break;
                case 32773:
                    got = PackBits(from, to);
                    break;
                default:
                    using (var packed = new ZLibStream(new MemoryStream(from.Array, from.Offset, from.Count), CompressionMode.Decompress))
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
