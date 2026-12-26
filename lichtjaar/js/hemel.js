// Alles op afstand: Melkweg, echte buursterren, zon, verre planeten, zwart gat en de sprongtunnel.
import * as THREE from '../lib/three.module.min.js';
import { rng, klem } from './wereld.js';
import { rond, klasse } from './heelal.js';
import { kaal, maakRing, TOON } from './planeet.js';
const STAART = { vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 u; uniform vec3 k; void main(){ float h=u.y; float d=pow(1.-h,1.6)*(.5+.5*sin(u.x*62.8)*sin(u.x*25.1+1.)); gl_FragColor=vec4(k*d*.11,1.); }', side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending };

const RUIS = `float h3(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float ns(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fb(vec3 p){ float a=.5,s=0.; for(int i=0;i<6;i++){ s+=a*ns(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=.5; } return s; }`;

export class Hemel {
  constructor(renderer, werkers) {
    this.r = renderer; this.werkers = werkers; this.scene = new THREE.Scene(); this.lijven = []; this.t = 0;
    // Melkweg wordt één keer per stelsel in een kubuskaart gebakken
    this.rt = new THREE.WebGLCubeRenderTarget(1024, { generateMipmaps: false }); this.cc = new THREE.CubeCamera(.1, 10, this.rt);
    this.bakU = { uMid: { value: new THREE.Vector3(1, 0, 0) }, uZ: { value: 0 }, uN1: { value: new THREE.Color() }, uN2: { value: new THREE.Color() }, uD: { value: 1 } };
    this.bak = new THREE.Scene(); this.bak.add(new THREE.Mesh(new THREE.SphereGeometry(5, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: this.bakU,
      vertexShader: `varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec3 d; uniform vec3 uMid,uN1,uN2; uniform float uZ,uD; ${RUIS}
        void main(){ vec3 n=normalize(d); float m=dot(n,uMid)*.5+.5; float w=fb(n*3.+2.); float y=n.y+(w-.5)*.12;
          float band=exp(-abs(y)*mix(13.,5.2,m*m))*mix(.28,1.25,m*m); float kern=exp(-(1.-m)*16.-abs(y)*3.5)*.9;
          float stof=smoothstep(.42,.7,fb(n*5.5+vec3(3.,1.,7.)))*exp(-abs(y+.015)*11.); float vlok=.45+1.1*fb(n*9.+w);
          vec3 c=(mix(vec3(.36,.44,.72),vec3(1.,.79,.56),m)*band*.2+vec3(1.,.8,.55)*kern*.34)*vlok*vlok; c*=1.-stof*.88;
          float a=smoothstep(.5,.86,fb(n*2.1+uZ)), b=smoothstep(.52,.84,fb(n*2.6+uZ*1.7+9.)); float f=pow(fb(n*7.+uZ),2.)*2.4;
          c+=(uN1*a*f*.17+uN2*b*f*.15)*uD; float g=h3(n*421.)*h3(n*317.+4.); c+=vec3(.9,.93,1.)*pow(ns(n*260.),22.)*(.25+band)*.7;
          c+=vec3(.0012,.0016,.003); c=pow(1.-exp(-c*.42),vec3(1./2.05)); c+=(g-.25)*.004; gl_FragColor=vec4(c,1.); }` })));
    this.doos = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({ side: THREE.BackSide, depthTest: false, depthWrite: false, uniforms: { t: { value: this.rt.texture } }, vertexShader: `varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`, fragmentShader: `uniform samplerCube t; varying vec3 d; void main(){ vec3 c=textureCube(t,d).rgb; gl_FragColor=vec4(c*c*.62,1.); }` }));
    this.doos.renderOrder = -100; this.doos.frustumCulled = false; this.scene.add(this.doos);
    this.puntMat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uS: { value: 1 } }, vertexShader: `attribute vec3 k; attribute float m; varying vec3 vK; varying float vM; uniform float uS; void main(){ vK=k; vM=m; gl_Position=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_PointSize=uS*(1.6+m*7.5); }`, fragmentShader: `varying vec3 vK; varying float vM; void main(){ vec2 p=gl_PointCoord*2.-1.; float r=length(p); if(r>1.) discard; float kern=smoothstep(mix(1.,.34,min(vM*2.,1.)),0.,r); float straal=vM>.35?(exp(-abs(p.x)*16.)+exp(-abs(p.y)*16.))*(1.-r)*.35:0.; float l=kern+pow(1.-r,3.)*.35+straal; l*=l; gl_FragColor=vec4(mix(vK*vK,vK,kern*.6)*l*(.07+vM*vM*3.6+vM*.7),1.); }` });
    // zon
    this.zonU = { k: { value: new THREE.Vector3(1, 1, 1) }, t: { value: 0 } };
    this.zon = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: this.zonU, vertexShader: `varying vec3 n,p,v; void main(){ n=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); v=-w.xyz; p=position; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec3 n,p,v; uniform vec3 k; uniform float t; ${RUIS} void main(){ float m=max(dot(normalize(n),normalize(v)),0.); float g=fb(p*7.+t*.04)+.5*fb(p*24.-t*.07); float vlek=smoothstep(.36,.27,fb(p*3.1+7.)); vec3 c=k*(1.5+1.1*g)*(.38+.72*pow(m,.55)); c*=1.-vlek*.6; gl_FragColor=vec4(c*c*11.,1.); }` })); this.zon.frustumCulled = false; this.scene.add(this.zon);
    this.gloed = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: this.zonU.k, t: this.zonU.t, a: { value: 1 }, sch: { value: .1 } }, vertexShader: `varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec2 u; uniform vec3 k; uniform float a,sch,t; ${RUIS} void main(){ float r=length(u); if(r>1.) discard; float h=atan(u.y,u.x); float q=max(r-sch,0.); float c=step(sch,r)*exp(-q/sch*2.1)*(.7+.6*fb(vec3(cos(h)*2.2,sin(h)*2.2,t*.03+r*2.))); float ver=.012/(q+.02)*.75*step(sch,r)+exp(-q*7.)*.22; float s=pow(abs(cos(h*3.+.4)),90.)*exp(-q*6.)*.35; float f=(c*.85+ver+s)*(1.-smoothstep(.55,1.,r))*a; gl_FragColor=vec4(mix(k,vec3(1.),clamp(ver*.8,0.,.7))*f*f*1.7,1.); }` })); this.gloed.frustumCulled = false; this.scene.add(this.gloed);
    // zwart gat: lichtstralen die in kleine stappen om het gat buigen
    this.gat = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { t: this.zonU.t, o: { value: new THREE.Vector3() }, rx: { value: new THREE.Vector3() }, ry: { value: new THREE.Vector3() } },
      vertexShader: `varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec2 u; uniform vec3 o,rx,ry; uniform float t; ${RUIS} void main(){ float rr=length(u); if(rr>1.) discard;
        vec3 z=normalize(-o), p0=(rx*u.x+ry*u.y)*14., p=p0-z*14., d=z; float D=length(o); d=normalize(p0+z*D*14.); vec3 k=vec3(0.); float al=0.,zw=0.; vec3 L=cross(p,d); float L2=dot(L,L);
        for(int i=0;i<70;i++){ float r=length(p); if(r<1.02){ zw=1.; break; } float s=clamp(r*.16,.06,1.4); vec3 v=d*s; d+=-1.5*L2*p/pow(r,5.)*s; vec3 q=p+v;
          if(p.y*q.y<0.){ float f=p.y/(p.y-q.y); vec3 c=mix(p,q,f); float R=length(c.xz); if(R>2.6&&R<9.5){ float h=atan(c.z,c.x),w=t*3.2/pow(R,1.5); float g=fb(vec3(cos(h+w)*R*.45,sin(h+w)*R*.45,R*1.9)); float dop=1.+.75*dot(normalize(vec3(-c.z,0.,c.x)),-normalize(d))*inversesqrt(R*.5); float in_=pow(3./R,1.9)*smoothstep(2.6,3.2,R)*smoothstep(9.5,6.,R)*(.35+1.6*g*g)*pow(dop,3.); vec3 kl=mix(vec3(1.,.36,.1),vec3(1.,.88,.72),clamp(in_*1.3,0.,1.)); float a=clamp(in_*1.5,0.,.95)*(1.-al); k+=kl*in_*2.6*(1.-al); al+=a; } }
          p=q; if(r>16.&&dot(p,d)>0.) break; }
        float a=max(al,zw); float ring=0.; k+=vec3(1.,.75,.5)*.05*exp(-abs(rr*14.-2.6)*2.); k=1.-exp(-k); float fd=1.-smoothstep(.8,1.,rr); gl_FragColor=vec4(k*k*4.5*fd,a*fd); }` })); this.gat.visible = false; this.gat.frustumCulled = false; this.scene.add(this.gat);
    // sprongtunnel
    this.tunU = { t: this.zonU.t, a: { value: 0 }, k: { value: new THREE.Vector3(.5, .7, 1) } };
    this.tunnel = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 60, 48, 1, true).rotateX(Math.PI / 2), new THREE.ShaderMaterial({ side: THREE.BackSide, depthTest: false, depthWrite: false, transparent: true, uniforms: this.tunU, vertexShader: `varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec3 p; uniform float t,a; uniform vec3 k; ${RUIS} void main(){ float h=atan(p.y,p.x),z=p.z; float w=h+sin(z*.12+t)*.5; vec3 c3=vec3(cos(w),sin(w),0.); float s=pow(ns(vec3(c3.xy*17.,z*.16+t*7.)),5.)*2.6+pow(ns(vec3(c3.xy*52.,z*.3+t*13.)),9.)*5.; float n=fb(vec3(c3.xy*2.2,z*.13+t*1.7)); float mid=exp(-abs(-z-30.)*.14); vec3 c=k*(n*n*1.1+s*.8)+vec3(1.)*s*s*.12+mix(k,vec3(1.),.7)*mid*1.9; c*=smoothstep(30.,8.,abs(z)-2.)+mid; gl_FragColor=vec4(c*c*2.2,a); }` })); this.tunnel.renderOrder = 90; this.tunnel.visible = false; this.tunnel.frustumCulled = false; this.tunnel.scale.setScalar(10); this.tunnel.add(Object.assign(new THREE.Mesh(new THREE.CircleGeometry(1.02, 24), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, uniforms: this.tunU, vertexShader: 'varying float r; void main(){ r=length(position.xy); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float r; uniform float a; uniform vec3 k; void main(){ gl_FragColor=vec4(mix(vec3(1.),k*1.5,r*.6)*7.,a); }' })), { renderOrder: 91, frustumCulled: false })); this.tunnel.children[0].position.z = -29.9; this.scene.add(this.tunnel);
  }
  zetStelsel(S) {
    this.S = S; const s = S.ster, r = rng(Math.abs(Math.round(s.x * 7 + s.z * 13 + s.y)));
    for (const l of this.lijven) { this.scene.remove(l.m); l.tex && l.tex.dispose(); l.m.geometry !== this.bolG && l.m.geometry.dispose(); if (l.ring) { this.scene.remove(l.ring); l.ring.geometry.dispose(); } if (l.staart) { this.scene.remove(l.staart); l.staart.geometry.dispose(); } }
    if (this.sterren) { this.scene.remove(this.sterren); this.sterren.geometry.dispose(); }
    // Melkweg vanaf deze plek
    this.bakU.uMid.value.set(-s.x, -s.y, -s.z).normalize(); this.bakU.uZ.value = (Math.sin(s.x * .0021) + Math.cos(s.z * .0017)) * 6; this.bakU.uD.value = .25 + 1.1 * r();
    const tint = (Math.sin(s.x * .013) + Math.sin(s.z * .011) + 2) / 4; this.bakU.uN1.value.setHSL((tint + .55) % 1, .72, .42); this.bakU.uN2.value.setHSL((tint + .9) % 1, .68, .4); this.cc.update(this.r, this.bak);
    // echte buursterren plus een achtergrond van verre sterren
    const P = [], K = [], G = []; for (const [b, d] of rond(s, 72)) { if (b.id === s.id || b.k === 'Z') continue; const c = klasse(b.k); P.push((b.x - s.x) / d * 500, (b.y - s.y) / d * 500, (b.z - s.z) / d * 500); K.push(...c[2]); G.push(klem(c[4] * c[4] * 9 / (d + 5), .03, 1)); }
    this.nEcht = G.length; for (let i = 0; i < 5200; i++) { const a = r() * 6.283, q = r() < .5 ? (r() * 2 - 1) : (r() - .5 + r() - .5) * .42, c = Math.sqrt(1 - q * q), w = r(); P.push(Math.cos(a) * c * 500, q * 500, Math.sin(a) * c * 500); const kl = w < .3 ? [1, .78, .56] : w < .7 ? [1, .97, .9] : [.7, .82, 1]; K.push(...kl); G.push(.015 + .24 * Math.pow(r(), 7)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('k', new THREE.Float32BufferAttribute(K, 3)); g.setAttribute('m', new THREE.Float32BufferAttribute(G, 1)); this.sterren = new THREE.Points(g, this.puntMat); this.sterren.frustumCulled = false; this.sterren.renderOrder = -90; this.scene.add(this.sterren);
    if (this.zon2) for (const m of this.zon2) this.scene.remove(m); this.zon2 = null; if (S.tweede) { const T = S.tweede, u = { k: { value: T.kleur }, t: this.zonU.t }, a = new THREE.Mesh(this.zon.geometry, this.zon.material.clone()), b = new THREE.Mesh(this.gloed.geometry, this.gloed.material.clone()); a.material.uniforms = u; b.material.uniforms = { ...u, a: { value: 1 }, sch: { value: .1 } }; a.frustumCulled = b.frustumCulled = false; this.zon2 = [a, b]; this.scene.add(a, b); }
    if (this.bundel) { this.scene.remove(this.bundel); this.bundel = null; } if ('NP'.includes(s.k)) { const g = new THREE.CylinderGeometry(1, .02, 1, 24, 1, true).translate(0, .5, 0), m = () => new THREE.Mesh(g, new THREE.ShaderMaterial({ ...STAART, uniforms: { k: { value: new THREE.Vector3(.9, 1.3, 2.4) } } })), B = this.bundel = new THREE.Group(), a = m(), b = m(); a.scale.set(9, 130, 9); b.scale.set(9, 130, 9); b.rotation.x = Math.PI; a.frustumCulled = b.frustumCulled = false; const k = new THREE.Group(); k.rotation.z = .6; k.add(a, b); B.add(k); this.scene.add(B); }
    this.zonU.k.value.copy(S.licht); this.gat.visible = s.k === 'Z'; this.zon.visible = this.gloed.visible = s.k !== 'Z';
    this.bolG ||= new THREE.SphereGeometry(1, 64, 40);
    this.lijven = S.lichamen.map(b => {
      const L = b.lucht, gem = b.gas ? b.kleuren.banden[0] : b.kleuren.laag;
      const m = new THREE.Mesh(this.bolG, new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, uniforms: { t: { value: null }, h: { value: 0 }, g: { value: new THREE.Vector3(...gem) }, z: { value: new THREE.Vector3() }, zk: { value: S.licht }, l: { value: new THREE.Vector4(...(b.gas ? gem.map(v => v * .5) : L ? L.beta.map(v => v / 9) : [0, 0, 0]), b.gas ? .55 : L ? 1 : 0) }, lav: { value: b.soort === 'lava' ? 1 : 0 }, rg: { value: b.ring ? new THREE.Vector4(...b.ring.kant.toArray(), 1) : new THREE.Vector4(0, 1, 0, 0) }, rr: { value: b.ring ? new THREE.Vector2(b.ring.in / b.R, b.ring.uit / b.R) : new THREE.Vector2() } },
        vertexShader: `varying vec3 n,v; varying vec2 u; void main(){ u=uv; n=normal; vec4 w=modelMatrix*vec4(position,1.); v=-w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
        fragmentShader: `varying vec3 n,v; varying vec2 u; uniform sampler2D t; uniform float h,lav; uniform vec3 g,z,zk; uniform vec4 l,rg; uniform vec2 rr; ${TOON} void main(){ vec3 N=normalize(n),V=normalize(v); vec4 q=texture2D(t,u); vec3 c=mix(g,q.rgb*q.rgb,h); float nl=dot(N,z); float d=smoothstep(-.08,.25,nl)*max(nl,0.)+.0; float sch=1.;
          if(rg.w>0.){ float a=dot(N,rg.xyz),b=dot(z,rg.xyz); float s=-a/b; vec3 p=N+z*s; float R=length(p); if(s>0.&&R>rr.x&&R<rr.y) sch=.35; }
          vec3 o=c*(d*2.15*sch+.0015)*zk; if(lav>.5) o+=vec3(5.,1.1,.12)*(1.-q.a)*h; float f=1.-max(dot(N,V),0.); o+=l.rgb*l.w*zk*(pow(f,2.6)*1.5+.1)*smoothstep(-.25,.5,nl); float rand=smoothstep(1.,.93,f); gl_FragColor=vec4(toon(o),mix(1.,rand,.9)); }` }));
      m.frustumCulled = false; this.scene.add(m); const l = { b, m, tex: null, ring: null }; if (b.ring) { l.ring = maakRing(b.ring); l.ring.material.depthTest = false; this.scene.add(l.ring); }
      if (b.komeet) { l.staart = new THREE.Mesh(new THREE.CylinderGeometry(1, .09, 1, 40, 1, true).translate(0, .5, 0), new THREE.ShaderMaterial({ ...STAART, uniforms: { k: { value: new THREE.Vector3(.5, .75, 1) } } })); l.staart.frustumCulled = false; l.staart.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.pos.clone().normalize()); this.scene.add(l.staart); }
      l.w = 0; l.bak = W => { l.w = W; this.werkers.kaart({ t: b.gas ? 'gas' : 'bol', W, b: kaal(b) }).then(k => { if (this.S !== S) return; if (l.tex) l.tex.dispose(); const t = new THREE.DataTexture(k.px, k.W, k.H); t.wrapS = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; l.tex = t; m.material.uniforms.t.value = t; m.material.uniforms.h.value = 1; }); };
      return l;
    });
  }
  update(cam, camera, nabij, t, dt) { // cam: positie in het stelsel
    this.zonU.t.value = t % 3000; const S = this.S; if (!S) return; const D = cam.length() || 1, k = 400 / D;
    this.zon.position.copy(cam).multiplyScalar(-k); const zr = S.zonR * k; this.zon.scale.setScalar(zr);
    const g = Math.max(zr * 5.5, 130), ord = d => 1000 - Math.log10(d) * 60; this.gloed.position.copy(this.zon.position); this.gloed.scale.setScalar(g); this.gloed.quaternion.copy(camera.quaternion); this.gloed.material.uniforms.sch.value = Math.min(zr / g, .5); this.zon.renderOrder = ord(D); this.gloed.renderOrder = ord(D) - .01;
    if (this.zon2) { const T = S.tweede, p = this.zon2[0].position.copy(T.pos).sub(cam), d = p.length(), q = 400 / d; p.multiplyScalar(q); this.zon2[0].scale.setScalar(T.R * q); const h = Math.max(T.R * q * 5.5, 70); this.zon2[1].position.copy(p); this.zon2[1].scale.setScalar(h); this.zon2[1].quaternion.copy(camera.quaternion); this.zon2[1].material.uniforms.sch.value = Math.min(T.R * q / h, .5); this.zon2[0].renderOrder = ord(d); this.zon2[1].renderOrder = ord(d) - .01; }
    if (this.bundel) { this.bundel.position.copy(this.zon.position); this.bundel.rotation.y = t * 2.6; this.bundel.children[0].children.forEach(m => m.renderOrder = ord(D) + .02); }
    if (this.gat.visible) { const s = S.zonR * 14 * k; this.gat.position.copy(this.zon.position); this.gat.scale.setScalar(s); this.gat.quaternion.copy(camera.quaternion); const U = this.gat.material.uniforms; U.o.value.copy(cam).multiplyScalar(1 / (S.zonR * 14)); U.rx.value.set(1, 0, 0).applyQuaternion(camera.quaternion); U.ry.value.set(0, 1, 0).applyQuaternion(camera.quaternion); }
    for (const l of this.lijven) {
      const b = l.b, p = l.m.position.copy(b.pos).sub(cam), d = p.length(), s = 400 / d, weg = nabij === b, hk = b.R / d; if (!l.w && hk > .002 || l.w && l.w < 512 && hk > .014) l.bak(b.gas ? 1024 : hk > .014 ? 512 : 256); if (l.staart) { l.staart.position.copy(p).multiplyScalar(s); l.staart.scale.set(5e5 * s, 7e6 * s, 5e5 * s); l.staart.renderOrder = ord(d); } if (!weg && hk < .0004) { l.m.visible = false; if (l.ring) l.ring.visible = false; continue; } l.m.visible = !weg; if (l.ring) l.ring.visible = !weg; if (weg) continue;
      p.multiplyScalar(s); l.m.scale.setScalar(b.R * s); l.m.renderOrder = ord(d); const z = l.m.material.uniforms.z.value.copy(b.pos).normalize().negate();
      if (l.ring) { l.ring.position.copy(p); l.ring.scale.setScalar(s); l.ring.renderOrder = ord(d) + .01; const U = l.ring.material.uniforms; U.uZon.value.copy(z); U.uC.value.copy(p); U.uR.value = b.R * s; }
    }
  }
}
