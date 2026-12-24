// What is behind Lounge: footage or a picture on one WebGL 2 canvas, with bent, frosted glass wherever the page has a
// panel, and light that follows the mouse. Where the theme has no picture it draws an animated scene of its own.
// The page tells it which part of the library to show and where its glass panels are.
window.LoungeTank = (function () {
  'use strict';
  const EYE = 12,
    HALF = 5; // the glass is at z = 0, where the window is 10 units high
  const TAU = Math.PI * 2;
  const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
  const mixed = (a, b, k) => a + (b - a) * k;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.substr(i, 2), 16) / 255);

  /* ------------------------------------------------------------------ scenes */
  // One for each part of the library, from the theme. top, mid, low: the colours from top to bottom. ray: shafts of light.
  // lamp: a spotlight (x and y from -1 to 1, then strength). snow: drifting dust. spots: soft lights out of focus.
  // waves: slow ribbons of light.
  const PLAIN = {
    top: '#26314a',
    mid: '#141a28',
    low: '#07090f',
    lampColour: '#8fb4e8',
    ray: 0,
    lamp: [0.2, 1.1, 0.5],
    snow: 0,
    bloom: 0.5,
    spots: 0,
    waves: 0,
  };
  let scenes = {};
  const scene = (name) => scenes[name] || PLAIN;

  /* ----------------------------------------------------------------- shaders */
  const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
uniform float uT,uAsp;uniform vec2 uCam;uniform vec3 uMid,uLampC;uniform vec3 uLamp;
vec3 fog(vec3 c,float h){return c*(1.-h*.62)+uMid*h*.62;}
vec4 eye(vec3 p){p.xy+=uCam*p.z;float d=${EYE}.-p.z;return vec4(p.x*${EYE}./(${HALF}.*uAsp),p.y*${EYE}./${HALF}.,0.,d);}
float haze(float z){return clamp(1.-exp(min(z,0.)*.085),0.,.82);}
float h1(float n){return fract(sin(n)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*ns(p);p=p*2.03+17.7;a*=.5;}return s;}
float lamp(vec3 p){vec2 d=(p.xy-uLamp.xy*vec2(${HALF}.*uAsp,${HALF}.))/4.2;return uLamp.z*exp(-dot(d,d));}
`;
  const QUAD = `out vec2 v;void main(){v=vec2(gl_VertexID&1,gl_VertexID>>1);gl_Position=vec4(v*2.-1.,0.,1.);}`;

  const WATER = [
    HEAD + QUAD,
    HEAD +
      `in vec2 v;out vec4 o;uniform vec3 uTop,uLow,uGlow;uniform vec3 uGlowAt;uniform float uRay,uArt,uReef,uWave,uArtAsp;uniform sampler2D uPic,uBackA,uBackB;uniform vec4 uBack;
uniform vec2 uDrift;vec3 back(sampler2D t,float asp,float go){vec2 k=uAsp>asp?vec2(1.,asp/uAsp):vec2(uAsp/asp,1.);vec2 g=(v-.5)*k*(.985-go*(.075+.055*sin(uT*.045)))+.5+go*.016*vec2(sin(uT*.031),cos(uT*.024));return texture(t,vec2(g.x,1.-g.y)).rgb;}
float caus(vec2 p){p=mod(p*1.6,6.2831)-250.;vec2 i=p;float c=1.;for(int n=0;n<4;n++){float t=uT*.35*(1.-3.5/float(n+1));i=p+vec2(cos(t-i.x)+sin(t+i.y),sin(t-i.y)+cos(t+i.x));c+=1./length(vec2(p.x/(sin(i.x+t)/.005),p.y/(cos(i.y+t)/.005)));}c/=4.;c=1.17-pow(c,1.4);return min(pow(abs(c),8.),1.);}
void main(){vec2 p=(v-.5)*vec2(uAsp,1.);bool full=uBack.x>=1.&&(uBack.y>0.||uBack.w>0.);vec3 c=vec3(0);float w=full&&uArt<=0.?0.:fbm(p*2.2+vec2(uT*.03,-uT*.02))-.47;
if(!full){float y=v.y+w*.22;c=y>.55?mix(uMid,uTop,smoothstep(.55,1.12,y)):mix(uLow,uMid,smoothstep(-.12,.55,y));
vec2 l=uLamp.xy*.5+.5;vec2 dl=(v-l)*vec2(uAsp,1.);c+=uLampC*uLamp.z*(.34*exp(-dot(dl,dl)*7.)+.14*exp(-dot(dl,dl)*1.6));
if(uReef>0.){vec3 b=vec3(0);for(int i=0;i<9;i++){float k=float(i);vec2 q=vec2(h1(k*7.1)-.5,h1(k*3.7)*.8-.55)*vec2(uAsp*1.1,1.)+.03*vec2(sin(uT*.2+k),cos(uT*.17+k*2.));float r=.1+.16*h1(k*9.3);float d=length((p-q)*vec2(1.,1.+.5*h1(k)));b+=smoothstep(r,r*.35,d)*.13*mix(vec3(.4,.95,.75),vec3(1.,.75,.35),step(.62,h1(k*5.)));}c+=b*uReef;}
vec2 s=vec2(uLamp.x*.5*uAsp,1.05);vec2 d=p-s;float a=atan(d.x,-d.y);float ray=ns(vec2(a*9.+uT*.06,uT*.05))*ns(vec2(a*23.-uT*.09,3.));ray=smoothstep(.16,.72,ray)*exp(-length(d)*.95)*1.9;c+=mix(uLampC,vec3(1),.25)*ray*uRay;
if(uWave>0.){float e=0.;for(int i=0;i<3;i++){float k=float(i);float m=v.y-.34-.2*k-.13*sin(p.x*(1.5+.5*k)+uT*(.1+.035*k)+k*2.1)-.06*sin(p.x*3.7-uT*.13+k*4.)-w*.12;e+=(exp(-m*m*(26.+30.*k))*.5+smoothstep(.0,.02,m)*exp(-m*7.)*.34)*(.6+.4*sin(p.x*2.2-uT*.15+k*1.9));}c+=mix(uTop,uLampC,.6)*e*uWave*.42;}
float sy=max(1.04-v.y,.02);vec2 q=vec2(p.x/sy*.5,1./sy)*1.6;c+=uLampC*caus(q)*smoothstep(.78,1.02,v.y)*.55*min(1.,uRay*2.);}
if(uBack.x>0.){vec3 a=uBack.y>0.?back(uBackA,uBack.z,uDrift.x):c,b=uBack.y<1.&&uBack.w>0.?back(uBackB,uBack.w,uDrift.y):a;c=mix(c,mix(b,a,uBack.y),uBack.x);}
if(uArt>0.){vec2 r=vec2(sin(v.y*21.+uT*1.1)+sin(v.y*9.-uT*.7),cos(v.x*17.+uT*.9))*.0028;vec2 k=uAsp>uArtAsp?vec2(1.,uArtAsp/uAsp):vec2(uAsp/uArtAsp,1.);vec2 g=(v-vec2(.5,1.))*k*.97+vec2(.5,.985)+r;vec3 t=texture(uPic,vec2(g.x,1.-g.y)).rgb;float cs=caus(p*5.);t=t*(.82+.5*cs)+uLampC*cs*.06;float m=uArt*smoothstep(.02,.62,v.y+w*.25);c=mix(c,mix(t,c,.16),m*.86);}
vec2 gp=(v-uGlowAt.xy)*vec2(uAsp,1.);c=mix(c,uGlow,uGlowAt.z*exp(-dot(gp,gp)*5.5));
c+=(h2(gl_FragCoord.xy+fract(uT))-.5)/140.;o=vec4(c,1.);}`,
  ];

  const MOTE = [
    HEAD +
      `layout(location=1)in vec4 iP;layout(location=2)in vec4 iC;out vec2 q;out vec4 c;out float zz;void main(){q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;c=iC;zz=iP.z;vec4 e=eye(iP.xyz);e.xy+=q*iP.w*vec2(${EYE}./(${HALF}.*uAsp),${EYE}./${HALF}.);gl_Position=e;}`,
    HEAD +
      `in vec2 q;in vec4 c;in float zz;out vec4 o;void main(){float r=length(q);if(r>1.)discard;if(c.a<0.){float a=-c.a;float ring=smoothstep(.68,.93,r)*smoothstep(1.,.95,r);float hi=smoothstep(.26,.05,length(q-vec2(-.42,.46)))+.55*smoothstep(.16,.03,length(q-vec2(.42,-.5)));vec3 k=mix(vec3(1),uLampC,.35);float al=(ring*.75*(.55+.45*q.y)+hi*.9+.06)*a;o=vec4(k*al,al*.5);}else{float al=exp(-r*r*5.)*c.a;o=vec4(c.rgb*al,0.);}}`,
  ];

  const DOWN = [
    HEAD + QUAD,
    HEAD +
      `in vec2 v;out vec4 o;uniform sampler2D uSrc;uniform vec2 uPx;uniform float uCut;void main(){vec3 c=texture(uSrc,v).rgb*4.;c+=texture(uSrc,v+uPx).rgb+texture(uSrc,v-uPx).rgb+texture(uSrc,v+vec2(uPx.x,-uPx.y)).rgb+texture(uSrc,v+vec2(-uPx.x,uPx.y)).rgb;o=vec4(c/8.,1.);}`,
  ];
  const UP = [
    HEAD + QUAD,
    HEAD +
      `in vec2 v;out vec4 o;uniform sampler2D uSrc;uniform vec2 uPx;void main(){vec2 p=uPx;vec3 c=texture(uSrc,v+vec2(-p.x*2.,0)).rgb+texture(uSrc,v+vec2(p.x*2.,0)).rgb+texture(uSrc,v+vec2(0,p.y*2.)).rgb+texture(uSrc,v-vec2(0,p.y*2.)).rgb;c+=2.*(texture(uSrc,v+p).rgb+texture(uSrc,v-p).rgb+texture(uSrc,v+vec2(p.x,-p.y)).rgb+texture(uSrc,v+vec2(-p.x,p.y)).rgb);o=vec4(c/12.,1.);}`,
  ];
  // The last step adds the glow. Then every glass panel on the page bends and frosts the picture behind it: each is drawn as
  // a box of its own, so the rest of the screen costs nothing extra.
  const GLASS = 14;
  const FINISH = [
    HEAD + QUAD,
    HEAD +
      `in vec2 v;out vec4 o;uniform sampler2D uSrc,uSoft,uWide;uniform vec2 uSize;uniform float uBloom,uDim,uTame;
void main(){vec2 px=vec2(v.x,1.-v.y)*uSize;vec3 c=texture(uSrc,v).rgb*uTame;vec3 w=texture(uWide,v).rgb*uTame,sf=uTame*texture(uSoft,v).rgb;
c+=max(sf-.32,0.)*uBloom*.42+max(w-.25,0.)*uBloom*.40;c=mix(c,min(c,mix(vec3(dot(w,vec3(.3,.5,.2)))*.5,w*.5,.8)),uDim*.62);
float vg=length((v-.5)*vec2(1.05,.95));c*=1.-.55*smoothstep(.42,.86,vg);
o=vec4(c+(h2(px+fract(uT)*91.)-.5)/200.,1.);}`,
  ];
  const PANE = [
    HEAD +
      `layout(location=1)in vec4 iB;layout(location=2)in vec2 iR;uniform vec2 uSize;out vec2 px;flat out vec4 b;flat out vec2 r;void main(){b=iB;r=iR;px=iB.xy+iB.zw*vec2(gl_VertexID&1,gl_VertexID>>1);vec2 q=px/uSize*2.-1.;gl_Position=vec4(q.x,-q.y,0.,1.);}`,
    HEAD +
      `in vec2 px;flat in vec4 b;flat in vec2 r;out vec4 o;uniform sampler2D uSrc,uSoft,uWide;uniform vec2 uSize;uniform float uFrost;
float rr(vec2 p,vec2 b,float r){vec2 d=abs(p)-b+r;return min(max(d.x,d.y),0.)+length(max(d,0.))-r;}
void main(){vec2 v=vec2(px.x/uSize.x,1.-px.y/uSize.y);float rad=min(r.x,min(b.z,b.w)*.5);vec2 m=b.xy+b.zw*.5,q=px-m;float d=rr(q,b.zw*.5,rad);if(d>=0.)discard;float e=26.;float k=clamp(1.+d/e,0.,1.);vec2 g=normalize(vec2(rr(q+vec2(1,0),b.zw*.5,rad)-d,rr(q+vec2(0,1),b.zw*.5,rad)-d)+1e-5);float bend=1.-sqrt(max(1.-k*k,0.));vec2 uv=v-vec2(g.x,-g.y)*bend*46./uSize;vec3 wd=texture(uWide,uv).rgb,s=mix(texture(uSoft,uv).rgb,wd,.35);s=uFrost<.5?mix(texture(uSrc,uv).rgb,s,uFrost*2.):mix(s,wd,uFrost*2.-1.);float lu=dot(s,vec3(.3,.55,.15));s=mix(vec3(lu),s,1.2);s=s/(1.+s*.55);s*=fract(r.y)/.99;float li=pow(k,7.);s+=(.10+.42*max(dot(g,normalize(vec2(-.5,-1.))),0.)+.20*max(dot(g,normalize(vec2(.5,1.))),0.))*li;
o=vec4(s+(h2(px+fract(uT)*91.)-.5)/200.,smoothstep(0.,-1.2,d)*floor(r.y)/100.);}`,
  ];

  /* ------------------------------------------------------------ WebGL set-up */
  let gl = null,
    canvas = null,
    on = false,
    raf = 0,
    last = 0,
    looked = 0,
    T = 40 + Math.random() * 200,
    P = {},
    buf = {},
    tex = {},
    size = { w: 1, h: 1 },
    targets = null,
    hardware = null, // whether WebGL 2 is hardware-accelerated, and what renders it, once that is known
    learning = null; // the answer to that, while it is being found out and after
  let scale = 1,
    uploads = 0;
  const water = {
    top: [0, 0, 0],
    mid: [0, 0, 0],
    low: [0, 0, 0],
    lampColour: [0, 0, 0],
    lamp: [0, 1, 0],
    ray: 0,
    snow: 0,
    bloom: 0.6,
    spots: 0,
    waves: 0,
  };
  let glow = { colour: [0.2, 0.4, 1], want: [0.2, 0.4, 1], at: [0.55, 0.62], power: 0, wantPower: 0 },
    art = { mix: 0, want: 0, asp: 1.6 },
    dim = { now: 0, want: 0 },
    tame = { now: 1, want: 1 }; // darkens a picture that is too bright for the words over it
  // What is shown in place of the drawn scene: a picture made from the title's artwork, or footage. The newest fades in
  // over the one before.
  const back = { on: 0, mix: 1, now: null, was: null, gone: false };
  const mouse = { x: 0, y: 0, vx: 0, vy: 0, on: false, cx: 0, cy: 0 };
  const drift = { now: 0, want: 0 }; // a current across the tank, from the carousel
  let panels = () => [];

  function program([vs, fs]) {
    const p = gl.createProgram();
    for (const [type, text] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, text);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Tank shader: ' + gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Tank program: ' + gl.getProgramInfoLog(p));
    const u = { p },
      n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
      u[name] = gl.getUniformLocation(p, name);
    }
    return u;
  }
  function texture(w, h, inner, format, type, filter, data) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, data || null);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, filter],
      [gl.TEXTURE_MAG_FILTER, filter],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  const mesh = (g) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    let data = null;
    if (g.inst) {
      data = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, data);
      const stride = g.inst.reduce((a, b) => a + b, 0) * 4;
      let off = 0;
      g.inst.forEach((k, i) => {
        gl.enableVertexAttribArray(i + 1);
        gl.vertexAttribPointer(i + 1, k, gl.FLOAT, false, stride, off);
        gl.vertexAttribDivisor(i + 1, 1);
        off += k * 4;
      });
    }
    gl.bindVertexArray(null);
    return { vao, n: g.n, data };
  };
  // Without hardware acceleration the browser renders WebGL 2 in software, which keeps a whole processor core or more busy for as
  // long as the page is open. Lounge then shows its painted background. A browser may refuse WebGL there or only tell its name.
  const KIND = { alpha: false, antialias: false, powerPreference: 'high-performance' };
  // The tests have no GPU, and ask for the moving background all the same.
  const connect = (el) => (window.LoungeTankAnyway ? el.getContext('webgl2', KIND) : accelerated(el));
  function accelerated(el) {
    if (hardware && !hardware.accelerated) return null;
    const found = el.getContext('webgl2', { ...KIND, failIfMajorPerformanceCaveat: true });
    hardware = judged(rendererOf(found));
    if (hardware.accelerated) return found;
    if (found) release(found);
    return null;
  }
  // Null without a context. Also runs in a worker, so it uses nothing from outside.
  function rendererOf(context) {
    if (!context) return null;
    const info = context.getExtension('WEBGL_debug_renderer_info');
    return String(context.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER) || '');
  }
  function judged(renderer) {
    return {
      accelerated: renderer !== null && !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer),
      renderer: renderer || '',
    };
  }
  // The renderer's name, found out in a worker. A browser can take seconds to make its first context, and the page would stand
  // still for as long. Fails where a worker cannot use WebGL.
  function asked() {
    return new Promise((done, fail) => {
      const url = URL.createObjectURL(
          new Blob([
            rendererOf +
              ';postMessage(rendererOf(new OffscreenCanvas(1, 1).getContext("webgl2", ' +
              JSON.stringify({ ...KIND, failIfMajorPerformanceCaveat: true }) +
              ')))',
          ]),
        ),
        worker = new Worker(url),
        end = (then) => (e) => {
          worker.terminate();
          URL.revokeObjectURL(url);
          then(e.data);
        };
      worker.onmessage = end(done);
      worker.onerror = end(fail);
    });
  }
  function release(context) {
    const end = context.getExtension('WEBGL_lose_context');
    if (end) end.loseContext();
  }
  function build() {
    P = { water: program(WATER), mote: program(MOTE), down: program(DOWN), up: program(UP), finish: program(FINISH), pane: program(PANE) };
    buf = { quad: mesh({ n: 4 }), mote: mesh({ n: 4, inst: [4, 4] }), pane: mesh({ n: 4, inst: [4, 2] }) };
    [back.now, back.was].forEach((b) => {
      if (b) b.fresh = true;
    });
    tex.backA = texture(1, 1, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR, new Uint8Array([0, 0, 0, 255]));
    tex.backB = texture(1, 1, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR, new Uint8Array([0, 0, 0, 255]));
    tex.art = texture(1, 1, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR, new Uint8Array([0, 0, 0, 255]));
    targets = null;
  }
  function resize() {
    const w = canvas.clientWidth || innerWidth,
      h = canvas.clientHeight || innerHeight,
      k = scale * Math.min(1.5, window.devicePixelRatio || 1),
      W = Math.max(2, Math.round(w * k)),
      H = Math.max(2, Math.round(h * k));
    if (targets && targets.W === W && targets.H === H) {
      size = { w, h };
      return;
    }
    if (targets) {
      targets.all.forEach((t) => {
        gl.deleteTexture(t.tex);
        gl.deleteFramebuffer(t.fb);
      });
    }
    canvas.width = W;
    canvas.height = H;
    size = { w, h };
    const all = [],
      target = (tw, th) => {
        const t = { w: Math.max(1, tw), h: Math.max(1, th) };
        t.tex = texture(t.w, t.h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
        t.fb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
        all.push(t);
        return t;
      };
    // Everything in the drawn scene is soft, so half as wide and half as high looks the same for a quarter of the work.
    targets = { W, H, all, scene: target(W, H), soft: target(W >> 1, H >> 1), down: [], up: [] };
    for (let i = 1; i <= 5; i++) targets.down.push(target(W >> i, H >> i));
    // The blur is never read any larger than a quarter of the screen, so it is not worked out larger.
    for (let i = 2; i <= 4; i++) targets.up.push(target(W >> i, H >> i));
  }
  const aspect = () => size.w / size.h;
  const toWorld = (px, py) => [(px / size.w - 0.5) * 2 * HALF * aspect(), (0.5 - py / size.h) * 2 * HALF];

  /* --------------------------------------------------- bubbles, dust and sparks */
  const motes = [],
    dust = Array.from({ length: 260 }, () => [rand(-1, 1), rand(-1, 1), rand(-9, 2.5), rand(0.008, 0.03), rand(TAU)]);
  const moteData = new Float32Array(900 * 8);
  function bubble(x, y, z, size, up = 1) {
    if (motes.length < 420)
      motes.push({ b: true, x, y, z, s: size, vx: rand(-0.2, 0.2), vy: rand(0.4, 1) * up, life: 0, end: 14, seed: rand(100) });
  }
  function spark(x, y, vx, vy, colour, rise = 0) {
    if (motes.length < 420)
      motes.push({ x, y, z: rand(-0.5, 0.8), s: rand(0.03, 0.09), vx, vy, rise, life: 0, end: rand(0.7, 1.7), c: colour, seed: rand(100) });
  }
  function moveMotes(dt) {
    for (let i = motes.length - 1; i >= 0; i--) {
      const m = motes[i];
      m.life += dt;
      if (m.b) {
        m.vy += (1.1 + m.s * 9 - m.vy) * dt * 1.5;
        m.vx += (Math.sin(T * 3 + m.seed) * 0.35 + drift.now - m.vx) * dt * 3;
        if (m.y > (HALF * (EYE - m.z)) / EYE + 0.4) m.life = 99;
      } else {
        m.vx *= Math.exp(-dt * 2);
        m.vy *= Math.exp(-dt * 2);
        m.vx += Math.sin(T * 2 + m.seed) * dt * 0.5;
        m.vy += m.rise * dt;
      }
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.life > m.end) motes.splice(i, 1);
    }
  }
  function drawMotes() {
    if (back.on === 1 && !motes.length) return;
    let n = 0;
    const asp = aspect(),
      put = (...v) => {
        moteData.set(v, n++ * 8);
      };
    if (back.on < 1)
      for (const [x, y, z, s, a] of dust) {
        const k = (EYE - z) / EYE,
          wrap = (v) => ((((v + 1) % 2) + 2) % 2) - 1;
        put(
          wrap(x + T * 0.004 + Math.sin(T * 0.1 + a) * 0.02 + blown * 0.02) * HALF * asp * k * 1.05,
          wrap(y - T * 0.008 + Math.cos(T * 0.13 + a) * 0.02) * HALF * k * 1.05,
          z,
          s,
          ...water.lampColour.map((c) => c * 0.6 + 0.4),
          water.snow * (0.35 + 0.3 * Math.sin(T * 0.8 + a)),
        );
      }
    for (const m of motes) {
      if (m.b) put(m.x, m.y, m.z, m.s, 1, 1, 1, -Math.min(1, m.life * 6) * 0.9);
      else put(m.x, m.y, m.z, m.s, ...m.c, Math.sin(Math.min(1, m.life / m.end) * Math.PI) * 0.95);
    }
    use(P.mote);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf.mote.data);
    gl.bufferData(gl.ARRAY_BUFFER, moteData.subarray(0, n * 8), gl.DYNAMIC_DRAW);
    gl.bindVertexArray(buf.mote.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  }
  let blown = 0;

  // A film has 60 pictures a second and the screen may show 144, so each is sent to the graphics card once.
  const isFilm = (b) => b.el.tagName === 'VIDEO';
  function follow(b) {
    if (!isFilm(b) || !b.el.requestVideoFrameCallback) return;
    const next = () => {
      b.fresh = true;
      b.told = performance.now();
      if (back.now === b || back.was === b) b.el.requestVideoFrameCallback(next);
    };
    b.el.requestVideoFrameCallback(next);
  }
  // A video that is not on the page counts as unused as soon as one frame passes without anything reading it, and the
  // browser then has a new picture only four times a second. Reading one pixel in every frame prevents that.
  let pixel = null;
  function keepAwake(b) {
    if (!b || !isFilm(b) || b.el.readyState < 2) return;
    if (!pixel) {
      const c = document.createElement('canvas');
      c.width = c.height = 1;
      pixel = c.getContext('2d');
    }
    pixel.drawImage(b.el, 0, 0, 1, 1, 0, 0, 1, 1);
  }
  // Some browsers do not say when a picture is new, or stop saying it. Looking twice as often as there are pictures misses none.
  const moment = (b) => Math.floor(b.el.currentTime * 120);
  const waiting = (b) =>
    !!b && (!isFilm(b) ? b.fresh : b.el.readyState > 1 && (b.fresh || (performance.now() - (b.told || 0) > 40 && b.at !== moment(b))));
  function putBack(b, t) {
    if (!waiting(b)) return;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, b.el);
    b.fresh = false;
    if (isFilm(b)) b.at = moment(b);
    b.ready = true;
    b.asp = (b.el.videoWidth || b.el.width) / (b.el.videoHeight || b.el.height);
  }
  /* ------------------------------------------------------------------ frames */
  let wanted = null,
    used = null;
  function use(u) {
    if (used === u) return;
    used = u;
    gl.useProgram(u.p);
    if (u.stamp === uploads) return;
    u.stamp = uploads;
    gl.uniform1f(u.uT, T);
    gl.uniform1f(u.uAsp, aspect());
    gl.uniform2f(u.uCam, mouse.cx, mouse.cy);
    gl.uniform3fv(u.uMid, water.mid);
    gl.uniform3fv(u.uLampC, water.lampColour);
    gl.uniform3fv(u.uLamp, water.lamp);
  }
  const quad = () => {
    gl.bindVertexArray(buf.quad.vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  function step(dt) {
    if (detail !== 'Still') T += dt;
    const k = 1 - Math.exp(-dt * 1.5),
      e = scene(wanted);
    for (const c of ['top', 'mid', 'low', 'lampColour']) {
      const to = rgb(e[c]);
      for (let i = 0; i < 3; i++) water[c][i] = mixed(water[c][i], to[i], k);
    }
    for (let i = 0; i < 3; i++) {
      water.lamp[i] = mixed(water.lamp[i], e.lamp[i], k);
      glow.colour[i] = mixed(glow.colour[i], glow.want[i], 1 - Math.exp(-dt * 3));
    }
    for (const c of ['ray', 'snow', 'bloom', 'spots', 'waves']) water[c] = mixed(water[c], e[c], k);
    glow.power = mixed(glow.power, glow.wantPower, k);
    art.mix = mixed(art.mix, art.want, 1 - Math.exp(-dt * 2.4));
    if (art.mix < 0.003) art.mix = 0;
    dim.now = mixed(dim.now, dim.want, 1 - Math.exp(-dt * 2.4));
    tame.now = mixed(tame.now, tame.want, 1 - Math.exp(-dt * 2.4));
    drift.now = mixed(drift.now, clamp(drift.want, -4, 4), 1 - Math.exp(-dt * 5));
    blown += drift.now * dt;
    mouse.vx *= Math.exp(-dt * 6);
    mouse.vy *= Math.exp(-dt * 6);
    mouse.cx = mixed(mouse.cx, -mouse.x * 0.0045, 1 - Math.exp(-dt * 2));
    mouse.cy = mixed(mouse.cy, -mouse.y * 0.0045, 1 - Math.exp(-dt * 2));
    if (back.gone) {
      back.on = Math.max(0, back.on - dt * 1.6);
      if (!back.on) {
        drop('now');
        drop('was');
        back.gone = false;
      }
    } else if (back.now && back.now.ready) back.on = Math.min(1, back.on + dt * 1.6);
    if (back.now && back.now.ready && back.mix < 1) {
      back.mix = Math.min(1, back.mix + dt * 1.3);
      if (back.mix === 1) drop('was');
    }
    moveMotes(dt);
  }
  // Where the glass is and everything else that shapes the picture, apart from time.
  // Each is x, y, width, height, radius, and how it looks. The ones from `from` on scroll with a page, and end at its top.
  const glass = { n: 0, from: 0, top: 0, all: new Float32Array(GLASS * 6) };
  let shown = '',
    drawn = 0, // when the scene was last drawn
    stale = true; // whether the scene differs from what is drawn of it
  function look() {
    const all = panels().slice(0, GLASS),
      still = all.filter((b) => !b.top),
      l = still.concat(all.filter((b) => b.top));
    glass.n = l.length;
    glass.from = still.length;
    glass.top = l.length > still.length ? l[still.length].top : 0;
    l.forEach((b, i) => {
      const seen = Math.round((b.seen === undefined ? 1 : b.seen) * 100);
      glass.all.set([b.x, b.y, b.w, b.h, b.r, seen + (b.tint === undefined ? 0.62 : b.tint) * 0.99], i * 6);
    });
    const near = (v) => v.toFixed(3);
    return [
      canvas.clientWidth,
      canvas.clientHeight,
      scale,
      near(back.on),
      near(back.mix),
      near(dim.now),
      near(tame.now),
      api.frost,
      near(art.mix),
      near(glow.power),
      near(water.bloom),
      ...(back.now ? [] : [...water.top, ...water.mid].map(near)),
      ...glow.colour.map(near),
      ...(art.mix ? water.lampColour.map(near) : []),
    ].join();
  }
  // What has to be drawn again: 'all', only the 'glass', or nothing. The scene costs much more than the glass in front of it.
  let boxes = '',
    stirred = 0, // when anything last happened on the page
    nap = 0,
    napped = 0; // how long the last one was to be
  // The drawn scene moves so slowly that 20 pictures a second show all of it, and fewer still with reduced animations.
  const SLOW = () => (api.calm ? 145 : 45);
  function due(now) {
    const was = shown,
      before = boxes,
      since = now - drawn;
    shown = look();
    boxes = glass.all.subarray(0, glass.n * 6).join();
    if (shown !== was || motes.length || waiting(back.now)) stale = true;
    // The glass must follow its panel, whatever else is held back.
    const glassOnly = boxes !== before ? 'glass' : '';
    if (glassOnly) stirred = now;
    if (detail === 'Low' && since < 30) return glassOnly;
    if (stale) return 'all';
    if (detail === 'Still') return glassOnly;
    if (!back.now) return since > SLOW() ? 'all' : glassOnly;
    if (back.on < 1 || back.was || !back.now.ready) return 'all';
    // A picture drifts about a pixel a second, so it needs no more than the drawn scene, unless something else moves too.
    return (art.mix > 0 || back.now.drift) && since > (art.mix > 0 || now - stirred < 1200 ? 15 : SLOW()) ? 'all' : glassOnly;
  }
  // Looking for changes takes time as well. While only the background moves and nobody does anything, nothing else can change
  // from one picture to the next.
  const quiet = (now) =>
    !motes.length &&
    now - stirred > 1200 &&
    !(window.LoungeMoves && window.LoungeMoves.running) &&
    (!back.now ? !back.was : back.now.ready && back.on === 1 && !back.was && !art.mix);
  const filming = () => detail !== 'Still' && !!back.now && isFilm(back.now);
  function wake() {
    stirred = performance.now();
    if (!nap) return;
    clearTimeout(nap);
    nap = 0;
    if (on) raf = requestAnimationFrame(frame);
  }
  for (const what of ['pointermove', 'pointerdown', 'wheel', 'scroll', 'keydown', 'touchmove', 'resize', 'transitionrun', 'animationstart'])
    addEventListener(what, () => wake(), { capture: true, passive: true });
  function draw(only) {
    resize();
    uploads++;
    used = null;
    const t = targets;
    if (only !== 'glass' || !t.filled) {
      drawScene(t);
      t.filled = true;
    }
    finish(t);
  }
  function drawScene(t) {
    gl.activeTexture(gl.TEXTURE0);
    putBack(back.now, tex.backA);
    putBack(back.was, tex.backB);
    // Footage and artwork are drawn as sharp as they are.
    const onto = back.on || art.mix ? t.scene : t.soft;
    gl.bindFramebuffer(gl.FRAMEBUFFER, onto.fb);
    gl.viewport(0, 0, onto.w, onto.h);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    let u = P.water;
    use(u);
    gl.uniform3fv(u.uTop, water.top);
    gl.uniform3fv(u.uLow, water.low);
    gl.uniform3fv(u.uGlow, glow.colour);
    gl.uniform3f(u.uGlowAt, glow.at[0], glow.at[1], glow.power);
    gl.uniform1f(u.uRay, water.ray);
    gl.uniform1f(u.uArt, art.mix);
    gl.uniform1f(u.uArtAsp, art.asp);
    gl.uniform1f(u.uReef, water.spots);
    gl.uniform1f(u.uWave, water.waves);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex.art);
    gl.uniform1i(u.uPic, 0);
    gl.uniform4f(
      u.uBack,
      back.on,
      back.now && back.now.ready ? back.mix : 0,
      (back.now && back.now.asp) || 1,
      (back.was && back.was.asp) || 0,
    );
    gl.uniform2f(u.uDrift, back.now && back.now.drift ? 1 : 0, back.was && back.was.drift ? 1 : 0);
    [tex.backA, tex.backB].forEach((x, i) => {
      gl.activeTexture(gl.TEXTURE1 + i);
      gl.bindTexture(gl.TEXTURE_2D, x);
      gl.uniform1i(i ? u.uBackB : u.uBackA, 1 + i);
    });
    gl.activeTexture(gl.TEXTURE0);
    quad();
    if (onto !== t.scene) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, onto.fb);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.scene.fb);
      gl.blitFramebuffer(0, 0, onto.w, onto.h, 0, 0, t.W, t.H, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.scene.fb);
      gl.viewport(0, 0, t.W, t.H);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    drawMotes();
    gl.disable(gl.BLEND);
    const pass = (p, from, to) => {
      use(p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
      gl.viewport(0, 0, to.w, to.h);
      gl.bindTexture(gl.TEXTURE_2D, from.tex);
      gl.uniform1i(p.uSrc, 0);
      gl.uniform2f(p.uPx, (0.5 / from.w) * (p === P.down ? 2 : 1), (0.5 / from.h) * (p === P.down ? 2 : 1));
      quad();
    };
    let from = t.scene;
    for (const d of t.down) {
      pass(P.down, from, d);
      from = d;
    }
    for (let i = 2; i >= 0; i--) {
      pass(P.up, from, t.up[i]);
      from = t.up[i];
    }
  }
  function finish(t) {
    let u = P.finish;
    use(u);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, t.W, t.H);
    [
      [t.scene, u.uSrc],
      [t.up[0], u.uSoft],
      [t.up[2], u.uWide],
    ].forEach(([x, at], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, x.tex);
      gl.uniform1i(at, i);
    });
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(u.uSize, size.w, size.h);
    gl.uniform1f(u.uBloom, mixed(water.bloom, 0, back.on));
    gl.uniform1f(u.uDim, dim.now);
    gl.uniform1f(u.uTame, tame.now);
    quad();
    if (!glass.n) return;
    u = P.pane;
    use(u);
    gl.uniform1i(u.uSrc, 0);
    gl.uniform1i(u.uSoft, 1);
    gl.uniform1i(u.uWide, 2);
    gl.uniform1f(u.uFrost, api.frost);
    gl.uniform2f(u.uSize, size.w, size.h);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf.pane.data);
    gl.bindVertexArray(buf.pane.vao);
    const panes = (from, to) => {
      if (from === to) return;
      gl.bufferData(gl.ARRAY_BUFFER, glass.all.subarray(from * 6, to * 6), gl.DYNAMIC_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, to - from);
    };
    panes(0, glass.from);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, canvas.width, Math.round(canvas.height * (1 - glass.top / size.h)));
    panes(glass.from, glass.n);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
  }
  // A graphics card that cannot keep up gets fewer pixels, never fewer frames. The middle one of the times counts and not
  // their mean, so that one long pause while the library loads does not make the picture less sharp. A size that was too
  // much is tried again later, and each time that fails the wait is longer.
  const SIZES = [1, 0.75, 0.55, 0.4];
  let detail = 'Automatic', // or Low, or Still, as chosen in the settings
    level = 0,
    times = [],
    good = 0,
    patience = 8,
    trust = 2;
  function pace(gap) {
    if (gap > 3000) return;
    times.push(gap - rest);
    if (times.length < 6) return;
    const usual = times.slice().sort((x, y) => x - y)[times.length >> 1];
    if (rest) {
      // The lower rate is not permanent: after a slow start the footage would otherwise stay at five pictures a second. Each new
      // try takes longer to earn, so a computer without a graphics card is not asked again and again.
      if (usual > 170) {
        api.stop();
        if (failed) failed(new Error('This computer is too slow for it.'));
        return;
      }
      good = usual < 25 ? good + 1 : 0;
      if (good >= trust) {
        rest = good = 0;
        trust *= 4;
      }
    } else if (usual > 60 && level < 3) {
      good = 0;
      level = 3;
    } else if (times.length < 40) return;
    else if (usual > 21) {
      good = 0;
      if (level < 3) level++;
      else if (usual > 45) rest = 160;
    } else if (level && ++good > patience) {
      good = 0;
      level--;
      patience = Math.min(400, patience * 2);
    }
    times = [];
    scale = Math.min(SIZES[level], detail === 'Low' ? 0.55 : 1);
  }
  function frame(now) {
    raf = 0;
    if (!on) return;
    const gap = last ? now - last : 16,
      since = looked ? now - looked : 16; // the time between two pictures on the screen
    looked = now;
    try {
      if (detail !== 'Still') {
        keepAwake(back.now);
        keepAwake(back.was);
      }
      // A screen can show more pictures than the video has.
      if (filming() && quiet(now) && (!waiting(back.now) || (detail === 'Low' && now - drawn < 30))) {
        raf = requestAnimationFrame(frame);
        return;
      }
      last = now;
      step(Math.min(napped ? 0.2 : 0.05, gap / 1000) * (api.calm ? 0.12 : 1));
      const what = due(now);
      if (what) {
        if (what === 'all') {
          drawn = now;
          stale = false;
        }
        draw(what);
        if (detail === 'Still') {
          films(false);
          stirred = now; // something is still fading
        }
      }
    } catch (e) {
      api.stop();
      if (failed) failed(e);
      return;
    }
    // The time slept says nothing about how fast this computer is.
    if (!api.fixed && !napped) pace(since);
    napped = 0;
    if (!on) return;
    // With no graphics card at all the tank only moves now and then, and leaves the time to the page.
    if (rest)
      timer = setTimeout(() => {
        if (on) raf = requestAnimationFrame(frame);
      }, rest);
    else if (quiet(now) && !filming()) {
      napped = detail === 'Still' ? 145 : Math.max(4, SLOW() - (performance.now() - drawn) - 4);
      nap = setTimeout(() => {
        nap = 0;
        if (on) raf = requestAnimationFrame(frame);
      }, napped);
    } else raf = requestAnimationFrame(frame);
  }
  const films = (go) =>
    [back.now, back.was].forEach((b) => {
      if (b && isFilm(b)) {
        if (go && !(detail === 'Still' && b.ready)) {
          const p = b.el.play();
          if (p) p.catch(() => {});
        } else b.el.pause();
      }
    });
  function drop(which) {
    const b = back[which];
    back[which] = null;
    if (b && isFilm(b)) {
      b.el.pause();
      b.el.removeAttribute('src');
      b.el.load();
    }
  }
  let failed = null,
    rest = 0,
    timer = 0,
    lostWhile = false;
  // Nothing is drawn while the window is minimised, so the footage need not play either.
  document.addEventListener('visibilitychange', () => {
    if (on) {
      films(!document.hidden);
      last = 0;
    }
  });

  const api = {
    // What the theme brings: its scenes, and what follows the mouse.
    get scenes() {
      return scenes;
    },
    set scenes(v) {
      scenes = v;
    },
    frost: 0.5, // how blurred the glass is, from 0 to 1
    trail: 'none',
    trailColour: null,
    bubbles: false,
    get running() {
      return on;
    },
    get name() {
      return wanted;
    },
    get scale() {
      return scale;
    },
    set scale(v) {
      scale = v;
    },
    get detail() {
      return detail;
    },
    // Low draws fewer pixels, 30 times a second. Still shows one picture of the footage and draws only what the page changes.
    set detail(v) {
      if (v === detail) return;
      detail = v;
      times = [];
      scale = Math.min(SIZES[level], v === 'Low' ? 0.55 : 1);
      stale = true;
      if (on) films(!document.hidden);
    },
    // Whether this device has hardware-accelerated WebGL 2, and what renders it. Null until something has found out: a moving
    // background when it starts, or learn, without holding up the page.
    get known() {
      return hardware;
    },
    learn() {
      learning =
        learning ||
        (async () => {
          let renderer;
          if (!hardware && window.OffscreenCanvas && window.Worker)
            try {
              renderer = await asked();
            } catch (e) {
              // Found out on the page instead.
            }
          if (!hardware && renderer !== undefined) hardware = judged(renderer);
          if (!hardware) {
            const found = accelerated(document.createElement('canvas'));
            if (found) release(found);
          }
          return hardware;
        })();
      return learning;
    },
    // Returns false when this device has no hardware-accelerated WebGL 2, and the page then keeps its painted background.
    start(el, onFail) {
      failed = onFail;
      if (canvas !== el || !gl) {
        canvas = el;
        gl = connect(el);
        if (!gl) return false;
        el.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          const was = on;
          api.stop();
          lostWhile = was;
        });
        el.addEventListener('webglcontextrestored', () => {
          if (canvas === el) {
            build();
            if (lostWhile) api.resume();
          }
        });
        build();
      }
      resize();
      if (!wanted) api.exhibit('everything', true);
      else {
        const n = wanted;
        wanted = null;
        api.exhibit(n, true);
      }
      api.resume();
      return true;
    },
    resume() {
      if (gl && !on) {
        on = true;
        last = looked = 0;
        films(true);
        stale = true;
        raf = requestAnimationFrame(frame);
      }
    },
    stop() {
      on = lostWhile = false;
      films(false);
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      clearTimeout(nap);
      nap = napped = 0;
    },
    exhibit(name, now) {
      if (name === wanted) return false;
      wanted = name;
      if (now) {
        const e = scene(name);
        for (const c of ['top', 'mid', 'low', 'lampColour']) water[c] = rgb(e[c]);
        water.lamp = e.lamp.slice();
        for (const c of ['ray', 'snow', 'bloom', 'spots', 'waves']) water[c] = e[c];
      }
      return true;
    },
    // el: a canvas or a video to show in place of the drawn scene. drift: whether to move slowly over it.
    // Nothing: back to the scene that is drawn here.
    backing(el, drift) {
      back.gone = !el;
      if (!el) return;
      if (back.now && !back.now.ready) drop('now');
      if (back.now) {
        // The textures change places, so the one fading out is still there underneath.
        drop('was');
        back.was = back.now;
        [tex.backA, tex.backB] = [tex.backB, tex.backA];
      }
      back.now = { el, drift, fresh: true, ready: false };
      follow(back.now);
      back.mix = back.was ? 0 : 1;
      if (on) films(true);
    },
    // The colour of the chosen title, as a light behind it.
    glow(colour, power, at) {
      if (colour) glow.want = colour;
      glow.wantPower = power;
      if (at) glow.at = at;
    },
    dim(v) {
      dim.want = v;
    },
    tame(v) {
      tame.want = v;
    },
    art(img) {
      art.want = img ? 1 : 0;
      if (!img || !gl) return;
      gl.bindTexture(gl.TEXTURE_2D, tex.art);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      art.asp = img.naturalWidth / img.naturalHeight;
    },
    current(v) {
      drift.want = v;
    },
    panels(fn) {
      panels = fn;
    },
    pointer(px, py) {
      const [x, y] = toWorld(px, py),
        dx = x - mouse.x,
        dy = y - mouse.y,
        far = Math.hypot(dx, dy);
      if (mouse.on) {
        mouse.vx = clamp(mouse.vx + dx * 6, -14, 14);
        mouse.vy = clamp(mouse.vy + dy * 6, -14, 14);
        if (gl && on && far > 0.05 && detail === 'Automatic' && api.trail !== 'none') {
          const colour = api.trailColour ? rgb(api.trailColour) : water.lampColour.map((c) => c * 0.6 + 0.35);
          for (let i = 0; i < Math.min(3, far * 5); i++)
            spark(
              x - dx * rand() + rand(-0.12, 0.12),
              y - dy * rand() + rand(-0.12, 0.12),
              dx * 1.4 + rand(-0.4, 0.4),
              dy * 1.4 + rand(-0.4, 0.4),
              colour,
              api.trail === 'embers' ? 5 : 0,
            );
        }
      }
      mouse.x = x;
      mouse.y = y;
      mouse.on = true;
    },
    startle(px, py) {
      if (detail === 'Still' || !api.bubbles) return;
      const [x, y] = toWorld(px, py);
      for (let i = 0; i < 9; i++) bubble(x + rand(-0.25, 0.25), y + rand(-0.2, 0.2), rand(-0.5, 0.5), rand(0.03, 0.12));
    },
    // For pictures and tests: run the tank on by some seconds and draw once, with its own loop stopped.
    pose(seconds) {
      for (let t = 0; t < seconds; t += 1 / 60) step(1 / 60);
      look();
      draw('all');
      gl.finish();
    },
    fixed: false,
    calm: false, // true when animations are set to Reduced
  };
  return api;
})();

// What a press of the mouse shows, as the theme has it: bubbles, a ring, sparks or its own picture. They have their own see-through canvas, which is only drawn on while there are any.
window.LoungeFroth = (function () {
  'use strict';
  let el = null,
    x = null,
    list = [],
    raf = 0,
    last = 0,
    stamp = null,
    bubble = null,
    kind = 'bubbles',
    colour = null;
  const rand = (a, b) => a + Math.random() * (b - a);
  function sprite() {
    const c = document.createElement('canvas'),
      r = 128;
    c.width = c.height = r * 2;
    const p = c.getContext('2d');
    let g = p.createRadialGradient(r, r, r * 0.55, r, r, r * 0.97);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.7, 'rgba(190,235,255,.16)');
    g.addColorStop(0.93, 'rgba(235,250,255,.75)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    p.fillStyle = g;
    p.beginPath();
    p.arc(r, r, r * 0.97, 0, 7);
    p.fill();
    p.lineCap = 'round';
    p.strokeStyle = 'rgba(255,255,255,.92)';
    p.lineWidth = r * 0.1;
    p.filter = 'blur(3px)';
    p.beginPath();
    p.arc(r, r, r * 0.72, 3.5, 4.4);
    p.stroke();
    p.strokeStyle = 'rgba(255,255,255,.5)';
    p.lineWidth = r * 0.07;
    p.beginPath();
    p.arc(r, r, r * 0.76, 0.5, 1.15);
    p.stroke();
    return c;
  }
  function frame(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000),
      k = Math.min(1.5, devicePixelRatio || 1),
      W = Math.round(el.clientWidth * k),
      H = Math.round(el.clientHeight * k);
    last = now;
    if (el.width !== W || el.height !== H) {
      el.width = W;
      el.height = H;
    }
    x.clearRect(0, 0, W, H);
    list = list.filter((b) => {
      b.t += dt;
      if (b.t < 0) return true;
      if (b.ring) {
        const go = Math.min(1, b.t / b.end),
          soft = 1 - Math.pow(1 - go, 3);
        x.globalAlpha = (1 - go) * 0.9;
        x.strokeStyle = b.c;
        x.lineWidth = (1 + 3 * (1 - go)) * k;
        x.beginPath();
        x.arc(b.x * k, b.y * k, (4 + b.ring * soft) * k, 0, 7);
        x.stroke();
        return go < 1;
      }
      if (b.spark) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.vx *= Math.exp(-dt * 4);
        b.vy = b.vy * Math.exp(-dt * 4) + 260 * dt;
        x.globalAlpha = Math.min(1, (b.end - b.t) * 5);
        x.strokeStyle = b.c;
        x.lineWidth = b.spark * k;
        x.lineCap = 'round';
        x.beginPath();
        x.moveTo(b.x * k, b.y * k);
        x.lineTo((b.x - b.vx * 0.035) * k, (b.y - b.vy * 0.035) * k);
        x.stroke();
        return b.t < b.end;
      }
      b.vy += (b.top - b.vy) * Math.min(1, dt * 3);
      b.y -= b.vy * dt;
      b.x += (b.vx + Math.sin(b.t * b.f + b.s) * b.r * 1.4) * dt;
      b.vx *= Math.exp(-dt * 2);
      const w = 1 + Math.sin(b.t * 11 + b.s) * 0.07,
        a = Math.min(1, b.t * 8) * Math.max(0, Math.min(1, (b.end - b.t) * 4));
      x.globalAlpha = a * b.a;
      x.drawImage(stamp, (b.x - b.r * w) * k, (b.y - b.r / w) * k, b.r * 2 * w * k, ((b.r * 2) / w) * k);
      return b.t < b.end && b.y > -b.r * 2;
    });
    x.globalAlpha = 1;
    if (list.length) raf = requestAnimationFrame(frame);
    else x.clearRect(0, 0, W, H);
  }
  const go = () => {
    if (!raf && list.length) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  };
  return {
    mount(canvas) {
      el = canvas;
      x = el.getContext('2d');
      bubble = bubble || sprite();
      if (!stamp) stamp = bubble;
    },
    // click: which of them. picture: the theme's own, which floats up the way bubbles do.
    look({ click, picture, colour: c }) {
      kind = click;
      colour = c;
      stamp = bubble;
      if (!picture) return;
      const img = new Image();
      img.onload = () => {
        const s = document.createElement('canvas');
        s.width = s.height = 128;
        const fit = Math.min(128 / (img.naturalWidth || 128), 128 / (img.naturalHeight || 128)),
          w = (img.naturalWidth || 128) * fit,
          tall = (img.naturalHeight || 128) * fit;
        s.getContext('2d').drawImage(img, (128 - w) / 2, (128 - tall) / 2, w, tall);
        stamp = s;
        kind = 'bubbles';
      };
      img.src = picture;
    },
    clear() {
      list = [];
    },
    // accent: the colour of the part of the library that is showing.
    pop(px, py, accent = '#fff', n = 9) {
      if (!el || kind === 'none') return;
      const c = colour || accent;
      if (kind === 'ring') {
        list.push({ ring: 26, x: px, y: py, c, t: 0, end: 0.45 }, { ring: 44, x: px, y: py, c: '#fff', t: -0.07, end: 0.5 });
        go();
        return;
      }
      if (kind === 'sparks') {
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * 6.283 + rand(-0.2, 0.2),
            v = rand(150, 420);
          list.push({
            spark: rand(1.5, 3),
            x: px,
            y: py,
            vx: Math.cos(a) * v,
            vy: Math.sin(a) * v,
            c: i % 3 ? c : '#fff',
            t: 0,
            end: rand(0.3, 0.6),
          });
        }
        go();
        return;
      }
      for (let i = 0; i < n; i++) {
        const a = rand(0, 6.3),
          v = rand(20, 170);
        list.push({
          x: px,
          y: py,
          r: rand(2.5, 11),
          vx: Math.cos(a) * v,
          vy: -Math.sin(a) * v * 0.6,
          top: rand(120, 300),
          f: rand(4, 9),
          s: rand(0, 7),
          t: 0,
          end: rand(0.7, 1.5),
          a: 0.95,
        });
      }
      go();
    },
  };
})();
