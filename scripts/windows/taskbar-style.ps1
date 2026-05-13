param(
  [Parameter(Mandatory = $true)]
  [ValidateSet("normal", "transparent", "blur", "acrylic")]
  [string]$Style
)

$source = @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class MotionWallTaskbarBridge
{
    private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumWindowsProc enumProc, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern bool EnumChildWindows(IntPtr hWndParent, EnumWindowsProc enumProc, IntPtr lParam);

    [DllImport("user32.dll", CharSet = CharSet.Auto)]
    private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern int SetWindowCompositionAttribute(IntPtr hwnd, ref WindowCompositionAttributeData data);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int x, int y, int cx, int cy, uint flags);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool RedrawWindow(IntPtr hWnd, IntPtr lprcUpdate, IntPtr hrgnUpdate, uint flags);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool PostMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);

    [DllImport("dwmapi.dll")]
    private static extern int DwmExtendFrameIntoClientArea(IntPtr hwnd, ref Margins margins);

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int dwAttribute, ref int pvAttribute, int cbAttribute);

    [DllImport("dwmapi.dll")]
    private static extern int DwmFlush();

    private enum AccentState
    {
        ACCENT_DISABLED = 0,
        ACCENT_ENABLE_GRADIENT = 1,
        ACCENT_ENABLE_TRANSPARENTGRADIENT = 2,
        ACCENT_ENABLE_BLURBEHIND = 3,
        ACCENT_ENABLE_ACRYLICBLURBEHIND = 4
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct AccentPolicy
    {
        public AccentState AccentState;
        public int AccentFlags;
        public int GradientColor;
        public int AnimationId;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct WindowCompositionAttributeData
    {
        public int Attribute;
        public IntPtr Data;
        public int SizeOfData;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Margins
    {
        public int Left;
        public int Right;
        public int Top;
        public int Bottom;
    }

    private const int WCA_ACCENT_POLICY = 19;
    private const int WM_DWMCOMPOSITIONCHANGED = 0x031E;
    private const int WM_SETTINGCHANGE = 0x001A;
    private const int DWMWA_USE_HOSTBACKDROPBRUSH = 17;
    private const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
    private const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
    private const int DWMWA_BORDER_COLOR = 34;
    private const int DWMWA_CAPTION_COLOR = 35;
    private const int DWMWA_TEXT_COLOR = 36;
    private const int DWMWA_SYSTEMBACKDROP_TYPE = 38;
    private const int DWMWA_COLOR_DEFAULT = unchecked((int)0xFFFFFFFF);
    private const int DWMWA_COLOR_NONE = unchecked((int)0xFFFFFFFE);
    private const int DWMWCP_DEFAULT = 0;
    private const int DWMWCP_DONOTROUND = 1;
    private const int DWMSBT_AUTO = 0;
    private const int DWMSBT_NONE = 1;
    private static readonly IntPtr HWND_BROADCAST = new IntPtr(0xffff);
    private const uint SWP_NOMOVE = 0x0002;
    private const uint SWP_NOSIZE = 0x0001;
    private const uint SWP_NOZORDER = 0x0004;
    private const uint SWP_NOACTIVATE = 0x0010;
    private const uint SWP_FRAMECHANGED = 0x0020;
    private const uint RDW_INVALIDATE = 0x0001;
    private const uint RDW_UPDATENOW = 0x0100;
    private const uint RDW_ALLCHILDREN = 0x0080;

    private static void ThrowLastError(string operation)
    {
        int code = Marshal.GetLastWin32Error();
        throw new InvalidOperationException(operation + " fallo. Win32=" + code);
    }

    public static string Apply(string style)
    {
        var targets = FindTaskbars();
        int applied = 0;
        foreach (var target in targets)
        {
            SendMessage(target, WM_DWMCOMPOSITIONCHANGED, IntPtr.Zero, IntPtr.Zero);
            applied += ApplyToWindow(target, style) ? 1 : 0;
            if (style != "normal")
            {
                foreach (var child in FindCompositionChildren(target))
                {
                    try
                    {
                        applied += ApplyToWindow(child, style) ? 1 : 0;
                    }
                    catch
                    {
                        // Some Windows 11 taskbar child windows reject DWM attributes.
                    }
                }
            }
        }

        PostMessage(HWND_BROADCAST, WM_SETTINGCHANGE, IntPtr.Zero, IntPtr.Zero);

        if (targets.Count == 0)
        {
            throw new InvalidOperationException("No se encontro Shell_TrayWnd ni Shell_SecondaryTrayWnd.");
        }

        return "Estilo de barra aplicado a " + targets.Count + " barra(s), " + applied + " ventana(s) internas. Style=" + style;
    }

    private static List<IntPtr> FindTaskbars()
    {
        var targets = new List<IntPtr>();
        IntPtr primary = FindWindow("Shell_TrayWnd", null);
        if (primary != IntPtr.Zero)
        {
            targets.Add(primary);
        }

        EnumWindows((hWnd, lParam) =>
        {
            var className = new StringBuilder(256);
            GetClassName(hWnd, className, className.Capacity);
            if (className.ToString() == "Shell_SecondaryTrayWnd" && !targets.Contains(hWnd))
            {
                targets.Add(hWnd);
            }
            return true;
        }, IntPtr.Zero);

        return targets;
    }

    private static List<IntPtr> FindCompositionChildren(IntPtr root)
    {
        var targets = new List<IntPtr>();
        EnumChildWindows(root, (hWnd, lParam) =>
        {
            string className = ClassName(hWnd);
            if (
                className == "Windows.UI.Composition.DesktopWindowContentBridge" ||
                className == "Windows.UI.Input.InputSite.WindowClass" ||
                className == "XamlExplorerHostIslandWindow" ||
                className == "DesktopWindowXamlSource" ||
                className == "DesktopWindowContentBridge" ||
                className == "Windows.UI.Core.CoreWindow" ||
                className == "MSTaskSwWClass" ||
                className == "ReBarWindow32" ||
                className == "TrayNotifyWnd" ||
                className == "TrayClockWClass"
            )
            {
                targets.Add(hWnd);
            }
            return true;
        }, IntPtr.Zero);
        return targets;
    }

    private static string ClassName(IntPtr hwnd)
    {
        var className = new StringBuilder(256);
        GetClassName(hwnd, className, className.Capacity);
        return className.ToString();
    }

    private static bool ApplyToWindow(IntPtr hwnd, string style)
    {
        var policy = new AccentPolicy();
        var margins = new Margins { Left = 0, Right = 0, Top = 0, Bottom = 0 };
        int borderColor = DWMWA_COLOR_DEFAULT;

        switch (style)
        {
            case "transparent":
                policy.AccentState = AccentState.ACCENT_ENABLE_TRANSPARENTGRADIENT;
                policy.AccentFlags = 0;
                policy.GradientColor = unchecked((int)0x00000000);
                margins = new Margins { Left = -1, Right = -1, Top = -1, Bottom = -1 };
                borderColor = DWMWA_COLOR_NONE;
                break;
            case "blur":
                policy.AccentState = AccentState.ACCENT_ENABLE_BLURBEHIND;
                policy.AccentFlags = 2;
                policy.GradientColor = unchecked((int)0x66000000);
                margins = new Margins { Left = -1, Right = -1, Top = -1, Bottom = -1 };
                borderColor = DWMWA_COLOR_NONE;
                break;
            case "acrylic":
                policy.AccentState = AccentState.ACCENT_ENABLE_ACRYLICBLURBEHIND;
                policy.AccentFlags = 2;
                policy.GradientColor = unchecked((int)0x66000000);
                margins = new Margins { Left = -1, Right = -1, Top = -1, Bottom = -1 };
                borderColor = DWMWA_COLOR_NONE;
                break;
            default:
                policy.AccentState = AccentState.ACCENT_DISABLED;
                policy.AccentFlags = 0;
                policy.GradientColor = 0;
                break;
        }

        int dwmResult = DwmExtendFrameIntoClientArea(hwnd, ref margins);
        if (dwmResult != 0 && style != "normal")
        {
            throw new InvalidOperationException("DwmExtendFrameIntoClientArea fallo. HRESULT=" + dwmResult);
        }

        int size = Marshal.SizeOf(policy);
        IntPtr policyPtr = Marshal.AllocHGlobal(size);
        try
        {
            Marshal.StructureToPtr(policy, policyPtr, false);
            var data = new WindowCompositionAttributeData
            {
                Attribute = WCA_ACCENT_POLICY,
                SizeOfData = size,
                Data = policyPtr
            };
            if (SetWindowCompositionAttribute(hwnd, ref data) == 0)
            {
                ThrowLastError("SetWindowCompositionAttribute");
            }

            ApplyDwmAttributes(hwnd, style, borderColor);
            SetWindowPos(hwnd, IntPtr.Zero, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
            RedrawWindow(hwnd, IntPtr.Zero, IntPtr.Zero, RDW_INVALIDATE | RDW_UPDATENOW | RDW_ALLCHILDREN);
            DwmFlush();
            return true;
        }
        finally
        {
            Marshal.FreeHGlobal(policyPtr);
        }
    }

    private static void ApplyDwmAttributes(IntPtr hwnd, string style, int borderColor)
    {
        int backdrop = style == "normal" ? DWMSBT_AUTO : DWMSBT_NONE;
        int hostBackdrop = style == "normal" ? 1 : 0;
        int darkMode = style == "normal" ? 0 : 1;
        int cornerPreference = style == "normal" ? DWMWCP_DEFAULT : DWMWCP_DONOTROUND;
        int captionColor = style == "normal" ? DWMWA_COLOR_DEFAULT : DWMWA_COLOR_NONE;
        int textColor = DWMWA_COLOR_DEFAULT;

        DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, ref cornerPreference, Marshal.SizeOf(typeof(int)));
        DwmSetWindowAttribute(hwnd, DWMWA_SYSTEMBACKDROP_TYPE, ref backdrop, Marshal.SizeOf(typeof(int)));
        DwmSetWindowAttribute(hwnd, DWMWA_USE_HOSTBACKDROPBRUSH, ref hostBackdrop, Marshal.SizeOf(typeof(int)));
        DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, ref darkMode, Marshal.SizeOf(typeof(int)));
        DwmSetWindowAttribute(hwnd, DWMWA_BORDER_COLOR, ref borderColor, Marshal.SizeOf(typeof(int)));
        DwmSetWindowAttribute(hwnd, DWMWA_CAPTION_COLOR, ref captionColor, Marshal.SizeOf(typeof(int)));
        DwmSetWindowAttribute(hwnd, DWMWA_TEXT_COLOR, ref textColor, Marshal.SizeOf(typeof(int)));
    }
}
"@

try {
  Add-Type -TypeDefinition $source -Language CSharp
  [MotionWallTaskbarBridge]::Apply($Style)
  exit 0
}
catch {
  Write-Error $_.Exception.Message
  exit 1
}
