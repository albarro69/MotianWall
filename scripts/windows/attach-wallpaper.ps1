param(
  [Parameter(Mandatory = $true)]
  [Int64]$Hwnd
)

$source = @"
using System;
using System.Runtime.InteropServices;
using System.Text;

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

    private struct DesktopTarget
    {
        public IntPtr Parent;
        public IntPtr IconHost;
        public IntPtr IconView;
        public IntPtr WorkerBehindIcons;
        public IntPtr InsertAfter;
        public bool RequiresLayeredChild;
        public string Mode;
    }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr FindWindowEx(IntPtr parentHandle, IntPtr childAfter, string className, string windowTitle);

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumWindowsProc enumProc, IntPtr lParam);

    [DllImport("user32.dll", CharSet = CharSet.Auto)]
    private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr SetParent(IntPtr hWndChild, IntPtr hWndNewParent);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr GetParent(IntPtr hWnd);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int x, int y, int cx, int cy, uint flags);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool GetWindowRect(IntPtr hWnd, out Rect rect);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern int GetWindowLong(IntPtr hWnd, int index);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern int SetWindowLong(IntPtr hWnd, int index, int newLong);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool SetLayeredWindowAttributes(IntPtr hwnd, uint crKey, byte bAlpha, uint dwFlags);

    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr hWnd, int command);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool IsWindow(IntPtr hWnd);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam, uint flags, uint timeout, out IntPtr result);

    private static readonly IntPtr HWND_TOP = IntPtr.Zero;
    private static readonly IntPtr HWND_BOTTOM = new IntPtr(1);
    private const uint WM_SPAWN_WORKER = 0x052C;
    private const uint SMTO_NORMAL = 0;
    private const uint SWP_NOSIZE = 0x0001;
    private const uint SWP_NOMOVE = 0x0002;
    private const uint SWP_NOACTIVATE = 0x0010;
    private const uint SWP_SHOWWINDOW = 0x0040;
    private const int GWL_STYLE = -16;
    private const int GWL_EXSTYLE = -20;
    private const int WS_CHILD = 0x40000000;
    private const int WS_VISIBLE = 0x10000000;
    private const int WS_POPUP = unchecked((int)0x80000000);
    private const int WS_EX_LAYERED = 0x00080000;
    private const int WS_EX_TOOLWINDOW = 0x00000080;
    private const int WS_EX_APPWINDOW = 0x00040000;
    private const int WS_EX_NOACTIVATE = 0x08000000;
    private const int WS_EX_NOREDIRECTIONBITMAP = 0x00200000;
    private const uint LWA_ALPHA = 0x00000002;
    private const int SW_SHOWNA = 8;

    private static void ThrowLastError(string operation)
    {
        int code = Marshal.GetLastWin32Error();
        throw new InvalidOperationException(operation + " fallo. Win32=" + code);
    }

    private static string ClassName(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero)
        {
            return "null";
        }

        var builder = new StringBuilder(256);
        GetClassName(hwnd, builder, builder.Capacity);
        return builder.ToString();
    }

    private static void SpawnWorker(IntPtr progman)
    {
        IntPtr ignored;
        SendMessageTimeout(progman, WM_SPAWN_WORKER, new IntPtr(0xD), new IntPtr(1), SMTO_NORMAL, 1000, out ignored);
    }

    private static DesktopTarget FindDesktopTarget(IntPtr progman)
    {
        IntPtr workerWithIcons = IntPtr.Zero;
        IntPtr workerBehindIcons = IntPtr.Zero;
        IntPtr shellView = FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
        if (shellView != IntPtr.Zero)
        {
            workerWithIcons = progman;
        }

        EnumWindows((topHandle, lParam) =>
        {
            IntPtr view = FindWindowEx(topHandle, IntPtr.Zero, "SHELLDLL_DefView", null);
            if (view != IntPtr.Zero)
            {
                workerWithIcons = topHandle;
                shellView = view;
                IntPtr nextWorker = FindWindowEx(IntPtr.Zero, topHandle, "WorkerW", null);
                if (nextWorker != IntPtr.Zero)
                {
                    workerBehindIcons = nextWorker;
                }
            }
            return true;
        }, IntPtr.Zero);

        bool raisedDesktop = (GetWindowLong(progman, GWL_EXSTYLE) & WS_EX_NOREDIRECTIONBITMAP) == WS_EX_NOREDIRECTIONBITMAP;
        if (raisedDesktop && shellView != IntPtr.Zero)
        {
            workerBehindIcons = FindWindowEx(progman, IntPtr.Zero, "WorkerW", null);
            return new DesktopTarget
            {
                Parent = progman,
                IconHost = workerWithIcons != IntPtr.Zero ? workerWithIcons : progman,
                IconView = shellView,
                WorkerBehindIcons = workerBehindIcons,
                InsertAfter = shellView,
                RequiresLayeredChild = true,
                Mode = "raised-desktop-layered-shellview"
            };
        }

        if (workerWithIcons != IntPtr.Zero)
        {
            IntPtr blankWorker = workerBehindIcons != IntPtr.Zero
                ? workerBehindIcons
                : FindWindowEx(IntPtr.Zero, workerWithIcons, "WorkerW", null);
            if (blankWorker != IntPtr.Zero)
            {
                return new DesktopTarget
                {
                    Parent = blankWorker,
                    IconHost = workerWithIcons,
                    IconView = shellView,
                    WorkerBehindIcons = blankWorker,
                    InsertAfter = HWND_BOTTOM,
                    RequiresLayeredChild = false,
                    Mode = "blank-workerw-behind-icons"
                };
            }

            return new DesktopTarget
            {
                Parent = workerWithIcons,
                IconHost = workerWithIcons,
                IconView = shellView,
                WorkerBehindIcons = IntPtr.Zero,
                InsertAfter = HWND_BOTTOM,
                RequiresLayeredChild = false,
                Mode = "icon-host-bottom-fallback"
            };
        }

        return new DesktopTarget
        {
            Parent = progman,
            IconHost = IntPtr.Zero,
            IconView = IntPtr.Zero,
            WorkerBehindIcons = IntPtr.Zero,
            InsertAfter = HWND_BOTTOM,
            RequiresLayeredChild = false,
            Mode = "progman-fallback"
        };
    }

    private static void RepairDesktopZOrder(DesktopTarget target)
    {
        if (target.Parent == IntPtr.Zero)
        {
            return;
        }

        if (target.IconHost != IntPtr.Zero && target.IconHost != target.Parent)
        {
            SetWindowPos(target.Parent, target.IconHost, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
            SetWindowPos(target.IconHost, HWND_TOP, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
            return;
        }

        if (target.RequiresLayeredChild)
        {
            if (target.WorkerBehindIcons != IntPtr.Zero)
            {
                SetWindowPos(target.WorkerBehindIcons, HWND_BOTTOM, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
            }
            if (target.IconView != IntPtr.Zero)
            {
                SetWindowPos(target.IconView, HWND_TOP, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
            }
            return;
        }

        SetWindowPos(target.Parent, HWND_BOTTOM, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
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
        DesktopTarget target = FindDesktopTarget(progman);
        if (target.Parent == IntPtr.Zero || !IsWindow(target.Parent))
        {
            throw new InvalidOperationException("No se encontro una capa valida del escritorio.");
        }
        RepairDesktopZOrder(target);

        Rect rect;
        if (!GetWindowRect(wallpaperHwnd, out rect))
        {
            ThrowLastError("GetWindowRect wallpaper");
        }

        Rect parentRect;
        if (!GetWindowRect(target.Parent, out parentRect))
        {
            ThrowLastError("GetWindowRect parent");
        }

        int width = Math.Max(1, rect.Right - rect.Left);
        int height = Math.Max(1, rect.Bottom - rect.Top);
        int childX = rect.Left - parentRect.Left;
        int childY = rect.Top - parentRect.Top;

        bool parentAlreadySet = GetParent(wallpaperHwnd) == target.Parent;
        if (!parentAlreadySet && SetParent(wallpaperHwnd, target.Parent) == IntPtr.Zero)
        {
            int code = Marshal.GetLastWin32Error();
            if (code != 0)
            {
                throw new InvalidOperationException("SetParent fallo. Win32=" + code);
            }
        }

        int style = GetWindowLong(wallpaperHwnd, GWL_STYLE);
        SetWindowLong(wallpaperHwnd, GWL_STYLE, (style & ~WS_POPUP) | WS_CHILD | WS_VISIBLE);

        int exStyle = GetWindowLong(wallpaperHwnd, GWL_EXSTYLE);
        int nextExStyle = (exStyle & ~WS_EX_APPWINDOW) | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE;
        if (target.RequiresLayeredChild)
        {
            nextExStyle |= WS_EX_LAYERED;
        }
        SetWindowLong(wallpaperHwnd, GWL_EXSTYLE, nextExStyle);
        if (target.RequiresLayeredChild && !SetLayeredWindowAttributes(wallpaperHwnd, 0, 255, LWA_ALPHA))
        {
            ThrowLastError("SetLayeredWindowAttributes");
        }

        ShowWindow(wallpaperHwnd, SW_SHOWNA);
        IntPtr insertAfter = target.InsertAfter != IntPtr.Zero ? target.InsertAfter : HWND_BOTTOM;
        if (!SetWindowPos(wallpaperHwnd, insertAfter, childX, childY, width, height, SWP_NOACTIVATE | SWP_SHOWWINDOW))
        {
            ThrowLastError("SetWindowPos wallpaper");
        }

        if (target.IconView != IntPtr.Zero && target.Parent != IntPtr.Zero)
        {
            SetWindowPos(target.IconView, HWND_TOP, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
        }

        return "Wallpaper anclado al escritorio. Target=" + target.Parent.ToInt64() +
            " TargetClass=" + ClassName(target.Parent) +
            " IconHost=" + target.IconHost.ToInt64() +
            " IconHostClass=" + ClassName(target.IconHost) +
            " WorkerBehindIcons=" + target.WorkerBehindIcons.ToInt64() +
            " InsertAfter=" + insertAfter.ToInt64() +
            " Mode=" + target.Mode +
            " ParentAlreadySet=" + parentAlreadySet +
            " Bounds=" + rect.Left + "," + rect.Top + "," + width + "x" + height +
            " ParentBounds=" + parentRect.Left + "," + parentRect.Top + "," + (parentRect.Right - parentRect.Left) + "x" + (parentRect.Bottom - parentRect.Top);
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
