/* PENROSE — 太い菱形と細い菱形の床へ寄り続ける。三角形の根だけ JS で持ち、切り分けと釉薬の質感は シェーダー で描く */
PULSE.piece('penrose', {
  pal: ['#03080a', '#071a1c', '#0b4a4c', '#22b3a2', '#ff9a2e', '#ffe2a6', '#eafff6'],
  look: { bloom: 0.85, thr: 0.72, grain: 0.03, vig: 0.42 },
  music: { mood: 'glass', touch: 'keys' },
  bg: 'flat',
  ctl: [
    { k: 'drift', label: 'DRIFT', v: 0.4 },
    { k: 'glow', label: 'GLOW', v: 0.55 }
  ],
  frag: `
uniform vec4 uRA[48];    // 根の三角形: ax, ay, bx, by
uniform vec4 uRB[48];    // cx, cy, 種類（0=細い菱形の半分 1=太い菱形の半分）
uniform int uRN;
uniform float uRe;       // 根の辺の長さ
uniform float uE;        // いちばん細かい段の辺の下限
uniform float uRot;      // 床が回った角度
uniform vec4 uPl[10];    // 光の輪: x, y, 半径, 強さ
uniform vec3 uLamp;      // 床の上を動く灯り: x, y, 高さ
const float PHI = 1.6180339887, IPHI = .6180339887;
float crs(vec2 a, vec2 b) { return a.x * b.y - a.y * b.x; }

/* 触ったところから広がる光。タイルの中心で測るので、1 枚ずつ灯る */
float lit(vec2 m) {
  float g = 0.;
  for (int i = 0; i < 10; i++) {
    vec4 q = uPl[i];
    if (q.w <= 0.) continue;
    float d = length(m - q.xy) - q.z, k = exp(-d * d / 2600.);
    if (d < 0.) k = .22 + .78 * k;
    g = max(g, k * q.w);
  }
  for (int i = 0; i < 5; i++) {
    vec2 r = m - uPtrs[i].xy;
    if (uPtrs[i].z > .5) g = max(g, exp(-dot(r, r) / 7000.));
  }
  return g;
}

/* 菱形 1 枚の色。A が頂角、BC は菱形の対角線（描かない） */
vec3 tile(float ty, vec2 A, vec2 B, vec2 C, vec2 x, float e) {
  vec2 m = (B + C) * .5;
  vec2 ab = B - A, ac = C - A;
  float dAB = abs(crs(ab, x - A)) / e, dAC = abs(crs(ac, x - A)) / e;
  vec2 nAB = vec2(-ab.y, ab.x) / e, nAC = vec2(-ac.y, ac.x) / e;
  if (dot(nAB, m - A) < 0.) nAB = -nAB;
  if (dot(nAC, m - A) < 0.) nAC = -nAC;
  float d = min(dAB, dAC);
  vec2 gin = dAB < dAC ? nAB : nAC;
  /* 縁は面取り、真ん中はゆるくふくらむ */
  float bev = 1. - smoothstep(0., e * .15, d);
  vec3 N = normalize(vec3(-gin * bev * 1.25 + (x - m) / e * .62, 1.));
  vec3 L1 = normalize(vec3(-.5, -.6, .62));
  vec3 Ld = vec3(uLamp.xy - x, uLamp.z);
  float att = 1. / (1. + dot(Ld.xy, Ld.xy) / (uLamp.z * uLamp.z * 2.4));
  vec3 L2 = normalize(Ld);
  float df = max(dot(N, L1), 0.) * .34 + max(dot(N, L2), 0.) * att * .95;
  float sp = pow(max(dot(N, normalize(L1 + vec3(0., 0., 1.))), 0.), 90.) * .45
           + pow(max(dot(N, normalize(L2 + vec3(0., 0., 1.))), 0.), 60.) * att * .9;
  float v = n2(m * .0065 + vec2(uT * .03, -uT * .02));
  float wave = smoothstep(.5, .82, n2(m * .0042 + vec2(uT * .07, uT * .04)));
  float l = lit(m);
  vec3 c;
  if (ty > .5) {
    /* 太い菱形: 青緑の釉薬 */
    vec3 alb = mix(uPal[2], uPal[3], v * v * .8 + .04);
    c = alb * (.1 + df) + uPal[6] * sp * .8;
    c *= 1. - .3 * smoothstep(1.6, 0., abs(d - e * .27));          // 彫りこんだ内側の線
    c += uPal[3] * l * (.7 + bev * .9) + uPal[6] * l * l * .4;
  } else {
    /* 細い菱形: 奥から灯りの透ける琥珀のガラス */
    float core = smoothstep(0., e * .26, d);
    float em = (.03 + uK[1] * (.1 + 2.1 * wave)) * (.3 + .7 * core);
    c = uPal[4] * (.05 + df * .22 + em) + uPal[5] * (sp * .6 + em * core * .3);
    c += uPal[4] * l * .6 + uPal[5] * l * core * .9;
  }
  /* 目地 */
  c *= mix(.05, 1., smoothstep(.3, 1.7, d));
  return c;
}

vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 A, B, C; float ty = -1.;
  for (int i = 0; i < 48; i++) {
    if (i >= uRN) break;
    vec2 a = uRA[i].xy, b = uRA[i].zw, c = uRB[i].xy;
    float s1 = crs(b - a, xy - a), s2 = crs(c - b, xy - b), s3 = crs(a - c, xy - c);
    float eps = uRe * .4;
    if (min(s1, min(s2, s3)) >= -eps || max(s1, max(s2, s3)) <= eps) { A = a; B = b; C = c; ty = uRB[i].z; break; }
  }
  if (ty < 0.) return vec4(uPal[0], 1.);
  float e = uRe, pty = ty, pe = e;
  vec2 pA = A, pB = B, pC = C;
  for (int i = 0; i < 12; i++) {
    if (e < uE * PHI) break;
    pA = A; pB = B; pC = C; pty = ty; pe = e;
    if (ty < .5) {
      vec2 q = A + (B - A) * IPHI, n = q - C;
      if (crs(n, xy - C) * crs(n, B - C) >= 0.) { A = C; C = B; B = q; }
      else { vec2 t = A; A = q; B = C; C = t; ty = 1.; }
    } else {
      vec2 q = B + (A - B) * IPHI, r = B + (C - B) * IPHI, n = r - A;
      if (crs(n, xy - A) * crs(n, C - A) >= 0.) { vec2 t = A; A = r; B = C; C = t; }
      else {
        n = r - q;
        if (crs(n, xy - q) * crs(n, B - q) >= 0.) { C = B; A = q; B = r; }
        else { C = A; A = r; B = q; ty = 0.; }
      }
    }
    e *= IPHI;
  }
  /* 寄るにつれて、細かいタイルが 1 枚ずつ入れ替わりで現れる */
  float s = log(e / uE) / log(PHI);
  vec2 mf = (B + C) * .5;
  float hT = n2(rot(-uRot) * (mf - .5 * uRes) / e * .21 + 3.7);
  float since = s - hT * .95, w = smoothstep(0., .014, since);
  vec3 col = w > .999 ? tile(ty, A, B, C, xy, e) : w < .001 ? tile(pty, pA, pB, pC, xy, pe)
           : mix(tile(pty, pA, pB, pC, xy, pe), tile(ty, A, B, C, xy, e), w);
  /* 入れ替わったばかりのタイルは、しばらく明るい */
  float fl = step(0., since) * exp(-since / .03);
  col = col * (1. + fl * 1.1) + uPal[5] * fl * .035;
  return vec4(col, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, CX = W / 2, CY = H / 2;
    var PHI = (1 + Math.sqrt(5)) / 2, NR = 48;
    var RV = Math.hypot(W, H) * 0.5 + 24;
    var RMAX = Math.max(W, H) * 1.3;
    var E = Math.max(30, Math.min(60, Math.min(W, H) / 13));
    var roots = [], pulses = [], rot = 0, chime = 0;
    var ra = new Float32Array(NR * 4), rb = new Float32Array(NR * 4), pl = new Float32Array(40), lamp = new Float32Array(3);

    function split(t, out) {
      var ax = t[1], ay = t[2], bx = t[3], by = t[4], cx = t[5], cy = t[6];
      if (t[0] === 0) {
        var px = ax + (bx - ax) / PHI, py = ay + (by - ay) / PHI;
        out.push([0, cx, cy, px, py, bx, by], [1, px, py, cx, cy, ax, ay]);
      } else {
        var qx = bx + (ax - bx) / PHI, qy = by + (ay - by) / PHI;
        var rx = bx + (cx - bx) / PHI, ry = by + (cy - by) / PHI;
        out.push([1, rx, ry, cx, cy, ax, ay], [1, qx, qy, rx, ry, bx, by], [0, rx, ry, qx, qy, ax, ay]);
      }
    }
    function edge(t) { return Math.hypot(t[3] - t[1], t[4] - t[2]); }
    function segD(x0, y0, x1, y1) {   // 画面の中心から線分までの距離
      var dx = x1 - x0, dy = y1 - y0, u = ((CX - x0) * dx + (CY - y0) * dy) / (dx * dx + dy * dy || 1);
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      return Math.hypot(x0 + dx * u - CX, y0 + dy * u - CY);
    }
    /* 画面を覆う円（回っても角が欠けない）に掛からない三角形は捨てる */
    function outside(t) {
      var s1 = (t[3] - t[1]) * (CY - t[2]) - (t[4] - t[2]) * (CX - t[1]);
      var s2 = (t[5] - t[3]) * (CY - t[4]) - (t[6] - t[4]) * (CX - t[3]);
      var s3 = (t[1] - t[5]) * (CY - t[6]) - (t[2] - t[6]) * (CX - t[5]);
      if ((s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0)) return false;
      return Math.min(segD(t[1], t[2], t[3], t[4]), segD(t[3], t[4], t[5], t[6]), segD(t[5], t[6], t[1], t[2])) > RV;
    }
    /* 大きくなりすぎた根を切り分ける。根はいつも全部同じ段にそろえる */
    function settle() {
      var did = false;
      while (roots.length && edge(roots[0]) > RMAX) {
        var next = [];
        for (var i = 0; i < roots.length; i++) {
          var kids = [];
          split(roots[i], kids);
          for (var j = 0; j < kids.length; j++) if (!outside(kids[j])) next.push(kids[j]);
        }
        roots = next; did = true;
      }
      if (!did) { for (i = roots.length - 1; i >= 0; i--) if (outside(roots[i])) roots.splice(i, 1); }
      return did;
    }
    /* 太陽形の 10 枚から始める。中心は画面の外にずらして、ありふれた場所から眺める */
    (function seed() {
      var R = RV * 3.4, ox = CX + RV * 0.73, oy = CY - RV * 0.41;
      for (var i = 0; i < 10; i++) {
        var a1 = (2 * i - 1) * Math.PI / 10, a2 = (2 * i + 1) * Math.PI / 10;
        var b = [ox + Math.cos(a1) * R, oy + Math.sin(a1) * R], c = [ox + Math.cos(a2) * R, oy + Math.sin(a2) * R];
        if (i % 2 === 0) { var s = b; b = c; c = s; }
        roots.push([0, ox, oy, b[0], b[1], c[0], c[1]]);
      }
      settle();
    })();

    function pulse(x, y, big) {
      pulses.push({ x: x, y: y, r: big ? 30 : 12, v: big ? 150 : 95, life: big ? 1 : 0.7, decay: big ? 0.36 : 0.55 });
      if (pulses.length > 10) pulses.shift();
    }
    var lastAt = {};

    return {
      frame: function (dt) {
        /* 黄金比ぶん寄るのに 12〜70 秒。寄りきると、1 段細かい床と入れ替わっている */
        var drift = S.k.drift, sc = Math.exp(dt * Math.log(PHI) / (70 - drift * 58)), da = dt * (0.004 + drift * 0.014);
        var c = Math.cos(da) * sc, sn = Math.sin(da) * sc, i, k, t, dx, dy;
        rot += da;
        for (i = 0; i < roots.length; i++) {
          t = roots[i];
          for (k = 1; k < 7; k += 2) { dx = t[k] - CX; dy = t[k + 1] - CY; t[k] = CX + dx * c - dy * sn; t[k + 1] = CY + dx * sn + dy * c; }
        }
        for (i = pulses.length - 1; i >= 0; i--) {
          var p = pulses[i];
          dx = p.x - CX; dy = p.y - CY; p.x = CX + dx * c - dy * sn; p.y = CY + dx * sn + dy * c;
          p.r = p.r * sc + p.v * dt; p.life -= p.decay * dt;
          if (p.life <= 0) pulses.splice(i, 1);
        }
        settle();
        chime += dt;
        if (chime > 11) { chime = 0; S.ping(lamp[0], lamp[1], 0.25); }
        /* 灯りは床の上をゆっくり巡る */
        lamp[0] = CX + Math.sin(S.t * 0.13) * W * 0.36 + Math.sin(S.t * 0.071 + 2) * W * 0.1;
        lamp[1] = CY + Math.sin(S.t * 0.097 + 1.3) * H * 0.34;
        lamp[2] = Math.min(W, H) * 0.42;
      },
      uniforms: function () {
        var n = Math.min(NR, roots.length), i, t;
        for (i = 0; i < n; i++) {
          t = roots[i];
          ra[i * 4] = t[1]; ra[i * 4 + 1] = t[2]; ra[i * 4 + 2] = t[3]; ra[i * 4 + 3] = t[4];
          rb[i * 4] = t[5]; rb[i * 4 + 1] = t[6]; rb[i * 4 + 2] = t[0];
        }
        pl.fill(0);
        for (i = 0; i < pulses.length; i++) { pl[i * 4] = pulses[i].x; pl[i * 4 + 1] = pulses[i].y; pl[i * 4 + 2] = pulses[i].r; pl[i * 4 + 3] = pulses[i].life; }
        return { uRA: ra, uRB: rb, uRN: n, uRe: roots.length ? edge(roots[0]) : 1, uE: E, uRot: rot, uPl: pl, uLamp: lamp };
      },
      down: function (p) { pulse(p.x, p.y, true); lastAt[p.id] = { x: p.x, y: p.y }; },
      drag: function (p) {
        var l = lastAt[p.id];
        if (!l || Math.hypot(p.x - l.x, p.y - l.y) < 34) return;
        l.x = p.x; l.y = p.y;
        pulse(p.x, p.y, false);
      },
      up: function (p) { delete lastAt[p.id]; }
    };
  }
});
