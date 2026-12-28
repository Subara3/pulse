/* CLOTH — 棒から下がった茜染めの布。点の網を JS で解き、位置をテクスチャにして、シェーダーで 1 画素ずつ絹の照りを描く */
PULSE.piece('cloth', {
  pal: ['#070405', '#33202a', '#7c1424', '#e04a30', '#eab65a', '#fff0d8'],
  look: { bloom: 0.5, thr: 0.82, grain: 0.04, vig: 0.4 },
  music: { mood: 'warm', touch: 'soft' },
  tex: ['cl'],
  ctl: [
    { k: 'wind', label: 'WIND', v: 0.5 },
    { k: 'gather', label: 'GATHER', v: 0.5 },
    { k: 'dye', opts: ['KANOKO', 'STRIPE', 'PLAIN'] }
  ],
  frag: `
uniform vec2 uGrid;    // 点の数
uniform vec2 uOrg;     // 左上の留め具の位置（CSS px）
uniform vec2 uCell;    // 留めたときの 1 マスの大きさ
uniform float uUnit;
/* 網の点: xy=留めた位置からのずれ（画面上）, z=奥行き, w=触られた熱 */
vec4 cl(vec2 g) {
  g = clamp(g, vec2(0.), uGrid - 1.001);
  ivec2 i = ivec2(g); vec2 f = g - vec2(i);
  return mix(mix(texelFetch(u_cl, i, 0), texelFetch(u_cl, i + ivec2(1, 0), 0), f.x),
             mix(texelFetch(u_cl, i + ivec2(0, 1), 0), texelFetch(u_cl, i + ivec2(1, 1), 0), f.x), f.y);
}
vec3 ps(vec2 g) { g = clamp(g, vec2(0.), uGrid - 1.); vec4 d = cl(g); return vec3(g * uCell + d.xy, d.z); }
/* 画面の点から、布の上のどこかを逆にたどる */
vec2 solve(vec2 xy) {
  vec2 g = (xy - uOrg) / uCell;
  for (int k = 0; k < 6; k++) g = mix(g, (xy - uOrg - cl(g).xy) / uCell, .85);
  return g;
}
float cover(vec2 g, float w) { vec2 m = min(g, uGrid - 1. - g) * uCell; return smoothstep(-w, w, min(m.x, m.y)); }

vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 壁: 左上から灯りが当たっている */
  vec2 lp = p - vec2(-.75, -.7);
  float lamp = exp(-dot(lp, lp) * .32);
  vec3 c = mix(uPal[0], uPal[1], .3 + .5 * fbm2(p * 2.4 + 3.) + .12 * n2(xy * .35)) * (.12 + 2.3 * lamp);
  /* 壁に落ちる布の影 */
  c *= 1. - .86 * cover(solve(xy - vec2(34., 44.) * uUnit), 18. * uUnit);
  float rodY = uOrg.y - 7. * uUnit, x0 = uOrg.x - 30. * uUnit, x1 = uOrg.x + (uGrid.x - 1.) * uCell.x + 30. * uUnit;
  float rsh = smoothstep(7., 0., abs(xy.y - rodY - 38. * uUnit)) * step(x0 + 20., xy.x) * step(xy.x, x1 + 40.);
  c *= 1. - .4 * rsh;

  vec2 g = solve(xy);
  float cv = cover(g, .9);
  if (cv > .001) {
    vec2 gc = clamp(g, vec2(0.), uGrid - 1.);
    vec4 d0 = cl(gc);
    vec3 tx = ps(gc + vec2(1., 0.)) - ps(gc - vec2(1., 0.));
    vec3 ty = ps(gc + vec2(0., 1.)) - ps(gc - vec2(0., 1.));
    vec3 n = normalize(cross(ty, tx));
    float back = step(0., n.z); n = mix(n, -n, back);
    vec3 L = normalize(vec3(-.5, -.5, -.7));
    float df = sat(dot(n, L));
    vec3 hv = normalize(L + vec3(0., 0., -1.));
    float sp = pow(sat(dot(n, hv)), 42.);
    /* 絹の照り: ひだの向きに沿って縦に伸びる */
    float sheen = exp(-pow((n.x + .3) * 4.2, 2.));
    /* ひだの谷は暗く、山は明るく */
    float za = .25 * (cl(gc + vec2(2., 0.)).z + cl(gc - vec2(2., 0.)).z + cl(gc + vec2(0., 2.)).z + cl(gc - vec2(0., 2.)).z);
    float ao = clamp(1. - (d0.z - za) / uCell.y * .5, .4, 1.25);

    vec2 q = gc / (uGrid - 1.);
    /* 染め: 上は深い茜、裾へ向かって朱へぼかす。染めむらを少し */
    float mura = fbm2(gc * .16 + 11.);
    vec3 base = mix(uPal[2], uPal[3], sat(smoothstep(.1, 1., q.y) * .8 + (mura - .5) * .5));
    if (uK[2] < .5) {
      /* 鹿の子絞り: 斜めに並ぶ白い粒。雲の形にまとまる */
      vec2 kq = rot(.785) * gc * 1.1, kf = fract(kq) - .5;
      float r = length(kf);
      float dot1 = smoothstep(.36, .27, r) * (1. - .85 * smoothstep(.13, .06, r));
      float cloud = smoothstep(.42, .56, fbm2(gc * .075 + vec2(4., 9.)));
      base = mix(base, uPal[5] * .8, dot1 * cloud * .8);
    } else if (uK[2] < 1.5) {
      /* 縞: 太い暗い縞と、金の細い筋 */
      float s = fract(gc.x / 6.);
      base = mix(base, uPal[2] * .35, smoothstep(.5, .54, s) * smoothstep(1., .96, s) * .8);
      base = mix(base, uPal[4], smoothstep(.035, .015, abs(s - .25)));
    }
    /* 裾の金の帯 */
    float band = smoothstep(.925, .932, q.y) * smoothstep(.972, .965, q.y) + smoothstep(.004, .002, abs(q.y - .905));
    base = mix(base, uPal[4] * .8, sat(band));
    /* 織り目 */
    base *= 1. + .04 * sin(gc.x * TAU * 3.) + .03 * sin(gc.y * TAU * 3.);

    vec3 col = base * (.07 + .8 * df) * ao;
    col += base * sheen * .26 * ao + mix(base, uPal[5], .5) * sp * .45;
    col += uPal[4] * band * (sheen * .25 + sp * 1.1);
    /* 触ったところは少し明るくなり、金糸が浮く */
    float glint = pow(n2(vec2(gc.x * 9., gc.y * 1.3)), 7.);
    col += base * d0.w * .3 + uPal[4] * d0.w * 3.2 * glint * (.3 + sheen);
    col *= mix(1., .5, back);
    c = mix(c, col, cv);
  }

  /* 棒と輪 */
  float rod = smoothstep(4.6, 3.6, abs(xy.y - rodY) / uUnit) * step(x0, xy.x) * step(xy.x, x1);
  vec3 brass = uPal[4] * (.16 + 1.3 * exp(-pow((xy.y - rodY) / uUnit + 1.6, 2.) * .7));
  c = mix(c, brass, rod);
  float fin = min(length(xy - vec2(x0, rodY)), length(xy - vec2(x1, rodY))) / uUnit;
  c = mix(c, uPal[4] * (.2 + .9 * smoothstep(8., 0., length(vec2(fin, 0.)))), smoothstep(8.5, 7.5, fin));
  float pinX = uOrg.x + clamp(floor((xy.x - uOrg.x) / (uCell.x * 4.) + .5), 0., (uGrid.x - 1.) / 4.) * uCell.x * 4.;
  float ring = abs(length(xy - vec2(pinX, rodY + 1.5 * uUnit)) / uUnit - 6.5);
  c = mix(c, uPal[4] * (.35 + .5 * step(xy.y, rodY)), smoothstep(1.7, .9, ring));
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, portrait = H > W, g = S.g;
    var unit = Math.max(0.6, Math.min(1.3, Math.min(W, H) / 720));
    function cOf(v) { return 0.95 - v * 0.3; }   // 留め具の間隔（1=ぴんと張る）
    var cNow = cOf(S.k.gather), CMAX = 0.95;
    var restW = W * (portrait ? 1.1 : 1.06) / CMAX, bh = H * (portrait ? 0.72 : 0.8);
    var S0 = Math.sqrt(restW * bh / 1500);
    var CW = Math.round(restW / S0 / 4) * 4 + 1, CH = Math.round(bh / S0) + 1;
    S0 = restW / (CW - 1);
    var top = H * (portrait ? 0.1 : 0.085), NP = CW * CH, FOC = 1100;
    var cx = W / 2, cy = top + bh * 0.45;
    var px = new Float32Array(NP), py = new Float32Array(NP), pz = new Float32Array(NP);
    var ox = new Float32Array(NP), oy = new Float32Array(NP), oz = new Float32Array(NP);
    var sx = new Float32Array(NP), sy = new Float32Array(NP), heat = new Float32Array(NP), pin = new Uint8Array(NP);
    var data = new Float32Array(NP * 4);
    var orgX = function () { return cx - S0 * cNow * (CW - 1) / 2; };
    (function () {
      var amp = S0 * 1.1, x0 = orgX();
      for (var j = 0; j < CH; j++) for (var i = 0; i < CW; i++) {
        var k = j * CW + i;
        px[k] = ox[k] = x0 + i * S0 * cNow;
        py[k] = oy[k] = top + j * S0 * 0.985;
        pz[k] = oz[k] = Math.sin(i * Math.PI / 4) * amp * Math.min(1, j * 0.5 + 0.3) + S.rand(-1, 1);
        pin[k] = j === 0 && i % 4 === 0 ? 1 : 0;
      }
    })();
    /* つながり: 隣どうし（伸びない）と、1 つ飛ばし（折れにくい） */
    var tmp = [];
    for (var j = 0; j < CH; j++) for (var i = 0; i < CW; i++) {
      var k = j * CW + i;
      if (i < CW - 1) tmp.push(k, k + 1, S0);
      if (j < CH - 1) tmp.push(k, k + CW, S0);
      if (i < CW - 2) tmp.push(k, k + 2, S0 * 2);
      if (j < CH - 2) tmp.push(k, k + CW * 2, S0 * 2);
    }
    var NL = tmp.length / 3, LA = new Int32Array(NL), LB = new Int32Array(NL), LR = new Float32Array(NL);
    for (var n = 0; n < NL; n++) { LA[n] = tmp[n * 3]; LB[n] = tmp[n * 3 + 1]; LR[n] = tmp[n * 3 + 2]; }
    tmp = null;

    /* 灯りの中を漂うほこり */
    var NM = 26, mx = new Float32Array(NM), my = new Float32Array(NM), mr = new Float32Array(NM), mp = new Float32Array(NM);
    for (n = 0; n < NM; n++) { mx[n] = S.rand(0, W); my[n] = S.rand(0, H); mr[n] = S.rand(3, 9) * unit; mp[n] = S.rand(0, 6.28); }

    var t = S.rand(0, 40), acc = 0, gustWas = 0;

    function project() {
      for (var k = 0; k < NP; k++) {
        var s = FOC / (FOC + pz[k]);
        sx[k] = cx + (px[k] - cx) * s; sy[k] = cy + (py[k] - cy) * s;
      }
    }
    function step(h) {
      t += h;
      var wind = S.k.wind, grav = 900 * h * h, wz = (0.25 + wind * 1.2) * 1500 * h * h;
      var gust = 0.55 + 0.45 * Math.sin(t * 0.23) * Math.sin(t * 0.17 + 1.7);
      var swell = Math.sin(t * 0.33) * 0.9 + Math.sin(t * 0.19 + 2) * 0.5;   // 全体がふくらんだりしぼんだりする
      var ptrs = S.ptr, tr = 150 * unit, k, q;
      var x0 = orgX();
      for (k = 0; k < NP; k++) {
        var i = k % CW, j = (k / CW) | 0;
        if (pin[k]) { px[k] = ox[k] = x0 + i * S0 * cNow; continue; }
        var x = px[k], y = py[k], z = pz[k];
        var vx = (x - ox[k]) * 0.986, vy = (y - oy[k]) * 0.986, vz = (z - oz[k]) * 0.982;
        ox[k] = x; oy[k] = y; oz[k] = z;
        var low = 0.25 + 0.75 * j / (CH - 1);
        var w = (Math.sin(t * 0.8 - i * 0.13 + j * 0.06) + 0.6 * Math.sin(t * 1.4 - j * 0.2 + i * 0.09)) * gust + swell * 0.7;
        px[k] = x + vx + wz * 0.07 * Math.sin(t * 0.5 + j * 0.1) * low * gust;
        py[k] = y + vy + grav;
        z += vz - wz * w * low;
        /* 指: 押しているあいだ、そこを奥へへこませる */
        for (q = 0; q < ptrs.length; q++) {
          var dx = sx[k] - ptrs[q].x, dy = sy[k] - ptrs[q].y, d2 = dx * dx + dy * dy;
          if (d2 < tr * tr) {
            var f = 1 - Math.sqrt(d2) / tr; f *= f;
            var want = 170 * unit * f;
            if (z < want) { var dz = (want - z) * 0.3; z += dz; oz[k] += dz * 0.8; }
            heat[k] = Math.min(1, heat[k] + f * 0.25);
          }
        }
        pz[k] = z < -240 ? -240 : z > 190 ? 190 : z;
      }
      var X = px, Y = py, Z = pz, A = LA, B = LB, LEN = LR, PN = pin, M = NL, S15 = S0 * 1.5;
      for (var it = 0; it < 8; it++) {
        for (var n = 0; n < M; n++) {
          var a = A[n], b = B[n];
          var ex = X[b] - X[a], ey = Y[b] - Y[a], ez = Z[b] - Z[a];
          var d = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1e-6, r = LEN[n];
          var df = (d - r) / d * 0.5;
          if (r > S15) { if (d < r) df *= 0.1; else df *= 0.6; }   // 折れにくさは弱く効かせる
          var pa = PN[a], pb = PN[b];
          if (pa && pb) continue;
          if (pa || pb) df *= 2;
          if (!pa) { X[a] += ex * df; Y[a] += ey * df; Z[a] += ez * df; }
          if (!pb) { X[b] -= ex * df; Y[b] -= ey * df; Z[b] -= ez * df; }
        }
      }
      if (gust > 0.93 && gustWas <= 0.93) S.ping(S.rand(0.2, 0.8) * W, H * 0.6, 0.22);
      gustWas = gust;
    }
    project();

    return {
      frame: function (dt) {
        cNow += (cOf(S.k.gather) - cNow) * Math.min(1, dt * 1.6);
        acc = Math.min(acc + dt, 0.05);
        while (acc >= 1 / 120) { step(1 / 60); acc -= 1 / 60; }
        project();
        var x0 = orgX(), cw = S0 * cNow, dec = Math.pow(0.45, dt), k, o;
        for (k = 0; k < NP; k++) {
          heat[k] *= dec;
          o = k * 4;
          data[o] = sx[k] - (x0 + (k % CW) * cw); data[o + 1] = sy[k] - (top + ((k / CW) | 0) * S0);
          data[o + 2] = pz[k]; data[o + 3] = heat[k];
        }
        S.tex('cl', CW, CH, data, { fmt: 'rgba32f', linear: false });
        /* ほこり */
        var drift = Math.sin(t * 0.33) * 9 + 5;
        for (k = 0; k < NM; k++) {
          mx[k] += (drift + Math.sin(t * 0.4 + mp[k]) * 6) * dt; my[k] += (Math.cos(t * 0.3 + mp[k] * 2) * 5 - 2) * dt;
          if (mx[k] > W + 20) mx[k] = -20; if (mx[k] < -20) mx[k] = W + 20;
          if (my[k] < -20) my[k] = H + 20; if (my[k] > H + 20) my[k] = -20;
          var lit = Math.max(0, 1 - (mx[k] / W * 0.7 + my[k] / H * 0.6));
          g.dot(mx[k], my[k], mr[k], S.pal[4], 0.16 * lit * lit * (0.6 + 0.4 * Math.sin(t * 0.9 + mp[k] * 5)));
        }
        for (k = 0; k < S.ptr.length; k++) g.dot(S.ptr[k].x, S.ptr[k].y, 80 * unit, S.pal[4], 0.05);
      },
      uniforms: function () { return { uGrid: [CW, CH], uOrg: [orgX(), top], uCell: [S0 * cNow, S0], uUnit: unit }; },
      /* なぞると、指のまわりの布が指についてくる */
      drag: function (p) {
        var gr = 170 * unit, mxd = 34 * unit;
        var ddx = Math.max(-mxd, Math.min(mxd, p.dx)), ddy = Math.max(-mxd, Math.min(mxd, p.dy));
        var lift = Math.min(16, Math.hypot(ddx, ddy));
        for (var k = 0; k < NP; k++) {
          if (pin[k]) continue;
          var ex = sx[k] - p.x, ey = sy[k] - p.y, d2 = ex * ex + ey * ey;
          if (d2 > gr * gr) continue;
          var f = 1 - Math.sqrt(d2) / gr; f *= f;
          heat[k] = Math.min(1, heat[k] + f * 0.8);
          px[k] += ddx * f; py[k] += ddy * f; ox[k] += ddx * f * 0.75; oy[k] += ddy * f * 0.75;
          pz[k] -= lift * f; oz[k] -= lift * f * 0.7;
        }
      }
    };
  }
});
