package nl.jlmree.nfcinloggen;

import android.app.Activity;
import android.content.Intent;
import android.nfc.NdefMessage;
import android.nfc.NdefRecord;
import android.nfc.NfcAdapter;
import android.os.Bundle;
import android.os.Parcelable;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/** Opent vanzelf bij het scannen van de sticker, keurt goed en sluit weer. */
public class ScanActivity extends Activity {
    static final String MIME = "application/vnd.nl.jlmree.nfcinloggen";
    private LinearLayout scherm;
    private TextView groot, klein;
    private int beurt;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        scherm = Ui.kolom(this);
        scherm.setGravity(Ui.MIDDEN);
        int r = Ui.dp(this, 32);
        scherm.setPadding(r, r, r, r);
        groot = Ui.tekst(this, "", 30, 0xFFFFFFFF, true);
        klein = Ui.tekst(this, "", 18, 0xFFFFFFFF, false);
        groot.setGravity(Ui.MIDDEN);
        klein.setGravity(Ui.MIDDEN);
        Ui.zet(scherm, groot, 0);
        Ui.zet(scherm, klein, 12);
        scherm.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) { finishAndRemoveTask(); }
        });
        setContentView(scherm);
        // Na draaien of herstellen niet nog eens goedkeuren met een oude scan.
        if (b == null) verwerk(getIntent()); else finishAndRemoveTask();
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); verwerk(i); }

    private void verwerk(Intent i) {
        final int dezeBeurt = ++beurt;
        final Kluis kluis = new Kluis(this);
        if ((i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) { finishAndRemoveTask(); return; }
        if (!stickerKlopt(i, kluis)) {
            toon(Ui.ROOD, "Andere sticker", "Deze sticker hoort niet bij deze telefoon. Beschrijf hem opnieuw in de app.", 5000, dezeBeurt);
            return;
        }
        toon(Ui.NACHT, "Pc zoeken...", "", 0, dezeBeurt);
        new Thread() {
            @Override public void run() {
                String kop, uitleg;
                boolean goed = false;
                try {
                    String wat = kluis.akkoord();
                    goed = true;
                    kop = "Goedgekeurd";
                    uitleg = wat == null ? "Druk binnen 30 seconden op Enter op je pc." : "Je pc gaat verder: " + wat + ".";
                } catch (Verbinding.Fout e) {
                    kop = "Niet gelukt";
                    uitleg = e.getMessage();
                } catch (Exception e) {
                    kop = "Niet gelukt";
                    uitleg = "Onverwachte fout: " + e;
                }
                final boolean g = goed; final String k = kop, u = uitleg;
                runOnUiThread(new Runnable() {
                    public void run() { toon(g ? Ui.GROEN : Ui.ROOD, k, u, g ? 2500 : 7000, dezeBeurt); }
                });
            }
        }.start();
    }

    private static boolean stickerKlopt(Intent i, Kluis kluis) {
        if (!NfcAdapter.ACTION_NDEF_DISCOVERED.equals(i.getAction())) return false;
        Parcelable[] berichten = i.getParcelableArrayExtra(NfcAdapter.EXTRA_NDEF_MESSAGES);
        if (berichten == null || berichten.length == 0) return false;
        NdefRecord r = ((NdefMessage) berichten[0]).getRecords()[0];
        return MIME.equals(r.toMimeType()) && MessageDigest.isEqual(
                r.getPayload(), kluis.stickerGeheim().getBytes(StandardCharsets.US_ASCII));
    }

    private void toon(int kleur, String kop, String uitleg, int sluitNa, final int dezeBeurt) {
        if (dezeBeurt != beurt || isFinishing()) return;
        scherm.setBackgroundColor(kleur);
        getWindow().setStatusBarColor(kleur);
        getWindow().setNavigationBarColor(kleur);
        groot.setText(kop);
        klein.setText(uitleg);
        if (sluitNa == 0) return;
        if (kleur == Ui.GROEN) Ui.tril(this, 0, 60); else Ui.tril(this, 0, 80, 100, 80);
        scherm.announceForAccessibility(kop + ". " + uitleg);
        scherm.postDelayed(new Runnable() {
            public void run() { if (dezeBeurt == beurt) finishAndRemoveTask(); }
        }, sluitNa);
    }
}
