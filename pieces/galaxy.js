/* GALAXY — 渦巻銀河。星は 1 つずつ楕円の軌道を回る光の点で、腕は軌道の混み合うところにできる。腕のもやと暗い筋は同じ式をシェーダーで解いて重ねる */
PULSE.piece('galaxy', {
  pal: ['#010206', '#080a1c', '#8fb6ff', '#ffc27a', '#ff5c8e', '#ffffff'],
  look: { bloom: 1.0, thr: 0.55, grain: 0.03, vig: 0.3 },
  music: { mood: 'deep', touch: 'chime' },
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.4 },
    { k: 'tilt', label: 'TILT', v: 0.5 },
    { k: 'twist', label: 'TWIST', v: 0.5 }
  ],
  frag: `
uniform vec2 uCtr;
uniform float uR, uPa, uCi, uPat, uTw;
const float A1 = .1, K0 = .74;
vec2 rt(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 遠くの星と、うすい雲 */
  vec2 cell = floor(xy / 2.6); float h = h21(cell);
  vec3 c = mix(uPal[2], uPal[3], h21(cell + 7.)) * smoothstep(.9962, 1., h) * (.55 + .45 * sin(uT * (.4 + h21(cell + 3.) * 1.6) + h * 90.)) * .7;
  c += uPal[1] * .55 * pow(fbm2(p * 1.2 + 4.), 2.) + uPal[4] * .012 * fbm2(p * .9 - 2.);
  /* 画面の点を円盤の上に戻し、そこを通る軌道（長半径 a と位相）を求める */
  vec2 d = rt((xy - uCtr) / uR, -uPa);
  float rb = length(vec2(d.x, d.y / mix(uCi, 1., .55)));
  d.y /= uCi;
  vec2 q = rt(d, -uPat), l = q;
  float a = length(q);
  for (int i = 0; i < 4; i++) { l = rt(q, uTw * log(1. + a / A1)); a = length(vec2(l.x, l.y / K0)); }
  float s2 = 2. * l.x * (l.y / K0) / max(a * a, 1e-5);
  float qq = uTw * a / (a + A1) * (1. - K0 * K0) / (2. * K0);
  float arm = min(1. / max(1. - qq * s2, .2), 4.5);   // 軌道の混み具合（1=ふつう）
  float mott = fbm2(q * 7. + 3.);
  vec3 hz = uPal[2] * exp(-a / .45) * (.015 + .15 * (arm - .55)) * (.45 + mott);
  /* 腕の内側を走る暗い筋と、星の生まれる赤い雲 */
  hz *= 1. - .75 * smoothstep(.45, .68, fbm2(q * 11. + vec2(1.7, 9.2))) * sat(arm - 1.1);
  hz += uPal[4] * smoothstep(.6, .85, n2(q * 24. + 5.)) * sat(arm - 2.) * exp(-a / .4) * .3;
  hz *= smoothstep(1.25, .7, a);
  /* 中心のふくらみ */
  hz += uPal[3] * (.6 * exp(-rb / .035) + .16 * exp(-rb / .12)) + uPal[5] * .2 * exp(-rb / .01);
  c += hz;
  float t = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 9000.) * uPtr.w;
  c += uPal[2] * t * .05;
  return vec4(c, 0.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g;
    var unit = Math.max(0.6, Math.min(1.3, Math.min(W, H) / 720));
    var N = W * H > 700000 ? 30000 : 16000, NG = Math.round(N * 0.012);
    var A1 = 0.1, V0 = 0.03;
    var A = new Float32Array(N), A0 = new Float32Array(N), K = new Float32Array(N), KT = new Float32Array(N), PH = new Float32Array(N);
    var JO = new Float32Array(N), OC = new Float32Array(N), OS = new Float32Array(N), WS = new Float32Array(N), Q = new Float32Array(N);
    var Z = new Float32Array(N), LUM = new Float32Array(N), RAD = new Float32Array(N), BL = new Float32Array(N), CI = new Uint8Array(N);
    var HEAT = new Float32Array(N), TCH = new Uint8Array(N), CAP = new Int16Array(N);
    var SX = new Float32Array(N), SY = new Float32Array(N), FX = new Float32Array(N), FY = new Float32Array(N);
    var TW = 3.2, pat = S.rand(0, 6.28), CX = W / 2, CY = H / 2, R = 1, ci = 0.65, si = 0.76;
    var pa = H > W * 1.1 ? Math.PI / 2 + 0.22 : -0.2, cpa = Math.cos(pa), spa = Math.sin(pa), cpt = 1, spt = 0;
    var nova = { i: -1, t: 0, next: 5 }, col = [0, 0, 0], held = 0, MAXH = Math.round(N * 0.05);
    function gauss() { return (Math.random() + Math.random() + Math.random() - 1.5) * 1.15; }
    /* 星の色: 内側は古い橙の星、腕は若い青白い星、ところどころに赤い星雲 */
    var COLS = [];
    for (var q = 0; q < 12; q++) COLS.push(S.mix(3, 2, q / 11));
    COLS.push(S.pal[4], S.pal[5]);

    function orbit(i) {   // 軌道の向き・速さ・混み具合の係数を、長半径から決め直す
      var a = A[i], o = -TW * Math.log(1 + a / A1) + JO[i], k = K[i];
      OC[i] = Math.cos(o); OS[i] = Math.sin(o);
      WS[i] = V0 / Math.sqrt(a * a + 0.0036);
      Q[i] = TW * a / (a + A1) * (1 - k * k) / (2 * k);
    }
    for (var i = 0; i < N; i++) {
      var a = -Math.log(1 - Math.random() * 0.96) * 0.27, bulge = false;
      if (Math.random() < 0.3) a = Math.sqrt(Math.random()) * 0.66;
      if (Math.random() < 0.07) { a = Math.random() * Math.random() * 0.13; bulge = true; }
      A[i] = A0[i] = Math.min(1.15, a + 0.006 * Math.random());
      K[i] = KT[i] = Math.max(0.6, Math.min(0.95, 0.74 + gauss() * 0.04));
      PH[i] = Math.random() * 6.2832; JO[i] = gauss() * 0.13;
      Z[i] = gauss() * (bulge ? 0.05 : 0.012);
      var u = Math.random(), young = Math.max(0, Math.min(1, (A[i] - 0.08) / 0.4)) * (0.55 + 0.45 * Math.random());
      BL[i] = young;
      CI[i] = u < 0.008 && !bulge ? 12 : u < 0.036 && u > 0.03 ? 13 : Math.round(young * 11);
      LUM[i] = (u < 0.036 && u > 0.03 ? 0.8 : 0.22 + Math.random() * 0.4) * (bulge ? 0.32 : A[i] < 0.12 ? 0.6 : 1);
      RAD[i] = (u < 0.036 && u > 0.03 ? 2.1 : 0.95 + Math.random() * 0.6) * unit;
      if (i < NG) { RAD[i] = S.rand(16, 34) * unit; CI[i] = Math.random() < 0.55 ? 12 : 9; A[i] = A0[i] = S.rand(0.12, 0.7); Z[i] = 0; BL[i] = 1; }
      orbit(i);
    }
    function release(i) {   // 放された星は、いまの場所を通る円い軌道に乗る
      var dx = (SX[i] - CX) / R, dy = (SY[i] - CY) / R;
      var x1 = dx * cpa + dy * spa, y1 = (-dx * spa + dy * cpa) / ci;
      var x = x1 * cpt + y1 * spt, y = -x1 * spt + y1 * cpt;
      A[i] = Math.max(0.015, Math.min(1.25, Math.hypot(x, y)));
      K[i] = 1; orbit(i);
      PH[i] = Math.atan2(y, x) - (-TW * Math.log(1 + A[i] / A1) + JO[i]);
      CAP[i] = 0; TCH[i] = 1; HEAT[i] = 1; Z[i] *= 0.3; held--;
    }
    function grab(i, id) {
      CAP[i] = id + 1; held++;
      /* 塊はまん中ほど濃い */
      FX[i] = gauss() * 40 * unit; FY[i] = gauss() * 40 * unit;
    }

    return {
      frame: function (dt) {
        var ptrs = S.ptr, np = ptrs.length, i, j;
        var sp = 0.25 + S.k.speed * 2.0, dts = dt * sp;
        pat += 0.011 * dts;
        cpt = Math.cos(pat); spt = Math.sin(pat);
        ci = 1 - 0.7 * S.k.tilt; si = Math.sqrt(1 - ci * ci);
        var ex = Math.sqrt(cpa * cpa + ci * ci * spa * spa), ey = Math.sqrt(spa * spa + ci * ci * cpa * cpa);
        R = Math.min(W / 2 / ex, H / 2 / ey) * 1.75;
        var kA = 1 - Math.exp(-dts / 45), kK = 1 - Math.exp(-dts / 24), kH = Math.exp(-dt / 13);
        var Rc = 95 * unit, Rc2 = Rc * Rc, rate = held < MAXH ? dt * 4 : 0, lerp = Math.min(1, dt * 7);
        var hot = S.pal[5], sw = Math.cos(dt * 1.2), sn = Math.sin(dt * 1.2);

        for (i = 0; i < N; i++) {
          var sx, sy, al, c = COLS[CI[i]], rad = RAD[i];
          if (CAP[i]) {
            /* つかまれた星: 指のまわりの塊へ寄る。塊はゆっくり回る */
            var pp = null;
            for (j = 0; j < np; j++) if (ptrs[j].id === CAP[i] - 1) pp = ptrs[j];
            if (!pp) { release(i); continue; }
            var fx = FX[i] * sw - FY[i] * sn; FY[i] = FX[i] * sn + FY[i] * sw; FX[i] = fx;
            sx = SX[i] += (pp.x + FX[i] - SX[i]) * lerp; sy = SY[i] += (pp.y + FY[i] - SY[i]) * lerp;
            HEAT[i] = 1;
            col[0] = c[0] + (hot[0] - c[0]) * 0.3; col[1] = c[1] + (hot[1] - c[1]) * 0.3; col[2] = c[2] + (hot[2] - c[2]) * 0.3;
            if (i < NG) g.dot(sx, sy, rad, col, 0.02); else g.dot(sx, sy, rad, col, LUM[i] * 0.65);
            continue;
          }
          if (TCH[i]) {
            /* 触られた星は、何十秒もかけて元の軌道へ戻る */
            A[i] += (A0[i] - A[i]) * kA; K[i] += (KT[i] - K[i]) * kK; HEAT[i] *= kH;
            orbit(i);
            if (HEAT[i] < 0.02 && Math.abs(A[i] - A0[i]) < 0.003) { TCH[i] = 0; HEAT[i] = 0; A[i] = A0[i]; K[i] = KT[i]; orbit(i); }
          }
          var ph = PH[i] += WS[i] * dts;
          var cp = Math.cos(ph), sph = Math.sin(ph), a = A[i];
          var lx = a * cp, ly = a * K[i] * sph;
          var x = lx * OC[i] - ly * OS[i], y = lx * OS[i] + ly * OC[i];
          var x1 = x * cpt - y * spt, y1 = (x * spt + y * cpt) * ci - Z[i] * si;
          sx = SX[i] = CX + R * (x1 * cpa - y1 * spa); sy = SY[i] = CY + R * (x1 * spa + y1 * cpa);
          var D = 1 / Math.max(0.22, 1 - Q[i] * 2 * sph * cp);   // 軌道の混み具合。腕の中では星が明るい
          if (D > 3.5) D = 3.5;
          /* 押している指のそばの星は、つかまる */
          for (j = 0; j < np; j++) {
            var qx = sx - ptrs[j].x, qy = sy - ptrs[j].y;
            if (qx * qx + qy * qy < Rc2 && Math.random() < rate) { grab(i, ptrs[j].id); break; }
          }
          if (i < NG) {
            /* 星雲: 腕に入ると光る */
            al = 0.02 * (D - 1.25);
            if (al > 0.004) g.dot(sx, sy, rad, c, al);
            continue;
          }
          al = LUM[i] * (1 - 0.4 * BL[i] + BL[i] * (D - 1) * 0.8);
          if (al < 0.03) al = 0.03;
          var ht = HEAT[i];
          if (ht > 0) {
            col[0] = c[0] + (hot[0] - c[0]) * ht * 0.5; col[1] = c[1] + (hot[1] - c[1]) * ht * 0.5; col[2] = c[2] + (hot[2] - c[2]) * ht * 0.5;
            g.dot(sx, sy, rad * (1 + 0.1 * ht), col, Math.min(1, al * (1 + 0.25 * ht)));
          } else g.dot(sx, sy, rad, c, al > 1 ? 1 : al);
        }
        /* ときどき、どこかの星が数秒だけ明るくなる */
        nova.next -= dt;
        if (nova.next < 0) { nova.i = NG + ((Math.random() * (N - NG)) | 0); nova.t = 0; nova.next = S.rand(7, 13); S.ping(SX[nova.i], SY[nova.i], 0.25); }
        if (nova.i >= 0) {
          nova.t += dt;
          var e = Math.sin(Math.min(1, nova.t / 3.2) * Math.PI);
          var nx = SX[nova.i], ny = SY[nova.i], nl = (6 + 22 * e) * unit;
          g.dot(nx, ny, (4 + 9 * e) * unit, S.pal[2], 0.3 * e);
          g.dot(nx, ny, 2.6 * unit, S.pal[5], e, 0);
          g.line(nx - nl, ny, nx + nl, ny, 1.2 * unit, S.pal[5], 0.5 * e, 1); g.line(nx, ny - nl, nx, ny + nl, 1.2 * unit, S.pal[5], 0.5 * e, 1);
          if (nova.t > 3.2) nova.i = -1;
        }
        for (j = 0; j < np; j++) g.dot(ptrs[j].x, ptrs[j].y, 62 * unit, S.pal[3], 0.09);
      },
      uniforms: function () { return { uCtr: [CX, CY], uR: R, uPa: pa, uCi: ci, uPat: pat, uTw: TW }; },
      down: function (p) {
        /* 押した瞬間に、近くの星の半分がつかまる */
        var Rc = 95 * unit;
        for (var i = 0; i < N && held < MAXH; i++) {
          if (CAP[i]) continue;
          var dx = SX[i] - p.x, dy = SY[i] - p.y;
          if (dx * dx + dy * dy < Rc * Rc && Math.random() < 0.55) grab(i, p.id);
        }
      },
      up: function (p) { for (var i = 0; i < N; i++) if (CAP[i] === p.id + 1) release(i); },
      set: function (k, v) {
        if (k === 'twist') { TW = 1.6 + v * 3.2; for (var i = 0; i < N; i++) if (!CAP[i]) orbit(i); }
      }
    };
  }
});
