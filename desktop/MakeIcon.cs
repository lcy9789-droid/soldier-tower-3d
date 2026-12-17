using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;

class MakeIcon
{
    static void Main(string[] args)
    {
        if (args.Length < 2) return;
        string srcPath = args[0];
        string dstPath = args[1];

        using (var src = Image.FromFile(srcPath))
        using (var bmp = new Bitmap(256, 256, PixelFormat.Format32bppArgb))
        using (var g = Graphics.FromImage(bmp))
        {
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.SmoothingMode = SmoothingMode.HighQuality;
            g.DrawImage(src, 0, 0, 256, 256);

            using (var pngMs = new MemoryStream())
            {
                bmp.Save(pngMs, ImageFormat.Png);
                byte[] pngBytes = pngMs.ToArray();

                // Write modern PNG-compressed 256x256 Windows .ico file
                using (var fs = new FileStream(dstPath, FileMode.Create, FileAccess.Write))
                using (var bw = new BinaryWriter(fs))
                {
                    bw.Write((ushort)0);      // Reserved
                    bw.Write((ushort)1);      // Type: ICO
                    bw.Write((ushort)1);      // Image count: 1
                    bw.Write((byte)0);        // Width: 0 means 256
                    bw.Write((byte)0);        // Height: 0 means 256
                    bw.Write((byte)0);        // Color palette
                    bw.Write((byte)0);        // Reserved
                    bw.Write((ushort)1);      // Color planes
                    bw.Write((ushort)32);     // Bits per pixel
                    bw.Write((uint)pngBytes.Length);
                    bw.Write((uint)22);       // Offset to image data (6 + 16)
                    bw.Write(pngBytes);
                }
            }
        }
        Console.WriteLine("ICO generated: " + dstPath);
    }
}
