/**
 * PULSE stage — 全作品が共有する描画エンジン（WebGL2）。
 *
 * 作品（pieces/{name}.js）は PULSE.piece(name, def) で自分を登録するだけ。
 * 発光・にじみ・残像・粒子・質感・指の追跡・設定パネルの値は、すべてここが受け持つ。
 * 書き方は docs/piece-api.md。
 *
 * 座標はどの層でも「CSS ピクセル・左上が原点・y は下向き」。
 */
(function () {
  'use strict';
  var PULSE = window.PULSE = window.PULSE || {};
  var defs = {}, waiters = {};

  PULSE.piece = function (name, def) {
    defs[name] = def;
    if (waiters[name]) { waiters[name].forEach(function (f) { f(def); }); delete waiters[name]; }
  };
  PULSE.defs = defs;
  /** 作品の定義を読み込む（まだなら <script> を足す） */
  PULSE.loadPiece = function (name, cb) {
    if (defs[name]) { cb(defs[name]); return; }
    if (waiters[name]) { waiters[name].push(cb); return; }
    waiters[name] = [cb];
    var s = document.createElement('script');
    s.src = (PULSE.base || '') + 'pieces/' + name + '.js?v=' + (PULSE.ver || '1');
    s.onerror = function () { var w = waiters[name] || []; delete waiters[name]; w.forEach(function (f) { f(null); }); };
    document.head.appendChild(s);
  };

  /* ------------------------------------------------------------------ 色 */
  function hexToLin(hex) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return [Math.pow(((n >> 16) & 255) / 255, 2.2), Math.pow(((n >> 8) & 255) / 255, 2.2), Math.pow((n & 255) / 255, 2.2)];
  }
  function hexToRgb(hex) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  /* ------------------------------------------------------------ シェーダー */
  var VS_FULL = '#version 300 es\nvoid main(){vec2 q=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(q*2.-1.,0.,1.);}';

  /* 作品のシェーダーの前に付く共通部分 */
  var LIB = [
    '#version 300 es',
    'precision highp float;',
    'precision highp sampler2D;',
    'uniform vec2 uRes;',      // 画面の大きさ（CSS px）
    'uniform vec2 uFB;',       // いま描いている面の大きさ（画素）
    'uniform vec2 uPx;',       // 1 / uFB
    'uniform float uT;',       // 秒
    'uniform float uDT;',
    'uniform int uF;',         // フレーム番号
    'uniform vec4 uPtr;',      // 指: x, y（CSS px）, 押している 0/1, 余韻 0..1
    'uniform vec4 uPtrs[5];',  // 指 5 本まで: x, y, 押している 0/1, 押してからの秒
    'uniform vec2 uPv;',       // 指の速さ（CSS px/秒）
    'uniform vec3 uHov;',      // マウスが載っている場所: x, y, 載っている 0/1
    'uniform vec3 uPal[8];',   // 作品の色（リニア）
    'uniform int uPalN;',
    'uniform float uK[8];',    // 設定パネルの値（ctl の順）
    'uniform sampler2D uSelf;',// sims の中で: 1 つ前の自分
    'uniform sampler2D uInk;', // 2D キャンバスの絵
    'out vec4 O;',
    'const float PI=3.14159265359, TAU=6.28318530718;',
    'float sat(float x){return clamp(x,0.,1.);}',
    'mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}',
    'float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}',
    /* 画面の中心を原点に、短い辺が -1..1 になる座標 */
    'vec2 P(vec2 q){return (q-.5*uRes)/min(uRes.x,uRes.y)*2.;}',
    'float PS(float d){return d/min(uRes.x,uRes.y)*2.;}',
    'float h11(float n){return fract(sin(n*127.1)*43758.5453);}',
    'float h21(vec2 q){vec3 a=fract(vec3(q.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}',
    'vec2 h22(vec2 q){vec3 a=fract(vec3(q.xyx)*vec3(.1031,.1030,.0973));a+=dot(a,a.yzx+33.33);return fract((a.xx+a.yz)*a.zy);}',
    'vec3 h33(vec3 q){q=fract(q*vec3(.1031,.1030,.0973));q+=dot(q,q.yxz+33.33);return fract((q.xxy+q.yxx)*q.zyx);}',
    'float n2(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}',
    'float n3(vec3 q){vec3 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);float n=i.x+i.y*57.+i.z*113.;',
    ' return mix(mix(mix(h11(n),h11(n+1.),f.x),mix(h11(n+57.),h11(n+58.),f.x),f.y),mix(mix(h11(n+113.),h11(n+114.),f.x),mix(h11(n+170.),h11(n+171.),f.x),f.y),f.z);}',
    'float fbm2(vec2 q){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n2(q);q=rot(.5)*q*2.03+7.1;a*=.5;}return s;}',
    'float fbm3(vec3 q){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n3(q);q=q*2.03+vec3(7.1,3.3,5.7);a*=.5;}return s;}',
    /* シンプレックスノイズ（-1..1） */
    'float sn2(vec2 v){const vec4 C=vec4(.211324865405187,.366025403784439,-.577350269189626,.024390243902439);',
    ' vec2 i=floor(v+dot(v,C.yy)),x0=v-i+dot(i,C.xx);vec2 i1=(x0.x>x0.y)?vec2(1,0):vec2(0,1);vec4 x12=x0.xyxy+C.xxzz;x12.xy-=i1;',
    ' vec3 p=vec3(h21(i),h21(i+i1),h21(i+1.))*TAU;vec3 m=max(.5-vec3(dot(x0,x0),dot(x12.xy,x12.xy),dot(x12.zw,x12.zw)),0.);m=m*m;m=m*m;',
    ' vec3 g=vec3(dot(vec2(cos(p.x),sin(p.x)),x0),dot(vec2(cos(p.y),sin(p.y)),x12.xy),dot(vec2(cos(p.z),sin(p.z)),x12.zw));return 70.*dot(m,g);}',
    /* ボロノイ: x=いちばん近い点までの距離, y=境目までの距離, z=その点の乱数 */
    'vec3 voro(vec2 q){vec2 n=floor(q),f=fract(q);vec2 mg,mr;float md=8.;float id=0.;',
    ' for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(i,j);vec2 o=h22(n+g);vec2 r=g+o-f;float d=dot(r,r);if(d<md){md=d;mr=r;mg=g;id=h21(n+g);}}',
    ' float e=8.;for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){vec2 g=mg+vec2(i,j);vec2 o=h22(n+g);vec2 r=g+o-f;if(dot(mr-r,mr-r)>1e-5)e=min(e,dot(.5*(mr+r),normalize(r-mr)));}',
    ' return vec3(sqrt(md),e,id);}',
    /* 色の帯: t=0..1 を作品の色 0 → N-1 へなめらかに */
    'vec3 ramp(float t){t=sat(t)*float(uPalN-1);int i=int(floor(t));int j=min(i+1,uPalN-1);return mix(uPal[i],uPal[j],smoothstep(0.,1.,fract(t)));}',
    ''
  ].join('\n');

  var MAIN = '\nvoid main(){vec2 X=gl_FragCoord.xy*(uRes/uFB);O=pix(X,X/uRes,P(X));}\n';

  var FS_BG = LIB + [
    'uniform float uBgMode;',
    'void main(){vec2 uv=gl_FragCoord.xy/uFB;vec2 p=P(gl_FragCoord.xy*(uRes/uFB));',
    ' vec3 c=uPal[0];',
    ' if(uBgMode>.5){float g=smoothstep(-.1,1.1,uv.y+.12*(fbm2(p*1.3+uT*.02)-.5));c=mix(uPal[0],uPal[1],g*.85);',
    '  c+=uPal[1]*.35*exp(-dot(p,p)*.9);}',
    ' O=vec4(c,1.);}'
  ].join('\n');

  var FS_INK = [
    '#version 300 es', 'precision highp float;',
    'uniform sampler2D uTex;uniform vec2 uFB;uniform float uEmit;out vec4 O;',
    'void main(){vec4 t=texture(uTex,gl_FragCoord.xy/uFB);if(t.a<=0.){O=vec4(0.);return;}',
    ' vec3 c=pow(t.rgb/t.a,vec3(2.2));float m=max(c.r,max(c.g,c.b));c*=1.+uEmit*smoothstep(.35,1.,m);O=vec4(c*t.a,t.a);}'
  ].join('\n');

  var FS_COPY = [
    '#version 300 es', 'precision highp float;',
    'uniform sampler2D uTex;uniform vec2 uFB;out vec4 O;',
    'void main(){O=texture(uTex,gl_FragCoord.xy/uFB);}'
  ].join('\n');

  var VS_BATCH = [
    '#version 300 es',
    'layout(location=0) in vec2 aQ;layout(location=1) in vec4 aSeg;layout(location=2) in vec4 aRS;layout(location=3) in vec3 aCol;',
    'uniform vec2 uRes;out vec2 vL;out float vLen;out vec4 vRS;out vec3 vCol;',
    'void main(){vec2 a=aSeg.xy,b=aSeg.zw,d=b-a;float len=length(d);vec2 dir=len>1e-4?d/len:vec2(1.,0.);vec2 nor=vec2(-dir.y,dir.x);',
    ' float ext=aRS.x*mix(1.,2.7,aRS.y)+1.5;float u=aQ.x*.5+.5;',
    ' vec2 pos=mix(a,b,u)+dir*aQ.x*ext+nor*aQ.y*ext;vL=vec2(u*len+aQ.x*ext,aQ.y*ext);vLen=len;vRS=aRS;vCol=aCol;',
    ' gl_Position=vec4(pos/uRes*2.-1.,0.,1.);}'
  ].join('\n');
  var FS_BATCH = [
    '#version 300 es', 'precision highp float;',
    'in vec2 vL;in float vLen;in vec4 vRS;in vec3 vCol;uniform float uScale;out vec4 O;',
    'void main(){float dx=vL.x-clamp(vL.x,0.,vLen);bool butt=vRS.w>1.5;float d=butt?abs(vL.y):length(vec2(dx,vL.y));float r=max(vRS.x,.01);',
    ' float crisp=clamp((r-d)*uScale+.5,0.,1.);float q=d/r;float soft=exp(-q*q*1.15);',
    ' float i=mix(crisp,soft,vRS.y)*vRS.z;',
    ' if(butt)i*=clamp(vL.x*uScale+.5,0.,1.)*clamp((vLen-vL.x)*uScale+.5,0.,1.);',   // 端を切り落とす。つないだ線の継ぎ目が二重に光らない
    ' O=(vRS.w>.5&&!butt)?vec4(vCol*i,i):vec4(vCol*i,0.);}'
  ].join('\n');

  /* にじみ（ブルーム）: 明るいところだけを抜いて、半分ずつ縮めて、戻しながら足す */
  var FS_DOWN = [
    '#version 300 es', 'precision highp float;',
    'uniform sampler2D uTex;uniform vec2 uFB;uniform vec2 uSrcPx;uniform float uThr;out vec4 O;',
    'vec3 S(vec2 o,vec2 uv){return min(max(texture(uTex,uv+o*uSrcPx).rgb,0.),64.);}',   // 作品が NaN や桁外れの値を 1 画素でも出すと、縮めるたびに広がって黒い四角になる。ここで丸める
    'void main(){vec2 uv=gl_FragCoord.xy/uFB;',
    ' vec3 a=S(vec2(-2,-2),uv),b=S(vec2(0,-2),uv),c=S(vec2(2,-2),uv),d=S(vec2(-2,0),uv),e=S(vec2(0,0),uv),f=S(vec2(2,0),uv),',
    '  g=S(vec2(-2,2),uv),h=S(vec2(0,2),uv),i=S(vec2(2,2),uv),j=S(vec2(-1,-1),uv),k=S(vec2(1,-1),uv),l=S(vec2(-1,1),uv),m=S(vec2(1,1),uv);',
    ' vec3 s=e*.125+(a+c+g+i)*.03125+(b+d+f+h)*.0625+(j+k+l+m)*.125;',
    ' if(uThr>=0.){float br=max(s.r,max(s.g,s.b));float kn=uThr*.6+1e-4;float rq=clamp(br-uThr+kn,0.,2.*kn);rq=rq*rq/(4.*kn);s*=max(rq,br-uThr)/max(br,1e-4);}',
    ' O=vec4(s,1.);}'
  ].join('\n');
  var FS_UP = [
    '#version 300 es', 'precision highp float;',
    'uniform sampler2D uTex;uniform vec2 uFB;uniform vec2 uSrcPx;out vec4 O;',
    'void main(){vec2 uv=gl_FragCoord.xy/uFB;vec4 d=uSrcPx.xyxy*vec4(1,1,-1,0);',
    ' vec3 s=texture(uTex,uv-d.xy).rgb+texture(uTex,uv-d.wy).rgb*2.+texture(uTex,uv-d.zy).rgb+texture(uTex,uv+d.zw).rgb*2.+texture(uTex,uv).rgb*4.',
    '  +texture(uTex,uv+d.xw).rgb*2.+texture(uTex,uv+d.zy).rgb+texture(uTex,uv+d.wy).rgb*2.+texture(uTex,uv+d.xy).rgb;O=vec4(s/16.,1.);}'
  ].join('\n');
  var FS_FINAL = [
    '#version 300 es', 'precision highp float;',
    'uniform sampler2D uScene,uBloom;uniform vec2 uFB;uniform float uBloomK,uGrain,uVig,uFade,uT,uAb;out vec4 O;',
    'float h(vec2 q){vec3 a=fract(vec3(q.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}',
    'vec3 sh(vec3 c){const float k=.72;vec3 x=max(c-k,0.)/(1.-k);return mix(c,k+(1.-k)*(1.-exp(-x)),step(k,c));}',
    'void main(){vec2 uv=vec2(gl_FragCoord.x,uFB.y-gl_FragCoord.y)/uFB;vec2 q=uv-.5;',
    ' vec3 c;if(uAb>0.){vec2 o=q*dot(q,q)*uAb;c=vec3(texture(uScene,uv+o).r,texture(uScene,uv).g,texture(uScene,uv-o).b);}else c=texture(uScene,uv).rgb;',
    ' vec3 b=texture(uBloom,uv).rgb;c+=b*uBloomK;',
    ' float L=dot(c,vec3(.2126,.7152,.0722));c+=max(L-1.,0.)*.18;',   // とても明るいところは白へ寄せる
    ' c=sh(c);c=pow(max(c,0.),vec3(1./2.2));',
    ' c*=1.-uVig*smoothstep(.35,1.05,length(q*vec2(1.,uFB.y/uFB.x*1.+.35))*1.25);',
    ' float n=h(gl_FragCoord.xy+fract(uT)*vec2(113.,71.))-.5;c+=n*uGrain*(1.-.5*L)+n/255.;',
    ' O=vec4(c*uFade,1.);}'
  ].join('\n');

  /* --------------------------------------------------------------- 本体 */
  function Stage(canvas) {
    var self = this;
    this.canvas = canvas;
    var gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    this.ok = !!gl;
    if (!gl) return;
    this.f32 = !!gl.getExtension('EXT_color_buffer_float');
    this.hdr = this.f32 || !!gl.getExtension('EXT_color_buffer_half_float');
    this.flin = !!gl.getExtension('OES_texture_float_linear');
    this.name = null; this.def = null; this.inst = null;
    this.fade = 0; this.fadeTo = 1;
    this.scale = 1; this.maxScale = 1; this.slow = 0; this.fast = 0;
    this.W = 0; this.H = 0;
    this.ptrs = []; this.primary = { x: -9999, y: -9999, down: 0, e: 0, vx: 0, vy: 0 };
    this.hov = { x: -9999, y: -9999, on: 0 };
    this.onPointer = null;    // 殻（shell）が音に使う
    this.running = false; this.raf = 0; this.last = 0;
    this.errors = [];
    this.fixed = /[?&]shot=1/.test(location.search);   // 撮影のときは画質を動かさない

    this.progs = {};
    this.progs.bg = this.program(VS_FULL, FS_BG, 'bg');
    this.progs.ink = this.program(VS_FULL, FS_INK, 'ink');
    this.progs.copy = this.program(VS_FULL, FS_COPY, 'copy');
    this.progs.batch = this.program(VS_BATCH, FS_BATCH, 'batch');
    this.progs.down = this.program(VS_FULL, FS_DOWN, 'down');
    this.progs.up = this.program(VS_FULL, FS_UP, 'up');
    this.progs.fin = this.program(VS_FULL, FS_FINAL, 'final');

    this.vaoFull = gl.createVertexArray();
    this.batch = new Batch(this);
    this.top = new Batch(this);       // 残像のかからない、いちばん上の層（S.top）
    this.ink = null; this.inkTex = null;

    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); self.stop(); });
    canvas.addEventListener('webglcontextrestored', function () { location.reload(); });

    this.bindPointers();
    var rt = 0;
    window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { self.resize(); }, 180); });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) self.stop(); else if (self.inst) self.start();
    });
  }

  Stage.prototype.err = function (msg) {
    this.errors.push(msg);
    if (window.console) console.error('[PULSE] ' + msg);
  };

  Stage.prototype.shader = function (type, src, label) {
    var gl = this.gl, s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      var log = gl.getShaderInfoLog(s) || '';
      var m = /ERROR: \d+:(\d+)/.exec(log), ln = m ? +m[1] : 0, lines = src.split('\n');
      var ctx = ln ? lines.slice(Math.max(0, ln - 3), ln + 2).map(function (l, i) { return (Math.max(1, ln - 2) + i) + ': ' + l; }).join('\n') : '';
      this.err('shader(' + label + ') ' + log + '\n' + ctx);
      gl.deleteShader(s); return null;
    }
    return s;
  };

  Stage.prototype.program = function (vs, fs, label) {
    var gl = this.gl, a = this.shader(gl.VERTEX_SHADER, vs, label + ':vs'), b = this.shader(gl.FRAGMENT_SHADER, fs, label);
    if (!a || !b) return null;
    var p = gl.createProgram();
    gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
    gl.deleteShader(a); gl.deleteShader(b);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { this.err('link(' + label + ') ' + gl.getProgramInfoLog(p)); return null; }
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) {
      var info = gl.getActiveUniform(p, i), nm = info.name.replace(/\[0\]$/, '');
      u[nm] = { loc: gl.getUniformLocation(p, info.name), type: info.type, size: info.size };
    }
    return { p: p, u: u };
  };

  /** 型を見て uniform を入れる */
  Stage.prototype.set = function (prog, name, v) {
    var gl = this.gl, u = prog.u[name];
    if (!u || v == null) return;
    switch (u.type) {
      case gl.FLOAT: if (typeof v === 'number') gl.uniform1f(u.loc, v); else gl.uniform1fv(u.loc, v); break;
      case gl.INT: case gl.BOOL: case gl.SAMPLER_2D: gl.uniform1i(u.loc, v); break;
      case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, v); break;
      case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, v); break;
      case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, v); break;
      case gl.FLOAT_MAT2: gl.uniformMatrix2fv(u.loc, false, v); break;
      case gl.FLOAT_MAT3: gl.uniformMatrix3fv(u.loc, false, v); break;
    }
  };

  var FMT = {
    rgba8: function (gl) { return [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE]; },
    r8: function (gl) { return [gl.R8, gl.RED, gl.UNSIGNED_BYTE]; },
    rgba16f: function (gl) { return [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT]; },
    rgba32f: function (gl) { return [gl.RGBA32F, gl.RGBA, gl.FLOAT]; },
    r32f: function (gl) { return [gl.R32F, gl.RED, gl.FLOAT]; }
  };

  Stage.prototype.texture = function (w, h, fmt, linear, repeat, data) {
    var gl = this.gl, t = gl.createTexture(), f = FMT[fmt](gl);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, f[0], w, h, 0, f[1], f[2], data || null);
    if (/32f$/.test(fmt) && !this.flin) linear = false;
    var fl = linear ? gl.LINEAR : gl.NEAREST, wr = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, fl);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, fl);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wr);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wr);
    return { tex: t, w: w, h: h, fmt: fmt, f: f };
  };

  Stage.prototype.target = function (w, h, fmt, linear, repeat) {
    var gl = this.gl;
    if (!this.hdr && /f$/.test(fmt)) fmt = 'rgba8';
    else if (!this.f32 && /32f$/.test(fmt)) fmt = 'rgba16f';
    var t = this.texture(w, h, fmt, linear, repeat);
    t.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return t;
  };
  Stage.prototype.freeTarget = function (t) {
    if (!t) return;
    var gl = this.gl;
    if (t.fbo) gl.deleteFramebuffer(t.fbo);
    gl.deleteTexture(t.tex);
  };

  Stage.prototype.use = function (prog, target) {
    var gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
    var w = target ? target.w : this.canvas.width, h = target ? target.h : this.canvas.height;
    gl.viewport(0, 0, w, h);
    gl.useProgram(prog.p);
    if (prog.u.uFB) gl.uniform2f(prog.u.uFB.loc, w, h);
    if (prog.u.uPx) gl.uniform2f(prog.u.uPx.loc, 1 / w, 1 / h);
    this.unit = 0;
  };
  Stage.prototype.bindTex = function (prog, name, tex) {
    var gl = this.gl, u = prog.u[name];
    if (!u || !tex) return;
    gl.activeTexture(gl.TEXTURE0 + this.unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(u.loc, this.unit);
    this.unit++;
  };
  Stage.prototype.full = function () {
    var gl = this.gl;
    gl.bindVertexArray(this.vaoFull);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  /* ------------------------------------------------------- 大きさと画質 */
  Stage.prototype.measure = function () {
    var W = this.canvas.clientWidth || window.innerWidth, H = this.canvas.clientHeight || window.innerHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var cap = Math.sqrt(2600000 / (W * H * dpr * dpr));
    this.W = W; this.H = H; this.dpr = dpr;
    this.maxScale = dpr * Math.min(1, cap);
    if (this.scale > this.maxScale || !this.sized) this.scale = this.maxScale;
    this.sized = true;
  };

  Stage.prototype.allocScene = function () {
    var gl = this.gl, self = this;
    var w = Math.max(2, Math.round(this.W * this.scale)), h = Math.max(2, Math.round(this.H * this.scale));
    this.canvas.width = w; this.canvas.height = h;
    this.freeTarget(this.scene); this.freeTarget(this.trail);
    (this.mips || []).forEach(function (m) { self.freeTarget(m); });
    this.scene = this.target(w, h, 'rgba16f', true);
    this.trail = (this.def && this.look.trail > 0) ? this.target(w, h, 'rgba16f', true) : null;
    this.mips = [];
    var mw = w, mh = h;
    for (var i = 0; i < 6; i++) {
      mw = Math.max(2, mw >> 1); mh = Math.max(2, mh >> 1);
      this.mips.push(this.target(mw, mh, 'rgba16f', true));
      if (mw <= 8 || mh <= 8) break;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  Stage.prototype.resize = function () {
    if (!this.ok) return;
    var w0 = this.W, h0 = this.H;
    var W = this.canvas.clientWidth || window.innerWidth, H = this.canvas.clientHeight || window.innerHeight;
    /* スマホでアドレスバーが出入りしただけなら、作り直さない */
    if (this.def && W === w0 && Math.abs(H - h0) < 140) return;
    this.measure();
    if (this.def && (w0 !== this.W || h0 !== this.H)) this.mount(this.name, this.def, true);
  };

  /* ------------------------------------------------------------ 指の追跡 */
  Stage.prototype.bindPointers = function () {
    var self = this, cv = this.canvas;
    function find(id) { for (var i = 0; i < self.ptrs.length; i++) if (self.ptrs[i].id === id) return self.ptrs[i]; return null; }
    function xy(e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    /* 見えない指: まだ誰も触っていないとき、枠（shell）が代わりになぞって見せる。音は鳴らさない */
    this.ghost = function (kind, x, y) {
      var p = find('ghost'), pr = self.primary;
      if (kind === 'down') {
        if (p || self.ptrs.length || !self.inst) return;
        p = { id: 'ghost', x: x, y: y, px: x, py: y, dx: 0, dy: 0, vx: 0, vy: 0, x0: x, y0: y, t0: self.t || 0, tm: performance.now(), down: true };
        self.ptrs.push(p); pr.x = x; pr.y = y; pr.down = 1; pr.vx = 0; pr.vy = 0;
        self.call('down', p);
      } else if (p && kind === 'move') {
        var now = performance.now(), dt = Math.max(1, now - p.tm) / 1000;
        p.px = p.x; p.py = p.y; p.dx = x - p.x; p.dy = y - p.y; p.x = x; p.y = y; p.tm = now;
        p.vx += (p.dx / dt - p.vx) * 0.5; p.vy += (p.dy / dt - p.vy) * 0.5;
        pr.x = x; pr.y = y; pr.vx = p.vx; pr.vy = p.vy;
        self.call('drag', p);
      } else if (p && kind === 'up') {
        p.down = false; self.ptrs.splice(self.ptrs.indexOf(p), 1);
        if (!self.ptrs.length) pr.down = 0;
        self.call('up', p);
      }
    };
    cv.addEventListener('pointerdown', function (e) {
      if (e.button > 0) return;
      self.ghost('up');
      var q = xy(e);
      if (self.ptrs.length >= 5 || find(e.pointerId)) return;
      var p = { id: e.pointerId, x: q[0], y: q[1], px: q[0], py: q[1], dx: 0, dy: 0, vx: 0, vy: 0, x0: q[0], y0: q[1], t0: self.t || 0, tm: performance.now(), down: true };
      self.ptrs.push(p);
      try { cv.setPointerCapture(e.pointerId); } catch (er) {}
      var pr = self.primary; pr.x = p.x; pr.y = p.y; pr.down = 1; pr.vx = 0; pr.vy = 0;
      self.call('down', p);
      if (self.onPointer) self.onPointer('down', p, self);
    });
    cv.addEventListener('pointermove', function (e) {
      var q = xy(e), p = find(e.pointerId);
      if (!p) {
        if (e.pointerType === 'mouse') { self.hov.x = q[0]; self.hov.y = q[1]; self.hov.on = 1; self.call('hover', self.hov); }
        return;
      }
      var now = performance.now(), dt = Math.max(1, now - p.tm) / 1000;
      p.px = p.x; p.py = p.y; p.dx = q[0] - p.x; p.dy = q[1] - p.y; p.x = q[0]; p.y = q[1]; p.tm = now;
      p.vx += (p.dx / dt - p.vx) * 0.5; p.vy += (p.dy / dt - p.vy) * 0.5;
      if (self.ptrs[0] === p) { var pr = self.primary; pr.x = p.x; pr.y = p.y; pr.vx = p.vx; pr.vy = p.vy; }
      if (e.pointerType === 'mouse') { self.hov.x = q[0]; self.hov.y = q[1]; self.hov.on = 1; }
      self.call('drag', p);
      if (self.onPointer) self.onPointer('drag', p, self);
    });
    function end(e) {
      var p = find(e.pointerId);
      if (!p) return;
      p.down = false;
      self.ptrs.splice(self.ptrs.indexOf(p), 1);
      if (!self.ptrs.length) self.primary.down = 0;
      self.call('up', p);
      if (self.onPointer) self.onPointer('up', p, self);
    }
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') self.hov.on = 0; });
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  };

  Stage.prototype.call = function (fn, a, b) {
    var inst = this.inst;
    if (!inst || typeof inst[fn] !== 'function') return;
    try { return inst[fn](a, b); } catch (e) { this.err(this.name + '.' + fn + ': ' + (e && e.stack || e)); }
  };

  /* ---------------------------------------------------------- 作品を載せる */
  Stage.prototype.unmount = function () {
    var gl = this.gl, self = this;
    this.call('end');
    this.inst = null;
    if (this.pp) {
      if (this.pp.frag) gl.deleteProgram(this.pp.frag.p);
      this.pp.sims.forEach(function (s) { if (s.prog) gl.deleteProgram(s.prog.p); self.freeTarget(s.a); self.freeTarget(s.b); });
      for (var k in this.pp.tex) gl.deleteTexture(this.pp.tex[k].tex);
    }
    this.pp = null;
  };

  Stage.prototype.mount = function (name, def, keepFade) {
    if (!this.ok) return false;
    var gl = this.gl, self = this;
    this.unmount();
    this.name = name; this.def = def;
    this.errors = [];
    this.measure();
    var look = this.look = { bloom: 0.7, thr: 0.62, grain: 0.035, vig: 0.28, emit: 0, trail: 0, ab: 0 };
    for (var k in (def.look || {})) look[k] = def.look[k];
    this.allocScene();

    var hex = def.pal || ['#06080f', '#101c30', '#7fb6e6', '#ffffff'];
    this.palLin = new Float32Array(24);
    var pal = [], rgb = [];
    hex.slice(0, 8).forEach(function (h, i) { var c = hexToLin(h); pal.push(c); rgb.push(hexToRgb(h)); self.palLin.set(c, i * 3); });
    this.palN = pal.length;

    /* 設定パネルの値 */
    var K = {}, ctl = def.ctl || [];
    ctl.forEach(function (c) { K[c.k] = c.opts ? (c.v || 0) : c.act ? 0 : (c.v == null ? 0.5 : c.v); });
    if (this.preset) { for (var pk in this.preset) if (pk in K) K[pk] = this.preset[pk]; this.preset = null; }

    var pp = this.pp = { frag: null, sims: [], tex: {} };
    if (def.frag) pp.frag = this.program(VS_FULL, LIB + this.samplers(def) + def.frag + MAIN, name + ':frag');
    (def.sims || []).forEach(function (sd) {
      var w, h;
      if (sd.size) { w = sd.size[0]; h = sd.size[1]; }
      else { var sc = sd.scale || 0.5; w = Math.max(4, Math.round(self.W * sc)); h = Math.max(4, Math.round(self.H * sc)); }
      var cap = sd.max || 640;
      if (Math.max(w, h) > cap) { var r = cap / Math.max(w, h); w = Math.round(w * r); h = Math.round(h * r); }
      var fmt = sd.fmt || 'rgba16f', lin = sd.filter !== 'nearest', rep = sd.wrap === 'repeat';
      var s = { d: sd, w: w, h: h, a: self.target(w, h, fmt, lin, rep), b: self.target(w, h, fmt, lin, rep),
        prog: self.program(VS_FULL, LIB + self.samplers(def) + sd.frag + MAIN, name + ':sim:' + sd.name), first: true };
      pp.sims.push(s);
    });

    /* 2D キャンバス（def.ink が true のときだけ作る） */
    if (def.ink) {
      var is = Math.min(this.dpr, Math.sqrt(2400000 / (this.W * this.H)));
      if (!this.ink) { this.ink = document.createElement('canvas'); this.inkCtx = this.ink.getContext('2d'); }
      this.ink.width = Math.round(this.W * is); this.ink.height = Math.round(this.H * is);
      this.inkCtx.setTransform(this.ink.width / this.W, 0, 0, this.ink.height / this.H, 0, 0);
      this.inkScale = is;
      if (this.inkTex) gl.deleteTexture(this.inkTex.tex);
      this.inkTex = this.texture(this.ink.width, this.ink.height, 'rgba8', true, false);
    }

    var S = this.S = {
      W: this.W, H: this.H, t: 0, f: 0, dpr: this.dpr,
      pal: pal, hex: hex, k: K, look: look,
      c: def.ink ? this.inkCtx : null, g: this.batch, top: this.top,
      float: this.hdr, flin: this.flin,   // 小数の面に描けるか / 小数のテクスチャをなめらかに読めるか
      ptr: this.ptrs, p: this.primary, hov: this.hov,
      /** 作品の色 i を、2D キャンバス用の文字列にする */
      col: function (i, a) { var c = rgb[i] || rgb[0]; return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + (a == null ? 1 : a) + ')'; },
      /** 色 i と j を混ぜた文字列 */
      mixc: function (i, j, t, a) {
        var x = rgb[i], y = rgb[j];
        return 'rgba(' + Math.round(x[0] + (y[0] - x[0]) * t) + ',' + Math.round(x[1] + (y[1] - x[1]) * t) + ',' + Math.round(x[2] + (y[2] - x[2]) * t) + ',' + (a == null ? 1 : a) + ')';
      },
      /** 色 i と j を混ぜた [r,g,b]（リニア。S.g に渡す用） */
      mix: function (i, j, t) { var x = pal[i], y = pal[j]; return [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]; },
      /** データをテクスチャにして、シェーダーから u_{name} で読めるようにする */
      tex: function (nm, w, h, data, o) { return self.dataTex(nm, w, h, data, o || {}); },
      /** 作品の中で起きた出来事を音にする（x,y は CSS px、vel は 0..1） */
      ping: function (x, y, vel) { if (PULSE.music && !self.fixed) PULSE.music.ping(x / self.W, y / self.H, vel == null ? 0.5 : vel); },
      /** sim の中身をまっさらに戻す */
      resetSim: function (nm) { pp.sims.forEach(function (s) { if (!nm || s.d.name === nm) s.first = true; }); },
      rand: function (a, b) { return a + Math.random() * (b - a); }
    };
    this.t = 0; this.f = 0;
    this.batch.reset(); this.top.reset();
    try { this.inst = def.make ? (def.make(S) || {}) : {}; }
    catch (e) { this.err(name + '.make: ' + (e && e.stack || e)); this.inst = {}; }
    if (!keepFade) { this.fade = 0; this.fadeTo = 1; }
    this.slow = this.fast = 0;
    this.start();
    return true;
  };

  /* sims と tex の名前から sampler 宣言を作る */
  Stage.prototype.samplers = function (def) {
    var s = '';
    (def.sims || []).forEach(function (sd) { s += 'uniform sampler2D u_' + sd.name + ';\n'; });
    (def.tex || []).forEach(function (n) { s += 'uniform sampler2D u_' + n + ';\n'; });
    return s;
  };

  Stage.prototype.dataTex = function (nm, w, h, data, o) {
    var gl = this.gl, pp = this.pp, t = pp.tex[nm], fmt = o.fmt || (data instanceof Float32Array ? 'r32f' : 'r8');
    if (!t || t.w !== w || t.h !== h || t.fmt !== fmt) {
      if (t) gl.deleteTexture(t.tex);
      var lin = o.linear !== false;
      t = pp.tex[nm] = this.texture(w, h, fmt, lin, !!o.repeat, data);
      return t;
    }
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, t.f[1], t.f[2], data);
    return t;
  };

  /** 設定パネルから値が来た */
  Stage.prototype.setCtl = function (key, v) {
    if (!this.S) return;
    this.S.k[key] = v;
    this.call('set', key, v);
  };

  /* ---------------------------------------------------------------- 回す */
  Stage.prototype.start = function () {
    if (this.running || !this.ok) return;
    var self = this;
    this.running = true; this.last = 0;
    this.raf = requestAnimationFrame(function loop(now) {
      if (!self.running) return;
      self.frame(now);
      self.raf = requestAnimationFrame(loop);
    });
  };
  Stage.prototype.stop = function () { this.running = false; cancelAnimationFrame(this.raf); };

  Stage.prototype.common = function (prog) {
    var gl = this.gl, u = prog.u, pr = this.primary, S = this.S, i;
    if (u.uRes) gl.uniform2f(u.uRes.loc, this.W, this.H);
    if (u.uT) gl.uniform1f(u.uT.loc, this.t);
    if (u.uDT) gl.uniform1f(u.uDT.loc, this.dt);
    if (u.uF) gl.uniform1i(u.uF.loc, this.f);
    if (u.uPtr) gl.uniform4f(u.uPtr.loc, pr.x, pr.y, pr.down, pr.e);
    if (u.uPv) gl.uniform2f(u.uPv.loc, pr.vx, pr.vy);
    if (u.uHov) gl.uniform3f(u.uHov.loc, this.hov.x, this.hov.y, this.hov.on);
    if (u.uPtrs) {
      var a = this._pa || (this._pa = new Float32Array(20));
      for (i = 0; i < 5; i++) {
        var p = this.ptrs[i];
        a[i * 4] = p ? p.x : -9999; a[i * 4 + 1] = p ? p.y : -9999; a[i * 4 + 2] = p ? 1 : 0; a[i * 4 + 3] = p ? this.t - p.t0 : 0;
      }
      gl.uniform4fv(u.uPtrs.loc, a);
    }
    if (u.uPal) gl.uniform3fv(u.uPal.loc, this.palLin);
    if (u.uPalN) gl.uniform1i(u.uPalN.loc, this.palN);
    if (u.uK) {
      var ka = this._ka || (this._ka = new Float32Array(8)), ctl = this.def.ctl || [];
      for (i = 0; i < 8; i++) ka[i] = ctl[i] ? (S.k[ctl[i].k] || 0) : 0;
      gl.uniform1fv(u.uK.loc, ka);
    }
    var pp = this.pp, k;
    for (i = 0; i < pp.sims.length; i++) this.bindTex(prog, 'u_' + pp.sims[i].d.name, pp.sims[i].a.tex);
    for (k in pp.tex) this.bindTex(prog, 'u_' + k, pp.tex[k].tex);
    if (this.inkTex && this.def.ink) this.bindTex(prog, 'uInk', this.inkTex.tex);
    var cu = this.custom;
    if (cu) for (k in cu) this.set(prog, k, cu[k]);
  };

  Stage.prototype.frame = function (now) {
    var gl = this.gl, def = this.def, pp = this.pp, look = this.look, self = this;
    if (!def || !pp) return;
    var raw = this.last ? (now - this.last) / 1000 : 0.016;
    this.last = now;
    var dt = this.dt = Math.max(0, Math.min(0.05, raw));
    this.t += dt; this.f++;
    var S = this.S; S.t = this.t; S.f = this.f; S.dt = dt;

    /* 指の余韻 */
    var pr = this.primary;
    pr.e += ((pr.down ? 1 : 0) - pr.e) * Math.min(1, dt * (pr.down ? 14 : 2.2));
    if (!pr.down) { pr.vx *= Math.pow(0.02, dt); pr.vy *= Math.pow(0.02, dt); }
    for (var i = 0; i < this.ptrs.length; i++) {
      var p = this.ptrs[i];
      if (performance.now() - p.tm > 60) { p.vx *= 0.8; p.vy *= 0.8; p.dx = 0; p.dy = 0; }
    }

    /* 2D キャンバスを消してから、作品の番 */
    if (def.ink && !def.keep) this.inkCtx.clearRect(0, 0, this.W, this.H);
    this.batch.reset(); this.top.reset();
    this.call('frame', dt);
    this.custom = this.call('uniforms') || null;

    gl.disable(gl.BLEND);
    /* sims: 前の自分を読んで、次の自分を書く */
    pp.sims.forEach(function (s) {
      if (!s.prog) return;
      var n = s.first ? 1 : (s.d.steps || 1);
      for (var q = 0; q < n; q++) {
        self.use(s.prog, s.b);
        self.common(s.prog);
        self.bindTex(s.prog, 'uSelf', s.a.tex);
        if (s.prog.u.uInit) gl.uniform1f(s.prog.u.uInit.loc, s.first ? 1 : 0);
        self.full();
        var tmp = s.a; s.a = s.b; s.b = tmp;
        s.first = false;
      }
    });

    /* 場面を組む */
    var sc = this.scene;
    this.use(this.progs.bg, sc);
    this.common(this.progs.bg);
    gl.uniform1f(this.progs.bg.u.uBgMode.loc, def.bg === 'flat' || def.bg === 'none' ? 0 : 1);
    if (def.bg === 'none') { gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); } else this.full();

    /* 2D キャンバスの絵をテクスチャへ（どの層からも uInk で今のフレームの絵が読める） */
    if (def.ink) {
      gl.bindTexture(gl.TEXTURE_2D, this.inkTex.tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.ink);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    var order = (def.order || 'frag ink glow').split(' ');
    for (var o = 0; o < order.length; o++) {
      var L = order[o];
      if (L === 'frag' && pp.frag) {
        this.use(pp.frag, sc); this.common(pp.frag); this.full();
      } else if (L === 'ink' && def.ink && def.ink !== 'data') {
        this.use(this.progs.ink, sc);
        this.bindTex(this.progs.ink, 'uTex', this.inkTex.tex);
        gl.uniform1f(this.progs.ink.u.uEmit.loc, look.emit);
        this.full();
      } else if (L === 'glow') {
        if (this.trail) {
          /* 残像: 前のフレームを少し暗くして、その上に足す */
          gl.bindFramebuffer(gl.FRAMEBUFFER, this.trail.fbo);
          gl.viewport(0, 0, this.trail.w, this.trail.h);
          var dec = Math.pow(look.trail, dt * 60);
          gl.blendColor(dec, dec, dec, dec);
          gl.blendFunc(gl.ZERO, gl.CONSTANT_COLOR);
          gl.useProgram(this.progs.copy.p); this.unit = 0;
          gl.uniform2f(this.progs.copy.u.uFB.loc, this.trail.w, this.trail.h);
          this.bindTex(this.progs.copy, 'uTex', sc.tex);   /* 中身は使わない。面を塗るためだけ */
          this.full();
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          this.batch.draw(this.trail);
          this.use(this.progs.copy, sc);
          this.bindTex(this.progs.copy, 'uTex', this.trail.tex);
          this.full();
        } else this.batch.draw(sc);
      }
    }
    this.top.draw(sc);
    gl.disable(gl.BLEND);

    /* にじみ */
    var mips = this.mips, src = sc, m;
    for (m = 0; m < mips.length; m++) {
      this.use(this.progs.down, mips[m]);
      this.bindTex(this.progs.down, 'uTex', src.tex);
      gl.uniform2f(this.progs.down.u.uSrcPx.loc, 1 / src.w, 1 / src.h);
      gl.uniform1f(this.progs.down.u.uThr.loc, m === 0 ? look.thr : -1);
      this.full();
      src = mips[m];
    }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (m = mips.length - 1; m > 0; m--) {
      this.use(this.progs.up, mips[m - 1]);
      this.bindTex(this.progs.up, 'uTex', mips[m].tex);
      gl.uniform2f(this.progs.up.u.uSrcPx.loc, 1 / mips[m].w, 1 / mips[m].h);
      this.full();
    }
    gl.disable(gl.BLEND);

    /* 画面へ */
    this.fade += (this.fadeTo - this.fade) * Math.min(1, dt * (this.fadeTo > this.fade ? 2.6 : 9));
    var fin = this.progs.fin;
    this.use(fin, null);
    this.bindTex(fin, 'uScene', sc.tex);
    this.bindTex(fin, 'uBloom', mips[0].tex);
    gl.uniform1f(fin.u.uBloomK.loc, look.bloom / Math.max(1, mips.length * 0.42));
    gl.uniform1f(fin.u.uGrain.loc, look.grain);
    gl.uniform1f(fin.u.uVig.loc, look.vig);
    gl.uniform1f(fin.u.uFade.loc, this.fade);
    gl.uniform1f(fin.u.uT.loc, this.t);
    gl.uniform1f(fin.u.uAb.loc, look.ab);
    this.full();

    /* 重いときは解像度を下げ、余裕があれば戻す */
    if (!this.fixed && this.f > 20) {
      if (raw > 0.026) this.slow++; else if (raw < 0.0185) this.fast++;
      if (this.slow > 24) {
        this.slow = this.fast = 0;
        if (this.scale > 0.5) { this.scale = Math.max(0.5, this.scale * 0.82); this.allocScene(); }
      } else if (this.fast > 600) {
        this.slow = this.fast = 0;
        if (this.scale < this.maxScale * 0.99) { this.scale = Math.min(this.maxScale, this.scale * 1.12); this.allocScene(); }
      }
      if (this.f % 120 === 0) this.slow = Math.max(0, this.slow - 6);
    }
    this.fps = this.fps ? this.fps * 0.95 + (1 / Math.max(raw, 0.001)) * 0.05 : 60;
  };

  /* --------------------------------------------- 光る点と線（まとめて描く） */
  var STR = 11;
  function Batch(stage) {
    var gl = stage.gl;
    this.stage = stage; this.cap = 8192; this.n = 0;
    this.data = new Float32Array(this.cap * STR);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    var st = STR * 4;
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, st, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, st, 16); gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 3, gl.FLOAT, false, st, 32); gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);
  }
  Batch.prototype.reset = function () { this.n = 0; };
  Batch.prototype.push = function (x0, y0, x1, y1, r, soft, c, a, mode) {
    if (this.n >= this.cap) {
      if (this.cap >= 262144) return;
      this.cap *= 2;
      var nd = new Float32Array(this.cap * STR); nd.set(this.data); this.data = nd;
      var gl = this.stage.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      gl.bufferData(gl.ARRAY_BUFFER, nd.byteLength, gl.DYNAMIC_DRAW);
    }
    var d = this.data, o = this.n * STR;
    d[o] = x0; d[o + 1] = y0; d[o + 2] = x1; d[o + 3] = y1;
    d[o + 4] = r; d[o + 5] = soft; d[o + 6] = a; d[o + 7] = mode;
    d[o + 8] = c[0]; d[o + 9] = c[1]; d[o + 10] = c[2];
    this.n++;
  };
  /** 光る点（足し算で重なる）。soft: 1=ぼんやり, 0=くっきり */
  Batch.prototype.dot = function (x, y, r, c, a, soft) { this.push(x, y, x, y, r, soft == null ? 1 : soft, c, a == null ? 1 : a, 0); };
  /** 光る線（足し算で重なる）。w は太さ */
  Batch.prototype.line = function (x0, y0, x1, y1, w, c, a, soft) { this.push(x0, y0, x1, y1, w * 0.5, soft || 0, c, a == null ? 1 : a, 0); };
  /** 折れ線の 1 区間（足し算で重なる）。端を丸めないので、つないでも継ぎ目が明るい点にならない */
  Batch.prototype.seg = function (x0, y0, x1, y1, w, c, a, soft) { this.push(x0, y0, x1, y1, w * 0.5, soft || 0, c, a == null ? 1 : a, 2); };
  /** 塗りつぶした円（下を隠す） */
  Batch.prototype.disc = function (x, y, r, c, a) { this.push(x, y, x, y, r, 0, c, a == null ? 1 : a, 1); };
  /** 塗りつぶした線（下を隠す） */
  Batch.prototype.bar = function (x0, y0, x1, y1, w, c, a) { this.push(x0, y0, x1, y1, w * 0.5, 0, c, a == null ? 1 : a, 1); };
  Batch.prototype.draw = function (target) {
    if (!this.n) return;
    var st = this.stage, gl = st.gl, pr = st.progs.batch;
    st.use(pr, target);
    gl.uniform2f(pr.u.uRes.loc, st.W, st.H);
    gl.uniform1f(pr.u.uScale.loc, target.w / st.W);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.n * STR);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n);
    gl.bindVertexArray(null);
  };

  PULSE.Stage = Stage;
})();
