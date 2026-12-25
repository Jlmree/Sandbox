// De cockpit van de Ekster. Oog van de piloot = (0,0,0), vooruit = -Z, maten in meters.
import { THREE, V, Bouw, balk, doek, slijtage, afgerond } from './bouw.js';
import { rng, klem, hash } from './wereld.js';

export class Cockpit {
  constructor(renderer) {
    const s = this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(64, 2, .03, 12);
    // eigen omgeving voor weerspiegelingen in metaal
    const o = new THREE.Scene(); o.background = new THREE.Color(.015, .018, .024); const L = (k, i, w, h, p) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(...p); m.lookAt(0, 0, 0); o.add(m); };
    L('#cfe0ff', 5, 5, 1.4, [0, 4, -3]); L('#ffd9a8', 2.5, 1.2, 4, [-4, 1, 0]); L('#a8c4ff', 1.8, 1, 4, [4, 1, 1]); L('#ffffff', .5, 6, 6, [0, 1, 5]);
    const pm = new THREE.PMREMGenerator(renderer); s.environment = pm.fromScene(o, .03).texture; s.environmentIntensity = 1; pm.dispose();
    this.zon = new THREE.DirectionalLight(0xffffff, 3); this.zon.castShadow = true; const sc = this.zon.shadow; sc.mapSize.set(1024, 1024); Object.assign(sc.camera, { left: -1.25, right: 1.25, top: 1.25, bottom: -1.25, near: .1, far: 6 }); sc.bias = -.0012; sc.normalBias = .006; sc.radius = 3; s.add(this.zon, this.zon.target); this.zon.target.position.set(0, -.1, -.35);
    this.hemi = new THREE.HemisphereLight(0x8fa8c8, 0x2a2420, .5); s.add(this.hemi); this.gloed = new THREE.PointLight(0x9fffe0, .35, 1.6, 1.6); this.gloed.position.set(0, -.12, -.42); s.add(this.gloed); this.alarmL = new THREE.PointLight(0xff3018, 0, 2.5, 1.5); this.alarmL.position.set(0, .3, -.3); s.add(this.alarmL);
    this.bouwAlles(s); this.sling = { x: 0, z: 0, vx: 0, vz: 0 }; this.n = 0;
  }
  bouwAlles(s) {
    const M = (kl, ru, me, map, bs = .4) => new THREE.MeshStandardMaterial({ color: new THREE.Color(kl).multiplyScalar(1.7), roughness: ru, metalness: me, map, bumpMap: map, bumpScale: bs });
    const lak = slijtage(3, '#8f9088', 'rgba(230,228,215,.9)'); lak.repeat.setScalar(2.2); const lak2 = slijtage(9, '#a8a49a', 'rgba(255,250,235,.8)'); lak2.repeat.setScalar(3);
    const leer = doek(256, 256, (c, n) => { const r = rng(4); c.fillStyle = '#8a8580'; c.fillRect(0, 0, n, n); for (let i = 0; i < 9000; i++) { c.fillStyle = r() < .5 ? 'rgba(0,0,0,.16)' : 'rgba(255,255,255,.09)'; c.beginPath(); c.arc(r() * n, r() * n, .6 + r() * 1.6, 0, 7); c.fill(); } }, 6);
    const donker = M('#4a5054', .5, .55, lak), paneel = M('#5c625f', .62, .3, lak2, .3), kap = M('#2b2a2b', .93, 0, leer, .9), alu = M('#c9c6bd', .34, .92, lak, .25), rubber = M('#1b1c1e', .85, 0, leer, .3), geel = M('#d9a11f', .55, .15, lak2), rood = M('#b5341f', .5, .1, lak2), zwart = new THREE.MeshStandardMaterial({ color: '#0c0d0f', roughness: .3, metalness: .2 });
    this.lampjes = new THREE.MeshBasicMaterial({ toneMapped: false }); const B = new Bouw(), r = rng(12), PI = Math.PI;
    const draai = (pt, a, l, n = 40) => { const g = new THREE.LatheGeometry(pt.map(p => new THREE.Vector2(...p)), n, PI + a, l); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * l * .7, u.getY(i) * .5); return g; };
    // instrumentenbord: gebogen rond de piloot, met gecapitonneerde kap
    const dub = m => { const c = m.clone(); c.side = THREE.DoubleSide; return c; }; const kapD = dub(kap), paneelD = dub(paneel), donkerD = dub(donker);
    B.voeg(kapD, draai([[.655, -.292], [.638, -.276], [.642, -.258], [.665, -.246], [.74, -.236], [.9, -.243], [1.02, -.28], [1.1, -.42]], -1.12, 2.24, 56)); for (const a of [-.62, -.21, .21, .62]) B.voeg(rubber, new THREE.TorusGeometry(.0045, .003, 5, 8), [0, 0, 0], [0, 0, 0], .01), B.voeg(rubber, draai([[.641, -.262], [.665, -.2435], [.74, -.2335], [.9, -.2405]], a - .004, .008, 2));
    B.voeg(paneelD, draai([[.66, -.285], [.6, -.31], [.505, -.47], [.47, -.6]], -1.12, 2.24, 56)); B.voeg(donkerD, draai([[.605, -.302], [.598, -.314], [.59, -.318]], -1.1, 2.2, 56));
    const op = (a, y, uit = 0) => { const t = (y + .31) / (-.47 + .31), R = .6 - .095 * t - uit * .86, Y = y + uit * .51; return { p: [-Math.sin(a) * R, Y, -Math.cos(a) * R], r: a }; }, kantel = -.536;
    const opBord = (g, mat, a, y, uit, k, dx = 0) => { const q = op(a, y, uit), G = g.index ? g.toNonIndexed() : g.clone(); G.translate(dx, 0, 0); G.applyMatrix4(new THREE.Matrix4().makeRotationX(kantel)); G.applyMatrix4(new THREE.Matrix4().makeRotationY(q.r)); B.voeg(mat, G, q.p, [0, 0, 0], 1, k); };
    // drie schermen met knoppenrand
    this.schermen = []; [[.45, .2, .135], [0, .235, .15], [-.45, .2, .135]].forEach(([a, w, h], i) => {
      opBord(afgerond(w + .036, h + .036, .02), donker, a, -.392, .004); opBord(afgerond(w + .012, h + .012, .006), zwart, a, -.392, .0145);
      for (let k = 0; k < 6; k++) for (const z of [-1, 1]) { const g = afgerond(.017, .0075, .006); g.translate((k - 2.5) * w / 6.6, z * (h / 2 + .0125), 0); opBord(g, rubber, a, -.392, .016); }
      for (const x of [-1, 1]) for (const z of [-1, 1]) { const g = new THREE.CylinderGeometry(.0032, .0032, .004, 8); g.rotateX(PI / 2); g.translate(x * (w / 2 + .012), z * (h / 2 + .012), 0); opBord(g, alu, a, -.392, .015); }
      const c = document.createElement('canvas'); c.width = 320; c.height = Math.round(320 * h / w); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, toneMapped: false })), q = op(a, -.392, .0185); m.position.set(...q.p); m.rotation.set(kantel, 0, 0); m.rotation.order = 'YXZ'; m.rotation.y = a; s.add(m); this.schermen.push({ c, x: c.getContext('2d'), t, m });
    });
    // schakelaars, meters en waarschuwingslampjes tussen de schermen
    const rij = (a, y, n, stap, f) => { for (let i = 0; i < n; i++) f((i - (n - 1) / 2) * stap, i, a, y); }; const KL = ['#ff5a3a', '#7dffce', '#ffc24a', '#7dffce', '#dfe8ea', '#58b8ff'];
    for (const a of [.232, -.232]) {
      rij(a, -.332, 4, .0165, (x, i) => { const g = afgerond(.012, .008, .005); g.translate(x, 0, 0); opBord(g, this.lampjes, a, -.332, .003, r() < .3 ? '#1c2220' : KL[r() * 6 | 0]); });
      for (const y of [-.366, -.41]) rij(a, y, 3, .02, x => { const v = new THREE.CylinderGeometry(.0052, .006, .005, 10); v.rotateX(PI / 2); v.translate(x, 0, 0); opBord(v, alu, a, y, .003); const g = new THREE.CylinderGeometry(.0021, .0026, .019, 8); const op_ = r() < .5; g.translate(0, .009, 0); g.rotateX(op_ ? .5 : 2.3); g.translate(x, 0, .004); opBord(g, alu, a, y, .004); });
      const g = afgerond(.06, .03, .004); opBord(g, r() < .5 ? geel : rood, a, -.452, .002);
    }
    for (const z of [-1, 1]) for (let i = 0; i < 3; i++) { const a = z * (.7 + i * .115), y = -.36; const g = new THREE.TorusGeometry(.024, .0042, 8, 26); opBord(g, alu, a, y, .004); const d = new THREE.CircleGeometry(.0235, 24); opBord(d, zwart, a, y, .003); const w = r() * 4 + .8; const b = new THREE.RingGeometry(.0165, .0205, 24, 1, PI * 1.25 - w, w); opBord(b, this.lampjes, a, y, .0045, i === 1 ? '#ffb347' : '#8fe8cc'); const n = new THREE.PlaneGeometry(.0018, .017); n.translate(0, .008, 0); n.rotateZ(PI * .75 - w); opBord(n, this.lampjes, a, y, .005, '#f4f1e6'); rij(a, -.42, 3, .018, x => { const k = afgerond(.012, .012, .008); k.translate(x, 0, 0); opBord(k, r() < .3 ? this.lampjes : rubber, a, -.42, .004, r() < .5 ? '#ffb347' : '#8fe8cc'); }); }
    // kozijn van de kap
    const st = (p, b, h, m = donker, n = 22, up) => B.voeg(m, balk(p, b, h, n, up)); const spiegel = f => { f(1); f(-1); };
    spiegel(z => {
      st([[z * .6, -.27, -.9], [z * .55, .02, -.84], [z * .47, .3, -.7], [z * .33, .52, -.38], [z * .3, .58, .1]], .017, .032); st([[z * .588, -.27, -.88], [z * .538, .02, -.82], [z * .458, .3, -.68], [z * .318, .505, -.36]], .009, .009, rubber);
      st([[z * .33, .52, -.38], [z * .72, .36, -.3], [z * .93, .05, -.24], [z * .95, -.26, -.22]], .016, .03, donker, 22, V(0, 0, 1)); st([[z * .95, -.24, .5], [z * .96, -.24, -.1], [z * .9, -.25, -.5], [z * .6, -.26, -.92]], .035, .03, donker, 26, V(0, 1, 0)); st([[z * .3, .58, .1], [z * .75, .36, .22], [z * .97, .02, .26], [z * .98, -.3, .28]], .022, .04);
      // zijconsoles, armsteunen, wand
      B.doos(paneel, .3, .05, .85, [z * .56, -.5, -.02], [0, 0, z * .12]); B.doos(donker, .06, .5, 1.5, [z * .98, -.5, -.1]); B.doos(kap, .085, .04, .42, [z * .33, -.4, .1]);
      for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) { const m = r(); B.doos(m < .25 ? this.lampjes : m < .6 ? rubber : alu, .018, .014, .018, [z * (.47 + j * .05), -.468 + (z > 0 ? j * .006 : j * .006), .3 - i * .055], [0, 0, z * .12], m < .25 ? KL[r() * 6 | 0] : null); }
      for (let i = 0; i < 3; i++) B.voeg(rubber, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(z * (.9 + i * .015), -.3, .3), V(z * (.92 + i * .01), -.33 - i * .02, -.1), V(z * (.86 + i * .01), -.36 - i * .02, -.5), V(z * .7, -.45, -.72)]), 24, .007, 6));
    });
    st([[-.465, .305, -.705], [0, .335, -.745], [.465, .305, -.705]], .018, .024, donker, 20, V(0, 0, 1)); st([[-.33, .52, -.38], [0, .55, -.4], [.33, .52, -.38]], .02, .03, donker, 16); st([[0, .335, -.745], [0, .47, -.6], [0, .56, -.38], [0, .6, .1]], .014, .024, donker, 16);
    // plafondpaneel
    B.doos(paneel, .36, .035, .3, [0, .545, -.2], [.12, 0, 0]); for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) { const m = r(); if (m < .4) B.doos(m < .16 ? this.lampjes : rubber, .024, .01, .016, [-.135 + i * .045, .522 - j * .007, -.1 - j * .055], [.12, 0, 0], KL[r() * 6 | 0]); else B.buis(alu, .003, .004, .02, [-.135 + i * .045, .518 - j * .007, -.1 - j * .055], [r() < .5 ? .5 : -.4, 0, 0], null, 6); }
    // achterwand
    B.doos(donker, 2.1, 1.4, .08, [0, 0, .62]); B.doos(kap, .5, .75, .14, [0, -.35, .2], [-.12, 0, 0]);
    // klinknagels
    const nagel = new THREE.SphereGeometry(.0042, 6, 4); for (const [a, b] of [[[.585, -.2, -.862], [.553, .02, -.812]], [[.553, .02, -.812], [.476, .29, -.678]]]) for (let i = 0; i < 6; i++) spiegel(z => { const t = i / 6; B.voeg(alu, nagel, [z * (a[0] + (b[0] - a[0]) * t), a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); });
    // labels
    const tekst = (t, w, a, y, kl = '#e8e2cf') => { const x = doek(256, 40, c => { c.font = '600 27px "Saira Condensed",sans-serif'; c.fillStyle = kl; c.textAlign = 'center'; c.fillText(t, 128, 30); }), m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * .156), new THREE.MeshStandardMaterial({ map: x, transparent: true, roughness: .7 })), q = op(a, y, .003); m.position.set(...q.p); m.rotation.order = 'YXZ'; m.rotation.set(kantel, a, 0); s.add(m); };
    tekst('HULPKRACHT', .06, .232, -.35); tekst('DRUK  LUCHT', .06, -.232, -.35); tekst('REACTOR', .05, .7, -.33); tekst('KOELING', .05, .815, -.33); tekst('TANK', .05, -.7, -.33); tekst('ROMP', .05, -.815, -.33);
    // geel plakbriefje
    const br = new THREE.Mesh(new THREE.PlaneGeometry(.052, .046), new THREE.MeshStandardMaterial({ roughness: .9, side: THREE.DoubleSide, map: doek(160, 140, (c, w, h) => { c.fillStyle = '#e9d36a'; c.fillRect(0, 0, w, h); c.fillStyle = '#2a3560'; c.font = 'italic 25px "Segoe Print","Comic Sans MS",cursive'; c.fillText('eerst kijken,', 9, 48); c.fillText('dán landen!', 14, 84); c.fillText('– R.', 96, 120); }) })); br.position.set(.232, -.232, -.655); br.rotation.set(-.35, -.34, .07); br.castShadow = true; s.add(br);
    this.vast = B.klaar(new THREE.Group(), true); s.add(this.vast); this.vast.children.forEach(m => { if (m.material === this.lampjes) m.castShadow = false; });
    // stuurknuppel en gashendel
    const kn = new Bouw(); kn.buis(rubber, .02, .032, .04, [0, .0, 0]); kn.buis(alu, .008, .009, .09, [0, .05, 0]); kn.voeg(rubber, new THREE.CapsuleGeometry(.0185, .075, 5, 14), [0, .13, 0], [-.15, 0, 0], [1, 1, 1.25]); kn.voeg(donker, afgerond(.044, .026, .05), [0, .186, -.008], [-.3, 0, 0]); kn.voeg(rood, new THREE.CylinderGeometry(.006, .006, .008, 12), [.008, .2, -.006], [-.3, 0, 0]); kn.voeg(alu, new THREE.CylinderGeometry(.005, .006, .008, 8), [-.01, .2, -.01], [-.3, 0, 0]); kn.voeg(rood, afgerond(.008, .022, .01), [0, .16, -.032]); this.knuppel = kn.klaar(new THREE.Group(), true); this.knuppel.position.set(.335, -.475, -.36); s.add(this.knuppel);
    const ga = new Bouw(); ga.doos(alu, .012, .12, .02, [-.02, .06, 0]); ga.doos(alu, .012, .12, .02, [.02, .06, 0]); ga.voeg(rubber, new THREE.CapsuleGeometry(.017, .06, 5, 12), [0, .125, 0], [0, 0, Math.PI / 2]); ga.voeg(geel, new THREE.CylinderGeometry(.0172, .0172, .006, 14), [.03, .125, 0], [0, 0, Math.PI / 2]); this.gas = ga.klaar(new THREE.Group(), true); this.gas.position.set(-.335, -.485, -.36); s.add(this.gas);
    // hanger aan de kap
    const ha = new Bouw(); ha.buis(alu, .0008, .0008, .1, [0, -.05, 0], [0, 0, 0], null, 5); const sv = new THREE.Shape(); for (let i = 0; i < 10; i++) { const R = i % 2 ? .008 : .019, h = i * PI / 5; sv[i ? 'lineTo' : 'moveTo'](Math.sin(h) * R, Math.cos(h) * R); } ha.voeg(geel, new THREE.ExtrudeGeometry(sv, { depth: .003, bevelSize: .001, bevelThickness: .001, bevelSegments: 1 }), [0, -.118, -.0015]); this.hanger = ha.klaar(new THREE.Group(), true); this.hanger.position.set(.2, .305, -.715); s.add(this.hanger);
    // ruit: vegen en krassen die pas oplichten als de zon erop staat
    const gl = doek(512, 512, (c, n) => { const q = rng(8); c.fillStyle = '#000'; c.fillRect(0, 0, n, n); for (let i = 0; i < 60; i++) { const x = q() * n, y = q() * n, R = 30 + q() * 90, g = c.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, `rgba(255,255,255,${.05 * q()})`); g.addColorStop(1, 'transparent'); c.fillStyle = g; c.fillRect(0, 0, n, n); } c.lineWidth = .6; for (let i = 0; i < 160; i++) { const x = q() * n, y = q() * n, h = q() * 6.3, l = 5 + q() * 50; c.strokeStyle = `rgba(255,255,255,${.05 + q() * .22})`; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(h) * l * .5 + 4, y + Math.sin(h) * l * .5, x + Math.cos(h) * l, y + Math.sin(h) * l); c.stroke(); } for (let i = 0; i < 700; i++) { c.fillStyle = `rgba(255,255,255,${q() * .28})`; c.fillRect(q() * n, q() * n, 1.2, 1.2); } });
    this.ruitU = { t: { value: gl }, z: { value: V(0, 1, 0) }, zk: { value: V(1, 1, 1) }, p: { value: 0 }, tijd: { value: 0 } };
    const ruit = new THREE.Mesh(new THREE.SphereGeometry(1.35, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.ruitU, vertexShader: 'varying vec3 d; varying vec2 u; void main(){ d=position; u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 d; varying vec2 u; uniform sampler2D t; uniform vec3 z,zk; uniform float p,tijd; void main(){ vec3 n=normalize(d); float m=max(dot(n,z),0.); float v=texture2D(t,u*vec2(5.,3.)).r; vec3 c=zk*v*(pow(m,14.)*.75+pow(m,3.)*.09); float r=length(n.xy-vec2(0.,-.1)); float g=.5+.5*sin(n.x*30.+n.y*22.+tijd*31.)*sin(n.y*41.-tijd*43.); c+=p*(vec3(1.,.42,.12)*pow(r,1.3)*(.75+.35*g)+vec3(1.,.8,.5)*pow(r,5.)*.5); gl_FragColor=vec4(c,1.); }` })); ruit.renderOrder = 5; s.add(ruit);
  }
  // T: gegevens van het schip
  update(T, dt) {
    const sl = this.sling, a = T.versnel; sl.vx += (-sl.x * 38 - sl.vx * 1.6 - a.x * 1.1) * dt; sl.vz += (-sl.z * 38 - sl.vz * 1.6 + a.z * 1.1) * dt; sl.x = klem(sl.x + sl.vx * dt, -1.1, 1.1); sl.z = klem(sl.z + sl.vz * dt, -1.1, 1.1); this.hanger.rotation.set(sl.z, T.t * .0, sl.x);
    this.knuppel.rotation.set(-T.sy * .3, 0, -T.sx * .32); this.gas.rotation.x = .5 - T.gas * 1.05;
    this.zon.position.copy(T.zon).multiplyScalar(3).add(this.zon.target.position); this.zon.color.setRGB(T.zk.x, T.zk.y, T.zk.z); this.zon.intensity = 4.2 * T.zicht; this.ruitU.z.value.copy(T.zon); this.ruitU.zk.value.copy(T.zk).multiplyScalar(T.zicht); this.ruitU.p.value = T.plasma; this.ruitU.tijd.value = T.t % 100;
    this.hemi.color.copy(T.hemel); this.hemi.intensity = T.hemelSterk; this.scene.environmentIntensity = .55 + .7 * Math.min(1, T.hemelSterk * .5 + T.zicht * .5);
    this.gloed.color.set(T.sprong > 0 ? 0x6fa8ff : 0x9fffe0); this.gloed.intensity = .3 + T.sprong * 2.2 * (1 + .3 * Math.sin(T.t * 40)); this.alarmL.intensity = T.alarm ? .9 * (Math.sin(T.t * 7) > 0 ? 1 : .1) : 0;
    this.n++; const i = this.n % 12; if (i % 4 === 0) this.teken(i / 4, T);
  }
  teken(i, T) {
    const S = this.schermen[i], c = S.x, W = S.c.width, H = S.c.height, G = '#8ff5d2', Z = '#3a7d6c', O = '#ffb35c', R = '#ff6a4d', f = (s, w = 600) => c.font = `${w} ${s}px "Saira Condensed",sans-serif`;
    c.fillStyle = '#04100e'; c.fillRect(0, 0, W, H); c.textBaseline = 'alphabetic'; c.lineWidth = 2; const L = (t, x, y, k = G, al = 'left') => { c.fillStyle = k; c.textAlign = al; c.fillText(t, x, y); };
    if (i === 0) { // schip
      f(23, 700); L('EKSTER', 14, 30); f(18); L(T.stand, W - 14, 30, T.alarm ? R : O, 'right'); const bar = (y, n, v, k) => { f(19); L(n, 14, y); c.strokeStyle = Z; c.strokeRect(112, y - 15, 150, 16); c.fillStyle = k; c.fillRect(115, y - 12, 144 * klem(v, 0, 1), 10); L(Math.round(v * 100), W - 14, y, G, 'right'); };
      bar(68, 'Brandstof', T.tank, T.tank < .25 ? R : G); bar(98, 'Romp', T.romp, T.romp < .35 ? R : G); bar(128, 'Vermogen', Math.abs(T.gas), O); f(19); L('Lading', 14, 164); L(T.lading, W - 14, 164, G, 'right'); L('Stelsel', 14, 194); L(T.stelsel, W - 14, 194, G, 'right');
    } else if (i === 1) { // vlieginstrument
      const x = W / 2, y = H / 2 + 4, r = 78; c.save(); c.beginPath(); c.arc(x, y, r, 0, 7); c.clip(); if (T.grond) { c.translate(x, y); c.rotate(-T.rol); const p = T.hel * 90; c.fillStyle = '#123f4c'; c.fillRect(-200, -200, 400, 400); c.fillStyle = '#4b3420'; c.fillRect(-200, p, 400, 400); c.strokeStyle = '#e9f5ee'; c.beginPath(); c.moveTo(-200, p); c.lineTo(200, p); for (let k = -4; k <= 4; k++) if (k) { const q = p - k * 23; c.moveTo(-22, q); c.lineTo(22, q); } c.stroke(); } else { c.strokeStyle = Z; for (const q of [.33, .66, 1]) { c.beginPath(); c.arc(x, y, r * q, 0, 7); c.stroke(); } c.beginPath(); c.moveTo(x - r, y); c.lineTo(x + r, y); c.moveTo(x, y - r); c.lineTo(x, y + r); c.stroke(); for (const q of T.radar) { c.fillStyle = q.d ? O : q.s ? '#dff' : G; const h = Math.hypot(q.x, q.y) || 1, m = Math.min(1, h); const X = x + q.x / h * m * r * .93, Y = y + q.y / h * m * r * .93; c.beginPath(); c.arc(X, Y, q.d ? 6 : 4, 0, 7); q.voor ? c.fill() : (c.strokeStyle = c.fillStyle, c.stroke()); } } c.restore();
      c.strokeStyle = O; c.lineWidth = 3; c.beginPath(); c.moveTo(x - 34, y); c.lineTo(x - 12, y); c.lineTo(x, y + 9); c.lineTo(x + 12, y); c.lineTo(x + 34, y); c.stroke(); f(17); L('SNELHEID', 8, 24, Z); L('HOOGTE', W - 8, 24, Z, 'right'); f(25, 700); L(T.snelT[0], 8, 50); L(T.hoogT[0], W - 8, 50, G, 'right'); f(17); L(T.snelT[1], 8, 70); L(T.hoogT[1], W - 8, 70, G, 'right'); L(T.grond ? 'HORIZON' : 'RADAR', 8, H - 10, Z); L(T.hulp ? 'HULP AAN' : 'HULP UIT', W - 8, H - 10, T.hulp ? G : O, 'right');
    } else { // doel
      f(17); L('DOEL', 14, 26, Z); f(25, 700); L(T.doel ? T.doel.naam : 'Geen doel', 14, 54, T.doel ? G : Z); if (T.doel) { f(18); L(T.doel.soort, 14, 80, O); L(T.doel.afst, W - 14, 80, G, 'right'); const x = W - 66, y = 146, r = 42; if (T.doel.kleur) { const k = T.doel.kleur, g = c.createRadialGradient(x - 14, y - 14, 4, x, y, r); g.addColorStop(0, k); g.addColorStop(1, '#050b0a'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); } f(17); T.doel.regels.forEach((q, j) => L(q, 14, 116 + j * 26, G)); }
    }
    c.globalAlpha = .13; c.fillStyle = '#000'; for (let y = 0; y < H; y += 3) c.fillRect(0, y, W, 1); c.globalAlpha = 1; S.t.needsUpdate = true;
  }
}
