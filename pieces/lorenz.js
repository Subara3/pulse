/* LORENZ — 数千の光の粒が 2 つの渦を行き来する。左右の渦で色が変わり、通った跡が尾を引く */
PULSE.piece('lorenz', {
  pal: ['#04030a', '#120a20', '#36c8ff', '#ff8a3c', '#fff4e6'],
  look: { bloom: 0.9, thr: 0.55, trail: 0.95, grain: 0.03 },
  music: { mood: 'deep', touch: 'glass' },
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.45 },
    { k: 'spin', label: 'SPIN', v: 0.4 },
    { k: 'tail', opts: ['LONG', 'SHORT'] }
  ],
  make: function (S) {
    var N = S.W * S.H > 700000 ? 5200 : 3000;
    var X = new Float32Array(N), Y = new Float32Array(N), Z = new Float32Array(N);
    var PX = new Float32Array(N), PY = new Float32Array(N);
    for (var i = 0; i < N; i++) { X[i] = S.rand(-12, 12); Y[i] = S.rand(-12, 12); Z[i] = S.rand(8, 40); PX[i] = NaN; }
    var yaw = 0.6, yawV = 0, sc, cx, cy;
    var cool = S.pal[2], warm = S.pal[3], col = [0, 0, 0];
    return {
      frame: function (dt) {
        sc = Math.min(S.W / 44, S.H / 49); cx = S.W / 2; cy = S.H / 2;
        yawV *= Math.pow(0.05, dt);
        yaw += (0.05 + S.k.spin * 0.3) * dt + yawV * dt;
        var cs = Math.cos(yaw), sn = Math.sin(yaw);
        var h = dt * (0.25 + S.k.speed * 0.9), sub = 2, hs = h / sub;
        var ptrs = S.ptr, g = S.g, bx = S.W > S.H ? 2.3 : 1.7;
        for (var i = 0; i < N; i++) {
          var x = X[i], y = Y[i], z = Z[i];
          for (var s = 0; s < sub; s++) {
            var dx = 10 * (y - x), dy = x * (28 - z) - y, dz = x * y - 2.6667 * z;
            x += dx * hs; y += dy * hs; z += dz * hs;
          }
          var sx = cx + (x * cs - y * sn) * sc, sy = cy - (z - 25) * sc + (x * sn + y * cs) * sc * 0.18;
          /* 指のそばの粒は、指へ引き寄せられる */
          for (var q = 0; q < ptrs.length; q++) {
            var ex = ptrs[q].x - sx, ey = ptrs[q].y - sy, d2 = ex * ex + ey * ey, R = 170;
            if (d2 < R * R) {
              var f = (1 - Math.sqrt(d2) / R) * 6 * dt / sc;
              x += ex * cs * f; y -= ex * sn * f; z -= ey * f;
            }
          }
          X[i] = x; Y[i] = y; Z[i] = z;
          var px = PX[i], py = PY[i];
          if (px === px) {
            var sp = Math.hypot(sx - px, sy - py);
            var w = 1 / (1 + Math.exp(-x * 0.35));
            col[0] = cool[0] + (warm[0] - cool[0]) * w; col[1] = cool[1] + (warm[1] - cool[1]) * w; col[2] = cool[2] + (warm[2] - cool[2]) * w;
            var al = Math.min(0.2, 0.012 + sp * 0.006);
            g.line(px, py, sx, sy, 1.2, col, al);
            /* 奥に、同じ渦を大きくぼかして重ねる */
            if (i % 3 === 0) g.line(cx + (px - cx) * bx, cy + (py - cy) * 1.7, cx + (sx - cx) * bx, cy + (sy - cy) * 1.7, 5, col, al * 0.16, 1);
          }
          PX[i] = sx; PY[i] = sy;
        }
        for (q = 0; q < ptrs.length; q++) g.dot(ptrs[q].x, ptrs[q].y, 60, S.pal[4], 0.05);
      },
      drag: function (p) { yawV += p.dx * 0.02; },
      set: function (k, v) { if (k === 'tail') S.look.trail = v ? 0.82 : 0.95; }
    };
  }
});
