/* SYMICON — 回転対称のカオス模様。1 つの点を式で跳ねさせ、落ちた回数を格子に数える（JS）。
   その濃さを シェーダー で金細工のように浮き彫りにして描く。奥には同じ模様を大きく薄く敷く */
PULSE.piece('symicon', {
  pal: ['#070306', '#2b0712', '#9a1b2e', '#e58a1c', '#ffd56a', '#fff7dc'],
  look: { bloom: 0.75, thr: 0.74, grain: 0.035, vig: 0.4 },
  music: { mood: 'glass', touch: 'bell' },
  bg: 'flat',
  tex: ['den'],
  ctl: [
    { k: 'spin', label: 'SPIN', v: 0.35 },
    { k: 'drift', label: 'DRIFT', v: 0.5 },
    { k: 'next', label: 'NEXT', act: true }
  ],
  frag: `
uniform vec4 uView;     // 回転の cos, sin, 模様の半径（p 座標）, 濃さの平均
uniform vec4 uLens;     // 指: x, y（p 座標）, 強さ
uniform vec4 uRing[4];  // 押した所から広がる輪: x, y（p 座標）, 半径, 強さ
uniform float uG;       // 格子の辺の数
float den(vec2 q) {
  vec2 t = (q * .5 + .5) * uG - .5, i = floor(t), f = fract(t);
  if (i.x < 0. || i.y < 0. || i.x > uG - 2. || i.y > uG - 2.) return 0.;
  ivec2 I = ivec2(i);
  float a = texelFetch(u_den, I, 0).r, b = texelFetch(u_den, I + ivec2(1, 0), 0).r;
  float c = texelFetch(u_den, I + ivec2(0, 1), 0).r, d = texelFetch(u_den, I + ivec2(1, 1), 0).r;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float tone(float D) { return log(1. + D / uView.w * 4.) / 3.7; }
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 指の下はふくらませ、押した所からは輪が広がって模様をゆらす */
  vec2 l = p - uLens.xy;
  float lw = exp(-dot(l, l) / .075) * uLens.z;
  vec2 ps = p - l * lw * .5;
  float glow = 0.;
  for (int i = 0; i < 4; i++) {
    vec4 r = uRing[i];
    if (r.w <= 0.) continue;
    vec2 e = p - r.xy;
    float d = length(e), w = exp(-pow((d - r.z) / .07, 2.)) * r.w;
    ps -= e / max(d, 1e-4) * w * .05;
    glow += w;
  }
  mat2 R = mat2(uView.x, -uView.y, uView.y, uView.x);
  vec2 q = R * ps / uView.z;
  float e = 2.4 / uG;
  float v = tone(den(q));
  vec2 gr = vec2(tone(den(q + vec2(e, 0.))) - tone(den(q - vec2(e, 0.))), tone(den(q + vec2(0., e))) - tone(den(q - vec2(0., e))));
  gr = gr * R;                       // 光の向きは画面に固定する
  /* 奥: 同じ模様を大きく、暗く */
  vec2 qb = mat2(uView.x, uView.y, -uView.y, uView.x) * p / (uView.z * 2.7);
  float vb = tone(den(qb));
  vec3 c = uPal[0] + uPal[1] * (.6 + 1.6 * vb) * smoothstep(.0, .45, vb) + uPal[2] * .16 * vb * vb;
  c *= 1. - .75 * smoothstep(.02, .2, v);
  /* 濃さを色に: 少ない所は深い赤、多い所ほど金から白へ */
  float t = sat(v);
  vec3 m = t < .3 ? mix(uPal[1], uPal[2], t / .3) : t < .58 ? mix(uPal[2], uPal[3], (t - .3) / .28) : t < .82 ? mix(uPal[3], uPal[4], (t - .58) / .24) : mix(uPal[4], uPal[5], (t - .82) / .18);
  float sh = dot(gr, normalize(vec2(-.6, -.8))) * 7.;
  m *= smoothstep(.02, .14, v) * (.72 + .55 * clamp(sh, -1., 1.));
  m += uPal[5] * pow(sat(sh), 3.) * .55 * smoothstep(.25, .6, v);
  m += uPal[4] * .5 * pow(sat(v - .8) * 4., 2.);
  /* 指の下と輪の上は明るく */
  m *= 1. + lw * 1.5 + glow * 1.6;
  c += m;
  c += uPal[3] * (lw * .05 + glow * .05);
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, mn = Math.min(W, H), g = S.g;
    /* z' = (λ + α|z|² + β Re(zⁿ) + iω) z + γ z̄ⁿ⁻¹。面がよく埋まる組だけ。d は係数を揺らしてよい幅（広げると点が数か所に固まる） */
    var ICONS = [
      { n: 6, l: -2.7, a: 5, b: 1.5, g: 1, w: 0, d: 0.1 },
      { n: 3, l: 1.56, a: -1, b: 0.1, g: -0.82, w: 0, d: 0.6 },
      { n: 5, l: 2.6, a: -2, b: 0, g: -0.5, w: 0, d: 0.35 },
      { n: 5, l: -2.5, a: 5, b: -1.9, g: 1, w: 0.188, d: 0.03 },
      { n: 23, l: 2.409, a: -2.5, b: 0, g: 0.9, w: 0, d: 0.2 },
      { n: 9, l: -2.05, a: 3, b: -16.79, g: 1, w: 0, d: 0.03 },
      { n: 5, l: -2.34, a: 2, b: 0.2, g: 0.1, w: 0, d: 1 },
      { n: 4, l: -1.86, a: 2, b: 0, g: 1, w: 0.1, d: 1 },
      { n: 16, l: 2.39, a: -2.5, b: -0.1, g: 0.9, w: -0.15, d: 1 },
      { n: 6, l: -2.42, a: 1, b: -0.04, g: 0.14, w: 0.088, d: 0.2 },
      { n: 5, l: -1.806, a: 1.806, b: 0, g: 1, w: 0, d: 0.6 },
      { n: 5, l: -2.32, a: 2.32, b: 0, g: 0.75, w: 0, d: 1 },
      { n: 6, l: -2.6, a: 4, b: 1, g: 1, w: 0, d: 1 }
    ];
    var zx = 0.01, zy = 0.003, warm = 0;
    /* 模様の大きさ（点の 99.5% が入る半径）を先に測る */
    ICONS.forEach(function (ic) {
      var x = 0.01, y = 0.003, rs = [];
      for (var i = 0; i < 20000; i++) {
        var r2 = x * x + y * y, pr = 1, pi = 0;
        if (r2 > 100 || r2 !== r2) { x = 0.02; y = 0.01; continue; }
        for (var k = 1; k < ic.n; k++) { var tt = pr * x - pi * y; pi = pr * y + pi * x; pr = tt; }
        var s = ic.l + ic.a * r2 + ic.b * (pr * x - pi * y), nx = s * x - ic.w * y + ic.g * pr;
        y = s * y + ic.w * x - ic.g * pi; x = nx;
        if (i > 300) rs.push(Math.sqrt(x * x + y * y));
      }
      rs.sort(function (a, b) { return a - b; });
      ic.r = rs[Math.floor(rs.length * 0.995)] || 1;
    });
    var idx = Math.floor(Math.random() * ICONS.length), cur = ICONS[idx], rr = cur.r;
    var G = mn < 520 ? 448 : 640, D = new Float32Array(G * G), mean = 1, budget = mn < 520 ? 150000 : 260000;
    var CS = new Float32Array(24), SN = new Float32Array(24);
    var t = S.rand(0, 100), rot = 0, spinV = 0, age = 0, driftK = 1, frameN = 0;
    var lens = { x: 0, y: 0, s: 0, id: -1 }, rings = [], uRing = new Float32Array(16), uView = new Float32Array(4), uLens = new Float32Array(4);
    var NSP = 260, SX = new Float32Array(NSP), SY = new Float32Array(NSP);

    function pick(i) {
      idx = (i + ICONS.length) % ICONS.length; cur = ICONS[idx]; age = 0; driftK = 1;
      for (var k = 0; k < cur.n; k++) { CS[k] = Math.cos(k * 6.283185307 / cur.n); SN[k] = Math.sin(k * 6.283185307 / cur.n); }
    }
    pick(idx);

    /* 点を跳ねさせて、回した写し（と鏡写し）ごと格子に数える */
    function scatter(cnt, D, G, CS, SN, lam, alp, bet, gam, omg, n, sc, mirror) {
      var X = zx, Y = zy, h = G / 2, esc = 0, sp = 0;
      for (var i = 0; i < cnt; i++) {
        var r2 = X * X + Y * Y;
        if (r2 > 100 || r2 !== r2) { X = (Math.random() - 0.5) * 0.2; Y = (Math.random() - 0.5) * 0.2; warm = 40; esc++; continue; }
        var pr = 1, pi = 0;
        for (var k = 1; k < n; k++) { var tt = pr * X - pi * Y; pi = pr * Y + pi * X; pr = tt; }
        var s = lam + alp * r2 + bet * (pr * X - pi * Y), nx = s * X - omg * Y + gam * pr;
        Y = s * Y + omg * X - gam * pi; X = nx;
        if (warm > 0) { warm--; continue; }
        var u = X * sc, v = Y * sc;
        if (u * u + v * v > h * h * 0.98) continue;
        for (k = 0; k < n; k++) {
          var ux = u * CS[k] - v * SN[k], uy = u * SN[k] + v * CS[k], ix = (h + ux) | 0;
          D[((h + uy) | 0) * G + ix] += 1;
          if (mirror) D[((h - uy) | 0) * G + ix] += 1;
        }
        if (sp < NSP && (i & 3) === 0) { SX[sp] = X; SY[sp] = Y; sp++; }
      }
      zx = X; zy = Y;
      return esc;
    }
    function decay(D, k) {
      var s = 0, c = 0;
      for (var i = 0, n = D.length; i < n; i++) { var v = D[i] * k; D[i] = v; if (v > 0.5) { s += v; c++; } }
      return c > 200 ? s / c : -c;
    }
    function ring(x, y, pw) { rings.push({ x: x, y: y, r: 0.02, pw: pw }); if (rings.length > 4) rings.shift(); }
    function px2p(x, y) { return [(x - W / 2) * 2 / mn, (y - H / 2) * 2 / mn]; }

    return {
      frame: function (dt) {
        t += dt; age += dt; frameN++;
        /* 係数を少しだけ揺らして、形をゆっくり変える */
        var d = S.k.drift * 2 * driftK * cur.d;
        var lam = cur.l + d * 0.016 * Math.sin(t * 0.11), bet = cur.b + d * 0.014 * Math.sin(t * 0.083 + 1.3), gam = cur.g + d * 0.014 * Math.sin(t * 0.067 + 2.1);
        rr += (cur.r - rr) * Math.min(1, dt * 1.5);
        var m = decay(D, Math.pow(0.42, dt));
        var mirror = cur.w === 0, copies = cur.n * (mirror ? 2 : 1), cnt = Math.floor(budget / copies) + 2000;
        var esc = scatter(cnt, D, G, CS, SN, lam, cur.a, bet, gam, cur.w, cur.n, G * 0.5 * 0.94 / rr, mirror);
        /* 点が逃げるなら揺らしを弱める。数か所に固まったら次の模様へ */
        if (esc > cnt * 0.01) driftK = Math.max(0, driftK - 0.1); else driftK = Math.min(1, driftK + 0.002);
        if (m > 0) mean += (m - mean) * 0.2;
        else if (age > 2) { if (driftK > 0) { driftK = 0; zx = 0.01 + Math.random() * 0.05; zy = 0.003; warm = 200; } else pick(idx + 1); }
        if (age > 22) { pick(idx + 1 + Math.floor(Math.random() * 3)); S.ping(W / 2, H / 2, 0.3); }
        S.tex('den', G, G, D, { fmt: 'r32f', linear: false });

        spinV *= Math.pow(0.25, dt);
        rot += (0.02 + S.k.spin * 0.16) * dt + spinV * dt;

        lens.s += ((lens.id >= 0 ? 1 : 0) - lens.s) * Math.min(1, dt * (lens.id >= 0 ? 12 : 1.5));
        uRing.fill(0);
        for (var i = rings.length - 1; i >= 0; i--) {
          var r = rings[i]; r.r += dt * 0.55; r.pw *= Math.pow(0.4, dt);
          if (r.pw < 0.03) { rings.splice(i, 1); continue; }
        }
        for (i = 0; i < rings.length; i++) { uRing[i * 4] = rings[i].x; uRing[i * 4 + 1] = rings[i].y; uRing[i * 4 + 2] = rings[i].r; uRing[i * 4 + 3] = rings[i].pw; }

        /* いま跳ねている点を、手前で金の粒として光らせる */
        var cs = Math.cos(rot), sn = Math.sin(rot), sc = mn * 0.5 * (W >= H ? 1.04 : 1.05) * 0.94 / rr;
        for (i = 0; i < NSP; i++) {
          var k = (i * 7) % cur.n, x = SX[i] * CS[k] - SY[i] * SN[k], y = SX[i] * SN[k] + SY[i] * CS[k];
          g.dot(W / 2 + (x * cs - y * sn) * sc, H / 2 + (x * sn + y * cs) * sc, 1.6, S.pal[i % 3 ? 4 : 5], 0.3);
        }
        if (lens.s > 0.02) g.dot(lens.x, lens.y, mn * 0.12, S.pal[3], 0.05 * lens.s);
      },
      uniforms: function () {
        uView[0] = Math.cos(rot); uView[1] = Math.sin(rot); uView[2] = W >= H ? 1.04 : 1.05; uView[3] = mean;
        var q = px2p(lens.x, lens.y);
        uLens[0] = q[0]; uLens[1] = q[1]; uLens[2] = lens.s;
        return { uView: uView, uLens: uLens, uRing: uRing, uG: G };
      },
      down: function (p) {
        var q = px2p(p.x, p.y);
        ring(q[0], q[1], 1);
        if (lens.id < 0) { lens.id = p.id; lens.x = p.x; lens.y = p.y; }
      },
      drag: function (p) {
        if (p.id !== lens.id) return;
        lens.x = p.x; lens.y = p.y;
        /* 中心のまわりをなぞった分だけ、模様が回る */
        var rx = p.x - W / 2, ry = p.y - H / 2, r2 = rx * rx + ry * ry;
        if (r2 > 900) spinV += (rx * p.dy - ry * p.dx) / r2 * 2.2;
        spinV = Math.max(-3, Math.min(3, spinV));
      },
      up: function (p) { if (p.id === lens.id) { lens.id = -1; var q = px2p(p.x, p.y); ring(q[0], q[1], 0.6); } },
      set: function (k) { if (k === 'next') pick(idx + 1); }
    };
  }
});
