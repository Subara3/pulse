/* CRYSTAL — 雪の結晶。六角格子の上で水蒸気が凍っていく計算を GPU で進め、
   シェーダーが光を受けた氷として描く。奥の雪と、触ったときのきらめきは光の層 */
PULSE.piece('crystal', {
  pal: ['#030712', '#0b1c3d', '#3f7fd9', '#bfe9ff', '#c8a8ff', '#ffe1a6', '#ffffff'],
  look: { bloom: 0.9, thr: 0.74, grain: 0.03, vig: 0.4 },
  music: { mood: 'glass', touch: 'bell' },
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.6 },
    { k: 'form', opts: ['CYCLE', 'FERN', 'PLATE'] },
    { k: 'melt', label: 'MELT', act: true }
  ],
  sims: [{
    /* 六角格子（列ごとに半マスずれる）。r=水蒸気の量（1 以上は氷） g=氷かそのとなり b=凍った時刻 a=氷 */
    name: 'ice', scale: 0.5, max: 640, steps: 8, fmt: 'rgba32f', filter: 'nearest',
    frag: `
uniform float uInit;
uniform float uRun;      // 1 のとき進める
uniform vec3 uPrm;       // まわりの水蒸気, 凍る速さ, 育つ半径（px）
uniform float uClock;    // 育ちはじめてからの時刻 0..1
uniform vec4 uSeed[4];   // 置く結晶: x, y（CSS px）, 腕の長さ（マス）, 0
uniform vec4 uVap;       // 足す水蒸気: x, y, 半径（px）, 量
vec2 cellPos(ivec2 c, float cw, float x0) { return vec2(x0 + (float(c.x) + .5) * .8660254 * cw, (float(c.y) + .5 + .5 * float(c.x & 1)) * cw); }
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  ivec2 c = ivec2(gl_FragCoord.xy), sz = ivec2(uFB);
  float cw = uRes.y / uFB.y, x0 = (uRes.x - uFB.x * .8660254 * cw) * .5;
  vec2 wp = cellPos(c, cw, x0), ctr = cellPos(sz / 2, cw, x0);
  if (uInit > .5) return length(wp - ctr) / cw < 2.6 ? vec4(1., 1., 0., 1.) : vec4(uPrm.x, 0., 0., 0.);
  vec4 s = texelFetch(uSelf, c, 0);
  int par = c.x & 1;
  ivec2 nb[6] = ivec2[6](ivec2(0, -1), ivec2(0, 1), ivec2(-1, par - 1), ivec2(-1, par), ivec2(1, par - 1), ivec2(1, par));
  float su = 0.;
  bool rec = s.r >= 1.;
  for (int i = 0; i < 6; i++) {
    ivec2 q = c + nb[i];
    vec4 n = (q.x < 0 || q.y < 0 || q.x >= sz.x || q.y >= sz.y) ? vec4(uPrm.x, 0., 0., 0.) : texelFetch(uSelf, q, 0);
    if (n.r >= 1.) rec = true;
    su += n.g > .5 ? 0. : n.r;
  }
  /* 育つ半径の外では、新しく凍らない（画面いっぱいで止まる） */
  if (s.r < 1. && length(wp - ctr) > uPrm.z) rec = false;
  float r = s.r, b = s.b;
  if (uRun > .5) {
    float u = rec ? 0. : s.r;
    r = u + (su - 6. * u) / 12. + (rec ? s.r + uPrm.y : 0.);
    if (c.x == 0 || c.y == 0 || c.x == sz.x - 1 || c.y == sz.y - 1) r = uPrm.x;
    if (r >= 1. && s.r < 1.) b = uClock;
  }
  /* 押したところに、六方向へ腕を出した小さな結晶を置く */
  for (int i = 0; i < 4; i++) {
    vec4 sd = uSeed[i];
    if (sd.z <= 0.) continue;
    vec2 d = (wp - sd.xy) / cw;
    float rr = length(d);
    if (rr >= sd.z) continue;
    float off = abs(cos(atan(d.y, d.x) * 3.)) * rr;
    if (off < 1.25 - rr * .05 || rr < 1.8 || (abs(fract(rr / 4.) - .5) < .14 && off < rr * .42 && rr > 3.)) { if (r < 1.) b = uClock; r = max(r, 1.); }
  }
  /* なぞったところは水蒸気が増えて、そちら側の枝がよく伸びる */
  if (uVap.w > 0. && !rec && r < .96) {
    float dv = length(wp - uVap.xy) / uVap.z;
    if (dv < 1.) r = min(r + uVap.w * (1. - dv * dv), .96);
  }
  return vec4(r, rec ? 1. : 0., b, r >= 1. ? 1. : 0.);
}`
  }],
  frag: `
uniform float uMelt;   // 0 = 育っている … 1 = 溶けきった
uniform float uBeta;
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
  float body = smoothstep(.22, .55, f);
  /* 光はゆっくり回る。面の傾きで明るさが変わり、縁がきらめく */
  float la = uT * .13 + 1.;
  vec3 L = normalize(vec3(cos(la), sin(la), .75));
  vec3 n = normalize(vec3(-grad * 1.25, 1.));
  float dif = dot(n, L);
  float spec = pow(max(dot(n, normalize(L + vec3(0., 0., 1.))), 0.), 26.);
  /* 氷の色: 凍った時期ごとに、淡い水色と藤色の層になる。芯は青く深い */
  float band = .5 + .5 * sin(TAU * (a0 * 4.5 + .15 * sn2(xy * .01)));
  vec3 col = mix(uPal[3], uPal[4], band * .75);
  col = mix(col, uPal[2], smoothstep(.75, 1., f) * .5);
  float edge = smoothstep(.15, .7, length(grad));
  vec3 c = col * (.42 + .5 * max(dif, 0.) + .25 * f);
  c += uPal[5] * spec * 1.5 * edge + uPal[6] * edge * max(dot(normalize(grad + 1e-4), -L.xy), 0.) * .7;
  /* 面の上を走る細かなきらめき */
  float tw = step(.985, h21(floor(xy / 2.2))) * (.5 + .5 * sin(uT * 2.3 + h21(floor(xy / 2.2) + 9.) * 40.));
  c += uPal[6] * tw * 1.6 * smoothstep(.5, 1., f);
  c *= body;
  /* 水蒸気のもや。結晶のそばは吸われて暗い */
  float mist = smoothstep(uBeta * .55, uBeta * 1.05, vap) * (1. - body);
  vec3 bgc = uPal[1] * mist * (.35 + .5 * fbm2(p * 1.5 + uT * .02)) + uPal[2] * .05 * smoothstep(uBeta, .96, vap);
  /* 結晶のまわりの淡い光 */
  bgc += uPal[2] * smoothstep(.0, .25, f) * (1. - body) * .22;
  float tg = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 9000.) * uPtr.w;
  bgc += uPal[3] * tg * .035;
  return vec4(c * .93 + bgc, body * .93);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, def = PULSE.defs.crystal;
    var unit = Math.max(0.7, Math.min(1.5, Math.min(W, H) / 720));
    /* 形の種類: まわりの水蒸気と凍る速さで、枝の細さが決まる。st は 1 フレームに進める回数 */
    var FERN = [{ b: 0.4, g: 0.001, st: 10 }, { b: 0.35, g: 0.0015, st: 12 }], PLATE = [{ b: 0.5, g: 0.02, st: 4 }, { b: 0.62, g: 0.012, st: 5 }];
    var CYCLE = [FERN[0], PLATE[0], FERN[1], PLATE[1]], cyc = 0, prm = CYCLE[0];
    var phase = 0, pt = 0, tg = 0, melt = 0, run = 1, first = true;
    var seeds = new Float32Array(16), out = new Float32Array(16), ns = 0, vap = [0, 0, 0, 0];
    var Rlim = Math.min(W * 0.866, H) * 0.46, TG = 34;
    function pick() {
      var f = S.k.form;
      prm = f === 1 ? FERN[(Math.random() * 2) | 0] : f === 2 ? PLATE[(Math.random() * 2) | 0] : CYCLE[cyc++ % 4];
    }
    function restart() { pick(); S.resetSim('ice'); phase = 0; pt = 0; tg = 0; melt = 0; }
    pick();

    /* 奥に降る、ぼやけた雪 */
    var NS = 46, sx = new Float32Array(NS), sy = new Float32Array(NS), sr = new Float32Array(NS), sp = new Float32Array(NS);
    for (var i = 0; i < NS; i++) { sx[i] = Math.random() * W; sy[i] = Math.random() * H; sr[i] = S.rand(5, 26) * unit; sp[i] = S.rand(0, 6.28); }
    /* きらめきの粒 */
    var PN = 260, px = new Float32Array(PN), py = new Float32Array(PN), pvx = new Float32Array(PN), pvy = new Float32Array(PN), pl = new Float32Array(PN), pm = new Float32Array(PN), np = 0;
    function spark(x, y, v, life) {
      var q = np < PN ? np++ : (Math.random() * PN) | 0, a = Math.random() * 6.2832, sv = v * (0.2 + Math.random() * 0.8);
      px[q] = x; py[q] = y; pvx[q] = Math.cos(a) * sv; pvy[q] = Math.sin(a) * sv; pl[q] = pm[q] = life * (0.6 + Math.random() * 0.6);
    }
    var last = {};

    return {
      frame: function (dt) {
        var i;
        pt += dt;
        if (phase === 0) {
          /* 育つ。出だしだけ急いで、すぐに形が見えるようにする */
          tg += dt * (0.4 + S.k.speed);
          run = 1;
          def.sims[0].steps = Math.round(prm.st * (pt < 1.6 ? 5 : 0.45 + S.k.speed * 0.9));
          if (tg > TG) { phase = 1; pt = 0; }
        } else if (phase === 1) {
          run = 0; def.sims[0].steps = 1;
          if (pt > 4) { phase = 2; pt = 0; }
        } else {
          /* 新しく凍ったところから順に溶けて、次の結晶が育ちはじめる */
          melt = Math.min(1, pt / 5.5);
          if (Math.random() < dt * 26) { var a = Math.random() * 6.2832, r = Math.sqrt(Math.random()) * Rlim * (1.05 - melt); spark(W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r, 26, 2.2); }
          if (pt > 5.7) { restart(); S.ping(W / 2, H / 2, 0.35); }
        }
        first = false;

        var c3 = S.pal[3], c4 = S.pal[4], wh = S.pal[6];
        for (i = 0; i < NS; i++) {
          sp[i] += dt * 0.5;
          sy[i] += (9 + sr[i] * 0.9) * dt; sx[i] += Math.sin(sp[i]) * 7 * dt - 4 * dt;
          if (sy[i] > H + 40) { sy[i] = -40; sx[i] = Math.random() * W; }
          if (sx[i] < -40) sx[i] = W + 40;
          g.dot(sx[i], sy[i], sr[i], i & 1 ? c3 : c4, 0.035 + 0.02 * Math.sin(sp[i] * 1.7));
        }
        for (i = 0; i < np; i++) {
          pl[i] -= dt;
          if (pl[i] <= 0) { np--; px[i] = px[np]; py[i] = py[np]; pvx[i] = pvx[np]; pvy[i] = pvy[np]; pl[i] = pl[np]; pm[i] = pm[np]; i--; continue; }
          var dr = Math.pow(0.12, dt);
          pvx[i] *= dr; pvy[i] = pvy[i] * dr - 5 * dt;
          px[i] += pvx[i] * dt; py[i] += pvy[i] * dt;
          var fa = pl[i] / pm[i], tw = 0.6 + 0.4 * Math.sin(pl[i] * 9 + i);
          g.dot(px[i], py[i], 5 * unit, c3, 0.28 * fa * tw); g.dot(px[i], py[i], 1.6 * unit, wh, 0.9 * fa * tw, 0);
        }
        /* 押さえているあいだ、指のまわりの水蒸気が増える */
        vap[3] = 0;
        if (S.ptr.length) {
          var p = S.ptr[0];
          vap[0] = p.x; vap[1] = p.y; vap[2] = 95 * unit; vap[3] = 0.02 / Math.max(1, def.sims[0].steps) * (run ? 1 : 0.4);
          for (i = 0; i < S.ptr.length; i++) g.dot(S.ptr[i].x, S.ptr[i].y, 60 * unit, c3, 0.07);
        }
      },
      /* 渡したら空にする */
      uniforms: function () {
        out.set(seeds); seeds.fill(0); ns = 0;
        return { uRun: run, uPrm: [prm.b, prm.g, Rlim], uClock: Math.min(1, tg / TG), uSeed: out, uVap: vap, uMelt: melt, uBeta: prm.b };
      },
      down: function (p) {
        if (ns < 4) { seeds.set([p.x, p.y, S.rand(9, 13), 0], ns * 4); ns++; }
        last[p.id] = { x: p.x, y: p.y };
        for (var i = 0; i < 16; i++) spark(p.x, p.y, 150 * unit, 1.3);
      },
      drag: function (p) {
        var l = last[p.id];
        if (!l) return;
        var d = Math.hypot(p.x - l.x, p.y - l.y);
        if (d > 16) { spark(p.x, p.y, 50 * unit, 1); }
        /* なぞった跡に、小さな結晶が点々とできる */
        if (d > 64 * unit) { if (ns < 4) { seeds.set([p.x, p.y, S.rand(5, 8), 0], ns * 4); ns++; } l.x = p.x; l.y = p.y; }
      },
      up: function (p) { delete last[p.id]; },
      set: function (k) {
        if (k === 'melt' && phase < 2) { phase = 2; pt = 0; }
        if (k === 'form' && phase < 2) { phase = 2; pt = 0; }
      },
      end: function () { def.sims[0].steps = 8; }
    };
  }
});
