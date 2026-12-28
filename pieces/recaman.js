/* RECAMÁN — 戻れるときは戻り、戻れないときは進む。数直線の上と下に半円が重なっていく。
   面の重なりは 2D キャンバス、線と光は光の層、軸のにじみは シェーダー */
PULSE.piece('recaman', {
  /*     0 地      1 夜の藍    2 水色     3 珊瑚色   4 白       5 古い線の藍 */
  pal: ['#03040b', '#0a0f22', '#2ccfe0', '#ff7042', '#fff0d6', '#343a96'],
  look: { bloom: 0.9, thr: 0.6, grain: 0.03, vig: 0.36, emit: 0.3 },
  music: { mood: 'night', touch: 'bell' },
  ink: true,
  order: 'frag ink glow',
  ctl: [
    { k: 'pace', label: 'PACE', v: 0.4 },
    { k: 'reset', label: 'RESET', act: true }
  ],
  frag: `
uniform vec4 uAxis;    // 軸が縦なら 1, 軸の位置（CSS px）, 先端 x, y
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float d = (uAxis.x > .5 ? xy.x : xy.y) - uAxis.y, ad = abs(d);
  bool up = uAxis.x > .5 ? d > 0. : d < 0.;
  vec3 side = up ? uPal[2] : uPal[3];
  /* 軸のまわりのにじみ。上は水色、下は珊瑚色 */
  float sc = min(uRes.x, uRes.y) / 720.;
  vec3 c = side * (.01 * exp(-ad / (70. * sc)) + .05 * exp(-ad / (16. * sc))) * smoothstep(0., 10., ad) * (.5 + .9 * fbm2(p * 1.4 + vec2(uT * .02, -uT * .015)));
  c += uPal[4] * .09 * exp(-ad / 5.);
  vec2 q = xy - uAxis.zw;
  c += uPal[4] * .07 * exp(-dot(q, q) / 12000.);
  q = xy - uPtr.xy;
  c += uPal[4] * uPtr.w * .08 * exp(-dot(q, q) / 14000.);
  return vec4(c, 0.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, c = S.c, pal = S.pal, PI = Math.PI;
    var VERT = H > W * 1.15, L = VERT ? H : W, D = VERT ? W : H;   // 縦長の画面では数直線を縦に置く
    var NMAX = 300, MEMORY = 130, SIDE = 44;
    var STARTS = [0, 7, 0, 20, 3, 41, 12], cycle = 0, walks = [];

    /* 引けるなら引く、引けなければ足す */
    function Walk(a0, main, mult) {
      this.m = mult || 1;        // 歩幅の倍率。触って始めた道は大きな歩幅で描く
      this.vals = [a0]; this.seen = {}; this.seen[a0] = 1;
      this.n = 0; this.prog = 0; this.alpha = 0; this.fade = false; this.main = main; this.max = a0;
      this.glow = new Float32Array(NMAX + 80);
      this.next();
    }
    Walk.prototype.next = function () {
      var k = this.vals.length, a = this.vals[k - 1], b = a - k * this.m;
      if (b < 0 || this.seen[b]) b = a + k * this.m;
      this.seen[b] = 1; this.vals.push(b);
      if (b > this.max) this.max = b;
    };
    Walk.prototype.advance = function (steps) {
      this.prog += steps;
      while (this.prog >= 1) { this.prog -= 1; this.n++; }
      while (this.vals.length <= this.n + 1) this.next();
    };

    var view = { span: 40, step: 20, tSpan: 40, tStep: 20, x0: null };
    var X0 = 0, SC = 1, Y0 = D / 2, VY = 1, main = null;
    function begin(pre) {
      main = new Walk(STARTS[cycle % STARTS.length], true);
      for (var i = 0; i < pre; i++) main.advance(1);
      walks.push(main);
    }
    function frameView(dt) {
      var top = Math.max(main.max, main.vals[main.n + 1]);
      var span = Math.max(10, top * 1.06 + 2), step = Math.max(6, main.n + 1);
      /* はみ出しそうになったときだけ、少し余裕をもって一度に引く */
      if (span > view.tSpan * 0.97 || span < view.tSpan / 2.4) view.tSpan = span * 1.15;
      if (step > view.tStep * 0.97 || step < view.tStep / 2.4) view.tStep = step * 1.15;
      view.span += (view.tSpan - view.span) * Math.min(1, dt * 2.2);
      view.step += (view.tStep - view.step) * Math.min(1, dt * 2.2);
      var SA0 = L * 0.95 / view.span, SP0 = D * 0.95 / view.step, b = Math.min(SA0, SP0);
      /* 余った向きには弧を伸ばして画面を埋める */
      var SA = Math.min(SA0, b * 1.7), SP = Math.min(SP0, b * 1.6);
      SC = SA; VY = SP / SA;
      var x0t = (L - span / 1.06 * SC) / 2;
      view.x0 = view.x0 == null ? x0t : view.x0 + (x0t - view.x0) * Math.min(1, dt * 1.2);
      X0 = Math.max(L * 0.025, view.x0);
    }
    /* 数直線上の点（値 v, 高さ h）を画面へ */
    var out = [0, 0];
    function map(v, h) {
      if (VERT) { out[0] = Y0 + h * SC * VY; out[1] = X0 + v * SC; }
      else { out[0] = X0 + v * SC; out[1] = Y0 - h * SC * VY; }
    }

    var col = [0, 0, 0], tip = [W / 2, H / 2];
    /* 弧 k（vals[k] から vals[k+1] へ）を u1 まで描く。先端の位置が out に残る */
    function arc(w, k, u1, wd, a, halo, ci) {
      var va = w.vals[k], vb = w.vals[k + 1], side = (k % 2 === 0) ? 1 : -1;
      var cc = (va + vb) / 2, r = Math.abs(vb - va) / 2, dir = vb > va ? 1 : -1;
      var seg = Math.max(8, Math.min(72, Math.ceil(r * SC * Math.max(1, VY) / 3.2))), m = Math.max(1, Math.ceil(seg * u1));
      map(cc - dir * r, 0);
      var lx = out[0], ly = out[1];
      for (var i = 1; i <= m; i++) {
        var phi = PI * Math.min(u1, i / seg);
        map(cc - dir * r * Math.cos(phi), side * r * Math.sin(phi));
        g.bar(lx, ly, out[0], out[1], wd, col, a);
        if (halo > 0.004) g.line(lx, ly, out[0], out[1], 10, pal[ci], halo, 1);
        lx = out[0]; ly = out[1];
      }
    }
    /* 半円の面をごく薄く塗る。重なるほど濃くなる */
    function face(w, k, a) {
      var va = w.vals[k], vb = w.vals[k + 1], up = k % 2 === 0, r = Math.abs(vb - va) / 2 * SC, cc = X0 + (va + vb) / 2 * SC;
      if (r < 5) return;
      c.fillStyle = S.col(up ? 2 : 3, a);
      c.beginPath();
      if (VERT) c.ellipse(Y0, cc, r * VY, r, 0, up ? -PI / 2 : PI / 2, up ? PI / 2 : PI * 1.5);
      else c.ellipse(cc, Y0, r, r * VY, 0, up ? PI : 0, up ? PI * 2 : PI);
      c.fill();
    }
    function drawWalk(w) {
      if (w.alpha <= 0.004) return;
      var k, mem = w.main ? MEMORY : 30;
      if (w.main) for (k = Math.max(0, w.n - 170); k < w.n; k++) face(w, k, (0.012 + 0.03 * Math.exp(-(w.n - k) / 40)) * w.alpha);
      for (k = 0; k <= w.n; k++) {
        var cur = k === w.n, age = (w.n - k + w.prog) / mem, br = cur ? 1 : 0.1 + 0.9 * Math.exp(-age * 1.6);
        var ci = k % 2 === 0 ? 2 : 3, gl = w.glow[k], hot = Math.min(1, gl * 0.75 + (cur ? 0.55 : 0) + (w.main ? 0 : 0.1));
        /* 新しい弧は明るく、古い弧は藍に沈む。触った弧は白く光る */
        for (var q = 0; q < 3; q++) {
          var v = pal[5][q] * 0.55 + (pal[ci][q] * 1.35 - pal[5][q] * 0.55) * br;
          col[q] = v + (pal[4][q] * 1.5 - v) * hot;
        }
        arc(w, k, cur ? w.prog : 1, 1.5 + 1.3 * br + 1.3 * gl + (w.main ? 0 : 0.8), w.alpha, (br > 0.4 ? 0.05 * br : 0) * w.alpha + 0.06 * gl, ci);
      }
      /* 描いている先端 */
      g.dot(out[0], out[1], 26, pal[4], 0.16 * w.alpha); g.dot(out[0], out[1], 4.2, pal[4], w.alpha, 0.4);
      if (w.main) { tip[0] = out[0]; tip[1] = out[1]; }
    }

    /* 指の近くを通る弧を探して、しばらく灯す */
    function touchArcs(x, y, reach) {
      for (var wi = 0; wi < walks.length; wi++) {
        var w = walks[wi];
        if (!w.main) continue;
        for (var k = 0; k < w.n; k++) {
          var a = w.vals[k], b = w.vals[k + 1], side = (k % 2 === 0) ? 1 : -1, cc = (a + b) / 2, r = Math.abs(b - a) / 2;
          var dx = (VERT ? y : x) - (X0 + cc * SC), dy = VERT ? x - Y0 : Y0 - y;
          if (dy * side >= -reach && Math.abs(Math.hypot(dx, dy / VY) - r * SC) < reach) w.glow[k] = 1;
        }
      }
    }
    /* 火花と、押したところから広がる輪 */
    var PN = 80, px = new Float32Array(PN), py = new Float32Array(PN), pvx = new Float32Array(PN), pvy = new Float32Array(PN), pl = new Float32Array(PN), pi = 0;
    function spark(x, y, sp) {
      var a = Math.random() * PI * 2, v = sp * (0.3 + Math.random() * 0.7);
      px[pi] = x; py[pi] = y; pvx[pi] = Math.cos(a) * v; pvy[pi] = Math.sin(a) * v; pl[pi] = 1; pi = (pi + 1) % PN;
    }
    var rings = [], lastN = 0, pingT = 9;

    begin(64);
    main.alpha = 1;
    view.tSpan = view.span = Math.max(20, main.max * 1.06 + 2) * 1.15; view.tStep = view.step = (main.n + 1) * 1.15;

    return {
      frame: function (dt) {
        var i, w, k, pace = 0.5 + S.k.pace * 4.5;
        for (i = walks.length - 1; i >= 0; i--) {
          w = walks[i];
          w.alpha += ((w.fade ? 0 : 1) - w.alpha) * Math.min(1, dt * (w.fade ? 1.1 : 3));
          if (!w.fade) w.advance(dt * pace * (w.main ? 1 : 2.4));
          for (k = 0; k <= w.n; k++) if (w.glow[k] > 0.003) w.glow[k] *= Math.exp(-dt * 1.3);
          if (w.n >= (w.main ? NMAX : SIDE)) w.fade = true;
          if (w.fade && w.alpha < 0.012) walks.splice(i, 1);
        }
        /* 1 本描ききったら薄れて、別の数から描き直す */
        if (main.fade && main.alpha < 0.3) { cycle++; begin(10); }
        frameView(dt);

        /* 数直線と、これまでに踏んだ数 */
        map(-2, 0); var ax = out[0], ay = out[1]; map(view.span * 1.1, 0);
        g.line(ax, ay, out[0], out[1], 1.2, pal[4], 0.3);
        for (i = 0; i <= main.n; i += (SC < 2.4 ? 2 : 1)) { map(main.vals[i], 0); g.dot(out[0], out[1], 1.7, pal[4], 0.5 * main.alpha, 0.5); }
        for (i = 0; i < walks.length; i++) drawWalk(walks[i]);

        pingT += dt;
        if (main.n !== lastN) { lastN = main.n; if (pingT > 3 && !main.fade) { pingT = 0; S.ping(tip[0], tip[1], 0.28); } }
        if (Math.random() < dt * 24) spark(tip[0], tip[1], 46);
        for (i = 0; i < PN; i++) {
          if (pl[i] <= 0) continue;
          pl[i] -= dt * 1.1; px[i] += pvx[i] * dt; py[i] += pvy[i] * dt;
          g.dot(px[i], py[i], 1.7, pal[i % 2 ? 2 : 3], pl[i] * 0.8);
        }
        for (i = rings.length - 1; i >= 0; i--) {
          var r = rings[i]; r.t += dt;
          if (r.t > 1) { rings.splice(i, 1); continue; }
          var rr = 14 + r.t * 150, a = 0.3 * (1 - r.t) * (1 - r.t), lx = r.x + rr, ly = r.y;
          for (k = 1; k <= 40; k++) { var an = k / 40 * PI * 2, nx = r.x + Math.cos(an) * rr, ny = r.y + Math.sin(an) * rr; g.line(lx, ly, nx, ny, 2.2, pal[4], a, 0.6); lx = nx; ly = ny; }
          g.dot(r.x, r.y, 40, pal[4], 0.2 * (1 - r.t));
        }
      },
      uniforms: function () { return { uAxis: [VERT ? 1 : 0, Y0, tip[0], tip[1]] }; },
      down: function (p) {
        /* 押した位置の数から、もう一本の道を始める。多すぎたら古いものから薄れる */
        var v = Math.max(0, Math.round(((VERT ? p.y : p.x) - X0) / SC)), n = 0, first = null;
        for (var i = 0; i < walks.length; i++) if (!walks[i].main && !walks[i].fade) { n++; if (!first) first = walks[i]; }
        if (n >= 3 && first) first.fade = true;
        var w = new Walk(v, false, Math.max(1, Math.round(44 / SC)));
        w.alpha = 0.6; w.advance(1.6);
        walks.push(w);
        touchArcs(p.x, p.y, 46);
        rings.push({ x: p.x, y: p.y, t: 0 });
        for (i = 0; i < 12; i++) spark(p.x, p.y, 120);
      },
      drag: function (p) { touchArcs(p.x, p.y, 30); if (Math.random() < 0.4) spark(p.x, p.y, 60); },
      set: function (k) { if (k === 'reset') { for (var i = 0; i < walks.length; i++) walks[i].fade = true; cycle++; begin(24); view.x0 = null; } }
    };
  }
});
