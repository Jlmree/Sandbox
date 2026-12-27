package nl.jlmree.zapper;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;

/** Haalt een nieuwe versie op en geeft hem aan Android. Android weigert alles wat niet met dezelfde sleutel is ondertekend. */
public class Update extends BroadcastReceiver {
    static final String PLEK = "https://jlmree.github.io/Sandbox/zapper/";
    static volatile Net.Events luister;

    static void meld(String wat, String tekst) { Net.Events l = luister; if (l != null) l.event("update", wat + "|" + (tekst == null ? "" : tekst)); }

    static void haal(Context c, String sha) {
        HttpURLConnection h = null;
        try {
            h = (HttpURLConnection) new URL(PLEK + "zapper.apk?v=" + URLEncoder.encode(sha, "UTF-8")).openConnection();
            h.setConnectTimeout(10000); h.setReadTimeout(20000);
            if (h.getResponseCode() != 200) throw new IOException("Downloaden lukt niet (" + h.getResponseCode() + ")");
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            try (InputStream in = h.getInputStream()) {
                byte[] buf = new byte[16384]; int n;
                while ((n = in.read(buf)) > 0) { b.write(buf, 0, n); if (b.size() > 50000000) throw new IOException("Bestand is te groot"); }
            }
            byte[] apk = b.toByteArray();
            StringBuilder hex = new StringBuilder();
            for (byte x : MessageDigest.getInstance("SHA-256").digest(apk)) hex.append(String.format("%02x", x & 255));
            if (!hex.toString().equalsIgnoreCase(sha)) throw new IOException("De download klopt niet. Probeer het over een paar minuten opnieuw.");
            PackageInstaller pi = c.getPackageManager().getPackageInstaller();
            PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            p.setAppPackageName(c.getPackageName());
            int id = pi.createSession(p);
            try (PackageInstaller.Session s = pi.openSession(id)) {
                try (OutputStream o = s.openWrite("zapper", 0, apk.length)) { o.write(apk); s.fsync(o); }
                int vlag = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? 1 << 25 : 0); // FLAG_MUTABLE: Android vult het antwoord in
                s.commit(PendingIntent.getBroadcast(c, id, new Intent(c, Update.class), vlag).getIntentSender());
            }
        } catch (Exception e) { meld("fout", e instanceof UnknownHostException ? "Geen internet" : e.getMessage()); }
        finally { if (h != null) h.disconnect(); }
    }

    @Override public void onReceive(Context c, Intent i) {
        int st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (st == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent vraag = i.getParcelableExtra(Intent.EXTRA_INTENT);
            if (vraag == null) { meld("fout", "Android wil niet installeren"); return; }
            c.startActivity(vraag.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            meld("vraag", "");
        } else if (st == PackageInstaller.STATUS_FAILURE_ABORTED) meld("stop", "");
        else if (st != PackageInstaller.STATUS_SUCCESS) meld("fout", "Installeren mislukt: " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
    }
}
