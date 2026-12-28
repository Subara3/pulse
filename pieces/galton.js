/* GALTON — 玉が釘に当たって左右へ跳ね、下に山を作る。板と光の跡は シェーダー、釘と玉は光の層の塗り */
PULSE.piece('galton', {
  /*     0 地      1 板の木    2 深い紅    3 赤       4 琥珀     5 象牙     6 真鍮 */
  pal: ['#080403', '#3a1c10', '#8a1024', '#ff383c', '#ffb44e', '#fff0dc', '#b87a2a'],
  look: { bloom: 0.8, thr: 0.7, grain: 0.04, vig: 0.42 },
  music: { mood: 'wood', touch: 'mallet' },
  tex: ['heat'],
  ctl: [
    { k: 'flow', label: 'FLOW', v: 0.45 },
    { k: 'trail', label: 'TRAIL', v: 0.5 },
    { k: 'clear', label: 'CLEAR', act: true }
  ],
  frag: `
uniform vec2 uBin;     // 仕切りの上の端の y, 床の y
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 板: 縦に木目の走る暗い木 */
  float wv = fbm2(xy * vec2(.006, .0012) + 2.);
  float wood = .5 * fbm2(vec2(xy.x * .022, xy.y * .0025) + 3.) + .5 * (.5 + .5 * sin(xy.x * .1 + wv * 24.));
  vec3 c = uPal[0] + uPal[1] * (.16 + .5 * wood) * (1.25 - .6 * uv.y) * (1. - .35 * dot(p, p) * .3);
  /* 玉が通った跡にたまる光 */
  float h = texture(u_heat, uv).r;
  c += uPal[2] * h * 1.9 + uPal[3] * h * h * 1.5 + uPal[4] * pow(h, 3.) * 1.1;
  c *= 1. - .35 * smoothstep(uBin.x - 30., uBin.x + 30., xy.y);   // 山のたまる所は少し暗い
  vec2 d = xy - uPtr.xy;
  c += uPal[4] * uPtr.w * .1 * exp(-dot(d, d) / 14000.);
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, pal = S.pal;
    var ROWS = W > H ? 11 : 13, CX = W / 2, TOP = H * 0.1, DY = H * 0.47 / ROWS, DX = Math.min(DY * 2, W / (ROWS + 1.5));
    var cols = Math.max(1, Math.round((DX - 3) / (2 * Math.max(4.5, Math.min(11, Math.min(DX, DY) * 0.29)))));   // 1 つの仕切りに横に並ぶ玉の数
    var PR = (DX - 3) / (2 * cols), rowH = PR * 1.86;
    var BINTOP = TOP + (ROWS - 1) * DY + DY * 0.8, FLOOR = H - Math.max(14, H * 0.035);
    var CAPROWS = Math.max(4, Math.floor((FLOOR - BINTOP - PR) / rowH) - 1), CAP = CAPROWS * cols;
    var bLo = Math.floor(ROWS / 2 - CX / DX) - 1, NB = Math.ceil(W / DX) + 4;
    var landed = new Int32Array(NB), reserved = new Int32Array(NB), sink = new Float32Array(NB);
    function pegX(row, j) { return CX + (j - row / 2) * DX; }
    function pegY(row) { return TOP + row * DY; }
    function slotX(b, k) { return pegX(ROWS, b) - DX / 2 + 1.5 + PR + (k % cols) * 2 * PR; }
    function slotY(b, k) { return FLOOR - PR - Math.floor(k / cols) * rowH - sink[b - bLo]; }

    /* 光の跡は粗い格子にためて、テクスチャで渡す */
    var CELL = 6, GX = Math.ceil(W / CELL) + 1, GY = Math.ceil(H / CELL) + 1;
    var dens = new Float32Array(GX * GY), u8 = new Uint8Array(GX * GY);
    function deposit(x, y, a) {
      var gx = x / CELL, gy = y / CELL, i = Math.floor(gx), j = Math.floor(gy);
      if (i < 0 || j < 0 || i >= GX - 1 || j >= GY - 1) return;
      var fx = gx - i, fy = gy - j, k = j * GX + i;
      dens[k] += a * (1 - fx) * (1 - fy); dens[k + 1] += a * fx * (1 - fy);
      dens[k + GX] += a * (1 - fx) * fy; dens[k + GX + 1] += a * fx * fy;
    }
    function blob(x, y, R, pw) {
      var cr = Math.ceil(R * 1.5 / CELL), ci = Math.round(x / CELL), cj = Math.round(y / CELL);
      for (var gj = Math.max(0, cj - cr); gj < Math.min(GY, cj + cr); gj++) for (var gi = Math.max(0, ci - cr); gi < Math.min(GX, ci + cr); gi++) {
        var dx = (gi - ci) * CELL, dy = (gj - cj) * CELL, e = pw * Math.exp(-(dx * dx + dy * dy) / (R * R * 0.45));
        if (e > dens[gj * GX + gi]) dens[gj * GX + gi] = e;
      }
    }

    /* 釘の明るさ（玉が当たると灯る）。列は画面の幅いっぱいに並ぶ */
    var JN = Math.ceil(W / DX) + 4, pegGlow = new Float32Array(ROWS * JN);
    function jLo(row) { return Math.floor(row / 2 - CX / DX) - 1; }

    var MAXB = 520, st = new Uint8Array(MAXB), brow = new Int32Array(MAXB), bj = new Int32Array(MAXB), bdir = new Int8Array(MAXB), bk = new Int32Array(MAXB);
    var bu = new Float32Array(MAXB), bx = new Float32Array(MAXB), by = new Float32Array(MAXB), bvy = new Float32Array(MAXB), bsp = new Float32Array(MAXB), bdrop = new Float32Array(MAXB), bfree = 0;
    var holds = [], t = 0, acc = 0, pingT = 0, deflate = 0;
    /* 釘で右へ行くか左へ行くか。指の近くの釘は、指から遠ざかる側へ押す */
    function pick(i) {
      var p = 0.5 + 0.06 * Math.sin(t * 0.07), x = pegX(brow[i], bj[i]), y = pegY(brow[i]);
      for (var q = 0; q < holds.length; q++) {
        var dx = x - holds[q].x, dy = y - holds[q].y, R = Math.max(70, DX * 2.6), d2 = dx * dx + dy * dy;
        if (d2 < R * R * 2.6) p += (dx >= 0 ? 1 : -1) * 0.45 * Math.exp(-d2 / (R * R));
      }
      bdir[i] = Math.random() < p ? 1 : 0;
    }
    function alloc() {
      for (var n = 0; n < MAXB; n++) { var i = (bfree + n) % MAXB; if (!st[i]) { bfree = (i + 1) % MAXB; return i; } }
      return -1;
    }
    function launch(row, j, delay, drop) {
      var i = alloc(); if (i < 0) return;
      st[i] = 1; brow[i] = row; bj[i] = j; bu[i] = -delay; bsp[i] = 0.9 + Math.random() * 0.25; bdrop[i] = drop;
      bx[i] = pegX(row, j); by[i] = -99;
      pick(i);
    }
    function toBin(i, b) {
      b = Math.max(bLo, Math.min(bLo + NB - 1, b));
      st[i] = 2; bj[i] = b; bk[i] = reserved[b - bLo]++; bvy[i] = DY * 2;
    }
    /* 触った所の釘が灯り、そこから玉がこぼれ出る。山の上を触ると、そこへ玉が落ちる */
    function pour(x, y, n, first) {
      if (first) blob(x, y, 90, 0.9);
      if (y > BINTOP - DY * 0.4) {
        for (var k = 0; k < n; k++) {
          var i = alloc(); if (i < 0) return;
          bx[i] = x + (Math.random() - 0.5) * PR * 3; by[i] = y - k * PR * 1.6; bsp[i] = 1; bu[i] = 0;
          toBin(i, Math.round((x - CX) / DX + ROWS / 2)); bvy[i] = 0;
        }
        return;
      }
      var row = Math.max(0, Math.min(ROWS - 1, Math.round((y - TOP) / DY)));
      var j = Math.round((x - CX) / DX + row / 2);
      for (var m = 0; m < n; m++) launch(row, j, m * 0.14 + (first ? 0 : Math.random() * 0.1), 0.8);
      if (first) {
        for (var r = Math.max(0, row - 2); r <= Math.min(ROWS - 1, row + 2); r++) for (var jj = j - 3; jj <= j + 3; jj++) {
          var dx = pegX(r, jj) - x, dy = pegY(r) - y, e = Math.exp(-(dx * dx + dy * dy) / (DX * DX * 1.6)), id = jj - jLo(r);
          if (id >= 0 && id < JN) pegGlow[r * JN + id] = Math.max(pegGlow[r * JN + id], e);
        }
      }
    }
    function held(id) { for (var q = 0; q < holds.length; q++) if (holds[q].id === id) return holds[q]; return null; }

    var col = [0, 0, 0], col2 = [0, 0, 0], shade = [0.004, 0.002, 0.002], wall = [pal[6][0] * 0.3, pal[6][1] * 0.3, pal[6][2] * 0.3], under = [pal[0][0], pal[0][1], pal[0][2]];
    /* 玉 1 つ。lv は明るさ（山の高いところほど赤く光る） */
    function ball(x, y, lv, shadow) {
      for (var q = 0; q < 3; q++) {
        var v = (pal[2][q] * 0.75 + (pal[3][q] - pal[2][q] * 0.75) * lv) * (0.85 + 0.5 * lv);
        col[q] = v; col2[q] = v * 1.45 + pal[5][q] * 0.1;
      }
      if (shadow) g.disc(x + PR * 0.3, y + PR * 0.4, PR, shade, 0.5);
      g.disc(x, y, PR * 0.97, col, 1);
      g.disc(x - PR * 0.2, y - PR * 0.24, PR * 0.56, col2, 0.6);
      g.dot(x - PR * 0.36, y - PR * 0.4, PR * 0.26, pal[5], 0.75, 0.6);
    }
    (function () {
      for (var n = 0; n < 60; n++) { var b = 0; for (var r = 0; r < ROWS; r++) if (Math.random() < 0.5) b++; landed[b - bLo]++; reserved[b - bLo]++; }
    })();

    function step(dt) {
        var i, q, b, k;
        t += dt;
        /* いちばん上のまん中から、玉が落ちてくる */
        acc += dt * (2 + S.k.flow * 22);
        while (acc > 1) { acc -= 1; launch(0, 0, TOP / (DY * 4) + 0.5 + Math.random() * 0.3, 4); }
        for (q = 0; q < holds.length; q++) {
          var h = holds[q]; h.acc += dt * 16;
          while (h.acc > 1) { h.acc -= 1; pour(h.x + (Math.random() - 0.5) * DX * 0.6, h.y, 1, false); }
        }
        var fade = Math.exp(-dt * (0.75 - 0.62 * S.k.trail));
        for (i = 0; i < dens.length; i++) { var dv = dens[i] * fade; dens[i] = dv; u8[i] = 255 * dv / (1 + dv); }

        /* 玉を進める */
        var hop = 3.5;
        for (i = 0; i < MAXB; i++) {
          if (!st[i]) continue;
          var ox = bx[i], oy = by[i];
          if (st[i] === 1) {
            bu[i] += dt * hop * bsp[i];
            while (bu[i] >= 1 && st[i] === 1) {
              bu[i] -= 1; bj[i] += bdir[i]; brow[i]++;
              if (brow[i] >= ROWS) { toBin(i, bj[i]); break; }
              k = bj[i] - jLo(brow[i]);
              if (k >= 0 && k < JN) pegGlow[brow[i] * JN + k] = Math.max(pegGlow[brow[i] * JN + k], 0.55);
              pick(i);
            }
            if (st[i] === 1) {
              var u = bu[i], x0 = pegX(brow[i], bj[i]), y0 = pegY(brow[i]) - DY * 0.36;
              if (u < 0) { bx[i] = x0; by[i] = y0 + u * DY * bdrop[i]; }   // 釘に着くまでは、まっすぐ落ちてくる
              else {
                bx[i] = x0 + (pegX(brow[i] + 1, bj[i] + bdir[i]) - x0) * (0.5 - 0.5 * Math.cos(Math.PI * u));
                by[i] = y0 + DY * u - DY * 0.42 * Math.sin(Math.PI * u);
              }
            }
          }
          if (st[i] === 2) {
            /* 最後の釘を抜けたら、山の空いている所へ落ちる */
            b = bj[i];
            var tx = slotX(b, bk[i]), ty = slotY(b, bk[i]);
            bx[i] += (tx - bx[i]) * Math.min(1, dt * 9);
            bvy[i] += DY * 30 * dt; by[i] += bvy[i] * dt;
            if (by[i] >= ty) {
              landed[b - bLo]++; st[i] = 0;
              if (pingT > 2.6 && Math.random() < 0.3) { pingT = 0; S.ping(tx, ty, 0.3); }
              continue;
            }
          }
          if (oy > -50 && by[i] > -20) {
            var seg = Math.hypot(bx[i] - ox, by[i] - oy), m = Math.max(1, Math.ceil(seg / 3)), amt = (st[i] === 2 ? 0.014 : 0.07) * Math.min(3, seg / m);
            for (var s2 = 1; s2 <= m; s2++) deposit(ox + (bx[i] - ox) * s2 / m, oy + (by[i] - oy) * s2 / m, amt);
          }
        }
        pingT += dt;
        /* 山が上まで届いたら、どの列も同じ割合だけ床の下へ沈む（山の形は残る） */
        deflate -= dt;
        var full = false;
        for (b = 0; b < NB; b++) {
          if (reserved[b] >= CAP) full = true;
          if (sink[b] > 0) { sink[b] *= Math.exp(-dt * 1.1); if (sink[b] < 0.3) sink[b] = 0; }   // どの列も同じ時間をかけて沈む
        }
        if (full && deflate < 0) {
          deflate = 3;
          for (b = 0; b < NB; b++) {
            var rem = Math.floor(Math.floor(landed[b] / cols) * 0.45) * cols;
            if (reserved[b] >= CAP && rem < cols * 2) rem = Math.min(landed[b], cols * 2);
            landed[b] -= rem; reserved[b] -= rem; sink[b] += rem / cols * rowH;
            for (i = 0; i < MAXB; i++) if (st[i] === 2 && bj[i] - bLo === b) bk[i] = Math.max(0, bk[i] - rem);
          }
        }
    }
    /* 開いたときから、光の跡と山ができている */
    for (var w0 = 0; w0 < 420; w0++) step(1 / 60);

    return {
      frame: function (dt) {
        var i, q, r, j, b, k, x, y;
        step(dt);

        /* 釘 */
        var pr = Math.max(3, DY * 0.14), gf = Math.exp(-dt * 2.2);
        for (r = 0; r < ROWS; r++) {
          var j0 = jLo(r); y = pegY(r);
          for (j = 0; j < JN; j++) {
            x = pegX(r, j0 + j);
            if (x < -DX || x > W + DX) continue;
            var gl = pegGlow[r * JN + j];
            if (gl > 0.01) pegGlow[r * JN + j] = gl * gf;
            g.disc(x + pr * 0.5, y + pr * 0.9, pr * 1.25, shade, 0.5);
            for (q = 0; q < 3; q++) col[q] = pal[6][q] * (0.95 + gl * 1.2) + pal[4][q] * gl * 1.5;
            g.disc(x, y, pr, col, 1);
            g.disc(x - pr * 0.25, y - pr * 0.3, pr * 0.5, pal[4], 0.55 + gl * 0.4);
            if (gl > 0.03) g.dot(x, y, pr * 4.5, pal[4], gl * 0.55);
          }
        }
        /* 玉の出る口 */
        g.bar(CX - DX * 1.7, -6, CX - PR * 1.5, TOP - DY * 0.8, 5, wall, 1); g.bar(CX + DX * 1.7, -6, CX + PR * 1.5, TOP - DY * 0.8, 5, wall, 1);
        g.line(CX - DX * 1.7, -6, CX - PR * 1.5, TOP - DY * 0.8, 1.4, pal[6], 0.5); g.line(CX + DX * 1.7, -6, CX + PR * 1.5, TOP - DY * 0.8, 1.4, pal[6], 0.5);
        /* 山。沈んでいく段も、床に隠れるまで描く */
        for (b = 0; b < NB; b++) {
          var bb = b + bLo, n = landed[b], ex = Math.ceil(sink[b] / rowH) * cols;
          if (pegX(ROWS, bb) < -DX || pegX(ROWS, bb) > W + DX) continue;
          for (k = -ex; k < n; k++) {
            y = slotY(bb, k);
            if (y > FLOOR + PR) continue;
            var row = Math.floor(k / cols), hs = ((bb * 31 + k * 17) % 11) / 11;
            ball(slotX(bb, k + ex) + (hs - 0.5) * 0.8, y, Math.max(0, Math.min(1, (row + sink[b] / rowH) / CAPROWS * 1.05 + hs * 0.12)), false);
          }
        }
        /* 飛んでいる玉 */
        for (i = 0; i < MAXB; i++) {
          if (!st[i] || by[i] < -PR * 2) continue;
          g.dot(bx[i], by[i], PR * 2.6, pal[3], 0.16);
          ball(bx[i], by[i], 0.9, true);
        }
        /* 仕切りと床 */
        g.bar(-10, FLOOR + (H - FLOOR) / 2 + 2, W + 10, FLOOR + (H - FLOOR) / 2 + 2, H - FLOOR + 4, under, 1);
        for (b = 0; b <= NB; b++) {
          x = pegX(ROWS, b + bLo) - DX / 2;
          g.bar(x, BINTOP, x, FLOOR, 2.4, wall, 1);
          g.line(x - 0.6, BINTOP, x - 0.6, FLOOR, 0.9, pal[6], 0.35);
          g.dot(x, BINTOP, 2.6, pal[6], 0.8, 0.2);
        }
        g.bar(-10, FLOOR + 1.5, W + 10, FLOOR + 1.5, 3, wall, 1); g.line(-10, FLOOR, W + 10, FLOOR, 1, pal[6], 0.5);
        for (q = 0; q < holds.length; q++) g.dot(holds[q].x, holds[q].y, 44, pal[4], 0.1);

        S.tex('heat', GX, GY, u8, { fmt: 'r8', linear: true });
      },
      uniforms: function () { return { uBin: [BINTOP, FLOOR] }; },
      down: function (p) { holds.push({ id: p.id, x: p.x, y: p.y, acc: 0 }); pour(p.x, p.y, 10, true); },
      drag: function (p) { var h = held(p.id); if (h) { h.x = p.x; h.y = p.y; } },
      up: function (p) { var h = held(p.id); if (h) holds.splice(holds.indexOf(h), 1); },
      set: function (k) { if (k === 'clear') { dens.fill(0); landed.fill(0); reserved.fill(0); sink.fill(0); for (var i = 0; i < MAXB; i++) if (st[i] === 2) st[i] = 0; } }
    };
  }
});
