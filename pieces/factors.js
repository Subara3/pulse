/* FACTORS — 数を掛け算に分けた形どおりに、玉が入れ子の多角形に並ぶ。数は 1 つずつ進み、図が列になって流れていく。すべて光の層 */
PULSE.piece('factors', {
  /*     0 地      1 小豆の影  2 濃い紅    3 桃       4 淡い桃   5 薄荷     6 白 */
  pal: ['#070506', '#1a0c13', '#c22f5e', '#ff6f96', '#ffd0da', '#8df2c2', '#f6fff9'],
  look: { bloom: 0.8, thr: 0.7, grain: 0.035, vig: 0.34 },
  music: { mood: 'dawn', touch: 'glass' },
  ctl: [
    { k: 'pace', label: 'PACE', v: 0.45 },
    { k: 'spin', label: 'SPIN', v: 0.5 }
  ],
  frag: `
uniform vec4 uCen;   // まん中の図: x, y, 半径, 素数のとき 1
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 d = xy - uCen.xy; float r = length(d) / uCen.z;
  vec3 c = uPal[1] * .5 * exp(-r * r * .6);
  c += uPal[2] * .035 * exp(-r * r * 1.4) * (.6 + .4 * fbm2(p * 2. + uT * .03));
  /* まん中からゆっくり広がる輪 */
  float w = fract(r * .9 - uT * .06);
  c += uPal[2] * .014 * smoothstep(.07, 0., abs(w - .5)) * exp(-r * .5);
  c += uPal[5] * uCen.w * .035 * exp(-r * r * 1.1);
  vec2 dp = xy - uPtr.xy;
  c += uPal[5] * uPtr.w * .03 * exp(-dot(dp, dp) / 16000.);
  return vec4(c, 0.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, pal = S.pal, TAU = Math.PI * 2;
    var horiz = W >= H, CX = W / 2, CY = H / 2, L = (horiz ? W : H) / 2;
    var R0 = Math.min(W, H) * 0.43, gap = R0 * 0.07;
    var s1 = Math.max(0.35, Math.min(0.7, (L - R0 - gap) / (1.8 * R0))), X1 = R0 * (1 + s1) + gap;
    var NMAX = 360, P = NMAX - 2;
    function val(m) { var q = ((m % (2 * P)) + 2 * P) % (2 * P); return 2 + (q < P ? q : 2 * P - q); }
    /* 素因数に分ける。2 が 2 つあれば 4 にまとめて、正方形に並べる */
    function factorize(m) {
      var f = [], twos = 0, p;
      while (m % 2 === 0) { m /= 2; twos++; }
      for (p = 3; p * p <= m; p += 2) while (m % p === 0) { f.push(p); m /= p; }
      if (m > 1) f.push(m);
      for (; twos >= 2; twos -= 2) f.push(4);
      if (twos) f.push(2);
      return f.sort(function (a, b) { return a - b; });
    }
    function Fig(m) {
      var v = val(m), fac = factorize(v), D = fac.length, rad = [], ext = [], r = 1;
      for (var l = D - 1; l >= 0; l--) {
        var p = fac[l], Rl = p === 2 ? r * 1.15 : r * 1.2 / Math.sin(Math.PI / p);
        rad[l] = Rl; r += Rl; ext[l] = r;
      }
      this.m = m; this.n = v; this.fac = fac; this.D = D; this.rad = rad; this.ext = ext;
      this.prime = D === 1 && fac[0] === v;
      this.tx = new Float32Array(v); this.ty = new Float32Array(v); this.cw = new Float32Array(v);
      this.ox = new Float32Array(v); this.oy = new Float32Array(v); this.vx = new Float32Array(v); this.vy = new Float32Array(v);
      this.gw = new Float32Array(v); this.grab = new Float32Array(v);
    }
    /* 始まりは、入れ子が 3 段以上ある数から */
    var T;
    do { T = 60 + Math.floor(Math.random() * 80); } while (factorize(val(T)).length < 3);
    T += 0.2;
    var figs = {}, t = 0, pingT = 9, primeK = 0;

    var F, Sc, ii, bri, spin, col = [0, 0, 0], col2 = [0, 0, 0], mem = [0, 0, 0];
    /* 入れ子をたどって、玉の席・膜・多角形の辺を出す */
    function walk(l, x, y, A, cw) {
      var p = F.fac[l], R = F.rad[l] * Sc, leaf = l === F.D - 1;
      g.dot(x, y, F.ext[l] * Sc * 1.02, mem, (0.045 + 0.02 * l) * bri, 0.1);
      var a0 = A + t * (l % 2 ? -1 : 1) * (0.05 + 0.04 * l) * spin + (l && p === 2 ? Math.PI / 2 : 0);
      var px = 0, py = 0, fx = 0, fy = 0;
      for (var k = 0; k < p; k++) {
        var a = a0 + k * TAU / p, cx = x + R * Math.cos(a), cy = y + R * Math.sin(a);
        var w = l === 0 ? 0.5 - 0.5 * Math.cos(TAU * k / p + 0.7) : Math.max(0, Math.min(1, cw + 0.16 * Math.cos(TAU * k / p + l)));
        if (leaf) { F.tx[ii] = cx; F.ty[ii] = cy; F.cw[ii] = w; ii++; }
        else {
          walk(l + 1, cx, cy, a, w);
          if (k) g.line(px, py, cx, cy, 1.2, pal[3], 0.11 * bri); else { fx = cx; fy = cy; }
          px = cx; py = cy;
        }
      }
      if (!leaf && p > 2) g.line(px, py, fx, fy, 1.2, pal[3], 0.11 * bri);
    }
    function drawFig(f, x, y, sc, b, dt) {
      F = f; Sc = sc / f.ext[0]; ii = 0; bri = b;
      for (var q = 0; q < 3; q++) mem[q] = pal[2][q] * (f.prime ? 0.6 : 1) + pal[5][q] * (f.prime ? 0.25 : 0);
      walk(0, x, y, -Math.PI / 2, 0.5);
      var n = f.n, i, dr = Math.max(1.5, Math.min(sc * 0.13, Sc * 0.84)), p = f.fac[f.D - 1], K = 26, C = 9, down = S.ptr.length > 0;
      for (i = 0; i < n; i++) {
        var k = K * (1 - (down ? 0.9 : 0) * f.grab[i]);
        f.vx[i] += (-k * f.ox[i] - C * f.vx[i]) * dt; f.vy[i] += (-k * f.oy[i] - C * f.vy[i]) * dt;
        f.ox[i] += f.vx[i] * dt; f.oy[i] += f.vy[i] * dt;
        f.gw[i] *= Math.exp(-dt * 1.1);
        if (!down) f.grab[i] *= Math.exp(-dt * 6);
        f.tx[i] += f.ox[i]; f.ty[i] += f.oy[i];
      }
      /* いちばん内側の多角形の辺 */
      var lw = Math.max(1, dr * 0.22);
      for (i = 0; i < n; i += p) {
        for (var j = 1; j < p; j++) g.line(f.tx[i + j - 1], f.ty[i + j - 1], f.tx[i + j], f.ty[i + j], lw, pal[4], 0.3 * b);
        if (p > 2) g.line(f.tx[i + p - 1], f.ty[i + p - 1], f.tx[i], f.ty[i], lw, pal[4], 0.3 * b);
      }
      /* 玉 */
      for (i = 0; i < n; i++) {
        var w = f.cw[i], gw = Math.min(1, f.gw[i]), x0 = f.tx[i], y0 = f.ty[i], r = dr * (1 + 0.35 * gw);
        for (q = 0; q < 3; q++) {
          var base = pal[2][q] + (pal[4][q] - pal[2][q]) * w;
          base = (base + (pal[5][q] * 1.5 - base) * gw) * b;
          col[q] = base * 0.82; col2[q] = base * 1.25 + pal[6][q] * 0.1 * b;
        }
        g.dot(x0, y0, r * 2.7, col, 0.2 + 0.4 * gw);
        g.disc(x0, y0, r, col, 1);
        if (r > 2.6) {
          g.disc(x0 - r * 0.2, y0 - r * 0.24, r * 0.58, col2, 0.7);
          g.dot(x0 - r * 0.36, y0 - r * 0.4, r * 0.28, pal[6], 0.8 * b, 0.6);
        }
      }
    }
    function place(d) { return X1 * d * 1.25 / (1 + 0.25 * Math.abs(d)); }
    function each(fn) { for (var m in figs) fn(figs[m]); }

    return {
      frame: function (dt) {
        t += dt; pingT += dt;
        spin = S.k.spin * 2;
        T += dt * (0.07 + 0.55 * S.k.pace);
        /* まん中でひと息ついてから、次の数へすべる */
        var fr = T - Math.floor(T), e = Math.max(0, (fr - 0.38) / 0.62);
        var Tv = Math.floor(T) + e * e * (3 - 2 * e), m0 = Math.round(Tv), m;
        for (m in figs) if (Math.abs(m - Tv) > 2.4) delete figs[m];
        var pk = 0;
        for (m = m0 - 2; m <= m0 + 2; m++) {
          var d = m - Tv, ad = Math.abs(d);
          if (ad > 2.3) continue;
          var f = figs[m];
          if (!f) {
            f = figs[m] = new Fig(m);
            if (f.prime && ad < 1.6 && pingT > 3) { pingT = 0; S.ping(CX, CY, 0.3); }
          }
          var sc = R0 * Math.pow(s1, Math.pow(ad, 1.3)), pos = place(d);
          var x = horiz ? CX + pos : CX, y = horiz ? CY : CY + pos;
          if ((horiz ? Math.abs(x - CX) : Math.abs(y - CY)) - sc > L + 20) continue;
          if (f.prime) pk = Math.max(pk, 1 - ad);
          drawFig(f, x, y, sc, Math.max(0.3, 1 - 0.42 * ad), dt);
        }
        primeK += (pk - primeK) * Math.min(1, dt * 3);
      },
      uniforms: function () { return { uCen: [CX, CY, R0, primeK] }; },
      /* 押すと、まわりの玉が外へはじけて薄荷色に光る */
      down: function (p) {
        var R = Math.max(90, Math.min(W, H) * 0.17);
        each(function (f) {
          for (var i = 0; i < f.n; i++) {
            var dx = f.tx[i] - p.x, dy = f.ty[i] - p.y, d = Math.hypot(dx, dy);
            if (d > R) continue;
            var k = 1 - d / R, u = d > 0.5 ? 1 / d : 0;
            f.vx[i] += dx * u * 640 * k; f.vy[i] += dy * u * 640 * k;
            f.gw[i] = Math.max(f.gw[i], 0.45 + 0.6 * k);
          }
        });
      },
      /* なぞると、指のまわりの玉がついてくる */
      drag: function (p) {
        var R = Math.max(80, Math.min(W, H) * 0.15);
        each(function (f) {
          for (var i = 0; i < f.n; i++) {
            var d = Math.hypot(f.tx[i] - p.x, f.ty[i] - p.y);
            if (d > R) continue;
            var k = 1 - d / R; k = k * k * (3 - 2 * k);
            f.ox[i] += p.dx * k; f.oy[i] += p.dy * k;
            f.grab[i] = Math.max(f.grab[i], k);
            f.gw[i] = Math.max(f.gw[i], 0.3 + 0.6 * k);
          }
        });
      }
    };
  }
});
