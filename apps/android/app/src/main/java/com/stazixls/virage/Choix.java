package com.stazixls.virage;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.List;

/** Ce que la personne a choisi pour un widget. */
class Choix {
  static final String[] ACTIONS = {"ouvrir", "creer", "montage", "detourer", "effacer", "auto", "flou", "coloriser", "recadrer", "texte", "qr"};
  static final int[] NOMS = {R.string.w_ouvrir, R.string.w_creer, R.string.w_montage, R.string.w_detourer, R.string.w_effacer, R.string.w_auto, R.string.w_flou, R.string.w_coloriser, R.string.w_recadrer, R.string.w_texte, R.string.w_qr};
  static final int[] ICONES = {R.drawable.w_ouvrir, R.drawable.w_creer, R.drawable.w_montage, R.drawable.w_detourer, R.drawable.w_effacer, R.drawable.w_auto, R.drawable.w_flou, R.drawable.w_coloriser, R.drawable.w_recadrer, R.drawable.w_texte, R.drawable.w_qr};
  /** Couleur du premier bouton, puis de ce qui est écrit dessus. 0 : le violet de Virage, qui suit le thème. */
  static final int[][] COULEURS = {{0, 0}, {0xffb48b64, 0xff1d1207}, {0xff96637a, 0xffffffff}, {0xff6f9c86, 0xff0b1a12}, {0xff4a9ad0, 0xff04141f}, {0xffd9d9d9, 0xff171717}};
  static final int AUTO = 0, CLAIR = 1, SOMBRE = 2;

  final List<String> boutons = new ArrayList<>(); // le premier est mis en avant, les derniers partent quand la place manque
  int theme = AUTO, couleur = 0, fond = 100;
  boolean noms = true;

  private static SharedPreferences store(Context c) { return c.getSharedPreferences("widgets", Context.MODE_PRIVATE); }

  /** Le numéro 0 garde les derniers choix : un nouveau widget part de là. */
  static Choix load(Context c, int id) {
    Choix q = new Choix();
    String[] s = store(c).getString("" + id, store(c).getString("0", "")).split("\\|");
    if (s.length == 5) try { q.theme = Integer.parseInt(s[1]); q.couleur = Math.floorMod(Integer.parseInt(s[2]), COULEURS.length); q.fond = Integer.parseInt(s[3]); q.noms = s[4].equals("1"); } catch (NumberFormatException e) { q = new Choix(); }
    for (String b : s[0].split(",")) if (index(b) >= 0 && !q.boutons.contains(b)) q.boutons.add(b);
    if (q.boutons.isEmpty()) for (int i = 0; i < 5; i++) q.boutons.add(ACTIONS[i]);
    return q;
  }

  void save(Context c, int id) { store(c).edit().putString("" + id, String.join(",", boutons) + "|" + theme + "|" + couleur + "|" + fond + "|" + (noms ? 1 : 0)).apply(); }
  static void forget(Context c, int[] ids) { SharedPreferences.Editor e = store(c).edit(); for (int id : ids) e.remove("" + id); e.apply(); }
  static int index(String b) { for (int i = 0; i < ACTIONS.length; i++) if (ACTIONS[i].equals(b)) return i; return -1; }
}
