/* SNOWFALL — もみの木に積もる雪。空と丘は シェーダー、木と雪は 2D、降る雪と粉雪は光の層 */
PULSE.piece('snowfall', {
  /*     0 地      1 夕闇の菫  2 地平の桃  3 もみ     4 若い葉   5 雪       6 雪の陰   7 灯り */
  pal: ['#05060f', '#2c2358', '#f08f92', '#0b2b28', '#2f6b52', '#f3f5ff', '#7f8fd8', '#ffc56e'],
  look: { bloom: 0.55, thr: 0.86, grain: 0.03, vig: 0.36 },
  music: { mood: 'glass', touch: 'soft' },
  ink: true,
  ctl: [
    { k: 'snow', label: 'SNOW', v: 0.55 },
    { k: 'wind', label: 'WIND', v: 0.35 }
  ],
  frag: `
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float hz = .74, y = uv.y / hz;
  vec3 c = mix(uPal[0] * 1.2 + uPal[1] * .22, uPal[1] * 1.15, smoothstep(.0, .75, y));
  c = mix(c, uPal[2] * .62, pow(smoothstep(.35, 1.05, y), 2.) * .8);
  /* 薄い雲の帯 */
  float cl = fbm2(vec2(p.x * .9 + uT * .012, p.y * 3.6));
  c += mix(uPal[1], uPal[2], y) * smoothstep(.48, .8, cl) * .22 * y;
  /* 星 */
  vec2 q = xy / 46., id = floor(q);
  float st = h21(id + 3.);
  c += uPal[5] * step(.8, st) * smoothstep(.07, .0, length(fract(q) - .2 - .6 * h22(id))) * (.35 + .3 * sin(uT * .7 + st * 60.)) * smoothstep(.75, .2, y);
  /* 遠い丘と、ふもとの灯り */
  for (int i = 0; i < 3; i++) {
    float fi = float(i), sx = p.x * (1.1 + fi * .5) + fi * 5.;
    float h = hz - .13 + fi * .055 + .05 * sn2(vec2(sx, fi)) + .012 * sn2(vec2(sx * 5., fi + 4.));
    /* 林のぎざぎざ */
    float tx = p.x * (26. - fi * 5.), tr = abs(fract(tx) - .5) * 2.;
    h -= (1. - tr) * .032 * h11(floor(tx) + fi * 40.) * (.6 + fi * .4);
    float m = smoothstep(0., .004, uv.y - h);
    vec3 hc = mix(uPal[6] * .3 + uPal[2] * .13, uPal[6] * .2 + uPal[1] * .3, fi * .5) * (.75 + .5 * smoothstep(0., .1, uv.y - h));
    c = mix(c, hc, m);
  }
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    vec2 o = vec2((fi + h11(fi + 2.)) / 7., hz + .015 + .03 * h11(fi + 9.)) * uRes;
    float d = length(xy - o);
    c += uPal[7] * (smoothstep(3.2, 1., d) * 1.2 + .05 * exp(-d * d / 500.)) * (.8 + .2 * sin(uT * .9 + fi * 3.));
  }
  return vec4(c, 1.);
}`,
  make: function (S) {
    var c = S.c, g = S.g, W = S.W, H = S.H, TAU = Math.PI * 2, rnd = S.rand, i, j, k;
    var unit = Math.max(0.62, Math.min(W, H) / 720);

    /* 枝の絵: 根元が左、先が右。針葉をつけた小枝が両側に出る */
    var BW = 230, BH = 150;
    function boughArt(tone) {
      var cv = document.createElement('canvas'); cv.width = BW; cv.height = BH;
      var x = cv.getContext('2d'), my = BH / 2; x.lineCap = 'round';
      function twig(x0, y0, a, len, sh) {
        for (var q = 0; q <= len; q += 3.2) {
          var u = q / len, bx = x0 + Math.cos(a) * q, by = y0 + Math.sin(a) * q, nl = 13 * (1 - u * 0.55);
          for (var s = -1; s <= 1; s += 2) {
            var na = a + s * (0.75 + Math.random() * 0.3);
            x.strokeStyle = S.mixc(3, 4, Math.min(1, Math.max(0, sh + u * 0.5 + (s < 0 ? 0.22 : -0.1) + (Math.random() - 0.5) * 0.3)) * tone); x.lineWidth = 1.9;
            x.beginPath(); x.moveTo(bx, by); x.lineTo(bx + Math.cos(na) * nl, by + Math.sin(na) * nl); x.stroke();
          }
        }
      }
      x.strokeStyle = S.mixc(3, 0, 0.6); x.lineWidth = 5; x.beginPath(); x.moveTo(4, my); x.lineTo(200, my); x.stroke();
      for (var t = 0; t < 11; t++) {
        var bx = 14 + t * 16.5, l = 62 * (1 - t / 13);
        twig(bx, my, 0.72, l, 0.1); twig(bx, my, -0.72, l, 0.3);
      }
      twig(30, my, 0, 184, 0.45);
      return cv;
    }
    var art = [boughArt(0.55), boughArt(0.8), boughArt(1), boughArt(0.9)];

    /* 木: 下の段から上へ重ねて描く。段ごとに左右の枝と、手前へ出た枝 */
    function makeTree(x, base, h) {
      var t = { x: x, base: base, h: h, b: [], sway: rnd(0, TAU) }, n = 9;
      for (var i = 0; i < n; i++) {
        var u = i / (n - 1), y = base - h * (0.12 + 0.84 * Math.pow(u, 0.92)), L = h * (0.32 * Math.pow(1 - u, 0.9) + 0.045);
        var as = [0.36, Math.PI - 0.36, 0.86, Math.PI - 0.86, Math.PI / 2 + rnd(-0.2, 0.2)];
        for (var k = 0; k < (i > n - 3 ? 4 : 5); k++) {
          var a = as[k] + rnd(-0.07, 0.07), len = L * (k < 2 ? 1 : k < 4 ? 0.84 : 0.6) * rnd(0.92, 1.08), pr = [];
          for (var q = 0; q < 6; q++) pr.push(rnd(0.5, 1.3));
          t.b.push({ y: y + (k < 2 ? 0 : L * 0.05), a: a, l: len, art: k < 2 ? i % 2 : 2 + i % 2, side: Math.cos(a) >= 0 ? 1 : -1, front: k === 4, w: rnd(0.08, 0.85), max: rnd(0.95, 1.25), pr: pr,
            bend: 0, vb: 0, out: 0, heat: 0, tx: 0, ty: 0, rate: rnd(0.7, 1.3) });
        }
      }
      return t;
    }
    function puffs(x, b, x0, y0, a, dx, dy, scale) {
      x.beginPath();
      /* すき間なく重ねて、ひと続きのこんもりした雪にする。手前に出た枝は先のほうだけ */
      var n = 14, from = b.front ? 0.5 : 0.16, full = Math.sqrt(Math.min(1.3, b.w));
      for (var q = 0; q < n; q++) {
        var v = q / (n - 1), u = from + (0.98 - from) * v, pi = Math.floor(v * 4.99), pf = v * 4.99 - pi;
        var lump = b.pr[pi] + (b.pr[pi + 1] - b.pr[pi]) * pf * pf * (3 - 2 * pf);
        var r = b.l * (b.front ? 0.125 : 0.092) * scale * full * lump * Math.pow(Math.sin(Math.PI * (0.1 + 0.84 * v)), 0.6);
        var px = x0 + Math.cos(a) * b.l * u + dx * r, py = y0 + Math.sin(a) * b.l * u - r * 0.35 + dy * r;
        x.moveTo(px + r, py); x.ellipse(px, py, r * 1.2, r * 0.85, 0, 0, TAU);
      }
      x.fill();
      /* 雪が薄いうちも粒の並びに見えないよう、芯を 1 本通す */
      x.strokeStyle = x.fillStyle; x.lineCap = 'round'; x.lineWidth = b.l * 0.13 * scale * full; x.beginPath();
      x.moveTo(x0 + Math.cos(a) * b.l * (from + 0.06) + dx * r, y0 + Math.sin(a) * b.l * (from + 0.06) + (dy - 0.35) * b.l * 0.08 * full);
      x.lineTo(x0 + Math.cos(a) * b.l * 0.93 + dx * r, y0 + Math.sin(a) * b.l * 0.93 + (dy - 0.35) * b.l * 0.08 * full); x.stroke();
    }
    function drawTree(x, t, sway) {
      var i, b, a, sx = t.h / 720;
      x.fillStyle = S.mixc(3, 0, 0.75); x.fillRect(t.x - 11 * sx, t.base - t.h * 0.3, 22 * sx, t.h * 0.32);
      x.beginPath(); x.moveTo(t.x - 15 * sx, t.base); x.lineTo(t.x + sway * t.h * 0.02, t.base - t.h); x.lineTo(t.x + 15 * sx, t.base); x.fill();
      for (i = 0; i < t.b.length; i++) {
        b = t.b[i]; a = b.a + b.side * (b.bend + sway * 0.02);
        var x0 = t.x + sway * (t.base - b.y) * 0.02, y0 = b.y;
        b.tx = x0 + Math.cos(a) * b.l; b.ty = y0 + Math.sin(a) * b.l;
        x.save(); x.translate(x0, y0); x.rotate(a); x.scale(b.l / 210, b.l / 210 * b.side); x.drawImage(art[b.art], 0, -BH / 2); x.restore();
        if (b.w > 0.04) {
          x.fillStyle = S.mixc(6, 1, 0.45, 0.9); puffs(x, b, x0, y0, a, 0.12, 0.3, 1.05);
          x.fillStyle = S.mixc(6, 5, 0.42); puffs(x, b, x0, y0, a, 0.04, 0.08, 1);
          x.fillStyle = b.heat > 0.02 ? S.mixc(5, 7, Math.min(0.6, b.heat)) : S.col(5); puffs(x, b, x0, y0, a, -0.14, -0.2, 0.78);
        }
      }
    }
    /* 奥の木立は 1 枚の絵にしておく。奥ほど夕空の色にとける */
    var back = document.createElement('canvas'), bs = Math.min(2, window.devicePixelRatio || 1);
    back.width = W * bs; back.height = H * bs;
    var bx = back.getContext('2d'); bx.scale(bs, bs);
    for (k = 0; k < 2; k++) {
      var nb = Math.max(4, Math.round(W / (H * (0.17 + k * 0.1))));
      for (i = 0; i < nb; i++) drawTree(bx, makeTree((i + 0.5 + rnd(-0.3, 0.3)) / nb * W, H * (0.83 + k * 0.045), H * (0.33 + k * 0.17) * rnd(0.8, 1.15)), 0);
      bx.globalCompositeOperation = 'source-atop';
      var hg = bx.createLinearGradient(0, H * 0.3, 0, H * 0.9);
      hg.addColorStop(0, S.mixc(1, 6, 0.25, 0.5 - k * 0.2)); hg.addColorStop(1, S.mixc(1, 2, 0.5, 0.72 - k * 0.24));
      bx.fillStyle = hg; bx.fillRect(0, 0, W, H); bx.globalCompositeOperation = 'source-over';
    }
    var trees = (W > H ? [[0.5, 0.955, 0.74], [0.14, 0.975, 0.96], [0.83, 0.985, 0.9]] : [[0.84, 0.92, 0.62], [0.33, 0.965, 0.84]]).map(function (q) {
      return makeTree(q[0] * W, q[1] * H, Math.min(q[2] * H, W * 1.75));
    });

    /* 地面の雪 */
    var GS = 7, NG = Math.ceil(W / GS) + 2, G = new Float32Array(NG), G0 = new Float32Array(NG);
    for (i = 0; i < NG; i++) G[i] = G0[i] = H * (0.075 + 0.022 * Math.sin(i * GS / W * 7 + 1) + 0.012 * Math.sin(i * GS / W * 17));
    function pile(x, v) { var m = Math.round(x / GS); for (var k = -5; k <= 5; k++) if (m + k >= 0 && m + k < NG) G[m + k] += v * Math.exp(-k * k / 7); }

    /* 降る雪・塊・粉雪 */
    var MF = 900, fx = new Float32Array(MF), fy = new Float32Array(MF), fz = new Float32Array(MF), fp = new Float32Array(MF), ex = new Float32Array(MF), ey = new Float32Array(MF);
    for (i = 0; i < MF; i++) { fx[i] = rnd(0, W); fy[i] = rnd(0, H); fz[i] = Math.pow(Math.random(), 2.2); fp[i] = rnd(0, TAU); }
    var clumps = [], dust = [], gust = 0, nextGust = 5;
    function puffDust(x, y, v, hot) {
      dust.push({ x: x, y: y, vx: rnd(-v, v), vy: rnd(-v * 0.5, v * 0.6), t: 0, life: rnd(1.2, 3), r: rnd(3, 10) * unit, hot: hot });
      if (dust.length > 420) dust.shift();
    }
    /* 枝の雪を落とす。塊の半分ほどは下の枝に受け止められる */
    function release(t, b, hot) {
      if (b.w < 0.12) return;
      var n = Math.min(9, 3 + Math.round(b.w * 5 * unit + b.l / 60)), amt = b.w;
      b.out = 0.4; b.vb -= 1.5 * b.w; b.heat = hot;
      for (var k = 0; k < n; k++) {
        var u = rnd(0.3, 1), x = t.x + (b.tx - t.x) * u, y = b.y + (b.ty - b.y) * u, hit = null;
        if (Math.random() < 0.45) for (var q = 0; q < 6; q++) {
          var o = t.b[Math.floor(Math.random() * t.b.length)], lo = Math.min(t.x, o.tx), hi = Math.max(t.x, o.tx);
          if (o.y > b.y + 30 && x > lo && x < hi) { hit = o; break; }
        }
        clumps.push({ x: x, y: y, vx: rnd(-14, 14), vy: rnd(0, 30), r: rnd(0.5, 1) * b.l * 0.07 + 1.5, hit: hit, amt: amt / n, hot: hot });
      }
      for (k = 0; k < 8; k++) puffDust(t.x + (b.tx - t.x) * rnd(0.2, 1), b.y + (b.ty - b.y) * rnd(0.2, 1), 26, hot);
      if (clumps.length > 260) clumps.splice(0, clumps.length - 260);
    }
    function shake(x, y, rad, pw) {
      trees.forEach(function (t) {
        t.b.forEach(function (b) {
          var mx = (t.x + b.tx * 1.4) / 2.4, my = (b.y + b.ty * 1.4) / 2.4, d = Math.hypot(mx - x, my - y) - b.l * 0.3;
          if (d < rad) { b.vb += pw * (1 - Math.max(0, d) / rad) * (Math.random() < 0.5 ? 1 : -1); if (b.out <= 0) release(t, b, 1); }
        });
      });
    }

    return {
      frame: function (dt) {
        var i, k, t, b, snow = 0.2 + S.k.snow * 1.4;
        nextGust -= dt; if (nextGust < 0) { nextGust = rnd(7, 14); gust = rnd(0.5, 1); }
        gust *= Math.exp(-dt * 0.35);
        var wind = (S.k.wind * 60 + 6) * (0.5 + 0.5 * Math.sin(S.t * 0.17) + gust * 1.5);
        c.drawImage(back, 0, 0, W, H);

        for (k = 0; k < trees.length; k++) {
          t = trees[k];
          for (i = 0; i < t.b.length; i++) {
            b = t.b[i];
            if (b.out > 0) { b.out -= dt; b.w += (0.03 - b.w) * Math.min(1, dt * 12); }
            else b.w += dt * 0.028 * snow * b.rate;
            b.heat *= Math.exp(-dt * 0.8);
            var rest = 0.17 * b.w * (Math.abs(Math.cos(b.a)) + 0.1);
            b.vb += ((rest - b.bend) * 42 - b.vb * 3.4 + Math.sin(S.t * 1.7 + i) * wind * 0.006) * dt; b.bend += b.vb * dt;
            if (b.bend > 0.6) b.bend = 0.6; if (b.bend < -0.4) b.bend = -0.4;
            if (b.w > b.max) { release(t, b, 0); if (Math.random() < 0.15) S.ping(b.tx, b.ty, 0.2); }
          }
          /* 木の根元の影 */
          drawTree(c, t, (Math.sin(S.t * 0.6 + t.sway) * 0.5 + 0.5) * wind * 0.02);
        }
        /* 地面 */
        var gg = c.createLinearGradient(0, H * 0.86, 0, H);
        gg.addColorStop(0, S.mixc(5, 2, 0.16)); gg.addColorStop(0.35, S.mixc(5, 6, 0.55)); gg.addColorStop(1, S.mixc(6, 1, 0.6));
        c.fillStyle = gg; c.beginPath(); c.moveTo(-10, H + 5);
        for (i = 0; i < NG; i++) { G[i] += (G0[i] - G[i]) * dt * 0.09; c.lineTo(i * GS, H - G[i]); }
        c.lineTo(W + 10, H + 5); c.fill();
        for (i = 1; i < NG - 1; i++) { var lap = G[i - 1] + G[i + 1] - 2 * G[i]; G[i] += lap * Math.min(0.24, dt * (Math.abs(lap) > 1 ? 7 : 0.4)); }
        c.fillStyle = S.mixc(1, 6, 0.3, 0.2);
        for (k = 0; k < trees.length; k++) { c.beginPath(); c.ellipse(trees[k].x + trees[k].h * 0.05, H - G0[Math.round(trees[k].x / GS)] * 0.45, trees[k].h * 0.25, H * 0.02, 0, 0, TAU); c.fill(); }

        /* 塊 */
        for (i = clumps.length - 1; i >= 0; i--) {
          var q = clumps[i]; q.vy += 330 * unit * dt; q.vx += (wind * 0.3 - q.vx) * dt; q.x += q.vx * dt; q.y += q.vy * dt;
          var gy = H - (G[Math.max(0, Math.min(NG - 1, Math.round(q.x / GS)))] || 0), done = false;
          if (q.hit && q.y > q.hit.y + (q.hit.ty - q.hit.y) * Math.min(1, Math.abs(q.x - t.x) / (Math.abs(q.hit.tx - t.x) + 1)) * 0.6) { q.hit.w = Math.min(1.3, q.hit.w + q.amt * 0.7); q.hit.vb += 0.35; done = true; }
          else if (q.y > gy) { pile(q.x, q.r * 0.16); done = true; }
          if (done) { for (k = 0; k < 3; k++) puffDust(q.x, q.y, 34, q.hot); clumps.splice(i, 1); continue; }
          g.disc(q.x + q.r * 0.15, q.y + q.r * 0.25, q.r, S.pal[6], 0.9); g.disc(q.x - q.r * 0.1, q.y - q.r * 0.1, q.r * 0.8, q.hot ? S.pal[7] : S.pal[5], 1);
          if (Math.random() < dt * 9) puffDust(q.x, q.y, 8, q.hot);
        }
        for (i = dust.length - 1; i >= 0; i--) {
          var d = dust[i]; d.t += dt; if (d.t > d.life) { dust.splice(i, 1); continue; }
          d.vx += (wind * 0.5 - d.vx) * dt * 1.4; d.vy += (16 - d.vy) * dt * 1.4; d.x += d.vx * dt; d.y += d.vy * dt;
          var u = d.t / d.life;
          g.dot(d.x, d.y, d.r * (1 + u * 1.6), S.pal[d.hot ? 7 : 5], 0.07 * (1 - u) * Math.min(1, u * 8));
          if (d.hot) g.dot(d.x, d.y, 1.8, S.pal[7], 0.9 * (1 - u));
        }
        /* 降る雪。手前ほど大きく速い */
        var n = Math.round(MF * Math.min(1, W * H / 900000 + 0.25) * (0.2 + 0.8 * S.k.snow));
        for (i = 0; i < n; i++) {
          var z = fz[i];
          for (k = 0; k < S.ptr.length; k++) {
            var p = S.ptr[k], dx = fx[i] - p.x, dy = fy[i] - p.y, near = Math.exp(-(dx * dx + dy * dy) / (24000 * unit));
            ex[i] += p.vx * near * dt * 3; ey[i] += p.vy * near * dt * 3;
          }
          ex[i] *= 1 - dt * 1.1; ey[i] *= 1 - dt * 1.1;
          fx[i] += (wind * (0.4 + z) + Math.sin(S.t * 0.8 + fp[i]) * 12 + ex[i]) * dt; fy[i] += ((24 + 74 * z) * unit + ey[i]) * dt;
          if (fy[i] > H + 8) { fy[i] = -8; fx[i] = rnd(-0.1, 1) * W; }
          if (fx[i] > W + 12) fx[i] -= W + 24; if (fx[i] < -12) fx[i] += W + 24;
          g.dot(fx[i], fy[i], (1.5 + 3.6 * z * z) * Math.max(0.8, unit), S.pal[5], 0.75 - 0.42 * z, 0.4 + 0.6 * z);
        }
        for (k = 0; k < S.ptr.length; k++) g.dot(S.ptr[k].x, S.ptr[k].y, 120 * unit, S.pal[7], 0.1);
      },
      down: function (p) { shake(p.x, p.y, 105 * unit, 5); for (var i = 0; i < 26; i++) puffDust(p.x, p.y, 90, 1); if (p.y > H * 0.85) pile(p.x, 9); },
      drag: function (p) { shake(p.x, p.y, 42 * unit, 2.4); if (Math.random() < 0.5) puffDust(p.x, p.y, 40, 1); },
      up: function (p) { for (var i = 0; i < 12; i++) puffDust(p.x, p.y, 120, 1); }
    };
  }
});
