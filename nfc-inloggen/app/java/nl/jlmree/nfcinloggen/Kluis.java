package nl.jlmree.nfcinloggen;

import android.app.KeyguardManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.io.IOException;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.Socket;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.util.ArrayList;
import java.util.List;

/** Sleutel, instellingen en netwerkkeuze. De sleutel zit in de Android Keystore en kan er niet uit. */
class Kluis {
    private final Context ctx;
    private final SharedPreferences p;

    Kluis(Context c) { ctx = c; p = c.getSharedPreferences("nfc", Context.MODE_PRIVATE); }

    Verbinding.Pc pc() {
        if (!p.contains("id")) return null;
        Verbinding.Pc pc = new Verbinding.Pc();
        pc.id = p.getString("id", null); pc.naam = p.getString("naam", "pc");
        pc.adres = p.getString("adres", null); pc.gebruiker = p.getString("gebruiker", "");
        return pc;
    }

    /** Geheime tekst op de sticker: zo kan een andere app geen scan namaken. */
    String stickerGeheim() {
        String s = p.getString("sticker", null);
        if (s == null) {
            byte[] b = new byte[16];
            new SecureRandom().nextBytes(b);
            s = Verbinding.hex(b);
            p.edit().putString("sticker", s).apply();
        }
        return s;
    }

    boolean stickerBeschreven() { return p.getBoolean("beschreven", false); }
    void stickerKlaar() { p.edit().putBoolean("beschreven", true).apply(); }

    private static KeyStore winkel() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        return ks;
    }

    void koppel(String code, String adres) throws Exception {
        String oud = p.getString("sleutel", null), nieuw = "pc-" + System.currentTimeMillis();
        KeyPairGenerator g = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore");
        g.initialize(new KeyGenParameterSpec.Builder(nieuw, KeyProperties.PURPOSE_SIGN)
                .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
                .setDigests(KeyProperties.DIGEST_SHA256).build());
        byte[] publiek = g.generateKeyPair().getPublic().getEncoded();
        try {
            Verbinding.Pc pc = new Verbinding(net(), Verbinding.POORT).koppel(code, adres, publiek, Build.MODEL);
            p.edit().putString("sleutel", nieuw).putString("id", pc.id).putString("naam", pc.naam)
                    .putString("adres", pc.adres).putString("gebruiker", pc.gebruiker).commit();
            if (oud != null) winkel().deleteEntry(oud);
        } catch (Exception e) {
            winkel().deleteEntry(nieuw);
            throw e;
        }
    }

    String akkoord() throws Exception {
        Verbinding.Pc pc = pc();
        if (pc == null) throw new Verbinding.Fout("Koppel eerst je pc in de app.");
        KeyguardManager km = (KeyguardManager) ctx.getSystemService(Context.KEYGUARD_SERVICE);
        if (km.isDeviceLocked()) throw new Verbinding.Fout("Ontgrendel eerst je telefoon.");
        String naam = p.getString("sleutel", "");
        KeyStore ks = winkel();
        if (!ks.containsAlias(naam)) throw new Verbinding.Fout("De sleutel is weg. Koppel opnieuw.");
        final PrivateKey prive = (PrivateKey) ks.getKey(naam, null);
        byte[] publiek = ks.getCertificate(naam).getPublicKey().getEncoded();
        String wat = new Verbinding(net(), Verbinding.POORT).akkoord(pc, publiek, new Verbinding.Tekenaar() {
            public byte[] teken(byte[] bericht) throws Exception {
                Signature s = Signature.getInstance("SHA256withECDSA");
                s.initSign(prive);
                s.update(bericht);
                return s.sign();
            }
        });
        p.edit().putString("adres", pc.adres).apply();
        return wat;
    }

    private Verbinding.Net net() throws Verbinding.Fout {
        final ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
        Network wifi = null;
        for (Network n : cm.getAllNetworks()) {
            NetworkCapabilities c = cm.getNetworkCapabilities(n);
            if (c != null && c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                    && !c.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) wifi = n;
        }
        if (wifi == null) throw new Verbinding.Fout("Je telefoon zit niet op wifi.");
        final Network w = wifi;
        return new Verbinding.Net() {
            public void bind(Socket s) throws IOException { w.bindSocket(s); }
            public void bind(DatagramSocket s) throws IOException { w.bindSocket(s); }
            public List<InetAddress> omroep() {
                List<InetAddress> uit = new ArrayList<>();
                try {
                    uit.add(InetAddress.getByAddress(new byte[]{-1, -1, -1, -1}));
                    LinkProperties lp = cm.getLinkProperties(w);
                    if (lp != null) for (LinkAddress la : lp.getLinkAddresses()) {
                        if (!(la.getAddress() instanceof Inet4Address)) continue;
                        byte[] b = la.getAddress().getAddress();
                        for (int i = la.getPrefixLength(); i < 32; i++) b[i / 8] |= (byte) (0x80 >> (i % 8));
                        uit.add(InetAddress.getByAddress(b));
                    }
                } catch (IOException e) { /* dan alleen het algemene adres */ }
                return uit;
            }
        };
    }
}
