package nl.jlmree.nfcinloggen;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** Het gesprek met de pc. Zonder Android-onderdelen, zodat het los te testen is. */
public class Verbinding {
    public static final int POORT = 47600;

    /** Zorgt dat het verkeer via wifi gaat, ook als die wifi geen internet heeft. */
    public interface Net {
        void bind(Socket s) throws IOException;
        void bind(DatagramSocket s) throws IOException;
        List<InetAddress> omroep();
    }

    public interface Tekenaar {
        byte[] teken(byte[] bericht) throws Exception;
    }

    /** Fout met een tekst die de gebruiker kan gebruiken. */
    public static class Fout extends Exception {
        public Fout(String tekst) { super(tekst); }
    }

    public static class Pc {
        public String id, naam, adres, gebruiker;
    }

    private final Net net;
    private final int poort;

    public Verbinding(Net net, int poort) { this.net = net; this.poort = poort; }

    static String b64(byte[] b) { return Base64.getEncoder().encodeToString(b); }
    static String tekst(String b64) { return new String(Base64.getDecoder().decode(b64), StandardCharsets.UTF_8); }

    static String hex(byte[] b) {
        StringBuilder s = new StringBuilder();
        for (byte x : b) s.append(String.format("%02x", x));
        return s.toString();
    }

    public static String sleutelId(byte[] der) throws Exception {
        return hex(MessageDigest.getInstance("SHA-256").digest(der));
    }

    static String hmac(String code, String bericht) throws Exception {
        Mac m = Mac.getInstance("HmacSHA256");
        m.init(new SecretKeySpec(code.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return hex(m.doFinal(bericht.getBytes(StandardCharsets.UTF_8)));
    }

    /** Hoofdletters, geen spaties, en lijkende tekens goed zetten (O=0, I/L=1). */
    public static String maakCodeNet(String in) {
        StringBuilder s = new StringBuilder();
        for (char c : in.toUpperCase(java.util.Locale.ROOT).toCharArray()) {
            if (c == 'O') c = '0';
            if (c == 'I' || c == 'L') c = '1';
            if ((c >= '0' && c <= '9') || (c >= 'A' && c <= 'Z')) s.append(c);
        }
        return s.toString();
    }

    /** Roept de pc op het netwerk. Met pcId: alleen die pc. Zonder: een pc die aan het koppelen is. */
    Set<String> zoek(String pcId, int millis) {
        Set<String> uit = new LinkedHashSet<>();
        try (DatagramSocket s = new DatagramSocket()) {
            net.bind(s);
            s.setBroadcast(true);
            byte[] vraag = "NFCINLOGGEN 1?".getBytes(StandardCharsets.US_ASCII);
            long eind = System.nanoTime() + millis * 1000000L, stuur = 0;
            byte[] buf = new byte[256];
            while (System.nanoTime() < eind) {
                if (System.nanoTime() > stuur) {
                    for (InetAddress a : net.omroep()) {
                        try { s.send(new DatagramPacket(vraag, vraag.length, a, poort)); } catch (IOException e) { /* volgende */ }
                    }
                    stuur = System.nanoTime() + 400000000L;
                }
                s.setSoTimeout(150);
                DatagramPacket p = new DatagramPacket(buf, buf.length);
                try { s.receive(p); } catch (SocketTimeoutException e) { continue; }
                String[] d = new String(buf, 0, p.getLength(), StandardCharsets.US_ASCII).split(" ");
                if (d.length == 4 && d[0].equals("NFCINLOGGEN") && d[1].equals("1!")
                        && (pcId != null ? d[2].equals(pcId) : d[3].equals("1"))) {
                    uit.add(p.getAddress().getHostAddress());
                    return uit;
                }
            }
        } catch (IOException e) { /* niets gevonden */ }
        return uit;
    }

    private class Gesprek implements AutoCloseable {
        final Socket s = new Socket();
        final BufferedReader r;
        final String id, naam, nonce;

        Gesprek(String adres) throws IOException {
            try {
                net.bind(s);
                s.connect(new InetSocketAddress(adres, poort), 1200);
                s.setSoTimeout(4000);
                r = new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.US_ASCII));
                String[] d = vraag("HALLO 1");
                if (d.length != 4 || !d[0].equals("PC")) throw new IOException("onbekend antwoord");
                id = d[1]; naam = tekst(d[2]); nonce = d[3];
            } catch (IOException | RuntimeException e) {
                s.close();
                throw e instanceof IOException ? (IOException) e : new IOException(e);
            }
        }

        String[] vraag(String regel) throws IOException {
            s.getOutputStream().write((regel + "\n").getBytes(StandardCharsets.US_ASCII));
            String a = r.readLine();
            if (a == null) throw new IOException("verbinding verbroken");
            return a.split(" ");
        }

        @Override public void close() throws IOException { s.close(); }
    }

    /** Geeft de naam van wat er is goedgekeurd, of null als de goedkeuring klaarstaat. */
    public String akkoord(Pc pc, byte[] publiek, Tekenaar tekenaar) throws Exception {
        try (Gesprek g = open(pc)) {
            pc.adres = g.s.getInetAddress().getHostAddress();
            byte[] bericht = ("nfc-inloggen:1:akkoord\n" + g.id + "\n" + g.nonce).getBytes(StandardCharsets.UTF_8);
            String[] a = g.vraag("AKKOORD " + sleutelId(publiek) + " " + b64(tekenaar.teken(bericht)));
            if (a.length == 2 && a[0].equals("OK")) return a[1].equals("-") ? null : tekst(a[1]);
            if (a.length == 2 && a[1].equals("onbekend"))
                throw new Fout("Je pc kent deze telefoon niet meer. Koppel opnieuw.");
            throw new Fout("Je pc weigerde de goedkeuring.");
        } catch (IOException e) {
            throw new Fout("De verbinding met je pc viel weg. Scan nog een keer.");
        }
    }

    /** Eerst het laatst bekende adres, dan rondvragen op het netwerk. */
    private Gesprek open(Pc pc) throws Fout {
        if (pc.adres != null) {
            Gesprek g = probeer(pc.adres, pc.id);
            if (g != null) return g;
        }
        for (String adres : zoek(pc.id, 2500)) {
            Gesprek g = probeer(adres, pc.id);
            if (g != null) return g;
        }
        throw new Fout("Pc niet gevonden. Staat hij aan, en zit je telefoon op hetzelfde wifi-netwerk?");
    }

    private Gesprek probeer(String adres, String id) {
        try {
            Gesprek g = new Gesprek(adres);
            if (g.id.equals(id)) return g;
            g.close();
        } catch (IOException e) { /* volgende */ }
        return null;
    }

    public Pc koppel(String codeIn, String adres, byte[] publiek, String telefoonNaam) throws Exception {
        String code = maakCodeNet(codeIn);
        if (code.length() != 12) throw new Fout("De code heeft 12 tekens, je hebt er " + code.length() + ".");
        if (adres == null || adres.isEmpty()) {
            Set<String> gevonden = zoek(null, 4000);
            if (gevonden.isEmpty())
                throw new Fout("Pc niet gevonden. Vul het adres in dat op je pc onder de code staat.");
            adres = gevonden.iterator().next();
        }
        try (Gesprek g = new Gesprek(adres)) {
            String k = b64(publiek), n = b64(telefoonNaam.getBytes(StandardCharsets.UTF_8));
            String[] a = g.vraag("KOPPEL " + k + " " + n + " "
                    + hmac(code, "nfc-inloggen:1:koppel\n" + g.id + "\n" + g.nonce + "\n" + k + "\n" + n));
            if (a.length == 3 && a[0].equals("OK")) {
                if (!hmac(code, "nfc-inloggen:1:gekoppeld\n" + g.id + "\n" + g.nonce).equals(a[2]))
                    throw new Fout("Het antwoord klopt niet; dit is misschien niet jouw pc.");
                Pc pc = new Pc();
                pc.id = g.id; pc.naam = g.naam; pc.adres = adres; pc.gebruiker = tekst(a[1]);
                return pc;
            }
            String reden = a.length == 2 ? a[1] : "";
            if (reden.equals("code")) throw new Fout("De code klopt niet. Kijk hem nog eens na.");
            if (reden.equals("niet-aan-het-koppelen"))
                throw new Fout("Je pc is niet aan het koppelen. Start daar: sudo nfc-inloggen koppel");
            throw new Fout("Koppelen is niet gelukt.");
        } catch (IOException e) {
            throw new Fout("Geen verbinding met " + adres + ". Zit je telefoon op hetzelfde netwerk?");
        }
    }
}
