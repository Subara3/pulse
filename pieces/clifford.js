/* CLIFFORD — 1 つの式で点を打ち続け、積もった濃さを薄い布のように描く。
   点を打つのは JS、積もらせて薄れさせるのは GPU（sims）、濃さを光と陰にして指でたぐるのはシェーダー */
PULSE.piece('clifford', {
  pal: ['#0a0306', '#2a0816', '#7a0f2a', '#ee2440', '#ff9a3c', '#fff1d0'],
  look: { bloom: 0.75, thr: 0.72, grain: 0.035, vig: 0.4 },
  music: { mood: 'warm', touch: 'keys' },
  tex: ['dep'],
  ctl: [
    { k: 'drift', label: 'DRIFT', v: 0.4 },
    { k: 'glow', label: 'GLOW', v: 0.5 },
    { k: 'next', label: 'NEXT', act: true }
  ],
  sims: [{
    name: 'acc', scale: 0.5, max: 640, fmt: 'rgba32f',
    frag: `
uniform float uInit;
uniform float uDecay;
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  if (uInit > .5) return vec4(0.);
  vec2 s = texture(uSelf, uv).rg;
  vec2 d = texture(u_dep, uv).rg * 255.;
  return vec4(s * uDecay + d, 0., 1.);
}`
  }],
  frag: `
uniform float uMax;   // いちばん濃い所の目安
uniform float uGam;
float dens(vec2 uv) { return max(log(1. + texture(u_acc, uv).r) / log(1. + uMax) - .13, 0.) / .87; }
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 e = 2. / vec2(textureSize(u_acc, 0));
  /* 指のまわりの布を、指のほうへたぐり寄せる */
  vec2 f = xy - uPtr.xy;
  float pull = exp(-dot(f, f) / 62000.) * uPtr.w;
  uv += f * pull * .55 / uRes;
  vec2 a = texture(u_acc, uv).rg;
  float l = dens(uv);
  float gx = dens(uv + vec2(e.x, 0.)) - dens(uv - vec2(e.x, 0.));
  float gy = dens(uv + vec2(0., e.y)) - dens(uv - vec2(0., e.y));
  /* 点がどの折り目から来たかで、紅と橙に分かれる */
  float w = a.r > .02 ? sat(a.g / (a.r * 3.)) : .5;
  float v = pow(sat(l), uGam);
  vec3 body = mix(uPal[3], uPal[4], smoothstep(.3, .72, w));
  vec3 c = mix(uPal[2] * 1.3, body, smoothstep(.12, .62, v)) * v * 1.15;
  c = mix(c, uPal[5] * 1.35, smoothstep(.74, 1.08, v));
  /* 濃さを高さに見立てて、左上から光を当てる */
  vec3 n = normalize(vec3(-gx * 5., -gy * 5., 1.));
  float dif = dot(n, normalize(vec3(-.5, -.62, .6)));
  c *= .55 + .75 * dif;
  c += uPal[5] * pow(max(dot(n, normalize(vec3(-.35, -.45, 1.))), 0.), 30.) * v * .5;
  float t = exp(-dot(f, f) / 22000.) * uPtr.w;
  c += c * t * 1.1 + uPal[4] * t * .05;
  /* たぐった先が画面の外なら何も描かない */
  c *= step(0., uv.x) * step(uv.x, 1.) * step(0., uv.y) * step(uv.y, 1.);
  return vec4(c, 0.);
}`,
  make: function (S) {
    var W = S.W, H = S.H;
    var GW = Math.max(4, Math.round(W * 0.5)), GH = Math.max(4, Math.round(H * 0.5));
    if (Math.max(GW, GH) > 640) { var r = 640 / Math.max(GW, GH); GW = Math.round(GW * r); GH = Math.round(GH * r); }
    var dep = new Uint8ClampedArray(GW * GH * 4), depU = new Uint8Array(dep.buffer);

    /* x' = sin(a y) + c cos(a x),  y' = sin(b x) + d cos(b y) */
    var SHAPES = [
      [-1.4, 1.6, 1.0, 0.7],
      [1.7, 1.7, 0.6, 1.2],
      [-1.7, 1.3, -0.1, -1.2],
      [1.5, -1.8, 1.6, 0.9],
      [-1.8, -2.0, -0.5, -0.9],
      [-1.24, -1.25, -1.81, -1.91],
      [-1.6, 1.6, 0.9, -0.85]
    ];
    var to = Math.floor(Math.random() * SHAPES.length), prm = SHAPES[to].slice();
    var hold = 15, dissolve = 0, push = [0, 0], rot = 0, box = [-2, 2, -2, 2], ease = 1, calm = 1;
    var M = 3000, PER = 26;
    var wx = new Float32Array(M), wy = new Float32Array(M);
    for (var i = 0; i < M; i++) { wx[i] = S.rand(-1, 1); wy[i] = S.rand(-1, 1); }
    var touch = null;
    var mass = 0, depMax = 6, decay = 1, burst = false;

    /* 何十万回も回るので、外の変数は引数で受け取ってから使う */
    function scatter(n, wx, wy, dep, GW, GH) {
      var wob = 0.02 + S.k.drift * 0.05;
      var a = prm[0] + (push[0] + Math.sin(S.t * 0.21) * wob) * calm, b = prm[1] + (push[1] + Math.cos(S.t * 0.17) * wob) * calm, cc = prm[2], d = prm[3];
      var ca = Math.cos(rot), sa = Math.sin(rot);
      /* 画面の形に合わせて、縦横を少しだけ引き伸ばす。広がりは実際の点から測る（box） */
      var fx = GW / (box[1] - box[0]) * 0.9, fy = GH / (box[3] - box[2]) * 0.9, m = Math.min(fx, fy);
      fx = Math.min(fx, m * 1.6); fy = Math.min(fy, m * (H > W ? 2.1 : 1.6));
      var cx = GW / 2 - (box[0] + box[1]) * 0.5 * fx, cy = GH / 2 - (box[2] + box[3]) * 0.5 * fy;
      var x0 = 9, x1 = -9, y0 = 9, y1 = -9, sx = 0, sy = 0, sxx = 0, syy = 0;
      for (var k = 0; k < n; k++) {
        for (var i = 0; i < M; i++) {
          var x = wx[i], y = wy[i];
          var s1 = Math.sin(a * y);
          var nx = s1 + cc * Math.cos(a * x);
          var ny = Math.sin(b * x) + d * Math.cos(b * y);
          wx[i] = nx; wy[i] = ny;
          var rx = nx * ca - ny * sa, ry = nx * sa + ny * ca;
          var X = cx + rx * fx, Y = cy + ry * fy;
          if (k === 0) { if (rx < x0) x0 = rx; if (rx > x1) x1 = rx; if (ry < y0) y0 = ry; if (ry > y1) y1 = ry; sx += rx; sy += ry; sxx += rx * rx; syy += ry * ry; }
          var ix = X | 0, iy = Y | 0;
          if (ix < 0 || iy < 0 || ix >= GW || iy >= GH) continue;
          var o = (iy * GW + ix) << 2;
          dep[o] += 1;
          dep[o + 1] += (s1 + 1) * 1.999 | 0;
        }
      }
      /* まばらに遠くへ飛ぶ点に合わせると主役が小さくなるので、ばらつきの 2.5 倍までを枠にする */
      sx /= M; sy /= M;
      var dx = Math.sqrt(Math.max(0, sxx / M - sx * sx)) * 2.5, dy = Math.sqrt(Math.max(0, syy / M - sy * sy)) * 2.5;
      if (dx > 0.2 && dy > 0.2) {
        box[0] += (Math.max(x0, sx - dx) - box[0]) * ease; box[1] += (Math.min(x1, sx + dx) - box[1]) * ease;
        box[2] += (Math.max(y0, sy - dy) - box[2]) * ease; box[3] += (Math.min(y1, sy + dy) - box[3]) * ease;
      }
    }
    function peak(dep, n) {
      var m = 0;
      for (var o = 0; o < n; o += 4) if (dep[o] > m) m = dep[o];
      return m;
    }
    function next() {
      var n;
      do { n = Math.floor(Math.random() * SHAPES.length); } while (n === to);
      to = n; prm = SHAPES[n].slice(); push[0] = push[1] = 0;
      dissolve = 3.5; hold = 11 + (1 - S.k.drift) * 14;
      burst = true;
    }
    /* 新しい形は、枠を測り直してから 1 枚ぶん多めに打つ（まばらな点の時間を作らない） */
    function fill() {
      ease = 1; scatter(30, wx, wy, dep, GW, GH); ease = 0.04;
      dep.fill(0);
      scatter(100, wx, wy, dep, GW, GH);
      mass += 100;
    }

    /* 開いたときから形が見えるように、最初の 1 枚に多めに打っておく */
    fill();
    depMax = peak(dep, dep.length) / 100 * PER;
    S.tex('dep', GW, GH, depU, { fmt: 'rgba8', linear: true });
    var first = true;

    return {
      frame: function (dt) {
        hold -= dt;
        if (hold <= 0 && touch === null) { next(); S.ping(W / 2, H / 2, 0.3); }
        rot = Math.sin(S.t * 0.035) * 0.16;
        dissolve = Math.max(0, dissolve - dt);
        if (touch === null) { var pk = Math.pow(0.45, dt); push[0] *= pk; push[1] *= pk; }
        decay = Math.exp(-dt / (dissolve > 0 ? 1.2 : 4));
        if (first) { first = false; return; }
        dep.fill(0);
        mass *= decay;
        if (burst) { burst = false; fill(); S.tex('dep', GW, GH, depU, { fmt: 'rgba8', linear: true }); return; }
        scatter(PER, wx, wy, dep, GW, GH);
        mass += PER;
        if ((S.f & 3) === 0) {
          var m = peak(dep, dep.length);
          depMax += (m - depMax) * (m > depMax ? 0.03 : 0.12);
          /* 点が数か所に固まりかけたら、係数の揺れを止めて元の形へ戻す */
          calm += ((m > 170 ? 0 : 1) - calm) * (m > 170 ? 0.3 : 0.02);
        }
        S.tex('dep', GW, GH, depU, { fmt: 'rgba8', linear: true });
      },
      uniforms: function () {
        return { uDecay: decay, uMax: Math.max(6, depMax * mass / PER * 0.3), uGam: 0.5 + (1 - S.k.glow) * 0.5 };
      },
      down: function (p) { if (touch === null) touch = p.id; },
      drag: function (p) {
        if (touch !== p.id) return;
        /* なぞった向きに式の係数が少し動いて、形が引っぱられる */
        push[0] = Math.max(-0.07, Math.min(0.07, push[0] + p.dx * 0.0005));
        push[1] = Math.max(-0.07, Math.min(0.07, push[1] + p.dy * 0.0005));
      },
      up: function (p) { if (touch === p.id) touch = null; },
      set: function (k) { if (k === 'next') next(); }
    };
  }
});
