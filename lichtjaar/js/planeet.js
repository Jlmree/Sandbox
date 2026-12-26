// Planeten van dichtbij: terrein in steeds fijnere tegels, dampkring, wolken en ringen.
import * as THREE from '../lib/three.module.min.js';
import { maakTerrein, maakRuis, kubus, rng, klem } from './wereld.js';

// ---------- dampkring (gedeelde GLSL) ----------
export const LUCHT_GLSL = `
uniform vec3 uBeta; uniform float uMie,uH,uI; uniform vec3 uZon,uCam;
float chap(float h,float c){ float X=1./uH,s=sqrt(X+h);
  if(c>=0.) return s/(s*c+1.)*exp(-h);
  float x0=sqrt(max(1.-c*c,0.))*(X+h), c0=sqrt(x0);
  return min(2.*c0*exp(min(X-x0,30.))-s/(1.-s*c)*exp(-h),400.); }
vec3 zonlicht(vec3 p){ float r=length(p); return exp(-(uBeta+uMie)*max(chap(max(r-1.,0.)/uH,dot(p,uZon)/r),0.)*uH); }
vec3 lucht(vec3 o,vec3 d,float a,float b,out vec3 tr){
  float ds=(b-a)/float(STAP),od=0.,mu=dot(d,uZon); vec3 som=vec3(0.),be=uBeta+uMie;
  float pr=.0597*(1.+mu*mu), pm=.0345*(1.+mu*mu)/pow(max(1.5776-1.52*mu,.001),1.5)*1.6;
  for(int i=0;i<STAP;i++){ vec3 p=o+d*(a+(float(i)+.5)*ds); float r=length(p),h=max(r-1.,0.)/uH,l=exp(-h)*ds;
    od+=l*.5; som+=l*exp(-be*(od+max(chap(h,dot(p,uZon)/r),0.)*uH)); od+=l*.5; }
  tr=exp(-be*od); return uI*som*(uBeta*(pr+.012)+uMie*pm); }
vec2 bol(vec3 o,vec3 d,float R){ float b=dot(o,d),c=dot(o,o)-R*R,q=b*b-c; if(q<0.) return vec2(1.,-1.); q=sqrt(q); return vec2(-b-q,-b+q); }
`;
// ruwe filmkleur: minder verzadigd, donkerder schaduwen
export const TOON = `vec3 toon(vec3 c){ return c; }`; // belichting gebeurt pas aan het eind, in licht.js

function detailTex() {
  const n = 512, r = rng(5), px = new Uint8Array(n * n * 4), H = new Float32Array(n * n), Q = new Float32Array(n * n);
  for (const [T, p0] of [[H, 4], [Q, 8]]) {
    let a = 1, p = p0; for (let o = 0; o < 7 && p <= 256; o++, p *= 2, a *= .62) {
      const g = Float32Array.from({ length: p * p }, () => r() * 2 - 1);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let x = i / n * p, y = j / n * p; const X = x | 0, Y = y | 0; x -= X; y -= Y; x = x * x * (3 - 2 * x); y = y * y * (3 - 2 * y); const X1 = (X + 1) % p, Y1 = (Y + 1) % p; T[j * n + i] += a * ((g[Y * p + X] * (1 - x) + g[Y * p + X1] * x) * (1 - y) + (g[Y1 * p + X] * (1 - x) + g[Y1 * p + X1] * x) * y); }
    }
  }
  for (let k = 0; k < n * n; k++) { const v = 1 - Math.abs(Q[k]) * 2.6; if (v > 0) H[k] -= v * v * .55; } // barsten
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i, a = (H[j * n + (i + 1) % n] - H[j * n + (i + n - 1) % n]) * 2.4, b = (H[((j + 1) % n) * n + i] - H[((j + n - 1) % n) * n + i]) * 2.4; px[k * 4] = klem(128 - a * 150, 0, 255); px[k * 4 + 1] = klem(128 - b * 150, 0, 255); px[k * 4 + 2] = klem(128 + H[k] * 96, 0, 255); px[k * 4 + 3] = klem(128 + Q[k] * 82, 0, 255); }
  const t = new THREE.DataTexture(px, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

const N = 33, M = 35, KW = 4;
const index = (() => { const a = []; for (let j = 0; j < M - 1; j++) for (let i = 0; i < M - 1; i++) { const q = j * M + i; a.push(q, q + 1, q + M, q + 1, q + M + 1, q + M); } return new THREE.BufferAttribute(new Uint16Array(a), 1); })();

// ---------- werkers ----------
export class Werkers {
  constructor(n) {
    this.nr = 0; this.wacht = new Map(); this.rij = [];
    this.w = Array.from({ length: n }, () => { const w = new Worker(new URL('./werker.js', import.meta.url), { type: 'module' }); w.bezig = 0; w.onmessage = e => { w.bezig--; const f = this.wacht.get(e.data.id); this.wacht.delete(e.data.id); f && f(e.data); this.volgende(); }; w.onerror = e => console.error('werker', e.message); return w; });
  }
  vrij() { let v = 0; for (const w of this.w) v += Math.max(0, 2 - w.bezig); return v; }
  stuur(m, f) { const w = this.w.reduce((a, b) => b.bezig < a.bezig ? b : a); m.id = ++this.nr; this.wacht.set(m.id, f); w.bezig++; w.postMessage(m); }
  kaart(m) { return new Promise(f => { this.rij.push([m, f]); this.volgende(); }); }
  volgende() { while (this.rij.length && this.w.some(w => !w.bezig)) { const [m, f] = this.rij.shift(); this.stuur(m, f); } }
}
export const kaal = b => ({ id: b.id, seed: b.seed, R: b.R, amp: b.amp, soort: b.soort, zee: b.zee, pool: b.pool, kleuren: b.kleuren, wolken: b.wolken, vorm: b.vorm, zon: b.pos.clone().negate().normalize().toArray() });

const HOEK = [0, 0, 0];
class Knoop {
  constructor(f, l, x, y, R) { this.f = f; this.l = l; this.x = x; this.y = y; const n = 1 << l; kubus(f, -1 + (2 * x + 1) / n, -1 + (2 * y + 1) / n, HOEK); this.d = new THREE.Vector3(...HOEK); this.maat = R * 1.65 / n; this.mesh = null; this.kids = null; this.st = 0; this.t = 0; }
}

export class Nabij {
  constructor(scene, werkers) {
    this.scene = scene; this.werkers = werkers; this.b = null; this.det = detailTex(); this.g = new THREE.Group(); scene.add(this.g); this.kw = 1.9; this.klaar = false;
    this.U = { uBeta: { value: new THREE.Vector3() }, uMie: { value: 0 }, uH: { value: .03 }, uI: { value: 0 }, uZon: { value: new THREE.Vector3(1, 0, 0) }, uCam: { value: new THREE.Vector3() }, uZonK: { value: new THREE.Vector3(1, 1, 1) }, uTijd: { value: 0 }, uDet: { value: this.det }, uR: { value: 1 }, uLava: { value: 0 }, uEnv: { value: 0 }, uBodem: { value: new THREE.Vector3() }, uSM: { value: null }, uSMm: { value: new THREE.Matrix4() }, uSMa: { value: 0 }, uSMt: { value: 1 / 2048 }, uRots: { value: new THREE.Vector3() }, uAlt: { value: 0 }, uIv: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Vector2() }, uVloei: { value: new THREE.Vector3() }, uWolk: { value: null }, uDicht: { value: 1 }, uSchip: { value: new THREE.Vector4(0, 0, 0, 0) }, uLamp: { value: new THREE.Vector4(0, 0, 0, 0) }, uLampD: { value: new THREE.Vector3(0, 0, -1) }, uMist: { value: new THREE.Vector4(0, 0, 0, 0) } };
    const terr = lucht => new THREE.ShaderMaterial({
      uniforms: this.U, defines: { STAP: 5, LUCHT: lucht ? 1 : 0 },
      vertexShader: `${LUCHT_GLSL}
        attribute vec4 kleur,lic; varying vec2 vS; varying vec4 vK; varying vec3 vN,vP,vTr,vIn,vZ,vOp; varying vec2 vUv; varying float vH; uniform float uR;
        void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vK=vec4(kleur.rgb*kleur.rgb,kleur.a); vN=normal; vUv=uv; vS=lic.xy;
          vec3 p=uCam+w.xyz/uR; vOp=normalize(p); vH=dot(w.xyz,vOp);
          #if LUCHT
            vec3 d=w.xyz/uR; float L=length(d); d/=max(L,1e-9); vec2 s=bol(uCam,d,1.+6.*uH); float a=max(s.x,0.); vIn=vec3(0.); vTr=vec3(1.); if(L>a) vIn=lucht(uCam,d,a,L,vTr); vZ=zonlicht(p);
          #else
            vIn=vec3(0.); vTr=vec3(1.); vZ=vec3(1.);
          #endif
          gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `#include <packing>
        uniform sampler2D uSM; uniform mat4 uSMm; uniform float uSMa,uSMt; float slag(vec3 p,float L){ if(uSMa<=0.||L>75.) return 1.; vec4 q=uSMm*vec4(p,1.); vec3 s=q.xyz/q.w; vec2 r=abs(s.xy-.5); if(max(r.x,r.y)>.495||s.z>1.) return 1.; float h=fract(sin(dot(gl_FragCoord.xy,vec2(12.98,78.2)))*43758.5)*6.283, v=0.; mat2 m=mat2(cos(h),sin(h),-sin(h),cos(h)); for(int i=0;i<9;i++){ float a=float(i)*2.4,d=sqrt((float(i)+.5)/9.)*2.3*uSMt; v+=step(s.z-.0007,unpackRGBAToDepth(texture2D(uSM,s.xy+m*vec2(cos(a),sin(a))*d))); } return mix(v/9.,1.,max(smoothstep(.4,.49,max(r.x,r.y)),1.-uSMa)); }
        uniform sampler2D uDet; uniform vec3 uZon,uZonK,uBeta,uVloei; uniform float uTijd,uLava,uI; uniform vec4 uSchip,uLamp,uMist; uniform vec3 uLampD;
        varying vec4 vK; varying vec3 vN,vP,vTr,vIn,vZ,vOp; varying vec2 vUv,vS; varying float vH; uniform float uAlt; uniform vec3 uRots; ${TOON}
        void main(){ float L=length(vP); vec3 v=-vP/L, op=normalize(vOp), n=normalize(vN); float nat=1.-vK.a;
          // raakvlak langs de tegel, zodat reliëf en licht kloppen; steile wanden krijgen hun textuur van opzij
          vec3 pa=dFdx(vP),pb=dFdy(vP); vec2 ua=dFdx(vUv),ub=dFdy(vUv); float dt=ua.x*ub.y-ub.x*ua.y; vec3 t1=(pa*ub.y-pb*ua.y)*sign(dt), t2; t1=t1-op*dot(op,t1); t1=length(t1)>1e-9?normalize(t1):normalize(cross(vec3(.31,.95,.07),op)); t2=cross(op,t1);
          float helt=1.-dot(n,op), zy=smoothstep(.14,.34,helt), hg=vH+uAlt; vec2 zu=abs(dot(n,t1))>abs(dot(n,t2))?vec2(vUv.y,hg):vec2(vUv.x,hg);
          #define DET(s) mix(texture2D(uDet,vUv/(s)),texture2D(uDet,zu/(s)),zy)
          vec4 e=texture2D(uDet,vUv/1.32), a=DET(7.92), b=DET(99.), c=DET(1320.), d4=texture2D(uDet,vUv/3960.);
          float fe=exp(-L/13.), fa=exp(-L/80.), fb=exp(-L/2600.), fc=exp(-L/42000.), fd=exp(-L/3.e5);
          vec3 k=vK.rgb; float glans=0.; vec3 em=vec3(0.); float hol=vS.y;
          if(uLava<.5 && nat>.5){
            vec2 g=(texture2D(uDet,vUv/13.2+uTijd*vec2(.013,.02)).rg-.5)*fa*.5+(texture2D(uDet,vUv/99.-uTijd*vec2(.006,.003)).rg-.5)*exp(-L/1300.)*.34+(texture2D(uDet,vUv/1320.+uTijd*.0008).rg-.5)*fc*.12;
            n=normalize(op+t1*g.x+t2*g.y); vec3 h=normalize(v+uZon); float ruw=mix(420.,60.,1.-fb); glans=pow(max(dot(n,h),0.),ruw)*mix(5.,1.1,1.-fb); hol=.5;
          } else {
            vec2 g=(e.rg-.5)*fe*1.1+(a.rg-.5)*fa*.95+(b.rg-.5)*fb*.85+(c.rg-.5)*fc*.75+(d4.rg-.5)*fd*.4; vec3 no=n;
            n=normalize(n+(t1*g.x+t2*g.y)*(1.-zy)+zy*(cross(no,op)*g.x+op*g.y));
            // rots breekt door waar het per pixel steil is, aarde en gruis vullen de rest
            float ruis=(b.b-.5)*fb*.7+(c.b-.5)*fc*.6+(a.b-.5)*fa*.3, rs=smoothstep(.085,.2,(1.-dot(n,op))*.55+helt*.75+ruis*.16);
            float laag=mix(.5,texture2D(uDet,vec2(zu.x/660.,hg/58.)).b,exp(-L/16000.)); vec3 rots=uRots*(.62+.8*laag); k=mix(k,mix(k,rots,.85),rs*(1.-step(.8,min(k.r,k.b))*.5));
            k*=mix(1.,.55+.9*e.b,fe*.7)*mix(1.,.6+.8*a.b,fa*.75)*mix(1.,.55+.9*b.b,fb*.75)*mix(1.,.62+.76*c.a,fc*.8)*mix(1.,.72+.56*d4.b,fd*.7);
            k=mix(k,k*vec3(1.13,1.,.84),(b.a-.5)*fb*1.2+(c.b-.5)*fc*.9); float droog=smoothstep(-.02,.06,(k.r-k.g)/max(k.r,.01)); k*=1.-.2*droog*smoothstep(.045,.0,abs(b.a-.5))*exp(-L/500.)*(1.-zy);
            if(uLava>.5){ float q=clamp(nat*1.5-.18+(b.b-.5)*nat*1.1*fb+(a.b-.5)*nat*.5*fa,0.,1.); q*=q; em=mix(vec3(.55,.04,.004),vec3(3.4,1.05,.14),q)*q*(1.05+.2*sin(uTijd*.7+c.b*20.)); k*=1.-q; }
          }
          float nl=max(dot(n,uZon),0.), hor=dot(op,uZon); nl*=smoothstep(-.03,.06,hor)*smoothstep(0.,1.,vS.x)*slag(vP+op*.05,L); float ao=mix(.42,1.12,smoothstep(.15,.75,hol));
          vec3 lk=uBeta/max(uBeta.b+uBeta.g+uBeta.r,.001);
          #if LUCHT
            vec3 amb=ao*(.62+.38*dot(n,op))*(lk*.95+.16)*smoothstep(-.22,.5,hor)*uI*.075+vec3(.004,.005,.008);
          #else
            vec3 amb=ao*(vec3(.006,.007,.01)+.018*smoothstep(-.05,.5,hor));
          #endif
          vec3 zl=vZ*uZonK*2.15; vec3 c0=k*(zl*nl+amb*uZonK+zl*max(hor,0.)*.055*(1.-dot(n,op)*.6)*vec3(1.,.9,.78))+em*2.2;
          if(uLava<.5&&nat>.5){ float f=.02+.98*pow(1.-max(dot(v,mix(op,n,.6)),0.),5.); c0=mix(c0,(lk*1.2+.15)*smoothstep(-.2,.4,hor)*uI*.09*uZonK,f*.85)+glans*zl*smoothstep(-.02,.1,hor); }
          if(uLamp.w>0.){ vec3 q=vP-uLamp.xyz; float l=length(q); q/=l; c0+=k*vec3(1.,.93,.8)*uLamp.w*smoothstep(.72,.95,dot(q,uLampD))*max(dot(n,-q)+.12,0.)*26./(9.+l*l*.028); }
          if(uSchip.w>0.){ vec3 q=vP-uSchip.xyz; q-=uZon*dot(q,uZon); float s=length(q)/uSchip.w; c0*=mix(.34,1.,smoothstep(.55,1.05,s)); }
          c0=c0*vTr+vIn*uZonK; c0=mix(uMist.rgb,c0,exp(-L*uMist.w)); gl_FragColor=vec4(toon(c0),1.); }`,
    });
    this.mat = [terr(false), terr(true)];
    // lucht: één driehoek over het hele scherm, vóór het terrein getekend
    this.lucht = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), new THREE.ShaderMaterial({
      uniforms: this.U, defines: { STAP: 9 }, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendEquation: THREE.AddEquation,
      vertexShader: `uniform mat4 uIv; uniform vec2 uProj; varying vec3 vD; void main(){ vD=(uIv*vec4(position.xy*uProj,-1.,0.)).xyz; gl_Position=vec4(position.xy,.5,1.); }`,
      fragmentShader: `${LUCHT_GLSL} ${TOON} uniform vec3 uZonK; uniform vec4 uMist; uniform float uEnv; uniform vec3 uBodem; varying vec3 vD;
        void main(){ vec3 d=normalize(vD); vec2 s=bol(uCam,d,1.+6.5*uH); float a=max(s.x,0.); if(s.y<=a) discard;
          vec2 g=bol(uCam,d,.9995); float b=s.y; if(g.x>0.&&g.y>g.x) b=g.x; vec3 tr; vec3 c=lucht(uCam,d,a,b,tr)*uZonK;
          float mu=dot(d,uZon); if(g.x<=0.||g.y<g.x) c+=tr*uZonK*(smoothstep(.99985,.99993,mu)*140.+.5*pow(max(mu,0.),1800.))*(1.-uEnv)*smoothstep(0.,.02,tr.r+tr.g)*step(length(uCam),1.+6.*uH);
          float mi=1.-exp(-uMist.w*mix(5200.,900.,clamp(dot(d,normalize(uCam))*1.6,0.,1.))); c=mix(c,uMist.rgb,mi); tr*=1.-mi;
          c=toon(c); float h=max(c.r,max(c.g,c.b)); float t=dot(tr,vec3(.333))*pow(1.-clamp(max(c.r,max(c.g,c.b))*3.2,0.,1.),2.5); if(uEnv>.5){ t=1.; if(g.x>0.&&g.y>g.x) c+=uBodem*tr; }
          gl_FragColor=vec4(c+(fract(sin(dot(gl_FragCoord.xy,vec2(12.98,78.2)))*43758.5)-.5)/255.,t); }`,
    })); this.lucht.frustumCulled = false; this.lucht.onBeforeRender = (r, s, c) => { this.U.uIv.value.extractRotation(c.matrixWorld); const e = c.projectionMatrix.elements; this.U.uProj.value.set(1 / e[0], 1 / e[5]); this.lucht.material.uniformsNeedUpdate = true; }; this.luchtScene = new THREE.Scene(); this.luchtScene.add(this.lucht);
    this.wolk = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 72), new THREE.ShaderMaterial({
      uniforms: this.U, defines: { STAP: 4 }, transparent: true, depthWrite: false,
      vertexShader: `${LUCHT_GLSL} uniform float uR; varying vec2 vUv; varying vec3 vTr,vIn,vZ,vOp,vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vUv=uv; vec3 p=uCam+w.xyz/uR,d=w.xyz/uR; vOp=normalize(p); float L=length(d); d/=max(L,1e-9); vec2 s=bol(uCam,d,1.+6.*uH); vTr=vec3(1.); vIn=lucht(uCam,d,max(s.x,0.),L,vTr); vZ=zonlicht(p); gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform sampler2D uWolk,uDet; uniform vec3 uZon,uZonK,uBeta; uniform float uTijd,uI,uDicht; varying vec2 vUv; varying vec3 vTr,vIn,vZ,vOp,vP; ${TOON}
        void main(){ vec2 u=vUv+vec2(uTijd*.00003,0.); vec4 w=texture2D(uWolk,u); vec4 q=texture2D(uDet,u*vec2(90.,45.)),r=texture2D(uDet,u*vec2(420.,210.)+uTijd*.0004); float f=exp(-length(vP)/60000.);
          vec4 r2=texture2D(uDet,u*vec2(1500.,750.)+r.rg*.12-uTijd*.0006); vec4 q2=texture2D(uDet,u*vec2(31.,15.)+w.rg*.02); float fijn=(q2.b-.5)*.75+(q.b-.5)*.62+(r.b-.5)*.42*(.4+f)+(r2.b-.5)*.26*f; float a=smoothstep(.34,.86,w.a*.92+fijn*(.25+1.1*w.a*(1.15-w.a))); a*=smoothstep(200.,2600.,length(vP)); float dik=smoothstep(.45,1.1,w.a+fijn*.8); float hor=dot(normalize(vOp),uZon); float nl=smoothstep(-.12,.5,hor);
          vec3 c=vec3(.93)*mix(1.12,gl_FrontFacing?.86:.5,dik)*(.8+.4*q.b)*(vZ*uZonK*1.7*nl+(uBeta/8.+.4)*smoothstep(-.2,.4,hor)*uI*.06); c=c*vTr+vIn*uZonK; gl_FragColor=vec4(toon(c),a*.94*uDicht); }`,
    })); this.wolk.renderOrder = 20; this.wolk.frustumCulled = false; this.wolk.visible = false; scene.add(this.wolk);
    this.ring = null;
  }
  zet(b) {
    if (this.b === b) return; this.leeg(); this.b = b; if (!b) return;
    this.terrein = maakTerrein(b); const U = this.U, L = b.lucht;
    if (L) { U.uBeta.value.set(...L.beta); U.uMie.value = L.mie; U.uH.value = L.H; U.uI.value = L.I; } else { U.uBeta.value.set(0, 0, 0); U.uI.value = 0; }
    U.uR.value = b.R; U.uRots.value.set(...b.kleuren.rots); U.uLava.value = b.soort === 'lava' ? 1 : 0; this.m = this.mat[L ? 1 : 0];
    this.max = Math.ceil(Math.log2(1.6 * b.R / 52)); this.wortels = [0, 1, 2, 3, 4, 5].map(f => new Knoop(f, 0, 0, 0, b.R)); this.top = b.amp * 2.6 + 1500;
    if (b.wolken) this.werkers.kaart({ t: 'wolk', b: kaal(b) }).then(m => { if (this.b !== b) return; const t = new THREE.DataTexture(m.px, m.W, m.H); t.wrapS = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; U.uWolk.value = t; this.wolkTex = t; this.wolk.visible = true; });
    if (b.ring) { this.ring = maakRing(b.ring); this.scene.add(this.ring); }
  }
  leeg() {
    const weg = k => { if (k.mesh) { this.g.remove(k.mesh); k.mesh.geometry.dispose(); k.mesh = null; } k.kids && k.kids.forEach(weg); k.weg = true; };
    this.wortels && this.wortels.forEach(weg); this.wortels = null; this.klaar = false; this.wolk.visible = false; this.wolkTex && this.wolkTex.dispose(); this.wolkTex = null; this.terrein = null;
    if (this.ring) { this.scene.remove(this.ring); this.ring.geometry.dispose(); this.ring = null; } this.b = null;
  }
  hoogte(d) { return this.terrein.hoogte(d.x, d.y, d.z); }
  // cam: positie ten opzichte van het middelpunt van de planeet (meters)
  update(cam, zon, zonK, camera, t) {
    const b = this.b, U = this.U; this.lucht.visible = !!(b && b.lucht); if (!b) return; const D = cam.length(), nu = t;
    U.uCam.value.copy(cam).multiplyScalar(1 / b.R); U.uZon.value.copy(zon); U.uZonK.value.copy(zonK); U.uTijd.value = t % 5000;
    U.uIv.value.makeRotationFromQuaternion(camera.quaternion); const f = Math.tan(camera.fov * Math.PI / 360); U.uProj.value.set(f * camera.aspect, f);
    const hoek = Math.acos(Math.min(1, b.R * .998 / D)) + Math.acos(b.R / (b.R + this.top)), cd = cam.clone().divideScalar(D), wil = [], P = new THREE.Vector3(), zicht = [];
    const camH = D - b.R; U.uAlt.value = camH;
    const vraag = (k, d) => { if (!k.st) wil.push([d / k.maat - k.l * .0001, k]); };
    const loop = k => {
      k.t = nu; const h = Math.acos(klem(k.d.dot(cd), -1, 1)), af = k.maat / b.R * .75; if (h - af > hoek && k.l > 0) return;
      P.copy(k.d).multiplyScalar(b.R + (k.h || 0)).sub(cam); let d = P.length(); if (k.l < 4) d = Math.max(camH * .9, d - k.maat * .3);
      if (k.l < this.max && d < k.maat * this.kw) {
        if (!k.kids) { const n = k.l + 1, x = k.x * 2, y = k.y * 2; k.kids = [new Knoop(k.f, n, x, y, b.R), new Knoop(k.f, n, x + 1, y, b.R), new Knoop(k.f, n, x, y + 1, b.R), new Knoop(k.f, n, x + 1, y + 1, b.R)]; }
        let ok = true; for (const c of k.kids) { c.t = nu; if (!c.mesh) { ok = false; vraag(c, d); } }
        if (ok || !k.mesh) { if (!k.mesh) vraag(k, d); if (ok) { k.kids.forEach(loop); return; } }
      }
      if (k.mesh) zicht.push(k); else vraag(k, d);
    };
    this.wortels.forEach(loop);
    for (const m of this.g.children) m.visible = false;
    for (const k of zicht) { const m = k.mesh; m.visible = true; m.position.set(k.m[0] - cam.x, k.m[1] - cam.y, k.m[2] - cam.z); m.updateMatrix(); m.updateMatrixWorld(); }
    this.klaar = this.wortels.every(k => k.mesh); this.wachtend = wil.length;
    let v = this.werkers.vrij(); if (v && wil.length) { wil.sort((a, c) => a[0] - c[0]); for (const [, k] of wil) { if (!v--) break; k.st = 1; this.werkers.stuur({ t: 'stuk', b: this._kaal === b ? this._k : (this._kaal = b, this._k = kaal(b)), f: k.f, l: k.l, x: k.x, y: k.y }, r => this.ontvang(k, r, b)); } }
    if (nu - (this.op || 0) > 1.5) { this.op = nu; const ruim = k => { if (!k.kids) return; if (k.kids.every(c => nu - c.t > 6 && c.st !== 1)) { const weg = c => { if (c.mesh) { this.g.remove(c.mesh); c.mesh.geometry.dispose(); } c.weg = true; c.kids && c.kids.forEach(weg); }; k.kids.forEach(weg); k.kids = null; } else k.kids.forEach(ruim); }; this.wortels.forEach(ruim); }
    const wh = Math.max(b.amp * .75, 2600); this.wolkH = wh; this.wolk.position.copy(cam).negate(); this.wolk.scale.setScalar(b.R + wh); this.wolk.material.side = camH > wh ? THREE.FrontSide : THREE.BackSide; this.wolk.material.depthTest = camH < wh * 3;
    if (this.ring) { this.ring.position.copy(cam).negate(); this.ring.material.uniforms.uZon.value.copy(zon); this.ring.material.uniforms.uC.value.copy(cam).negate(); this.ring.material.uniforms.uR.value = b.R; }
  }
  ontvang(k, r, b) {
    if (this.b !== b || k.weg) return; const g = new THREE.BufferGeometry(); g.setIndex(index);
    g.setAttribute('position', new THREE.BufferAttribute(r.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(r.nor, 4, true)); g.setAttribute('kleur', new THREE.BufferAttribute(r.col, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(r.uv, 2)); g.setAttribute('lic', new THREE.BufferAttribute(r.lic, 4, true));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), r.r); k.mesh = new THREE.Mesh(g, this.m); k.mesh.matrixAutoUpdate = false; k.mesh.visible = false; k.m = r.m; k.h = Math.hypot(...r.m) - b.R; k.st = 2; this.g.add(k.mesh);
  }
  ver(cam) { const b = this.b; if (!b) return 1e6; const D = cam.length(); return Math.sqrt(Math.max(D * D - b.R * b.R, 0)) + Math.sqrt(2 * b.R * (this.top + (this.wolkH || 0))) + b.R * .2 + (b.ring ? b.ring.uit * 1.1 : 0); }
}

export function maakRing(r) {
  const n = 512, px = new Uint8Array(n * 4), { n: q } = maakRuis(r.seed * 1000 | 0);
  for (let i = 0; i < n; i++) { const x = i / n, a = klem(.62 + .5 * q(x * 7, 1, 2) + .35 * q(x * 31, 5, 2) + .25 * q(x * 120, 5, 9), 0, 1) * klem(x * 14, 0, 1) * klem((1 - x) * 9, 0, 1) * (Math.abs(x - .63) < .025 ? .06 : 1), k = .75 + .35 * q(x * 19, 8, 1); for (let c = 0; c < 3; c++) px[i * 4 + c] = klem(r.kleur[c] * k * 255, 0, 255); px[i * 4 + 3] = a * 235; }
  const t = new THREE.DataTexture(px, n, 1); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  const g = new THREE.RingGeometry(r.in, r.uit, 160, 1), m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { t: { value: t }, a: { value: r.in }, b: { value: r.uit }, uZon: { value: new THREE.Vector3() }, uC: { value: new THREE.Vector3() }, uR: { value: 1 }, uS: { value: 1 } }, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: `varying float r; varying vec3 vP; uniform float a,b; void main(){ r=(length(position.xy)-a)/(b-a); vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform sampler2D t; uniform vec3 uZon,uC; uniform float uR; varying float r; varying vec3 vP; void main(){ vec4 c=texture2D(t,vec2(r,.5)); vec3 p=vP-uC; float l=dot(p,uZon),q=length(p-uZon*l)/uR; float s=l<0.?smoothstep(.97,1.03,q):1.; float dicht=smoothstep(0.,1.,length(vP)/(uR*.02)); gl_FragColor=vec4(c.rgb*c.rgb*(.02+s*1.5),c.a*mix(.35,1.,dicht)); }`,
  })); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), r.kant); m.renderOrder = 15; m.frustumCulled = false; return m;
}
