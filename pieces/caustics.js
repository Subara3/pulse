/* CAUSTICS — プールの底のタイルに、水面の波で集まった日の光の網が揺れる。
   水面の傾きから「光がどこへ落ちるか」を GPU の上で 1 点ずつ運んで足し合わせ、光の網を作る。落ち葉が浮いて、底に影を落とす */
PULSE.piece('caustics', {
  pal: ['#010a0d', '#06404a', '#1aa5a4', '#9af3e4', '#fff0c2', '#ff7a45', '#0c3277'],
  look: { bloom: 0.8, thr: 0.74, grain: 0.03, vig: 0.4 },
  music: { mood: 'rain', touch: 'drop' },
  ctl: [
    { k: 'wind', label: 'WIND', v: 0.5 },
    { k: 'depth', label: 'DEPTH', v: 0.5 },
    { k: 'still', label: 'STILL', act: true }
  ],
  sims: [{
    /* 指と しずくの波 */
    name: 'w', scale: 0.5, max: 560, steps: 2,
    frag: `
uniform float uInit;
uniform vec4 uDrop[8];   // x, y（CSS px）, 半径, 深さ
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  if (uInit > .5) return vec4(0.);
  vec4 s = texture(uSelf, uv);
  vec2 e = uPx;
  float n = texture(uSelf, uv + vec2(e.x, 0.)).r + texture(uSelf, uv - vec2(e.x, 0.)).r
          + texture(uSelf, uv + vec2(0., e.y)).r + texture(uSelf, uv - vec2(0., e.y)).r;
  float d = texture(uSelf, uv + e).r + texture(uSelf, uv - e).r
          + texture(uSelf, uv + vec2(e.x, -e.y)).r + texture(uSelf, uv + vec2(-e.x, e.y)).r;
  float lap = n * .2 + d * .05 - s.r;
  float v = (s.g + lap * 1.3) * .989;
  float h = (s.r + v) * .9995;
  for (int i = 0; i < 8; i++) {
    vec4 dr = uDrop[i];
    if (dr.w == 0.) continue;
    float q = length(xy - dr.xy) / dr.z;
    if (q < 1.) h -= dr.w * (cos(q * PI) + 1.) * .5;
  }
  return vec4(h, v, 0., 1.);
}`
  }, {
    /* 水面の傾き → 底に届くまでに光が横へずれる量（この面の画素の数で持つ） */
    name: 'g', scale: 0.25, max: 320,
    frag: `
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 風の波: 向きと細かさの違う波を重ねる */
  vec2 q = p + .09 * vec2(sn2(p * .8 + uT * .03), sn2(p * .8 + 5. - uT * .03));
  vec2 g = vec2(0.);
  for (int i = 0; i < 7; i++) {
    float fi = float(i), a = fi * 2.399 + .7, k = 15. + 3.4 * fi;
    vec2 d = vec2(cos(a), sin(a));
    g += d * (cos(dot(d, q) * k + uT * (.45 + .12 * fi) + fi * 1.7) / k);
  }
  g *= mix(.4, 1., uK[0]) * (.7 + .55 * n2(p * .9 + uT * .05));
  vec2 e = 1.3 / vec2(textureSize(u_w, 0));
  g += vec2(texture(u_w, uv + vec2(e.x, 0.)).r - texture(u_w, uv - vec2(e.x, 0.)).r,
            texture(u_w, uv + vec2(0., e.y)).r - texture(u_w, uv - vec2(0., e.y)).r) / (2. * PS(e.x * uRes.x)) * .007;
  vec2 o = g * mix(.55, 1.25, uK[1]) * min(uRes.x, uRes.y) * .5 * (uFB.x / uRes.x);
  float l = length(o);
  if (l > 8.5) o *= 8.5 / l;
  return vec4(o, 0., 1.);
}`
  }, {
    /* 光の網: まわりの点を通った光が自分のところへ落ちてくる分を足す。色ごとに曲がり方が少し違う */
    name: 'c', scale: 0.25, max: 320,
    frag: `
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec3 acc = vec3(0.);
  for (int j = -9; j <= 9; j++) for (int i = -9; i <= 9; i++) {
    vec2 ij = vec2(float(i), float(j));
    vec2 o = texture(u_g, uv + ij * uPx).xy;
    vec2 dr = ij + o * .93, dg = ij + o, db = ij + o * 1.08;
    acc += exp(-vec3(dot(dr, dr), dot(dg, dg), dot(db, db)));
  }
  return vec4(acc / PI, 1.);
}`
  }],
  frag: `
uniform vec4 uLeaf[6];   // x, y（CSS px）, 向き, 大きさ
/* 葉の形（2 つの円の重なり）。外が正 */
float leafD(vec2 d, float a, float s) {
  vec2 q = rot(a) * d / s;
  return (length(vec2(q.x, abs(q.y) + .7)) - 1.) * s;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 水面で曲がって、底のどこを見ているか（見る側の曲がりは、光の曲がりより弱くして網の形を残す） */
  vec2 o = texture(u_g, uv).xy;
  vec2 fuv = uv + o * .28 / vec2(textureSize(u_g, 0));
  vec2 fxy = fuv * uRes, tq = P(fxy);
  vec3 I = texture(u_c, fuv).rgb;
  vec3 L = pow(I, vec3(1.25)) * .36;
  /* 指の下には光が寄る */
  L *= 1. + 1.2 * exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 14000.) * uPtr.w;

  /* 底のタイル。左上へ向かって深くなる */
  float shallow = smoothstep(-1.7, 1.5, dot(p, vec2(.5, .8)));
  vec2 T = tq * 6.5 + .5, id = floor(T), f = fract(T);
  float r = h21(id);
  vec3 tile = mix(uPal[2], uPal[1], r * .65);
  tile = mix(tile, uPal[3], step(.92, r) * .45);
  bool da = mod(id.x + id.y, 9.) < .5, db = mod(id.x - id.y, 9.) < .5;
  if (da || db) tile = uPal[6] * (.75 + .6 * r);
  if (da && db) tile = uPal[5];
  vec2 ed = min(f, 1. - f);
  float gr = smoothstep(.025, .075, min(ed.x, ed.y));
  tile *= .8 + .35 * (1. - f.y);
  vec3 c = mix(uPal[3] * .3, tile, gr);
  c = mix(uPal[1] * .45, c, mix(.45, 1., shallow)) * mix(.5, 1., shallow);

  /* 葉の影は底に落ちる */
  float sh = 0.;
  for (int i = 0; i < 6; i++) {
    vec4 lf = uLeaf[i];
    float sd = leafD(fxy - lf.xy - vec2(22., 34.), lf.z, lf.w * 1.08);
    sh = max(sh, smoothstep(9., -9., sd));
  }
  vec3 lit = (.2 + L * mix(vec3(1.), uPal[4], .45) * 2.3) * (1. - sh * .66);
  c = c * lit + uPal[4] * max(L - .7, 0.) * .05 * (1. - sh);

  /* 浮いている葉 */
  for (int i = 0; i < 6; i++) {
    vec4 lf = uLeaf[i];
    vec2 dd = xy - lf.xy;
    float sd = leafD(dd, lf.z, lf.w);
    if (sd < 2.) {
      vec2 q = rot(lf.z) * dd / lf.w;
      float rib = smoothstep(.05, .0, abs(q.y)) * .5 + smoothstep(.04, .0, abs(fract(q.x * 3.5 + abs(q.y) * 2.2) - .5)) * .22;
      vec3 lc = mix(uPal[5], uPal[4], h11(float(i) + 3.) * .55) * (.5 + .35 * sat(-sd / lf.w * 4.));
      lc *= 1. - rib;
      lc += uPal[4] * sat(dot(o, vec2(-.5, .6)) * .04) * .3;
      c = mix(c, lc, smoothstep(1.5, -1.5, sd));
    }
  }
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, unit = Math.max(0.7, Math.min(W, H) / 720);
    var drops = new Float32Array(32), out = new Float32Array(32), nd = 0, next = 1.5;
    var NL = 6, leaves = [], lu = new Float32Array(NL * 4), i;
    for (i = 0; i < NL; i++) {
      leaves.push({ x: S.rand(0.05, 0.95) * W, y: S.rand(0.08, 0.92) * H, a: S.rand(0, 6.28), s: S.rand(58, 84) * unit,
        vx: 0, vy: 0, w: S.rand(-0.15, 0.15), ph: S.rand(0, 6.28) });
    }
    function drop(x, y, r, pw, push) {
      if (nd < 8) { drops.set([x, y, r, pw], nd * 4); nd++; }
      /* 輪が葉を押しのける */
      for (var k = 0; k < NL; k++) {
        var l = leaves[k], dx = l.x - x, dy = l.y - y, d = Math.hypot(dx, dy) || 1, R = 280 * unit;
        if (d < R) { var f = push * (1 - d / R); l.vx += dx / d * f; l.vy += dy / d * f; l.w += (dx > 0 ? 1 : -1) * f * 0.004; }
      }
    }
    return {
      frame: function (dt) {
        next -= dt;
        if (next < 0) {
          next = S.rand(2.5, 6);
          var x = S.rand(0.05, 0.95) * W, y = S.rand(0.05, 0.95) * H, pw = S.rand(0.5, 1.0);
          drop(x, y, S.rand(22, 34), pw, 20);
          S.ping(x, y, pw * 0.4);
        }
        var wind = 4 + S.k.wind * 14;
        for (var k = 0; k < NL; k++) {
          var l = leaves[k];
          l.vx += (wind * (0.7 + 0.5 * Math.sin(S.t * 0.13 + l.ph)) - l.vx) * dt * 0.5;
          l.vy += (wind * 0.45 * Math.sin(S.t * 0.09 + l.ph * 2) - l.vy) * dt * 0.5;
          l.w += (0.08 * Math.sin(S.t * 0.2 + l.ph) - l.w) * dt * 0.4;
          l.x += l.vx * dt; l.y += l.vy * dt; l.a += l.w * dt;
          /* 画面の外へ出たら、反対側から流れてくる */
          var m = l.s * 1.6;
          if (l.x > W + m) { l.x = -m; l.y = S.rand(0.08, 0.92) * H; }
          if (l.x < -m) l.x = W + m;
          if (l.y > H + m) l.y = -m;
          if (l.y < -m) l.y = H + m;
          lu[k * 4] = l.x; lu[k * 4 + 1] = l.y; lu[k * 4 + 2] = l.a; lu[k * 4 + 3] = l.s;
        }
      },
      /* 渡したら空にする */
      uniforms: function () { out.set(drops); drops.fill(0); nd = 0; return { uDrop: out, uLeaf: lu }; },
      down: function (p) { drop(p.x, p.y, 46, 1.3, 90); },
      drag: function (p) {
        var d = Math.hypot(p.dx, p.dy);
        if (d > 1) drop(p.x, p.y, 26, Math.min(0.9, 0.25 + d * 0.03), Math.min(14, d * 0.6));
      },
      set: function (k) { if (k === 'still') S.resetSim('w'); }
    };
  }
});
