// Het licht: neemt de pixelbeelden (kleur, vorm, gloed) en rekent er per schermpunt vloeiend licht overheen.
const VS = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv=vec2(p.x*.5+.5,.5-p.y*.5); gl_Position=vec4(p,0,1); }`;
export const MAXL = 12;
const FS = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 uv; out vec4 uit;
uniform sampler2D tA,tN,tE,tB,tC;
uniform vec2 maat; uniform vec2 beeld; uniform float cam,frac,t,sterkte;
uniform vec4 lamp; uniform vec2 richt; // x,y,bereik,aan
uniform vec4 L[${MAXL}]; uniform vec3 K[${MAXL}]; uniform int nL;
uniform vec4 flits; // x,y,straal,helderheid
uniform float zwart;
float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float n1(float x){ float i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(h(vec2(i,7.)),h(vec2(i+1.,7.)),f); }
vec4 tx(sampler2D s,vec2 q){ return texture(s,(q+vec2(0,frac))/maat); }
vec3 waterkleur(float m){
  vec3 a=vec3(.075,.50,.56),b=vec3(.018,.20,.40),c=vec3(.006,.045,.13),d=vec3(.0022,.010,.030);
  vec3 k=mix(a,b,smoothstep(0.,48.,m)); k=mix(k,c,smoothstep(45.,110.,m)); return mix(k,d,smoothstep(105.,210.,m));
}
void main(){
  vec2 q=uv*beeld; float wy=cam+frac+q.y; vec2 w=vec2(q.x,wy);
  float golf=sin(q.x*.075+t*1.1)*1.6+sin(q.x*.19-t*1.7)*.8;
  float m=max(0.,wy-golf)/8.;
  vec4 A=tx(tA,q), N=tx(tN,q); vec3 E=tx(tE,q).rgb;
  vec3 g1=texture(tB,(q+vec2(0,frac))/maat).rgb, g2=texture(tC,(q+vec2(0,frac))/maat).rgb;
  vec3 col;
  bool lucht=wy<golf;
  vec3 zon=vec3(1.,.72,.42);
  if(lucht){
    float hh=clamp(-wy/170.,0.,1.);
    col=mix(vec3(1.,.60,.34),vec3(.93,.38,.36),smoothstep(0.,.35,hh)); col=mix(col,vec3(.32,.22,.45),smoothstep(.25,.95,hh));
    float zd=length((w-vec2(134.,-22.))*vec2(1.,1.)); col+=zon*(.9*exp(-zd*.055)+smoothstep(13.,12.,zd)*1.1);
    float wo=n1(q.x*.03+t*.02+floor(wy/9.)*3.7)*n1(q.x*.011-t*.01+floor(wy/9.)*9.1); col+=vec3(.5,.25,.2)*smoothstep(.34,.62,wo)*.55*smoothstep(-20.,-60.,wy);
    if(A.a>.5){ vec2 nn=(N.xy-.5)*2.1; col=A.rgb*A.rgb*(vec3(.42,.34,.46)+zon*max(0.,dot(normalize(vec3(nn,.8)),normalize(vec3(.6,-.5,.5))))*1.6); }
  } else {
    vec3 wk=waterkleur(m);
    vec3 amb=vec3(exp(-m/20.),exp(-m/50.),exp(-m/72.));
    // zonnestralen, schuin door het water
    float sx=q.x+wy*.42, st=n1(sx*.055+t*.13)*n1(sx*.13-t*.21+4.); st=smoothstep(.16,.75,st)*exp(-m/26.);
    vec3 straal=vec3(.42,.80,.72)*st*.85;
    // lichtnet op de bodem, vlak onder het oppervlak
    float cx=sin(q.x*.23+t*.9+sin(wy*.19+t*.6)*1.7)+sin(wy*.21-t*.7+sin(q.x*.17-t*.4)*2.); float net=pow(max(0.,1.-abs(cx)*.8),3.)*exp(-m/13.);
    // de lamp: een kegel met schaduw van de rotsen
    vec2 d=q-(lamp.xy-vec2(0.,cam+frac)); float r=length(d); vec2 dn=d/max(r,.001);
    float kegel=smoothstep(.62,.93,dot(dn,richt)), af=clamp(1.-r/(lamp.z*1.35),0.,1.); af*=af;
    float halo=pow(clamp(1.-r/(lamp.z*.62),0.,1.),2.);
    float sch=1.;
    if(lamp.w>.0 && r<lamp.z*1.35){
      float eind=max(0.,1.-5./max(r,5.)), j=h(gl_FragCoord.xy+fract(t)), dicht=0.;
      for(int i=0;i<18;i++){ float f=(float(i)+j)/18.*eind; vec2 sp=q-d*(1.-f); dicht+=step(.9,tx(tN,sp).b)*tx(tA,sp).a; }
      sch=exp(-dicht*.8);
    }
    float lk=(kegel*af*1.5+halo*.55)*sch*lamp.w; vec3 lkl=vec3(1.,.90,.68);
    // rood dooft het eerst uit: ver weg wordt lamplicht groener
    vec3 demp=vec3(exp(-r/150.),exp(-r/330.),exp(-r/260.));
    vec3 punt=vec3(0.), mist=vec3(0.); vec3 nrm=normalize(vec3((N.xy-.5)*2.1,.62));
    for(int i=0;i<nL;i++){ vec2 e=L[i].xy-w; float a=length(e), f=clamp(1.-a/L[i].z,0.,1.); f*=f; punt+=K[i]*f*L[i].w*(.35+.9*max(0.,dot(nrm,normalize(vec3(e,L[i].z*.28))))); mist+=K[i]*f*f*L[i].w; }
    float fa=length(w-flits.xy), fl=flits.w*pow(clamp(1.-fa/(flits.z*2.6),0.,1.),2.), ring=flits.w*exp(-pow((fa-flits.z*(1.25-flits.w*.9))*.55,2.));
    if(A.a>.5){
      vec3 al=A.rgb*A.rgb*1.35; float laag=N.b;
      float ld=max(0.,dot(nrm,normalize(vec3(-d,lamp.z*.22))));
      vec3 li=amb*(.34+.62*max(0.,dot(nrm,normalize(vec3(.35,-.8,.45)))))*1.25;
      li+=amb*net*1.3*max(.15,-nrm.y+.4)+straal*.55;
      li+=lkl*demp*lk*(.18+1.5*ld)*1.9 + punt*1.25 + vec3(.85,.95,1.)*fl*1.5;
      li+=wk*.55+vec3(.004,.007,.014);
      col=al*li;
      float waas=laag<.3?.66:.10+.12*smoothstep(0.,40.,m)*exp(-m/90.);
      col=mix(col,wk*(laag<.3?.62:.8)+straal*.16,waas*(1.-.5*min(1.,lk)));
    } else {
      col=wk*(.92+.16*n1(wy*.05+q.x*.02))+straal*.42;
      col+=lkl*demp*lk*.085*(.8+.4*n1(q.x*.09+wy*.07+t*.3));
    }
    col+=mist*.10+vec3(.6,.9,1.)*(fl*.16+ring*.30);
    // zeesneeuw: zwevende stofjes die oplichten waar licht valt
    for(int k=0;k<3;k++){ float s=11.+float(k)*8.; vec2 pp=vec2(q.x+sin(t*.2+float(k)*2.)*5.+float(k)*37.,wy*(1.-float(k)*.06)-t*(1.3+float(k)*.8)); vec2 c=floor(pp/s), f=fract(pp/s)-.5; vec2 o=vec2(h(c+float(k)*17.),h(c.yx+3.+float(k)*17.))-.5; float dd=length(f-o*.75)*s, z=.28+.35*h(c+9.); float stof=smoothstep(z+.35,z-.1,dd)*step(.5,h(c+31.)); if(A.a<.5||k==2) col+=stof*(wk*.55+lkl*demp*lk*.55+mist*.5+straal*.4+vec3(.5,.7,.8)*fl*.5); }
    col+=E*E*1.75;
    // oppervlak van onderen
    col+=vec3(.55,.85,.75)*exp(-abs(wy-golf)*.55)*.55;
  }
  col+=(g1*g1*.95+g2*g2*1.5+g2*.05)*(lucht?.35:1.);
  col=1.-exp(-col*sterkte);
  col=pow(col,vec3(1./1.95));
  vec2 v=uv-.5; col*=1.-dot(v,v)*.42;
  col+=(h(gl_FragCoord.xy+fract(t)*71.)-.5)/170.; // tegen strepen in het donker
  uit=vec4(col*(1.-zwart),1.);
}`;
export class Licht {
  constructor(cv) {
    const gl = this.gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('webgl2');
    this.cv = cv; this.start();
    cv.addEventListener('webglcontextlost', e => e.preventDefault());
    cv.addEventListener('webglcontextrestored', () => this.start());
  }
  start() {
    const gl = this.gl, mk = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); gl.useProgram(p);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const l = gl.getAttribLocation(p, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
    this.u = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (o[k] = gl.getUniformLocation(p, k))) });
    this.tex = ['tA', 'tN', 'tE', 'tB', 'tC'].map((n, i) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); const f = i < 3 ? gl.NEAREST : gl.LINEAR; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.uniform1i(this.u[n], i); return t; });
  }
  teken(vlakken, o) {
    const gl = this.gl, u = this.u; if (gl.isContextLost()) return;
    vlakken.forEach((c, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); });
    gl.viewport(0, 0, this.cv.width, this.cv.height);
    gl.uniform2f(u.maat, vlakken[0].width, vlakken[0].height); gl.uniform2f(u.beeld, o.w, o.h);
    gl.uniform1f(u.cam, o.cam); gl.uniform1f(u.frac, o.frac); gl.uniform1f(u.t, o.t); gl.uniform1f(u.sterkte, 1.55); gl.uniform1f(u.zwart, o.zwart);
    gl.uniform4f(u.lamp, ...o.lamp); gl.uniform2f(u.richt, ...o.richt); gl.uniform4f(u.flits, ...o.flits);
    const n = Math.min(MAXL, o.lichten.length), L = new Float32Array(MAXL * 4), K = new Float32Array(MAXL * 3);
    for (let i = 0; i < n; i++) { const q = o.lichten[i]; L.set([q.x, q.y, q.r, q.s ?? 1], i * 4); K.set(q.c, i * 3); }
    gl.uniform4fv(u['L[0]'], L); gl.uniform3fv(u['K[0]'], K); gl.uniform1i(u.nL, n);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
