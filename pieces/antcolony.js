/* ANTCOLONY — 土の上のアリの行列。匂いは JS の格子で持ってテクスチャにし、土・石・巣・餌はシェーダー、アリは塗りで描く */
PULSE.piece('antcolony', {
  pal: ['#0b0705', '#3d2615', '#c4561a', '#ffc45c', '#93dd58', '#f6dfba', '#8a2f4a', '#7b7166'],
  look: { bloom: 0.85, thr: 0.6, grain: 0.045, vig: 0.42 },
  music: { mood: 'wood', touch: 'mallet' },
  tex: ['ph'],
  ctl: [
    { k: 'ants', label: 'ANTS', v: 0.75 },
    { k: 'speed', label: 'SPEED', v: 0.45 },
    { k: 'fade', label: 'FADE', v: 0.4 }
  ],
  frag: `
uniform vec2 uGrid;      // 匂いの格子の数
uniform vec4 uFood[6];   // x, y（CSS px）, 半径, 残り 0..1
uniform vec3 uRock[7];   // x, y, 半径
uniform vec3 uNest;      // x, y, 半径
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 土: 大きなむらと、砂粒 */
  float f1 = fbm2(xy / 190.), f2 = fbm2(xy / 34. + 9.);
  vec3 c = mix(uPal[0], uPal[1], .3 + .8 * f1 + .4 * (f2 - .5));
  /* でこぼこ: 左上から光が当たる */
  float bx = fbm2((xy + vec2(3., 0.)) / 34. + 9.) - f2, by = fbm2((xy + vec2(0., 3.)) / 34. + 9.) - f2;
  c *= 1. + sat(-(bx * .6 + by * .75) * 9. + .0) * .9 - sat((bx * .6 + by * .75) * 9.) * .45;
  vec3 gr = voro(xy / 5.);
  float grain = .7 + .7 * gr.z * smoothstep(0., .3, gr.y);
  c *= grain;
  /* 小石 */
  vec3 pb = voro(xy / 26.);
  float pr = .09 + .13 * fract(pb.z * 5.3);
  float peb = step(.86, pb.z) * smoothstep(pr + .012, pr - .012, pb.x);
  c = mix(c, mix(uPal[1], uPal[7], .4) * (.3 + .55 * smoothstep(pr, 0., pb.x)), peb);

  /* 匂い: r=餌への道 g=巣への道。格子が見えないよう 5 点でならす */
  vec2 e = .7 / uGrid;
  vec2 ph = texture(u_ph, uv).rg * .4 + (texture(u_ph, uv + vec2(e.x, 0.)).rg + texture(u_ph, uv - vec2(e.x, 0.)).rg
          + texture(u_ph, uv + vec2(0., e.y)).rg + texture(u_ph, uv - vec2(0., e.y)).rg) * .15;
  float soak = .55 + .9 * fbm2(xy / 11. + 3.);
  float ho = 1. - exp(-ph.g * 2.4), fo = 1. - exp(-ph.r * 3.2);
  c += uPal[6] * ho * soak * .9;
  c += mix(uPal[2], uPal[3], smoothstep(.25, 1., fo)) * fo * soak * (.75 + .55 * fo);

  /* 石 */
  for (int i = 0; i < 7; i++) {
    vec3 r = uRock[i];
    if (r.z <= 0.) continue;
    vec2 q = xy - r.xy;
    float an = atan(q.y, q.x), d = length(q);
    float rr = r.z * (.8 + .16 * sin(an * 3. + float(i) * 2.1) + .07 * sin(an * 5. + float(i) * 4.7));
    c *= 1. - .6 * smoothstep(rr * 1.25 + 8., rr * .8, length(q - vec2(5., 7.)));
    float inside = smoothstep(rr + 1., rr - 1., d);
    float lit = sat(.55 + .5 * dot(q / r.z, vec2(-.6, -.75)));
    vec3 st = mix(uPal[1] * .7, uPal[7], lit) * (.75 + .5 * fbm2(xy / 9. + float(i) * 17.));
    st *= .8 + .2 * smoothstep(rr, rr * .6, d);
    c = mix(c, st, inside);
  }

  /* 巣: 掘り出した土の輪と、暗い穴 */
  vec2 nq = xy - uNest.xy;
  float nd = length(nq) / uNest.z;
  float mound = smoothstep(3.3, 1.3, nd) * smoothstep(.75, 1.15, nd);
  c = mix(c, mix(uPal[1], uPal[7], .45) * (.7 + 1.3 * gr.z) * (.55 + .9 * sat(dot(normalize(nq + .001), vec2(-.6, -.75)))), mound * .85);
  c = mix(c, uPal[0] * .25, smoothstep(1.05, .8, nd));

  /* 餌: 緑のかけらの山 */
  for (int i = 0; i < 6; i++) {
    vec4 f = uFood[i];
    if (f.z <= 0.) continue;
    vec2 q = xy - f.xy;
    float d = length(q) / f.z;
    c += uPal[4] * exp(-d * d * .7) * .1;
    if (d > 1.3) continue;
    vec3 v = voro(q / 4.6 + float(i) * 13.);
    float on = step(d, .4 + .8 * v.z) * smoothstep(0., .12, v.y);
    float sh = (.5 + .7 * smoothstep(0., .4, v.y)) * (.65 + .6 * fract(v.z * 7.3));
    c = mix(c, mix(uPal[4], uPal[3], fract(v.z * 3.1) * .35) * sh * 1.15, on);
  }
  float dd = dot(xy - uPtr.xy, xy - uPtr.xy);
  c += uPal[3] * exp(-dd / 7000.) * uPtr.w * .1;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, TAU = 6.2832;
    var unit = Math.max(0.72, Math.min(1.4, Math.min(W, H) / 720));
    var CELL = Math.max(5, Math.round(6 * unit));
    var GW = Math.ceil(W / CELL), GH = Math.ceil(H / CELL), GN = GW * GH;
    var food = new Float32Array(GN), home = new Float32Array(GN), tmp = new Float32Array(GN);
    var px = new Uint8Array(GN * 4);
    var NMAX = Math.round(Math.min(640, Math.max(260, W * H / 1500)));
    var AX = new Float32Array(NMAX), AY = new Float32Array(NMAX), AA = new Float32Array(NMAX), AS = new Float32Array(NMAX);
    var AV = new Float32Array(NMAX), AP = new Float32Array(NMAX), AC = new Uint8Array(NMAX);
    var AT = new Float32Array(NMAX), AI = new Float32Array(NMAX), AD = new Float32Array(NMAX).fill(1);
    var nest = { x: W * 0.5, y: H * 0.52, r: 21 * unit };
    var piles = [], rocks = [], foodU = new Float32Array(24), rockU = new Float32Array(21);
    var respawn = 0, i, k;
    var body = S.pal[5], legc = S.mix(5, 1, 0.45), green = [S.pal[4][0] * 1.5, S.pal[4][1] * 1.5, S.pal[4][2] * 1.5], shadow = [0, 0, 0];

    /* 石: 巣から離して、互いに重ならないように置く */
    var nr = Math.min(7, Math.round(3 + W * H / 200000));
    for (var tries = 0; rocks.length < nr && tries < 200; tries++) {
      var rk = { x: S.rand(0.05, 0.95) * W, y: S.rand(0.06, 0.94) * H, r: S.rand(30, 78) * unit }, ok = Math.hypot(rk.x - nest.x, rk.y - nest.y) > rk.r + 80 * unit;
      for (k = 0; k < rocks.length; k++) if (Math.hypot(rk.x - rocks[k].x, rk.y - rocks[k].y) < rk.r + rocks[k].r + 70 * unit) ok = false;
      if (ok) rocks.push(rk);
    }
    for (k = 0; k < rocks.length; k++) rockU.set([rocks[k].x, rocks[k].y, rocks[k].r], k * 3);

    function inRock(x, y, pad) {
      for (var k = 0; k < rocks.length; k++) if (Math.hypot(x - rocks[k].x, y - rocks[k].y) < rocks[k].r + pad) return rocks[k];
      return null;
    }
    function pileR(p) { return (9 + 21 * Math.sqrt(p.amt / 900)) * unit; }
    function addPile(x, y, amt) {
      if (x == null) {
        for (var t = 0; t < 60; t++) {
          x = S.rand(0.07, 0.93) * W; y = S.rand(0.08, 0.92) * H;
          var good = Math.hypot(x - nest.x, y - nest.y) > Math.min(W, H) * 0.3 && !inRock(x, y, 34 * unit);
          for (var k = 0; k < piles.length; k++) if (Math.hypot(x - piles[k].x, y - piles[k].y) < Math.min(W, H) * 0.36) good = false;
          if (good) break;
        }
      }
      if (piles.length >= 6) {   // いっぱいなら、いちばん残りの少ない山と入れ替える
        var m = 0;
        for (var q = 1; q < piles.length; q++) if (piles[q].amt < piles[m].amt) m = q;
        piles.splice(m, 1);
      }
      var p = { x: x, y: y, amt: amt, found: false, seen: 0 };
      piles.push(p);
      return p;
    }
    function paint(F, x, y, v, cap) {
      var cx = (x / CELL) | 0, cy = (y / CELL) | 0;
      if (cx < 1 || cy < 1 || cx >= GW - 1 || cy >= GH - 1) return;
      var c = cy * GW + cx;
      F[c] = Math.min(cap, F[c] + v);
      F[c - 1] = Math.min(cap, F[c - 1] + v * 0.4); F[c + 1] = Math.min(cap, F[c + 1] + v * 0.4);
      F[c - GW] = Math.min(cap, F[c - GW] + v * 0.4); F[c + GW] = Math.min(cap, F[c + GW] + v * 0.4);
    }
    /* 石をよけながら (x,y) から巣まで歩いた道 */
    function walkHome(x, y, each) {
      var ph = S.rand(0, TAU), fq = S.rand(0.035, 0.06), am = S.rand(0.5, 0.95);
      for (var s = 0; s < 1400; s++) {
        var dx = nest.x - x, dy = nest.y - y, d = Math.hypot(dx, dy);
        if (d < nest.r) break;
        /* まっすぐ帰らず、左右にうねりながら巣へ寄っていく */
        var wa = Math.sin(s * fq + ph) * am * Math.min(1, d / (140 * unit)), cw = Math.cos(wa), sw = Math.sin(wa);
        x += (dx * cw - dy * sw) / d * CELL * 0.8; y += (dx * sw + dy * cw) / d * CELL * 0.8;
        for (var k = 0; k < rocks.length; k++) {
          var rx = x - rocks[k].x, ry = y - rocks[k].y, rd = Math.hypot(rx, ry), lim = rocks[k].r + 9 * unit;
          if (rd < lim) { x = rocks[k].x + rx / rd * lim; y = rocks[k].y + ry / rd * lim; }
        }
        each(x, y, s);
      }
    }

    /* はじめから道ができているように、匂いとアリを置いておく */
    var np = W * H > 500000 ? 4 : 3, path = [];
    for (i = 0; i < np; i++) {
      var pl = addPile(null, null, S.rand(500, 900));
      pl.found = true; pl.seen = 200;
      walkHome(pl.x, pl.y, function (x, y) { paint(food, x, y, 0.5, 1.4); paint(home, x, y, 0.25, 1.2); path.push(x, y); });
    }
    for (i = 0; i < NMAX; i++) {
      AV[i] = S.rand(0.8, 1.2); AP[i] = S.rand(0, TAU); AS[i] = S.rand(0.3, 1);
      if (i % 5 < 3 && path.length) {
        var q = Math.floor(Math.random() * (path.length / 2)) * 2;
        AX[i] = path[q] + S.rand(-4, 4); AY[i] = path[q + 1] + S.rand(-4, 4);
        AC[i] = Math.random() < 0.5 ? 1 : 0;
        var toN = Math.atan2(nest.y - AY[i], nest.x - AX[i]);
        AA[i] = AC[i] ? toN : toN + Math.PI;
      } else {
        var ra = S.rand(0, TAU), rr = Math.sqrt(Math.random()) * Math.min(W, H) * 0.45;
        AX[i] = Math.max(6, Math.min(W - 6, nest.x + Math.cos(ra) * rr * (W > H ? 1.5 : 1)));
        AY[i] = Math.max(6, Math.min(H - 6, nest.y + Math.sin(ra) * rr * (H > W ? 1.5 : 1)));
        AA[i] = S.rand(0, TAU); AC[i] = 0;
      }
    }

    function sense(F, x, y) {
      var cx = (x / CELL) | 0, cy = (y / CELL) | 0;
      if (cx < 0 || cy < 0 || cx >= GW || cy >= GH) return -1;
      return F[cy * GW + cx];
    }
    /* 匂いは少しずつ薄れ、にじむ */
    function relax(F, keep, kd) {
      for (var y = 1; y < GH - 1; y++) {
        var r = y * GW;
        for (var x = 1; x < GW - 1; x++) {
          var c = r + x, v = F[c];
          tmp[c] = (v + (F[c - 1] + F[c + 1] + F[c - GW] + F[c + GW] - 4 * v) * kd) * keep;
        }
      }
      F.set(tmp);
    }
    function upload() {
      for (var c = 0, o = 0; c < GN; c++, o += 4) {
        var a = food[c] * 180, b = home[c] * 200;
        px[o] = a > 255 ? 255 : a; px[o + 1] = b > 255 ? 255 : b;
      }
      S.tex('ph', GW, GH, px, { fmt: 'rgba8', linear: true });
    }
    upload();
    var U = { uGrid: [GW, GH], uFood: foodU, uRock: rockU, uNest: [nest.x, nest.y, nest.r] };

    return {
      frame: function (dt) {
        var N = Math.round(NMAX * (0.35 + 0.65 * S.k.ants));
        var sp = (34 + S.k.speed * 60) * unit, SD = CELL * 3.2, SA = 0.6;
        var tau = 4 + (1 - S.k.fade) * 14;
        relax(food, Math.exp(-dt / tau), 0.3 * dt);
        relax(home, Math.exp(-dt / (tau * 0.6)), 0.8 * dt);
        var sq = Math.sqrt(dt * 60);

        for (i = 0; i < N; i++) {
          var x = AX[i], y = AY[i], a = AA[i], carry = AC[i];
          var F = carry ? home : food;
          var ca = Math.cos(a), sa = Math.sin(a);
          var c0 = sense(F, x + ca * SD, y + sa * SD);
          var l = sense(F, x + Math.cos(a - SA) * SD, y + Math.sin(a - SA) * SD);
          var r = sense(F, x + Math.cos(a + SA) * SD, y + Math.sin(a + SA) * SD);
          if (carry) {   // 帰りのアリは、すでにある行列にも寄っていく。道が合わさって太い幹になる
            c0 += sense(food, x + ca * SD, y + sa * SD) * 0.5;
            l += sense(food, x + Math.cos(a - SA) * SD, y + Math.sin(a - SA) * SD) * 0.5;
            r += sense(food, x + Math.cos(a + SA) * SD, y + Math.sin(a + SA) * SD) * 0.5;
          }
          /* 5 匹に 1 匹は行列に乗らず、新しい餌を探して歩き回る */
          var sig = Math.max(c0, l, r), on = sig > 0.03 && (carry || (i % 5 !== 0 && AI[i] <= 0));
          /* 行列をたどっても餌に着かないアリは、しばらく行列を離れて探し回る */
          if (!carry) { if (AI[i] > 0) AI[i] -= dt; else if (on) { AT[i] += dt; if (AT[i] > 14) { AT[i] = 0; AI[i] = 9; } } }
          if (on) { if (l > c0 && l >= r) a -= 5.5 * dt; else if (r > c0 && r > l) a += 5.5 * dt; }
          a += (Math.random() - 0.5) * (on ? 0.16 : 0.42) * sq;
          var nx = nest.x - x, ny = nest.y - y, nd = Math.sqrt(nx * nx + ny * ny) || 1;
          if (carry) {
            /* 餌を持ったアリは、巣の方角を覚えている */
            var da = Math.atan2(ny, nx) - a; da = Math.atan2(Math.sin(da), Math.cos(da));
            a += da * Math.min(1, dt * (nd < 60 * unit ? 6 : on ? 0.55 : 1.6));
            /* 巣に背を向けては進まない（同じ輪をぐるぐる回り続けないように） */
            da = Math.atan2(ny, nx) - a; da = Math.atan2(Math.sin(da), Math.cos(da));
            if (da > 1.2) a += da - 1.2; else if (da < -1.2) a += da + 1.2;
            if (nd < nest.r + 3) { AC[i] = 0; AS[i] = 1; a += Math.PI; }
          } else {
            if (on && nd > 40 * unit) {   // 餌への道の上では、巣から離れるほうへ進む
              var db = Math.atan2(-ny, -nx) - a; db = Math.atan2(Math.sin(db), Math.cos(db));
              a += db * Math.min(1, dt * 0.7);
              db = Math.atan2(-ny, -nx) - a; db = Math.atan2(Math.sin(db), Math.cos(db));
              if (db > 1.6) a += db - 1.6; else if (db < -1.6) a += db + 1.6;
            }
            if (nd < nest.r + 3) AS[i] = 1;
            for (k = 0; k < piles.length; k++) {
              var p = piles[k], fx = p.x - x, fy = p.y - y, fd = Math.sqrt(fx * fx + fy * fy), pr = pileR(p);
              if (fd < pr + 30 * unit) { var dc = Math.atan2(fy, fx) - a; dc = Math.atan2(Math.sin(dc), Math.cos(dc)); a += dc * Math.min(1, dt * 6); }
              if (fd < pr * 0.8 + 3) {
                p.amt -= 1; AC[i] = 1; AS[i] = 1; a += Math.PI; AT[i] = 0; AI[i] = 0;
                /* 見つかったばかりの餌からは、濃い匂いを引いて帰る */
                AD[i] = 1 + 5 * Math.exp(-p.seen / 30); p.seen++;
                if (!p.found) { p.found = true; S.ping(p.x, p.y, 0.4); }
                break;
              }
            }
          }
          ca = Math.cos(a); sa = Math.sin(a);
          var v = sp * AV[i];
          x += ca * v * dt; y += sa * v * dt;
          for (k = 0; k < rocks.length; k++) {
            var rx = x - rocks[k].x, ry = y - rocks[k].y, lim = rocks[k].r + 5 * unit, r2 = rx * rx + ry * ry;
            if (r2 < lim * lim) {
              var rd = Math.sqrt(r2) || 1; rx /= rd; ry /= rd;
              x = rocks[k].x + rx * lim; y = rocks[k].y + ry * lim;
              /* 石に沿って回りこむ */
              var tx = -ry, ty = rx; if (tx * ca + ty * sa < 0) { tx = -tx; ty = -ty; }
              a = Math.atan2(ty + ry * 0.15, tx + rx * 0.15);
            }
          }
          if (x < 5) { x = 5; a = Math.PI - a; } else if (x > W - 5) { x = W - 5; a = Math.PI - a; }
          if (y < 5) { y = 5; a = -a; } else if (y > H - 5) { y = H - 5; a = -a; }
          AX[i] = x; AY[i] = y; AA[i] = a;
          /* 出てきた場所から離れるほど、置く匂いは薄くなる */
          AS[i] *= 1 - dt / 16;
          var cx = (x / CELL) | 0, cy = (y / CELL) | 0, cc = cy * GW + cx;
          if (AC[i]) { if (food[cc] < 1.5) food[cc] += 0.75 * AS[i] * AD[i] * dt; }
          else if (home[cc] < 1.2) home[cc] += 0.3 * AS[i] * dt;
        }

        /* 餌がなくなった山は消えて、しばらくすると別の場所に次の山ができる */
        for (k = piles.length - 1; k >= 0; k--) if (piles[k].amt <= 0) { S.ping(piles[k].x, piles[k].y, 0.25); piles.splice(k, 1); }
        if (piles.length < np) { respawn += dt; if (respawn > 3) { respawn = 0; addPile(null, null, S.rand(450, 900)); } }
        foodU.fill(0);
        for (k = 0; k < piles.length; k++) foodU.set([piles[k].x, piles[k].y, pileR(piles[k]), Math.min(1, piles[k].amt / 900)], k * 4);
        upload();

        /* アリ: 影 → 脚 → 腹・胸・頭。餌を持っていれば口先に緑のかけら */
        var s = unit * 1.45;
        for (i = 0; i < N; i++) {
          x = AX[i]; y = AY[i]; ca = Math.cos(AA[i]); sa = Math.sin(AA[i]);
          g.bar(x - ca * 4.5 * s + 2, y - sa * 4.5 * s + 3, x + ca * 4 * s + 2, y + sa * 4 * s + 3, 3.4 * s, shadow, 0.4);
        }
        for (i = 0; i < N; i++) {
          x = AX[i]; y = AY[i]; a = AA[i]; ca = Math.cos(a); sa = Math.sin(a);
          AP[i] += dt * sp * AV[i] * 0.45;
          var w = Math.sin(AP[i]) * 0.35, lx = Math.cos(a + 1.15 + w) * 4.6 * s, ly = Math.sin(a + 1.15 + w) * 4.6 * s;
          var mx = Math.cos(a - 1.15 + w) * 4.6 * s, my = Math.sin(a - 1.15 + w) * 4.6 * s;
          g.bar(x - lx, y - ly, x + lx, y + ly, 0.9 * s, legc, 0.8);
          g.bar(x - mx, y - my, x + mx, y + my, 0.9 * s, legc, 0.8);
          g.disc(x - ca * 3.7 * s, y - sa * 3.7 * s, 2.3 * s, body, 1);
          g.disc(x, y, 1.5 * s, body, 1);
          g.disc(x + ca * 3 * s, y + sa * 3 * s, 1.8 * s, body, 1);
          if (AC[i]) g.disc(x + ca * 5.8 * s, y + sa * 5.8 * s, 2.3 * s, green, 1);
        }
      },
      uniforms: function () { return U; },
      down: function (p) {
        /* 押した場所に餌を置く。石の上なら石の外へずらす */
        var x = p.x, y = p.y, rk = inRock(x, y, 16 * unit);
        if (rk) { var d = Math.hypot(x - rk.x, y - rk.y) || 1; x = rk.x + (x - rk.x) / d * (rk.r + 18 * unit); y = rk.y + (y - rk.y) / d * (rk.r + 18 * unit); }
        if (Math.hypot(x - nest.x, y - nest.y) > 60 * unit) addPile(x, y, 520).found = true;
        paint(food, p.x, p.y, 0.9, 1.5);
      },
      drag: function (p) {
        /* なぞった跡に、餌への匂いを引く */
        var d = Math.hypot(p.dx, p.dy), n = Math.max(1, Math.ceil(d / (CELL * 0.7)));
        for (var q = 1; q <= n; q++) paint(food, p.px + p.dx * q / n, p.py + p.dy * q / n, 0.55, 1.5);
      }
    };
  }
});
