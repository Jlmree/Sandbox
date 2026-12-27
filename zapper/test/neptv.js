// Nagebootste Samsung-tv: https-websocket met zelfgemaakt certificaat + http-api
const https=require('https'),http=require('http'),crypto=require('crypto'),fs=require('fs');
const [,,key,cert]=process.argv;
const frame=(s,op=1,fin=1)=>{const p=Buffer.from(s);const h=p.length<126?Buffer.from([fin<<7|op,p.length]):Buffer.from([fin<<7|op,126,p.length>>8,p.length&255]);return Buffer.concat([h,p]);};
const srv=https.createServer({key:fs.readFileSync(key),cert:fs.readFileSync(cert)});
srv.on('upgrade',(r,s)=>{
  console.log('UPGRADE '+r.url);
  s.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+crypto.createHash('sha1').update(r.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')+'\r\n\r\n');
  s.write(frame('ping!',9));
  const j=JSON.stringify({event:'ms.channel.connect',data:{token:'12345',lang:'é'.repeat(200)}});
  s.write(frame(j.slice(0,40),1,0)); setTimeout(()=>s.write(frame(j.slice(40),0,1)),50); // gesplitst bericht
  let b=Buffer.alloc(0);
  s.on('error',()=>{}); s.on('data',d=>{b=Buffer.concat([b,d]);for(;;){if(b.length<6)return;let n=b[1]&127,o=2;if(n===126){n=b.readUInt16BE(2);o=4;}if(b.length<o+4+n)return;const m=b.subarray(o,o+4),p=Buffer.from(b.subarray(o+4,o+4+n));for(let i=0;i<n;i++)p[i]^=m[i&3];const op=b[0]&15;b=b.subarray(o+4+n);console.log('RX'+op+' '+p);if(String(p)==='stop')s.destroy();}});
});
srv.listen(8002,'0.0.0.0');
http.createServer((q,r)=>{console.log('HTTP '+q.method+' '+q.url);if(q.url==='/api/v2/')return r.end(JSON.stringify({device:{name:'[TV] Woonkamer',modelName:'QE55',wifiMac:'aa:bb:cc:dd:ee:ff',type:'Samsung SmartTV'}}));r.statusCode=404;r.end('{"code":404}');}).listen(8001,'0.0.0.0');
