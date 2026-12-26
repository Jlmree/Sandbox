// Lichtketen: alles wordt met echte lichtsterktes getekend en pas aan het eind belicht, zoals een camera dat doet.
// Volgorde: scène (HDR) -> gloed -> gemiddelde helderheid met gewenning -> filmcurve.
import * as THREE from '../lib/three.module.min.js';
const HF = THREE.HalfFloatType, VS = 'varying vec2 u; void main(){ u=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
export class Beeld {
  constructor(r) {
    this.r = r; this.kan = !!r.extensions.get('EXT_color_buffer_float') || !!r.extensions.get('EXT_color_buffer_half_float'); const T = this.kan ? HF : THREE.UnsignedByteType; this.T = T;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: T, samples: 4 }); this.mips = Array.from({ length: 6 }, () => new THREE.WebGLRenderTarget(4, 4, { type: T, depthBuffer: false })); this.oog = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: T, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
    this.sc = new THREE.Scene(); this.cam = new THREE.Camera(); this.vlak = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))); this.vlak.frustumCulled = false; this.sc.add(this.vlak);
    const M = (fragmentShader, uniforms, o = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...o }), V2 = () => ({ value: new THREE.Vector2() }), Z = () => ({ value: null });
    this.neer = M(`varying vec2 u; uniform sampler2D t; uniform vec2 p; uniform float eerst; vec3 s(vec2 o){ return min(max(texture2D(t,u+o*p).rgb,0.),vec3(400.)); } float w(vec3 c){ return 1./(1.+max(c.r,max(c.g,c.b))*eerst); }
      void main(){ vec3 a=s(vec2(-1.,-1.)),b=s(vec2(1.,-1.)),c=s(vec2(-1.,1.)),d=s(vec2(1.,1.)),e=s(vec2(0.)); float A=w(a),B=w(b),C=w(c),D=w(d),E=w(e)*2.; gl_FragColor=vec4((a*A+b*B+c*C+d*D+e*E)/(A+B+C+D+E),1.); }`, { t: Z(), p: V2(), eerst: { value: 0 } });
    this.op = M(`varying vec2 u; uniform sampler2D t; uniform vec2 p; uniform float k; void main(){ vec3 c=texture2D(t,u).rgb*4.; for(int i=0;i<4;i++){ vec2 o=i==0?vec2(1.,0.):i==1?vec2(-1.,0.):i==2?vec2(0.,1.):vec2(0.,-1.); c+=texture2D(t,u+o*p).rgb*2.; vec2 q=i==0?vec2(1.):i==1?vec2(-1.,1.):i==2?vec2(1.,-1.):vec2(-1.); c+=texture2D(t,u+q*p).rgb; } gl_FragColor=vec4(c/16.*k,1.); }`, { t: Z(), p: V2(), k: { value: 1 } }, { transparent: true, blending: THREE.AdditiveBlending });
    this.meet = M(`uniform sampler2D t,vorig; uniform float dt,direct; void main(){ float s=0.,w=0.,z=0.; for(int j=0;j<9;j++) for(int i=0;i<13;i++){ vec2 q=(vec2(float(i),float(j))+.5)/vec2(13.,9.); vec3 c=texture2D(t,q).rgb; float g=q.y>.34?1.:.25; g*=1.-.55*abs(q.x-.5); float y=dot(c,vec3(.2126,.7152,.0722)); s+=log2(max(y,.0006))*g; z+=min(y,2.5)*g; w+=g; }
      float d=clamp(.177/max(exp2(s/w),.43*z/w),.3,DONKER); float o=texture2D(vorig,vec2(.5)).r; float v=d<o?3.2:1.1; gl_FragColor=vec4(direct>.5||!(o>0.)?d:o+(d-o)*(1.-exp(-dt*v)),0.,0.,1.); }`, { t: Z(), vorig: Z(), dt: { value: .016 }, direct: { value: 1 } }, { defines: { DONKER: '4.2' } });
    this.eind = M(`varying vec2 u; uniform sampler2D t,g,o; uniform float tijd,sterk; float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+tijd)*43758.5453); }
      vec3 aces(vec3 c){ c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*c; c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.); }
      void main(){ float e=texture2D(o,vec2(.5)).r; vec3 c=texture2D(t,u).rgb, b=texture2D(g,u).rgb; c=mix(c,b,sterk)*e*1.25; float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,.93); c=aces(c); c=pow(c,vec3(1./2.2));
        c+=(h(gl_FragCoord.xy)-.5)*mix(.034,.012,smoothstep(0.,.6,l)); gl_FragColor=vec4(c,1.); }`, { t: Z(), g: Z(), o: Z(), tijd: { value: 0 }, sterk: { value: .045 } }); this.n = 0; this.direct = 3;
  }
  maat(w, h) { w = Math.max(8, Math.round(w)); h = Math.max(8, Math.round(h)); this.w = w; this.h = h; this.rt.setSize(w, h); this.rt.viewport.set(0, 0, w, h); this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> i + 1), Math.max(2, h >> i + 1))); }
  pas(mat, doel) { this.vlak.material = mat; this.r.setRenderTarget(doel); this.r.render(this.sc, this.cam); }
  begin() { this.rt.viewport.set(0, 0, this.w, this.h); this.rt.scissorTest = false; this.r.setRenderTarget(this.rt); this.r.clear(); }
  // tekenvak binnen het beeld, voor de buikcamera
  vak(x, y, b) { this.rt.viewport.set(x, y, b, b); this.rt.scissor.set(x, y, b, b); this.rt.scissorTest = true; this.r.setRenderTarget(this.rt); }
  klaar(dt, tijd) {
    let v = this.rt; this.mips.forEach((m, i) => { const U = this.neer.uniforms; U.t.value = v.texture; U.p.value.set(1 / v.width, 1 / v.height); U.eerst.value = i ? 0 : 1; this.pas(this.neer, m); v = m; });
    const a = this.oog[this.n & 1], b = this.oog[++this.n & 1], E = this.meet.uniforms; E.t.value = this.mips[4].texture; E.vorig.value = a.texture; E.dt.value = Math.min(dt, .1); E.direct.value = this.direct > 0 ? 1 : 0; this.direct--; this.pas(this.meet, b);
    for (let i = this.mips.length - 1; i > 0; i--) { const U = this.op.uniforms; U.t.value = this.mips[i].texture; U.p.value.set(1 / this.mips[i].width, 1 / this.mips[i].height); U.k.value = .85; this.pas(this.op, this.mips[i - 1]); }
    const F = this.eind.uniforms; F.t.value = this.rt.texture; F.g.value = this.mips[0].texture; F.o.value = b.texture; F.tijd.value = tijd % 7; this.pas(this.eind, null);
  }
}
// Hemel als lichtbron: de lucht rond de speler wordt een spiegelbol waar metaal en lak licht uit halen.
export class Hemellicht {
  constructor(r, ruimte) { this.r = r; this.rt = new THREE.WebGLCubeRenderTarget(64, { type: HF, generateMipmaps: false }); this.cc = new THREE.CubeCamera(.1, 10, this.rt); this.pm = new THREE.PMREMGenerator(r); this.ruimte = ruimte; this.sig = ''; this.t = 9; }
  update(nab, actief, sig, bodem, scenes, dt) { this.t += dt; if (sig === this.sig || this.t < .7) return; this.t = 0; this.sig = sig; let tex = this.ruimte; const oud = this.uit; this.uit = null; if (actief) { const U = nab.U; U.uEnv.value = 1; U.uBodem.value.copy(bodem); const c = this.r.getClearColor(new THREE.Color()), zv = nab.lucht.visible, ac = this.r.autoClear; nab.lucht.visible = true; this.r.autoClear = true; this.r.setClearColor(0); this.cc.update(this.r, nab.luchtScene); this.uit = this.pm.fromCubemap(this.rt.texture); this.r.setClearColor(c); this.r.autoClear = ac; nab.lucht.visible = zv; U.uEnv.value = 0; tex = this.uit.texture; } for (const s of scenes) s.environment = tex; oud && oud.dispose(); this.actief = actief; }
}
// Slagschaduw rond de speler; het raster schuift met hele schaduwpunten mee zodat randen niet trillen
export function richtSchaduw(l, midden, abs, zon, half) {
  const t = 2 * half / l.shadow.mapSize.x, z = zon, x = new THREE.Vector3(0, 1, 0).cross(z).normalize(), y = new THREE.Vector3().crossVectors(z, x), a = abs.clone().add(midden), u = a.dot(x), v = a.dot(y), w = a.dot(z); midden.addScaledVector(x, Math.round(u / t) * t - u).addScaledVector(y, Math.round(v / t) * t - v).addScaledVector(z, Math.round(w) - w);
  l.target.position.copy(midden); l.position.copy(midden).addScaledVector(z, 180); l.target.updateMatrixWorld(); l.updateMatrixWorld();
}
