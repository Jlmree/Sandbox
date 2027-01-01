import java.io.*; import java.net.*; import java.nio.file.*; import java.security.*; import java.security.spec.*; import java.util.*;
import nl.jlmree.nfcinloggen.Verbinding;
/** Namaaktelefoon: gebruikt de netwerkcode van de echte app. koppel <code> [adres] | akkoord | fout | zoekakkoord */
public class Telefoon {
    public static void main(String[] a) throws Exception {
        Verbinding v = new Verbinding(new Verbinding.Net() {
            public void bind(Socket s) {} public void bind(DatagramSocket s) {}
            public List<InetAddress> omroep() { try { return Arrays.asList(InetAddress.getByName("127.0.0.1")); } catch (Exception e) { throw new RuntimeException(e); } }
        }, Verbinding.POORT);
        Path f = Paths.get(System.getProperty("user.home"), "namaaktelefoon");
        try {
            if (a[0].equals("koppel")) {
                KeyPairGenerator g = KeyPairGenerator.getInstance("EC"); g.initialize(new ECGenParameterSpec("secp256r1")); KeyPair k = g.generateKeyPair();
                Verbinding.Pc pc = v.koppel(a[1], a.length > 2 ? a[2] : "", k.getPublic().getEncoded(), "Testtelefoon é");
                Files.write(f, Arrays.asList(pc.id, pc.adres, Base64.getEncoder().encodeToString(k.getPrivate().getEncoded()), Base64.getEncoder().encodeToString(k.getPublic().getEncoded())));
                System.out.println("GEKOPPELD " + pc.naam + " " + pc.gebruiker);
            } else {
                List<String> r = Files.readAllLines(f); Verbinding.Pc pc = new Verbinding.Pc(); pc.id = r.get(0);
                pc.adres = a[0].equals("zoekakkoord") ? "127.0.0.9" + "9" : r.get(1);
                final PrivateKey pr = KeyFactory.getInstance("EC").generatePrivate(new PKCS8EncodedKeySpec(Base64.getDecoder().decode(r.get(2))));
                final boolean fout = a[0].equals("fout");
                String wat = v.akkoord(pc, Base64.getDecoder().decode(r.get(3)), new Verbinding.Tekenaar() { public byte[] teken(byte[] b) throws Exception {
                    Signature s = Signature.getInstance("SHA256withECDSA"); s.initSign(pr); s.update(fout ? "iets anders".getBytes() : b); return s.sign(); } });
                System.out.println("OK " + (wat == null ? "klaargezet" : wat));
            }
        } catch (Verbinding.Fout e) { System.out.println("FOUT " + e.getMessage()); }
    }
}
