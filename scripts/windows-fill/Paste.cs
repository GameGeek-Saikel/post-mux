using System;
using System.Runtime.InteropServices;
public static class LabPaste {
    [StructLayout(LayoutKind.Sequential)]
    private struct Keyboard {
        public ushort key, scan;
        public uint flags, time;
        public UIntPtr extra;
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct Mouse {
        public int dx, dy;
        public uint data, flags, time;
        public UIntPtr extra;
    }
    [StructLayout(LayoutKind.Explicit)]
    private struct Payload {
        [FieldOffset(0)] public Keyboard keyboard;
        [FieldOffset(0)] public Mouse mouse;
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct Input {
        public uint type;
        public Payload payload;
        public Input(ushort key, bool up) {
            // Use the active keyboard layout for the paste shortcut.
            uint location = MapVirtualKeyW(key, 0);
            if (location == 0 || location > 0xff)
                throw new InvalidOperationException("Unsupported keyboard layout.");
            type = 1;
            payload = new Payload { keyboard = new Keyboard {
                key = key, scan = (ushort)location, flags = up ? 2u : 0u
            }};
        }
    }
    [DllImport("user32.dll", ExactSpelling=true)] private static extern uint MapVirtualKeyW(uint key, uint mode);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr window, uint command);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr targetWindow);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] private static extern IntPtr GetProp(IntPtr window, string key);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] private static extern bool SetProp(IntPtr window, string key, IntPtr value);
    private const string WindowKey = "PostMux.WindowsFill.Target.v1";
    public static bool IsWorkspace(IntPtr window) { return GetProp(window, WindowKey) == new IntPtr(1); }
    public static bool MarkWorkspace(IntPtr window) { return SetProp(window, WindowKey, new IntPtr(1)); }
    [DllImport("user32.dll")] public static extern uint GetClipboardSequenceNumber();
    [DllImport("user32.dll")] private static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll", SetLastError=true)]
    private static extern uint SendInput(uint count, Input[] inputs, int size);

    [DllImport("user32.dll", CharSet=CharSet.Unicode)] private static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, string value);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] private static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, System.Text.StringBuilder value);
    [DllImport("user32.dll")] private static extern bool IsChild(IntPtr parent, IntPtr child);
    [DllImport("user32.dll")] private static extern int GetDlgCtrlID(IntPtr child);

    // Some Edge file pickers expose Win32 controls as UIA panes without Value or Invoke.
    public static void ChooseFile(IntPtr edge, IntPtr dialog, IntPtr edit, IntPtr open, string path) {
        if (GetForegroundWindow()!=dialog || GetWindow(dialog,4)!=edge ||
            !IsChild(dialog, edit) || GetDlgCtrlID(edit)!=1148 ||
            !IsChild(dialog, open) || GetDlgCtrlID(open)!=1)
            throw new InvalidOperationException("media");
        var value = new System.Text.StringBuilder(1024);
        SendMessage(edit, 13, (IntPtr)value.Capacity, value);
        if (value.Length != 0 && !System.Text.RegularExpressions.Regex.IsMatch(value.ToString(), @"^post-mux-[a-zA-Z0-9]{6}$"))
            throw new InvalidOperationException("media");
        SendMessage(edit, 12, IntPtr.Zero, path);
        SendMessage(edit, 13, (IntPtr)value.Capacity, value);
        if (value.ToString()!=path || GetForegroundWindow()!=dialog || GetWindow(dialog,4)!=edge ||
            !IsChild(dialog, open) || GetDlgCtrlID(open)!=1) throw new InvalidOperationException("media");
        SendMessage(open, 0xf5, IntPtr.Zero, (string)null);
    }

    public static void PasteOnce(IntPtr targetWindow, uint sequence) {
        const ushort ctrl = 0x11, v = 0x56;
        Input[] keys = {new Input(ctrl,false),new Input(v,false),new Input(v,true),new Input(ctrl,true)};
        foreach (int key in new int[] {ctrl, v, 0x1b, 0x10, 0x12, 0x5b, 0x5c})
            if (GetAsyncKeyState(key) < 0) throw new InvalidOperationException("Keyboard is busy.");
        if (sequence == 0 || sequence != GetClipboardSequenceNumber() || GetForegroundWindow() != targetWindow)
            throw new InvalidOperationException("Clipboard or foreground changed.");
        if (SendInput(4, keys, Marshal.SizeOf(typeof(Input))) != 4)
            throw new InvalidOperationException("Windows did not accept all four key events.");
    }
}
