package com.stazixls.virage;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.ResolveInfo;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.widget.Toast;
import androidx.browser.customtabs.CustomTabColorSchemeParams;
import androidx.browser.customtabs.CustomTabsClient;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.browser.customtabs.CustomTabsService;
import androidx.browser.customtabs.CustomTabsServiceConnection;
import androidx.browser.customtabs.CustomTabsSession;
import androidx.browser.trusted.TrustedWebActivityIntentBuilder;
import androidx.browser.trusted.sharing.ShareData;
import androidx.browser.trusted.sharing.ShareTarget;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/** Ouvre le site en plein écran dans le navigateur du téléphone (Trusted Web Activity) et lui passe les fichiers reçus. */
public class Ouvrir extends Activity {
  private static final Uri SITE = Uri.parse("https://virage-photo.pages.dev/");
  private static final String TWA = "androidx.browser.trusted.category.TrustedWebActivities";
  private static final List<String> TYPES = Arrays.asList("virage", "vbug", "dng", "cr2", "cr3", "nef", "arw", "raf", "orf", "rw2", "jpg", "jpeg", "png", "webp", "avif", "heic", "heif", "tif", "tiff", "jxl");
  private CustomTabsServiceConnection link;
  private String faire = ""; // bouton touché dans le widget

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    String q = getIntent().getStringExtra(Widget.FAIRE);
    if (Choix.index(q) >= 0) faire = q;
    boolean photo = !faire.isEmpty() && !Arrays.asList("creer", "montage", "qr").contains(faire); // les autres agissent sur une photo : on la choisit d'abord
    if (!photo || !ready()) read(getIntent());
    else if (state == null) try { startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_ALLOW_MULTIPLE, faire.equals("ouvrir")), 1); } catch (ActivityNotFoundException e) { read(getIntent()); }
  }

  @Override protected void onActivityResult(int code, int result, Intent i) { if (result == RESULT_OK && i != null) read(i); else finish(); }

  private void read(Intent i) { new Thread(() -> { ArrayList<Uri> files = received(i); runOnUiThread(() -> start(files)); }).start(); }

  /** Le site reçoit les fichiers par son service worker, posé à la première visite (compter une minute). Avant ça, ils partiraient sur le réseau : on ne les donne pas. */
  private boolean ready() { return getPreferences(MODE_PRIVATE).getBoolean("deja", false) && System.currentTimeMillis() - getPreferences(MODE_PRIVATE).getLong("depuis", 0) > 60000; }

  private void start(ArrayList<Uri> files) {
    if (isFinishing() || isDestroyed()) return;
    if (!files.isEmpty() && !ready()) { files.clear(); say(R.string.premiere); }
    String browser = browser();
    link = new CustomTabsServiceConnection() {
      @Override public void onCustomTabsServiceConnected(ComponentName name, CustomTabsClient client) { client.warmup(0); open(client.newSession(null, 1), files); /* toujours la même session : Chrome réutilise la page déjà ouverte au lieu d'en empiler une */ }
      @Override public void onServiceDisconnected(ComponentName name) { }
    };
    if (browser == null || !CustomTabsClient.bindCustomTabsService(this, browser, link)) { link = null; plain(); }
  }

  private void open(CustomTabsSession session, List<Uri> files) {
    if (isFinishing()) return;
    if (session == null) { plain(); return; }
    CustomTabColorSchemeParams dark = bars(Color.rgb(0x2b, 0x2b, 0x2b)), light = bars(Color.rgb(0xf4, 0xf4, 0xf4));
    TrustedWebActivityIntentBuilder b = new TrustedWebActivityIntentBuilder(page(files)).setColorScheme(CustomTabsIntent.COLOR_SCHEME_SYSTEM).setDefaultColorSchemeParams(light).setColorSchemeParams(CustomTabsIntent.COLOR_SCHEME_DARK, dark);
    if (!files.isEmpty()) b.setShareParams(new ShareTarget(SITE + "partage", ShareTarget.METHOD_POST, ShareTarget.ENCODING_TYPE_MULTIPART,
        new ShareTarget.Params("faire", null, Collections.singletonList(new ShareTarget.FileFormField("photos", Arrays.asList("image/*", "application/x-virage", "application/octet-stream"))))), new ShareData(faire, null, files));
    b.build(session).launchTrustedWebActivity(this);
    if (!getPreferences(MODE_PRIVATE).getBoolean("deja", false)) getPreferences(MODE_PRIVATE).edit().putBoolean("deja", true).putLong("depuis", System.currentTimeMillis()).apply();
    finish();
  }

  private static CustomTabColorSchemeParams bars(int c) { return new CustomTabColorSchemeParams.Builder().setToolbarColor(c).setNavigationBarColor(c).build(); }

  private Uri page(List<Uri> files) { return files.isEmpty() && !faire.isEmpty() && !faire.equals("ouvrir") ? Uri.parse(SITE + "#" + faire) : SITE; }

  private void plain() { // aucun navigateur compatible : le site s'ouvre dans une page ordinaire
    try { startActivity(new Intent(Intent.ACTION_VIEW, page(Collections.emptyList()))); } catch (ActivityNotFoundException e) { say(R.string.navigateur); }
    finish();
  }

  private String browser() {
    String usual = CustomTabsClient.getPackageName(this, null); // le navigateur par défaut d'abord
    List<ResolveInfo> l = getPackageManager().queryIntentServices(new Intent(CustomTabsService.ACTION_CUSTOM_TABS_CONNECTION), android.content.pm.PackageManager.GET_RESOLVED_FILTER);
    String found = null;
    for (ResolveInfo r : l) if (r.filter != null && r.filter.hasCategory(TWA)) { if (r.serviceInfo.packageName.equals(usual)) return usual; if (found == null) found = r.serviceInfo.packageName; }
    return found;
  }

  private ArrayList<Uri> received(Intent i) {
    ArrayList<Uri> all = new ArrayList<>(), good = new ArrayList<>();
    if (Intent.ACTION_SEND_MULTIPLE.equals(i.getAction())) { ArrayList<Uri> l = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM); if (l != null) all.addAll(l); }
    else if (Intent.ACTION_SEND.equals(i.getAction())) all.add(i.getParcelableExtra(Intent.EXTRA_STREAM));
    else if (i.getClipData() != null) for (int k = 0; k < i.getClipData().getItemCount(); k++) all.add(i.getClipData().getItemAt(k).getUri()); // plusieurs photos choisies depuis le widget
    else if (i.getData() != null) all.add(i.getData());
    for (Uri u : all) if (u != null && "content".equals(u.getScheme()) && good.size() < 20 && (u = usable(u)) != null) good.add(u);
    if (good.isEmpty() && !all.isEmpty()) say(R.string.inconnu);
    return good;
  }

  /** L'adresse à donner à Chrome, ou null si ce n'est pas un fichier pour nous. */
  private Uri usable(Uri u) {
    try {
      String type = getContentResolver().getType(u), n = null;
      if (type != null && type.startsWith("image/")) return u;
      try (Cursor c = getContentResolver().query(u, new String[] {OpenableColumns.DISPLAY_NAME}, null, null, null)) { if (c != null && c.moveToFirst()) n = c.getString(0); }
      if (n == null) n = String.valueOf(u.getLastPathSegment());
      if (!TYPES.contains(n.substring(n.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT))) return null;
      return "application/octet-stream".equals(type) || "application/x-virage".equals(type) ? u : Recus.copy(this, u, n);
    } catch (RuntimeException | java.io.IOException e) { return null; } // fichier disparu, accès refusé ou plus de place
  }

  private void say(int text) { runOnUiThread(() -> Toast.makeText(this, text, Toast.LENGTH_LONG).show()); }

  @Override protected void onDestroy() { super.onDestroy(); if (link != null) unbindService(link); }
}
