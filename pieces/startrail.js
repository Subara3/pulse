/* STAR TRAIL — 天の極を中心に回る星と、その光の跡。
   星は「極からの距離と角度」だけを持ち、空の回転の履歴と、指で引いたずれを写して跡を描く。
   だから指で空を引くと、すべての跡が同じ形に曲がる */
(function () {
  PULSE.piece('startrail', {
    pal: ['#02060b', '#0a3344', '#7fd0ff', '#ffd894', '#ff8d6b', '#f4fbff', '#ff9a3a'],
    look: { bloom: 0.75, thr: 0.5, grain: 0.04, vig: 0.3, emit: 0.6 },
    music: { mood: 'night', touch: 'chime' },
    ink: true,
    order: 'frag glow ink',
    ctl: [
      { k: 'speed', label: 'SPEED', v: 0.45 },
      { k: 'trail', label: 'TRAIL', v: 0.6 },
      { k: 'stars', label: 'STARS', v: 0.6 }
    ],
    frag: `
uniform vec4 uC;   // 極 x, y / 空の回転 / 地平線の高さ
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float u = min(uRes.x, uRes.y) / 720.;
  float up = sat(1. - xy.y / uC.w);
  vec3 c = mix(uPal[1] * 1.1, uPal[0], pow(up, .7) * .8);
  /* 地平線の遠い町明かり */
  float gx = exp(-pow((uv.x - .3) * 1.7, 2.));
  c += uPal[6] * (.5 * exp(-up * 13.) + .05 * exp(-up * 5.5)) * gx;
  c += uPal[4] * .03 * exp(-up * 7.) * (1. - gx * .6);
  /* 空と一緒に回る、ぼんやりした天の川 */
  vec2 q = rot(-uC.z) * (xy - uC.xy) / u;
  float band = exp(-pow((q.y + 90. + 40. * sn2(q * .003)) / 190., 2.));
  float cl = fbm2(q * .0075 + 3.), dk = smoothstep(.42, .7, fbm2(q * .011 + 40.));
  c += (mix(uPal[2], uPal[5], n2(q * .004) * .6) * .08 * cl * cl + uPal[5] * .012 * cl) * band * (1. - .75 * dk) * smoothstep(0., .25, up);
  /* 指のまわりがほのかに明るむ */
  vec2 d = (xy - uPtr.xy) / u;
  c += uPal[2] * uPtr.w * .06 * exp(-dot(d, d) / 16000.);
  return vec4(c, 1.);
}`,
    make: function (S) {
      var W = S.W, H = S.H, c = S.c, g = S.g, TAU = Math.PI * 2, wide = W > H;
      var u = Math.min(W, H) / 720, HOR = H * 0.86, CX = W * (wide ? 0.56 : 0.5), CY = H * (wide ? 0.34 : 0.36);
      var K = 30, i, k;
      /* 履歴: 0 が今。後ろほど古い */
      var hT = new Float32Array(K + 1), hX = new Float32Array(K + 1), hY = new Float32Array(K + 1), cs = new Float32Array(K + 1), sn = new Float32Array(K + 1), fade = new Float32Array(K + 1);
      var th = 0, ox = 0, oy = 0, vx = 0, vy = 0, held = 0, meteors = [], mt = 2.5, uC = new Float32Array(4);
      var N = 0, sr, sc, ss, mag, tint, glow;
      function len() { return 0.22 + S.k.trail * 1.25; }
      function reset() { var d = len() / (K - 1); for (k = 0; k <= K; k++) { hT[k] = th + d * k; hX[k] = ox; hY[k] = oy; } }
      function build() {
        var RM = Math.hypot(Math.max(CX, W - CX), Math.max(CY, H - CY)) + 120 * u;
        var vis = Math.max(230, Math.min(620, W * H / 2200)) * (0.3 + S.k.stars * 1.1);
        N = Math.min(2400, Math.round(vis * Math.PI * RM * RM / (W * H)));
        sr = new Float32Array(N); sc = new Float32Array(N); ss = new Float32Array(N); mag = new Float32Array(N); glow = new Float32Array(N); tint = [];
        for (var i = 0; i < N; i++) {
          /* 半径を面積で等分して、輪のすき間をそろえる */
          sr[i] = RM * Math.sqrt((i + S.rand(0.1, 0.9)) / N) + 3 * u;
          var a = S.rand(0, TAU), m = Math.random();
          sc[i] = Math.cos(a) * sr[i]; ss[i] = Math.sin(a) * sr[i];
          mag[i] = 0.16 + 0.84 * m * m * m;
          var r = Math.random();
          tint.push(r < 0.46 ? S.mix(2, 5, S.rand(0, 0.5)) : r < 0.76 ? S.mix(3, 5, S.rand(0, 0.4)) : S.mix(4, 3, S.rand(0, 0.5)));
        }
      }
      build(); reset();

      /* 手前の丘と針葉樹 */
      var far = new Path2D(), near = new Path2D(), trees = new Path2D(), backs = new Path2D();
      function hillY(x, s) { return HOR + (s ? 26 : -8) * u + Math.sin(x / u * 0.0042 + s * 2 + 1) * 17 * u + Math.sin(x / u * 0.011 + s) * 7 * u; }
      [far, near].forEach(function (p, s) { p.moveTo(0, H); for (var x = 0; x <= W + 8; x += 8) p.lineTo(x, hillY(x, s)); p.lineTo(W, H); p.closePath(); });
      function pine(p, x, y, h) {
        var n = 9, j, w;
        p.moveTo(x, y - h);
        for (j = 1; j <= n; j++) { w = h * 0.19 * j / n * S.rand(0.8, 1.15); p.lineTo(x + w, y - h + h * 0.94 * j / n + h * 0.02); p.lineTo(x + w * 0.45, y - h + h * 0.9 * j / n); }
        p.lineTo(x + h * 0.018, y + 6 * u); p.lineTo(x - h * 0.018, y + 6 * u);
        for (j = n; j >= 1; j--) { w = h * 0.19 * j / n * S.rand(0.8, 1.15); p.lineTo(x - w * 0.45, y - h + h * 0.9 * j / n); p.lineTo(x - w, y - h + h * 0.94 * j / n + h * 0.02); }
        p.closePath();
      }
      var tx = W * (wide ? 0.4 : 0.44), ty = hillY(tx, 1) + 22 * u, x;
      for (x = 0; x < W; x += S.rand(12, 30) * u) pine(backs, x, hillY(x, 0) + 4 * u, S.rand(24, 62) * u);
      for (x = -10 * u; x < W; x += S.rand(26, 60) * u) {
        var e = Math.abs(x / W - 0.44) * 2, dt0 = Math.abs(x - tx) / u;
        if (dt0 < 95) continue;
        pine(trees, x, hillY(x, 1) + S.rand(4, 16) * u, (55 + 190 * e * e * e + S.rand(0, 60) + (Math.random() < 0.12 ? 60 : 0)) * u);
      }
      function ground() {
        var fl = 0.93 + 0.07 * Math.sin(S.t * 2.1) * Math.sin(S.t * 0.83), tz = wide ? 1 : 1.4, w = 46 * u * tz, h = 40 * u * tz, gd;
        c.fillStyle = S.mixc(0, 1, 0.42, 1); c.fill(far); c.fill(backs);
        c.fillStyle = S.mixc(0, 1, 0.1, 1); c.fill(near);
        /* 灯りのついたテントと、草に落ちる明かり */
        c.save(); c.translate(tx, ty); c.scale(1, 0.24);
        gd = c.createRadialGradient(0, 0, 10 * u, 0, 0, 190 * u);
        gd.addColorStop(0, S.col(6, 0.42 * fl)); gd.addColorStop(0.35, S.col(6, 0.13 * fl)); gd.addColorStop(1, S.col(6, 0));
        c.fillStyle = gd; c.fillRect(-190 * u, -60 * u, 380 * u, 250 * u); c.restore();
        gd = c.createRadialGradient(tx - 6 * u, ty - 8 * u, 2 * u, tx, ty - 12 * u, 52 * u * tz);
        gd.addColorStop(0, S.mixc(3, 5, 0.3, fl)); gd.addColorStop(0.4, S.mixc(6, 3, 0.35, fl)); gd.addColorStop(1, S.mixc(6, 0, 0.62, 1));
        c.fillStyle = gd; c.beginPath(); c.moveTo(tx - w, ty); c.quadraticCurveTo(tx - w * 0.42, ty - h * 0.9, tx - 4 * u, ty - h); c.quadraticCurveTo(tx + w * 0.5, ty - h * 0.85, tx + w * 1.1, ty); c.closePath(); c.fill();
        c.strokeStyle = S.mixc(0, 6, 0.3, 0.9); c.lineWidth = 1.6 * u;
        c.beginPath(); c.moveTo(tx - 4 * u, ty - h); c.lineTo(tx - 13 * u, ty); c.moveTo(tx - 4 * u, ty - h); c.quadraticCurveTo(tx + w * 0.35, ty - h * 0.6, tx + w * 0.42, ty); c.stroke();
        c.fillStyle = S.col(0, 1); c.fill(trees);
      }
      function meteor(x, y, big) {
        var a = big ? S.rand(-2.75, -0.4) : S.rand(0.25, 0.75) + (Math.random() < 0.5 ? 0 : 1.6), v = (big ? 620 : 520) * u;
        meteors.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, T: big ? 1.3 : 1.1, b: big ? 1 : 0.7 });
        if (meteors.length > 12) meteors.shift();
      }
      function light(x, y, R, v) {
        for (var i = 0; i < N; i++) {
          var dx = CX + ox + sc[i] * cs[0] - ss[i] * sn[0] - x, dy = CY + oy + sc[i] * sn[0] + ss[i] * cs[0] - y, d = Math.hypot(dx, dy);
          if (d < R) glow[i] = Math.max(glow[i], v * (1 - d / R * 0.7));
        }
      }

      return {
        frame: function (dt) {
          var i, k, d = len() / (K - 1);
          th -= (0.012 + S.k.speed * 0.085) * dt;
          /* 引かれた空は、離すとゆっくり揺れて戻る */
          if (!held) { vx += (-ox * 2.6 - vx * 1.5) * dt; vy += (-oy * 2.6 - vy * 1.5) * dt; ox += vx * dt; oy += vy * dt; }
          while (hT[1] - th >= d) {
            for (k = K; k > 1; k--) { hT[k] = hT[k - 1]; }
            hT[1] = hT[2] - d;
          }
          /* ずれは今の空から古い跡へ、やわらかい縄のように遅れて伝わる */
          var fo = 1 - Math.exp(-dt * 26);
          for (k = K; k > 0; k--) { hX[k] += ((k > 1 ? hX[k - 1] : ox) - hX[k]) * fo; hY[k] += ((k > 1 ? hY[k - 1] : oy) - hY[k]) * fo; }
          hT[0] = th; hX[0] = ox; hY[0] = oy;
          var L = len();
          for (k = 0; k <= K; k++) { cs[k] = Math.cos(hT[k]); sn[k] = Math.sin(hT[k]); fade[k] = Math.pow(Math.max(0, 1 - (hT[k] - th) / L), 0.75); }
          var w0 = Math.max(1.15, 1.7 * u), dec = Math.exp(-dt * 0.55);
          for (i = 0; i < N; i++) {
            var a = sc[i], b = ss[i], m = mag[i], gl = glow[i], col = tint[i];
            var x0 = CX + hX[0] + a * cs[0] - b * sn[0], y0 = CY + hY[0] + a * sn[0] + b * cs[0];
            var w = w0 * (0.75 + m * 0.8 + gl * 0.9), A = (0.13 + 0.6 * m) + gl * 0.95;
            if (x0 > -9 && x0 < W + 9 && y0 < HOR + 30 * u) g.dot(x0, y0, w * 2.1, col, Math.min(1.6, 0.3 + A), 0.5);
            for (k = 1; k <= K; k++) {
              var x1 = CX + hX[k] + a * cs[k] - b * sn[k], y1 = CY + hY[k] + a * sn[k] + b * cs[k];
              if ((x0 > 0 || x1 > 0) && (x0 < W || x1 < W) && (y0 > 0 || y1 > 0) && y1 < HOR + 40 * u) {
                var f = A * (fade[k - 1] + fade[k]) * 0.5;
                if (f > 0.006) g.seg(x0, y0, x1, y1, w, col, f, 0.45);
              }
              x0 = x1; y0 = y1;
            }
            glow[i] = gl * dec;
          }
          /* 流れ星 */
          mt -= dt;
          if (mt < 0) { mt = S.rand(5, 10); x0 = S.rand(0.15, 0.85) * W; y0 = S.rand(0.06, 0.4) * H; meteor(x0, y0, false); S.ping(x0, y0, 0.3); }
          for (i = meteors.length - 1; i >= 0; i--) {
            var q = meteors[i]; q.t += dt;
            if (q.t > q.T) { meteors.splice(i, 1); continue; }
            q.x += q.vx * dt; q.y += q.vy * dt;
            var e = Math.sin(Math.min(1, q.t / q.T + 0.12) * Math.PI) * q.b, TL = Math.min(q.t, 0.42);
            for (k = 0; k < 14; k++) {
              var s0 = k / 14 * TL, s1 = (k + 1) / 14 * TL, z = 1 - k / 14;
              S.top.seg(q.x - q.vx * s0, q.y - q.vy * s0, q.x - q.vx * s1, q.y - q.vy * s1, 3.4 * u * (0.35 + z * 0.65), k < 4 ? S.pal[5] : S.pal[2], e * z * z, 0.5);
            }
            S.top.dot(q.x, q.y, 15 * u, S.pal[2], e * 0.7); S.top.dot(q.x, q.y, 4 * u, S.pal[5], e, 0.4);
          }
          ground();
        },
        uniforms: function () { uC[0] = CX + ox; uC[1] = CY + oy; uC[2] = th; uC[3] = HOR; return { uC: uC }; },
        down: function (p) { held++; vx = vy = 0; light(p.x, p.y, 190 * u, 1.2); meteor(p.x, p.y, true); },
        drag: function (p) {
          var lim = 270 * u, kf = 0.75 / Math.max(1, held) * Math.max(0.1, 1 - Math.hypot(ox, oy) / lim);
          /* 戻す向きには重くしない */
          if (p.dx * ox + p.dy * oy < 0) kf = 0.75 / Math.max(1, held);
          ox += p.dx * kf; oy += p.dy * kf; vx = p.vx * 0.15; vy = p.vy * 0.15;
          light(p.x, p.y, 120 * u, 0.8);
        },
        up: function () { held = Math.max(0, held - 1); },
        set: function (k) { if (k === 'stars') build(); if (k === 'trail') reset(); }
      };
    }
  });
})();
