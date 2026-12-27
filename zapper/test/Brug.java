import nl.jlmree.zapper.Net;import com.sun.net.httpserver.*;import java.nio.charset.StandardCharsets;import java.util.*;import java.util.concurrent.*;
/** Geeft de testpagina dezelfde aanroepen als de Android-schil, met de echte netwerklaag erachter. */
public class Brug{
 static synchronized void uit(String t,String d){System.out.println(Base64.getEncoder().encodeToString((t+"\n"+d).getBytes(StandardCharsets.UTF_8)));System.out.flush();}
 public static void main(String[] a)throws Exception{final Net n=new Net(new Net.Events(){public void event(String t,String d){uit(t,d);}});final ExecutorService p=Executors.newCachedThreadPool();
 HttpServer s=HttpServer.create(new java.net.InetSocketAddress("127.0.0.1",8099),0);s.setExecutor(p);s.createContext("/",new HttpHandler(){public void handle(HttpExchange x)throws java.io.IOException{
  final String[] v=new String(x.getRequestBody().readAllBytes(),StandardCharsets.UTF_8).split("\u0001",-1);String r="";
  switch(x.getRequestURI().getPath()){case"/wsOpen":n.open(Integer.parseInt(v[0]),v[1],v[2]);break;case"/wsSend":r=""+n.send(v[0]);break;case"/wsClose":n.close();break;case"/wake":p.execute(()->Net.wake(v[0],v[1]));break;case"/http":p.execute(()->uit("http",v[0]+"|"+Net.http(v[1],v[2],v[3],Integer.parseInt(v[4]))));break;}
  x.getResponseHeaders().add("Access-Control-Allow-Origin","*");byte[] b=r.getBytes();x.sendResponseHeaders(200,b.length==0?-1:b.length);if(b.length>0)x.getResponseBody().write(b);x.close();}});s.start();uit("klaar","");}}
