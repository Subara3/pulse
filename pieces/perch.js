/* PERCH — 満月の町の電線に並ぶ小鳥。空と月と家並みはシェーダー、電線と鳥は 2D キャンバスで描く */
PULSE.piece('perch', {
  pal: ['#04040c', '#161b47', '#4a5596', '#ffe9a8', '#ff9a3c', '#e6edf9', '#5d6b98'],
  look: { bloom: 0.8, thr: 0.78, grain: 0.035, vig: 0.38 },
  music: { mood: 'night', touch: 'pluck' },
  ink: true,
  ctl: [
    { k: 'birds', label: 'BIRDS', v: 0.5 },
    { k: 'wind', label: 'WIND', v: 0.45 }
  ],
  frag: `
uniform vec3 uMoon;   // x, y, 半径（CSS px）
/* 家並み。x=窓の灯り, y=家の影 */
vec2 town(vec2 xy, float bw, float base, float seed) {
  float id = floor(xy.x / bw), fx = fract(xy.x / bw), y = uRes.y - xy.y;
  float r = h11(id * 1.31 + seed), r2 = h11(id * 2.77 + seed + 5.);
  float hh = base * (.5 + .8 * r);
  float top = hh + (r2 > .3 ? (.5 - abs(fx - .5)) * bw * (.35 + .5 * r2) : 0.);
  float m = max(step(y, top) * step(.05, fx) * step(fx, .95), step(y, base * .42));
  vec2 wq = vec2(fx * 3.2, y / (base * .3)), wf = fract(wq);
  float lit = step(.66, h21(floor(wq) + id * 7.3 + seed)) * step(y, hh - base * .06) * step(base * .12, y)
            * step(.24, wf.x) * step(wf.x, .76) * step(.28, wf.y) * step(wf.y, .78);
  return vec2(lit * m, m);
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float md = length(xy - uMoon.xy) / uMoon.z;
  vec3 c = mix(uPal[0], uPal[1], smoothstep(-.1, .75, uv.y));
  c = mix(c, uPal[2], smoothstep(.45, 1.05, uv.y) * .55);
  /* 星 */
  vec2 sg = floor(xy / 52.), sf = fract(xy / 52.) - .5;
  float st = smoothstep(.045, 0., length(sf - (h22(sg) - .5) * .8)) * step(.6, h21(sg + 7.)) * smoothstep(1.6, 2.6, md);
  c += uPal[5] * st * (.45 + .4 * sin(uT * 1.1 + h21(sg) * 40.)) * smoothstep(.85, .3, uv.y);
  /* 月と、まわりのかさ */
  c += uPal[3] * (.5 * exp(-md * 1.5) + .1 * exp(-md * .45)) + uPal[2] * .35 * exp(-md * .8);
  vec2 mq = (xy - uMoon.xy) / uMoon.z;
  float sea = fbm2(mq * 1.7 + 4.) * .6 + fbm2(mq * 4.5 + 9.) * .4;
  vec3 mc = uPal[3] * (1.05 - .42 * smoothstep(.42, .68, sea)) * (1. - .22 * md * md);
  c = mix(c, mc, smoothstep(1.006, .992, md));
  /* 薄い雲が横へ流れ、月のそばでは銀色にふちどられる */
  float cl = fbm2(vec2(p.x * 1.1 + uT * .014, p.y * 3.8 + 2.));
  float cm = smoothstep(.5, .82, cl) * smoothstep(.95, .35, uv.y);
  vec3 cc = uPal[1] * .7 + uPal[5] * (.55 * exp(-md * 1.1) + .05) * smoothstep(.5, .7, cl) + uPal[3] * .25 * exp(-md * 1.4);
  c = mix(c, cc, cm * .72);
  /* 遠い丘、奥の家並み、手前の家並み */
  float hill = uRes.y * (.2 + .07 * fbm2(vec2(uv.x * 2.3 + 5., 1.)));
  c = mix(c, mix(uPal[1], uPal[2], .3) * .5, step(uRes.y - xy.y, hill));
  float u = min(uRes.x, uRes.y) / 720.;
  vec2 t1 = town(xy - vec2(0., uRes.y * .055), 44. * u, uRes.y * .1, 3.);
  c = mix(c, uPal[1] * .34, t1.y);
  c += uPal[4] * t1.x * .7;
  vec2 t2 = town(xy + vec2(31., 0.), 80. * u, uRes.y * .095, 17.);
  c = mix(c, uPal[0] * .8, t2.y);
  c += mix(uPal[4], uPal[3], .25) * t2.x * 1.5;
  float dd = dot(xy - uPtr.xy, xy - uPtr.xy);
  c += uPal[5] * exp(-dd / 9000.) * uPtr.w * .09;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var c = S.c, W = S.W, H = S.H, TAU = 6.2832, i, j;
    var U = Math.max(0.75, Math.min(1.3, Math.min(W, H) / 720)), B = 10 * U, wide = W > H;
    var moon = new Float32Array(wide ? [W * 0.68, H * 0.36, Math.min(W, H) * 0.27] : [W * 0.6, H * 0.27, W * 0.34]);
    /* 電柱と電線。電線は横に刻んだ弦で、電柱の位置で止まり、鳥の重みと羽ばたきで揺れる */
    var poles = wide ? [W * 0.12, W * 0.9] : [W * 0.22], span = wide ? W * 0.78 : W * 1.15;
    var PX = [poles[0] - span].concat(poles, [poles[poles.length - 1] + span]);
    var FR = [0.15, 0.235, 0.32, 0.44, 0.525, 0.64], NW = FR.length, M = 56, X0 = -30, DX = (W + 60) / (M - 1);
    var wires = [], birds = [], groups = [], byPtr = {}, T = 0, nextAuto = 2.5;
    function attach(i, x) { return H * FR[i] + (x - W * 0.5) * (H * 0.42 - H * FR[i]) / (W * 2.6); }
    for (i = 0; i < NW; i++) {
      var w = { u: new Float32Array(M), v: new Float32Array(M), y0: new Float32Array(M), ld: new Float32Array(M), pin: new Uint8Array(M), ph: S.rand(0, TAU), sag: S.rand(13, 22) * U * span / 900 };
      for (j = 0; j < M; j++) {
        var x = X0 + j * DX, k = 0;
        while (k < PX.length - 2 && x > PX[k + 1]) k++;
        var t = (x - PX[k]) / (PX[k + 1] - PX[k]);
        w.y0[j] = attach(i, x) + w.sag * 4 * t * (1 - t);
      }
      for (j = 0; j < poles.length; j++) w.pin[Math.round((poles[j] - X0) / DX)] = 1;
      wires.push(w);
    }
    function wireY(wi, x) {
      var w = wires[wi], f = Math.max(0, Math.min(M - 1.001, (x - X0) / DX)), n = f | 0; f -= n;
      return (w.y0[n] + w.u[n]) * (1 - f) + (w.y0[n + 1] + w.u[n + 1]) * f;
    }
    function kick(wi, x, pw) {
      var w = wires[wi], n = Math.round((x - X0) / DX);
      for (var d = -2; d <= 2; d++) if (n + d > 0 && n + d < M - 1) w.v[n + d] += pw * (1 - Math.abs(d) / 3);
    }
    function stepWires(dt, damp) {
      var h = dt / 3, gust = 0.3 + S.k.wind * 1.6, s, wi, n;
      for (wi = 0; wi < NW; wi++) wires[wi].ld.fill(0);
      for (n = 0; n < birds.length; n++) if (birds[n].st === 0) wires[birds[n].w].ld[Math.max(1, Math.min(M - 2, Math.round((birds[n].x - X0) / DX)))] += 40;
      for (s = 0; s < 3; s++) for (wi = 0; wi < NW; wi++) {
        var w = wires[wi], u = w.u, v = w.v, f = (Math.sin(T * 0.9 + w.ph) * 14 + Math.sin(T * 0.37 + w.ph * 2) * 10) * gust;
        for (n = 1; n < M - 1; n++) {
          if (w.pin[n]) { u[n] = v[n] = 0; continue; }
          v[n] += (1800 * (u[n - 1] + u[n + 1] - 2 * u[n]) + w.ld[n] + f - damp * v[n]) * h;
        }
        for (n = 1; n < M - 1; n++) u[n] = Math.max(-30 * U, Math.min(30 * U, u[n] + v[n] * h));
      }
    }

    /* ---- 鳥。st: 0=とまっている 1=群れで飛ぶ 2=降りる先へ向かう */
    function newBird() {
      return { st: 0, w: 0, x: 0, y: 0, gx: 0, vx: 0, vy: 0, f: Math.random() < 0.5 ? -1 : 1, lk: 1, lkT: S.rand(1, 6), g: null, tw: 0, tx: 0,
        leave: -1, lg: null, ph: S.rand(0, TAU), flap: S.rand(15, 19), gap: S.rand(2.3, 3.3) * B, ox: S.rand(-1, 1), oy: S.rand(-1, 1), hop: 0 };
    }
    function target() { return Math.round((40 + S.k.birds * 130) * Math.max(0.5, Math.min(1.3, W * H / 921600))); }
    /* 空いている場所を探す。とまっている鳥と、そこへ降りる途中の鳥の両方から離れたところ */
    function freeSpot(nx, ny, spread) {
      var best = null, bs = -1e9;
      for (var n = 0; n < 12; n++) {
        var wi = (Math.random() * NW) | 0, x = Math.max(14, Math.min(W - 14, nx == null ? S.rand(14, W - 14) : nx + S.rand(-spread, spread))), md = 999;
        for (var i = 0; i < birds.length; i++) {
          var b = birds[i];
          if (b.st === 0 && b.w === wi) md = Math.min(md, Math.abs(b.x - x));
          else if (b.st === 2 && b.tw === wi) md = Math.min(md, Math.abs(b.tx - x));
        }
        for (i = 0; i < poles.length; i++) md = Math.min(md, Math.abs(poles[i] - x) * 2);
        var sc = Math.min(md, 4 * B) - (ny == null ? 0 : Math.abs(wires[wi].y0[(M / 2) | 0] - ny) * 0.03);
        if (sc > bs) { bs = sc; best = { w: wi, x: x }; }
      }
      return best;
    }
    function makeGroup(x, y, life) {
      var g = { cx: x, cy: y, hx: x, hy: y, ang: S.rand(0, TAU), life: life, dir: Math.random() < 0.5 ? -1 : 1, follow: false, rad: S.rand(70, 130) * U, lx: null, ly: null };
      groups.push(g);
      return g;
    }
    function takeoff(b, g, ax, ay) {
      b.y = wireY(b.w, b.x) - B * 0.9;
      kick(b.w, b.x, 70);
      b.st = 1; b.g = g; b.leave = -1;
      var dx = b.x - ax, dy = b.y - ay, d = Math.hypot(dx, dy) || 1;
      b.vx = dx / d * 110 + S.rand(-50, 50); b.vy = -150 - Math.random() * 90 + Math.min(0, dy / d * 60);
    }
    function sendLand(b, nx, ny, spread) {
      var s = freeSpot(nx, ny, spread);
      b.st = 2; b.tw = s.w; b.tx = s.x; b.g = null; b.leave = -1;
    }
    /* 同じ電線の鳥どうしは間をあける */
    function spacing(rate) {
      for (var i = 0; i < birds.length; i++) {
        var a = birds[i];
        if (a.st !== 0) continue;
        for (var j = i + 1; j < birds.length; j++) {
          var b = birds[j];
          if (b.st !== 0 || b.w !== a.w) continue;
          var d = b.gx - a.gx, need = (a.gap + b.gap) * 0.5;
          if (d > -need && d < need) { var m = (need - Math.abs(d)) * rate * (d < 0 ? -1 : 1); a.gx -= m; b.gx += m; }
        }
        a.gx = Math.max(10, Math.min(W - 10, a.gx));
      }
    }
    /* はじめは何か所かにまとまってとまり、空にも一群れいる */
    var spots = [], n0 = target();
    for (i = 0; i < 7; i++) spots.push([S.rand(0, W), (Math.random() * NW) | 0]);
    for (i = 0; i < n0; i++) {
      var b = newBird(), sp = spots[i % 7];
      b.w = Math.random() < 0.7 ? sp[1] : (Math.random() * NW) | 0;
      b.x = b.gx = Math.max(10, Math.min(W - 10, sp[0] + S.rand(-1, 1) * S.rand(20, 260)));
      birds.push(b);
    }
    for (i = 0; i < 60; i++) spacing(0.5);
    var g0 = makeGroup(moon[0] - moon[2] * 0.6, moon[1] + moon[2] * 0.2, S.rand(5, 8));
    for (i = 0; i < n0; i++) {
      b = birds[i]; b.x = b.gx;
      if (i % 5 === 0) {
        var a0 = S.rand(0, TAU), r0 = S.rand(20, 120) * U;
        b.st = 1; b.g = g0; b.x = g0.cx + Math.cos(a0) * r0; b.y = g0.cy + Math.sin(a0) * r0 * 0.6;
        b.vx = -Math.sin(a0) * 160 * g0.dir; b.vy = Math.cos(a0) * 90 * g0.dir;
      }
    }
    for (i = 0; i < 150; i++) stepWires(0.016, 9);

    /* 1 羽が飛び立つと、近くの鳥が順に続く */
    function cascade(src, g, rad, x, y) {
      for (var i = 0; i < birds.length; i++) {
        var b = birds[i];
        if (b.st !== 0 || b.leave >= 0) continue;
        var d = Math.hypot(b.x - x, wireY(b.w, b.x) - y);
        if (d < rad) { b.leave = d * 0.0035 + Math.random() * 0.12; b.lg = g; b.lx = x; b.ly = y; }
      }
    }

    var cDark = S.mixc(0, 6, 0.22), cBody = S.col(6), cPale = S.mixc(5, 6, 0.12), cBeak = S.mixc(4, 3, 0.4), cWing = S.mixc(0, 6, 0.5);
    function ell(x, y, rx, ry, a) { c.beginPath(); c.ellipse(x, y, rx, ry, a, 0, TAU); c.fill(); }
    function sit(b, x, y) {
      var f = b.f, sq = 1 + 0.035 * Math.sin(T * 2.2 + b.ph), hy = y - B * 1.78 * sq - b.hop, hx = x + f * B * 0.22 + b.lk * B * 0.1;
      y -= b.hop;
      c.fillStyle = cDark;
      c.beginPath(); c.moveTo(x - f * B * 0.2, y - B * 0.5); c.lineTo(x - f * B * 1.05, y + B * 0.95); c.lineTo(x - f * B * 0.6, y + B * 1.02); c.lineTo(x + f * B * 0.15, y - B * 0.2); c.fill();
      c.fillStyle = cBody; ell(x, y - B * 0.85, B * 0.8, B * 0.93 * sq, -f * 0.28);
      c.fillStyle = cPale; ell(x + f * B * 0.24, y - B * 0.72, B * 0.5, B * 0.7 * sq, -f * 0.3);
      c.fillStyle = cDark; ell(hx, hy, B * 0.52, B * 0.5, 0);
      c.fillStyle = cPale; ell(hx + b.lk * B * 0.14, hy + B * 0.1, B * 0.27, B * 0.22, 0);
      c.fillStyle = cBeak;
      c.beginPath(); c.moveTo(hx + b.lk * B * 0.42, hy - B * 0.14); c.lineTo(hx + b.lk * B * 0.82, hy + B * 0.02); c.lineTo(hx + b.lk * B * 0.42, hy + B * 0.14); c.fill();
    }
    function fly(b) {
      var s = Math.sin(b.ph), a = Math.max(-0.9, Math.min(0.9, Math.atan2(b.vy, Math.abs(b.vx) + 30)));
      c.save(); c.translate(b.x, b.y); c.scale(b.vx < 0 ? -B : B, B); c.rotate(a);
      c.fillStyle = cDark;
      c.beginPath(); c.moveTo(-0.6, -0.1); c.lineTo(-1.75, -0.2); c.lineTo(-1.65, 0.24); c.lineTo(-0.5, 0.2); c.fill();
      c.fillStyle = cBody; ell(0, 0, 0.95, 0.52, 0);
      c.fillStyle = cPale; ell(0.12, 0.17, 0.7, 0.3, 0);
      c.fillStyle = cDark; ell(0.86, -0.12, 0.42, 0.4, 0);
      c.fillStyle = cPale; ell(0.95, -0.03, 0.2, 0.17, 0);
      c.fillStyle = cBeak; c.beginPath(); c.moveTo(1.2, -0.2); c.lineTo(1.56, -0.06); c.lineTo(1.2, 0.04); c.fill();
      c.fillStyle = cWing;
      c.beginPath(); c.moveTo(0.5, -0.12); c.quadraticCurveTo(0.15, -1.25 * s, -0.75, -1.85 * s); c.quadraticCurveTo(-0.55, -0.6 * s, -0.6, 0.02); c.fill();
      c.restore();
    }

    return {
      frame: function (dt) {
        var i, b, g, n;
        T += dt;
        /* 数の調整: 足りなければ画面の外から飛んでくる */
        n = target();
        if (birds.length < n && Math.random() < dt * 8) {
          b = newBird(); b.x = Math.random() < 0.5 ? -20 : W + 20; b.y = S.rand(0, H * 0.5); b.vx = b.x < 0 ? 150 : -150;
          birds.push(b); sendLand(b, null, null, 0);
        } else if (birds.length > n) birds.pop();
        /* ときどき 1 羽が飛び立ち、近くの鳥が続いて、月の前を回って別の電線へ降りる */
        if (T > nextAuto) {
          nextAuto = T + S.rand(3.5, 7);
          b = birds[(Math.random() * birds.length) | 0];
          if (b.st === 0 && groups.length < 4) {
            var by = wireY(b.w, b.x);
            g = makeGroup(b.x, by - 60 * U, S.rand(5, 8));
            g.hx = b.x + (moon[0] - b.x) * S.rand(0.3, 0.9); g.hy = Math.min(by - 40 * U, moon[1] + moon[2] * S.rand(-0.5, 0.6));
            cascade(b, g, S.rand(90, 230) * U, b.x, by);
            S.ping(b.x, by, 0.3);
          }
        }
        for (i = groups.length - 1; i >= 0; i--) {
          g = groups[i];
          g.life -= dt;
          g.ang += dt * 0.9 * g.dir;
          if (!g.follow) { g.cx += (g.hx + Math.cos(g.ang) * g.rad * 1.3 - g.cx) * Math.min(1, dt * 1.2); g.cy += (g.hy + Math.sin(g.ang) * g.rad * 0.6 - g.cy) * Math.min(1, dt * 1.2); }
          if (g.life <= 0 && !g.follow) {
            /* 降りる: 指を離した場所の近くか、どこか別の電線 */
            var lx = g.lx == null ? S.rand(0.1, 0.9) * W : g.lx, ly = g.lx == null ? H * S.rand(0.15, 0.6) : g.ly;
            for (n = 0; n < birds.length; n++) if (birds[n].g === g && birds[n].st === 1) sendLand(birds[n], lx, ly, (g.lx == null ? 240 : 150) * U);
            groups.splice(i, 1);
          }
        }
        for (i = 0; i < birds.length; i++) {
          b = birds[i];
          if (b.st === 0) {
            if (b.leave >= 0 && (b.leave -= dt) < 0) { if (groups.indexOf(b.lg) >= 0) takeoff(b, b.lg, b.lx, b.ly); else b.leave = -1; continue; }
            b.x += (b.gx - b.x) * Math.min(1, dt * 5);
            b.hop = Math.max(0, b.hop - dt * 30 * U);
            if ((b.lkT -= dt) < 0) {
              b.lkT = S.rand(0.8, 5);
              if (Math.random() < 0.6) b.lk = -b.lk;
              else if (Math.random() < 0.5) { b.f = -b.f; b.lk = b.f; b.hop = 4 * U; }
              else { b.gx += S.rand(-1, 1) * B * 2; b.hop = 4 * U; }
            }
          } else {
            var tx, ty, ax, ay, sp;
            if (b.st === 1) {
              g = b.g;
              tx = g.cx + b.ox * g.rad * (g.follow ? 0.7 : 1); ty = g.cy + b.oy * g.rad * 0.6 - (g.follow ? 26 * U : 0);
              ax = (tx - b.x) * 5 - b.vx * 1.6 + Math.sin(T * 1.7 + b.ph * 3) * 160; ay = (ty - b.y) * 5 - b.vy * 1.6 + Math.cos(T * 1.3 + b.ph * 2) * 120;
              b.ox += (-b.oy * 0.9 * g.dir - b.ox * 0.02) * dt; b.oy += (b.ox * 0.9 * g.dir - b.oy * 0.02) * dt;
              b.vx += ax * dt; b.vy += ay * dt;
              sp = Math.hypot(b.vx, b.vy); var mx = (g.follow ? 620 : 330) * U;
              if (sp > mx) { b.vx *= mx / sp; b.vy *= mx / sp; }
            } else {
              /* 降りる先へ。近づくほどゆっくり */
              tx = b.tx; ty = wireY(b.tw, b.tx) - B * 0.3;
              var dx = tx - b.x, dy = ty - b.y, d = Math.hypot(dx, dy) || 1, want = Math.min(300 * U, d * 2.6 + 26);
              b.vx += (dx / d * want - b.vx) * Math.min(1, dt * 4.5); b.vy += (dy / d * want - b.vy - Math.min(60, d * 0.35)) * Math.min(1, dt * 4.5);
              if (d < 7 * U) {
                b.st = 0; b.w = b.tw; b.x = b.gx = b.tx; b.f = b.vx < 0 ? -1 : 1; b.lk = b.f; b.hop = 0;
                kick(b.w, b.x, 55);
                if (Math.random() < 0.08) S.ping(b.x, ty, 0.15);
                continue;
              }
            }
            b.x += b.vx * dt; b.y += b.vy * dt;
            b.ph += dt * b.flap * (b.st === 2 ? 1.25 : 1);
          }
        }
        spacing(Math.min(0.5, dt * 6));
        stepWires(dt, 1.6);

        /* 電柱 */
        for (i = 0; i < poles.length; i++) {
          var px = poles[i], pw = (i ? 7 : 10) * U, top = attach(0, px) - 26 * U;
          c.fillStyle = S.col(0, 0.96); c.fillRect(px - pw / 2, top, pw, H);
          c.fillStyle = S.col(2, 0.5); c.fillRect(px + pw / 2 - 1.5, top, 1.5, H);
          for (n = 0; n < NW; n++) {
            var ay2 = attach(n, px), arm = (n < 3 ? 30 : 18) * U * (i ? 0.75 : 1);
            c.fillStyle = S.col(0, 0.96); c.fillRect(px - arm, ay2 + 3 * U, arm * 2, 5 * U); c.fillRect(px - 3 * U, ay2 - 4 * U, 6 * U, 8 * U);
            c.fillStyle = S.col(2, 0.4); c.fillRect(px - arm, ay2 + 3 * U, arm * 2, 1.2);
          }
          c.fillStyle = S.col(0, 0.96); c.fillRect(px - pw * 1.6, attach(3, px) + 22 * U, pw * 1.5, 34 * U);
        }
        /* 電線: 暗い線の上に、月の光を受けた細い線 */
        c.lineJoin = 'round';
        for (n = 0; n < NW; n++) {
          var w = wires[n];
          c.beginPath(); c.moveTo(X0, w.y0[0] + w.u[0]);
          for (i = 1; i < M; i++) c.lineTo(X0 + i * DX, w.y0[i] + w.u[i]);
          c.strokeStyle = S.col(0, 0.9); c.lineWidth = 2.6 * U; c.stroke();
          c.strokeStyle = S.mixc(2, 5, 0.35, 0.6); c.lineWidth = 1; c.stroke();
        }
        for (i = 0; i < birds.length; i++) { b = birds[i]; if (b.st === 0) sit(b, b.x, wireY(b.w, b.x)); }
        for (i = 0; i < birds.length; i++) if (birds[i].st !== 0) fly(birds[i]);
      },
      uniforms: function () { return { uMoon: moon }; },
      down: function (p) {
        var g = makeGroup(p.x, p.y, 1e9), i, near = [];
        g.follow = true; g.rad = 60 * U; byPtr[p.id] = g;
        cascade(null, g, 170 * U, p.x, p.y);
        /* 近くに鳥がいなければ、いちばん近い何羽かが飛んでくる */
        for (i = 0; i < birds.length; i++) if (birds[i].st === 0 && birds[i].leave < 0) near.push([Math.hypot(birds[i].x - p.x, wireY(birds[i].w, birds[i].x) - p.y), birds[i]]);
        near.sort(function (a, b) { return a[0] - b[0]; });
        for (i = 0; i < Math.min(7, near.length); i++) { near[i][1].leave = i * 0.05; near[i][1].lg = g; near[i][1].lx = p.x; near[i][1].ly = p.y + 80; }
        for (i = 0; i < NW; i++) if (Math.abs(wireY(i, p.x) - p.y) < 46 * U) kick(i, p.x, 200);
      },
      drag: function (p) {
        var g = byPtr[p.id], i;
        if (!g) return;
        g.cx = p.x; g.cy = p.y;
        /* 指の通り道にとまっていた鳥も加わり、指が横切った電線が跳ねる */
        cascade(null, g, 62 * U, p.x, p.y);
        for (i = 0; i < NW; i++) { var wy = wireY(i, p.x); if ((p.py - wy) * (p.y - wy) < 0) kick(i, p.x, Math.max(-260, Math.min(260, p.dy * 12))); }
      },
      up: function (p) {
        var g = byPtr[p.id];
        if (g) { g.follow = false; g.life = 0.5; g.hx = g.cx; g.hy = g.cy; g.lx = p.x; g.ly = p.y; delete byPtr[p.id]; }
      }
    };
  }
});
