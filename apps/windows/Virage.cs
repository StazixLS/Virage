// Fenêtre Windows de Virage : affiche le site avec WebView2 (le moteur d'Edge) et lui passe les fichiers ouverts par double-clic.
// Se compile avec le csc.exe fourni par Windows (C# 5), voir build.ps1.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Pipes;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Virage")]
[assembly: AssemblyProduct("Virage")]
[assembly: AssemblyVersion("1.0.0.0")]

static class Program {
  static readonly string Pipe = "Virage-" + WindowsIdentity.GetCurrent().User.Value;

  [STAThread]
  static void Main(string[] args) {
    string[] files = args.Where(File.Exists).Select(Path.GetFullPath).Take(20).ToArray();
    bool first;
    using (new Mutex(true, "Local\\" + Pipe, out first)) {
      if (!first) { Send(files); return; } // déjà ouvert : la fenêtre existante reçoit les fichiers
      Application.EnableVisualStyles();
      Application.SetCompatibleTextRenderingDefault(false);
      Window w = new Window(files);
      Thread t = new Thread(delegate() { Listen(w); });
      t.IsBackground = true;
      t.Start();
      Application.Run(w);
    }
  }

  static void Send(string[] files) {
    try {
      using (NamedPipeClientStream p = new NamedPipeClientStream(".", Pipe, PipeDirection.Out)) {
        p.Connect(5000);
        AllowSetForegroundWindow(-1);
        byte[] b = Encoding.UTF8.GetBytes(string.Join("\n", files));
        p.Write(b, 0, b.Length);
      }
    } catch (Exception e) { MessageBox.Show(e.Message, "Virage"); }
  }

  static void Listen(Window w) {
    PipeSecurity mine = new PipeSecurity(); // seul ce compte Windows peut écrire ici
    mine.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User, PipeAccessRights.FullControl, System.Security.AccessControl.AccessControlType.Allow));
    while (true) {
      try {
        using (NamedPipeServerStream p = new NamedPipeServerStream(Pipe, PipeDirection.In, 1, PipeTransmissionMode.Byte, PipeOptions.None, 0, 0, mine)) {
          p.WaitForConnection();
          string[] files = new StreamReader(p, Encoding.UTF8).ReadToEnd().Split('\n').Where(File.Exists).Take(20).ToArray();
          w.BeginInvoke((Action)delegate { w.Receive(files); });
        }
      } catch (Exception) { Thread.Sleep(500); }
    }
  }

  [DllImport("user32.dll")]
  static extern bool AllowSetForegroundWindow(int pid);
}

class Window : Form {
  const string Home = "https://virage-photo.pages.dev";
  readonly WebView2 web = new WebView2();
  readonly List<string> waiting = new List<string>(); // reçus avant que la page soit prête
  bool ready;

  public Window(string[] files) {
    Text = "Virage";
    Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
    BackColor = Color.FromArgb(0x20, 0x20, 0x20);
    MinimumSize = new Size(420, 480);
    Size = new Size(1280, 860);
    StartPosition = FormStartPosition.CenterScreen;
    WindowState = FormWindowState.Maximized;
    waiting.AddRange(files);
    web.Dock = DockStyle.Fill;
    web.DefaultBackgroundColor = BackColor;
    Controls.Add(web);
    Load += async delegate { await Open(); };
  }

  protected override void OnHandleCreated(EventArgs e) {
    base.OnHandleCreated(e);
    int on = 1;
    DwmSetWindowAttribute(Handle, 20, ref on, 4); // barre de titre sombre
  }

  async Task Open() {
    try {
      string data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Virage", "Donnees");
      CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, data);
      await web.EnsureCoreWebView2Async(env);
      CoreWebView2 c = web.CoreWebView2;
      c.Settings.IsStatusBarEnabled = false;
      c.WebMessageReceived += delegate(object s, CoreWebView2WebMessageReceivedEventArgs ev) { if (Ours(ev.Source)) { ready = true; Push(); } };
      c.NavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs ev) { if (Ours(ev.Uri)) ready = false; else { ev.Cancel = true; Outside(ev.Uri); } };
      c.NewWindowRequested += delegate(object s, CoreWebView2NewWindowRequestedEventArgs ev) { ev.Handled = true; Outside(ev.Uri); };
      c.DocumentTitleChanged += delegate { Text = c.DocumentTitle.StartsWith("Virage") || c.DocumentTitle == "" ? "Virage" : c.DocumentTitle; };
      c.Navigate(Home + "/");
    } catch (WebView2RuntimeNotFoundException) {
      if (MessageBox.Show("Il manque un composant gratuit de Microsoft, WebView2. Ouvrir sa page pour l'installer ?\n\nA free Microsoft component, WebView2, is missing. Open its page to install it?", "Virage", MessageBoxButtons.OKCancel) == DialogResult.OK) Process.Start("https://developer.microsoft.com/microsoft-edge/webview2/#download");
      Close();
    } catch (Exception e) { MessageBox.Show(e.Message, "Virage"); Close(); }
  }

  static bool Ours(string uri) { Uri u; return Uri.TryCreate(uri, UriKind.Absolute, out u) && u.GetLeftPart(UriPartial.Authority) == Home; }

  static void Outside(string uri) { // les liens vers d'autres sites s'ouvrent dans le navigateur habituel, jamais ici
    Uri u;
    if (Uri.TryCreate(uri, UriKind.Absolute, out u) && (u.Scheme == "https" || u.Scheme == "http")) Process.Start(u.AbsoluteUri);
  }

  public void Receive(string[] files) {
    waiting.AddRange(files);
    if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Maximized;
    Activate();
    Push();
  }

  void Push() {
    if (!ready || waiting.Count == 0) return;
    List<object> handles = new List<object>();
    foreach (string f in waiting) handles.Add(web.CoreWebView2.Environment.CreateWebFileSystemFileHandle(f, CoreWebView2FileSystemHandlePermission.ReadOnly));
    waiting.Clear();
    web.CoreWebView2.PostWebMessageAsJson("\"fichiers\"", handles);
  }

  [DllImport("dwmapi.dll")]
  static extern int DwmSetWindowAttribute(IntPtr h, int what, ref int value, int size);
}
