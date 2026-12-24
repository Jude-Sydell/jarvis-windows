/* JarvisHelper: the few things a web page can't do on Windows. One small program, a different job for each option:

     --tab PORT KEYFILE         the drop-down tab, its shortcut, and Escape pressed twice
     --ears PORT KEYFILE FILE   listens for the wake phrase
     --mic                      the microphone, as 16 kHz 16-bit mono sound on standard output
     --play FILE                plays one sound file to the end
     --say FILE                 the voice Windows comes with; the words arrive on standard input
     --awake                    keeps the PC awake while it is plugged in
     --open PORT FOLDER         brings Jarvis's window to the front, or opens it
     --check                    does nothing; the installer uses it to see whether Windows lets this program run

   It talks only to Jarvis on this PC (127.0.0.1). It never reads the screen, and never presses or types anything.
   The keyboard hook looks at one key, Escape, and keeps nothing.

   Written for the C# 5 compiler that is part of Windows, so there is nothing to download to build it: no `?.`, no `$""`, no `out var`. */
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Globalization;
using System.IO;
using System.Media;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Speech.AudioFormat;
using System.Speech.Recognition;
using System.Speech.Synthesis;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

[assembly: AssemblyTitle("Jarvis Helper")]
[assembly: AssemblyProduct("Jarvis")]
[assembly: AssemblyVersion("1.0.0.0")]

namespace JarvisHelper
{
    static class Program
    {
        [STAThread]
        static int Main(string[] args)
        {
            try
            {
                List<string> a = new List<string>(args);
                int p = a.IndexOf("--parent");
                if (p >= 0 && p + 1 < a.Count) { LeaveWith(int.Parse(a[p + 1], CultureInfo.InvariantCulture)); a.RemoveRange(p, 2); }
                string job = a.Count > 0 ? a[0] : "";
                if (job == "--check") return 0;
                if (job == "--tab" && a.Count == 3) return Tab.Run(new Jarvis(Port(a[1]), a[2]));
                if (job == "--ears" && a.Count == 4) return Ears.Run(new Jarvis(Port(a[1]), a[2]), a[3]);
                if (job == "--mic") return Mic.Run();
                if (job == "--play" && a.Count == 2) { using (SoundPlayer s = new SoundPlayer(a[1])) s.PlaySync(); return 0; }
                if (job == "--say" && a.Count == 2) return Say(a[1]);
                if (job == "--awake") return Awake();
                if (job == "--open" && a.Count == 3) return Window.Open(Port(a[1]), a[2]);
                return 2;
            }
            catch (Exception e) { Console.Error.WriteLine(e.Message); return 1; }
        }

        static int Port(string s) { int n = int.Parse(s, CultureInfo.InvariantCulture); if (n < 1 || n > 65534) throw new ArgumentException("port"); return n; }

        /* Each job belongs to the Jarvis that started it, and ends when he does, however he ends. */
        static void LeaveWith(int pid)
        {
            Process parent;
            try { parent = Process.GetProcessById(pid); } catch (ArgumentException) { Environment.Exit(0); return; }
            Thread t = new Thread(delegate() { try { parent.WaitForExit(); } catch (Exception) { } Environment.Exit(0); });
            t.IsBackground = true; t.Start();
        }

        static int Say(string file)
        {
            string text;
            using (StreamReader r = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false))) text = r.ReadToEnd();
            using (SpeechSynthesizer s = new SpeechSynthesizer())
            {
                try { s.SelectVoiceByHints(VoiceGender.Male, VoiceAge.Adult, 0, new CultureInfo("en-GB")); } catch (Exception) { }
                s.SetOutputToWaveFile(file, new SpeechAudioFormatInfo(24000, AudioBitsPerSample.Sixteen, AudioChannel.Mono));
                s.Speak(text); s.SetOutputToNull();
            }
            return 0;
        }

        static int Awake()
        {
            for (; ; )
            {
                bool plugged = SystemInformation.PowerStatus.PowerLineStatus == PowerLineStatus.Online;
                Native.SetThreadExecutionState(plugged ? 0x80000001u : 0x80000000u); // ES_CONTINUOUS, with ES_SYSTEM_REQUIRED while plugged in
                Thread.Sleep(30000);
            }
        }
    }

    /* The way back to Jarvis. Only ever this PC, and a redirect is never followed, so the key can't be led elsewhere. */
    class Jarvis
    {
        readonly string site, keyFile;
        public Jarvis(int port, string file) { site = "http://127.0.0.1:" + port.ToString(CultureInfo.InvariantCulture); keyFile = file; }
        public string Key { get { return File.ReadAllText(keyFile).Trim(); } }

        HttpWebRequest Request(string path)
        {
            HttpWebRequest r = (HttpWebRequest)WebRequest.Create(site + path);
            r.Proxy = null; r.AllowAutoRedirect = false; r.UserAgent = "JarvisHelper"; r.Headers["Origin"] = site; r.ServicePoint.ConnectionLimit = 8; r.ServicePoint.Expect100Continue = false; return r;
        }

        public Dictionary<string, object> Post(string path, Dictionary<string, object> body)
        {
            body["key"] = Key; byte[] b = Encoding.UTF8.GetBytes(new JavaScriptSerializer { MaxJsonLength = 8000000 }.Serialize(body));
            HttpWebRequest r = Request(path); r.Method = "POST"; r.ContentType = "application/json"; r.Timeout = 15000; r.ContentLength = b.Length;
            using (Stream s = r.GetRequestStream()) s.Write(b, 0, b.Length);
            using (WebResponse a = r.GetResponse()) using (StreamReader t = new StreamReader(a.GetResponseStream(), Encoding.UTF8)) return new JavaScriptSerializer().DeserializeObject(t.ReadToEnd()) as Dictionary<string, object>;
        }
        /* In the background, so a slow answer never holds up the screen. */
        public void Tell(string path, Dictionary<string, object> body)
        {
            ThreadPool.QueueUserWorkItem(delegate { try { Post(path, body); } catch (Exception) { } });
        }

        /* One stream that stays open. Jarvis sends a sign of life every 20 seconds, so a minute of silence means he is gone. */
        public void Follow(Action<Dictionary<string, object>> heard)
        {
            double wait = 500;
            for (; ; )
            {
                try
                {
                    HttpWebRequest r = Request("/api/tab"); r.Headers["x-jarvis-key"] = Key; r.Accept = "text/event-stream"; r.Timeout = 15000; r.ReadWriteTimeout = 60000; r.KeepAlive = true;
                    using (WebResponse a = r.GetResponse()) using (StreamReader s = new StreamReader(a.GetResponseStream(), Encoding.UTF8))
                    {
                        string line;
                        while ((line = s.ReadLine()) != null)
                        {
                            wait = 500; if (!line.StartsWith("data:", StringComparison.Ordinal)) continue;
                            Dictionary<string, object> m = new JavaScriptSerializer { MaxJsonLength = 8000000 }.DeserializeObject(line.Substring(5)) as Dictionary<string, object>;
                            if (m != null) heard(m);
                        }
                    }
                }
                catch (Exception) { }
                Thread.Sleep((int)wait); wait = Math.Min(10000, wait * 1.7);
            }
        }
    }

    static class Read
    {
        public static string Text(Dictionary<string, object> m, string k) { object v; return m.TryGetValue(k, out v) && v != null ? Convert.ToString(v, CultureInfo.InvariantCulture) : ""; }
        public static double Number(Dictionary<string, object> m, string k) { object v; if (!m.TryGetValue(k, out v) || v == null) return 0; try { return Convert.ToDouble(v, CultureInfo.InvariantCulture); } catch (Exception) { return 0; } }
        public static Dictionary<string, object> Map(Dictionary<string, object> m, string k) { object v; return m.TryGetValue(k, out v) ? v as Dictionary<string, object> : null; }
    }

    /* ---------- the drop-down tab ---------- */
    static class Tab
    {
        public static int Run(Jarvis jarvis)
        {
            Application.EnableVisualStyles();
            Panel panel = new Panel(jarvis); IntPtr made = panel.Handle; // the shortcut needs a window, shown or not
            Thread t = new Thread(delegate() { jarvis.Follow(delegate(Dictionary<string, object> m) { try { panel.BeginInvoke(new Action(delegate { panel.Do(m); })); } catch (InvalidOperationException) { } }); });
            t.IsBackground = true; t.Start();
            Application.Run(new ApplicationContext()); GC.KeepAlive(made); return 0;
        }
    }

    class Panel : Form
    {
        const int HOTKEY = 1, WM_HOTKEY = 0x312, MA_NOACTIVATE = 3, WM_MOUSEACTIVATE = 0x21;
        readonly Jarvis jarvis; readonly System.Windows.Forms.Timer clock = new System.Windows.Forms.Timer(); readonly Stopwatch time = Stopwatch.StartNew();
        readonly Native.KeyHook hook; IntPtr hooked = IntPtr.Zero; long lastEscape = -10000; bool escapeDown = false;
        string state = "", text = "", yes = "Yes", no = "No", anim = "wave", copied = ""; Color accent = Color.White; double level = 0, shown = 0; bool leaving = false; long mutedUntil = 0, hideAt = 0;
        readonly List<Button1> buttons = new List<Button1>(); int hover = -1; float k = 1;

        struct Button1 { public string Label, Does; public RectangleF Box; public bool Solid; }

        public Panel(Jarvis j)
        {
            jarvis = j; FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; TopMost = true; StartPosition = FormStartPosition.Manual; BackColor = Color.Black; Text = "Jarvis tab"; AccessibleName = "Jarvis"; AutoScaleMode = AutoScaleMode.None;
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint, true);
            using (Graphics g = CreateGraphics()) k = Math.Max(1, g.DpiX / 96f);
            clock.Interval = 16; clock.Tick += delegate { Step(); };
            hook = OnKey; hooked = Native.SetWindowsHookEx(13, hook, Native.GetModuleHandle(null), 0);
        }
        /* It never takes the keyboard away from the app you are in. */
        protected override bool ShowWithoutActivation { get { return true; } }
        protected override CreateParams CreateParams { get { CreateParams c = base.CreateParams; c.ExStyle |= 0x08000000 | 0x80 | 0x8; return c; } } // no activate, tool window, topmost
        protected override void Dispose(bool all) { if (hooked != IntPtr.Zero) { Native.UnhookWindowsHookEx(hooked); hooked = IntPtr.Zero; } base.Dispose(all); }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == WM_MOUSEACTIVATE) { m.Result = new IntPtr(MA_NOACTIVATE); return; }
            if (m.Msg == WM_HOTKEY && m.WParam.ToInt32() == HOTKEY) Event("open", Front());
            base.WndProc(ref m);
        }

        /* Escape pressed twice within half a second. Held down, or pressed by another program, it does not count. */
        IntPtr OnKey(int code, IntPtr what, IntPtr data)
        {
            if (code >= 0)
            {
                int key = Marshal.ReadInt32(data), flags = Marshal.ReadInt32(data, 8), msg = what.ToInt32();
                if (key == 0x1B && (flags & 0x10) == 0)
                {
                    if (msg == 0x101 || msg == 0x105) escapeDown = false;
                    else if (!escapeDown)
                    {
                        escapeDown = true; long now = time.ElapsedMilliseconds, gap = now - lastEscape;
                        if (gap >= 50 && gap <= 500) { lastEscape = -10000; BeginInvoke(new Action(delegate { Event("panic", null); Stop(); })); } else lastEscape = now;
                    }
                }
            }
            return Native.CallNextHookEx(IntPtr.Zero, code, what, data);
        }

        /* ---- what Jarvis asks for ---- */
        public void Do(Dictionary<string, object> m)
        {
            string cmd = Read.Text(m, "cmd"), id = Read.Text(m, "id"), wrong = ""; Dictionary<string, object> back = new Dictionary<string, object>();
            if (cmd == "show") { if (!Show(m)) wrong = "stopped"; }
            else if (cmd == "level") level = Math.Max(0, Math.Min(1, Read.Number(m, "level")));
            else if (cmd == "hide") Leave();
            else if (cmd == "resume") mutedUntil = 0;
            else if (cmd == "look") Look(m);
            else if (cmd == "front") back = Front();
            else wrong = "unknown"; // seeing the screen, pressing and typing are not here on purpose
            if (id == "") return; back["id"] = id; back["ok"] = wrong == ""; if (wrong != "") back["error"] = wrong; jarvis.Tell("/api/tab/reply", back);
        }

        void Look(Dictionary<string, object> m)
        {
            try { accent = ColorTranslator.FromHtml(Read.Text(m, "accent")); } catch (Exception) { accent = Color.White; }
            string a = Read.Text(m, "anim"); if (a != "") anim = a;
            Dictionary<string, object> h = Read.Map(m, "hotkey"); if (h == null) return;
            Native.UnregisterHotKey(Handle, HOTKEY);
            bool ok = Native.RegisterHotKey(Handle, HOTKEY, (uint)Read.Number(h, "mods") | 0x4000, (uint)Read.Number(h, "code")); // 0x4000: held down counts once
            Dictionary<string, object> e = new Dictionary<string, object>(); e["ok"] = ok; Event("keys", e);
        }

        bool Show(Dictionary<string, object> m)
        {
            string to = Read.Text(m, "state");
            if (time.ElapsedMilliseconds < mutedUntil && (to == "listen" || to == "think" || to == "work")) return false; // sent just before you pressed Stop
            state = to; text = Read.Text(m, "text"); yes = Read.Text(m, "yes"); if (yes == "") yes = "Yes"; no = Read.Text(m, "no"); if (no == "") no = "No"; level = Read.Number(m, "level"); copied = "Copy"; hideAt = 0; leaving = false;
            if (text == "") text = to == "listen" ? "Listening" : to == "think" ? "Thinking" : to == "work" ? "Working" : "";
            Place(); if (!Visible) { shown = 0; Visible = true; } Native.SetWindowPos(Handle, new IntPtr(-1), 0, 0, 0, 0, 0x13); clock.Start(); Invalidate(); return true; // on top, where it is, without taking over
        }

        void Leave() { if (!Visible) return; leaving = true; state = ""; clock.Start(); }
        /* You pressed Stop: the tab says so by itself at once, whatever Jarvis is still busy with. */
        void Stop() { mutedUntil = time.ElapsedMilliseconds + 1200; if (!Visible) return; leaving = false; state = "speak"; text = "Stopped"; buttons.Clear(); level = 0; Place(); hideAt = time.ElapsedMilliseconds + 700; Invalidate(); }

        void Event(string type, Dictionary<string, object> e) { if (e == null) e = new Dictionary<string, object>(); e["type"] = type; jarvis.Tell("/api/tab/event", e); }

        /* The app you are in: its name and the title of its window, nothing inside it. */
        static Dictionary<string, object> Front()
        {
            Dictionary<string, object> d = new Dictionary<string, object>(); IntPtr w = Native.GetForegroundWindow(); string title = Native.Title(w), name = ""; uint pid; Native.GetWindowThreadProcessId(w, out pid);
            try { using (Process p = Process.GetProcessById((int)pid)) { name = p.ProcessName; try { string nice = p.MainModule.FileVersionInfo.FileDescription; if (!string.IsNullOrEmpty(nice)) name = nice; } catch (Exception) { } d["bundle"] = Window.IsJarvis(p.ProcessName, title) ? "local.jarvis.app" : ""; } } catch (Exception) { }
            d["app"] = name; d["pid"] = (int)pid; d["title"] = title; return d;
        }

        /* ---- how it looks ---- */
        float S(float v) { return v * k; }
        Font Face(float size, bool bold) { return new Font("Segoe UI", S(size), bold ? FontStyle.Bold : FontStyle.Regular, GraphicsUnit.Pixel); }
        bool Waves { get { return state == "listen" || state == "speak" || state == "think" || state == "work"; } }

        void Place()
        {
            Rectangle at = Screen.FromPoint(Cursor.Position).Bounds; float w = S(state == "note" ? 460 : 340), pad = S(18), y = Waves ? S(54) : S(16); buttons.Clear();
            using (Font f = Face(14, false)) using (Graphics g = CreateGraphics())
            {
                SizeF s = g.MeasureString(text == "" ? " " : text, f, (int)(w - 2 * pad)); y += Math.Min(s.Height, S(state == "note" ? 360 : 110)) + S(10);
                List<string[]> want = new List<string[]>();
                if (state == "work") want.Add(new string[] { "Stop", "stop" });
                if (state == "ask") { want.Add(new string[] { no, "no" }); want.Add(new string[] { yes, "yes" }); }
                if (state == "note") { want.Add(new string[] { copied == "" ? "Copy" : copied, "copy" }); want.Add(new string[] { "Close", "close" }); }
                float x = w - pad;
                for (int i = want.Count - 1; i >= 0; i--) { float bw = g.MeasureString(want[i][0], f).Width + S(22); x -= bw; buttons.Add(new Button1 { Label = want[i][0], Does = want[i][1], Box = new RectangleF(x, y, bw, S(30)), Solid = want[i][1] == "yes" }); x -= S(8); }
                if (want.Count > 0) y += S(30) + S(6);
            }
            int h = (int)(y + S(10)); Bounds = new Rectangle(at.Left + (at.Width - (int)w) / 2, at.Top, (int)w, h);
            using (GraphicsPath p = Bottom(w, h, S(20))) { Region old = Region; Region = new Region(p); if (old != null) old.Dispose(); }
        }
        static GraphicsPath Bottom(float w, float h, float r) { GraphicsPath p = new GraphicsPath(); p.AddLine(0, 0, w, 0); p.AddArc(w - 2 * r, h - 2 * r, 2 * r, 2 * r, 0, 90); p.AddArc(0, h - 2 * r, 2 * r, 2 * r, 90, 90); p.CloseFigure(); return p; }

        void Step()
        {
            if (hideAt > 0 && time.ElapsedMilliseconds > hideAt) { hideAt = 0; Leave(); }
            shown += ((leaving ? 0 : 1) - shown) * .28; if (leaving && shown < .03) { clock.Stop(); Visible = false; leaving = false; return; }
            if (!leaving && shown > .995) shown = 1; if (shown == 1 && !Waves && hideAt == 0) clock.Stop();
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias; g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit; g.Clear(Color.Black);
            g.TranslateTransform(0, (float)(shown - 1) * Height); float pad = S(18), top = S(16); double t = time.Elapsed.TotalSeconds;
            if (Waves) { Wave(g, Width / 2f, S(32), t, state == "think" || state == "work" ? .25 + .2 * Math.Sin(t * 3) : level); top = S(54); }
            using (Font f = Face(14, false)) using (SolidBrush b = new SolidBrush(Color.White))
            {
                float room = (buttons.Count > 0 ? buttons[0].Box.Top : Height) - top - S(4);
                using (StringFormat s = new StringFormat { Trimming = StringTrimming.EllipsisWord, Alignment = state == "note" ? StringAlignment.Near : StringAlignment.Center }) g.DrawString(text, f, b, new RectangleF(pad, top, Width - 2 * pad, room), s);
                for (int i = 0; i < buttons.Count; i++)
                {
                    Button1 c = buttons[i]; bool on = i == hover;
                    using (GraphicsPath p = Round(c.Box, S(8))) using (SolidBrush fill = new SolidBrush(c.Solid ? accent : Color.FromArgb(on ? 70 : 42, 255, 255, 255))) g.FillPath(fill, p);
                    using (SolidBrush ink = new SolidBrush(c.Solid && accent.GetBrightness() > .5 ? Color.Black : Color.White)) using (StringFormat s = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center }) g.DrawString(c.Label, f, ink, c.Box, s);
                }
            }
        }
        static GraphicsPath Round(RectangleF b, float r) { GraphicsPath p = new GraphicsPath(); p.AddArc(b.X, b.Y, 2 * r, 2 * r, 180, 90); p.AddArc(b.Right - 2 * r, b.Y, 2 * r, 2 * r, 270, 90); p.AddArc(b.Right - 2 * r, b.Bottom - 2 * r, 2 * r, 2 * r, 0, 90); p.AddArc(b.X, b.Bottom - 2 * r, 2 * r, 2 * r, 90, 90); p.CloseFigure(); return p; }

        /* The same five moves the Look panel shows. */
        void Wave(Graphics g, float cx, float cy, double t, double v)
        {
            if (anim == "bars") { for (int i = -4; i <= 4; i++) { double e = 1 - Math.Abs(i) * .17; float y = S((float)(2 + (1.5 + v * 12) * e * (.45 + .55 * Math.Abs(Math.Sin(t * 4.3 + i * 1.7))))); using (Pen p = Ink(.55 + .45 * e, 3)) g.DrawLine(p, cx + S(i * 7), cy - y, cx + S(i * 7), cy + y); } return; }
            if (anim == "dots") { for (int i = -3; i <= 3; i++) { double b = .5 + .5 * Math.Sin(t * 5 - i * .9); Dot(g, cx + S(i * 12), cy, S((float)(1.7 + (.5 + v * 4.2) * b * (1 - Math.Abs(i) * .16))), .4 + .6 * b * (.4 + v)); } return; }
            if (anim == "pulse") { for (int i = 0; i < 3; i++) { double q = (t * .55 + i / 3.0) % 1; float r = S((float)(4 + q * (7 + 8 * v))); using (Pen p = Ink(Math.Pow(1 - q, 1.5) * (.25 + v * .75), 1.3f)) g.DrawEllipse(p, cx - r, cy - r, 2 * r, 2 * r); } Dot(g, cx, cy, S((float)(3.2 + v * 2.6)), 1); return; }
            if (anim == "orbit") { for (int n = 0; n < 3; n++) for (int i = 0; i < 12; i++) { double a = t * (2.1 + v) + n * 2.094 - i * .13, r = 7 + v * 5; Dot(g, cx + S((float)(Math.Cos(a) * r * 1.7)), cy + S((float)(Math.Sin(a) * r * .62)), S((float)(2.4 - i * .16)), Math.Pow(1 - i / 12.0, 1.6)); } Dot(g, cx, cy, S((float)(1.8 + v * 2)), .9); return; }
            double[][] lines = { new double[] { 1, 1, 5.2 }, new double[] { .6, .4, -3.7 }, new double[] { .35, .22, 2.6 } };
            foreach (double[] l in lines) { PointF[] pts = new PointF[61]; for (int i = 0; i <= 60; i++) { double x = i / 30.0 - 1, e = Math.Pow(1 - x * x, 2); pts[i] = new PointF(cx + S((float)(x * 58)), cy + S((float)(Math.Sin(x * 8.5 + t * l[2]) * e * 40 * (.03 + .33 * v * l[0])))); } using (Pen p = Ink(l[1], 1.6f)) g.DrawLines(p, pts); }
        }
        Pen Ink(double o, float w) { return new Pen(Color.FromArgb((int)(255 * Math.Max(0, Math.Min(1, o))), accent), S(w)) { StartCap = LineCap.Round, EndCap = LineCap.Round }; }
        void Dot(Graphics g, float x, float y, float r, double o) { using (SolidBrush b = new SolidBrush(Color.FromArgb((int)(255 * Math.Max(0, Math.Min(1, o))), accent))) g.FillEllipse(b, x - r, y - r, 2 * r, 2 * r); }

        protected override void OnMouseMove(MouseEventArgs e) { int was = hover; hover = -1; for (int i = 0; i < buttons.Count; i++) if (buttons[i].Box.Contains(e.Location)) hover = i; Cursor = hover >= 0 ? Cursors.Hand : Cursors.Default; if (was != hover) Invalidate(); base.OnMouseMove(e); }
        protected override void OnMouseLeave(EventArgs e) { hover = -1; Invalidate(); base.OnMouseLeave(e); }
        protected override void OnMouseClick(MouseEventArgs e)
        {
            base.OnMouseClick(e); if (e.Button != MouseButtons.Left) return; string does = "";
            foreach (Button1 b in buttons) if (b.Box.Contains(e.Location)) does = b.Does;
            if (does == "stop") { Event("stop", null); Stop(); }
            else if (does == "yes" || does == "no") { Dictionary<string, object> d = new Dictionary<string, object>(); d["value"] = does; buttons.Clear(); Invalidate(); Event("answer", d); }
            else if (does == "copy") { try { Clipboard.SetText(text); copied = "Copied"; Place(); Invalidate(); } catch (Exception) { } }
            else if (does == "close") { mutedUntil = time.ElapsedMilliseconds + 1200; Event("close", null); Leave(); }
        }
    }

    /* ---------- the wake phrase ---------- */
    static class Ears
    {
        /* Windows's own recogniser, which works offline and here only listens for these exact words. Jarvis checks what it caught once more. */
        public static int Run(Jarvis jarvis, string file)
        {
            Dictionary<string, object> want = new JavaScriptSerializer().DeserializeObject(File.ReadAllText(file, Encoding.UTF8)) as Dictionary<string, object>; List<string> phrases = new List<string>();
            object list; if (want != null && want.TryGetValue("phrases", out list) && list is object[]) foreach (object p in (object[])list) phrases.Add(Convert.ToString(p, CultureInfo.InvariantCulture)); if (phrases.Count == 0) return 2;
            RecognizerInfo best = null; foreach (RecognizerInfo r in SpeechRecognitionEngine.InstalledRecognizers()) if (r.Culture.TwoLetterISOLanguageName == "en" && (best == null || r.Culture.Name == CultureInfo.CurrentUICulture.Name)) best = r;
            if (best == null) { Console.Error.WriteLine("no English speech recogniser"); return 3; }
            using (SpeechRecognitionEngine ear = new SpeechRecognitionEngine(best))
            {
                GrammarBuilder g = new GrammarBuilder(new Choices(phrases.ToArray())); g.Culture = best.Culture; ear.LoadGrammar(new Grammar(g));
                ear.SetInputToDefaultAudioDevice(); // fails when there is no microphone; Jarvis starts this again every minute
                ear.SpeechRecognized += delegate(object o, SpeechRecognizedEventArgs e)
                {
                    if (e.Result == null || e.Result.Confidence < .55f) return; Dictionary<string, object> m = new Dictionary<string, object>();
                    try { m["clip"] = Convert.ToBase64String(Clip(e.Result.Audio)); } catch (Exception) { } jarvis.Tell("/api/wake", m);
                };
                ManualResetEvent done = new ManualResetEvent(false); ear.RecognizeCompleted += delegate { done.Set(); };
                ear.RecognizeAsync(RecognizeMode.Multiple); done.WaitOne(); // the microphone went away
            }
            return 4;
        }

        /* The last two and a half seconds at 16 kHz, 16-bit, one channel, which is what the voice check expects. */
        static byte[] Clip(RecognizedAudio a)
        {
            byte[] raw; using (MemoryStream s = new MemoryStream()) { a.WriteToAudioStream(s); raw = s.ToArray(); }
            int rate = a.Format.SamplesPerSecond, bytes = a.Format.BitsPerSample / 8 * a.Format.ChannelCount; if (a.Format.BitsPerSample != 16) return new byte[0];
            int n = raw.Length / bytes, want = (int)((long)n * 16000 / rate), from = Math.Max(0, want - 40000); byte[] b = new byte[(want - from) * 2];
            for (int i = from; i < want; i++) { double at = (double)i * rate / 16000; int x = Math.Min(n - 1, (int)at), y = Math.Min(n - 1, x + 1); double part = at - x; short v = (short)(BitConverter.ToInt16(raw, x * bytes) * (1 - part) + BitConverter.ToInt16(raw, y * bytes) * part); b[(i - from) * 2] = (byte)(v & 255); b[(i - from) * 2 + 1] = (byte)((v >> 8) & 255); }
            return b;
        }
    }

    /* ---------- the microphone ---------- */
    static class Mic
    {
        const int COUNT = 8, SIZE = 3200; // a tenth of a second each
        public static int Run()
        {
            Native.WaveFormat f = new Native.WaveFormat { Tag = 1, Channels = 1, Rate = 16000, Bytes = 32000, Align = 2, Bits = 16, Extra = 0 }; IntPtr wave; AutoResetEvent ready = new AutoResetEvent(false);
            if (Native.waveInOpen(out wave, 0xFFFFFFFF, ref f, ready.SafeWaitHandle.DangerousGetHandle(), IntPtr.Zero, 0x50000) != 0) return 4; // the default microphone; ready is set each time a piece is full
            int head = Marshal.SizeOf(typeof(Native.WaveHead)), flags = (int)Marshal.OffsetOf(typeof(Native.WaveHead), "Flags"), got = (int)Marshal.OffsetOf(typeof(Native.WaveHead), "Got"); IntPtr[] heads = new IntPtr[COUNT], data = new IntPtr[COUNT];
            for (int i = 0; i < COUNT; i++) { data[i] = Marshal.AllocHGlobal(SIZE); heads[i] = Marshal.AllocHGlobal(head); Marshal.StructureToPtr(new Native.WaveHead { Data = data[i], Length = SIZE }, heads[i], false); if (Native.waveInPrepareHeader(wave, heads[i], head) != 0 || Native.waveInAddBuffer(wave, heads[i], head) != 0) return 4; }
            if (Native.waveInStart(wave) != 0) return 4; byte[] b = new byte[SIZE]; int next = 0;
            using (Stream o = Console.OpenStandardOutput())
                for (; ; )
                {
                    if (!ready.WaitOne(3000)) return 5; // unplugged
                    while ((Marshal.ReadInt32(heads[next], flags) & 1) != 0) // full, and taken in the order they were handed over
                    {
                        int n = Marshal.ReadInt32(heads[next], got); Marshal.Copy(data[next], b, 0, n); try { o.Write(b, 0, n); o.Flush(); } catch (IOException) { return 0; }
                        if (Native.waveInAddBuffer(wave, heads[next], head) != 0) return 5; next = (next + 1) % COUNT;
                    }
                }
        }
    }

    /* ---------- Jarvis's own window ---------- */
    static class Window
    {
        /* In app mode the title is the page's alone. An ordinary browser window adds the browser's name to it. */
        public static bool IsJarvis(string process, string title) { return title == "Jarvis" && (process == "msedge" || process == "chrome"); }

        public static int Open(int port, string folder)
        {
            IntPtr found = IntPtr.Zero;
            Native.EnumWindows(delegate(IntPtr w, IntPtr x) { if (!Native.IsWindowVisible(w) || Native.Title(w) != "Jarvis") return true; uint pid; Native.GetWindowThreadProcessId(w, out pid); try { using (Process p = Process.GetProcessById((int)pid)) if (IsJarvis(p.ProcessName, "Jarvis")) { found = w; return false; } } catch (Exception) { } return true; }, IntPtr.Zero);
            if (found != IntPtr.Zero) { if (Native.IsIconic(found)) Native.ShowWindow(found, 9); Native.SetForegroundWindow(found); return 0; }
            string url = "http://localhost:" + port.ToString(CultureInfo.InvariantCulture) + "/", bin = null;
            foreach (string root in new string[] { Environment.GetEnvironmentVariable("ProgramFiles(x86)"), Environment.GetEnvironmentVariable("ProgramFiles"), Environment.GetEnvironmentVariable("LOCALAPPDATA") })
                foreach (string tail in new string[] { @"Microsoft\Edge\Application\msedge.exe", @"Google\Chrome\Application\chrome.exe" }) if (bin == null && !string.IsNullOrEmpty(root) && File.Exists(Path.Combine(root, tail))) bin = Path.Combine(root, tail);
            if (bin == null) { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); return 0; }
            Process.Start(new ProcessStartInfo(bin, "--app=" + url + " --user-data-dir=\"" + folder.TrimEnd('\\') + "\" --no-first-run --no-default-browser-check --autoplay-policy=no-user-gesture-required") { UseShellExecute = false }); return 0;
        }
    }

    static class Native
    {
        public delegate IntPtr KeyHook(int code, IntPtr what, IntPtr data);
        public delegate bool EachWindow(IntPtr window, IntPtr extra);
        [StructLayout(LayoutKind.Sequential, Pack = 1)] public struct WaveFormat { public ushort Tag, Channels; public uint Rate, Bytes; public ushort Align, Bits, Extra; }
        [StructLayout(LayoutKind.Sequential)] public struct WaveHead { public IntPtr Data; public uint Length, Got; public IntPtr User; public uint Flags, Loops; public IntPtr Next, Reserved; }

        [DllImport("user32.dll", SetLastError = true)] public static extern bool RegisterHotKey(IntPtr window, int id, uint mods, uint key);
        [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr window, int id);
        [DllImport("user32.dll", SetLastError = true)] public static extern IntPtr SetWindowsHookEx(int kind, KeyHook hook, IntPtr module, uint thread);
        [DllImport("user32.dll")] public static extern bool UnhookWindowsHookEx(IntPtr hook);
        [DllImport("user32.dll")] public static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr what, IntPtr data);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr GetModuleHandle(string name);
        [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
        [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr window, int how);
        [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr window);
        [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
        [DllImport("user32.dll")] public static extern bool EnumWindows(EachWindow each, IntPtr extra);
        [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int most);
        [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int w, int h, uint flags);
        [DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint state);
        [DllImport("winmm.dll")] public static extern int waveInOpen(out IntPtr wave, uint device, ref WaveFormat format, IntPtr ready, IntPtr extra, uint flags);
        [DllImport("winmm.dll")] public static extern int waveInPrepareHeader(IntPtr wave, IntPtr head, int size);
        [DllImport("winmm.dll")] public static extern int waveInAddBuffer(IntPtr wave, IntPtr head, int size);
        [DllImport("winmm.dll")] public static extern int waveInStart(IntPtr wave);
        public static string Title(IntPtr w) { StringBuilder s = new StringBuilder(512); GetWindowText(w, s, s.Capacity); return s.ToString(); }
    }
}
