/* HARP — 風で鳴る竪琴。弦 1 本の揺れを 6 つの倍音の足し算で持ち、風は通りすぎる所の弦の倍音を育てる。
   少しずつ前の時刻の弦を何本も薄く重ねて、ふくらみとくびれのある光の帯にする */
(function () {
  PULSE.piece('harp', {
    pal: ['#080603', '#2b2410', '#c98a34', '#fff0d2', '#ff4634', '#4d86ff', '#a9dcae', '#4a2110'],
    look: { bloom: 0.8, thr: 0.58, grain: 0.035, vig: 0.36 },
    music: { mood: 'wood', touch: 'pluck' },
    ink: true,
    order: 'frag glow ink',
    ctl: [
      { k: 'wind', label: 'WIND', v: 0.6 },
      { k: 'ring', label: 'RING', v: 0.55 }
    ],
    frag: `
uniform vec4 uG[4];    // 突風: x, 幅, 強さ, 高さ
uniform float uDrift;  // 風に運ばれた距離
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float u = min(uRes.x, uRes.y) / 720.;
  vec2 q = xy / u;
  float gs = 0.;
  for (int i = 0; i < 4; i++) {
    vec2 d = vec2((xy.x - uG[i].x) / uG[i].y, (uv.y - uG[i].w) * 1.7);
    gs += uG[i].z * exp(-dot(d, d));
  }
  /* 奥の明かりと、草原のような暗い緑 */
  vec2 l = (uv - vec2(.24, .42)) * vec2(1., .8);
  vec3 c = mix(uPal[0], uPal[1], .35 + .6 * exp(-dot(l, l) * 5.));
  c += (uPal[2] * .17 + uPal[4] * .03) * exp(-dot(l, l) * 6.) * (.7 + .5 * fbm2(q * .004 + uT * .02)) + uPal[6] * .012 * uv.y;
  /* 風の筋: 横に長くのびた模様が流れる */
  vec2 w = vec2(q.x * .0032 - uDrift * .0032, q.y * .017 + .5 * sn2(vec2(q.x * .0021 - uDrift * .0016, q.y * .003)));
  float f = fbm2(w + vec2(0., uT * .02)), s = 1. - abs(2. * fbm2(w * vec2(1.3, 2.6) + 7.) - 1.);
  s = pow(s, 9.);
  c += (uPal[6] * .8 + uPal[2] * .2) * (s * (.03 + .26 * gs) + smoothstep(.42, .8, f) * (.02 + .09 * gs));
  vec2 d = (xy - uPtr.xy) / u;
  c += uPal[2] * uPtr.w * .09 * exp(-dot(d, d) / 9000.);
  return vec4(c, 1.);
}`,
    make: function (S) {
      var W = S.W, H = S.H, c = S.c, g = S.g, wide = W > H, u = Math.min(W, H) / 720 * (wide ? 1 : 1.35), i, j, m;
      var SEG = 36, MO = 6, gap = Math.max(27 * u, W / 44), n = Math.floor(W / gap) - 1, x0 = (W - (n - 1) * gap) / 2;
      var ax = new Float32Array(n), ay = new Float32Array(n), bx = new Float32Array(n), by = new Float32Array(n), om = new Float32Array(n), ph = new Float32Array(n), glow = new Float32Array(n), glx = new Float32Array(n), sh = new Float32Array(n);
      var A = new Float32Array(n * MO), P = new Float32Array(n * MO), SN = new Float32Array(MO * (SEG + 1)), own = [], tint = [];
      for (m = 0; m < MO; m++) for (j = 0; j <= SEG; j++) SN[m * (SEG + 1) + j] = Math.sin((m + 1) * Math.PI * j / SEG);
      function neck(t) { return H * (wide ? 0.045 : 0.055) + H * (0.1 * t + 0.045 * Math.sin(t * 5.2 + 0.4)); }
      function deck(t) { return H * (0.965 - 0.09 * t - 0.02 * Math.sin(t * Math.PI)); }
      for (i = 0; i < n; i++) {
        var t = n > 1 ? i / (n - 1) : 0.5;
        ax[i] = x0 + i * gap; bx[i] = ax[i] + (0.5 - t) * gap * 1.6;
        ay[i] = neck(ax[i] / W); by[i] = deck(bx[i] / W);
        om[i] = 4.2 * Math.pow(2.1, t) * S.rand(0.97, 1.03); ph[i] = S.rand(0, 6.28); own.push(null);
        /* 本物の竪琴と同じく、7 本ごとに赤い弦と青い弦が入る */
        tint.push(i % 7 === 0 ? S.pal[4] : i % 7 === 3 ? S.pal[5] : S.mix(3, 2, 0.2 + 0.3 * ((i * 5) % 7) / 7));
        for (m = 0; m < MO; m++) P[i * MO + m] = S.rand(0, 6.28);
      }
      var gusts = [], uG = new Float32Array(16), drift = 0, T = 0, gt = 0;
      function gust(x) { gusts.push({ x: x, w: W * S.rand(0.13, 0.22) + 60 * u, s: S.rand(0.6, 1.1), y: S.rand(0.3, 0.7), v: (150 + 190 * S.k.wind) * u * S.rand(0.8, 1.2) }); if (gusts.length > 4) gusts.shift(); }
      gust(W * 0.3); gust(W * 0.85);
      /* 風に乗る綿毛と、はじいた所から散る光 */
      var NF = 70, F = new Float32Array(NF * 4), sp = [];
      for (i = 0; i < NF; i++) F.set([S.rand(0, W), S.rand(0, H), S.rand(0.4, 1), S.rand(0, 6.28)], i * 4);
      function windAt(x) { var w = 0.3, k; for (k = 0; k < gusts.length; k++) { var d = (x - gusts[k].x) / gusts[k].w; w += gusts[k].s * Math.exp(-d * d); } return w; }

      function pluck(i, s, d) {
        s = Math.max(0.06, Math.min(0.94, s));
        for (var m = 0; m < MO; m++) {
          var a = 2 * d / ((m + 1) * (m + 1) * Math.PI * Math.PI * s * (1 - s)) * Math.sin((m + 1) * Math.PI * s), k = i * MO + m;
          /* いまの揺れに重ねる */
          var re = A[k] * Math.cos(P[k]) + a, im = A[k] * Math.sin(P[k]);
          A[k] = Math.min(gap * 2.4 / (m + 1), Math.hypot(re, im)); P[k] = Math.atan2(im, re);
        }
        glow[i] = 1; glx[i] = s;
        var x = ax[i] + (bx[i] - ax[i]) * s, y = ay[i] + (by[i] - ay[i]) * s;
        for (m = 0; m < 9; m++) sp.push({ x: x, y: y, vx: S.rand(-1, 1) * 90 * u + d, vy: S.rand(-1, 1) * 110 * u, a: 0, T: S.rand(0.8, 1.8), i: i });
        if (sp.length > 260) sp.splice(0, sp.length - 260);
      }
      function at(i, y) { return Math.max(0.04, Math.min(0.96, (y - ay[i]) / (by[i] - ay[i]))); }
      function base(i, s) { return ax[i] + (bx[i] - ax[i]) * s; }
      for (i = 0; i < n; i++) for (m = 1; m < 4; m++) A[i * MO + m] = gap * windAt(ax[i]) * (m === 1 + i % 3 ? 0.5 : 0.08);

      function strings(dt) {
        var off = new Float32Array(SEG + 1), GH = 8, damp = 1.9 - S.k.ring * 1.6;
        for (var i = 0; i < n; i++) {
          var w = windAt(ax[i]) * S.k.wind * 1.6, sel = 1 + Math.floor(1.5 + 1.5 * Math.sin(T * 0.11 + ph[i] * 0.15 + i * 0.09)), pull = own[i], amp = 0, m, k, j, h;
          for (m = 0; m < MO; m++) {
            k = i * MO + m;
            P[k] += om[i] * (m + 1) * 0.62 * dt * (1 + 0.004 * m);
            A[k] *= Math.exp(-dt * (damp * (0.35 + 0.22 * m) + (pull ? 6 : 0)));
            if (!pull) { var tg = gap * w * (m === sel ? 0.78 : m === sel - 1 ? 0.17 : 0.03); if (A[k] < tg) A[k] += (tg - A[k]) * Math.min(1, dt * 1.6); }
            amp += A[k];
          }
          glow[i] *= Math.exp(-dt * (1.1 - S.k.ring * 0.5));
          sh[i] += (w * gap * 0.22 - sh[i]) * Math.min(1, dt * 2);
          var gl = pull ? 1 : glow[i], col = tint[i], dx = (bx[i] - ax[i]) / SEG, dy = (by[i] - ay[i]) / SEG, lw = (1.5 + 1.3 * (1 - i / n)) * u;
          var lit = [col[0] + gl * 0.35, col[1] + gl * 0.24, col[2] + gl * 0.1];
          /* 少し前の姿ほど薄く */
          var nh = amp > 1.2 * u ? GH : 1;
          for (h = 0; h < nh; h++) {
            for (j = 0; j <= SEG; j++) off[j] = sh[i] * SN[j];
            for (m = 0; m < MO; m++) {
              k = i * MO + m;
              if (A[k] < 0.05) continue;
              var cc = A[k] * Math.cos(P[k] - h * 0.39 * (m + 1) / Math.max(2, sel + 1) * 1.15), b = m * (SEG + 1);
              for (j = 1; j < SEG; j++) off[j] += cc * SN[b + j];
            }
            if (pull) for (j = 1; j < SEG; j++) { var s = j / SEG; off[j] += pull.d * (s < pull.s ? s / pull.s : (1 - s) / (1 - pull.s)); }
            var al = h ? (0.3 + 0.28 * gl) * (1 - h / GH) : 0.62 + 0.5 * gl;
            for (j = 0; j < SEG; j++) {
              var x1 = ax[i] + dx * j + off[j], y1 = ay[i] + dy * j, x2 = ax[i] + dx * (j + 1) + off[j + 1], y2 = y1 + dy;
              g.seg(x1, y1, x2, y2, h ? lw * 0.9 : lw, lit, al, 0.45);
              /* 重なりのあいだを埋める薄い光 */
              if (h % 3 === 1) g.seg(x1, y1, x2, y2, gap * 0.5, col, 0.045 + 0.05 * gl, 1);
            }
          }
          if (gl > 0.02) {
            var y0 = pull ? pull.s : glx[i], X = base(i, y0) + (pull ? pull.d : 0), Y = ay[i] + (by[i] - ay[i]) * y0;
            S.top.dot(X, Y, (pull ? 46 : 60 * (1.3 - gl)) * u, col, 0.5 * gl * gl);
          }
        }
      }
      /* 木と金の枠 */
      function frame() {
        var x, gd, st = W / 24, th = 34 * u;
        function edge(f, o, rev) { if (!rev) for (x = -st; x <= W + st; x += st) c.lineTo(x, f(x / W) + o); else for (x = W + st; x >= -st; x -= st) c.lineTo(x, f(x / W) + o); }
        function band(f, a, b, col) { c.beginPath(); edge(f, a); edge(f, b, true); c.closePath(); c.fillStyle = col; c.fill(); }
        c.beginPath(); c.moveTo(-9, -9); edge(neck, -th * 0.9); c.lineTo(W + 9, -9); c.closePath(); c.fillStyle = S.mixc(7, 0, 0.72, 1); c.fill();
        band(neck, -th, th * 0.34, S.mixc(7, 0, 0.25, 1)); band(neck, -th * 0.95, -th * 0.5, S.mixc(2, 7, 0.55, 1));
        band(neck, -th * 0.86, -th * 0.74, S.mixc(2, 3, 0.35, 0.9)); band(neck, th * 0.2, th * 0.34, S.mixc(2, 7, 0.35, 1));
        c.beginPath(); edge(deck, 0); c.lineTo(W + 9, H + 9); c.lineTo(-9, H + 9); c.closePath();
        gd = c.createLinearGradient(0, H * 0.8, 0, H); gd.addColorStop(0, S.mixc(7, 2, 0.16, 1)); gd.addColorStop(1, S.mixc(7, 0, 0.8, 1)); c.fillStyle = gd; c.fill();
        band(deck, -3 * u, 5 * u, S.mixc(2, 7, 0.2, 1)); band(deck, -2 * u, 0, S.mixc(2, 3, 0.5, 0.9));
        band(deck, 24 * u, 27 * u, S.mixc(2, 7, 0.6, 0.8));
        for (var i = 0; i < n; i++) {
          var gl = own[i] ? 1 : glow[i], r = 5.2 * u;
          c.fillStyle = S.mixc(2, 0, 0.55, 1); c.beginPath(); c.arc(ax[i] + r * 0.2, ay[i] - th * 0.16 + r * 0.3, r * 1.15, 0, 6.3); c.fill();
          c.fillStyle = S.mixc(2, 3, 0.25 + 0.6 * gl, 1); c.beginPath(); c.arc(ax[i], ay[i] - th * 0.16, r, 0, 6.3); c.fill();
          c.fillStyle = S.mixc(2, 3, 0.2 + 0.7 * gl, 1); c.beginPath(); c.arc(bx[i], by[i] + 12 * u, r * 0.72, 0, 6.3); c.fill();
        }
      }
      return {
        frame: function (dt) {
          T += dt; gt -= dt;
          var k, w, p;
          if (gt <= 0) { gt = S.rand(2.4, 4.6) * (1.5 - S.k.wind * 0.7); gust(-W * 0.25); S.ping(W * 0.15, H * 0.5, 0.25); }
          uG.fill(0);
          for (k = gusts.length - 1; k >= 0; k--) { p = gusts[k]; p.x += p.v * dt; if (p.x > W * 1.4) gusts.splice(k, 1); }
          for (k = 0; k < 4; k++) { p = gusts[k]; if (p) uG.set([p.x, p.w * 1.5, p.s * (0.3 + S.k.wind), p.y], k * 4); else uG[k * 4 + 1] = 1; }
          drift += (40 + 150 * S.k.wind) * dt;
          strings(dt); frame();
          for (k = 0; k < NF; k++) {
            var o = k * 4, z = F[o + 2]; w = windAt(F[o]);
            F[o] += (14 + 170 * w * (0.25 + S.k.wind)) * z * u * dt; F[o + 1] += (Math.sin(T * 1.1 + F[o + 3]) * 13 + Math.sin(F[o] / u * 0.012 + F[o + 3]) * 22 * w) * u * dt;
            if (F[o] > W + 12) { F[o] = -12; F[o + 1] = S.rand(0.15, 0.88) * H; }
            S.top.dot(F[o], F[o + 1], 8 * z * u, S.pal[6], 0.3 + 0.35 * Math.min(1, w)); S.top.dot(F[o], F[o + 1], 2.3 * z * u, S.pal[3], 0.8, 0.4);
          }
          for (k = sp.length - 1; k >= 0; k--) {
            p = sp[k]; p.a += dt;
            if (p.a > p.T) { sp.splice(k, 1); continue; }
            p.vx += (60 * u * windAt(p.x) - p.vx * 1.6) * dt; p.vy -= p.vy * 1.6 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
            S.top.dot(p.x, p.y, 3.4 * u, tint[p.i], 1.1 * (1 - p.a / p.T), 0.5);
          }
        },
        uniforms: function () { return { uG: uG, uDrift: drift }; },
        down: function (p) {
          /* いちばん近い弦をつまむ */
          var b = 0, bd = 1e9;
          for (var i = 0; i < n; i++) { var d = Math.abs(p.x - base(i, at(i, p.y))); if (d < bd && !own[i]) { bd = d; b = i; } }
          var s = at(b, p.y), dd = p.x - base(b, s);
          own[b] = { id: p.id, s: s, d: Math.abs(dd) < gap * 0.45 ? gap * 0.45 * (dd < 0 ? -1 : 1) : dd };
          for (var j = 1; j <= 3; j++) { if (b - j >= 0) pluck(b - j, s, -gap * 0.3 / j); if (b + j < n) pluck(b + j, s, gap * 0.3 / j); }
        },
        drag: function (p) {
          for (var i = 0; i < n; i++) {
            var o = own[i];
            if (o && o.id === p.id) {
              o.s = at(i, p.y); o.d = p.x - base(i, o.s);
              if (Math.abs(o.d) > gap * 1.9) { pluck(i, o.s, Math.max(-1, Math.min(1, o.d)) * gap * 1.5); own[i] = null; }
              continue;
            }
            /* 横切った弦をはじく */
            var s = at(i, p.y), x = base(i, s);
            if ((p.px - x) * (p.x - x) < 0 && !o) pluck(i, s, (p.dx > 0 ? 1 : -1) * gap * Math.min(1.5, 0.75 + Math.abs(p.vx) / (900 * u)));
          }
        },
        up: function (p) { for (var i = 0; i < n; i++) if (own[i] && own[i].id === p.id) { var o = own[i]; own[i] = null; pluck(i, o.s, o.d); } }
      };
    }
  });
})();
