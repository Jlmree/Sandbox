package nl.jlmree.zapper;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.util.*;
import java.util.concurrent.*;
import javax.net.ssl.*;

/** Netwerklaag zonder Android-afhankelijkheden, zodat hij ook op een gewone pc te testen is. */
public class Net {
    public interface Events { void event(String type, String data); }

    private final Events ev;
    private volatile Ws ws;
    public Net(Events ev) { this.ev = ev; }

    /** De tv gebruikt een zelfgemaakt certificaat; daarom accepteren we dat alleen op het thuisnetwerk. */
    static InetAddress lan(String host) throws IOException {
        InetAddress a = InetAddress.getByName(host);
        if (!(a.isSiteLocalAddress() || a.isLoopbackAddress() || a.isLinkLocalAddress()))
            throw new IOException("Geen adres op het thuisnetwerk");
        return a;
    }

    static SSLSocketFactory tvTls() throws Exception {
        SSLContext c = SSLContext.getInstance("TLS");
        c.init(null, new TrustManager[]{ new X509TrustManager() {
            public void checkClientTrusted(X509Certificate[] x, String s) {}
            public void checkServerTrusted(X509Certificate[] x, String s) {}
            public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
        }}, new SecureRandom());
        return c.getSocketFactory();
    }

    // ---------- websocket ----------
    public void open(int id, String url) { open(id, url, ""); }
    /** pin = vingerafdruk van de tv bij het koppelen; wijkt die af, dan sturen we niets, ook geen toegangscode. */
    public synchronized void open(int id, String url, String pin) {
        close();
        Ws w = new Ws(id, url, pin);
        ws = w;
        new Thread(w, "tv-ws").start();
    }
    public boolean send(String text) {
        Ws w = ws;
        return w != null && w.write(1, text.getBytes(StandardCharsets.UTF_8));
    }
    public synchronized void close() { Ws w = ws; ws = null; if (w != null) w.shut(); }

    class Ws implements Runnable {
        final int id; final String url, pin; String vinger = ""; volatile Socket s; OutputStream out; volatile boolean ready, dead;
        Ws(int id, String url, String pin) { this.id = id; this.url = url; this.pin = pin == null ? "" : pin; }

        public void run() {
            String why = "";
            try {
                URI u = new URI(url);
                boolean tls = "wss".equals(u.getScheme());
                Socket raw = new Socket();
                s = raw;
                if (dead) { raw.close(); return; }
                raw.connect(new InetSocketAddress(lan(u.getHost()), u.getPort()), 4000);
                raw.setTcpNoDelay(true);
                raw.setSoTimeout(6000);
                if (tls) {
                    SSLSocket t = (SSLSocket) tvTls().createSocket(raw, u.getHost(), u.getPort(), true);
                    t.startHandshake();
                    StringBuilder v = new StringBuilder();
                    for (byte x : java.security.MessageDigest.getInstance("SHA-256").digest(t.getSession().getPeerCertificates()[0].getEncoded())) v.append(String.format("%02x", x & 255));
                    vinger = v.toString();
                    if (!pin.isEmpty() && !pin.equals(vinger)) { t.close(); throw new IOException("ANDERE_TV"); }
                    s = t;
                }
                out = s.getOutputStream();
                DataInputStream in = new DataInputStream(new BufferedInputStream(s.getInputStream()));
                byte[] k = new byte[16]; new SecureRandom().nextBytes(k);
                String path = u.getRawPath() + (u.getRawQuery() == null ? "" : "?" + u.getRawQuery());
                out.write(("GET " + path + " HTTP/1.1\r\nHost: " + u.getHost() + ":" + u.getPort()
                        + "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: "
                        + Base64.getEncoder().encodeToString(k) + "\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                out.flush();
                String status = line(in);
                while (!line(in).isEmpty()) {}
                if (!status.contains(" 101")) throw new IOException(status);
                s.setSoTimeout(0);
                ready = true;
                ev.event("open", id + "|" + vinger);
                read(in);
            } catch (Exception e) { why = String.valueOf(e.getMessage()); }
            boolean mine = !dead;
            shut();
            if (mine) ev.event("close", id + "|" + why);
        }

        String line(DataInputStream in) throws IOException {
            StringBuilder b = new StringBuilder(); int c;
            while ((c = in.read()) != '\n') {
                if (c < 0) throw new EOFException("verbinding verbroken");
                if (c != '\r') b.append((char) c);
                if (b.length() > 8192) throw new IOException("te lange regel");
            }
            return b.toString();
        }

        void read(DataInputStream in) throws IOException {
            ByteArrayOutputStream msg = new ByteArrayOutputStream();
            while (true) {
                int b0 = in.readUnsignedByte(), b1 = in.readUnsignedByte();
                long n = b1 & 127;
                if (n == 126) n = in.readUnsignedShort(); else if (n == 127) n = in.readLong();
                if (n < 0 || n + msg.size() > 4_000_000) throw new IOException("bericht te groot");
                byte[] mask = null;
                if ((b1 & 128) != 0) { mask = new byte[4]; in.readFully(mask); }
                byte[] p = new byte[(int) n]; in.readFully(p);
                if (mask != null) for (int i = 0; i < p.length; i++) p[i] ^= mask[i & 3];
                int op = b0 & 15;
                if (op == 8) return;
                if (op == 9) { write(10, p); continue; }
                if (op == 10) continue;
                msg.write(p);
                if ((b0 & 128) != 0) {
                    String text = new String(msg.toByteArray(), StandardCharsets.UTF_8);
                    msg.reset();
                    if (!dead) ev.event("msg", id + "|" + text);
                }
            }
        }

        synchronized boolean write(int op, byte[] p) {
            if (!ready || dead) return false;
            try {
                ByteArrayOutputStream b = new ByteArrayOutputStream();
                b.write(128 | op);
                if (p.length < 126) b.write(128 | p.length);
                else if (p.length < 65536) { b.write(128 | 126); b.write(p.length >> 8); b.write(p.length); }
                else throw new IOException("te groot");
                byte[] m = new byte[4]; new SecureRandom().nextBytes(m); b.write(m);
                for (int i = 0; i < p.length; i++) b.write(p[i] ^ m[i & 3]);
                out.write(b.toByteArray()); out.flush();
                return true;
            } catch (IOException e) {
                try { s.close(); } catch (IOException x) { /* al dicht */ }
                return false;
            }
        }
        void shut() { dead = true; ready = false; try { if (s != null) s.close(); } catch (IOException e) { /* al dicht */ } }
    }

    // ---------- gewone http ----------
    /** Geeft "status|inhoud"; status 0 = niet bereikbaar. */
    public static String http(String method, String url, String body, int timeout) {
        HttpURLConnection c = null;
        try {
            URL u = new URL(url);
            if ("http".equals(u.getProtocol())) lan(u.getHost());
            c = (HttpURLConnection) u.openConnection();
            c.setConnectTimeout(timeout); c.setReadTimeout(timeout);
            c.setRequestMethod(method);
            c.setUseCaches(false);
            if ("http".equals(u.getProtocol())) c.setInstanceFollowRedirects(false); // een apparaat thuis mag ons niet doorsturen
            if (body != null && !body.isEmpty()) {
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                try (OutputStream o = c.getOutputStream()) { o.write(body.getBytes(StandardCharsets.UTF_8)); }
            }
            int st = c.getResponseCode();
            InputStream in = st >= 400 ? c.getErrorStream() : c.getInputStream();
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            if (in != null) { byte[] buf = new byte[8192]; int n; while ((n = in.read(buf)) > 0 && b.size() < 4_000_000) b.write(buf, 0, n); }
            return st + "|" + new String(b.toByteArray(), StandardCharsets.UTF_8);
        } catch (Exception e) { return "0|" + e.getMessage(); }
        finally { if (c != null) c.disconnect(); }
    }

    // ---------- tv zoeken ----------
    static List<Inet4Address> own() {
        List<Inet4Address> r = new ArrayList<>();
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isLoopback()) continue;
                for (InetAddress a : Collections.list(n.getInetAddresses()))
                    if (a instanceof Inet4Address && a.isSiteLocalAddress()) r.add((Inet4Address) a);
            }
        } catch (SocketException e) { /* geen netwerk */ }
        return r;
    }

    /** Vraagt elk adres in hetzelfde /24-netwerk of het een Samsung-tv is. */
    public void scan(int port) {
        ExecutorService pool = Executors.newFixedThreadPool(48);
        Set<String> hosts = new LinkedHashSet<>();
        for (Inet4Address a : own()) {
            byte[] b = a.getAddress();
            for (int i = 1; i < 255; i++) hosts.add((b[0] & 255) + "." + (b[1] & 255) + "." + (b[2] & 255) + "." + i);
        }
        for (final String h : hosts) pool.execute(new Runnable() { public void run() {
            try (Socket s = new Socket()) { s.connect(new InetSocketAddress(h, port), 900); }
            catch (IOException e) { return; }
            String r = http("GET", "http://" + h + ":" + port + "/api/v2/", null, 3000);
            if (r.startsWith("200|") && r.contains("\"device\"")) ev.event("found", h + "|" + r.substring(4));
        }});
        pool.shutdown();
        try { pool.awaitTermination(30, TimeUnit.SECONDS); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        pool.shutdownNow();
        ev.event("scandone", String.valueOf(hosts.size()));
    }

    // ---------- tv wakker maken ----------
    static byte[] magic(String mac) {
        String h = mac.replaceAll("[^0-9A-Fa-f]", "");
        if (h.length() != 12) throw new IllegalArgumentException("mac");
        byte[] p = new byte[102];
        Arrays.fill(p, 0, 6, (byte) 255);
        for (int i = 6; i < 102; i++) p[i] = (byte) Integer.parseInt(h.substring((i % 6) * 2, (i % 6) * 2 + 2), 16);
        return p;
    }
    /** Stuurt het wekpakket rond op het eigen netwerk, op dat van de tv en rechtstreeks naar de tv. */
    public static void wake(String mac, String ip) {
        try (DatagramSocket d = new DatagramSocket()) {
            byte[] p = magic(mac);
            d.setBroadcast(true);
            List<String> to = new ArrayList<>(); to.add("255.255.255.255");
            for (Inet4Address a : own()) { byte[] b = a.getAddress(); to.add((b[0] & 255) + "." + (b[1] & 255) + "." + (b[2] & 255) + ".255"); }
            if (ip != null && ip.matches("\\d+(\\.\\d+){3}")) { to.add(ip); to.add(ip.substring(0, ip.lastIndexOf('.')) + ".255"); }
            for (String t : new LinkedHashSet<>(to)) for (int port : new int[]{9, 7})
                try { d.send(new DatagramPacket(p, p.length, "255.255.255.255".equals(t) ? InetAddress.getByName(t) : lan(t), port)); } catch (IOException e) { /* volgende */ }
        } catch (Exception e) { /* tv kan ook gewoon aan staan */ }
    }
}
