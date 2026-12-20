using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Windows.Forms;

namespace VoiceCompanion {
    public static class CaptureSave {
        // Check compiles this type only. Screen access occurs only in CapturePrimary.
        public static void CapturePrimary(string output) {
            var primary = Screen.PrimaryScreen;
            if (primary == null) throw new InvalidOperationException("No interactive primary display.");
            var bounds = primary.Bounds;
            if (bounds.Width <= 0 || bounds.Height <= 0 || bounds.Width > 32768 || bounds.Height > 32768 ||
                (long)bounds.Width * bounds.Height > 80000000) throw new InvalidOperationException("Unsupported primary display size.");
            using (var bitmap = new Bitmap(bounds.Width, bounds.Height, PixelFormat.Format24bppRgb)) {
                using (var graphics = Graphics.FromImage(bitmap)) {
                    graphics.CopyFromScreen(bounds.Left, bounds.Top, 0, 0, bounds.Size, CopyPixelOperation.SourceCopy);
                }
                using (var file = new FileStream(output, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {
                    bitmap.Save(file, ImageFormat.Jpeg);
                }
            }
        }
    }
}
