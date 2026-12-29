/* ROOTS — 地面の芽から土の中へ、白い根が湿ったところを探して伸びる。吸った水は青い粒になって根をのぼる。
   土と湿りは シェーダー（湿りは JS のマス目をテクスチャに）、根・芽・水の粒は光の層に描く */
PULSE.piece('roots', {
  pal: ['#070506', '#20141a', '#5b4a4a', '#1f66e0', '#7fd4ff', '#f7ebcf', '#86d94f', '#0b1a2c'],
  look: { bloom: 0.8, thr: 0.66, grain: 0.045, vig: 0.36 },
  music: { mood: 'wood', touch: 'drop' },
  bg: 'flat',
  tex: ['soil'],
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.5 },
    { k: 'branch', label: 'BRANCH', v: 0.5 },
    { k: 'rain', label: 'RAIN', act: true }
  ],
  frag: `
uniform vec4 uSt[14];     // 石: x, y, 横の半径, 縦の半径
uniform float uRot[14];
uniform vec3 uSoil;       // 地面の高さ, 湿りのマス目の幅, 高さ（CSS px）
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float sy = uSoil.x, below = xy.y - sy;
  vec3 c;
  if (below < 0.) {
    /* 地上: 夜明け前の空と草 */
    float t = xy.y / sy;
    c = mix(uPal[0], uPal[7], t * t) + uPal[6] * .012 * t * t * t;
    c += vec3(.5) * step(.9972, h21(floor(xy / 2.))) * (1. - t) * (.5 + .5 * sin(uT * 1.3 + xy.x));
    float bl = (n2(vec2(xy.x * .33, 1.)) * 10. + n2(vec2(xy.x * 1.4, 5.)) * 6.) * (.6 + .4 * n2(vec2(xy.x * .02, 9.)));
    c = mix(c, uPal[6] * (.05 + .1 * n2(vec2(xy.x * .9, 3.))), smoothstep(0., 1.5, bl + below));
    return vec4(c, 1.);
  }
  vec4 M = texture(u_soil, xy / uSoil.yz);   // r=湿り g=触った水
  float depth = below / (uRes.y - sy), n = fbm2(xy * .012 + 3.), fine = fbm2(xy * .06 + 11.);
  /* 土: ゆるくうねる層と、細かい粒 */
  float st = fbm2(vec2(xy.x * .0035 + 2., xy.y * .022 + n * 1.6));
  vec3 soil = mix(uPal[1], uPal[0], sat(depth * .7)) * (.35 + 1.7 * st * st) * (.7 + .7 * fine);
  vec3 v = voro(xy * .05);
  soil += uPal[2] * .22 * smoothstep(.2, .05, v.x) * step(.72, v.z);
  soil += uPal[2] * .5 * exp(-below / 5.);
  float mo = sat(M.r), wet = sat(M.g);
  float gl = step(.988, h21(floor(xy / 2.5))) * (.4 + .6 * sin(uT * 1.5 + xy.x * .7 + xy.y));
  c = soil * (1. - .35 * mo) + uPal[4] * gl * mo * .5 + uPal[3] * (mo * mo * .2 * (.4 + 1.2 * fine) + mo * .03) + uPal[4] * wet * (.1 + .5 * fine + .4 * wet);
  /* 石 */
  for (int i = 0; i < 14; i++) {
    vec4 s = uSt[i];
    if (s.z <= 0.) continue;
    vec2 d = rot(uRot[i]) * (xy - s.xy);
    vec2 q = d / s.zw; float L = length(q);
    c *= 1. - .5 * smoothstep(1.35, .8, length((d - vec2(3., 6.)) / s.zw));
    if (L > 1.05) continue;
    float m = smoothstep(1., 1. - 2.5 / s.w, L), h = sqrt(max(1. - L * L, 0.));
    vec3 nn = normalize(vec3(q, h + .3));
    float dif = max(dot(nn, normalize(vec3(-.45, -.7, .55))), 0.);
    vec3 sc = uPal[2] * (.16 + .75 * dif * dif) * (.6 + .8 * fbm2(d * .12 + s.xy)) + uPal[3] * .06 * mo;
    c = mix(c, sc, m);
  }
  float e = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 9000.) * uPtr.w;
  c += uPal[4] * e * .07;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, pal = S.pal, U = Math.min(W, H), us = Math.max(0.8, Math.min(1.5, U / 720));
    var G = 8, GX = Math.ceil(W / G) + 1, GY = Math.ceil(H / G) + 1, N = GX * GY, SY = Math.round(H * 0.17);
    var mo = new Float32Array(N), wet = new Float32Array(N), occ = new Float32Array(N), rock = new Uint8Array(N), px = new Uint8Array(N * 4);
    var pockets = [], plants = [], tips = [], beads = [], stU = new Float32Array(56), rotU = new Float32Array(14);
    var finger = null, T = 0, warming = true, lastPing = -9;
    var WIDTH = [7.5, 4.2, 2.6, 1.6], col = [0, 0, 0], col2 = [0, 0, 0];
    var soilC = S.mix(1, 0, 0.3), tan = S.mix(5, 1, 0.55), ivory = pal[5];
    var rnd = S.rand;

    function cell(x, y) {
      var i = x / G | 0, j = y / G | 0;
      if (i < 0) i = 0; else if (i >= GX) i = GX - 1;
      if (j < 0) j = 0; else if (j >= GY) j = GY - 1;
      return j * GX + i;
    }
    function wrap(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }
    function addBlob(f, x, y, r, amt, cap) {
      var i0 = Math.max(0, (x - r) / G | 0), i1 = Math.min(GX - 1, (x + r) / G | 0);
      var j0 = Math.max(0, (y - r) / G | 0), j1 = Math.min(GY - 1, (y + r) / G | 0);
      for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) {
        var d = Math.hypot(i * G + G / 2 - x, j * G + G / 2 - y) / r;
        if (d >= 1) continue;
        var k = j * GX + i;
        f[k] = Math.min(cap, f[k] + amt * (1 - d) * (1 - d));
      }
    }
    function newPocket() {
      return { x: rnd(0.04, 0.96) * W, y: SY + 50 + Math.random() * Math.max(40, H - SY - 80), r: rnd(60, 130) * us,
        vx: rnd(-6, 6), vy: rnd(-3, 3), life: rnd(16, 38), s: rnd(0.5, 1) };
    }
    /* 石は根が通れない */
    (function () {
      var n = Math.max(3, Math.min(14, Math.round(W * H / 100000)));
      for (var s = 0; s < n; s++) {
        var rx = rnd(18, 46) * us, ry = rx * rnd(0.5, 0.85), x = rnd(0.05, 0.95) * W, y = rnd(SY + 80, H - 20), a = rnd(0, Math.PI);
        stU.set([x, y, rx, ry], s * 4); rotU[s] = a;
        var c = Math.cos(a), sn = Math.sin(a), m = rx + 6;
        for (var j = Math.max(0, (y - m) / G | 0); j <= Math.min(GY - 1, (y + m) / G | 0); j++) {
          for (var i = Math.max(0, (x - m) / G | 0); i <= Math.min(GX - 1, (x + m) / G | 0); i++) {
            var dx = i * G + G / 2 - x, dy = j * G + G / 2 - y, u = (dx * c - dy * sn) / (rx + 3), v = (dx * sn + dy * c) / (ry + 3);
            if (u * u + v * v < 1) rock[j * GX + i] = 1;
          }
        }
      }
    })();

    function soilStep(dt) {
      var n, k, i, j;
      for (n = 0; n < pockets.length; n++) {
        var p = pockets[n];
        p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
        if (p.x < 0 || p.x > W) p.vx = -p.vx;
        if (p.y < SY + 40 || p.y > H - 20) p.vy = -p.vy;
        if (p.life < 0) { pockets[n] = newPocket(); continue; }
        addBlob(mo, p.x, p.y, p.r, p.s * dt * 0.7, 1.3);
      }
      var ev = 1 - dt * 0.015, wd = 1 - dt * 0.3;
      for (j = 1; j < GY - 1; j++) for (i = 1; i < GX - 1; i++) {
        k = j * GX + i;
        if (rock[k]) { mo[k] = 0; wet[k] = 0; continue; }
        mo[k] += ((mo[k - 1] + mo[k + 1] + mo[k - GX] + mo[k + GX]) * 0.25 - mo[k]) * 0.15;
        mo[k] *= ev;
        var w = wet[k];
        if (w > 0.002) {
          w += ((wet[k - 1] + wet[k + 1] + wet[k - GX] + wet[k + GX]) * 0.25 - w) * 0.1;
          mo[k] = Math.min(1.3, mo[k] + w * dt * 0.2);
          wet[k] = w * wd;
        } else wet[k] = 0;
        if (occ[k] > 0) occ[k] = Math.max(0, occ[k] - dt * 0.012);
      }
    }

    /* 根は「先」が伸びて点を足していく。par / at は、どの根のどこから分かれたか */
    function newRoot(pl, order, x, y, par, at) {
      var r = { pts: [x, y], order: order, c: 0, par: par || null, at: at || 0, pl: pl };
      pl.roots[order].push(r);
      return r;
    }
    function maxLen(order) {
      if (order === 0) return (H - SY) * rnd(0.75, 1.1);
      if (order === 1) return U * rnd(0.18, 0.46);
      if (order === 2) return U * rnd(0.08, 0.2);
      return U * rnd(0.04, 0.1);
    }
    function addTip(pl, root, x, y, a, order, max, seek) {
      tips.push({ pl: pl, root: root, x: x, y: y, a: a, order: order, len: 0, max: max, seek: !!seek, wob: 0, lb: 0, stuck: 0, k: -1 });
    }
    function plantCap() { return Math.max(4, Math.min(11, Math.round(W / (150 * us)))); }
    function spawnPlant(x, age) {
      for (var tries = 0; x == null || tries < 14; tries++) {
        if (x == null || tries) x = rnd(0.05, 0.95) * W;
        var ok = true, gap = Math.max(60, W / (plantCap() * 1.6));
        for (var n = 0; n < plants.length; n++) if (Math.abs(plants[n].x - x) < gap) ok = false;
        if (ok || tries > 12) break;
      }
      var pl = { x: x, age: age || 0, max: rnd(60, 95), life: 1, dying: false, roots: [[], [], [], []], sw: rnd(0, 6), grow: 0.1, cap: rnd(0.5, 1), flash: 0 };
      plants.push(pl);
      addTip(pl, newRoot(pl, 0, x, SY), x, SY, Math.PI / 2 + rnd(-0.25, 0.25), 0, maxLen(0), false);
      return pl;
    }
    function score(x, y) {
      if (x < 4 || x > W - 4 || y < SY + 4 || y > H - 2) return -3;
      var k = cell(x, y);
      return mo[k] + wet[k] * 3 - occ[k] * 0.9 - rock[k] * 4;
    }
    function growTip(t, dt) {
      var k = cell(t.x, t.y), here = mo[k] + wet[k] * 2, turn, v, sp = (0.4 + S.k.speed * 1.2) * us;
      if (t.seek && finger) {
        var tx = finger.x, ty = Math.max(finger.y, SY + 10), dd = Math.hypot(tx - t.x, ty - t.y);
        turn = wrap(Math.atan2(ty - t.y, tx - t.x) - t.a) * 6;
        v = Math.min(130 * (0.6 + sp * 0.5), dd * 5);
      } else {
        /* 左右の少し先を比べて、湿っていて空いているほうへ曲がる */
        var L = 26 * us;
        var sl = score(t.x + Math.cos(t.a - 0.5) * L, t.y + Math.sin(t.a - 0.5) * L);
        var sr = score(t.x + Math.cos(t.a + 0.5) * L, t.y + Math.sin(t.a + 0.5) * L);
        var sc = score(t.x + Math.cos(t.a) * L * 0.6, t.y + Math.sin(t.a) * L * 0.6);
        turn = Math.max(-1.6, Math.min(1.6, (sr - sl) * 2.4));
        turn += Math.cos(t.a) * (t.order === 0 ? 0.55 : 0.22);   // 下へ向かう癖。主根ほど強い
        if (sc < -0.4) turn += (sr > sl ? 1 : -1) * 3;
        t.wob += rnd(-1, 1) * dt * 2; t.wob *= 0.97;
        turn += t.wob;
        if (t.y < SY + 14) turn += wrap(Math.PI / 2 - t.a) * 3;
        if (t.x < 14 || t.x > W - 14) turn += wrap((t.x < 14 ? 0.5 : Math.PI - 0.5) - t.a) * 3;
        turn = Math.max(-1.3, Math.min(1.3, turn));
        v = 36 * sp * (0.45 + Math.min(1.2, here) * 0.8) + wet[k] * 70;
      }
      t.a += turn * dt;
      var nx = t.x + Math.cos(t.a) * v * dt, ny = t.y + Math.sin(t.a) * v * dt;
      if (rock[cell(nx, ny)]) { t.a += (Math.random() < 0.5 ? 1 : -1) * 0.9; return ++t.stuck <= 30; }
      t.x = Math.max(2, Math.min(W - 2, nx)); t.y = Math.max(SY + 2, ny);
      t.len += v * dt;
      if (t.y > H - 3 || t.len > t.max) return false;
      var pts = t.root.pts, lx = pts[pts.length - 2], ly = pts[pts.length - 1];
      if ((t.x - lx) * (t.x - lx) + (t.y - ly) * (t.y - ly) > 30) pts.push(t.x, t.y);
      k = cell(t.x, t.y);
      if (k !== t.k) { occ[k] = Math.min(1, occ[k] + 0.6); t.k = k; }
      mo[k] = Math.max(0, mo[k] - dt * (t.order === 0 ? 0.3 : 0.22));
      wet[k] = Math.max(0, wet[k] - dt * 0.3);
      /* 湿ったところほど脇根を出す */
      t.lb += dt;
      if (!t.seek && t.order < 3 && tips.length < 240 && t.lb > 1.1) {
        var rate = (0.3 + S.k.branch * 1.4) * (0.14 + Math.min(1, here) * 0.5) * (t.order === 0 ? 1.4 : 1);
        if (Math.random() < rate * dt) {
          t.lb = 0;
          var r = newRoot(t.pl, t.order + 1, t.x, t.y, t.root, pts.length / 2 - 1);
          addTip(t.pl, r, t.x, t.y, t.a + (Math.random() < 0.5 ? -1 : 1) * rnd(0.9, 1.4), t.order + 1, maxLen(t.order + 1), false);
        }
      }
      return true;
    }
    function bead(r, i) { if (beads.length < 420) beads.push({ r: r, i: i }); }
    function simStep(dt) {
      var n, p, o, q, pl;
      T += dt;
      soilStep(dt);
      for (n = tips.length - 1; n >= 0; n--) {
        var t = tips[n];
        if (t.pl.dying || !growTip(t, dt)) { tips.splice(n, 1); continue; }
        if (!warming && Math.random() < dt * 0.4 * Math.min(1, mo[t.k] + wet[t.k] * 2)) bead(t.root, t.root.pts.length / 2 - 1);
      }
      var alive = 0;
      for (p = plants.length - 1; p >= 0; p--) {
        pl = plants[p];
        pl.age += dt; pl.flash *= Math.pow(0.2, dt);
        pl.grow = Math.min(pl.cap, pl.grow + dt * 0.006);
        if (!pl.dying && pl.age > pl.max) pl.dying = true;
        if (pl.dying) { pl.life -= dt / 12; if (pl.life <= 0) { plants.splice(p, 1); continue; } } else alive++;
        for (o = 0; o < 4; o++) {
          var rs = pl.roots[o];
          for (q = 0; q < rs.length; q++) if (rs[q].c > 0) rs[q].c = Math.max(0, rs[q].c - dt / 7);
          /* 伸び終わった根も、湿ったところに触れていれば吸いつづける */
          if (!warming && rs.length && Math.random() < dt * 1.1) {
            var r = rs[Math.random() * rs.length | 0], i = (Math.random() * r.pts.length / 2 | 0), k = cell(r.pts[i * 2], r.pts[i * 2 + 1]);
            if (mo[k] + wet[k] > 0.3) { mo[k] *= 0.9; bead(r, i); }
          }
        }
      }
      if (alive < plantCap()) spawnPlant(null, 0);
    }

    /* 触ったところへ、近くの根から新しい根を出す */
    function seekFrom(x, y, count) {
      var best = [], out = 0, n, m;
      for (var p = 0; p < plants.length; p++) {
        var pl = plants[p];
        if (pl.dying) continue;
        for (var o = 0; o < 3; o++) for (var q = 0; q < pl.roots[o].length; q++) {
          var pts = pl.roots[o][q].pts, bd = 340 * 340 * us * us, bi = -1;
          for (var i = 0; i < pts.length; i += 4) {
            var d = (pts[i] - x) * (pts[i] - x) + (pts[i + 1] - y) * (pts[i + 1] - y);
            if (d < bd) { bd = d; bi = i; }
          }
          if (bi >= 0) best.push({ r: pl.roots[o][q], i: bi, x: pts[bi], y: pts[bi + 1], d: Math.sqrt(bd), ok: true });
        }
      }
      best.sort(function (a, b) { return a.d - b.d; });
      for (n = 0; n < best.length && out < count; n++) {
        var b = best[n];
        for (m = 0; m < n; m++) if (best[m].ok && Math.hypot(best[m].x - b.x, best[m].y - b.y) < 30) b.ok = false;
        if (!b.ok) continue;
        var ord = Math.min(3, b.r.order + 1), r = newRoot(b.r.pl, ord, b.x, b.y, b.r, b.i / 2);
        r.c = 1; out++;
        addTip(b.r.pl, r, b.x, b.y, Math.atan2(y - b.y, x - b.x), ord, b.d + 220 * us, true);
      }
      return out;
    }
    function press(x, y) {
      var yy = Math.max(y, SY + 12);
      addBlob(wet, x, yy, 70 * us, 1.5, 1.6);
      addBlob(mo, x, yy, 70 * us, 0.4, 1.3);
      if (!seekFrom(x, yy, 4)) spawnPlant(x, 0).roots[0][0].c = 1;
      for (var n = 0, c = 0; n < tips.length && c < 4; n++) {
        var t = tips[n];
        if (!t.seek && Math.hypot(t.x - x, t.y - yy) < 220 * us) { t.seek = true; t.max = t.len + 300; t.root.c = 1; c++; }
      }
    }

    function drawRoot(r, life, age) {
      var pts = r.pts, n = pts.length / 2, o = r.order;
      if (n < 2) return;
      var w0 = WIDTH[o] * us * (o === 0 ? 0.55 + 0.45 * Math.min(1, age / 22) : 1) * (0.5 + 0.5 * life);
      var dim = life * (1 - o * 0.13), k, cc = r.c;
      for (k = 0; k < 3; k++) {
        col[k] = soilC[k] + (tan[k] - soilC[k]) * dim; col2[k] = soilC[k] + (ivory[k] - soilC[k]) * dim;
        if (cc > 0) col2[k] += (pal[4][k] - col2[k]) * cc * 0.6;
      }
      for (var i = 1; i < n; i++) {
        var w = w0 * (1 - 0.62 * i / n), x0 = pts[i * 2 - 2], y0 = pts[i * 2 - 1], x1 = pts[i * 2], y1 = pts[i * 2 + 1];
        g.bar(x0, y0, x1, y1, w + 1.2, col, 1);
        g.bar(x0 - w * 0.12, y0 - w * 0.14, x1 - w * 0.12, y1 - w * 0.14, w * 0.62, col2, 1);
        if (cc > 0.03) g.seg(x0, y0, x1, y1, w + 7 * us, pal[3], cc * 0.5, 1);
      }
    }

    for (var i0 = 0; i0 < Math.max(4, Math.round(W * H / 110000)); i0++) {
      var pk = newPocket(); pockets.push(pk); addBlob(mo, pk.x, pk.y, pk.r, 0.9, 1.3);
    }
    for (i0 = 0; i0 < plantCap(); i0++) spawnPlant(null, rnd(0, 30)).grow = rnd(0.2, 0.5);
    /* 開いたときには、もう根が張っている */
    for (i0 = 0; i0 < 700; i0++) simStep(0.05);
    warming = false;

    return {
      frame: function (dt) {
        var n, o, q, pl, k;
        simStep(dt);
        for (k = 0, o = 0; k < N; k++, o += 4) { px[o] = Math.min(1, mo[k] / 1.3) * 255; px[o + 1] = Math.min(1, wet[k] / 1.6) * 255; }
        S.tex('soil', GX, GY, px, { fmt: 'rgba8', linear: true });

        /* 細い根を先に、太い根を上に */
        for (o = 3; o >= 0; o--) for (n = 0; n < plants.length; n++) {
          pl = plants[n];
          for (q = 0; q < pl.roots[o].length; q++) drawRoot(pl.roots[o][q], pl.life, pl.age);
        }
        for (n = 0; n < tips.length; n++) {
          var t = tips[n];
          g.dot(t.x, t.y, (t.seek ? 16 : 9) * us, t.seek ? pal[4] : ivory, t.seek ? 0.5 : 0.3);
          g.dot(t.x, t.y, 2.4 * us, ivory, 0.9, 0.5);
        }
        /* 吸った水の粒が、根をたどって芽までのぼる */
        var sp = dt * 16;
        for (n = beads.length - 1; n >= 0; n--) {
          var b = beads[n], r = b.r;
          b.i -= sp * (1 + r.order * 0.25);
          while (b.i < 0 && r.par) { b.i += r.at; r = r.par; }
          b.r = r;
          if (b.i < 0 || r.pl.life <= 0 || r.pl.dying) {
            if (b.i < 0) { r.pl.flash = 1; r.pl.grow = Math.min(r.pl.cap, r.pl.grow + 0.012); if (T - lastPing > 3.5) { lastPing = T; S.ping(r.pl.x, SY, 0.2); } }
            beads.splice(n, 1); continue;
          }
          var i = Math.min(b.i | 0, r.pts.length / 2 - 2), f = Math.min(1, b.i - i);
          if (i < 0) { i = 0; f = 0; }
          var bx = r.pts[i * 2] + (r.pts[i * 2 + 2] - r.pts[i * 2]) * f, by = r.pts[i * 2 + 1] + (r.pts[i * 2 + 3] - r.pts[i * 2 + 1]) * f;
          g.dot(bx, by, 7 * us, pal[3], 0.45); g.dot(bx, by, 2.6 * us, pal[4], 1, 0.4);
        }
        /* 地上の芽: 水が届くほど葉が増える */
        for (n = 0; n < plants.length; n++) {
          pl = plants[n];
          var gr = pl.grow * pl.life, hg = (16 + 52 * gr) * us, sw = Math.sin(T * 0.7 + pl.sw) * 0.1, nl = 2 + Math.floor(gr * 5);
          var tx = pl.x + Math.sin(sw) * hg, ty = SY - hg * Math.cos(sw);
          var gc = S.mix(6, 0, 0.55 - 0.3 * pl.life), lc = S.mix(6, 5, 0.12 + pl.flash * 0.4);
          g.bar(pl.x, SY + 2, tx, ty, 2.6 * us, gc, 1);
          for (q = 0; q < nl; q++) {
            var u = (q + 1.2) / (nl + 0.6), sd = q % 2 ? 1 : -1, a = -Math.PI / 2 + sd * (1.05 - 0.4 * u) + sw * 2;
            var ln = (9 + 22 * gr) * (1 - 0.45 * u) * us * pl.life, lx = pl.x + (tx - pl.x) * u, ly = SY + (ty - SY) * u;
            g.bar(lx + Math.cos(a) * ln * 0.25, ly + Math.sin(a) * ln * 0.25, lx + Math.cos(a) * ln, ly + Math.sin(a) * ln, ln * 0.4, q % 2 ? gc : lc, 1);
          }
          g.disc(tx, ty, 3.2 * us, lc, pl.life);
          if (pl.flash > 0.02) g.dot(tx, ty, 26 * us, pal[6], pl.flash * 0.35);
        }
      },
      uniforms: function () { return { uSt: stU, uRot: rotU, uSoil: [SY, GX * G, GY * G] }; },
      down: function (p) {
        if (!finger) finger = { id: p.id, x: p.x, y: p.y, acc: 0 };
        press(p.x, p.y);
      },
      drag: function (p) {
        var d = Math.hypot(p.dx, p.dy), n = Math.max(1, Math.ceil(d / 12));
        for (var i = 1; i <= n; i++) addBlob(wet, p.x - p.dx * (1 - i / n), Math.max(SY + 10, p.y - p.dy * (1 - i / n)), 30 * us, 0.5 * Math.min(1, d / 12), 1.6);
        if (!finger || finger.id !== p.id) return;
        finger.x = p.x; finger.y = p.y; finger.acc += d;
        if (finger.acc > 130) {
          finger.acc = 0;
          for (var m = 0, s = 0; m < tips.length; m++) if (tips[m].seek) s++;
          if (s < 8) seekFrom(p.x, Math.max(p.y, SY + 10), 1);
        }
      },
      up: function (p) {
        if (!finger || finger.id !== p.id) return;
        finger = null;
        for (var n = 0; n < tips.length; n++) if (tips[n].seek) { tips[n].seek = false; tips[n].max = Math.min(tips[n].max, tips[n].len + 70); }
      },
      set: function (k) {
        /* 雨: 地面のすぐ下が一面に湿る */
        if (k === 'rain') for (var x = 0; x < W; x += 40) addBlob(wet, x + rnd(-15, 15), SY + rnd(20, 70), rnd(40, 70), 1.1, 1.6);
      }
    };
  }
});
