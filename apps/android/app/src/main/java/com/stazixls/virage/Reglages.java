package com.stazixls.virage;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.Switch;
import android.widget.TextView;

/** Personnaliser le widget. Ouvert par l'écran d'accueil (pour un widget précis) ou par un appui long sur l'icône de l'appli (pour tous ceux déjà posés). */
public class Reglages extends Activity {
  private AppWidgetManager m;
  private int[] ids = {};
  private Choix q;
  private LinearLayout page;
  private FrameLayout look;
  private int w = 360, h = 110;

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    m = AppWidgetManager.getInstance(this);
    int id = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0);
    int[] all = m.getAppWidgetIds(new ComponentName(this, Widget.class));
    setResult(RESULT_CANCELED, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id));
    boolean mine = false;
    for (int a : all) mine |= a == id;
    if (id != 0 && !mine) { finish(); return; }
    ids = id != 0 ? new int[] {id} : all;
    q = Choix.load(this, ids.length > 0 ? ids[ids.length - 1] : 0);
    if (state != null && state.getStringArray("boutons") != null) { q.boutons.clear(); for (String b : state.getStringArray("boutons")) q.boutons.add(b); q.theme = state.getInt("theme"); q.couleur = state.getInt("couleur"); q.fond = state.getInt("fond"); q.noms = state.getBoolean("noms"); }
    if (ids.length > 0) { Bundle o = m.getAppWidgetOptions(ids[ids.length - 1]); if (o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH) > 0) { w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH); h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT); } }

    LinearLayout screen = column();
    screen.setFitsSystemWindows(true);
    look = new FrameLayout(this) { @Override public boolean onInterceptTouchEvent(MotionEvent e) { return true; } }; // un aperçu : ses boutons n'ouvrent rien
    look.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
    FrameLayout stage = new FrameLayout(this);
    stage.setBackground(round(getColor(R.color.r_scene), 0, 0));
    stage.setPadding(dp(12), dp(20), dp(12), dp(20));
    w = Math.min(w, getResources().getConfiguration().screenWidthDp - 24);
    h = Math.min(h, 200);
    stage.addView(look, new FrameLayout.LayoutParams(dp(w), dp(h), Gravity.CENTER));
    screen.addView(stage);
    ScrollView scroll = new ScrollView(this);
    page = column();
    page.setPadding(dp(16), dp(4), dp(16), dp(16));
    scroll.addView(page);
    screen.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
    TextView save = chip(getText(ids.length > 0 ? R.string.r_garder : R.string.r_poser), false);
    save.setBackground(round(getColor(R.color.w_accent), 14, 0));
    save.setTextColor(getColor(R.color.w_sur_accent));
    save.setOnClickListener(v -> save());
    LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, dp(52));
    p.setMargins(dp(16), dp(8), dp(16), dp(12));
    screen.addView(save, p);
    setContentView(screen);
    fill();
  }

  private void fill() {
    look.removeAllViews();
    look.addView(Widget.view(this, q, w, h).apply(this, look));
    page.removeAllViews();
    title(R.string.r_boutons, R.string.r_ordre);
    for (int i = 0; i < Choix.ACTIONS.length; i += 2) {
      LinearLayout line = row();
      for (int k = i; k < i + 2; k++) line.addView(k < Choix.ACTIONS.length ? button(k) : new View(this), cell());
      page.addView(line);
    }
    title(R.string.r_theme, 0);
    LinearLayout line = row();
    int[] themes = {R.string.r_auto, R.string.r_clair, R.string.r_sombre};
    for (int k = 0; k < 3; k++) { int t = k; line.addView(tap(chip(getText(themes[k]), q.theme == k), () -> q.theme = t), cell()); }
    page.addView(line);
    title(R.string.r_couleur, 0);
    line = row();
    CharSequence[] names = getResources().getTextArray(R.array.r_couleurs);
    for (int k = 0; k < Choix.COULEURS.length; k++) {
      int t = k;
      View dot = new View(this);
      dot.setBackground(round(k == 0 ? getColor(R.color.w_accent) : Choix.COULEURS[k][0], 22, q.couleur == k ? getColor(R.color.w_texte) : 0));
      dot.setContentDescription(names[k]);
      dot.setSelected(q.couleur == k);
      line.addView(tap(dot, () -> q.couleur = t), new LinearLayout.LayoutParams(dp(44), dp(44)));
      line.addView(new View(this), new LinearLayout.LayoutParams(0, 1, 1));
    }
    page.addView(line);
    title(R.string.r_fond, 0);
    SeekBar bar = new SeekBar(this);
    bar.setMax(20);
    bar.setProgress(q.fond / 5);
    bar.setContentDescription(getText(R.string.r_fond));
    bar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
      @Override public void onProgressChanged(SeekBar b, int v, boolean user) { if (!user) return; q.fond = v * 5; look.removeAllViews(); look.addView(Widget.view(Reglages.this, q, w, h).apply(Reglages.this, look)); }
      @Override public void onStartTrackingTouch(SeekBar b) { }
      @Override public void onStopTrackingTouch(SeekBar b) { }
    });
    page.addView(bar, new LinearLayout.LayoutParams(-1, dp(44)));
    Switch names2 = new Switch(this);
    names2.setText(R.string.r_noms);
    names2.setTextSize(15);
    names2.setTextColor(getColor(R.color.w_texte));
    names2.setChecked(q.noms);
    names2.setOnCheckedChangeListener((b, on) -> { q.noms = on; fill(); });
    page.addView(names2, new LinearLayout.LayoutParams(-1, dp(52)));
  }

  /** Un bouton du widget, avec sa place dans l'ordre. Un appui l'ajoute à la fin, un autre l'enlève. */
  private View button(int k) {
    String a = Choix.ACTIONS[k];
    int at = q.boutons.indexOf(a);
    TextView t = chip(at < 0 ? getText(Choix.NOMS[k]) : (at + 1) + ". " + getText(Choix.NOMS[k]), at >= 0);
    Drawable d = getDrawable(Choix.ICONES[k]);
    d.setBounds(0, 0, dp(22), dp(22));
    t.setCompoundDrawablesRelative(d, null, null, null);
    t.setCompoundDrawableTintList(ColorStateList.valueOf(getColor(R.color.w_texte)));
    t.setCompoundDrawablePadding(dp(10));
    t.setGravity(Gravity.CENTER_VERTICAL);
    return tap(t, () -> { if (at < 0) q.boutons.add(a); else if (q.boutons.size() > 1) q.boutons.remove(a); });
  }

  private void save() {
    if (ids.length == 0) { // rien de posé : l'écran d'accueil propose de l'ajouter
      if (m.isRequestPinAppWidgetSupported()) { q.save(this, 0); m.requestPinAppWidget(new ComponentName(this, Widget.class), null, null); }
      else android.widget.Toast.makeText(this, R.string.r_main, android.widget.Toast.LENGTH_LONG).show();
      finish();
      return;
    }
    for (int id : ids) { q.save(this, id); Widget.draw(this, m, id, m.getAppWidgetOptions(id)); }
    setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, ids[0]));
    finish();
  }

  @Override protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); if (q == null) return; o.putStringArray("boutons", q.boutons.toArray(new String[0])); o.putInt("theme", q.theme); o.putInt("couleur", q.couleur); o.putInt("fond", q.fond); o.putBoolean("noms", q.noms); }

  private View tap(View v, Runnable r) { v.setClickable(true); v.setFocusable(true); v.setOnClickListener(x -> { r.run(); fill(); }); return v; }
  private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }
  private LinearLayout column() { LinearLayout l = new LinearLayout(this); l.setOrientation(LinearLayout.VERTICAL); return l; }
  private LinearLayout row() { LinearLayout l = new LinearLayout(this); l.setGravity(Gravity.CENTER_VERTICAL); return l; }
  private LinearLayout.LayoutParams cell() { LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, dp(48), 1); p.setMargins(dp(3), dp(3), dp(3), dp(3)); return p; }
  private GradientDrawable round(int color, int radius, int line) { GradientDrawable d = new GradientDrawable(); d.setColor(color); d.setCornerRadius(dp(radius)); if (line != 0) d.setStroke(dp(3), line); return d; }

  private TextView chip(CharSequence text, boolean on) {
    TextView t = new TextView(this);
    t.setText(text);
    t.setTextSize(15);
    t.setTextColor(getColor(R.color.w_texte));
    t.setGravity(Gravity.CENTER);
    t.setPadding(dp(12), 0, dp(12), 0);
    t.setSingleLine();
    t.setSelected(on);
    t.setBackground(round(getColor(R.color.w_touche), 12, on ? getColor(R.color.w_accent) : 0));
    return t;
  }

  private void title(int text, int help) {
    TextView t = new TextView(this);
    t.setText(text);
    t.setTextSize(17);
    t.setTypeface(android.graphics.Typeface.create("sans-serif-medium", 0));
    t.setTextColor(getColor(R.color.w_texte));
    t.setPadding(dp(3), dp(18), dp(3), dp(6));
    if (android.os.Build.VERSION.SDK_INT >= 28) t.setAccessibilityHeading(true);
    page.addView(t);
    if (help == 0) return;
    TextView s = new TextView(this);
    s.setText(help);
    s.setTextColor(getColor(R.color.r_aide));
    s.setPadding(dp(3), 0, dp(3), dp(6));
    page.addView(s);
  }
}
