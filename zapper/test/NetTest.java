import nl.jlmree.zapper.Net;
import java.util.concurrent.*;
public class NetTest {
    static BlockingQueue<String> q = new LinkedBlockingQueue<>();
    static String next(String pre) throws Exception { while (true) { String s = q.poll(35, TimeUnit.SECONDS); if (s == null) throw new Error("niets ontvangen: " + pre); if (s.startsWith(pre)) return s; } }
    static void ok(boolean b, String n) { if (!b) throw new Error("FOUT " + n); System.out.println("ok  " + n); }
    public static void main(String[] a) throws Exception {
        Net n = new Net((t, d) -> q.add(t + ":" + d));
        n.open(1, "wss://127.0.0.1:8002/api/v2/channels/samsung.remote.control?name=WmFwcGVy");
        String pin = next("open").substring(7); ok(pin.length() == 64, "websocket via tls, tv heeft vingerafdruk");
        String m = next("msg"); ok(m.contains("12345") && m.contains("éé") && m.endsWith("}}"), "gesplitst bericht en accenten");
        ok(n.send("{\"k\":\"" + "x".repeat(300) + "\"}"), "lang bericht sturen");
        ok(n.send("stop"), "sturen"); ok(next("close").startsWith("close:1|"), "verbroken verbinding gemeld");
        ok(!n.send("x"), "sturen na sluiten faalt netjes");
        n.open(3, "wss://127.0.0.1:8002/x?token=geheim", pin); ok(next("open").endsWith(pin), "zelfde tv herkend"); n.close(); q.clear();
        n.open(4, "wss://127.0.0.1:8002/x?token=NIETSTUREN", "00"); ok(next("close").equals("close:4|ANDERE_TV"), "andere tv geweigerd");
        n.open(2, "wss://8.8.8.8:8002/x"); ok(next("close").contains("thuisnetwerk"), "buiten thuisnetwerk geweigerd");
        ok(Net.http("GET", "http://8.8.8.8/", null, 500).startsWith("0|"), "http buiten thuisnetwerk geweigerd");
        ok(Net.http("POST", "http://127.0.0.1:8001/api/v2/applications/1", "", 2000).startsWith("404|"), "http-fout doorgegeven");
        if (a.length > 0) { n.scan(8001); String f = next("found"); ok(f.contains("Woonkamer"), "tv gevonden: " + f.substring(0, 24)); next("scandone"); }
        java.net.DatagramSocket ds = new java.net.DatagramSocket(9, java.net.InetAddress.getByName("127.0.0.1")); ds.setSoTimeout(3000);
        Net.wake("aa:bb:cc:dd:ee:ff", "127.0.0.1"); java.net.DatagramPacket dp = new java.net.DatagramPacket(new byte[200], 200); ds.receive(dp);
        ok(dp.getLength() == 102 && (dp.getData()[5] & 255) == 255 && (dp.getData()[6] & 255) == 0xaa && (dp.getData()[101] & 255) == 0xff, "wekpakket komt rechtstreeks bij de tv aan"); Net.wake("none", null); Net.wake("aa:bb:cc:dd:ee:ff", "geen-ip"); ok(true, "wake zonder crash");
        n.close(); System.exit(0);
    }
}
