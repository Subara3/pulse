/* FOAM — 押し合う泡。泡の中心と大きさは JS で動かし、曲がった膜と石けん膜の色は シェーダー で描く */
PULSE.piece('foam', {
  pal: ['#02040c', '#0a1538', '#ff5aa8', '#3fd8ff', '#ffe27a', '#ffffff'],
  look: { bloom: 1.0, thr: 0.7, grain: 0.03, vig: 0.4 },
  music: { mood: 'rain', touch: 'drop' },
  tex: ['site'],
  ctl: [
    { k: 'pace', label: 'PACE', v: 0.4 },
    { k: 'froth', label: 'FROTH', v: 0.45 },
    { k: 'fresh', label: 'FRESH', act: true }
  ],
  /* 粗いマス目ごとに、近い泡を 4 つ選んでおく */
  sims: [{
    name: 'near', scale: 0.25, max: 480, filter: 'nearest',
    frag: `
uniform float uN;
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec4 best = vec4(1e9), idx = vec4(0.);
  int n = int(uN);
  for (int i = 0; i < 128; i++) {
    if (i >= n) break;
    vec4 c = texelFetch(u_site, ivec2(i, 0), 0);
    float d = length(xy - c.xy) - c.z, f = float(i);
    if (d < best.x) { best = vec4(d, best.xyz); idx = vec4(f, idx.xyz); }
    else if (d < best.y) { best.yzw = vec3(d, best.yz); idx.yzw = vec3(f, idx.yz); }
    else if (d < best.z) { best.zw = vec2(d, best.z); idx.zw = vec2(f, idx.z); }
    else if (d < best.w) { best.w = d; idx.w = f; }
  }
  return idx;
}`
  }],
  frag: `
/* 膜の厚さ → 色。桃 → 水色 → 金と巡り、あいだに暗い帯がはさまる */
vec3 irid(float t) {
  float u = fract(t) * 3.;
  vec3 c = u < 1. ? mix(uPal[2], uPal[3], smoothstep(0., 1., u))
         : u < 2. ? mix(uPal[3], uPal[4], smoothstep(0., 1., u - 1.)) : mix(uPal[4], uPal[2], smoothstep(0., 1., u - 2.));
  return c * (.62 + .38 * cos(TAU * t * 3. + 1.));
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec4 id = texture(u_near, uv);
  float s1 = 1e9, s2 = 1e9, s3 = 1e9;
  vec4 a1 = vec4(0.), a2 = vec4(0.), a3 = vec4(0.);
  int i1 = 0;
  for (int j = 0; j < 4; j++) {
    int i = int(id[j] + .5);
    vec4 a = texelFetch(u_site, ivec2(i, 0), 0);
    float sd = length(xy - a.xy) - a.z;
    if (sd < s1) { s3 = s2; a3 = a2; s2 = s1; a2 = a1; s1 = sd; a1 = a; i1 = i; }
    else if (sd < s2) { s3 = s2; a3 = a2; s2 = sd; a2 = a; }
    else if (sd < s3) { s3 = sd; a3 = a; }
  }
  vec4 b1 = texelFetch(u_site, ivec2(i1, 1), 0);
  vec2 u1 = normalize(xy - a1.xy + 1e-4), u2 = normalize(xy - a2.xy + 1e-4), u3 = normalize(xy - a3.xy + 1e-4);
  vec2 g12 = u2 - u1, g13 = u3 - u1;
  float l12 = max(length(g12), .22), l13 = max(length(g13), .22);
  float d12 = min((s2 - s1) / l12, 300.), d13 = min((s3 - s1) / l13, 300.);
  /* 膜までの距離。3 つの泡が出会う角は丸くなる */
  float d = max(-8. * log(exp(-d12 / 8.) + exp(-d13 / 8.)), 0.);
  float R = max(a1.z, 14.), e = d / R;

  /* 奥に沈んだ、もう 1 枚の泡 */
  vec3 vv = voro(p * 2.7 + vec2(uT * .012, -uT * .009));
  vec3 c = uPal[1] * smoothstep(.3, 0., vv.y) * .6;
  /* 泡の丸みに沿って、石けん膜の色が流れる */
  float rr = min(length(xy - a1.xy) / R, 1.4);
  float ph = rr * rr * .16 + .95 * fbm2(xy * .0032 + a1.w * 17. + vec2(uT * .03, -uT * .022)) + a1.w * 5. + uT * .03;
  vec3 ir = irid(ph);
  float rimw = pow(1. - sat(e * 1.5), 3.);
  c += ir * (.035 + .34 * rimw);
  /* つや: 泡を丸い屋根と見て、左上の縁と右下の縁に光を置く */
  float slope = 1.7 * pow(1. - sat(e * 2.1), 2.);
  vec3 N = normalize(vec3(u1 * slope, 1.));
  float sp = pow(max(dot(N, normalize(vec3(-.5, -.62, 1.25))), 0.), 90.);
  float sp2 = pow(max(dot(N, normalize(vec3(.5, .62, 1.25))), 0.), 50.);
  c += uPal[5] * sp * .8 + uPal[3] * sp2 * .28;
  vec2 q = (xy - a1.xy) / R - vec2(-.3, -.36);
  c += uPal[5] * exp(-dot(q, q) / .012) * .3 * smoothstep(18., 44., a1.z);
  /* 膜 */
  float core = smoothstep(2.3, .9, d), halo = exp(-d / 5.);
  c += mix(ir, uPal[5], .22) * core * .95 + ir * halo * .14;
  /* 押されている泡と、生まれたての泡 */
  c += uPal[3] * b1.x * (.04 + .5 * halo + .3 * rimw) + uPal[5] * b1.x * core * .5 + uPal[4] * b1.y * (halo * .5 + rimw * .25);
  return vec4(c, 0.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, NMAX = 128, M = 40, A = (W + 2 * M) * (H + 2 * M);
    var sites = [], held = {}, data = new Float32Array(NMAX * 8), pingT = 0, burstT = 0;

    var unit = Math.max(0.55, Math.min(1.2, Math.min(W, H) / 720));
    function want() { return Math.max(18, Math.min(104, Math.round(W * H / ((30000 - S.k.froth * 19000) * unit * unit)))); }
    function mk(x, y, r) { return { x: x, y: y, r: r, w: r, seed: Math.random(), infl: 0, hold: false, flash: 0, dying: false }; }
    /* ほかの泡に、中心までおおわれる重さ。これより小さければ、その泡は見えない */
    function cover(a) {
      var m = -1e9;
      for (var i = 0; i < sites.length; i++) {
        var b = sites[i];
        if (b !== a) m = Math.max(m, b.w - Math.hypot(a.x - b.x, a.y - b.y));
      }
      return m;
    }
    /* 重なった泡を押し離す。小さい泡のほうがよく動く */
    function relax(k) {
      var n = sites.length;
      for (var i = 0; i < n; i++) {
        var a = sites[i], ra = Math.max(a.w, 0);
        for (var j = i + 1; j < n; j++) {
          var b = sites[j], rb = Math.max(b.w, 0), lim = (ra + rb) * 0.96;
          var dx = b.x - a.x, dy = b.y - a.y;
          if (dx > lim || dx < -lim || dy > lim || dy < -lim) continue;
          var d = Math.sqrt(dx * dx + dy * dy) || 0.01;
          if (d >= lim) continue;
          var o = (lim - d) * k / d, ma = a.hold ? 0 : rb / (ra + rb + 0.01), mb = b.hold ? 0 : 1 - rb / (ra + rb + 0.01);
          a.x -= dx * o * ma; a.y -= dy * o * ma; b.x += dx * o * mb; b.y += dy * o * mb;
        }
      }
    }
    function fresh() {
      var n = want(), mean = Math.sqrt(A / (Math.PI * n));
      sites.length = 0; held = {};
      for (var i = 0; i < n; i++) sites.push(mk(S.rand(-M, W + M), S.rand(-M, H + M), mean * S.rand(0.45, 1.6)));
      for (i = 0; i < 50; i++) relax(0.3);
    }
    /* 大きくなりすぎた泡の中に、小さな泡がまとまって湧く */
    function burst(a, mean) {
      var k = 4 + Math.floor(Math.random() * 3), a0 = Math.random() * 6.28;
      for (var i = 0; i < k && sites.length < NMAX; i++) {
        var ang = a0 + i * 6.283 / k, dist = Math.max(a.w, 10) * S.rand(0.28, 0.5);
        var s = mk(a.x + Math.cos(ang) * dist, a.y + Math.sin(ang) * dist, mean * S.rand(0.4, 0.62));
        s.w = a.w - dist - 2; s.flash = 1;
        sites.push(s);
      }
      a.r *= 0.74;
      S.ping(a.x, a.y, 0.3);
    }
    fresh();

    return {
      frame: function (dt) {
        var pace = 0.3 + S.k.pace * 1.7, i, a, sum = 0, cnt = 0, area = 0, big = null;
        for (i = 0; i < sites.length; i++) { a = sites[i]; if (!a.dying) { sum += a.r; cnt++; } }
        var mean = sum / Math.max(1, cnt), n0 = want();
        /* 大きい泡は育ち、小さい泡は縮んで消える */
        for (i = 0; i < sites.length; i++) {
          a = sites[i];
          if (a.dying) continue;
          a.r += dt * pace * 1.5 * (a.r / mean - 1) * (cnt > n0 * 0.9 ? 1 : 0.4);
          if (a.r < mean * 0.36 && !a.hold && cnt > n0 * 0.7) { a.dying = true; continue; }
          if (!big || a.r > big.r) big = a;
          a.infl += ((a.hold ? 1 : 0) - a.infl) * Math.min(1, dt * (a.hold ? 2.6 : 1.4));
          a.flash = Math.max(0, a.flash - dt * 0.45);
          var re = a.r * (1 + a.infl * 1.3);
          area += Math.PI * re * re;
        }
        burstT -= dt;
        if (big && burstT < 0 && cnt < n0 * 1.25 && (big.r > mean * 1.95 || cnt < n0 * 0.82)) { burst(big, mean); burstT = 1.4 / pace; }
        var sc = Math.sqrt(A * 0.9 / Math.max(1, area));
        for (i = sites.length - 1; i >= 0; i--) {
          a = sites[i];
          if (a.dying) {
            a.w -= dt * 55;
            if (a.w < cover(a) - 3) {
              if (pingT <= 0) { S.ping(a.x, a.y, 0.22); pingT = 3; }
              sites[i] = sites[sites.length - 1]; sites.pop();
            }
            continue;
          }
          var tg = a.r * (1 + a.infl * 1.3) * sc, dw = tg - a.w, lim = dt * 90;
          a.w += Math.max(-lim, Math.min(lim, dw * Math.min(1, dt * 5)));
          /* 水がゆっくり巡る */
          a.x += Math.sin(a.y * 0.006 + S.t * 0.13 + a.seed * 6) * 5 * dt * pace;
          a.y += Math.cos(a.x * 0.005 - S.t * 0.11 + a.seed * 4) * 4 * dt * pace;
          if (a.x < -M) a.x += (-M - a.x) * 0.2; if (a.x > W + M) a.x += (W + M - a.x) * 0.2;
          if (a.y < -M) a.y += (-M - a.y) * 0.2; if (a.y > H + M) a.y += (H + M - a.y) * 0.2;
        }
        pingT -= dt;
        for (i = 0; i < 5; i++) relax(0.3);
        data.fill(0);
        var n = Math.min(NMAX, sites.length);
        for (i = 0; i < n; i++) {
          a = sites[i];
          data[i * 4] = a.x; data[i * 4 + 1] = a.y; data[i * 4 + 2] = a.w; data[i * 4 + 3] = a.seed;
          data[(NMAX + i) * 4] = a.infl; data[(NMAX + i) * 4 + 1] = a.flash;
        }
        S.tex('site', NMAX, 2, data, { fmt: 'rgba32f', linear: false });
      },
      uniforms: function () { return { uN: Math.min(NMAX, sites.length) }; },
      /* 押さえた泡がふくらむ */
      down: function (p) {
        var best = null, bd = 1e9;
        for (var i = 0; i < sites.length; i++) {
          var a = sites[i], d = Math.hypot(p.x - a.x, p.y - a.y) - a.w;
          if (!a.dying && d < bd) { bd = d; best = a; }
        }
        if (best) { best.hold = true; held[p.id] = best; }
      },
      /* 指のまわりの泡が、膜ごとついてくる */
      drag: function (p) {
        for (var i = 0; i < sites.length; i++) {
          var a = sites[i], dx = a.x - p.px, dy = a.y - p.py, w = Math.exp(-(dx * dx + dy * dy) / 26000);
          a.x += p.dx * w; a.y += p.dy * w;
        }
      },
      up: function (p) { if (held[p.id]) held[p.id].hold = false; delete held[p.id]; },
      set: function (k) { if (k === 'fresh') fresh(); }
    };
  }
});
