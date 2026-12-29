/* INK — 水に落ちたインクのしずく。しずくは輪になって沈み、遅くなると 3〜4 か所が垂れて、そこから小さな輪が生まれる。
   輪の形を一定の間隔で置いていき、置いた形どうしを筋と薄い膜で結ぶと、枝分かれした房になる。
   置いた形は、指が起こす流れとゆっくりした水の動きに運ばれる */
PULSE.piece('ink', {
  pal: ['#02060c', '#0a2233', '#5a48ff', '#ff3d9a', '#ffb27a', '#12b7a6', '#c4f06a', '#dff4ff'],
  look: { bloom: 0.8, thr: 0.55, grain: 0.035, vig: 0.34 },
  music: { mood: 'deep', touch: 'drop' },
  ctl: [
    { k: 'drops', label: 'DROPS', v: 0.5 },
    { k: 'pace', label: 'PACE', v: 0.45 }
  ],
  frag: `
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float u = min(uRes.x, uRes.y) / 720.;
  vec3 c = mix(uPal[1] * 1.05, uPal[0], pow(uv.y, .55));
  /* 上からさす光の帯 */
  vec2 s = (xy - vec2(uRes.x * .34, -uRes.y * .5)) / uRes.y;
  float a = atan(s.x, s.y), ry = n2(vec2(a * 9. + uT * .05, uT * .06)) * n2(vec2(a * 23. - uT * .07, 4.));
  c += mix(uPal[5], uPal[7], .35) * ry * .16 * exp(-uv.y * 2.1);
  /* 水面のうら側 */
  float w = xy.y / u - 9. - 4. * sn2(vec2(xy.x / u * .006 + uT * .12, uT * .1));
  c += uPal[7] * (.35 * exp(-abs(w) * .55) + .05 * exp(-max(w, 0.) * .05)) * (.45 + .55 * n2(vec2(xy.x / u * .016 - uT * .3, uT * .2)));
  c += uPal[1] * .5 * fbm2(p * 1.6 + vec2(uT * .02, -uT * .015)) * (1. - uv.y * .7);
  /* 水中のちり */
  vec2 g = xy / (46. * u) + vec2(uT * .03, -uT * .02), id = floor(g), r = h22(id);
  float d = length(fract(g) - .2 - .6 * r) * 46.;
  c += uPal[7] * step(.55, h21(id + 9.)) * exp(-d * d * .7) * (.05 + .08 * sin(uT * .6 + r.x * 30.) * r.y);
  vec2 q = (xy - uPtr.xy) / u;
  c += uPal[5] * uPtr.w * .06 * exp(-dot(q, q) / 9000.);
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, wide = W > H, TILT = 0.34, TAU = Math.PI * 2, i, j, k;
    var U = wide ? H / 720 : W / 470, MS = [48, 26, 16], KS = [17, 12, 10], FADE = 8.5, V = U * Math.max(1, H / 720 / U);
    /* 深さごとの色: 上から下へ変わる */
    var INKS = [[S.pal[2], S.pal[3], S.pal[4]], [S.pal[5], S.pal[6], S.mix(6, 7, 0.4)], [S.pal[3], S.pal[4], S.mix(4, 7, 0.5)], [S.mix(2, 5, 0.45), S.pal[5], S.pal[6]], [S.pal[2], S.mix(2, 3, 0.55), S.pal[3]]];
    var TAP = [S.mix(5, 7, 0.45), S.pal[7], S.pal[7]];
    var rings = [], T = 0, next = 0, turn = Math.floor(S.rand(0, 5)), seq = Math.random();
    /* 指が起こす流れ */
    var CS = 36, FW = Math.ceil(W / CS) + 2, FH = Math.ceil(H / CS) + 2, fu = new Float32Array(FW * FH), fv = new Float32Array(FW * FH), calm = true;
    var ox = 0, oy = 0;
    function flow(x, y) {
      /* 水のゆっくりしたうねり */
      var n = y / U, m = x / U;
      ox = 4 * U * (Math.sin(n * 0.0085 + T * 0.17 + m * 0.004) + 0.7 * Math.sin(n * 0.017 - T * 0.23 + m * 0.009));
      oy = 3 * U * Math.sin(m * 0.014 + T * 0.2);
      if (calm) return;
      var a = x / CS, b = y / CS, p = Math.floor(a), q = Math.floor(b);
      if (p < 0 || q < 0 || p >= FW - 1 || q >= FH - 1) return;
      a -= p; b -= q; p += q * FW;
      var w0 = (1 - a) * (1 - b), w1 = a * (1 - b), w2 = (1 - a) * b, w3 = a * b;
      ox += fu[p] * w0 + fu[p + 1] * w1 + fu[p + FW] * w2 + fu[p + FW + 1] * w3;
      oy += fv[p] * w0 + fv[p + 1] * w1 + fv[p + FW] * w2 + fv[p + FW + 1] * w3;
    }
    function ring(x, y, dep, R, v, T0, ink, amp, side) {
      var M = MS[dep], K = KS[dep];
      var r = { x: x, y: y, d: dep, R: R, side: side || 0, R1: R * (dep ? 3.3 : 2.7), r: R, v: v, vy: v, T: T0, a: 0, M: M, K: K, n: Math.random() < 0.45 ? 3 : 4, p0: S.rand(0, TAU), ink: ink, amp: amp,
        hx: new Float32Array(M * K), hy: new Float32Array(M * K), born: new Float32Array(K), mid: new Float32Array(K), rows: 0, ph: new Float32Array(M), sag: new Float32Array(M), done: 0, spin: S.rand(0, 6), sw: S.rand(-1, 1) };
      for (var m = 0; m < M; m++) r.ph[m] = m / M * TAU;
      r.rows = 1; put(r, 0); r.rows = 2; put(r, 1);
      rings.push(r);
    }
    function put(r, k) {
      for (var m = 0, o = k * r.M; m < r.M; m++) { r.hx[o + m] = r.x + Math.cos(r.ph[m]) * r.r; r.hy[o + m] = r.y + Math.sin(r.ph[m]) * r.r * TILT + r.sag[m]; }
      r.born[k] = 0; r.mid[k] = r.x;
    }
    function drop(x, y, ink, s, amp) { ring(x, y, 0, 21 * U * s, 150 * V * (0.6 + 0.4 * s), 3.3, ink, amp); }
    function auto() {
      seq = (seq + 0.618) % 1; turn = (turn + 1 + Math.floor(S.rand(0, 3))) % INKS.length;
      drop(W * (0.07 + 0.86 * seq), 10 * U, INKS[turn], S.rand(0.8, 1.35), 1);
    }
    function step(dt) {
      T += dt;
      if (!calm) {
        var dec = Math.pow(0.32, dt), mx = 0;
        for (i = 0; i < fu.length; i++) { fu[i] *= dec; fv[i] *= dec; mx = Math.max(mx, Math.abs(fu[i]), Math.abs(fv[i])); }
        calm = mx < 0.5;
      }
      next -= dt;
      if (next <= 0) { next = S.rand(0.8, 1.2) * (4.4 - S.k.drops * 3.6) * (wide ? 1 : 1.5); if (rings.length < 170) auto(); }
      for (i = rings.length - 1; i >= 0; i--) {
        var r = rings[i], M = r.M, m, o, kk, n = r.rows * M;
        for (kk = 0; kk < r.rows; kk++) { r.born[kk] += dt; flow(r.mid[kk], r.hy[kk * M]); r.mid[kk] += ox * dt; }
        /* 置いてきた形は水に運ばれ、少しずつ沈む */
        for (m = 0; m < n; m++) { flow(r.hx[m], r.hy[m]); kk = Math.floor(m / M);
          /* 通り道の筋は、中心へ細く寄っていく */
          r.hx[m] += (ox + (r.mid[kk] - r.hx[m]) * (kk < r.rows - 1 ? 0.24 : 0)) * dt; r.hy[m] += (oy + 5 * U) * dt; }
        if (r.done) { r.done += dt; if (r.done > FADE + 1.5) rings.splice(i, 1); continue; }
        r.a += dt;
        var q = Math.min(1, r.a / r.T);
        flow(r.x, r.y);
        r.vy = r.v * (Math.exp(-q * 2.3) + 0.1); r.x += (ox + r.sw * 5 * U + r.side * Math.exp(-q * 1.6)) * dt; r.y += (oy + r.vy) * dt;
        r.r = r.R + (r.R1 - r.R) * Math.pow(q, 0.7);
        var s = Math.max(0, (q - 0.42) / 0.58), pull = s * s * 1.5 * dt / r.T * 3.3;
        for (m = 0; m < M; m++) {
          /* 遅くなった輪は、いくつかの所へ寄り集まって垂れる */
          var z = r.n * (r.ph[m] - r.p0), w = 0.5 + 0.5 * Math.cos(z);
          r.ph[m] -= Math.sin(z) / r.n * pull;
          r.sag[m] += w * w * w * s * r.v * 0.36 * dt - (1 - w) * s * r.v * 0.05 * dt;
        }
        r.spin += dt * 5 * (1.1 - q);
        put(r, r.rows - 1);
        if (r.a >= r.T * (r.rows - 1) / (r.K - 1) && r.rows < r.K) { r.rows++; put(r, r.rows - 1); }
        if (q >= 1) {
          r.done = 0.001;
          if (r.d < 2) for (m = 0; m < r.n; m++) {
            var a = r.p0 + m / r.n * TAU, best = 0, bz = 9;
            for (o = 0; o < M; o++) { var e = Math.abs(Math.sin((r.ph[o] - a) / 2)); if (e < bz) { bz = e; best = o; } }
            o = (r.rows - 1) * M + best;
            ring(r.hx[o], r.hy[o], r.d + 1, r.r * 0.2, r.v * 0.64 * S.rand(0.75, 1.25), r.T * S.rand(0.8, 1), r.ink, r.amp, Math.cos(a) * r.r * 0.62 + r.side * 0.3);
          }
        }
      }
    }
    function draw() {
      for (i = 0; i < rings.length; i++) {
        var r = rings[i], M = r.M, col = r.ink[r.d], c2 = r.ink[Math.min(2, r.d + 1)], m, m2, a, b, live = !r.done;
        for (k = 1; k < r.rows; k++) {
          var f = 1 - r.born[k] / FADE;
          if (f <= 0) continue;
          var t = k / (r.K - 1), A = f * Math.sqrt(f) * r.amp * Math.min(1, 0.3 + r.a * 1.5) * [1, 0.75, 0.5][r.d], B;
          var cr = col[0] + (c2[0] - col[0]) * t, cg = col[1] + (c2[1] - col[1]) * t, cb = col[2] + (c2[2] - col[2]) * t, C = [cr, cg, cb];
          for (m = 0; m < M; m++) {
            a = k * M + m; b = a - M; m2 = m + 1 < M ? a + 1 : a + 1 - M;
            var x = r.hx[a], y = r.hy[a], x0 = r.hx[b], y0 = r.hy[b];
            if (y0 > H + 20 || y < -20) continue;
            var fr = 0.62 + 0.38 * Math.sin(r.ph[m]), gap = Math.abs((r.hx[m2] - x) * (y - y0) - (r.hy[m2] - y) * (x - x0)) / (Math.hypot(x - x0, y - y0) + 0.5), th = 0.55 + 0.45 * Math.sin(m * 2.4 + r.p0 * 7);
            /* 指で引き伸ばされた所は、そのぶん薄くなる */
            B = Math.hypot(x - x0, y - y0); var wl = B; B = A * Math.min(1, 30 * V / (B + 1)); if (B < 0.01) continue;
            /* 膜と、その中の濃い筋 */
            g.seg(x0, y0, x, y, Math.min(gap * 1.6, 20 * U) + Math.min((4 + (1 - f) * 10) * U, wl * 0.8), C, 0.13 * B * fr, 1);
            g.seg(x0, y0, x, y, (1 + (1 - f) * 1.6) * U, C, 0.34 * B * fr * th * th, 0.8);
          }
        }
        /* 巻きながら沈む輪の芯。止まったあとも少し残って薄れる */
        var h = live ? Math.min(1, r.a * 3) : Math.max(0, 1 - r.done / 1.6), o = (r.rows - 1) * M;
        if (h <= 0) continue;
        h *= r.amp;
        for (j = 0; j < 4; j++) {
          var mr = r.r * 0.2 * (j ? 1 : 0), th0 = r.spin + j * TAU / 3, px = 0, py = 0;
          for (m = 0; m <= M; m++) {
            a = o + m % M;
            var an = r.ph[m % M], tw = th0 + an * 2, rr = Math.cos(tw) * mr, X = r.hx[a] + Math.cos(an) * rr, Y = r.hy[a] + Math.sin(an) * rr * TILT + Math.sin(tw) * mr * 0.8;
            if (m) g.seg(px, py, X, Y, j ? 2.4 * U : r.r * 0.34 + 4 * U, j ? c2 : col, (j ? 0.4 : 0.34) * h * (r.d === 2 ? 0.6 : 1) * (0.65 + 0.35 * Math.sin(an)), j ? 0.9 : 1);
            px = X; py = Y;
          }
        }
      }
    }
    /* 開いた時点で、もう何滴か沈んで枝分かれしている */
    for (var w0 = 0; w0 < 300; w0++) step(1 / 25);

    function stir(x, y, R, fn) {
      var a0 = Math.max(0, Math.floor((x - R) / CS)), a1 = Math.min(FW - 1, Math.ceil((x + R) / CS)), b0 = Math.max(0, Math.floor((y - R) / CS)), b1 = Math.min(FH - 1, Math.ceil((y + R) / CS));
      for (var b = b0; b <= b1; b++) for (var a = a0; a <= a1; a++) {
        var dx = a * CS - x, dy = b * CS - y, d = Math.hypot(dx, dy);
        if (d < R) fn(b * FW + a, dx / (d + 1), dy / (d + 1), 1 - d / R);
      }
      calm = false;
    }
    return {
      frame: function (dt) { step(dt * (0.45 + S.k.pace * 1.25)); draw(); },
      down: function (p) {
        stir(p.x, p.y, 190 * U, function (z, dx, dy, w) { var f = 200 * U * Math.sin(w * Math.PI) ; fu[z] += dx * f; fv[z] += dy * f; });
        drop(p.x, p.y, TAP, 1.45, 1.15);
      },
      drag: function (p) {
        var sp = Math.hypot(p.vx, p.vy), lim = 420 * U, s = sp > lim ? lim / sp : 1, vx = p.vx * s, vy = p.vy * s;
        stir(p.x, p.y, 135 * U, function (z, dx, dy, w) { w *= 0.4; fu[z] += (vx - fu[z]) * w; fv[z] += (vy - fv[z]) * w; });
      }
    };
  }
});
