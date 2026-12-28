/* DLA — 漂う粒がくっついて枝になる。マス目は JS で進め、テクスチャにしてシェーダーで光る枝として描く */
PULSE.piece('dla', {
  pal: ['#07040d', '#1b0c2c', '#6a3cf0', '#e8409c', '#ffb648', '#fff3d6'],
  look: { bloom: 0.95, thr: 0.62, grain: 0.035, vig: 0.36 },
  music: { mood: 'deep', touch: 'chime' },
  tex: ['cells', 'den'],
  ctl: [
    { k: 'flow', label: 'FLOW', v: 0.5 },
    { k: 'stick', label: 'STICK', v: 0.42 },
    { k: 'clear', label: 'CLEAR', act: true }
  ],
  frag: `
uniform vec2 uGrid;    // マスの数
uniform float uCell;   // 1 マスの大きさ（CSS px）
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 gp = xy / uCell;
  ivec2 id = ivec2(floor(gp));
  /* まわり 9 マスの粒を丸くにじませて足し、つながった枝にする */
  float f = 0., age = 0., ph = 0., best = 0., heat = 0.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    ivec2 q = id + ivec2(i, j);
    if (q.x < 0 || q.y < 0 || q.x >= int(uGrid.x) || q.y >= int(uGrid.y)) continue;
    vec4 s = texelFetch(u_cells, q, 0);   // r=太さ（0 は空） g=若さ b=根からの道のり a=余熱
    vec2 d = gp - (vec2(q) + .5 + (h22(vec2(q)) - .5) * .5);   // 粒の位置を少しずらして、マス目に見せない
    float dd = dot(d, d);
    heat += s.a * exp(-dd * 1.3);
    if (s.r < .01) continue;
    float w = exp(-dd * 2.6 / (.3 + s.r));
    f += w; age += s.g * w;
    if (w > best) { best = w; ph = s.b; }
  }
  float a = age / max(f, 1e-4);
  float body = smoothstep(.3, .52, f);
  /* 伸びている先は金、少し前は紅、古い幹は紫に沈む */
  vec3 col = mix(uPal[2], uPal[3], smoothstep(.02, .42, a));
  col = mix(col, uPal[4], smoothstep(.4, .78, a));
  col = mix(col, uPal[5], smoothstep(.82, 1., a));
  /* 根から先へ、光の脈がゆっくり流れる */
  float pulse = pow(.5 + .5 * sin(TAU * (ph * 8. - uT * .2)), 12.);
  float round = .5 + .65 * sat(f * .8);
  vec3 c = col * (.5 + 1.9 * a * a + pulse * (.9 + .8 * a)) * round * body;
  c += mix(uPal[3], uPal[4], a) * pulse * .5 * body;
  /* 枝のまわりのうすい光と、溶けたあとの余熱 */
  c += col * smoothstep(.02, .3, f) * (1. - body) * .16;
  c += mix(uPal[3], uPal[4], sat(heat)) * heat * .9;
  /* 枝の茂みの下にひろがる紫の明かりと、地の遠いもや */
  vec2 du = gp / 6. / vec2(textureSize(u_den, 0)), de = 1.1 / vec2(textureSize(u_den, 0));
  float den = texture(u_den, du).r * .4 + (texture(u_den, du + vec2(de.x, 0.)).r + texture(u_den, du - vec2(de.x, 0.)).r
            + texture(u_den, du + vec2(0., de.y)).r + texture(u_den, du - vec2(0., de.y)).r) * .15;
  float fog = fbm2(p * 1.6 + vec2(uT * .012, -uT * .009));
  c += (uPal[2] * .2 + uPal[3] * .05) * den * (.6 + .8 * fog) * (1. - body);
  c += uPal[1] * fog * fog * .55 * (1. - body);
  float t = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 9000.) * uPtr.w;
  c += uPal[4] * t * .06;
  return vec4(c, body * .92);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g;
    var C = Math.max(4, Math.ceil(Math.sqrt(W * H / 72000)));
    var GX = Math.ceil(W / C), GY = Math.ceil(H / C), N = GX * GY;
    var occ = new Int16Array(N), dep = new Uint16Array(N), born = new Float32Array(N), heat = new Float32Array(N);
    var px = new Uint8Array(N * 4), dn;
    var B = 6, BX = Math.ceil(GX / B) + 1, BY = Math.ceil(GY / B) + 1, bocc = new Uint16Array(BX * BY);
    dn = new Uint8Array(BX * BY);
    var WMAX = 2600, nw = 0;
    var wx = new Int16Array(WMAX), wy = new Int16Array(WMAX), wb = new Float32Array(WMAX), wl = new Float32Array(WMAX);
    var tx = new Int16Array(WMAX), ty = new Int16Array(WMAX), sx = new Float32Array(WMAX), sy = new Float32Array(WMAX);
    var T = 0, count = 0, pace = 3, stuck = 0, rotI = 0, nextSeed = 0;
    var slots = [], hold = {};
    var areaK = Math.max(0.35, Math.min(1.6, N / 57600));
    var nC = Math.max(3, Math.min(7, Math.round(W * H / 190000)));
    var AGE = new Uint8Array(512), THK = new Uint8Array(512);
    for (var q = 0; q < 512; q++) { AGE[q] = Math.round(255 * Math.exp(-q / 8 / 12)); THK[q] = Math.round(255 * (0.45 + 0.55 * Math.exp(-q / 45))); }

    function add(k, cl, parent) {
      occ[k] = cl.s + 1; dep[k] = parent >= 0 ? dep[parent] + 1 : 0; born[k] = T;
      cl.cells.push(k);
      bocc[((k / GX | 0) / B | 0) * BX + ((k % GX) / B | 0)]++;
      count++;
    }
    function remove(k) {
      occ[k] = 0; heat[k] = 1;
      bocc[((k / GX | 0) / B | 0) * BX + ((k % GX) / B | 0)]--;
      count--;
    }
    function newCluster(x, y) {
      var s = 0;
      while (s < slots.length && slots[s]) s++;
      if (s >= 40) return null;
      var cl = { s: s, cells: [], t0: T, dying: false, rate: 0, acc: 0 };
      slots[s] = cl;
      add(y * GX + x, cl, -1);
      heat[y * GX + x] = 1;
      return cl;
    }
    /* いちばん空いている場所を探して、新しい芯を置く */
    function seedSpot() {
      var bx = 0, by = 0, bs = -1;
      for (var t = 0; t < 40; t++) {
        var x = Math.floor(S.rand(0.1, 0.9) * GX), y = Math.floor(S.rand(0.12, 0.88) * GY), sc = 1e9;
        if (occ[y * GX + x]) continue;
        if (!count) sc = 1e6 - Math.hypot(x - GX * 0.42, y - GY * 0.5);   // 最初の 1 つは中央寄りに
        for (var i = 0; i < slots.length; i++) {
          var cl = slots[i];
          if (!cl || !cl.cells.length) continue;
          var k0 = cl.cells[0], d = Math.hypot(k0 % GX - x, (k0 / GX | 0) - y);
          if (d < sc) sc = d;
        }
        if (bocc[(y / B | 0) * BX + (x / B | 0)]) sc *= 0.3;
        if (sc > bs) { bs = sc; bx = x; by = y; }
      }
      if (bs < 0) return null;
      return newCluster(bx, by);
    }
    function emptyAround(x, y) {
      var bk = (y / B | 0) * BX + (x / B | 0), bxx = x / B | 0, byy = y / B | 0;
      if (bxx < 1 || byy < 1 || bxx >= BX - 1 || byy >= BY - 1) {
        /* 端の区画は、ある分だけ調べる */
        for (var j = byy - 1; j <= byy + 1; j++) for (var i = bxx - 1; i <= bxx + 1; i++) {
          if (i >= 0 && j >= 0 && i < BX && j < BY && bocc[j * BX + i]) return false;
        }
        return true;
      }
      return !(bocc[bk] | bocc[bk - 1] | bocc[bk + 1] | bocc[bk - BX] | bocc[bk + BX] | bocc[bk - BX - 1] | bocc[bk - BX + 1] | bocc[bk + BX - 1] | bocc[bk + BX + 1]);
    }
    function respawn(i) {
      var x = 2, y = 2;
      for (var t = 0; t < 8; t++) {
        x = 2 + Math.floor(Math.random() * (GX - 4)); y = 2 + Math.floor(Math.random() * (GY - 4));
        if (t < 5 ? emptyAround(x, y) : !occ[y * GX + x]) break;
      }
      wx[i] = x; wy[i] = y; wb[i] = 0; sx[i] = x; sy[i] = y;
    }
    function nbr(k) {
      var a;
      if (occ[a = k - 1]) return a; if (occ[a = k + 1]) return a;
      if (occ[a = k - GX]) return a; if (occ[a = k + GX]) return a;
      if (occ[a = k - GX - 1]) return a; if (occ[a = k - GX + 1]) return a;
      if (occ[a = k + GX - 1]) return a; if (occ[a = k + GX + 1]) return a;
      return -1;
    }
    /* 酔歩。まわりが空なら大きく跳ぶ。粒にふれたら確率で止まる */
    function walk(i, steps, stickP) {
      var x = wx[i], y = wy[i], bias = wb[i], nx, ny;
      for (var s = 0; s < steps; s++) {
        if (!bias && emptyAround(x, y)) {
          var ja = Math.random() * 6.2832;
          nx = Math.round(x + Math.cos(ja) * (B - 1)); ny = Math.round(y + Math.sin(ja) * (B - 1));
          x = nx < 2 ? 2 : nx > GX - 3 ? GX - 3 : nx; y = ny < 2 ? 2 : ny > GY - 3 ? GY - 3 : ny;
          continue;
        }
        if (bias && Math.random() < bias) {
          var ex = tx[i] - x, ey = ty[i] - y;
          if (Math.abs(ex) > Math.abs(ey)) { nx = x + (ex > 0 ? 1 : -1); ny = y; } else { nx = x; ny = y + (ey > 0 ? 1 : -1); }
        } else {
          var d = (Math.random() * 4) | 0;
          nx = x + (d === 0 ? 1 : d === 1 ? -1 : 0); ny = y + (d === 2 ? 1 : d === 3 ? -1 : 0);
        }
        if (nx < 2 || ny < 2 || nx >= GX - 2 || ny >= GY - 2) continue;
        var k = ny * GX + nx;
        if (occ[k]) continue;
        x = nx; y = ny;
        var o = nbr(k);
        if (o >= 0 && Math.random() < (bias ? 1 : stickP)) {
          var cl = slots[occ[o] - 1];
          if (cl && !cl.dying) {
            add(k, cl, o); stuck++;
            respawn(i);
            return;
          }
        }
      }
      wx[i] = x; wy[i] = y;
    }
    /* 指のまわりへ粒を呼び寄せる（すぐに枝が育つ） */
    function rush(gx, gy, n, r0, r1) {
      for (var m = 0; m < n; m++) {
        var i;
        if (nw < WMAX) i = nw++; else i = (Math.random() * nw) | 0;
        var a = Math.random() * 6.2832, r = r0 + Math.random() * (r1 - r0);
        var x = Math.max(2, Math.min(GX - 3, Math.round(gx + Math.cos(a) * r))), y = Math.max(2, Math.min(GY - 3, Math.round(gy + Math.sin(a) * r)));
        if (occ[y * GX + x]) { respawn(i); continue; }
        wx[i] = x; wy[i] = y; sx[i] = x; sy[i] = y; wb[i] = 0.42; wl[i] = 2.5; tx[i] = gx; ty[i] = gy;
      }
    }
    function gridOf(p) {
      return { x: Math.max(2, Math.min(GX - 3, Math.round(p.x / C - 0.5))), y: Math.max(2, Math.min(GY - 3, Math.round(p.y / C - 0.5))) };
    }

    /* 開いたときから枝が見えるよう、先に少し育てておく */
    for (q = 0; q < nC; q++) seedSpot();
    /* 芯のすぐ外から粒を放つと速い（見た目は同じ枝になる） */
    function grow1(cl) {
      var k0 = cl.cells[0], cx = k0 % GX, cy = k0 / GX | 0, R = (cl.rad || 0) + 4, a = Math.random() * 6.2832;
      var x = Math.round(cx + Math.cos(a) * R), y = Math.round(cy + Math.sin(a) * R), lim = (R + 10) * (R + 10);
      if (x < 2 || y < 2 || x >= GX - 2 || y >= GY - 2 || occ[y * GX + x] || nbr(y * GX + x) >= 0) return;
      for (var st = 0; st < 3000; st++) {
        var d = (Math.random() * 4) | 0;
        var nx = x + (d === 0 ? 1 : d === 1 ? -1 : 0), ny = y + (d === 2 ? 1 : d === 3 ? -1 : 0);
        if (nx < 2 || ny < 2 || nx >= GX - 2 || ny >= GY - 2) return;
        if ((nx - cx) * (nx - cx) + (ny - cy) * (ny - cy) > lim) return;
        var k = ny * GX + nx;
        if (occ[k]) continue;
        x = nx; y = ny;
        var o = nbr(k);
        if (o >= 0 && Math.random() < 0.6) {
          var c2 = slots[occ[o] - 1];
          add(k, c2, o);
          var k2 = c2.cells[0], r = Math.hypot(x - k2 % GX, y - (k2 / GX | 0));
          if (r > (c2.rad || 0)) c2.rad = r;
          return;
        }
      }
    }
    var t0 = performance.now(), goal = Math.round(N * 0.06);
    while (count < goal && performance.now() - t0 < 260) for (q = 0; q < slots.length; q++) if (slots[q].cells.length < goal / nC * (1.3 - q * 0.18)) grow1(slots[q]);
    nw = Math.min(WMAX, Math.round(1100 * areaK));
    for (q = 0; q < nw; q++) respawn(q);
    for (q = 0; q < slots.length; q++) {
      var cl0 = slots[q];
      if (!cl0) continue;
      cl0.t0 = -q * 14;
      for (var j = 0; j < cl0.cells.length; j++) born[cl0.cells[j]] = -34 * (1 - j / cl0.cells.length) * (1 - q * 0.12);
    }

    function upload() {
      var dec = S.dt * 1.1;
      for (var i = 0; i < N; i++) {
        var o = i * 4;
        if (occ[i]) {
          var ag = (T - born[i]) * 8;
          px[o] = THK[dep[i] > 511 ? 511 : dep[i]];
          px[o + 1] = ag > 511 ? AGE[511] : AGE[ag | 0];
          px[o + 2] = dep[i] & 255;
        } else px[o] = 0;
        var h = heat[i];
        if (h > 0) { px[o + 3] = h * 255; heat[i] = h > dec ? h - dec : 0; } else px[o + 3] = 0;
      }
      S.tex('cells', GX, GY, px, { fmt: 'rgba8', linear: false });
      for (i = 0; i < BX * BY; i++) dn[i] = Math.min(255, bocc[i] * 22);
      S.tex('den', BX, BY, dn, { fmt: 'r8', linear: true });
    }
    upload();

    return {
      frame: function (dt) {
        T += dt;
        var i, c, cl;
        var want = Math.min(WMAX, Math.round((600 + S.k.flow * 1000) * areaK));
        while (nw < want) { respawn(nw); nw++; }
        if (nw > want) nw = Math.max(want, nw - 6);
        var stickP = 0.08 + Math.pow(S.k.stick, 1.5) * 0.92;

        stuck = 0;
        var steps = Math.max(1, Math.round(pace)), cnt = Math.max(1, Math.round(nw * Math.min(1, pace)));
        for (c = 0; c < cnt; c++) { i = (rotI + c) % nw; if (!wb[i]) walk(i, steps, stickP); }
        rotI = (rotI + cnt) % nw;
        for (i = 0; i < nw; i++) if (wb[i]) { wl[i] -= dt; if (wl[i] <= 0) wb[i] = 0; else walk(i, 26, 1); }
        /* 積もる速さを一定に保つ */
        pace *= stuck > (30 + S.k.flow * 120) * (count < N * 0.08 ? 2.6 : 1) * areaK * dt ? 0.93 : 1.04;   // まばらなうちは急いで育てる
        if (pace < 0.03) pace = 0.03; else if (pace > 16) pace = 16;

        /* 入れ替わり: 混んできたら、いちばん古い枝が先から溶けて粒に戻る */
        var live = 0, dying = 0, oldest = null;
        for (i = 0; i < slots.length; i++) {
          cl = slots[i];
          if (!cl) continue;
          if (cl.dying) dying++; else { live++; if (!oldest || cl.t0 < oldest.t0) oldest = cl; }
        }
        if (!dying && oldest && live > 1 && (count > N * 0.13 || T - oldest.t0 > 95 || live > nC + 5)) {
          oldest.dying = true; oldest.rate = Math.max(60, oldest.cells.length / 5);
        }
        for (i = 0; i < slots.length; i++) {
          cl = slots[i];
          if (!cl || !cl.dying) continue;
          cl.acc += dt * cl.rate;
          while (cl.acc >= 1 && cl.cells.length) {
            var k = cl.cells.pop();
            cl.acc--;
            remove(k);
            if (Math.random() < 0.3 && nw < WMAX) { wx[nw] = k % GX; wy[nw] = k / GX | 0; sx[nw] = wx[nw]; sy[nw] = wy[nw]; wb[nw] = 0; nw++; }
          }
          if (!cl.cells.length) { slots[i] = null; nextSeed = T + 0.8; }
        }
        if (live < nC && T > nextSeed) {
          cl = seedSpot();
          nextSeed = T + 2.5;
          if (cl) { var k0 = cl.cells[0]; rush(k0 % GX, k0 / GX | 0, 40, 4, 12); S.ping((k0 % GX) * C, (k0 / GX | 0) * C, 0.3); }
        }

        upload();

        /* 漂っている粒。マス目の位置をなめらかに追わせて、ちらつかせない */
        var e = Math.min(1, dt * 9), h = C * 0.5, dust = S.pal[3], hot = S.pal[4];
        for (i = 0; i < nw; i++) {
          sx[i] += (wx[i] - sx[i]) * e; sy[i] += (wy[i] - sy[i]) * e;
          if (wb[i]) g.dot(sx[i] * C + h, sy[i] * C + h, 3.2, hot, 0.75);
          else g.dot(sx[i] * C + h, sy[i] * C + h, 2.3, dust, 0.3 + 0.2 * Math.sin(i * 1.7 + T * 1.3));
        }
        for (i = 0; i < S.ptr.length; i++) g.dot(S.ptr[i].x, S.ptr[i].y, 46, hot, 0.14);
      },
      uniforms: function () { return { uGrid: [GX, GY], uCell: C }; },
      down: function (p) {
        var q = gridOf(p), k = q.y * GX + q.x, cl = null;
        if (!occ[k]) {
          var nb = nbr(k);
          if (nb >= 0) { cl = slots[occ[nb] - 1]; if (cl && !cl.dying) add(k, cl, nb); else cl = null; }
          else cl = newCluster(q.x, q.y);
        } else { cl = slots[occ[k] - 1]; if (cl && cl.dying) cl = null; }
        heat[k] = 1;
        hold[p.id] = { cl: cl, k: occ[k] ? k : -1, x: q.x, y: q.y };
        rush(q.x, q.y, 150, 4, 15);
        for (var z = 0; z < 3; z++) for (var i = 0; i < nw; i++) if (wb[i]) walk(i, 30, 1);
      },
      drag: function (p) {
        var h = hold[p.id];
        if (!h) return;
        var q = gridOf(p), dx = q.x - h.x, dy = q.y - h.y, n = Math.max(Math.abs(dx), Math.abs(dy));
        if (n < 1) return;
        /* 指の跡に沿って粒を並べる。これが新しい枝の芯になる */
        for (var s = 1; s <= n; s++) {
          var x = Math.round(h.x + dx * s / n), y = Math.round(h.y + dy * s / n), k = y * GX + x;
          if (occ[k]) continue;
          if (!h.cl || h.cl.dying || h.k < 0 || !occ[h.k]) { h.cl = newCluster(x, y); if (!h.cl) break; }
          else add(k, h.cl, h.k);
          h.k = k; heat[k] = 0.7;
        }
        h.x = q.x; h.y = q.y;
        rush(q.x, q.y, 6 + Math.min(10, n * 2), 3, 10);
      },
      up: function (p) { delete hold[p.id]; },
      set: function (k) {
        if (k !== 'clear') return;
        for (var i = 0; i < slots.length; i++) if (slots[i] && !slots[i].dying) { slots[i].dying = true; slots[i].rate = Math.max(80, slots[i].cells.length / 3); }
      }
    };
  }
});
