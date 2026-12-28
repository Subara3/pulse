/* APOLLONIAN — 大きな円の中を、互いに接する円がすき間なく埋める。円はガラス玉として シェーダー で描く。
   画素ごとに「どのすき間にいるか」をたどって自分の円を見つけるので、どこまでも細かい円が出る */
PULSE.piece('apollonian', {
  pal: ['#02070c', '#052130', '#0d7896', '#43d8e2', '#ffe066', '#ff6f5e', '#f2fbff'],
  look: { bloom: 0.75, thr: 0.78, grain: 0.03, vig: 0.34 },
  music: { mood: 'glass', touch: 'glass' },
  bg: 'flat',
  ctl: [
    { k: 'flow', label: 'FLOW', v: 0.45 },
    { k: 'look', opts: ['GLASS', 'RINGS'] }
  ],
  frag: `
uniform vec4 uA;        // 円盤の中身を流す写像: a.x, a.y, cos, sin
uniform float uRa;      // 最初の 2 つの円の大きさの比
uniform float uR;       // 外側の円の半径（p 座標）
uniform vec4 uLit[8];   // 灯った円: 元の並びでの位置 x, y, 強さ
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 cdiv(vec2 a, vec2 b) { return vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / dot(b, b); }
/* 元の並び → 画面（円は円のまま、外側の円は外側の円のまま、中身だけが流れる） */
vec2 fwd(vec2 z) {
  vec2 a = uA.xy, w = cdiv(z - a, vec2(1., 0.) - cmul(vec2(a.x, -a.y), z));
  return vec2(w.x * uA.z - w.y * uA.w, w.x * uA.w + w.y * uA.z);
}
vec2 inv(vec2 w) {
  vec2 a = uA.xy, u = vec2(w.x * uA.z + w.y * uA.w, -w.x * uA.w + w.y * uA.z);
  return cdiv(u + a, vec2(1., 0.) + cmul(vec2(a.x, -a.y), u));
}
/* 角度の代わり（0..4。大小の順だけ合っていればよい） */
float pang(vec2 v) { float s = v.x / (abs(v.x) + abs(v.y) + 1e-20); return v.y >= 0. ? 1. - s : 3. + s; }
/* 円は（曲率, 曲率×中心）で持つ。こうすると新しい円が足し算だけで出る */
bool inC(vec3 c, vec2 q) { vec2 d = c.x * q - c.yz; return dot(d, d) < 1.; }
vec2 tdir(vec3 n, vec3 x) { return sign(x.x) * (x.yz / x.x - n.yz / n.x); }
/* q を含む円を探す。戻り値: 中心 x, y, 半径, 見つかった 1/0 */
vec4 find(vec2 q, float kmax, out float hs) {
  hs = .1;
  float ra = uRa, rb = 1. - ra;
  vec3 c0 = vec3(-1., 0., 0.), c1 = vec3(1. / ra, -rb / ra, 0.), c2 = vec3(1. / rb, ra / rb, 0.);
  float k3 = c0.x + c1.x + c2.x;
  vec3 n = vec3(k3, c1.y + c2.y, q.y >= 0. ? 2. : -2.);
  if (inC(c1, q)) return vec4(c1.yz / c1.x, 1. / c1.x, 1.);
  hs = .35;
  if (inC(c2, q)) return vec4(c2.yz / c2.x, 1. / c2.x, 1.);
  hs = q.y >= 0. ? .72 : .5;
  if (inC(n, q)) return vec4(n.yz / n.x, 1. / n.x, 1.);
  vec3 A = c0, B = c1, C = c2, X, Y, Z;
  for (int i = 0; i < 30; i++) {
    /* いまの円のまわりの 3 つのすき間のうち、q がいるほうへ進む */
    float aq = pang(q - n.yz / n.x);
    float dA = mod(pang(tdir(n, A)) - aq, 4.), dB = mod(pang(tdir(n, B)) - aq, 4.), dC = mod(pang(tdir(n, C)) - aq, 4.);
    /* 進んだ道順から、円ごとに決まった乱数を作る（色分けに使う） */
    if ((dA > dB) == (dA < dC)) { Z = A; X = B; Y = C; hs = fract(hs * 3.71 + .13); }
    else if ((dB > dA) == (dB < dC)) { Z = B; X = A; Y = C; hs = fract(hs * 5.37 + .41); }
    else { Z = C; X = A; Y = B; hs = fract(hs * 7.93 + .77); }
    vec3 m = 2. * (n + X + Y) - Z;
    if (m.x > kmax) break;        // 1 画素より小さい円は追わない
    if (inC(m, q)) return vec4(m.yz / m.x, 1. / m.x, 1.);
    A = n; B = X; C = Y; n = m;
  }
  return vec4(n.yz / n.x, 1. / n.x, 0.);
}
vec3 circ3(vec2 a, vec2 b, vec2 c) {
  vec2 B = b - a, C = c - a;
  float d = 2. * (B.x * C.y - B.y * C.x), b2 = dot(B, B), c2 = dot(C, C);
  if (abs(d) < 1e-20) d = 1e-20;
  vec2 u = vec2(C.y * b2 - B.y * c2, B.x * c2 - C.x * b2) / d;
  return vec3(a + u, length(u));
}
vec2 toScreen(vec2 z, float outside) { vec2 w = fwd(z); return outside > .5 ? w / dot(w, w) : w; }
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 w = p / uR;
  float wl = length(w), outside = step(1., wl);
  /* 外側の円の外は、内側を外へ映した像で埋める */
  vec2 wi = outside > .5 ? w / (wl * wl) : w;
  vec2 q = inv(wi);
  float unit = uR * min(uRes.x, uRes.y) * .5;   // 円盤の半径（px）
  /* この場所で、元の並びの長さ 1 が画面の何 px になるか */
  vec2 den = vec2(1., 0.) - cmul(vec2(uA.x, -uA.y), q);
  float str = (1. - dot(uA.xy, uA.xy)) / dot(den, den) * unit * (outside > .5 ? 1. / (wl * wl) : 1.);
  float hs;
  vec4 f = find(q, str / .7, hs);
  vec3 c = vec3(0.);
  if (f.w > .5) {
    vec3 sc = circ3(toScreen(f.xy + vec2(f.z, 0.), outside), toScreen(f.xy + vec2(0., f.z), outside), toScreen(f.xy - vec2(f.z, 0.), outside));
    vec2 u = (w - sc.xy) / sc.z;
    float d = length(u), rpx = sc.z * unit;
    /* 原点を含む円を外へ映すと、円の外側がその円になる */
    float flip = step(1., d);
    if (d > 1.) { d = 1. / d; u = u * d * d; rpx = min(rpx, 400.); }
    float lit = 0.;
    for (int i = 0; i < 8; i++) {
      vec2 e = uLit[i].xy - f.xy;
      if (dot(e, e) < f.z * f.z) lit = max(lit, uLit[i].z);
    }
    lit *= 1. - outside;
    /* 青緑の玉に、黄の玉と白い玉がまじる。大きい玉ほど深い色、ごく小さい玉は黄の粒 */
    float t = sat((log2(rpx) - 2.5) / 6.);
    vec3 base = mix(uPal[3], uPal[2], smoothstep(.25, 1., t));
    if (hs > .9) base = mix(uPal[6], uPal[3], .25) * .8;
    else if (hs > .64) base = mix(uPal[4], uPal[5], .12 + .2 * t) * (1. - .35 * t);
    base = mix(uPal[4], base, smoothstep(0., .3, t));
    base = mix(base, uPal[5], lit);
    float edge = sat((1. - d) * rpx * .9);
    if (uK[1] > .5) {
      /* 輪だけ */
      float ln = (1. - d) * rpx / 1.6; ln = exp(-ln * ln);
      c = base * (ln * 1.5 + .05 + lit * .35 * (1. - d * d));
    } else {
      float z = sqrt(max(0., 1. - d * d));
      vec2 h = vec2(-.38, -.42);
      float big = smoothstep(3., 14., rpx), sph = big * (1. - flip);
      /* ガラス玉: 中は暗く、縁へ向かって明るい。左上に映りこみ、右下に通り抜けた光 */
      c = base * (.07 + .62 * pow(1. - z, 1.4) + .5 * lit);
      c += base * 1.2 * exp(-dot(u + h * 1.25, u + h * 1.25) * 7.) * z * sph;
      c += uPal[6] * 2.2 * exp(-dot(u - h, u - h) * 34.) * sph;
      c += uPal[6] * .5 * smoothstep(.9, 1., d) * smoothstep(1., .97, d) * big;
      /* 小さな円は粒として光らせる */
      c = mix(base * 1.25, c, big);
    }
    c *= edge;
  } else {
    /* 数えきれない細かな円のあつまり */
    c = mix(uPal[4], uPal[6], .4) * .35;
  }
  /* 外へ映した像は暗くして、主役を内側にする */
  c *= mix(1., .6, outside);
  float ring = (wl - 1.) * unit;
  c += uPal[6] * .55 * exp(-ring * ring / 5.) + uPal[3] * .12 * exp(-abs(ring) / 28.);
  return vec4(c, 1.);
}`,
  make: function (S) {
    var m = Math.min(S.W, S.H);
    var R = S.W >= S.H ? 1.1 : 1.42;      // 外側の円の半径（p 座標）
    var ax = 0, ay = 0, phi = S.rand(0, 6.28), ra = 0.5, t = S.rand(0, 100);
    var tx = 0, ty = 0, pull = 0, hold = -1;
    var lits = [], uLit = new Float32Array(32), uA = new Float32Array(4);

    /* 画面 → 元の並び（シェーダーの inv と同じ） */
    function toBase(x, y) {
      var wx = (x - S.W / 2) * 2 / m / R, wy = (y - S.H / 2) * 2 / m / R, l = wx * wx + wy * wy;
      if (l > 1) { wx /= l; wy /= l; }
      var cs = Math.cos(phi), sn = Math.sin(phi);
      var ux = wx * cs + wy * sn, uy = -wx * sn + wy * cs;
      var nx = ux + ax, ny = uy + ay, dx = 1 + (ax * ux + ay * uy), dy = ax * uy - ay * ux, dd = dx * dx + dy * dy;
      return [(nx * dx + ny * dy) / dd, (ny * dx - nx * dy) / dd];
    }
    function pang(x, y) { var s = x / (Math.abs(x) + Math.abs(y) + 1e-20); return y >= 0 ? 1 - s : 3 + s; }
    function inC(c, x, y) { var dx = c[0] * x - c[1], dy = c[0] * y - c[2]; return dx * dx + dy * dy < 1; }
    function tdirA(n, c, x, y) {
      var s = c[0] < 0 ? -1 : 1;
      var a = pang(s * (c[1] / c[0] - n[1] / n[0]), s * (c[2] / c[0] - n[2] / n[0])) - pang(x - n[1] / n[0], y - n[2] / n[0]);
      return ((a % 4) + 4) % 4;
    }
    /* (x, y) を含む円（シェーダーの find と同じたどり方） */
    function find(x, y) {
      var rb = 1 - ra, c0 = [-1, 0, 0], c1 = [1 / ra, -rb / ra, 0], c2 = [1 / rb, ra / rb, 0];
      var n = [c0[0] + c1[0] + c2[0], c1[1] + c2[1], y >= 0 ? 2 : -2];
      if (inC(c1, x, y)) return c1; if (inC(c2, x, y)) return c2; if (inC(n, x, y)) return n;
      var A = c0, B = c1, C = c2, X, Y, Z;
      for (var i = 0; i < 30; i++) {
        var dA = tdirA(n, A, x, y), dB = tdirA(n, B, x, y), dC = tdirA(n, C, x, y);
        if ((dA > dB) === (dA < dC)) { Z = A; X = B; Y = C; }
        else if ((dB > dA) === (dB < dC)) { Z = B; X = A; Y = C; }
        else { Z = C; X = A; Y = B; }
        var q = [2 * (n[0] + X[0] + Y[0]) - Z[0], 2 * (n[1] + X[1] + Y[1]) - Z[1], 2 * (n[2] + X[2] + Y[2]) - Z[2]];
        if (inC(q, x, y)) return q;
        A = n; B = X; C = Y; n = q;
      }
      return null;
    }
    function light(x, y) {
      var b = toBase(x, y), c = find(b[0], b[1]);
      if (!c) return;
      var cx = c[1] / c[0], cy = c[2] / c[0], last = lits[lits.length - 1];
      if (last && Math.abs(last.x - cx) + Math.abs(last.y - cy) < 1e-6) { last.on = true; return; }
      if (last) last.on = false;
      lits.push({ x: cx, y: cy, a: 0, on: true });
      if (lits.length > 8) lits.shift();
    }

    return {
      frame: function (dt) {
        var sp = 0.25 + S.k.flow * 1.7;
        t += dt * sp;
        ra = 0.5 + 0.21 * Math.sin(t * 0.11) * Math.sin(t * 0.043 + 0.6);
        phi += dt * sp * 0.03;
        var autoX = 0.5 * Math.sin(t * 0.16), autoY = 0.44 * Math.sin(t * 0.123 + 1.1);
        pull = hold >= 0 ? 1 : Math.max(0, pull - dt * 0.3);
        var gx = autoX + (tx - autoX) * pull, gy = autoY + (ty - autoY) * pull;
        var k = Math.min(1, dt * (hold >= 0 ? 2.4 : 0.6));
        ax += (gx - ax) * k; ay += (gy - ay) * k;
        var am = Math.hypot(ax, ay);
        if (am > 0.74) { ax *= 0.74 / am; ay *= 0.74 / am; }
        uLit.fill(0);
        for (var i = lits.length - 1; i >= 0; i--) {
          var L = lits[i];
          L.a += ((L.on ? 1 : 0) - L.a) * Math.min(1, dt * (L.on ? 9 : 0.8));
          if (!L.on && L.a < 0.01) { lits.splice(i, 1); continue; }
        }
        for (i = 0; i < lits.length; i++) { uLit[i * 4] = lits[i].x; uLit[i * 4 + 1] = lits[i].y; uLit[i * 4 + 2] = lits[i].a; }
      },
      uniforms: function () {
        uA[0] = ax; uA[1] = ay; uA[2] = Math.cos(phi); uA[3] = Math.sin(phi);
        return { uA: uA, uRa: ra, uR: R, uLit: uLit };
      },
      down: function (p) {
        light(p.x, p.y);
        if (hold < 0) {
          /* 押した円が中央へ寄ってくるように、流れの行き先を移す */
          hold = p.id;
          var b = toBase(p.x, p.y), l = Math.hypot(b[0], b[1]);
          if (l > 0.72) { b[0] *= 0.72 / l; b[1] *= 0.72 / l; }
          tx = b[0]; ty = b[1];
        }
      },
      drag: function (p) { light(p.x, p.y); },
      up: function (p) {
        if (p.id === hold) hold = -1;
        if (!S.ptr.length) lits.forEach(function (l) { l.on = false; });
      }
    };
  }
});
