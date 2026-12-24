package com.stazixls.virage;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

/** Le widget de l'écran d'accueil : autant de boutons que sa taille le permet, dans l'ordre choisi. */
public class Widget extends AppWidgetProvider {
  private static final int BORD = 10, LARGE = 66, HAUT = 62; // en dp : bord du widget, puis place minimale d'un bouton
  static final String FAIRE = "faire";

  @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { for (int id : ids) draw(c, m, id, m.getAppWidgetOptions(id)); }
  @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle size) { draw(c, m, id, size); }
  @Override public void onDeleted(Context c, int[] ids) { Choix.forget(c, ids); }

  static void draw(Context c, AppWidgetManager m, int id, Bundle o) {
    Choix q = Choix.load(c, id);
    m.updateAppWidget(id, new RemoteViews( // couché, puis debout
        view(c, q, o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH), o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT)),
        view(c, q, o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH), o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT))));
  }

  static RemoteViews view(Context c, Choix q, int w, int h) {
    w = (w > 0 ? w : 280) - BORD; h = (h > 0 ? h : 80) - BORD; // certains écrans d'accueil ne disent pas la taille
    int all = q.boutons.size(), lines = Math.max(1, h / HAUT), cols = Math.max(1, Math.min(w / LARGE, lines > 1 ? Math.max(Math.min(4, all), (all + lines - 1) / lines) : all));
    int n = Math.min(all, cols * lines), rows = (n + cols - 1) / cols;
    boolean named = q.noms && h / rows >= 58 && w / cols >= 62;
    Context t = q.theme == Choix.AUTO ? null : themed(c, q.theme); // sans choix de thème, les couleurs restent celles des ressources, qui suivent le téléphone
    RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
    v.removeAllViews(R.id.lignes);
    v.setInt(R.id.fond, "setImageAlpha", q.fond * 255 / 100);
    if (t != null) v.setInt(R.id.fond, "setColorFilter", t.getColor(R.color.w_fond));
    for (int r = 0, i = 0; r < rows; r++) {
      RemoteViews row = new RemoteViews(c.getPackageName(), R.layout.w_ligne);
      for (int end = n - (rows - 1 - r) * cols; i < end; i++) { // la première ligne prend le reste : ses boutons sont plus larges
        int k = Choix.index(q.boutons.get(i));
        RemoteViews b = new RemoteViews(c.getPackageName(), i == 0 ? R.layout.w_bouton_fort : R.layout.w_bouton);
        b.setImageViewResource(R.id.icone, Choix.ICONES[k]);
        b.setTextViewText(R.id.nom, c.getText(Choix.NOMS[k]));
        b.setViewVisibility(R.id.nom, named ? View.VISIBLE : View.GONE);
        b.setContentDescription(R.id.bouton, c.getText(Choix.NOMS[k]));
        if (i == 0 && q.couleur > 0) paint(b, Choix.COULEURS[q.couleur][0], Choix.COULEURS[q.couleur][1]);
        else if (t != null) paint(b, t.getColor(i == 0 ? R.color.w_accent : R.color.w_touche), t.getColor(i == 0 ? R.color.w_sur_accent : R.color.w_texte));
        // Une action par bouton : sans elle, Android remet juste devant l'appli déjà ouverte.
        b.setOnClickPendingIntent(R.id.bouton, PendingIntent.getActivity(c, k, new Intent(c, Ouvrir.class).setAction("com.stazixls.virage." + Choix.ACTIONS[k]).putExtra(FAIRE, Choix.ACTIONS[k]).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        row.addView(R.id.ligne, b);
      }
      v.addView(R.id.lignes, row);
    }
    return v;
  }

  private static void paint(RemoteViews b, int back, int text) { b.setInt(R.id.touche, "setColorFilter", back); b.setInt(R.id.icone, "setColorFilter", text); b.setTextColor(R.id.nom, text); }

  private static Context themed(Context c, int theme) {
    Configuration q = new Configuration(c.getResources().getConfiguration());
    q.uiMode = q.uiMode & ~Configuration.UI_MODE_NIGHT_MASK | (theme == Choix.SOMBRE ? Configuration.UI_MODE_NIGHT_YES : Configuration.UI_MODE_NIGHT_NO);
    return c.createConfigurationContext(q);
  }
}
