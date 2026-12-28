/* TOPOPT — 重りを載せた鋼の板から、力のかからない部分が削られて橋の骨組みが残る。
   力のつり合いは JS で解き、シェーダー が鋼の質感・力のかかるところの赤熱・たわみを描く。支点と重りは 2D、火花は光の層 */
PULSE.piece('topopt', {
  pal: ['#04050a', '#0c121c', '#5c7c9a', '#d3e4f3', '#ff5a1e', '#ffbe46', '#fff2da'],
  look: { bloom: 0.95, thr: 0.62, grain: 0.04, vig: 0.34 },
  music: { mood: 'warm', touch: 'bell' },
  ink: true,
  tex: ['d', 'u'],
  ctl: [
    { k: 'mass', label: 'MASS', v: 0.34 },
    { k: 'span', opts: ['BRIDGE', 'ARM'] },
    { k: 'recast', label: 'RECAST', act: true }
  ],
  frag: `
uniform vec4 uDom;      // 板の左上と大きさ（CSS px）
uniform vec2 uGrid;     // 要素の数
uniform float uSag;     // たわみの大きさ（px）
uniform vec3 uLoad;     // 重りの位置と強さ
uniform float uFloor;   // 床の高さ（CSS px）
/* なめらかに広げて読む（3 次の B スプライン） */
vec4 bic(vec2 q) {
  vec2 st = q * uGrid - .5, i = floor(st), f = fract(st);
  vec2 w0 = (1. - f) * (1. - f) * (1. - f) / 6., w1 = (3. * f * f * f - 6. * f * f + 4.) / 6.;
  vec2 w3 = f * f * f / 6., w2 = 1. - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, h0 = (w1 / g0 - .5 + i) / uGrid, h1 = (w3 / g1 + 1.5 + i) / uGrid;
  return g0.y * (g0.x * texture(u_d, h0) + g1.x * texture(u_d, vec2(h1.x, h0.y)))
       + g1.y * (g0.x * texture(u_d, vec2(h0.x, h1.y)) + g1.x * texture(u_d, h1));
}
float inside(vec2 q) { vec2 m = (.5 - abs(q - .5)) * uDom.zw; return sat(m.x + .5) * sat(m.y + .5); }
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 q = (xy - uDom.xy) / uDom.zw;
  float es = uDom.z / uGrid.x;
  /* 重さでたわんだ分だけずらして読む */
  vec2 dsp = (texture(u_u, (clamp(q, 0., 1.) * uGrid + .5) / (uGrid + 1.)).rg * 2. - 1.) * uSag;
  vec2 qs = q - dsp / uDom.zw;
  float inb = inside(qs);
  vec4 s = bic(qs) * inb;
  vec2 ex = vec2(.5 / uGrid.x, 0.), ey = vec2(0., .5 / uGrid.y);
  vec2 gr = vec2(bic(qs + ex).r - bic(qs - ex).r, bic(qs + ey).r - bic(qs - ey).r) * inb;
  float gl = length(gr) + 1e-4;
  float dist = (s.r - .5) / gl * es;          // 輪郭までの距離（中が正）
  float body = smoothstep(-1., 1., dist) * inb;

  /* 地: 暗い作業台。板のあった範囲に点の方眼 */
  float box = inside(q);
  vec3 c = mix(uPal[0], uPal[1], .35 + .5 * box) * (.8 + .4 * fbm2(xy * .006));
  vec2 gq = fract(q * uGrid / 3.) - .5, gg = abs(fract(q * uGrid / 6.) - .5);
  c += uPal[2] * .1 * box * smoothstep(.09, .03, length(gq));
  c += uPal[2] * .035 * smoothstep(.47, .5, max(gg.x, gg.y)) * step(xy.y, uFloor);
  /* 磨いた床に、骨組みと熱が逆さに映る */
  if (xy.y > uFloor) {
    float fy = xy.y - uFloor, far = exp(-fy / (uDom.w * .3));
    vec2 qr = (vec2(xy.x + sin(xy.y * .11 + uT * .9) * (1. + fy * .05), uFloor - fy) - uDom.xy) / uDom.zw;
    vec4 r = bic(qr) * inside(qr);
    float rb = smoothstep(.35, .6, r.r);
    c = uPal[1] * (.55 + .5 * far) + uPal[2] * .07 * exp(-fy / 4.);
    c += (uPal[2] * .16 + mix(uPal[4], uPal[5], r.g) * r.g * r.g * .9) * rb * far;
  }
  /* 骨組みの影 */
  vec2 so = vec2(.016, .024) * min(uRes.x, uRes.y) / uDom.zw;
  c *= 1. - .62 * smoothstep(.3, .62, bic(qs - so).r) * inside(qs - so);
  /* 削られていく途中の材料は、赤い粉になって残る */
  float dust = smoothstep(.12, .46, s.r) * (1. - body);
  c += uPal[4] * dust * (.1 + .22 * n2(xy * .35 + uT * 2.));

  /* 鋼: 縁を面取りして、左上からの光を当てる */
  vec2 ld0 = xy - uLoad.xy;
  float bev = 1. - sat(dist / (es * .9));
  vec3 n = normalize(vec3(-gr / gl * bev * 1.3, 1.));
  float diff = sat(dot(n, normalize(vec3(-.5, -.66, .56))));
  float brush = n2(vec2(xy.x * .5, xy.y * .02) + 7.) * .35 + fbm2(xy * .012) * .65;
  vec3 st = uPal[2] * (.42 + .4 * brush) * (.3 + 1.2 * diff);
  st += uPal[3] * pow(diff, 9.) * .7 * bev;
  /* 力のかかるところほど赤く熱を持つ */
  float e = s.g * (.9 + .1 * sin(uT * 1.7 + xy.x * .02));
  vec3 hot = mix(uPal[4], uPal[5], smoothstep(.4, .9, e));
  st = st * (1. - .6 * e) + hot * pow(e, 1.7) * 1.5 + uPal[6] * smoothstep(.82, 1., e) * .5;
  /* 重りから骨組みへ、力が脈になって伝わる */
  float pulse = pow(.5 + .5 * sin(length(ld0) * .028 - uT * 1.6), 8.);
  st += mix(uPal[4], uPal[5], .5) * pulse * (.05 + .5 * e);
  st += uPal[5] * s.b * .55;
  st += uPal[3] * .2 * smoothstep(2.2, .4, abs(dist - 1.2));
  c = mix(c, st, body);

  vec2 ld = xy - uLoad.xy;
  c += uPal[5] * exp(-dot(ld, ld) / 2600.) * .16 * uLoad.z;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, c = S.c, unit = Math.max(0.8, Math.min(W, H) / 720);
    /* ---- 力のつり合い（4 節点の正方形要素・平面応力） */
    var nu = 0.3, Emin = 1e-3, PEN = 3;
    var kk = [0.5 - nu / 6, 0.125 + nu / 8, -0.25 - nu / 12, -0.125 + 3 * nu / 8, -0.25 + nu / 12, -0.125 - nu / 8, nu / 6, 0.125 - 3 * nu / 8];
    var KI = [0, 1, 2, 3, 4, 5, 6, 7, 1, 0, 7, 6, 5, 4, 3, 2, 2, 7, 0, 5, 6, 3, 4, 1, 3, 6, 5, 0, 7, 2, 1, 4,
      4, 5, 6, 7, 0, 1, 2, 3, 5, 4, 3, 2, 1, 0, 7, 6, 6, 3, 4, 1, 2, 7, 0, 5, 7, 2, 1, 4, 3, 6, 5, 0];
    var KE = new Float64Array(64), i;
    for (i = 0; i < 64; i++) KE[i] = kk[KI[i]] / (1 - nu * nu);

    var tall = H > W * 1.15, span = S.k.span | 0;
    var dw = W * (tall ? 0.9 : 0.93), dh = H * (tall ? 0.66 : 0.68), asp = Math.max(0.45, Math.min(2.6, dw / dh));
    var NY = Math.round(Math.sqrt(2300 / asp)), NX = Math.round(NY * asp), NE = NX * NY, NN = (NX + 1) * (NY + 1), ND = 2 * NN;
    var ES = Math.min(dw / NX, dh / NY), OX = (W - ES * NX) / 2, OY = (H - ES * NY) / 2 - H * 0.03, FLOOR = OY + ES * NY + 34 * unit;
    var EDOF = new Int32Array(NE * 8);
    for (var ex = 0; ex < NX; ex++) for (var ey = 0; ey < NY; ey++) {
      var el = ey * NX + ex, n1 = (NY + 1) * ex + ey, n2 = (NY + 1) * (ex + 1) + ey, o = el * 8;
      /* 左下・右下・右上・左上 */
      EDOF[o] = 2 * n1 + 2; EDOF[o + 1] = 2 * n1 + 3; EDOF[o + 2] = 2 * n2 + 2; EDOF[o + 3] = 2 * n2 + 3;
      EDOF[o + 4] = 2 * n2; EDOF[o + 5] = 2 * n2 + 1; EDOF[o + 6] = 2 * n1; EDOF[o + 7] = 2 * n1 + 1;
    }
    var X = new Float64Array(NE).fill(1), XN = new Float64Array(NE), DC = new Float64Array(NE), EE = new Float64Array(NE), CE = new Float64Array(NE);
    var TN = new Float32Array(NE), HEAT = new Float32Array(NE);
    var Ud = new Float64Array(ND), F = new Float64Array(ND), FIX = new Uint8Array(ND);
    var R = new Float64Array(ND), Z = new Float64Array(ND), Pd = new Float64Array(ND), Q = new Float64Array(ND), DIAG = new Float64Array(ND);
    var dpx = new Uint8Array(NE * 4), upx = new Uint8Array(NN * 4);
    var vol = 1, loadX = 0, loadY = 0, wantX = 0, wantY = 0, idle = 99, autoT = 0, age = 0, uref = 0, sag = 0, recastT = 0, since = 0;
    var holder = null, paintMode = 1, lastPing = -9;
    var SPN = 260, SX = new Float32Array(SPN), SY = new Float32Array(SPN), SVX = new Float32Array(SPN), SVY = new Float32Array(SPN), SL = new Float32Array(SPN), sn = 0;

    function node(ix, iy) { return (NY + 1) * ix + iy; }
    function supports() {
      FIX.fill(0); Ud.fill(0);
      var k, n;
      if (span === 0) {
        /* 橋: 下の両端で支える */
        for (k = 0; k <= 2; k++) { n = node(k, NY); FIX[2 * n] = FIX[2 * n + 1] = 1; n = node(NX - k, NY); FIX[2 * n] = FIX[2 * n + 1] = 1; }
        loadX = wantX = NX / 2; loadY = wantY = 0;
      } else {
        /* 腕: 左の壁に固定する */
        for (k = 0; k <= NY; k++) { n = node(0, k); FIX[2 * n] = FIX[2 * n + 1] = 1; }
        loadX = wantX = NX; loadY = wantY = NY / 2;
      }
      age = 0; uref = 0; vol = 1; X.fill(1);
    }
    function setLoad() {
      F.fill(0);
      var ix, d;
      if (span === 0) for (ix = 0; ix <= NX; ix++) { d = 2 * node(ix, 0) + 1; F[d] -= 1.3 / NX; }   // 道の重さ
      var x = Math.max(0, Math.min(NX, loadX)), y = Math.max(0, Math.min(NY, loadY));
      ix = Math.min(NX - 1, Math.floor(x));
      var iy = Math.min(NY - 1, Math.floor(y)), fx = x - ix, fy = y - iy, pw = span === 0 ? 0.8 : 1;
      d = 2 * node(ix, iy) + 1; if (!FIX[d]) F[d] -= (1 - fx) * (1 - fy) * pw;
      d = 2 * node(ix + 1, iy) + 1; if (!FIX[d]) F[d] -= fx * (1 - fy) * pw;
      d = 2 * node(ix, iy + 1) + 1; if (!FIX[d]) F[d] -= (1 - fx) * fy * pw;
      d = 2 * node(ix + 1, iy + 1) + 1; if (!FIX[d]) F[d] -= fx * fy * pw;
    }
    function matvec(x, y) {
      y.fill(0);
      for (var e = 0, o = 0; e < NE; e++, o += 8) {
        var Ee = EE[e];
        var u0 = x[EDOF[o]], u1 = x[EDOF[o + 1]], u2 = x[EDOF[o + 2]], u3 = x[EDOF[o + 3]], u4 = x[EDOF[o + 4]], u5 = x[EDOF[o + 5]], u6 = x[EDOF[o + 6]], u7 = x[EDOF[o + 7]];
        for (var r = 0, k = 0; r < 8; r++, k += 8) {
          y[EDOF[o + r]] += Ee * (KE[k] * u0 + KE[k + 1] * u1 + KE[k + 2] * u2 + KE[k + 3] * u3 + KE[k + 4] * u4 + KE[k + 5] * u5 + KE[k + 6] * u6 + KE[k + 7] * u7);
        }
      }
      for (var d = 0; d < ND; d++) if (FIX[d]) y[d] = x[d];
    }
    /* 前の答えから少しずつ解き進める（共役勾配法） */
    function solve(iters) {
      var d, e, k;
      DIAG.fill(0);
      for (e = 0; e < NE; e++) for (k = 0; k < 8; k++) DIAG[EDOF[e * 8 + k]] += EE[e] * KE[0];
      for (d = 0; d < ND; d++) if (FIX[d]) { DIAG[d] = 1; Ud[d] = 0; }
      matvec(Ud, Q);
      var rz = 0;
      for (d = 0; d < ND; d++) { R[d] = (FIX[d] ? 0 : F[d]) - Q[d]; Z[d] = R[d] / DIAG[d]; Pd[d] = Z[d]; rz += R[d] * Z[d]; }
      for (var it = 0; it < iters && rz > 1e-14; it++) {
        matvec(Pd, Q);
        var pq = 0;
        for (d = 0; d < ND; d++) pq += Pd[d] * Q[d];
        if (pq <= 0) break;
        var al = rz / pq, rz2 = 0;
        for (d = 0; d < ND; d++) { Ud[d] += al * Pd[d]; R[d] -= al * Q[d]; Z[d] = R[d] / DIAG[d]; rz2 += R[d] * Z[d]; }
        var be = rz2 / rz; rz = rz2;
        for (d = 0; d < ND; d++) Pd[d] = Z[d] + be * Pd[d];
      }
    }
    /* 力を運んでいない要素から材料を減らす */
    /* 重くならないよう、つり合いは毎フレーム少しずつ解き、材料の更新は 2 フレームに 1 回にする */
    var tick = 0;
    function optimize() {
      var e, k, j, ix, iy;
      for (e = 0; e < NE; e++) EE[e] = Emin + X[e] * X[e] * X[e] * (1 - Emin);
      setLoad();
      solve(12);
      if (tick++ & 1) return;
      var mean = 0, cnt = 0;
      for (e = 0; e < NE; e++) {
        var o = e * 8, s = 0;
        for (k = 0; k < 8; k++) {
          var t = 0;
          for (j = 0; j < 8; j++) t += KE[k * 8 + j] * Ud[EDOF[o + j]];
          s += Ud[EDOF[o + k]] * t;
        }
        CE[e] = s;
        DC[e] = -PEN * X[e] * X[e] * (1 - Emin) * s;
        if (X[e] > 0.5) { mean += EE[e] * s; cnt++; }
      }
      mean = mean / Math.max(1, cnt) + 1e-12;
      for (e = 0; e < NE; e++) {
        var h = X[e] > 0.3 ? Math.min(1, Math.pow(Math.max(0, EE[e] * CE[e] / mean - 0.6) / 6, 0.75)) : 0;
        HEAT[e] += (h - HEAT[e]) * 0.3; if (HEAT[e] < 1e-4) HEAT[e] = 0;
      }
      /* まわりとならして、市松模様になるのを防ぐ */
      for (iy = 0; iy < NY; iy++) for (ix = 0; ix < NX; ix++) {
        var num = 0, den = 0;
        for (j = Math.max(0, iy - 2); j <= Math.min(NY - 1, iy + 2); j++) for (k = Math.max(0, ix - 2); k <= Math.min(NX - 1, ix + 2); k++) {
          var w = 2.1 - Math.sqrt((k - ix) * (k - ix) + (j - iy) * (j - iy));
          if (w > 0) { num += w * X[j * NX + k] * DC[j * NX + k]; den += w; }
        }
        XN[iy * NX + ix] = num / (den * Math.max(1e-3, X[iy * NX + ix]));
      }
      for (e = 0; e < NE; e++) DC[e] = XN[e];
      var l1 = 0, l2 = 1e9, move = 0.06, target = Math.min(0.985, vol) * NE;
      while ((l2 - l1) / (l1 + l2) > 1e-3 && l2 > 1e-30) {
        var lm = 0.5 * (l1 + l2), sum = 0;
        for (e = 0; e < NE; e++) {
          var xn = X[e] * Math.sqrt(Math.max(0, -DC[e]) / lm);
          xn = Math.max(0, Math.max(X[e] - move, Math.min(1, Math.min(X[e] + move, xn))));
          XN[e] = xn; sum += xn;
        }
        if (sum > target) l1 = lm; else l2 = lm;
      }
      for (e = 0; e < NE; e++) {
        /* 急に削れたところから火花が飛ぶ */
        if (X[e] - XN[e] > 0.05 && X[e] > 0.35 && X[e] < 0.9 && Math.random() < 0.05) spark(OX + (e % NX + 0.5) * ES, OY + (Math.floor(e / NX) + 0.5) * ES, 1, 60);
        X[e] = XN[e];
      }
      if (span === 0) for (e = 0; e < NX; e++) X[e] = 1;   // 橋の道（いちばん上の段）は削らない
    }
    function spark(x, y, n, v) {
      for (var k = 0; k < n; k++) {
        var a = S.rand(0, 6.28), sp = S.rand(0.3, 1) * v;
        SX[sn] = x; SY[sn] = y; SVX[sn] = Math.cos(a) * sp; SVY[sn] = Math.sin(a) * sp - v * 0.6; SL[sn] = S.rand(0.6, 1);
        sn = (sn + 1) % SPN;
      }
    }
    function upload() {
      var e, o, umax = 1e-12, n;
      for (e = 0; e < NE; e++) {
        o = e * 4;
        dpx[o] = X[e] * 255; dpx[o + 1] = HEAT[e] * 255; dpx[o + 2] = TN[e] * 255; dpx[o + 3] = 255;
      }
      for (n = 0; n < ND; n++) { var a = Ud[n] < 0 ? -Ud[n] : Ud[n]; if (a > umax) umax = a; }
      /* たわみは、削る前の板のたわみを基準にして見せる */
      if (age === 24) uref = umax;
      var want = uref > 0 ? Math.min(20, 2.2 * umax / uref) * unit : 0;
      sag += (want - sag) * 0.08;
      for (var iy = 0; iy <= NY; iy++) for (var ix = 0; ix <= NX; ix++) {
        n = node(ix, iy); o = (iy * (NX + 1) + ix) * 4;
        upx[o] = 127.5 + 127.5 * Ud[2 * n] / umax; upx[o + 1] = 127.5 - 127.5 * Ud[2 * n + 1] / umax; upx[o + 2] = 0; upx[o + 3] = 255;
      }
      S.tex('d', NX, NY, dpx, { fmt: 'rgba8', linear: true });
      S.tex('u', NX + 1, NY + 1, upx, { fmt: 'rgba8', linear: true });
    }
    function each(gx, gy, r, fn) {
      for (var ey = Math.max(0, Math.floor(gy - r)); ey < Math.min(NY, Math.ceil(gy + r)); ey++)
        for (var ex = Math.max(0, Math.floor(gx - r)); ex < Math.min(NX, Math.ceil(gx + r)); ex++)
          if (Math.hypot(ex + 0.5 - gx, ey + 0.5 - gy) < r) fn(ey * NX + ex);
    }
    function paint(gx, gy, r) { each(gx, gy, r, function (e) { X[e] = paintMode > 0 ? 1 : 0.001; TN[e] = 1; }); }
    function gridX(x) { return Math.max(0, Math.min(NX, (x - OX) / ES)); }
    function gridY(y) { return Math.max(0, Math.min(NY, (y - OY) / ES)); }
    var sagMax = 1e-12, lx = 0, ly = 0;

    supports();
    optimize(); optimize(); upload();

    function pin(x, y) {
      var r = 21 * unit;
      c.fillStyle = S.col(2, 0.85);
      c.beginPath(); c.moveTo(x, y); c.lineTo(x - r, FLOOR); c.lineTo(x + r, FLOOR); c.fill();
      c.fillStyle = S.col(3, 0.9);
      c.beginPath(); c.arc(x, y + 1, 5 * unit, 0, 6.283); c.fill();
    }
    function weight(x, y, hang) {
      var w = 27 * unit, h = 36 * unit, top = hang ? y + 20 * unit : y - h - 3 * unit;
      if (hang) { c.strokeStyle = S.col(3, 0.8); c.lineWidth = 1.6 * unit; c.beginPath(); c.moveTo(x, y); c.lineTo(x, top + 4); c.stroke(); }
      /* 影 → 分銅の体 → 照り */
      c.fillStyle = 'rgba(0,0,0,0.4)';
      c.beginPath(); c.moveTo(x - w * 0.62 + 5, top + 6); c.lineTo(x + w * 0.62 + 5, top + 6); c.lineTo(x + w + 5, top + h + 6); c.lineTo(x - w + 5, top + h + 6); c.fill();
      var gr = c.createLinearGradient(x - w, 0, x + w, 0);
      gr.addColorStop(0, S.mixc(4, 5, 0.75)); gr.addColorStop(0.35, S.mixc(5, 6, 0.5)); gr.addColorStop(1, S.mixc(4, 0, 0.45));
      c.fillStyle = gr;
      c.beginPath(); c.moveTo(x - w * 0.62, top); c.lineTo(x + w * 0.62, top); c.lineTo(x + w, top + h); c.lineTo(x - w, top + h); c.fill();
      c.fillStyle = S.mixc(4, 0, 0.3);
      c.fillRect(x - w, top + h - 5 * unit, w * 2, 5 * unit);
      c.strokeStyle = S.mixc(5, 6, 0.4); c.lineWidth = 3 * unit;
      c.beginPath(); c.arc(x, top - 5 * unit, 6 * unit, 0, 6.283); c.stroke();
    }

    return {
      frame: function (dt) {
        var e, k, pal = S.pal;
        age++; since += dt; idle += dt;
        /* 材料の量は MASS で決まる。板いっぱいから少しずつ削る */
        var volT = recastT > 0 ? 1 : 0.2 + S.k.mass * 0.4;
        vol += (volT - vol) * Math.min(1, dt * (recastT > 0 ? 3 : 0.3));
        if (recastT > 0) recastT -= dt;
        /* しばらくすると板が埋め戻されて、また削り直す */
        if (since > 80 && idle > 7) { recastT = 2.2; since = 0; }
        if (idle > 6) {
          /* 放っておくと、重りがゆっくり行き来する */
          autoT += dt;
          var s = Math.sin(autoT * 6.283 / 40);
          if (span === 0) { wantX = NX * (0.5 + 0.36 * s); wantY = 0; } else { wantX = NX; wantY = NY * (0.5 + 0.4 * s); }
          loadX += (wantX - loadX) * Math.min(1, dt * 0.9); loadY += (wantY - loadY) * Math.min(1, dt * 0.9);
        }
        for (e = 0; e < NE; e++) if (TN[e] > 0) TN[e] = Math.max(0, TN[e] - dt * 0.6);
        optimize();
        sagMax = 1e-12;
        for (k = 0; k < ND; k++) { var a = Ud[k] < 0 ? -Ud[k] : Ud[k]; if (a > sagMax) sagMax = a; }
        upload();

        /* 支点と重り（2D） */
        var by = OY + NY * ES;
        if (span === 0) { pin(OX + ES, by); pin(OX + (NX - 1) * ES, by); }
        else {
          c.fillStyle = S.col(2, 0.5); c.fillRect(OX - 16 * unit, OY - 12, 14 * unit, FLOOR - OY + 12);
          c.strokeStyle = S.col(2, 0.75); c.lineWidth = 2 * unit; c.beginPath();
          for (k = -12; k < FLOOR - OY - 10 * unit; k += 9 * unit) { c.moveTo(OX - 16 * unit, OY + k); c.lineTo(OX - 28 * unit, OY + k + 10 * unit); }
          c.stroke();
        }
        var px = OX + loadX * ES, py = OY + loadY * ES;
        if (uref) {
          var nn = node(Math.round(Math.max(0, Math.min(NX, loadX))), Math.round(Math.max(0, Math.min(NY, loadY))));
          var sc = sag / sagMax;
          px += Ud[2 * nn] * sc; py -= Ud[2 * nn + 1] * sc;
        }
        weight(px, py, span === 1 || loadY > 2);
        g.dot(px, py, 34 * unit, pal[4], 0.3);
        g.dot(px, py, 7 * unit, pal[6], 0.8, 0.3);
        lx = px; ly = py;

        for (k = 0; k < SPN; k++) {
          if (SL[k] <= 0) continue;
          SL[k] -= dt * 1.1; SVY[k] += 260 * dt; SX[k] += SVX[k] * dt; SY[k] += SVY[k] * dt;
          g.line(SX[k] - SVX[k] * 0.03, SY[k] - SVY[k] * 0.03, SX[k], SY[k], 2, pal[5], Math.max(0, SL[k]) * 0.9);
        }
      },
      uniforms: function () {
        return { uDom: [OX, OY, NX * ES, NY * ES], uGrid: [NX, NY], uSag: sag, uLoad: [lx, ly, 1], uFloor: FLOOR };
      },
      down: function (p) {
        if (holder !== null) return;
        holder = p.id; idle = 0;
        var gx = gridX(p.x), gy = gridY(p.y);
        loadX = wantX = gx; loadY = wantY = gy;
        /* 押した場所の材料を、空いていれば足し、詰まっていれば削る */
        var mean = 0, cnt = 0;
        each(gx, gy, 4.5, function (e) { mean += X[e]; cnt++; });
        paintMode = cnt && mean / cnt > 0.5 ? -1 : 1;
        paint(gx, gy, 6);
        spark(p.x, p.y, 16, 150);
      },
      drag: function (p) {
        if (p.id !== holder) return;
        idle = 0;
        var gx = gridX(p.x), gy = gridY(p.y);
        loadX = wantX = gx; loadY = wantY = gy;
        paint(gx, gy, 3.6);
        if (Math.random() < 0.5) spark(p.x, p.y, 2, 120);
      },
      up: function (p) { if (p.id === holder) { holder = null; spark(p.x, p.y, 8, 110); } },
      set: function (k, v) {
        if (k === 'span') { span = v | 0; supports(); TN.fill(0); HEAT.fill(0); autoT = 0; idle = 99; since = 0; }
        if (k === 'recast') { recastT = 1.6; }
      }
    };
  }
});
