param(
  [Parameter(Mandatory = $true)]
  [string]$Path,

  [ValidateSet("fill", "fit", "stretch", "center", "tile", "span")]
  [string]$Style = "fill"
)

$source = @"
using System;
using System.IO;
using System.Runtime.InteropServices;
using Microsoft.Win32;

public static class MotionWallStaticWallpaperBridge
{
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool SystemParametersInfo(uint uiAction, uint uiParam, string pvParam, uint fWinIni);

    private const uint SPI_SETDESKWALLPAPER = 20;
    private const uint SPIF_UPDATEINIFILE = 0x01;
    private const uint SPIF_SENDCHANGE = 0x02;

    public static string Apply(string inputPath, string style)
    {
        if (String.IsNullOrWhiteSpace(inputPath))
        {
            throw new InvalidOperationException("No se recibio ruta de imagen.");
        }

        string fullPath = System.IO.Path.GetFullPath(inputPath);
        if (!File.Exists(fullPath))
        {
            throw new FileNotFoundException("No existe la imagen indicada.", fullPath);
        }

        string extension = System.IO.Path.GetExtension(fullPath).ToLowerInvariant();
        if (extension != ".jpg" && extension != ".jpeg" && extension != ".png" && extension != ".bmp" && extension != ".dib")
        {
            throw new InvalidOperationException("Windows solo acepta imagenes estaticas como wallpaper del sistema. Formato recibido: " + extension);
        }

        ApplyStyle(style);

        bool ok = SystemParametersInfo(
            SPI_SETDESKWALLPAPER,
            0,
            fullPath,
            SPIF_UPDATEINIFILE | SPIF_SENDCHANGE
        );

        if (!ok)
        {
            int code = Marshal.GetLastWin32Error();
            throw new InvalidOperationException("SystemParametersInfo(SPI_SETDESKWALLPAPER) fallo. Win32=" + code);
        }

        return "Wallpaper estatico aplicado en Windows. Path=" + fullPath + " Style=" + style;
    }

    private static void ApplyStyle(string style)
    {
        using (RegistryKey key = Registry.CurrentUser.CreateSubKey(@"Control Panel\Desktop"))
        {
            if (key == null)
            {
                throw new InvalidOperationException("No se pudo abrir HKCU\\Control Panel\\Desktop.");
            }

            switch ((style ?? "fill").ToLowerInvariant())
            {
                case "fit":
                    key.SetValue("WallpaperStyle", "6");
                    key.SetValue("TileWallpaper", "0");
                    break;
                case "stretch":
                    key.SetValue("WallpaperStyle", "2");
                    key.SetValue("TileWallpaper", "0");
                    break;
                case "center":
                    key.SetValue("WallpaperStyle", "0");
                    key.SetValue("TileWallpaper", "0");
                    break;
                case "tile":
                    key.SetValue("WallpaperStyle", "0");
                    key.SetValue("TileWallpaper", "1");
                    break;
                case "span":
                    key.SetValue("WallpaperStyle", "22");
                    key.SetValue("TileWallpaper", "0");
                    break;
                default:
                    key.SetValue("WallpaperStyle", "10");
                    key.SetValue("TileWallpaper", "0");
                    break;
            }
        }
    }
}
"@

try {
  Add-Type -TypeDefinition $source -Language CSharp
  [MotionWallStaticWallpaperBridge]::Apply($Path, $Style)
  exit 0
}
catch {
  Write-Error $_.Exception.Message
  exit 1
}
