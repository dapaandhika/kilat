// Helper Windows untuk Kilat. Dikompilasi oleh Add-Type (Windows PowerShell 5.1 → C# 5, tanpa fitur C# 6+).
// Protokol: satu permintaan per baris di stdin, "<id> <op> [arg]"; satu jawaban JSON per baris di stdout.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class KilatHelper
{
    delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);

    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern int GetWindowTextLengthW(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32.dll")] static extern int GetWindowLongW(IntPtr h, int index);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
    [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int value, int size);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint RegisterClipboardFormatW(string name);
    [DllImport("user32.dll")] static extern bool IsClipboardFormatAvailable(uint format);
    [DllImport("user32.dll")] static extern bool OpenClipboard(IntPtr owner);
    [DllImport("user32.dll")] static extern bool CloseClipboard();
    [DllImport("user32.dll")] static extern IntPtr GetClipboardData(uint format);
    [DllImport("kernel32.dll")] static extern IntPtr GlobalLock(IntPtr h);
    [DllImport("kernel32.dll")] static extern bool GlobalUnlock(IntPtr h);
    [DllImport("kernel32.dll")] static extern UIntPtr GlobalSize(IntPtr h);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageNameW(IntPtr h, int flags, StringBuilder s, ref int size);

    const uint GW_OWNER = 4;
    const int GWL_EXSTYLE = -20;
    const int WS_EX_TOOLWINDOW = 0x80;
    const int WS_EX_APPWINDOW = 0x40000;
    const int WS_EX_NOACTIVATE = 0x08000000;
    const int DWMWA_CLOAKED = 14;
    const int SW_RESTORE = 9;
    const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
    const uint KEYEVENTF_KEYUP = 2;
    const byte VK_CONTROL = 0x11, VK_MENU = 0x12, VK_SHIFT = 0x10, VK_LWIN = 0x5B, VK_RWIN = 0x5C, VK_V = 0x56;

    public static void Run()
    {
        var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
        var output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
        output.AutoFlush = true;
        output.WriteLine("{\"id\":0,\"ok\":true,\"data\":\"ready\"}");
        string line;
        while ((line = input.ReadLine()) != null)
        {
            string[] parts = line.Trim().Split(new char[] { ' ' }, 3);
            long id;
            if (parts.Length < 2 || !long.TryParse(parts[0], out id)) continue;
            string arg = parts.Length > 2 ? parts[2] : "";
            string reply;
            try
            {
                reply = "{\"id\":" + id + ",\"ok\":true,\"data\":" + Handle(parts[1], arg) + "}";
            }
            catch (Exception e)
            {
                reply = "{\"id\":" + id + ",\"ok\":false,\"error\":" + Str(e.GetType().Name + ": " + e.Message) + "}";
            }
            output.WriteLine(reply);
        }
    }

    static string Handle(string op, string arg)
    {
        switch (op)
        {
            case "ping": return "\"pong\"";
            case "fg": return GetForegroundWindow().ToInt64().ToString();
            case "windows": return Windows(ParseUInt(arg));
            case "focus": return Focus(new IntPtr(ParseLong(arg))) ? "true" : "false";
            case "paste": return Paste(new IntPtr(ParseLong(arg))) ? "true" : "false";
            case "procs": return Processes();
            case "clipok": return ClipboardAllowed() ? "true" : "false";
            case "props": return Properties(arg) ? "true" : "false";
            case "drive": return Str(DriveKind(arg));
            case "ver": return FileVersion(arg);
            case "uninst": return FindUninstaller(arg);
            case "uninstrun": return RunUninstaller(arg) ? "true" : "false";
            case "untrash": return Untrash(arg) ? "true" : "false";
            default: throw new ArgumentException("op tidak dikenal: " + op);
        }
    }

    // ------------------------------------------------------------ inspeksi cepat (0.4)

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct SHELLEXECUTEINFO
    {
        public int cbSize; public uint fMask; public IntPtr hwnd;
        [MarshalAs(UnmanagedType.LPWStr)] public string lpVerb;
        [MarshalAs(UnmanagedType.LPWStr)] public string lpFile;
        [MarshalAs(UnmanagedType.LPWStr)] public string lpParameters;
        [MarshalAs(UnmanagedType.LPWStr)] public string lpDirectory;
        public int nShow; public IntPtr hInstApp; public IntPtr lpIDList;
        [MarshalAs(UnmanagedType.LPWStr)] public string lpClass;
        public IntPtr hkeyClass; public uint dwHotKey; public IntPtr hIcon; public IntPtr hProcess;
    }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern bool ShellExecuteExW(ref SHELLEXECUTEINFO info);
    const uint SEE_MASK_INVOKEIDLIST = 0x0C;

    /** Dialog Properti bawaan Windows. Helper tetap hidup, jadi dialognya tidak ikut tertutup. */
    static bool Properties(string path)
    {
        if (!File.Exists(path) && !Directory.Exists(path)) return false;
        var info = new SHELLEXECUTEINFO();
        info.cbSize = Marshal.SizeOf(info);
        info.fMask = SEE_MASK_INVOKEIDLIST;
        info.lpVerb = "properties";
        info.lpFile = path;
        info.nShow = 5;
        return ShellExecuteExW(ref info);
    }

    /** Jenis drive: Fixed, Removable, Network, CDRom, ... Hanya Fixed yang pasti punya Recycle Bin. */
    static string DriveKind(string path)
    {
        if (path.StartsWith("\\\\")) return "Network";
        string root = Path.GetPathRoot(path);
        if (string.IsNullOrEmpty(root)) return "Unknown";
        return new DriveInfo(root).DriveType.ToString();
    }

    static string FileVersion(string path)
    {
        if (!File.Exists(path)) return "null";
        var v = FileVersionInfo.GetVersionInfo(path);
        return "{\"product\":" + Str(v.ProductName) + ",\"company\":" + Str(v.CompanyName) + ",\"version\":" + Str(v.ProductVersion ?? v.FileVersion) + "}";
    }

    static readonly string[] UninstallRoots = {
        @"HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
        @"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall",
        @"HKEY_CURRENT_USER\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
    };

    static Microsoft.Win32.RegistryKey OpenKey(string full)
    {
        int i = full.IndexOf('\\');
        string hive = full.Substring(0, i), sub = full.Substring(i + 1);
        var root = hive == "HKEY_CURRENT_USER" ? Microsoft.Win32.Registry.CurrentUser : Microsoft.Win32.Registry.LocalMachine;
        return root.OpenSubKey(sub);
    }

    static string Norm(string s) { return (s ?? "").Trim().Trim('"').TrimEnd('\\').ToLowerInvariant(); }

    /**
     * Cari entri "Aplikasi & fitur" untuk sebuah aplikasi. arg = "<path exe>|<nama>". Cocok bila DisplayIcon menunjuk
     * exe yang sama, InstallLocation memuat exe, atau DisplayName sama persis. Mengembalikan {name, key} atau null.
     */
    static string FindUninstaller(string arg)
    {
        string[] p = arg.Split('|');
        string exe = Norm(p[0]), name = p.Length > 1 ? p[1].Trim().ToLowerInvariant() : "";
        string best = null, bestName = null; int bestScore = 0;
        foreach (string rootPath in UninstallRoots)
        {
            using (var root = OpenKey(rootPath))
            {
                if (root == null) continue;
                foreach (string sub in root.GetSubKeyNames())
                {
                    using (var k = root.OpenSubKey(sub))
                    {
                        if (k == null) continue;
                        string dn = k.GetValue("DisplayName") as string;
                        string us = k.GetValue("UninstallString") as string;
                        if (string.IsNullOrEmpty(dn) || string.IsNullOrEmpty(us)) continue;
                        if (k.GetValue("SystemComponent") is int && (int)k.GetValue("SystemComponent") == 1) continue;
                        string icon = Norm((k.GetValue("DisplayIcon") as string ?? "").Split(',')[0]);
                        string loc = Norm(k.GetValue("InstallLocation") as string);
                        int score = 0;
                        if (exe.Length > 0 && icon == exe) score = 3;
                        else if (exe.Length > 0 && loc.Length > 3 && exe.StartsWith(loc + "\\")) score = 2;
                        else if (name.Length > 0 && dn.Trim().ToLowerInvariant() == name) score = 1;
                        if (score > bestScore) { bestScore = score; best = rootPath + "\\" + sub; bestName = dn; }
                    }
                }
            }
        }
        return best == null ? "null" : "{\"name\":" + Str(bestName) + ",\"key\":" + Str(best) + "}";
    }

    /** Jalankan UninstallString milik entri registry (uninstaller resmi aplikasi itu sendiri, dengan konfirmasinya). */
    static bool RunUninstaller(string key)
    {
        bool known = false;
        foreach (string r in UninstallRoots) if (key.StartsWith(r + "\\") && key.IndexOf('\\', r.Length + 1) < 0) known = true;
        if (!known) return false;
        string cmd;
        using (var k = OpenKey(key)) { if (k == null) return false; cmd = k.GetValue("UninstallString") as string; }
        if (string.IsNullOrEmpty(cmd)) return false;
        cmd = Environment.ExpandEnvironmentVariables(cmd.Trim());
        string file, args;
        if (cmd.StartsWith("\""))
        {
            int end = cmd.IndexOf('"', 1);
            if (end < 0) return false;
            file = cmd.Substring(1, end - 1); args = cmd.Substring(end + 1).Trim();
        }
        else
        {
            int exe = cmd.ToLowerInvariant().IndexOf(".exe");
            if (exe < 0) return false;
            file = cmd.Substring(0, exe + 4); args = cmd.Substring(exe + 4).Trim();
        }
        var psi = new ProcessStartInfo(file, args);
        psi.UseShellExecute = true; // memunculkan UAC bila uninstaller memintanya
        Process.Start(psi);
        return true;
    }

    /** Kembalikan item terbaru di Recycle Bin yang lokasi aslinya = path. */
    static bool Untrash(string path)
    {
        Type t = Type.GetTypeFromProgID("Shell.Application");
        object shell = Activator.CreateInstance(t);
        object bin = t.InvokeMember("NameSpace", System.Reflection.BindingFlags.InvokeMethod, null, shell, new object[] { 10 });
        if (bin == null) return false;
        Type bt = bin.GetType();
        object items = bt.InvokeMember("Items", System.Reflection.BindingFlags.InvokeMethod, null, bin, null);
        Type it = items.GetType();
        int count = (int)it.InvokeMember("Count", System.Reflection.BindingFlags.GetProperty, null, items, null);
        string dir = Norm(Path.GetDirectoryName(path)), name = Path.GetFileName(path).ToLowerInvariant();
        for (int i = count - 1; i >= 0; i--)
        {
            object item = it.InvokeMember("Item", System.Reflection.BindingFlags.InvokeMethod, null, items, new object[] { i });
            if (item == null) continue;
            Type xt = item.GetType();
            string n = ((string)xt.InvokeMember("Name", System.Reflection.BindingFlags.GetProperty, null, item, null) ?? "").ToLowerInvariant();
            string orig = Norm((string)bt.InvokeMember("GetDetailsOf", System.Reflection.BindingFlags.InvokeMethod, null, bin, new object[] { item, 1 }));
            // Explorer bisa menyembunyikan ekstensi pada Name.
            bool nameOk = n == name || n == Path.GetFileNameWithoutExtension(name);
            if (orig != dir || !nameOk) continue;
            xt.InvokeMember("InvokeVerb", System.Reflection.BindingFlags.InvokeMethod, null, item, new object[] { "undelete" });
            for (int w = 0; w < 20 && !File.Exists(path) && !Directory.Exists(path); w++) Thread.Sleep(50);
            return File.Exists(path) || Directory.Exists(path);
        }
        return false;
    }

    static long ParseLong(string s) { long v; if (!long.TryParse(s.Trim(), out v)) throw new ArgumentException("angka tidak valid"); return v; }
    static uint ParseUInt(string s) { uint v; return uint.TryParse(s.Trim(), out v) ? v : 0; }

    /** Jendela yang muncul di Alt+Tab: terlihat, bertitel, tanpa pemilik, bukan tool window, tidak "cloaked". */
    static string Windows(uint excludePid)
    {
        var sb = new StringBuilder("[");
        bool first = true;
        var exeCache = new Dictionary<uint, string>();
        EnumWindows(delegate (IntPtr h, IntPtr l)
        {
            if (!IsWindowVisible(h) || GetWindow(h, GW_OWNER) != IntPtr.Zero) return true;
            int ex = GetWindowLongW(h, GWL_EXSTYLE);
            if ((ex & WS_EX_TOOLWINDOW) != 0 && (ex & WS_EX_APPWINDOW) == 0) return true;
            if ((ex & WS_EX_NOACTIVATE) != 0 && (ex & WS_EX_APPWINDOW) == 0) return true;
            int cloaked;
            if (DwmGetWindowAttribute(h, DWMWA_CLOAKED, out cloaked, 4) == 0 && cloaked != 0) return true;
            int len = GetWindowTextLengthW(h);
            if (len <= 0) return true;
            var title = new StringBuilder(len + 1);
            GetWindowTextW(h, title, title.Capacity);
            var cls = new StringBuilder(256);
            GetClassNameW(h, cls, cls.Capacity);
            string c = cls.ToString();
            if (c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd") return true;
            uint pid;
            GetWindowThreadProcessId(h, out pid);
            if (pid == excludePid) return true;
            string exe;
            if (!exeCache.TryGetValue(pid, out exe)) { exe = ExePath(pid); exeCache[pid] = exe; }
            if (!first) sb.Append(',');
            first = false;
            sb.Append("{\"hwnd\":").Append(h.ToInt64())
              .Append(",\"title\":").Append(Str(title.ToString()))
              .Append(",\"pid\":").Append(pid)
              .Append(",\"exe\":").Append(Str(exe))
              .Append(",\"minimized\":").Append(IsIconic(h) ? "true" : "false")
              .Append('}');
            return true;
        }, IntPtr.Zero);
        return sb.Append(']').ToString();
    }

    static string ExePath(uint pid)
    {
        try
        {
            IntPtr p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
            if (p == IntPtr.Zero) return "";
            try
            {
                var s = new StringBuilder(1024);
                int size = s.Capacity;
                return QueryFullProcessImageNameW(p, 0, s, ref size) ? s.ToString() : "";
            }
            finally { CloseHandle(p); }
        }
        catch (Exception) { return ""; }
    }

    static bool Focus(IntPtr h)
    {
        if (h == IntPtr.Zero || !IsWindow(h)) return false;
        if (IsIconic(h)) ShowWindow(h, SW_RESTORE);
        if (SetForegroundWindow(h) && GetForegroundWindow() == h) return true;
        // Windows menolak SetForegroundWindow tanpa input terbaru; tekan-lepas Alt memenuhi syarat itu.
        keybd_event(VK_MENU, 0, 0, UIntPtr.Zero);
        keybd_event(VK_MENU, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
        SetForegroundWindow(h);
        return GetForegroundWindow() == h;
    }

    static bool KeyDown(byte vk) { return (GetAsyncKeyState(vk) & 0x8000) != 0; }

    /** Kembali ke jendela sebelumnya, lalu kirim Ctrl+V. Teks sudah ada di clipboard. */
    static bool Paste(IntPtr h)
    {
        if (h != IntPtr.Zero) Focus(h);
        // Tunggu tombol pengubah (Alt/Shift/Win dari Alt+angka dll.) dilepas agar tidak jadi Ctrl+Alt+V.
        for (int i = 0; i < 40 && (KeyDown(VK_MENU) || KeyDown(VK_SHIFT) || KeyDown(VK_LWIN) || KeyDown(VK_RWIN) || KeyDown(VK_CONTROL)); i++)
            Thread.Sleep(15);
        Thread.Sleep(60);
        keybd_event(VK_CONTROL, 0, 0, UIntPtr.Zero);
        keybd_event(VK_V, 0, 0, UIntPtr.Zero);
        keybd_event(VK_V, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
        keybd_event(VK_CONTROL, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
        return true;
    }

    /** False bila isi clipboard ditandai pribadi (pengelola kata sandi), sama seperti aturan riwayat Win+V. */
    static bool ClipboardAllowed()
    {
        if (IsClipboardFormatAvailable(RegisterClipboardFormatW("ExcludeClipboardContentFromMonitorProcessing"))) return false;
        uint f = RegisterClipboardFormatW("CanIncludeInClipboardHistory");
        if (!IsClipboardFormatAvailable(f)) return true;
        for (int attempt = 0; attempt < 5; attempt++)
        {
            if (OpenClipboard(IntPtr.Zero))
            {
                try
                {
                    IntPtr h = GetClipboardData(f);
                    if (h == IntPtr.Zero || GlobalSize(h).ToUInt64() < 4) return true;
                    IntPtr p = GlobalLock(h);
                    if (p == IntPtr.Zero) return true;
                    try { return Marshal.ReadInt32(p) != 0; }
                    finally { GlobalUnlock(h); }
                }
                finally { CloseClipboard(); }
            }
            Thread.Sleep(20);
        }
        return false; // clipboard sedang dikunci aplikasi lain: lebih aman tidak dicatat
    }

    static string Processes()
    {
        var sb = new StringBuilder("[");
        bool first = true;
        foreach (Process p in Process.GetProcesses())
        {
            try
            {
                // Semua nilai dibaca dulu: bila satu gagal, entri dilewati tanpa merusak JSON.
                string name = p.ProcessName;
                int pid = p.Id;
                long mem = 0;
                try { mem = p.WorkingSet64; } catch (Exception) { }
                string exe = ExePath((uint)pid);
                if (!first) sb.Append(',');
                first = false;
                sb.Append("{\"name\":").Append(Str(name))
                  .Append(",\"pid\":").Append(pid)
                  .Append(",\"mem\":").Append(mem)
                  .Append(",\"exe\":").Append(Str(exe))
                  .Append('}');
            }
            catch (Exception) { }
            finally { p.Dispose(); }
        }
        return sb.Append(']').ToString();
    }

    static string Str(string s)
    {
        if (s == null) return "\"\"";
        var sb = new StringBuilder(s.Length + 2);
        sb.Append('"');
        foreach (char ch in s)
        {
            switch (ch)
            {
                case '"': sb.Append("\\\""); break;
                case '\\': sb.Append("\\\\"); break;
                case '\n': sb.Append("\\n"); break;
                case '\r': sb.Append("\\r"); break;
                case '\t': sb.Append("\\t"); break;
                default:
                    if (ch < 0x20 || ch == (char)0x2028 || ch == (char)0x2029) sb.Append("\\u").Append(((int)ch).ToString("x4"));
                    else sb.Append(ch);
                    break;
            }
        }
        return sb.Append('"').ToString();
    }
}
