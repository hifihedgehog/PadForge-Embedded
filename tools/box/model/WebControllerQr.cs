// The Web Controller's QR codes on the box. PadForge draws each as a frozen
// 8-bit gray bitmap (WebControllerServer.RenderQr, 1166-1195) and binds an
// Image to it (ExtrasPage.xaml 586-593 and 781-787 at bb59658c8). The page cannot read the
// box's ImageSource, so the Dashboard carries each code beside it as a PNG
// made from PadForge's own pixels.
using System;
using System.IO;
using System.IO.Compression;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace PadForge.ViewModels
{
    public partial class DashboardViewModel
    {
        bool _qrPngFollowed;

        /// <summary>WebControllerQr as a PNG data address, or null while there
        /// is no code.</summary>
        public string WebControllerQrPng => BoxModel.Png.DataUrl(WebControllerQr as BitmapSource);

        /// <summary>WebControllerPlainQr as a PNG data address, or null while
        /// there is no code.</summary>
        public string WebControllerPlainQrPng => BoxModel.Png.DataUrl(WebControllerPlainQr as BitmapSource);

        /// <summary>Raises each PNG when its code changes. Once for the box's
        /// root (PageRoot).</summary>
        internal void FollowQrPng()
        {
            if (_qrPngFollowed) return;
            _qrPngFollowed = true;
            PropertyChanged += (_, e) =>
            {
                if (e.PropertyName == nameof(WebControllerQr)) OnPropertyChanged(nameof(WebControllerQrPng));
                else if (e.PropertyName == nameof(WebControllerPlainQr)) OnPropertyChanged(nameof(WebControllerPlainQrPng));
            };
        }
    }
}

namespace BoxModel
{
    /// <summary>A PNG of an 8-bit gray bitmap, the format PadForge's QR codes
    /// take: the signature, IHDR, one IDAT of rows each led by filter 0, and
    /// IEND, each chunk with its CRC-32 (the PNG specification, sections 5.2
    /// to 5.6, 11.2.2 and 11.2.4).</summary>
    internal static class Png
    {
        internal static string DataUrl(BitmapSource bitmap)
        {
            byte[] png = Encode(bitmap);
            return png == null ? null : "data:image/png;base64," + Convert.ToBase64String(png);
        }

        internal static byte[] Encode(BitmapSource bitmap)
        {
            if (bitmap == null || bitmap.Pixels == null || !bitmap.Format.Equals(PixelFormats.Gray8)) return null;
            int w = bitmap.PixelWidth, h = bitmap.PixelHeight, stride = bitmap.Stride;
            if (w <= 0 || h <= 0 || stride < w || bitmap.Pixels.Length < stride * (h - 1) + w) return null;
            using var rows = new MemoryStream();
            using (var z = new ZLibStream(rows, CompressionLevel.Optimal, leaveOpen: true))
            {
                for (int y = 0; y < h; y++)
                {
                    z.WriteByte(0);
                    z.Write(bitmap.Pixels, y * stride, w);
                }
            }
            using var png = new MemoryStream();
            png.Write(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 });
            var head = new byte[13];
            BigEndian(head, 0, w);
            BigEndian(head, 4, h);
            head[8] = 8;
            Chunk(png, "IHDR", head);
            Chunk(png, "IDAT", rows.ToArray());
            Chunk(png, "IEND", Array.Empty<byte>());
            return png.ToArray();
        }

        static void Chunk(Stream png, string type, byte[] data)
        {
            var length = new byte[4];
            BigEndian(length, 0, data.Length);
            png.Write(length);
            var typed = new byte[4 + data.Length];
            for (int i = 0; i < 4; i++) typed[i] = (byte)type[i];
            Buffer.BlockCopy(data, 0, typed, 4, data.Length);
            png.Write(typed);
            var crc = new byte[4];
            BigEndian(crc, 0, (int)Crc32(typed));
            png.Write(crc);
        }

        static void BigEndian(byte[] into, int at, int value)
        {
            into[at] = (byte)(value >> 24);
            into[at + 1] = (byte)(value >> 16);
            into[at + 2] = (byte)(value >> 8);
            into[at + 3] = (byte)value;
        }

        static readonly uint[] s_table = Table();

        static uint[] Table()
        {
            var t = new uint[256];
            for (uint n = 0; n < 256; n++)
            {
                uint c = n;
                for (int k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xEDB88320u ^ (c >> 1) : c >> 1;
                t[n] = c;
            }
            return t;
        }

        static uint Crc32(byte[] bytes)
        {
            uint c = 0xFFFFFFFFu;
            foreach (byte b in bytes) c = s_table[(c ^ b) & 0xFF] ^ (c >> 8);
            return c ^ 0xFFFFFFFFu;
        }
    }
}
