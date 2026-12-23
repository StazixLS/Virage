// Installateur de Virage pour le compte Windows en cours, sans droits administrateur.
// Le même programme, copié à côté de l'app, sert à désinstaller (/uninstall). /S : sans fenêtre.
using System;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Installateur de Virage")]
[assembly: AssemblyProduct("Virage")]
[assembly: AssemblyVersion("1.0.0.0")]

static class Installer {
  static readonly bool Fr = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "fr";
  static readonly string Dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Virage");
  static readonly string Exe = Path.Combine(Dir, "Virage.exe"), Gone = Path.Combine(Dir, "Desinstaller.exe");
  static readonly string Menu = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Virage.lnk");
  static readonly string Desk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Virage.lnk");
  static readonly string[] Files = { "Virage.exe", "Microsoft.Web.WebView2.Core.dll", "Microsoft.Web.WebView2.WinForms.dll", "WebView2Loader.dll", "projet.ico", "bug.ico", "LICENCE-WebView2.txt" };
  static readonly string[] Images = { ".jpg", ".jpeg", ".png", ".webp", ".avif", ".heic", ".tif", ".tiff", ".jxl", ".dng", ".cr2", ".cr3", ".nef", ".arw", ".raf", ".orf", ".rw2" };
  const string Classes = @"Software\Classes\", Uninstall = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Virage";

  static string T(string fr, string en) { return Fr ? fr : en; }

  [STAThread]
  static int Main(string[] args) {
    bool silent = args.Contains("/S"), remove = args.Contains("/uninstall");
    Application.EnableVisualStyles();
    try {
      if (remove) {
        if (!silent && MessageBox.Show(T("Désinstaller Virage ?\n\nTes photos et tes projets enregistrés ne sont pas touchés.", "Uninstall Virage?\n\nYour saved photos and projects are not touched."), "Virage", MessageBoxButtons.OKCancel) != DialogResult.OK) return 1;
        Remove();
        if (!silent) MessageBox.Show(T("Virage est désinstallé.", "Virage is uninstalled."), "Virage");
        return 0;
      }
      if (silent) { Install(!args.Contains("/sansbureau")); return 0; }
      using (Form f = Ask()) Application.Run(f);
      return 0;
    } catch (Exception e) {
      string m = Running() ? T("Virage est ouvert. Ferme-le, puis recommence.", "Virage is open. Close it and try again.") : e.Message;
      if (silent) Console.Error.WriteLine(m); else MessageBox.Show(m, "Virage", MessageBoxButtons.OK, MessageBoxIcon.Warning);
      return 2;
    }
  }

  static bool Running() { return Process.GetProcessesByName("Virage").Length > 0; }

  static Form Ask() {
    Form f = new Form();
    f.Text = T("Installer Virage", "Install Virage"); f.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); f.Font = new Font("Segoe UI", 10);
    f.AutoScaleMode = AutoScaleMode.Dpi; f.AutoScaleDimensions = new SizeF(96, 96); f.ClientSize = new Size(440, 270);
    f.BackColor = Color.FromArgb(0x20, 0x20, 0x20); f.ForeColor = Color.FromArgb(0xf0, 0xf0, 0xf0);
    f.FormBorderStyle = FormBorderStyle.FixedDialog; f.MaximizeBox = false; f.StartPosition = FormStartPosition.CenterScreen;
    PictureBox logo = new PictureBox(); logo.Image = new Icon(f.Icon, 64, 64).ToBitmap(); logo.SizeMode = PictureBoxSizeMode.Zoom; logo.SetBounds(28, 26, 64, 64);
    Label name = new Label(); name.Text = "Virage"; name.Font = new Font("Segoe UI", 22, FontStyle.Bold); name.SetBounds(106, 32, 300, 50);
    Label text = new Label(); text.Text = T("Les projets .virage s'ouvriront avec Virage d'un double-clic. L'installation concerne seulement ton compte Windows.", ".virage projects will open in Virage with a double-click. This installs for your Windows account only."); text.SetBounds(28, 106, 384, 62);
    CheckBox desk = new CheckBox(); desk.Text = T("Mettre une icône sur le bureau", "Add a desktop icon"); desk.Checked = true; desk.SetBounds(30, 170, 380, 28);
    Button go = new Button(); go.Text = T("Installer", "Install"); go.FlatStyle = FlatStyle.Flat; go.FlatAppearance.BorderSize = 0; go.BackColor = Color.FromArgb(0xb7, 0x9b, 0xff); go.ForeColor = Color.Black; go.SetBounds(272, 212, 140, 38);
    go.Click += delegate {
      go.Enabled = false;
      try { Install(desk.Checked); Process.Start(Exe); f.Close(); }
      catch (Exception e) { go.Enabled = true; MessageBox.Show(Running() ? T("Virage est ouvert. Ferme-le, puis recommence.", "Virage is open. Close it and try again.") : e.Message, "Virage", MessageBoxButtons.OK, MessageBoxIcon.Warning); }
    };
    f.AcceptButton = go; f.Controls.AddRange(new Control[] { logo, name, text, desk, go });
    return f;
  }

  static void Install(bool desk) {
    Directory.CreateDirectory(Dir);
    foreach (string n in Files) using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(n)) using (FileStream o = File.Create(Path.Combine(Dir, n))) s.CopyTo(o);
    if (!string.Equals(Application.ExecutablePath, Gone, StringComparison.OrdinalIgnoreCase)) File.Copy(Application.ExecutablePath, Gone, true);
    string open = "\"" + Exe + "\" \"%1\"";
    Kind(".virage", "Virage.Projet", T("Projet Virage", "Virage project"), "application/x-virage", "projet.ico", open);
    Kind(".vbug", "Virage.Bug", T("Rapport de bug Virage", "Virage bug report"), "application/x-virage-bug", "bug.ico", open);
    // Pour les images, Virage s'ajoute seulement à « Ouvrir avec » : l'app par défaut de la personne ne change pas.
    Set(Classes + @"Applications\Virage.exe", "FriendlyAppName", "Virage");
    Set(Classes + @"Applications\Virage.exe\shell\open\command", "", open);
    foreach (string e in Images) Set(Classes + @"Applications\Virage.exe\SupportedTypes", e, "");
    Link(Menu); if (desk) Link(Desk);
    Set(Uninstall, "DisplayName", "Virage"); Set(Uninstall, "DisplayIcon", Exe); Set(Uninstall, "DisplayVersion", "1.0.0"); Set(Uninstall, "Publisher", "StazixLS"); Set(Uninstall, "InstallLocation", Dir);
    Set(Uninstall, "UninstallString", "\"" + Gone + "\" /uninstall"); Set(Uninstall, "QuietUninstallString", "\"" + Gone + "\" /uninstall /S");
    using (RegistryKey k = Registry.CurrentUser.CreateSubKey(Uninstall)) { k.SetValue("NoModify", 1); k.SetValue("NoRepair", 1); k.SetValue("EstimatedSize", (int)(Files.Sum(n => new FileInfo(Path.Combine(Dir, n)).Length) / 1024)); }
    SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero); // l'Explorateur relit les icônes
  }

  static void Kind(string ext, string id, string name, string type, string icon, string open) {
    Set(Classes + ext, "", id); Set(Classes + ext, "Content Type", type); Set(Classes + ext + @"\OpenWithProgids", id, "");
    Set(Classes + id, "", name); Set(Classes + id + @"\DefaultIcon", "", Path.Combine(Dir, icon)); Set(Classes + id + @"\shell\open\command", "", open);
  }

  static void Set(string key, string name, string value) { using (RegistryKey k = Registry.CurrentUser.CreateSubKey(key)) k.SetValue(name, value); }

  static void Link(string path) {
    dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
    dynamic l = shell.CreateShortcut(path); l.TargetPath = Exe; l.WorkingDirectory = Dir; l.Description = T("Retouche photo", "Photo editor"); l.Save();
  }

  static void Remove() {
    if (Running()) throw new InvalidOperationException();
    foreach (string[] k in new[] { new[] { ".virage", "Virage.Projet" }, new[] { ".vbug", "Virage.Bug" } }) {
      using (RegistryKey e = Registry.CurrentUser.OpenSubKey(Classes + k[0], true)) if (e != null && (string)e.GetValue("") == k[1]) { e.Close(); Registry.CurrentUser.DeleteSubKeyTree(Classes + k[0], false); } // sauf si un autre logiciel a repris l'extension
      Registry.CurrentUser.DeleteSubKeyTree(Classes + k[1], false);
    }
    Registry.CurrentUser.DeleteSubKeyTree(Classes + @"Applications\Virage.exe", false); Registry.CurrentUser.DeleteSubKeyTree(Uninstall, false);
    File.Delete(Menu); File.Delete(Desk);
    foreach (string n in Files) File.Delete(Path.Combine(Dir, n));
    SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero);
    // Ce programme ne peut pas s'effacer lui-même : une commande le fait juste après, puis retire le dossier s'il est vide.
    ProcessStartInfo c = new ProcessStartInfo("cmd.exe", "/c ping -n 3 127.0.0.1 >nul & del \"" + Gone + "\" & rd \"" + Dir + "\""); c.CreateNoWindow = true; c.UseShellExecute = false; c.WorkingDirectory = Path.GetTempPath(); Process.Start(c);
  }

  [DllImport("shell32.dll")]
  static extern void SHChangeNotify(int what, int flags, IntPtr a, IntPtr b);
}
