/* IFS — シダ。4 つの縮小写像をでたらめな順に当て続けた点を、光の粒として打つ（残像で葉の形に積もる）。
   奥は木漏れ日のぼけた光、手前に胞子の粒 */
PULSE.piece('ifs', {
  pal: ['#020a05', '#0a2614', '#1c7a36', '#69d246', '#d9f060', '#fff2b4', '#ffb347'],
  look: { bloom: 0.8, thr: 0.6, grain: 0.035, vig: 0.36, trail: 0.9 },
  music: { mood: 'wood', touch: 'pluck' },
  bg: 'none',
  ctl: [
    { k: 'wind', label: 'WIND', v: 0.45 },
    { k: 'morph', label: 'MORPH', v: 0.5 },
    { k: 'dense', label: 'DENSE', v: 0.6 }
  ],
  frag: `
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 森の奥: 上から光が差し、葉のすき間の光がぼけた丸になって揺れる */
  float n = fbm2(p * 1.1 + vec2(uT * .012, 0.));
  vec3 c = mix(uPal[0], uPal[1], sat(1.05 - uv.y * .9 + .5 * (n - .5)));
  float b = 0.;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 q = p * (1.1 + fi * .7) + vec2(uT * .01 * (1. + fi), fi * 7.3 + sin(uT * .05 + fi) * .2);
    vec3 v = voro(q);
    float r = .12 + .2 * v.z;
    b += smoothstep(r, r * .7, v.x) * (.2 + .8 * v.z) * (.55 + .45 * sin(uT * .35 + v.z * 40.)) * (1. - fi * .22);
  }
  c += mix(uPal[2], uPal[4], .3) * b * .11 * (1.2 - uv.y);
  /* 斜めに差す光の筋 */
  float ray = fbm2(vec2((p.x + p.y * .6) * 2.2, uT * .02));
  c += uPal[3] * .035 * smoothstep(.45, .8, ray) * (1. - uv.y);
  float d = length(xy - uPtr.xy);
  c += uPal[4] * uPtr.w * .09 * exp(-d * d / 26000.);
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, wide = W > H * 1.1;
    /* シダの形 4 種。行は x' = a x + b y + e, y' = c x + d y + f の a b c d e f */
    var SHAPES = [
      [[0, 0, 0, 0.16, 0, 0], [0.85, 0.04, -0.04, 0.85, 0, 1.6], [0.2, -0.26, 0.23, 0.22, 0, 1.6], [-0.15, 0.28, 0.26, 0.24, 0, 0.44]],
      [[0, 0, 0, 0.25, 0, -0.14], [0.85, 0.02, -0.02, 0.83, 0, 1], [0.09, -0.28, 0.3, 0.11, 0, 0.6], [-0.09, 0.28, 0.3, 0.09, 0, 0.7]],
      [[0, 0, 0, 0.2, 0, 0], [0.8, 0.05, -0.05, 0.82, 0, 1.6], [0.28, -0.3, 0.27, 0.28, 0, 1.5], [-0.22, 0.32, 0.3, 0.26, 0, 0.6]],
      [[0, 0, 0, 0.25, 0, -0.4], [0.95, 0.005, -0.005, 0.93, -0.002, 0.5], [0.035, -0.2, 0.16, 0.04, -0.09, 0.02], [-0.04, 0.2, 0.16, 0.04, 0.083, 0.12]]
    ];
    var from = Math.floor(Math.random() * 3), to = from, morph = 1, hold = 0;
    var BASE = [[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]];

    /* 葉は 3 枚。根元は同じで、主役の 1 枚を大きく明るく、残りは奥に暗く */
    var bx = wide ? W * 0.07 : W * 0.5, by = H * 1.04;
    var FR = wide
      ? [{ ang: 0.93, len: Math.hypot(W * 0.86, H * 1.0), n: 1, br: 1, ph: 0 },
         { ang: 0.22, len: H * 0.86, n: 0.36, br: 0.42, ph: 1.9 },
         { ang: 1.38, len: W * 0.74, n: 0.36, br: 0.4, ph: 3.7 }]
      : [{ ang: 0.03, len: H * 1.0, n: 1, br: 1, ph: 0 },
         { ang: -0.62, len: H * 0.62, n: 0.36, br: 0.42, ph: 1.9 },
         { ang: 0.66, len: H * 0.66, n: 0.36, br: 0.4, ph: 3.7 }];
    FR.forEach(function (f) { f.x = 0; f.y = 0; f.cc = 0.3; f.bend = 0; f.M = [new Float64Array(6), new Float64Array(6), new Float64Array(6), new Float64Array(6)]; });
    var sprouts = [], t = S.rand(0, 50), lastX = 0, lastY = 0;
    var tmpM = [new Float64Array(6), new Float64Array(6), new Float64Array(6), new Float64Array(6)];

    /* 色の表: 根元の深い緑 → 若い黄緑 → 軸の黄 */
    var NC = 48, LUT = [], LUTW = [];
    for (var i = 0; i < NC; i++) {
      var u = i / (NC - 1);
      LUT.push(u < 0.45 ? S.mix(2, 3, u / 0.45) : u < 0.8 ? S.mix(3, 4, (u - 0.45) / 0.35) : S.mix(4, 5, (u - 0.8) / 0.2));
      LUTW.push(u < 0.35 ? S.mix(3, 4, u / 0.35) : S.mix(4, 5, Math.min(1, (u - 0.35) / 0.5)));
    }

    function ease(x) { return x * x * (3 - 2 * x); }
    function build() {
      var e = ease(Math.min(1, morph)), A = SHAPES[from], B = SHAPES[to];
      for (var i = 0; i < 4; i++) for (var k = 0; k < 6; k++) BASE[i][k] = A[i][k] + (B[i][k] - A[i][k]) * e;
    }
    /* 風としなりを足した写像を M に作り、先端の高さを返す */
    function bent(M, ph, bend) {
      var wind = S.k.wind;
      for (var i = 0; i < 4; i++) {
        var b = BASE[i], m = M[i];
        var th = wind * 0.05 * (Math.sin(t * 0.43 + i * 1.7 + ph) + 0.6 * Math.sin(t * 0.19 + i * 0.9 + ph * 2))
          + (i === 1 ? bend * 0.05 + wind * 0.035 * Math.sin(t * 0.27 + ph) : bend * 0.015);
        var cs = Math.cos(th), sn = Math.sin(th);
        m[0] = cs * b[0] - sn * b[2]; m[1] = cs * b[1] - sn * b[3];
        m[2] = sn * b[0] + cs * b[2]; m[3] = sn * b[1] + cs * b[3];
        m[4] = b[4]; m[5] = b[5];
      }
      /* 2 番目の写像の止まる点が、葉の先端 */
      var a = BASE[1], det = (1 - a[0]) * (1 - a[3]) - a[1] * a[2];
      return ((1 - a[0]) * a[5] + a[2] * a[4]) / det;
    }
    /* 点を n 個打つ。st は走っている点 {x, y, cc} */
    function scatter(M, st, n, ox, oy, ang, sc, tip, br, lut, rad, ptrs) {
      var m0 = M[0], m1 = M[1], m2 = M[2], m3 = M[3];
      var d1 = Math.abs(m1[0] * m1[3] - m1[1] * m1[2]) + 0.012, d2 = Math.abs(m2[0] * m2[3] - m2[1] * m2[2]) + 0.012,
        d3 = Math.abs(m3[0] * m3[3] - m3[1] * m3[2]) + 0.012, ds = 0.012 + d1 + d2 + d3;
      var p0 = 0.012 / ds, p1 = p0 + d1 / ds, p2 = p1 + d2 / ds;
      var ca = Math.cos(ang) * sc, sa = Math.sin(ang) * sc;
      var x = st.x, y = st.y, cc = st.cc, np = ptrs ? ptrs.length : 0;
      for (var k = 0; k < n; k++) {
        var r = Math.random(), m, ci;
        if (r < p0) { m = m0; ci = 1; } else if (r < p1) { m = m1; ci = -1; } else if (r < p2) { m = m2; ci = 0.42; } else { m = m3; ci = 0.62; }
        var nx = m[0] * x + m[1] * y + m[4];
        y = m[2] * x + m[3] * y + m[5]; x = nx;
        /* 軸に入った点は黄、葉の左右で少し色を変える。軸を進むあいだは色を保つ */
        cc = ci < 0 ? cc * 0.985 + 0.004 : (cc + ci) * 0.5;
        var sx = ox + x * ca + y * sa, sy = oy + x * sa - y * ca;
        if (sx < -4 || sy < -4 || sx > W + 4 || sy > H + 4) continue;
        var h = y / tip, v = cc + 0.3 * h * h, a = br;
        for (var q = 0; q < np; q++) {
          var ex = ptrs[q].x - sx, ey = ptrs[q].y - sy, e2 = ex * ex + ey * ey;
          if (e2 < 16900) { var w = 1 - e2 / 16900; v += w * 0.45; a += br * w * 0.9; }
        }
        var li = v <= 0 ? 0 : v >= 1 ? NC - 1 : (v * (NC - 1)) | 0;
        g.dot(sx, sy, rad, lut[li], a, 0.35);
      }
      if (!(Math.abs(x) < 1e4)) { x = 0; y = 0; }
      st.x = x; st.y = y; st.cc = cc;
    }
    function sprout(x, y) {
      sprouts.push({ x: x, y: y, t: 0, rot: (wide ? 0.45 : 0) + S.rand(-0.7, 0.7), k: S.rand(0.8, 1.25), px: 0, py: 0, cc: 0.3, st: { x: 0, y: 0, cc: 0.3 } });
      if (sprouts.length > 7) sprouts.shift();
      lastX = x; lastY = y;
    }

    /* 手前に漂う胞子 */
    var NM = 70, MX = new Float32Array(NM), MY = new Float32Array(NM), MS = new Float32Array(NM);
    for (i = 0; i < NM; i++) { MX[i] = S.rand(0, W); MY[i] = S.rand(0, H); MS[i] = S.rand(0.4, 1); }

    build();
    return {
      frame: function (dt) {
        t += dt;
        /* しばらく同じ形でいて、ゆっくり別のシダへ移る */
        if (morph < 1) { morph += dt / 9; if (morph >= 1) { morph = 1; from = to; hold = 0; } build(); }
        else { hold += dt * (0.4 + S.k.morph * 1.2); if (hold > 16) { to = (from + 1 + Math.floor(Math.random() * (SHAPES.length - 1))) % SHAPES.length; morph = 0; S.ping(W * 0.5, H * 0.4, 0.25); } }

        var ptrs = S.ptr, dens = 0.45 + S.k.dense * 0.9, areaK = Math.min(1.25, Math.max(0.55, W * H / 900000));
        var tipMain = 1;
        for (var i = 0; i < FR.length; i++) {
          var f = FR[i], want = 0;
          /* 指のあるほうへしなる */
          if (ptrs.length) {
            var dx = ptrs[0].x - bx, dy = ptrs[0].y - by;
            var side = dx * Math.cos(f.ang) + dy * Math.sin(f.ang);   // 葉の軸から見て右が正
            want = Math.max(-1, Math.min(1, side / (f.len * 0.35)));
          }
          f.bend += (want - f.bend) * Math.min(1, dt * (ptrs.length ? 2.2 : 0.7));
          var tip = bent(f.M, f.ph, f.bend), sc = f.len / tip;
          if (i === 0) tipMain = tip;
          scatter(f.M, f, Math.round(30000 * f.n * dens * areaK), bx, by, f.ang, sc, tip, 0.06 * f.br, LUT, i === 0 ? 1.25 : 1.05, ptrs);
        }
        /* 触ったところに芽生えた小さなシダ。育って、数秒で薄れる */
        var s0 = FR[0].len / tipMain;
        for (i = sprouts.length - 1; i >= 0; i--) {
          var sp = sprouts[i];
          sp.t += dt;
          var life = sp.t < 4.2 ? 1 : 1 - (sp.t - 4.2) / 1.6;
          if (life <= 0) { sprouts.splice(i, 1); continue; }
          var gr = 1 - Math.pow(1 - Math.min(1, sp.t / 0.5), 3);
          bent(tmpM, sp.x * 0.01, Math.sin(t * 0.8 + sp.x) * 0.5);
          scatter(tmpM, sp.st, Math.round(3400 * life * dens), sp.x, sp.y, sp.rot, s0 * 0.27 * gr * sp.k, tipMain, 0.052 * life, LUTW, 1.15, null);
          g.dot(sp.x, sp.y, 22 * life, S.pal[5], 0.006 * life);
        }
        /* 胞子: ゆっくり昇り、指のそばでは押しのけられる */
        for (i = 0; i < NM; i++) {
          MX[i] += (8 + 14 * MS[i]) * dt * (0.4 + S.k.wind) + Math.sin(t * 0.6 + i) * 6 * dt;
          MY[i] -= (5 + 9 * MS[i]) * dt + Math.cos(t * 0.45 + i * 1.3) * 5 * dt;
          for (var q = 0; q < ptrs.length; q++) {
            var ex = MX[i] - ptrs[q].x, ey = MY[i] - ptrs[q].y, e2 = ex * ex + ey * ey;
            if (e2 < 22500 && e2 > 1) { var pw = (1 - e2 / 22500) * 160 * dt / Math.sqrt(e2); MX[i] += ex * pw; MY[i] += ey * pw; }
          }
          if (MX[i] > W + 10) MX[i] = -10; if (MY[i] < -10) { MY[i] = H + 10; MX[i] = S.rand(0, W); }
          var tw = 0.5 + 0.5 * Math.sin(t * (0.8 + MS[i]) + i * 2.1);
          g.dot(MX[i], MY[i], 1.6 + 2.6 * MS[i], S.pal[i % 4 === 0 ? 6 : 5], 0.03 * tw * MS[i] + 0.004);
        }
      },
      down: function (p) { sprout(p.x, p.y); },
      drag: function (p) { if (Math.hypot(p.x - lastX, p.y - lastY) > 80) sprout(p.x, p.y); }
    };
  }
});
