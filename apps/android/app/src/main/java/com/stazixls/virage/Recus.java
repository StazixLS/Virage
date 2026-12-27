package com.stazixls.virage;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** Chrome jette un fichier dont le type est inconnu. On en garde une copie et on la lui donne avec le bon type. */
public class Recus extends ContentProvider {
  private static final long JOUR = 24 * 3600 * 1000L;

  private static File dir(Context c) { File d = new File(c.getCacheDir(), "recus"); d.mkdirs(); return d; }

  /** À appeler hors du fil de l'interface : le fichier peut venir du réseau. */
  static Uri copy(Context c, Uri from, String name) throws IOException {
    File[] old = dir(c).listFiles();
    if (old != null) for (File f : old) if (System.currentTimeMillis() - f.lastModified() > JOUR) f.delete();
    File f = new File(dir(c), System.nanoTime() + "_" + new File(name).getName());
    try (InputStream i = c.getContentResolver().openInputStream(from); OutputStream o = new FileOutputStream(f)) {
      if (i == null) throw new FileNotFoundException();
      byte[] b = new byte[65536];
      for (int n; (n = i.read(b)) > 0;) o.write(b, 0, n);
    }
    return new Uri.Builder().scheme("content").authority(c.getPackageName() + ".recus").appendPath(f.getName()).build();
  }

  private File file(Uri u) { return new File(dir(getContext()), new File(String.valueOf(u.getLastPathSegment())).getName()); }

  @Override public boolean onCreate() { return true; }
  @Override public String getType(Uri u) { return "application/x-virage"; }
  @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException { return ParcelFileDescriptor.open(file(u), ParcelFileDescriptor.MODE_READ_ONLY); }
  @Override public Cursor query(Uri u, String[] want, String where, String[] args, String order) {
    File f = file(u);
    MatrixCursor c = new MatrixCursor(new String[] {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
    c.addRow(new Object[] {f.getName().substring(f.getName().indexOf('_') + 1), f.length()});
    return c;
  }
  @Override public Uri insert(Uri u, ContentValues v) { return null; }
  @Override public int delete(Uri u, String where, String[] args) { return 0; }
  @Override public int update(Uri u, ContentValues v, String where, String[] args) { return 0; }
}
