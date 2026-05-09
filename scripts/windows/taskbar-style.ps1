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

    [DllImport("user32.dll", CharSet = CharSet.Auto)]
    private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern int SetWindowCompositionAttribute(IntPtr hwnd, ref WindowCompositionAttributeData data);

    [DllImport("dwmapi.dll")]
    private static extern int DwmExtendFrameIntoClientArea(IntPtr hwnd, ref Margins margins);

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

    private static void ThrowLastError(string operation)
    {
        int code = Marshal.GetLastWin32Error();
        throw new InvalidOperationException(operation + " fallo. Win32=" + code);
    }

    public static string Apply(string style)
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
            if (className.ToString() == "Shell_SecondaryTrayWnd")
            {
                targets.Add(hWnd);
            }
            return true;
        }, IntPtr.Zero);

        foreach (var target in targets)
        {
            ApplyToWindow(target, style);
        }

        if (targets.Count == 0)
        {
            throw new InvalidOperationException("No se encontro Shell_TrayWnd ni Shell_SecondaryTrayWnd.");
        }

        return "Estilo de barra aplicado a " + targets.Count + " ventana(s).";
    }

    private static void ApplyToWindow(IntPtr hwnd, string style)
    {
        var policy = new AccentPolicy();

        switch (style)
        {
            case "transparent":
                policy.AccentState = AccentState.ACCENT_ENABLE_TRANSPARENTGRADIENT;
                policy.AccentFlags = 2;
                policy.GradientColor = unchecked((int)0x00000000);
                break;
            case "blur":
                policy.AccentState = AccentState.ACCENT_ENABLE_BLURBEHIND;
                policy.GradientColor = unchecked((int)0x990F172A);
                break;
            case "acrylic":
                policy.AccentState = AccentState.ACCENT_ENABLE_ACRYLICBLURBEHIND;
                policy.AccentFlags = 2;
                policy.GradientColor = unchecked((int)0xCC101827);
                break;
            default:
                policy.AccentState = AccentState.ACCENT_DISABLED;
                policy.GradientColor = 0;
                break;
        }

        int size = Marshal.SizeOf(policy);
        IntPtr policyPtr = Marshal.AllocHGlobal(size);
        try
        {
            if (style != "normal")
            {
                var margins = new Margins { Left = -1, Right = -1, Top = -1, Bottom = -1 };
                DwmExtendFrameIntoClientArea(hwnd, ref margins);
            }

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
        }
        finally
        {
            Marshal.FreeHGlobal(policyPtr);
        }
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
