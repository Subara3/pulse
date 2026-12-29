/* FROND — シダの芽。茎も葉も同じ「先から巻いた渦」で、根元から順にほどける。すべて光の層の塗り（bar）で描く */
PULSE.piece('frond', {
  /*     0 地      1 奥の紫   2 深い翠   3 若葉     4 銅       5 杏       6 露      7 臙脂 */
  pal: ['#060309', '#2b1238', '#0f6a58', '#8fe6a4', '#c9502c', '#ffb27a', '#fff3e0', '#6a1a34'],
  look: { bloom: 0.7, thr: 0.72, grain: 0.035, vig: 0.42 },
  music: { mood: 'wood', touch: 'pluck' },
  ctl: [
    { k: 'pace', label: 'PACE', v: 0.45 },
    { k: 'wind', label: 'WIND', v: 0.4 }
  ],
  frag: `
/* 奥でぼやけている、巻いた芽の影 */
float coilv(vec2 q, float r) {
  float d = length(q), a = atan(q.y, q.x) / TAU;
  float k = fract(d / r * 2.6 - a);
  return smoothstep(1.05, .85, d / r) * (.35 + .65 * smoothstep(.0, .35, k) * smoothstep(1., .65, k));
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float n = fbm2(p * 1.1 + vec2(uT * .015, 1.)), m = fbm2(p * 2.1 - uT * .012);
  vec3 c = mix(uPal[0], uPal[1] * .8, smoothstep(.25, .8, n) * (.4 + .6 * m));
  c += uPal[2] * .16 * smoothstep(.45, 1.1, uv.y + .3 * (m - .5));
  c += uPal[7] * .2 * smoothstep(.6, .0, length((p - vec2(.5, -.5)) * vec2(.6, 1.)));
  vec2 asp = uRes / min(uRes.x, uRes.y);
  for (int i = 0; i < 5; i++) {
    float fi = float(i), r = .2 + .16 * h11(fi + 2.);
    vec2 o = vec2((fi + .5) / 2.5 - 1., -.45 + .7 * h11(fi + 12.)) * asp + .02 * vec2(sin(uT * .3 + fi), 0.);
    vec2 q = (p - o) * rot(uT * .02 + fi * 2.);
    float st = smoothstep(.035, .01, abs(p.x - o.x - r * .9 + .1 * (p.y - o.y))) * step(o.y, p.y);
    c += mix(uPal[1], uPal[7], h11(fi + 5.)) * (.22 * coilv(q, r) + .1 * st);
  }
  return vec4(c, 1.);
}`,
  make: function (S) {
    var g = S.g, top = S.top, W = S.W, H = S.H, TAU = Math.PI * 2, rnd = S.rand, pal = S.pal;
    var M = Math.min(W, H), i, j, k;
    function sm(t) { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
    var N = 46;      // 茎の節
    var PN = 17;     // 葉 1 枚の節
    var col = [0, 0, 0], col2 = [0, 0, 0], dark = [0.003, 0.002, 0.004];
    function tint(out, u, br) {   // u: 0=巻いている（銅） 1=開いた（若葉）
      var a = u < 0.5 ? pal[4] : pal[2], b = u < 0.5 ? pal[2] : pal[3], t = u < 0.5 ? u * 2 : (u - 0.5) * 1.5;
      for (var q = 0; q < 3; q++) out[q] = (a[q] + (b[q] - a[q]) * t) * br;
      return out;
    }
    /* 生える場所。横長なら下の辺に並べ、縦長でも画面を埋めるよう左右からも出す */
    var slots = [], wide = W > H;
    if (wide) {
      var n = Math.max(5, Math.round(W / H * 4.4));
      for (i = 0; i < n; i++) slots.push({ x: (i + 0.5) / n * W, y: H + 12, a: -Math.PI / 2 + (0.5 - (i + 0.5) / n) * 0.35, L: H * (i % 2 ? 0.98 : 1.24), z: i % 2 });
    } else {
      [[0.1, 1.02, 0.12, 1.3, 0], [0.52, 1.02, 0, 1.75, 0], [0.94, 1.02, -0.12, 1.15, 0], [0.3, 1.02, 0.03, 0.85, 1], [0.75, 1.02, -0.05, 0.95, 1], [-0.03, 0.47, 0.75, 1, 0], [1.03, 0.3, -0.85, 0.95, 0]].forEach(function (q) {
        slots.push({ x: q[0] * W, y: q[1] * H, a: -Math.PI / 2 + q[2], L: q[3] * W * 1.08, z: q[4] });
      });
    }
    function sprout(s, first, idx) {
      s.t = first ? [0.3, 0.55, 0.12, 0.42, 0.75, 0.2, 0.36, 0.05][idx % 8] : 0;
      s.len = s.L * rnd(0.88, 1.1); s.dir = s.dir ? (Math.random() < 0.5 ? 1 : -1) : (s.x < W * 0.5 ? 1 : -1);
      s.a0 = s.a + rnd(-0.1, 0.1); s.ph = rnd(0, TAU); s.life = 0; s.fade = first ? 1 : 0;
      s.back = s.back || new Float32Array(N); s.back.fill(0); s.bv = 0;
      s.X = s.X || new Float32Array(N + 1); s.Y = s.Y || new Float32Array(N + 1); s.A = s.A || new Float32Array(N + 1);
    }
    slots.forEach(function (s, q) { sprout(s, true, q); });
    slots.sort(function (a, b) { return b.z - a.z; });
    var press = {}, spores = [];
    function spore(x, y, v) {
      var a = rnd(0, TAU); spores.push({ x: x, y: y, vx: Math.cos(a) * v * Math.random(), vy: Math.sin(a) * v * Math.random(), t: 0, life: rnd(2, 5), c: Math.random() < 0.6 ? 5 : 3 });
      if (spores.length > 260) spores.shift();
    }
    function touch(x, y, r, pw) {
      slots.forEach(function (s) { for (var i = 0; i < N; i++) { var d = Math.hypot(s.X[i] - x, s.Y[i] - y); if (d < r) s.back[i] = Math.max(s.back[i], pw * sm(1.25 * (1 - d / r))); } });
    }
    /* 葉 1 枚。o: 開きぐあい 0..1。o の節目より先は渦のまま */
    function pinna(x, y, a, len, side, o, br, hot, fade) {
      var seg = len / PN * (0.45 + 0.55 * o), cx = x, cy = y, w0 = Math.max(1.1, len * 0.02), q, nx, ny;
      for (q = 0; q < PN; q++) {
        var u = q / PN, loc = sm((o * 1.45 - u) / 0.45);
        a += side * ((1 - loc) * Math.min(1.2, 1 / (0.15 * PN * (1.1 - u))) + loc * 0.03);
        var sl = seg * (1 - 0.35 * u) * (0.7 + 0.3 * loc);
        nx = cx + Math.cos(a) * sl; ny = cy + Math.sin(a) * sl;
        tint(col, loc * (0.62 + 0.38 * u), br * (0.6 + 0.5 * u));
        if (hot > 0.01) for (var h = 0; h < 3; h++) col[h] += (pal[5][h] * 1.1 - col[h]) * hot * 0.75;
        /* 小さな葉。開くほど横へ張り出す */
        var ll = len * 0.105 * Math.pow(Math.sin(Math.PI * (0.16 + 0.8 * u)), 0.8) * (0.45 + 0.55 * loc);
        if (ll > 1.2) for (var s = -1; s <= 1; s += 2) {
          var la = a + s * (0.5 + 0.62 * loc), lx = nx + Math.cos(la) * ll, ly = ny + Math.sin(la) * ll, b2 = s === side ? 0.62 : 1;
          col2[0] = col[0] * b2; col2[1] = col[1] * b2; col2[2] = col[2] * b2;
          g.bar(cx, cy, lx, ly, Math.max(1.5, sl * 0.5), col2, fade);
        }
        g.bar(cx, cy, nx, ny, w0 * (1 - 0.6 * u) + 0.5, loc > 0.5 ? pal[2] : pal[4], fade);
        cx = nx; cy = ny;
      }
      if (o < 0.8) g.dot(cx, cy, 3 + len * 0.03, pal[5], 0.28 * (1 - o) * fade * br);
    }

    return {
      frame: function (dt) {
        var i, k, q, s, id, wind = S.k.wind, rate = 1 / (62 - S.k.pace * 44);
        for (id in press) { var pr = press[id]; touch(pr.x, pr.y, M * 0.2, 1); }
        for (k = 0; k < slots.length; k++) {
          s = slots[k];
          s.t += dt * rate * (s.t > 1 ? 1.4 : 1);
          s.fade += ((s.t > 1.5 ? 0 : 1) - s.fade) * Math.min(1, dt * (s.t > 1.5 ? 0.9 : 1.2));
          if (s.t > 1.5 && s.fade < 0.02) { sprout(s, false); S.ping(s.x, H * 0.8, 0.2); }
          var rise = s.t < 0.12 ? 0.35 + 0.65 * sm(s.t / 0.12) : 1;
          /* 茎の形: ほどける境目 f より先は、きつく巻いた渦 */
          var f = Math.min(1.35, 0.2 + s.t * 0.86), seg = s.len / N, x = s.x, y = s.y, a = s.a0, br = s.z ? 0.42 : 1, fd = s.fade;
          var sway = Math.sin(S.t * 0.55 + s.ph) * 0.0045 * wind * 2 + Math.sin(S.t * 0.23 + s.x * 0.004) * 0.004 * wind;
          var opens = s.O || (s.O = new Float32Array(N + 1));
          s.X[0] = x; s.Y[0] = y; s.A[0] = a;
          for (i = 0; i < N; i++) {
            s.back[i] *= Math.exp(-dt * 0.3);
            var u = i / N, loc = sm((f - u) / 0.26 - s.back[i] * 0.42);
            opens[i] = loc;
            var curl = (1 - loc) * Math.min(1.05, 1 / (0.115 * N * (1.07 - u)));   // 残りの長さに比例して小さくなる渦
            a += s.dir * (curl + loc * (0.006 + 0.03 * u * u)) + sway * (1 + u * 2);
            var sl = seg * rise * (1 - 0.3 * u) * (0.8 + 0.2 * loc) * 1.12;
            x += Math.cos(a) * sl; y += Math.sin(a) * sl;
            s.X[i + 1] = x; s.Y[i + 1] = y; s.A[i + 1] = a;
          }
          var wd = s.len * 0.017;
          /* 影 */
          for (i = 0; i < N; i++) g.bar(s.X[i] + wd * 0.7, s.Y[i] + wd * 0.9, s.X[i + 1] + wd * 0.7, s.Y[i + 1] + wd * 0.9, wd * 2 * (1 - 0.7 * i / N) + 2, dark, 0.5 * fd);
          /* 葉は先から根元へ描き、手前の葉が上に重なる */
          for (i = N - 1; i >= 5; i -= 2) {
            u = i / N; loc = opens[i];
            var env = Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + 0.9 * Math.pow(u, 0.8))), 0.75);
            var o = sm((f - u) / 0.62 - 0.12 - s.back[i] * 0.95), ln = s.len * 0.235 * env * (0.32 + 0.68 * sm(o * 1.6));
            if (ln < 3) continue;
            var hot = s.back[i], fl = Math.sin(S.t * 0.9 + s.ph + i * 0.3) * 0.05 * wind;
            for (q = -1; q <= 1; q += 2) pinna(s.X[i], s.Y[i], s.A[i] + q * (0.55 + 0.7 * o) + fl, ln, -q * 1, o, br * (q === s.dir ? 0.78 : 1), hot, fd);
          }
          /* 茎。先に暗いふちを通してから、色を重ねる */
          for (i = 0; i < N; i++) g.bar(s.X[i], s.Y[i], s.X[i + 1], s.Y[i + 1], (wd * 1.55 * (1 - 0.75 * i / N) + 0.8) * 1.3, pal[7], fd);
          for (i = 0; i < N; i++) {
            u = i / N; var w = wd * 1.55 * (1 - 0.75 * u) + 0.8;
            tint(col, opens[i] * 0.42, br * 0.9);
            g.bar(s.X[i], s.Y[i], s.X[i + 1], s.Y[i + 1], w, col, fd);
          }
          for (i = 0; i < N; i++) {
            w = wd * (1 - 0.75 * i / N); a = s.A[i + 1] - Math.PI / 2;
            g.seg(s.X[i] + Math.cos(a) * w * 0.32, s.Y[i] + Math.sin(a) * w * 0.32, s.X[i + 1] + Math.cos(a) * w * 0.32, s.Y[i + 1] + Math.sin(a) * w * 0.32, w * 0.4 + 0.5, pal[5], 0.34 * br * fd * (0.5 + (1 - opens[i])));
          }
          /* 渦のまん中は、灯のように明るい */
          if (f < 1.2) { g.dot(x, y, s.len * 0.1, pal[4], 0.16 * br * fd); if (!s.z) top.dot(x, y, s.len * 0.016, pal[6], 0.25 * fd); }
          if (s.t > 0.8 && !s.z && Math.random() < dt * 1.5) { i = 8 + Math.floor(Math.random() * 30); spore(s.X[i] + rnd(-1, 1) * s.len * 0.15, s.Y[i], 6); }
        }
        if (Math.random() < dt * 5) spore(rnd(0, W), rnd(0, H), 6);
        for (i = spores.length - 1; i >= 0; i--) {
          var p = spores[i]; p.t += dt; if (p.t > p.life) { spores.splice(i, 1); continue; }
          p.vx += (Math.sin(S.t * 0.4 + p.y * 0.01) * 24 * wind - p.vx) * dt; p.vy += (-9 - p.vy) * dt; p.x += p.vx * dt; p.y += p.vy * dt;
          top.dot(p.x, p.y, 2.6, pal[p.c], 0.75 * Math.sin(Math.PI * p.t / p.life));
        }
        for (id in press) g.dot(press[id].x, press[id].y, M * 0.16, pal[5], 0.05);
      },
      down: function (p) { press[p.id] = { x: p.x, y: p.y }; touch(p.x, p.y, M * 0.24, 1); for (var i = 0; i < 22; i++) spore(p.x, p.y, 110); },
      drag: function (p) { var q = press[p.id]; if (q) { q.x = p.x; q.y = p.y; } if (Math.random() < 0.3) spore(p.x, p.y, 40); },
      up: function (p) { delete press[p.id]; for (var i = 0; i < 12; i++) spore(p.x, p.y, 130); }
    };
  }
});
