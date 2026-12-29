/* CRYSTAL — 雪の結晶。六角格子の上で水蒸気が凍っていく計算を GPU で進め、
   シェーダーが光を受けた氷として描く。奥の雪と、触ったときのきらめきは光の層 */
PULSE.piece('crystal', {
  pal: ['#020611', '#0a1d3f', '#2f78d6', '#a8e6ff', '#c9a2ff', '#ffdca0', '#ffffff'],
  look: { bloom: 0.85, thr: 0.78, grain: 0.03, vig: 0.4 },
  music: { mood: 'glass', touch: 'bell' },
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.6 },
    { k: 'form', opts: ['CYCLE', 'FERN', 'PLATE'] },
    { k: 'melt', label: 'MELT', act: true }
  ],
  sims: [{
    /* 六角格子（列ごとに半マスずれる）。r=水蒸気の量（1 以上は氷） b=凍った時刻 a=氷 */
    name: 'ice', scale: 0.5, max: 640, steps: 4, fmt: 'rgba32f', filter: 'nearest',
    frag: `
uniform float uInit;
uniform float uRun;      // 1 のとき進める
uniform vec2 uPrm;       // まわりの水蒸気, 凍る速さ
uniform float uClock;    // 育ちはじめてからの時刻 0..1
uniform vec4 uSeed[4];   // 置く結晶: x, y（CSS px）, 腕の長さ（マス）, 0
uniform vec4 uVap;       // 足す水蒸気: x, y, 半径（px）, 量
vec2 cellPos(ivec2 c, float cw, float x0) { return vec2(x0 + (float(c.x) + .5) * .8660254 * cw, (float(c.y) + .5 + .5 * float(c.x & 1)) * cw); }
/* 斜めの座標（六方向がまっすぐ並ぶ）で、となりのマスの量を読む */
float at(ivec2 a) {
  ivec2 c = ivec2(a.x, a.y + ((a.x - (a.x & 1)) >> 1)), sz = ivec2(uFB);
  if (c.x < 1 || c.y < 1 || c.x >= sz.x - 1 || c.y >= sz.y - 1) return uPrm.x;
  return texelFetch(uSelf, c, 0).r;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  ivec2 c = ivec2(gl_FragCoord.xy), sz = ivec2(uFB);
  float cw = uRes.y / uFB.y, x0 = (uRes.x - uFB.x * .8660254 * cw) * .5;
  vec2 wp = cellPos(c, cw, x0);
  if (uInit > .5) return length(wp - cellPos(sz / 2, cw, x0)) / cw < 2.6 ? vec4(1., 0., 0., 1.) : vec4(uPrm.x, 0., 0., 0.);
  vec4 s = texelFetch(uSelf, c, 0);
  float r = s.r, b = s.b;
  bool edge = c.x < 3 || c.y < 3 || c.x >= sz.x - 3 || c.y >= sz.y - 3;
  if (uRun > .5 && !edge) {
    ivec2 a = ivec2(c.x, c.y - ((c.x - (c.x & 1)) >> 1));
    ivec2 D[6] = ivec2[6](ivec2(1, 0), ivec2(1, -1), ivec2(0, -1), ivec2(-1, 0), ivec2(-1, 1), ivec2(0, 1));
    float n1[6], n2r[6], n3[6];
    bool rec = s.r >= 1.;
    for (int i = 0; i < 6; i++) {
      n1[i] = at(a + D[i]); n2r[i] = at(a + 2 * D[i]); n3[i] = at(a + D[i] + D[(i + 1) % 6]);
      if (n1[i] >= 1.) rec = true;
    }
    /* 氷とそのとなりは水蒸気をためこみ、それ以外は広がる */
    float su = 0.;
    for (int i = 0; i < 6; i++) {
      int j = (i + 1) % 6, k = (i + 5) % 6;
      bool ri = s.r >= 1. || n1[i] >= 1. || n1[j] >= 1. || n1[k] >= 1. || n2r[i] >= 1. || n3[i] >= 1. || n3[k] >= 1.;
      su += ri ? 0. : n1[i];
    }
    float u = rec ? 0. : s.r;
    r = u + (su - 6. * u) / 12. + (rec ? s.r + uPrm.y : 0.);
    if (r >= 1. && s.r < 1.) b = uClock;
  }
  if (edge) r = uPrm.x;
  /* 押したところに、六方向へ腕を出した小さな結晶を置く */
  for (int i = 0; i < 4; i++) {
    vec4 sd = uSeed[i];
    if (sd.z <= 0. || edge) continue;
    vec2 d = (wp - sd.xy) / cw;
    float rr = length(d);
    if (rr >= sd.z) continue;
    float off = abs(cos(atan(d.y, d.x) * 3.)) * rr;
    if (off < 1.25 - rr * .05 || rr < 1.8 || (abs(fract(rr / 4.) - .5) < .14 && off < rr * .42 && rr > 3.)) { if (r < 1.) b = uClock; r = max(r, 1.); }
  }
  /* なぞったところは水蒸気が増えて、そちら側の枝がよく伸びる */
  if (uVap.w > 0. && r < .96 && !edge) {
    float dv = length(wp - uVap.xy) / uVap.z;
    if (dv < 1.) r = min(r + uVap.w * (1. - dv * dv), .96);
  }
  return vec4(r, 0., b, r >= 1. ? 1. : 0.);
}`
  }],
  frag: `
uniform float uMelt;   // 0 = 育っている … 1 = 溶けきった
uniform float uBeta;
uniform float uClock;
uniform float uRing;   // 育ちの縞の本数
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  ivec2 sz = textureSize(u_ice, 0);
  float cw = uRes.y / float(sz.y), cs = .8660254 * cw, x0 = (uRes.x - float(sz.x) * cs) * .5;
  int c0 = int(floor((xy.x - x0) / cs));
  float thr = 1.03 - uMelt * 1.1;
  /* まわり 9 マスをにじませて足し、なめらかな氷の面にする。傾きも同時に出す */
  float f = 0., ws = 0., age = 0., vap = 0.;
  vec2 gi = vec2(0.), gs = vec2(0.);
  for (int i = -1; i <= 1; i++) {
    int cc = c0 + i;
    float sh = .5 + .5 * float(cc & 1), cx = x0 + (float(cc) + .5) * cs;
    int r0 = int(floor(xy.y / cw - sh + .5));
    for (int j = -1; j <= 1; j++) {
      ivec2 q = ivec2(cc, r0 + j);
      vec2 d = (xy - vec2(cx, (float(q.y) + sh) * cw)) / cw;
      float w = exp(-dot(d, d) * 2.3);
      vec4 s = (q.x < 0 || q.y < 0 || q.x >= sz.x || q.y >= sz.y) ? vec4(uBeta, 0., 0., 0.) : texelFetch(u_ice, q, 0);
      float ice = s.a * (1. - smoothstep(thr - .04, thr, s.b));
      vec2 gw = -4.6 * d * w;
      f += w * ice; age += w * ice * s.b; vap += w * (1. - s.a) * min(s.r, 1.); ws += w;
      gi += gw * ice; gs += gw;
    }
  }
  vec2 grad = (gi - f / ws * gs) / ws;
  float a0 = age / max(f, 1e-4);
  f /= ws; vap /= ws;
  float body = smoothstep(.22, .55, f), deep = smoothstep(.55, 1., f);
  /* 凍った時期ごとの段。面の上に、育ちの跡が筋になって残る */
  float ph = TAU * a0 * uRing;
  vec2 rg = vec2(dFdx(a0), dFdy(a0)) * TAU * uRing * cos(ph) * deep * .7;
  rg = rg / max(1., length(rg) / .9);
  /* 光はゆっくり回る。面の傾きで明るさが変わり、縁がきらめく */
  float la = uT * .13 + 1.;
  vec3 L = normalize(vec3(cos(la), sin(la), .8));
  vec3 n = normalize(vec3(-grad * 1.3 - rg, 1.));
  float dif = max(dot(n, L), 0.);
  float spec = pow(max(dot(n, normalize(L + vec3(0., 0., 1.))), 0.), 30.);
  /* 氷の色: 白っぽい水色と深い青の帯。傾いた面にだけ藤色がのる */
  float band = .5 + .5 * sin(ph * .25 + 1.);
  vec3 col = mix(uPal[3], uPal[2] * .8, band * .8);
  col = mix(col, uPal[4], sat((1. - n.z) * 2.2) * .55);
  vec3 c = col * (.1 + .5 * dif + .08 * sin(ph) * deep);
  float edge = smoothstep(.15, .7, length(grad));
  c += uPal[5] * spec * 1.7 + uPal[6] * edge * max(dot(normalize(grad + 1e-4), -L.xy), 0.) * .75;
  /* 育っている先は白く光る */
  float young = smoothstep(.05, 0., uClock - a0) * (1. - uMelt);
  c += uPal[3] * young * .55;
  /* 面の上を走る細かなきらめき */
  vec2 gq = floor(xy / 2.4);
  float tw = step(.988, h21(gq)) * (.5 + .5 * sin(uT * 2.3 + h21(gq + 9.) * 40.));
  c += uPal[6] * tw * 1.7 * deep;
  c *= body;
  /* 水蒸気のもや。結晶のそばは吸われて暗い */
  float mist = smoothstep(uBeta * .5, uBeta * 1.02, vap) * (1. - body);
  vec3 bgc = uPal[1] * mist * (.3 + .55 * fbm2(p * 1.5 + uT * .02)) * (.75 + .5 * uv.y);
  /* 結晶のまわりの淡い光と、指のまわりの明かり */
  bgc += uPal[2] * smoothstep(.0, .25, f) * (1. - body) * .25;
  vec2 dp = xy - uPtr.xy;
  bgc += uPal[3] * exp(-dot(dp, dp) / 9000.) * uPtr.w * .03;
  return vec4(c * .94 + bgc, body * .86);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, def = PULSE.defs.crystal, sd = def.sims[0];
    var unit = Math.max(0.7, Math.min(1.5, Math.min(W, H) / 720));
    /* 格子の大きさ（エンジンと同じ決め方） */
    var sw = Math.max(4, Math.round(W * 0.5)), sh = Math.max(4, Math.round(H * 0.5)), mx = Math.max(sw, sh);
    if (mx > 640) { sw = Math.round(sw * 640 / mx); sh = Math.round(sh * 640 / mx); }
    var cw = H / sh, LW = sw * 0.8660254 * cw, LX = (W - LW) / 2;
    /* 形の種類: まわりの水蒸気 b と凍る速さ g で枝の細さが決まる。k, c は 1 マス伸びるのにかかる回数 */
    var FERN = [{ b: 0.4, g: 0.001, k: 21, c: -81 }, { b: 0.35, g: 0.0015, k: 29, c: -134 }];
    var PLATE = [{ b: 0.45, g: 0.004, k: 14, c: -49 }, { b: 0.55, g: 0.003, k: 8, c: -24 }];
    var CYCLE = [FERN[0], PLATE[0], FERN[1], PLATE[1]], cyc = (Math.random() * 4) | 0, prm;
    var Rlim = Math.min(LW / 0.8660254, H) * 0.47, Rc = Rlim / cw;
    var phase, pt, done, need, acc, melt, run = 1, mates;
    var seeds = new Float32Array(16), out = new Float32Array(16), ns = 0, vap = [0, 0, 0, 0];
    function seed(x, y, r) { if (ns < 4) { seeds.set([x, y, r, 0], ns * 4); ns++; } }
    function steps(cells) { return Math.max(40, prm.k * cells + prm.c); }
    function restart() {
      var f = S.k.form;
      prm = f === 1 ? FERN[(Math.random() * 2) | 0] : f === 2 ? PLATE[(Math.random() * 2) | 0] : CYCLE[cyc++ % 4];
      S.resetSim('ice'); phase = 0; pt = 0; done = 0; acc = 0; melt = 0; need = steps(Rc);
      /* 空いている側に、大きさの違う結晶が 4 つ、時期をずらして育つ */
      mates = [];
      var wide = LW * 0.5 - Rlim * 0.866 > H * 0.5 - Rlim, half = wide ? LW * 0.5 : H * 0.5, gap = half - Rlim * (wide ? 0.866 : 1);
      if (gap > 70 * unit) for (var i = 0; i < 4; i++) {
        var big = (i >> 1) === (i & 1), along = (wide ? H : LW) * 0.5;
        var rc = Math.min(gap * 0.5 - 6, Rlim * 0.5) * (big ? 1 : 0.62), dc = (half - gap * (big ? 0.5 : 0.42) + S.rand(-8, 8) * unit) * (i & 1 ? 1 : -1);
        var side = (along - rc - 14) * (i >> 1 ? 1 : -1) * S.rand(0.72, 1);
        mates.push({ x: W / 2 + (wide ? dc : side), y: H / 2 + (wide ? side : dc), at: Math.max(20, need - steps(rc / cw) * 1.05 - need * 0.2) });
      }
    }
    restart();

    /* 奥に降る、ぼやけた雪 */
    var NS = 54, sx = new Float32Array(NS), sy = new Float32Array(NS), sr = new Float32Array(NS), sp = new Float32Array(NS);
    for (var i = 0; i < NS; i++) { sx[i] = Math.random() * W; sy[i] = Math.random() * H; sr[i] = S.rand(4, 24) * unit; sp[i] = S.rand(0, 6.28); }
    /* きらめきの粒 */
    var PN = 300, px = new Float32Array(PN), py = new Float32Array(PN), pvx = new Float32Array(PN), pvy = new Float32Array(PN), pl = new Float32Array(PN), pm = new Float32Array(PN), np = 0;
    function spark(x, y, v, life) {
      var q = np < PN ? np++ : (Math.random() * PN) | 0, a = Math.random() * 6.2832, sv = v * (0.2 + Math.random() * 0.8);
      px[q] = x; py[q] = y; pvx[q] = Math.cos(a) * sv; pvy[q] = Math.sin(a) * sv; pl[q] = pm[q] = life * (0.6 + Math.random() * 0.6);
    }
    var last = {};

    return {
      frame: function (dt) {
        var i, n = 0, f60 = Math.min(2, dt * 60);
        pt += dt;
        if (phase === 0) {
          /* 育つ。出だしだけ急いで、すぐに形が見えるようにする */
          acc += done < need * 0.62 ? 40 : need * 0.38 / (1500 / (0.4 + S.k.speed)) * f60;
          n = Math.min(40, acc | 0); acc -= n;
          for (i = 0; i < mates.length; i++) if (done >= mates[i].at) { seed(mates[i].x, mates[i].y, 3); mates.splice(i--, 1); }
          if (done === 0) seed(W / 2, H / 2, 7);
          done += n;
          if (done >= need) { phase = 1; pt = 0; }
        } else if (phase === 1) {
          /* 育ちきったら少し置く。触っているあいだは、まだ少し育つ */
          if (S.ptr.length) n = 2;
          if (pt > 8) { phase = 2; pt = 0; }
        } else {
          /* 新しく凍ったところから順に溶けて、次の結晶が育ちはじめる */
          melt = Math.min(1, pt / 6);
          if (Math.random() < dt * 30) { var a = Math.random() * 6.2832, r = Rlim * (1.03 - melt) * (0.8 + Math.random() * 0.2); spark(W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r, 26, 2.2); }
          if (pt > 6.2) { restart(); S.ping(W / 2, H / 2, 0.35); }
        }
        run = n > 0 ? 1 : 0; sd.steps = Math.max(1, n);

        var c3 = S.pal[3], c4 = S.pal[4], c5 = S.pal[5], wh = S.pal[6];
        for (i = 0; i < NS; i++) {
          sp[i] += dt * 0.5;
          sy[i] += (8 + sr[i] * 0.9) * dt; sx[i] += Math.sin(sp[i]) * 7 * dt - 4 * dt;
          if (sy[i] > H + 40) { sy[i] = -40; sx[i] = Math.random() * W; }
          if (sx[i] < -40) sx[i] = W + 40;
          g.dot(sx[i], sy[i], sr[i], i % 5 === 0 ? c5 : i & 1 ? c3 : c4, 0.04 + 0.02 * Math.sin(sp[i] * 1.7));
        }
        var dr = Math.pow(0.12, dt);
        for (i = 0; i < np; i++) {
          pl[i] -= dt;
          if (pl[i] <= 0) { np--; px[i] = px[np]; py[i] = py[np]; pvx[i] = pvx[np]; pvy[i] = pvy[np]; pl[i] = pl[np]; pm[i] = pm[np]; i--; continue; }
          pvx[i] *= dr; pvy[i] = pvy[i] * dr - 5 * dt;
          px[i] += pvx[i] * dt; py[i] += pvy[i] * dt;
          var fa = pl[i] / pm[i], tw = 0.6 + 0.4 * Math.sin(pl[i] * 9 + i);
          g.dot(px[i], py[i], 5 * unit, c3, 0.28 * fa * tw); g.dot(px[i], py[i], 1.6 * unit, wh, 0.9 * fa * tw, 0);
        }
        /* 押さえているあいだ、指のまわりの水蒸気が増える */
        vap[3] = 0;
        if (S.ptr.length) {
          var p = S.ptr[0];
          vap[0] = p.x; vap[1] = p.y; vap[2] = 100 * unit; vap[3] = run ? 0.012 / sd.steps : 0;
          for (i = 0; i < S.ptr.length; i++) g.dot(S.ptr[i].x, S.ptr[i].y, 60 * unit, c3, 0.07);
        }
      },
      /* 置く結晶は、渡したら空にする */
      uniforms: function () {
        out.set(seeds); seeds.fill(0); ns = 0;
        var clk = phase === 2 ? Math.max(0, 0.9 - melt * 1.1) : Math.min(1, done / need);
        return { uRun: run, uPrm: [prm.b, prm.g], uClock: clk, uSeed: out, uVap: vap, uMelt: melt, uBeta: prm.b, uRing: Rc / 7 };
      },
      down: function (p) {
        seed(Math.max(LX + 8, Math.min(W - LX - 8, p.x)), p.y, S.rand(12, 17));
        last[p.id] = { x: p.x, y: p.y };
        for (var i = 0; i < 18; i++) spark(p.x, p.y, 160 * unit, 1.3);
      },
      drag: function (p) {
        var l = last[p.id];
        if (!l) return;
        var d = Math.hypot(p.x - l.x, p.y - l.y);
        if (d > 14) spark(p.x, p.y, 50 * unit, 1);
        /* なぞった跡に、小さな結晶が点々とできる */
        if (d > 58 * unit) { seed(Math.max(LX + 8, Math.min(W - LX - 8, p.x)), p.y, S.rand(6, 10)); l.x = p.x; l.y = p.y; }
      },
      up: function (p) { delete last[p.id]; },
      set: function (k) { if ((k === 'melt' || k === 'form') && phase < 2) { phase = 2; pt = 0; } },
      end: function () { sd.steps = 4; }
    };
  }
});
