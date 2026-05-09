$source = @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class MotionWallFullscreenBridge
{
    [StructLayout(LayoutKind.Sequential)]
    private struct RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
    private struct MONITORINFO
    {
        public int cbSize;
        public RECT rcMonitor;
        public RECT rcWork;
        public uint dwFlags;
    }

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);

    [DllImport("user32.dll")]
    private static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);

    [DllImport("user32.dll")]
    private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO monitorInfo);

    [DllImport("user32.dll", CharSet = CharSet.Auto)]
    private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    private const uint MONITOR_DEFAULTTONEAREST = 2;

    public static bool IsForegroundFullscreen()
    {
        IntPtr foreground = GetForegroundWindow();
        if (foreground == IntPtr.Zero)
        {
            return false;
        }

        if (!IsWindowVisible(foreground))
        {
            return false;
        }

        var className = new StringBuilder(256);
        GetClassName(foreground, className, className.Capacity);
        string cls = className.ToString();
        if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "Shell_SecondaryTrayWnd")
        {
            return false;
        }

        RECT windowRect;
        if (!GetWindowRect(foreground, out windowRect))
        {
            return false;
        }

        IntPtr monitor = MonitorFromWindow(foreground, MONITOR_DEFAULTTONEAREST);
        if (monitor == IntPtr.Zero)
        {
            return false;
        }

        var monitorInfo = new MONITORINFO();
        monitorInfo.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
        if (!GetMonitorInfo(monitor, ref monitorInfo))
        {
            return false;
        }

        int tolerance = 3;
        return Math.Abs(windowRect.Left - monitorInfo.rcMonitor.Left) <= tolerance
            && Math.Abs(windowRect.Top - monitorInfo.rcMonitor.Top) <= tolerance
            && Math.Abs(windowRect.Right - monitorInfo.rcMonitor.Right) <= tolerance
            && Math.Abs(windowRect.Bottom - monitorInfo.rcMonitor.Bottom) <= tolerance;
    }
}
"@

try {
  Add-Type -TypeDefinition $source -Language CSharp
  [MotionWallFullscreenBridge]::IsForegroundFullscreen()
  exit 0
}
catch {
  Write-Error $_.Exception.Message
  exit 1
}
