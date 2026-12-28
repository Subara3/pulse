/* FIREFLY — 夜の水辺の草むらを飛ぶホタル。森・池・草はシェーダーで描き、ホタルの明かりを粗い格子にためて草と靄を照らす */
PULSE.piece('firefly', {
  pal: ['#020705', '#0a2726', '#1d5a34', '#c4ff52', '#fffbc0', '#0a1a44', '#3156a0'],
  look: { bloom: 1.0, thr: 0.55, trail: 0.965, grain: 0.04, vig: 0.4 },
  music: { mood: 'night', touch: 'soft' },
  tex: ['lm'],
  ctl: [
    { k: 'flies', label: 'FLIES', v: 0.8 },
    { k: 'pace', label: 'PACE', v: 0.4 },
    { k: 'sync', label: 'SYNC', v: 0.45 }
  ],
  frag: `
uniform vec2 uGrid;    // 明かりの格子の数
uniform vec3 uGust;    // 風の先頭の x（CSS px）, 強さ
float LM(vec2 uv) {
  vec2 e = .8 / uGrid;
  return (texture(u_lm, uv).r * 2. + texture(u_lm, uv + vec2(e.x, 0.)).r + texture(u_lm, uv - vec2(e.x, 0.)).r
        + texture(u_lm, uv + vec2(0., e.y)).r + texture(u_lm, uv - vec2(0., e.y)).r) / 6.;
}
/* 空と、奥・手前の木立 */
vec3 scene(vec2 uv, float ax, float lm) {
  vec3 c = mix(uPal[5] * .8, uPal[6] * .8, smoothstep(0., .46, uv.y));
  c += uPal[6] * (.35 * fbm2(vec2(ax * 1.6 + uv.y * 2., uv.y * 5. - ax)) - .1) * smoothstep(.4, .0, uv.y);
  float t1 = .36 - .1 * fbm2(vec2(ax * 2.4, 1.)) - .03 * n2(vec2(ax * 22., 7.));
  c = mix(c, mix(uPal[5], uPal[1], .6) * .7 + uPal[2] * lm * .3, smoothstep(t1 - .004, t1 + .004, uv.y));
  float side = pow(abs(uv.x - .5) * 2., 2.) * min(1., uRes.x / uRes.y);
  float t2 = .48 - .1 * fbm2(vec2(ax * 3.3 + 4., 5.)) - .05 * n2(vec2(ax * 31., 2.)) - .17 * side;
  c = mix(c, uPal[0] * 1.2 + uPal[2] * lm * .14, smoothstep(t2 - .004, t2 + .004, uv.y));
  return c;
}
/* 草の葉。m=葉の濃さ, tip=根元 0 → 先 1 */
float blades(vec2 xy, float gy, float hh, float bw, float seed, out float tip) {
  float m = 0.; tip = 0.;
  for (int k = -2; k <= 2; k++) {
    float id = floor(xy.x / bw) + float(k);
    float r1 = h11(id * 1.37 + seed), r2 = h11(id * 2.91 + seed * 3.);
    float h = hh * (.35 + .65 * r1);
    float t = (gy - xy.y) / h;
    if (t < 0. || t > 1.) continue;
    float gx = (id + .5) * bw, q = (gx - uGust.x) / 240.;
    float sway = (sin(uT * .9 + id * .31 + seed) * .5 + sin(uT * .37 + id * .13)) * 4. + (r2 - .5) * 26. + uGust.y * exp(-q * q) * 40.;
    float cx = gx + sway * t * t * (hh / 90.);
    float w = mix(bw * .36, .4, t);
    float a = smoothstep(w + .7, w - .3, abs(xy.x - cx));
    if (a > m) { m = a; tip = t; }
  }
  return m;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float H = uRes.y, s = H / 720., ax = xy.x / H;
  float lm = LM(uv);
  vec3 c = scene(uv, ax, lm);
  /* 星 */
  vec2 sg = floor(xy / (36. * s)), sf = fract(xy / (36. * s)) - .5;
  float st = smoothstep(.07, 0., length(sf - (h22(sg) - .5) * .8)) * step(.55, h21(sg + 5.)) * smoothstep(.3, .04, uv.y);
  c += vec3(.75, .9, 1.) * st * .4 * (.6 + .4 * sin(uT * 1.1 + h21(sg) * 30.));
  /* 池: 木立と明かりを逆さに映す */
  float py0 = .555;
  if (uv.y > py0) {
    float d = (uv.y - py0) / .12;
    float rip = sn2(vec2(ax * 5. + uT * .05, uv.y * 150. - uT * .35)) * (.004 + .006 * d);
    vec2 ruv = vec2(uv.x + rip, py0 - (uv.y - py0) * 2.4 + rip * 2.5);
    float rl = LM(ruv);
    c = scene(ruv, ruv.x * uRes.x / H, rl) * (.7 - .2 * d) + uPal[1] * .12;
    c += mix(uPal[3], uPal[4], .3) * rl * (.5 + .5 * smoothstep(-.3, .6, sn2(vec2(ax * 9., uv.y * 260. - uT * .6))));
  }
  /* 靄 */
  float mist = exp(-pow((uv.y - .53) / .075, 2.)) * (.45 + .55 * fbm2(vec2(ax * 2. + uT * .025, uv.y * 6.)));
  c += (mix(uPal[1], uPal[6], .5) * .5 + uPal[3] * lm * .4) * mist * .5;
  /* 草: 奥から手前へ 5 列 */
  for (int L = 0; L < 5; L++) {
    float fl = float(L);
    float gy = H * (.665 + .09 * fl) + sin(xy.x / (130. * s) + fl * 2.1) * 9. * s;
    float hh = (64. + 24. * fl) * s, bw = (4.2 + 1.8 * fl) * s;
    if (xy.y < gy - hh) continue;
    float tip;
    float m = blades(xy, gy, hh, bw, 10. + fl * 7., tip);
    float cover = max(m, smoothstep(gy - 1., gy + 1., xy.y));
    float lg = LM(vec2(uv.x, min(uv.y, gy / H - .02)));
    vec3 gc = mix(uPal[0], uPal[2], .3 - .05 * fl) * (.5 + .7 * tip)
            + (uPal[2] * 1.7 + uPal[3] * .5) * lg * (.35 + 1.1 * tip) * (1. - .12 * fl);
    c = mix(c, gc, cover);
  }
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g;
    var unit = Math.max(0.7, Math.min(1.4, Math.min(W, H) / 720));
    var NMAX = Math.round(Math.min(170, Math.max(70, W * H / 5600)));
    var X = new Float32Array(NMAX), Y = new Float32Array(NMAX), VX = new Float32Array(NMAX), VY = new Float32Array(NMAX);
    var Z = new Float32Array(NMAX), PHI = new Float32Array(NMAX), PER = new Float32Array(NMAX), AGE = new Float32Array(NMAX), SEED = new Float32Array(NMAX);
    var GID = new Int32Array(NMAX), fired = new Int16Array(NMAX), i;
    var GW = Math.max(16, Math.min(96, Math.round(W / 20))), GH = Math.max(16, Math.min(96, Math.round(H / 20))), GN = GW * GH;
    var lp = new Float32Array(GN), lf = new Float32Array(GN), px = new Uint8Array(GN);
    var Y0 = H * 0.2, Y1 = H * 0.9;
    for (i = 0; i < NMAX; i++) {
      X[i] = S.rand(0, W); Y[i] = Y0 + Math.pow(Math.random(), 0.7) * (Y1 - Y0);
      Z[i] = Math.random(); PHI[i] = Math.random(); PER[i] = S.rand(0.94, 1.06); AGE[i] = 9; SEED[i] = S.rand(0, 100);
    }
    var gust = { on: false, x: -999, id: 0, wait: S.rand(34, 44) }, gustU = [-9999, 0, 0];
    var halo = S.pal[3], core = S.pal[4];

    /* 明かりを格子に置く（まわりの格子へ、ぼかして） */
    function splat(F, x, y, v, rad) {
      var cx = x / W * GW - 0.5, cy = y / H * GH - 0.5;
      var x0 = Math.max(0, Math.floor(cx - rad)), x1 = Math.min(GW - 1, Math.ceil(cx + rad));
      var y0 = Math.max(0, Math.floor(cy - rad)), y1 = Math.min(GH - 1, Math.ceil(cy + rad)), k = 2.2 / (rad * rad);
      for (var gy = y0; gy <= y1; gy++) for (var gx = x0; gx <= x1; gx++) {
        var d2 = (gx - cx) * (gx - cx) + (gy - cy) * (gy - cy);
        F[gy * GW + gx] += v * Math.exp(-d2 * k);
      }
    }
    function flashNear(x, y, rad) {
      for (var i = 0; i < NMAX; i++) {
        var dx = X[i] - x, dy = Y[i] - y;
        if (dx * dx + dy * dy < rad * rad) { PHI[i] = 0; AGE[i] = 0; }
      }
    }
    var U = { uGrid: [GW, GH], uGust: gustU };

    return {
      frame: function (dt) {
        var N = Math.round(NMAX * (0.35 + 0.65 * S.k.flies)), t = S.t;
        var per = 3.6 - S.k.pace * 2.2, eps = 0.008 + S.k.sync * 0.07, R = 175 * unit, nf = 0, j;
        var ptrs = S.ptr, np = ptrs.length;

        /* ときどき風が渡って、草をなびかせ、光る拍子をばらばらに戻す */
        if (!gust.on) { gust.wait -= dt; if (gust.wait <= 0) { gust.on = true; gust.x = -300; gust.id++; S.ping(0, H * 0.7, 0.3); } }
        else { gust.x += dt * (W + 600) / 6; if (gust.x > W + 300) { gust.on = false; gust.wait = S.rand(38, 55); } }
        gustU[0] = gust.on ? gust.x : -9999; gustU[1] = gust.on ? Math.sin(Math.PI * Math.min(1, Math.max(0, (gust.x + 300) / (W + 600)))) * 0.6 + 0.4 : 0;

        for (i = 0; i < N; i++) {
          PHI[i] += dt / (per * PER[i]); AGE[i] += dt;
          if (PHI[i] >= 1) { PHI[i] = 0; AGE[i] = 0; fired[nf++] = i; }
        }
        /* 近くで光ったホタルがいると、自分の光る時刻が少し早まる */
        for (var f = 0; f < nf; f++) {
          var a = fired[f], ax = X[a], ay = Y[a];
          for (j = 0; j < N; j++) {
            if (j === a || PHI[j] < 0.22) continue;
            var ex = X[j] - ax, ey = Y[j] - ay;
            if (ex * ex + ey * ey < R * R) PHI[j] = Math.min(1, PHI[j] * (1 + eps));
          }
        }

        for (i = 0; i < GN; i++) lf[i] = lp[i] = lp[i] * (1 - dt / 2.4);
        for (i = 0; i < N; i++) {
          var x = X[i], y = Y[i], z = Z[i], sd = SEED[i];
          var na = Math.sin(x * 0.0043 + t * 0.21 + sd) * 1.8 + Math.cos(y * 0.0057 - t * 0.17 + sd * 1.7) * 1.8;
          var sp = (14 + 18 * z) * unit;
          var tvx = Math.cos(na) * sp, tvy = Math.sin(na) * sp * 0.6 + Math.sin(t * 1.3 + sd) * 7;
          if (y < Y0) tvy += (Y0 - y) * 0.8; else if (y > Y1) tvy -= (y - Y1) * 0.8;
          /* 指のそばへ寄ってきて、まわりを回る */
          for (var q = 0; q < np; q++) {
            var dx = ptrs[q].x - x, dy = ptrs[q].y - y, d = Math.sqrt(dx * dx + dy * dy) || 1, RR = 360 * unit;
            if (d < RR) {
              var pull = (1 - d / RR) * 150 * unit * Math.max(-0.6, Math.min(1, (d - 46 * unit) / 40));
              tvx += dx / d * pull - dy / d * 26; tvy += dy / d * pull + dx / d * 26;
            }
          }
          if (gust.on && GID[i] !== gust.id && Math.abs(x - gust.x) < 110) { GID[i] = gust.id; PHI[i] = Math.random(); VX[i] += 90; VY[i] -= S.rand(0, 40); }
          VX[i] += (tvx - VX[i]) * Math.min(1, dt * 1.6); VY[i] += (tvy - VY[i]) * Math.min(1, dt * 1.6);
          x += VX[i] * dt; y += VY[i] * dt;
          if (x < -30) x = W + 30; else if (x > W + 30) x = -30;
          X[i] = x; Y[i] = y;
          var ag = AGE[i], b = ag < 0.16 ? ag / 0.16 : Math.exp(-(ag - 0.16) / 0.5);
          if (b > 0.03) splat(lf, x, y, b * (0.34 + 0.3 * z), 3.2);
          /* 残像が尾を引くので、明るさは小さく積む */
          g.dot(x, y, (9 + 15 * z) * unit, halo, 0.0004 + 0.009 * b);
          g.dot(x, y, (2.2 + 2.3 * z) * unit, core, 0.004 + 0.1 * b, 0.5);
        }
        for (q = 0; q < np; q++) g.dot(ptrs[q].x, ptrs[q].y, 54 * unit, core, 0.003);
        for (i = 0; i < GN; i++) { var v = lf[i] * 255; px[i] = v > 255 ? 255 : v; }
        S.tex('lm', GW, GH, px, { fmt: 'r8', linear: true });
      },
      uniforms: function () { return U; },
      down: function (p) { flashNear(p.x, p.y, 190 * unit); splat(lp, p.x, p.y, 0.75, 4); },
      drag: function (p) {
        /* なぞった跡に明かりを残す */
        var d = Math.hypot(p.dx, p.dy), n = Math.max(1, Math.ceil(d / 14));
        for (var q = 1; q <= n; q++) splat(lp, p.px + p.dx * q / n, p.py + p.dy * q / n, 0.3 / n + 0.1, 3);
      }
    };
  }
});
