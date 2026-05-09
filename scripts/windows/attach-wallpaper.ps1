param(
  [Parameter(Mandatory = $true)]
  [Int64]$Hwnd
)

$source = @"
using System;
using System.Runtime.InteropServices;

public static class MotionWallDesktopBridge
{
    private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential)]
    private struct Rect
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr FindWindowEx(IntPtr parentHandle, IntPtr childAfter, string className, string windowTitle);

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumWindowsProc enumProc, IntPtr lParam);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr SetParent(IntPtr hWndChild, IntPtr hWndNewParent);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int x, int y, int cx, int cy, uint flags);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool GetWindowRect(IntPtr hWnd, out Rect rect);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern int GetWindowLong(IntPtr hWnd, int index);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern int SetWindowLong(IntPtr hWnd, int index, int newLong);

    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr hWnd, int command);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool IsWindow(IntPtr hWnd);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam, uint flags, uint timeout, out IntPtr result);

    private static readonly IntPtr HWND_BOTTOM = new IntPtr(1);
    private const uint WM_SPAWN_WORKER = 0x052C;
    private const uint SMTO_NORMAL = 0;
    private const uint SWP_NOSIZE = 0x0001;
    private const uint SWP_NOMOVE = 0x0002;
    private const uint SWP_NOACTIVATE = 0x0010;
    private const uint SWP_SHOWWINDOW = 0x0040;
    private const int GWL_STYLE = -16;
    private const int WS_CHILD = 0x40000000;
    private const int WS_VISIBLE = 0x10000000;
    private const int WS_POPUP = unchecked((int)0x80000000);
    private const int SW_SHOWNA = 8;

    private static void ThrowLastError(string operation)
    {
        int code = Marshal.GetLastWin32Error();
        throw new InvalidOperationException(operation + " fallo. Win32=" + code);
    }

    private static void SpawnWorker(IntPtr progman)
    {
        IntPtr ignored;
        SendMessageTimeout(progman, WM_SPAWN_WORKER, IntPtr.Zero, IntPtr.Zero, SMTO_NORMAL, 1000, out ignored);
        SendMessageTimeout(progman, WM_SPAWN_WORKER, new IntPtr(0xD), IntPtr.Zero, SMTO_NORMAL, 1000, out ignored);
        SendMessageTimeout(progman, WM_SPAWN_WORKER, new IntPtr(0xD), new IntPtr(1), SMTO_NORMAL, 1000, out ignored);
    }

    public static string Attach(long hwndValue)
    {
        IntPtr wallpaperHwnd = new IntPtr(hwndValue);
        if (wallpaperHwnd == IntPtr.Zero || !IsWindow(wallpaperHwnd))
        {
            throw new InvalidOperationException("HWND invalido.");
        }

        IntPtr progman = FindWindow("Progman", null);
        if (progman == IntPtr.Zero)
        {
            throw new InvalidOperationException("No se encontro la ventana Progman del escritorio.");
        }

        SpawnWorker(progman);

        IntPtr workerWithIcons = IntPtr.Zero;
        IntPtr workerBehindIcons = IntPtr.Zero;
        EnumWindows((topHandle, lParam) =>
        {
            IntPtr shellView = FindWindowEx(topHandle, IntPtr.Zero, "SHELLDLL_DefView", null);
            if (shellView != IntPtr.Zero)
            {
                workerWithIcons = topHandle;
                IntPtr worker = FindWindowEx(IntPtr.Zero, topHandle, "WorkerW", null);
                if (worker != IntPtr.Zero)
                {
                    workerBehindIcons = worker;
                }
            }
            return true;
        }, IntPtr.Zero);

        IntPtr target = workerBehindIcons != IntPtr.Zero
            ? workerBehindIcons
            : (workerWithIcons != IntPtr.Zero ? workerWithIcons : progman);

        Rect rect;
        if (!GetWindowRect(wallpaperHwnd, out rect))
        {
            ThrowLastError("GetWindowRect");
        }

        int width = Math.Max(1, rect.Right - rect.Left);
        int height = Math.Max(1, rect.Bottom - rect.Top);

        if (SetParent(wallpaperHwnd, target) == IntPtr.Zero)
        {
            int code = Marshal.GetLastWin32Error();
            if (code != 0)
            {
                throw new InvalidOperationException("SetParent fallo. Win32=" + code);
            }
        }

        int style = GetWindowLong(wallpaperHwnd, GWL_STYLE);
        SetWindowLong(wallpaperHwnd, GWL_STYLE, (style & ~WS_POPUP) | WS_CHILD | WS_VISIBLE);
        ShowWindow(wallpaperHwnd, SW_SHOWNA);
        if (!SetWindowPos(wallpaperHwnd, HWND_BOTTOM, rect.Left, rect.Top, width, height, SWP_NOACTIVATE | SWP_SHOWWINDOW))
        {
            ThrowLastError("SetWindowPos");
        }

        return "Wallpaper anclado al escritorio. Target=" + target.ToInt64() + " Bounds=" + rect.Left + "," + rect.Top + "," + width + "x" + height;
    }
}
"@

try {
  Add-Type -TypeDefinition $source -Language CSharp
  [MotionWallDesktopBridge]::Attach($Hwnd)
  exit 0
}
catch {
  Write-Error $_.Exception.Message
  exit 1
}
