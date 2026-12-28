/* SWARMALATOR — 位置と向き（位相）を持つ粒。向きを色にして、光の針と残像で描く。輪・渦・ちぎれた房へ順に移る */
PULSE.piece('swarmalator', {
  pal: ['#04040c', '#120f2c', '#35d4ff', '#7a5cff', '#ff48a4', '#ffd2a0', '#f4f6ff'],
  look: { bloom: 0.9, thr: 0.55, trail: 0.8, grain: 0.03, vig: 0.34 },
  music: { mood: 'glass', touch: 'chime' },
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.5 },
    { k: 'mode', opts: ['AUTO', 'RING', 'SWIRL', 'SPLIT'] }
  ],
  frag: `
/* 奥に細かい星。粒の光の後ろに遠さを出す */
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 q = rot(uT * .004) * p * 26.;
  vec2 id = floor(q), f = fract(q) - .5;
  vec2 o = (h22(id) - .5) * .8;
  float r = h21(id + 3.7);
  float s = smoothstep(.07, 0., length(f - o)) * step(.6, r);
  vec3 c = mix(uPal[5], uPal[6], fract(r * 7.)) * s * (.25 + .3 * sin(uT * .8 + r * 50.)) ;
  /* 奥のもや: 中心のまわりを 4 色がゆっくり巡る */
  float an = atan(p.y, p.x) / TAU + uT * .012, rd = length(p);
  float u = fract(an) * 4.;
  int i0 = int(floor(u)), i1 = (i0 + 1) % 4;
  vec3 hue = mix(uPal[2 + i0], uPal[2 + i1], smoothstep(0., 1., fract(u)));
  float hz = fbm2(p * 1.3 + vec2(uT * .02, -uT * .015));
  c += hue * smoothstep(.3, .85, hz) * exp(-rd * rd * .5) * smoothstep(.3, 1.2, rd) * .05;
  float d = dot(xy - uPtr.xy, xy - uPtr.xy);
  c += uPal[6] * exp(-d / 9000.) * uPtr.w * .06;
  return vec4(max(c, 0.), 0.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, TAU = 6.283185;
    var N = W * H > 600000 ? 600 : 420;
    var X = new Float32Array(N), Y = new Float32Array(N), TH = new Float32Array(N);
    var DX = new Float32Array(N), DY = new Float32Array(N), DT = new Float32Array(N);
    var CS = new Float32Array(N), SN = new Float32Array(N), EX = new Float32Array(N), OM = new Float32Array(N), LW = new Float32Array(N).fill(1);
    var i;
    /* はじめから輪になっているように置く（向きは、輪の上の角度と同じ） */
    for (i = 0; i < N; i++) {
      var a = S.rand(0, TAU), r = Math.sqrt(S.rand(0.2, 1.75));
      X[i] = Math.cos(a) * r; Y[i] = Math.sin(a) * r; TH[i] = a + S.rand(-0.3, 0.3);
    }
    /* 向き → 色。4 色をひと回りでつなぐ */
    var TAB = 64, tab = [], hues = [S.pal[2], S.pal[3], S.pal[4], S.pal[5]];
    for (i = 0; i < TAB; i++) {
      var u = i / TAB * 4, k0 = Math.floor(u) % 4, k1 = (k0 + 1) % 4, f = u - Math.floor(u);
      f = f * f * (3 - 2 * f);
      tab.push([hues[k0][0] + (hues[k1][0] - hues[k0][0]) * f, hues[k0][1] + (hues[k1][1] - hues[k0][1]) * f, hues[k0][2] + (hues[k1][2] - hues[k0][2]) * f]);
    }
    var white = S.pal[6], col = [0, 0, 0];

    /* 状態の巡り方: J=向きの近い粒ほど引き合う強さ, K=近い粒と向きを揃える（負なら散らす）強さ */
    var SEQ = [
      { J: 1, K: 0, t: 8 },        // 輪
      { J: 1, K: -0.75, t: 26 },   // 2 つの流れが逆向きに回る渦
      { J: 1, K: -0.1, t: 24 },    // ちぎれた房
      { J: 0.1, K: 1, t: 8 },      // 向きが揃って 1 色
      { J: 0.1, K: -1, t: 7 },     // 向きが散る
      { J: 1, K: 0, t: 18 }
    ];
    var FIX = [null, SEQ[0], SEQ[1], SEQ[2]];
    var si = 0, st = 0, J = 1, K = 0;
    var cx = 0, cy = 0, scale = 0, paint = 0;
    var PXm = new Float32Array(5), PYm = new Float32Array(5), np = 0;

    function step(h) {
      var i, j, invN = 1 / N;
      for (i = 0; i < N; i++) { CS[i] = Math.cos(TH[i]); SN[i] = Math.sin(TH[i]); DX[i] = 0; DY[i] = 0; DT[i] = 0; }
      for (i = 0; i < N; i++) {
        var xi = X[i], yi = Y[i], ci = CS[i], si2 = SN[i], ax = 0, ay = 0, at = 0;
        for (j = i + 1; j < N; j++) {
          var rx = X[j] - xi, ry = Y[j] - yi, d2 = rx * rx + ry * ry + 1e-4, d = Math.sqrt(d2);
          var cosd = CS[j] * ci + SN[j] * si2, sind = SN[j] * ci - CS[j] * si2;
          var f = (1 + J * cosd) / d - 1 / d2;
          var fx = rx * f, fy = ry * f;
          ax += fx; ay += fy; DX[j] -= fx; DY[j] -= fy;
          var gq = sind / d;
          at += gq; DT[j] -= gq;
        }
        DX[i] += ax; DY[i] += ay; DT[i] += at;
      }
      for (i = 0; i < N; i++) {
        var vx = DX[i] * invN, vy = DY[i] * invN;
        /* 指のそばの粒は指へ引き寄せられ、指のまわりに輪になってとどまる */
        for (var q = 0; q < np; q++) {
          var qx = PXm[q] - X[i], qy = PYm[q] - Y[i], qd = Math.sqrt(qx * qx + qy * qy) + 0.02;
          if (qd < 0.6) { var kk = (1 - qd / 0.6) * 1.3 * Math.max(-1.2, Math.min(1, (qd - 0.2) / 0.1)); vx += qx / qd * kk; vy += qy / qd * kk; }
        }
        var mv = Math.sqrt(vx * vx + vy * vy) * h;
        if (mv > 0.07) { vx *= 0.07 / mv; vy *= 0.07 / mv; }
        X[i] += vx * h; Y[i] += vy * h;
        OM[i] = 0.06 + K * DT[i] * invN;
        TH[i] += OM[i] * h;
      }
    }
    /* 触れた粒の向きを、ひとつの色へ寄せる */
    function poke(sx, sy, R, amt) {
      for (var i = 0; i < N; i++) {
        var dx = W / 2 + (X[i] - cx) * scale - sx, dy = H / 2 + (Y[i] - cy) * scale - sy, d = Math.sqrt(dx * dx + dy * dy);
        if (d > R) continue;
        var k = 1 - d / R, da = paint - TH[i]; da = Math.atan2(Math.sin(da), Math.cos(da));
        TH[i] += da * Math.min(1, amt * (0.5 + 0.5 * k));
        EX[i] = Math.max(EX[i], 0.4 + 0.6 * k);
      }
    }

    return {
      frame: function (dt) {
        /* 状態を進める */
        var mode = S.k.mode | 0, tg = FIX[mode] || SEQ[si];
        if (!mode) { st += dt; if (st > SEQ[si].t) { st = 0; si = (si + 1) % SEQ.length; if (si === 0) si = 1; S.ping(W / 2, H / 2, 0.3); } }
        var kq = Math.min(1, dt * 0.8);
        J += (tg.J - J) * kq; K += (tg.K - K) * kq;

        np = Math.min(5, S.ptr.length);
        for (var q = 0; q < np; q++) { PXm[q] = cx + (S.ptr[q].x - W / 2) / (scale || 1); PYm[q] = cy + (S.ptr[q].y - H / 2) / (scale || 1); }
        var ups = 1.8 + S.k.speed * 5.2, rate = ups * dt;
        step(rate * 0.5); step(rate * 0.5);

        /* 群れ全体が画面に収まるよう、中心と縮尺をゆっくり追う */
        var mx = 0, my = 0, rr = 0;
        for (i = 0; i < N; i++) { mx += X[i]; my += Y[i]; }
        mx /= N; my /= N;
        for (i = 0; i < N; i++) { var ex = X[i] - mx, ey = Y[i] - my; rr += ex * ex + ey * ey; }
        var ext = Math.max(1.15, Math.sqrt(rr / N) * 1.45);
        var want = Math.min(W, H) * 0.44 / ext, kv = scale ? Math.min(1, dt * 0.7) : 1;
        cx += (mx - cx) * kv; cy += (my - cy) * kv; scale += (want - scale) * kv;

        var L = Math.max(7, Math.min(15, scale * 0.07)), ox = W / 2, oy = H / 2;
        for (i = 0; i < N; i++) {
          var th = TH[i], sx = ox + (X[i] - cx) * scale, sy = oy + (Y[i] - cy) * scale;
          var ti = ((th / TAU % 1 + 1) % 1 * TAB) | 0, c = tab[ti], e = EX[i];
          if (e > 0) {
            EX[i] = e = Math.max(0, e - dt * 0.8);
            col[0] = c[0] + (white[0] - c[0]) * e * 0.4; col[1] = c[1] + (white[1] - c[1]) * e * 0.4; col[2] = c[2] + (white[2] - c[2]) * e * 0.4;
            c = col;
          }
          /* 向きが速く回っている粒は、針を縮めて点にする（残像が扇に開いてちらつかないように） */
          var om = OM[i] * ups * 1.3, lw = LW[i] += (1 / (1 + om * om) - LW[i]) * Math.min(1, dt * 4);
          var ll = L * (0.12 + 0.88 * lw) * (1 + e * 1.2), cc = Math.cos(th) * ll, ss = Math.sin(th) * ll;
          g.dot(sx, sy, L * 2.6, c, 0.004 + e * 0.004);
          g.line(sx - cc * 0.4, sy - ss * 0.4, sx + cc, sy + ss, 2.4 + e * 1.5 + (1 - lw), c, 0.08 + e * 0.05, 0.5);
          g.dot(sx + cc, sy + ss, 2.4 + e * 1.5 + (1 - lw) * 1.6, c, 0.13 + e * 0.06, 0.3);
        }
        for (q = 0; q < S.ptr.length; q++) g.dot(S.ptr[q].x, S.ptr[q].y, 70, tab[((paint / TAU % 1 + 1) % 1 * TAB) | 0], 0.006);
      },
      down: function (p) { paint += 1.9; poke(p.x, p.y, 170, 1); },
      drag: function (p) { poke(p.x, p.y, 110, 0.5); },
      set: function (k) { if (k === 'mode') st = 0; }
    };
  }
});
