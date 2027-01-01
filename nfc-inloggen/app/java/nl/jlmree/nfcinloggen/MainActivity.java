package nl.jlmree.nfcinloggen;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.nfc.NdefMessage;
import android.nfc.NdefRecord;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.nfc.tech.Ndef;
import android.nfc.tech.NdefFormatable;
import android.os.Bundle;
import android.provider.Settings;
import android.text.InputType;
import android.view.View;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

/** Instellen: koppelen, sticker beschrijven, en goedkeuren zonder sticker. */
public class MainActivity extends Activity implements NfcAdapter.ReaderCallback {
    private Kluis kluis;
    private NfcAdapter nfc;
    private LinearLayout inhoud;
    private TextView melding;
    private boolean schrijven, bezig, opnieuw;
    private String tekst = "", codeTekst = "", adresTekst = "";
    private EditText codeVeld, adresVeld;
    private int tekstKleur = Ui.ZACHT;

    private interface Taak { String doe() throws Exception; }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        kluis = new Kluis(this);
        nfc = NfcAdapter.getDefaultAdapter(this);
        ScrollView sv = new ScrollView(this);
        sv.setFillViewport(true);
        inhoud = Ui.kolom(this);
        int r = Ui.dp(this, 20);
        inhoud.setPadding(r, r, r, r * 2);
        sv.addView(inhoud);
        setContentView(sv);
    }

    @Override protected void onResume() { super.onResume(); teken(); }

    @Override protected void onPause() {
        super.onPause();
        if (codeVeld != null) { codeTekst = codeVeld.getText().toString(); adresTekst = adresVeld.getText().toString(); }
        stopSchrijven();
    }

    private void teken() {
        inhoud.removeAllViews();
        codeVeld = adresVeld = null;
        final Verbinding.Pc pc = kluis.pc();
        Ui.zet(inhoud, Ui.tekst(this, "NFC-inloggen", 28, Ui.LICHT, true), 8);
        melding = Ui.tekst(this, tekst, 16, tekstKleur, false);
        melding.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        melding.setVisibility(tekst.isEmpty() ? View.GONE : View.VISIBLE);
        Ui.zet(inhoud, melding, 8);

        if (nfc == null || !nfc.isEnabled()) {
            LinearLayout k = Ui.kaart(this, nfc == null ? "Geen NFC" : "NFC staat uit");
            if (nfc != null) Ui.zet(k, Ui.knop(this, "NFC aanzetten", true, new View.OnClickListener() {
                public void onClick(View v) { startActivity(new Intent(Settings.ACTION_NFC_SETTINGS)); }
            }), 12);
            Ui.zet(inhoud, k, 16);
        }
        if (pc == null || opnieuw) koppelKaart(pc != null);
        if (pc != null && !opnieuw) {
            LinearLayout k = Ui.kaart(this, pc.naam);
            Ui.zet(k, Ui.tekst(this, "Gekoppeld voor gebruiker " + pc.gebruiker, 15, Ui.ZACHT, false), 4);
            Ui.zet(k, knop("Nu goedkeuren zonder sticker", false, new Taak() {
                public String doe() throws Exception {
                    String wat = kluis.akkoord();
                    return wat == null ? "Goedgekeurd. Druk binnen 30 seconden op Enter op je pc." : "Goedgekeurd: " + wat + ".";
                }
            }), 14);
            Ui.zet(k, Ui.knop(this, "Opnieuw koppelen", false, new View.OnClickListener() {
                public void onClick(View v) { opnieuw = true; zeg("", Ui.ZACHT); }
            }), 10);
            Ui.zet(inhoud, k, 16);

            LinearLayout s = Ui.kaart(this, schrijven ? "Houd de sticker tegen je telefoon" : "Sticker");
            Ui.zet(s, Ui.tekst(this, schrijven
                    ? "Achterkant van je telefoon op de sticker, en even stilhouden."
                    : (kluis.stickerBeschreven() ? "Je sticker is beschreven. Scan hem met een ontgrendeld scherm; deze app hoeft niet open. "
                    : "Gebruik een lege NTAG213- of NTAG215-sticker. ")
                    + "Beschrijven wist wat er nu op staat.", 15, Ui.ZACHT, false), 4);
            if (nfc != null && nfc.isEnabled())
                Ui.zet(s, Ui.knop(this, schrijven ? "Annuleren" : "Sticker beschrijven",
                        !schrijven && !kluis.stickerBeschreven(), new View.OnClickListener() {
                    public void onClick(View v) {
                        if (schrijven) { stopSchrijven(); zeg("", Ui.ZACHT); }
                        else startSchrijven();
                    }
                }), 14);
            Ui.zet(inhoud, s, 16);
        }
    }

    private void koppelKaart(boolean kanTerug) {
        LinearLayout k = Ui.kaart(this, "Koppelen met je pc");
        Ui.zet(k, Ui.tekst(this, "Typ op je pc in de terminal:", 15, Ui.ZACHT, false), 4);
        TextView cmd = Ui.tekst(this, "sudo nfc-inloggen koppel", 16, Ui.GEEL, false);
        cmd.setTypeface(android.graphics.Typeface.MONOSPACE);
        Ui.zet(k, cmd, 6);
        final EditText code = veld(k, "Code van je pc (12 tekens)", codeTekst,
                InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS
                        | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD);
        final EditText adres = veld(k, "Adres (alleen als de pc niet wordt gevonden)", adresTekst,
                InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        codeVeld = code; adresVeld = adres;
        Ui.zet(k, Ui.knop(this, "Koppelen", true, new View.OnClickListener() {
            public void onClick(View v) {
                codeTekst = code.getText().toString();
                adresTekst = adres.getText().toString().trim();
                ((InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(code.getWindowToken(), 0);
                start("Koppelen...", new Taak() {
                    public String doe() throws Exception {
                        kluis.koppel(codeTekst, adresTekst);
                        codeTekst = adresTekst = "";
                        opnieuw = false;
                        return "Gekoppeld." + (kluis.stickerBeschreven() ? "" : " Beschrijf nu je sticker.");
                    }
                });
            }
        }), 16);
        if (kanTerug) Ui.zet(k, Ui.knop(this, "Terug", false, new View.OnClickListener() {
            public void onClick(View v) { opnieuw = false; zeg("", Ui.ZACHT); }
        }), 10);
        Ui.zet(inhoud, k, 16);
    }

    private EditText veld(LinearLayout k, String label, String waarde, int soort) {
        TextView l = Ui.tekst(this, label, 15, Ui.LICHT, false);
        Ui.zet(k, l, 16);
        EditText e = new EditText(this);
        e.setId(View.generateViewId());
        l.setLabelFor(e.getId());
        e.setInputType(soort);
        e.setText(waarde);
        e.setTextColor(Ui.LICHT);
        e.setSingleLine(true);
        Ui.zet(k, e, 2);
        return e;
    }

    private Button knop(String t, boolean hoofd, final Taak taak) {
        return Ui.knop(this, t, hoofd, new View.OnClickListener() {
            public void onClick(View v) { start("Bezig...", taak); }
        });
    }

    private void zeg(String t, int kleur) { tekst = t; tekstKleur = kleur; teken(); }

    private void start(String wacht, final Taak taak) {
        if (bezig) return;
        bezig = true;
        zeg(wacht, Ui.ZACHT);
        new Thread() {
            @Override public void run() {
                String t; int kleur = 0xFFFFA797;
                try { t = taak.doe(); kleur = 0xFF7FD6A5; }
                catch (Verbinding.Fout e) { t = e.getMessage(); }
                catch (Exception e) { t = "Onverwachte fout: " + e; }
                final String uit = t; final int k = kleur;
                runOnUiThread(new Runnable() { public void run() { bezig = false; zeg(uit, k); } });
            }
        }.start();
    }

    // ---- sticker beschrijven ----

    private void startSchrijven() {
        schrijven = true;
        nfc.enableReaderMode(this, this, NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_NFC_B
                | NfcAdapter.FLAG_READER_NFC_F | NfcAdapter.FLAG_READER_NFC_V, null);
        zeg("", Ui.ZACHT);
    }

    private void stopSchrijven() {
        if (schrijven && nfc != null) nfc.disableReaderMode(this);
        schrijven = false;
    }

    @Override public void onTagDiscovered(Tag tag) {
        String t; boolean goed = false;
        try { beschrijf(tag); goed = true; t = "Sticker klaar. Haal hem weg en scan hem daarna om te testen."; }
        catch (Verbinding.Fout e) { t = e.getMessage(); }
        catch (Exception e) { t = "Schrijven mislukt. Houd de telefoon stil en probeer opnieuw."; }
        final String uit = t; final boolean g = goed;
        runOnUiThread(new Runnable() {
            public void run() {
                if (!schrijven) return;
                if (g) { kluis.stickerKlaar(); Ui.tril(MainActivity.this, 0, 60); schrijven = false; }
                zeg(uit, g ? 0xFF7FD6A5 : 0xFFFFA797);
                // Pas na even wachten de lezer los, anders opent de sticker meteen het scanscherm.
                if (g) inhoud.postDelayed(new Runnable() {
                    public void run() { if (!schrijven && !isDestroyed()) nfc.disableReaderMode(MainActivity.this); }
                }, 2500);
            }
        });
    }

    private void beschrijf(Tag tag) throws Exception {
        NdefMessage m = new NdefMessage(new NdefRecord[]{
                NdefRecord.createMime(ScanActivity.MIME, kluis.stickerGeheim().getBytes(StandardCharsets.US_ASCII)),
                NdefRecord.createApplicationRecord(getPackageName())});
        Ndef n = Ndef.get(tag);
        if (n != null) {
            n.connect();
            try {
                if (!n.isWritable()) throw new Verbinding.Fout("Deze sticker is op slot en kan niet beschreven worden.");
                if (n.getMaxSize() < m.toByteArray().length) throw new Verbinding.Fout("Deze sticker is te klein. Neem een NTAG213 of NTAG215.");
                n.writeNdefMessage(m);
            } finally { sluit(n); }
            return;
        }
        NdefFormatable f = NdefFormatable.get(tag);
        if (f == null) throw new Verbinding.Fout("Deze chip kan niet beschreven worden. Neem een NTAG213 of NTAG215.");
        f.connect();
        try { f.format(m); } finally { sluit(f); }
    }

    private static void sluit(java.io.Closeable c) { try { c.close(); } catch (IOException e) { /* al weg */ } }
}
