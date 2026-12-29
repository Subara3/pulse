/* SMOKE — 線香の煙。火の先から一定の間隔で粒を放ち、放った順に結ぶと煙の筋になる。
   1 本の線香から奥行きの少しずつ違う筋を何本も出し、筋のあいだに薄い膜を張る。
   高いところほど強い渦の場で、そろって昇っていた筋が別々の道に分かれ、膜が折り重なる */
PULSE.piece('smoke', {
  pal: ['#050308', '#150c1d', '#8d7cc8', '#e9e1fb', '#ff4f17', '#ffae5e', '#5ff2b2'],
  look: { bloom: 0.85, thr: 0.62, grain: 0.035, vig: 0.42 },
  music: { mood: 'night', touch: 'soft' },
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.5 },
    { k: 'draft', label: 'DRAFT', v: 0.55 },
    { k: 'sticks', opts: ['FEW', 'MANY'] }
  ],
  frag: `
uniform vec4 uTip[9];   // 線香の先: x, y, 火の明るさ, 0
uniform float uFloor;
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 部屋にこもった薄い煙。ゆっくり昇る */
  float hz = fbm2(p * vec2(1.1, .8) + vec2(uT * .012, uT * .05)) * fbm2(p * 2.3 - vec2(uT * .02, -uT * .08));
  vec3 c = uPal[2] * hz * .045 * smoothstep(1.05, .2, uv.y);
  /* 灰の床 */
  float fl = smoothstep(uFloor - 1., uFloor + 2., xy.y);
  c += uPal[1] * .1 * fl * (.6 + .4 * n2(xy * .09));
  for (int i = 0; i < 9; i++) {
    vec4 t = uTip[i];
    if (t.z == 0.) continue;
    vec2 d = xy - t.xy;
    float r = length(d);
    /* 火と、そのまわりの明かり */
    c += uPal[4] * (5. * smoothstep(3.2, 1.2, r) + .5 * exp(-r / 9.)) * t.z;
    c += uPal[5] * (.05 * exp(-r / 60.) + .012 * exp(-r / 240.)) * t.z;
    /* 線香: 火に近いほど照らされる。火のすぐ下は灰 */
    if (d.y > 2.) {
      float ln = smoothstep(2.2, .9, abs(d.x)) * (1. - fl);
      c += (mix(uPal[5] * .3, uPal[1] * .35, sat(d.y / 70.)) + uPal[3] * .12 * smoothstep(16., 3., d.y)) * ln;
    }
    /* 床に落ちる明かり */
    c += uPal[5] * .035 * fl * exp(-abs(d.x) / 70.) * t.z;
  }
  return vec4(c, 0.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g;
    var FIL = 14, CAP = 240, LIFE = 16.5, TCAP = 190, TLIFE = 7, NW = 5;
    var SQ = Math.max(Math.sqrt(W * H), H * 0.85), U = Math.max(28, Math.min(70, H / 14)), Y0 = H * (H > W ? 0.9 : 0.87);
    var T = 0, lines = [], sticks = [], waves = [], vort = [], puffs = [], blobs = [];
    var tips = new Float32Array(36), col = [0, 0, 0];
    var P2 = S.pal[2], P3 = S.pal[3], P5 = S.pal[5], P6 = S.pal[6];

    function makeLine(sx, sy, k, n, touch) {
      var cap = touch ? TCAP : CAP, z = k / (n - 1) - 0.5, L = {
        x: new Float32Array(cap), y: new Float32Array(cap), a: new Float32Array(cap), cap: cap,
        head: 0, n: 0, sx: sx, sy: sy, off: z * (touch ? 30 : 6.5), acc: 0,
        emit: (touch ? TLIFE : LIFE) / cap, life: touch ? TLIFE : LIFE, touch: touch, on: true, id: -1,
        zp: new Float32Array(NW)
      };
      /* 奥行きの違う筋は、渦の場を少しずれた位相で受ける。だから膜が折り重なって見える */
      for (var i = 0; i < NW; i++) L.zp[i] = z * waves[i].zc;
      return L;
    }

    function build() {
      var many = S.k.sticks > 0.5;
      var n = many ? Math.max(5, Math.min(9, Math.round(W / 170))) : Math.max(3, Math.min(6, Math.round(W / 250)));
      sticks = []; lines = []; waves = [];
      /* 渦の場: 波長の違う波。上昇流と同じ速さで上へ運ばれる */
      for (var j = 0; j < NW; j++) {
        var lam = SQ * (0.13 + 0.3 * Math.pow(j / (NW - 1), 1.3)), ang = Math.random() * Math.PI, kk = 6.2832 / lam;
        waves.push({ p: Math.cos(ang) * kk, q: Math.sin(ang) * kk, w: (Math.random() - 0.5) * 0.6, ph: Math.random() * 6.28,
          amp: (0.6 + Math.random() * 0.4) * Math.pow(j / (NW - 1) * 0.8 + 0.2, 0.7) / kk, zc: S.rand(-1, 1) * (2.6 - j * 0.35) });
      }
      for (var i = 0; i < n; i++) {
        var x = W * (i + 0.5) / n + (Math.random() - 0.5) * W / n * 0.3, y = Y0 + (Math.random() - 0.5) * H * 0.05;
        sticks.push({ x: x, y: y, ph: Math.random() * 6.28 });
        for (var k = 0; k < FIL; k++) lines.push(makeLine(x, y, k, FIL, false));
      }
      vort.length = puffs.length = blobs.length = 0;
      /* 開いた瞬間から煙が上まで届いているように、先に時間を進めておく */
      for (var s = 0; s < LIFE / 0.11; s++) advance(0.11);
    }

    var vu = 0, vv = 0;
    function vel(x, y, zp) {
      var h = (Y0 - y) / H, u = 0, v = -U * (1 + 0.25 * Math.max(0, h));
      /* 渦の強さ: 線香の近くは 0、高いところほど強い */
      var e0 = 0.05, e1 = 0.5, A = 0, dA = 0, i, d2, f, dx, dy;
      if (h > e0) {
        var z = Math.min(1, (h - e0) / (e1 - e0));
        A = z * z * (3 - 2 * z);
        dA = h < e1 ? 6 * z * (1 - z) / (e1 - e0) : 0;
        var gg = U * 1.1 * (0.1 + S.k.draft * 1.45) * (0.7 + 0.3 * Math.sin(T * 0.045));
        var ys = y + U * T, sS = 0, cq = 0, cp = 0;
        for (i = 0; i < NW; i++) {
          var wv = waves[i], arg = wv.p * x + wv.q * ys + wv.w * T + wv.ph + zp[i];
          var sn = Math.sin(arg), cs = Math.cos(arg);
          sS += wv.amp * sn; cq += wv.amp * wv.q * cs; cp += wv.amp * wv.p * cs;
        }
        u += gg * (-dA / H * sS + A * cq) + U * 0.3 * Math.sin(T * 0.06 + 1.3) * A;
        v -= gg * A * cp;
      }
      for (i = 0; i < vort.length; i++) {
        var vo = vort[i]; dx = x - vo.x; dy = y - vo.y; d2 = dx * dx + dy * dy + 1;
        if (d2 > 48000) continue;
        f = vo.g * vo.k / (6.2832 * d2) * (1 - Math.exp(-d2 / 700));
        u -= dy * f; v += dx * f;
      }
      for (i = 0; i < puffs.length; i++) {
        var pf = puffs[i]; dx = x - pf.x; dy = y - pf.y; d2 = dx * dx + dy * dy;
        if (d2 > 48000) continue;
        f = pf.k * Math.exp(-d2 / 5500) / (Math.sqrt(d2) + 1);
        u += dx * f; v += dy * f;
      }
      for (i = 0; i < blobs.length; i++) {
        var b = blobs[i]; dx = x - b.x; dy = y - b.y; d2 = dx * dx + dy * dy;
        if (d2 > 26000) continue;
        f = b.k * Math.exp(-d2 / 2900);
        u += b.vx * f; v += b.vy * f;
      }
      vu = u; vv = v;
    }

    function advance(dt) {
      T += dt;
      var i, n, q;
      for (i = vort.length - 1; i >= 0; i--) {
        var vo = vort[i]; vo.t += dt; vo.y -= U * dt;
        q = 1 - vo.t / 3.5; if (q <= 0) { vort.splice(i, 1); continue; }
        vo.k = q * q;
      }
      for (i = puffs.length - 1; i >= 0; i--) {
        var pf = puffs[i]; pf.t += dt;
        q = 1 - pf.t / 0.6; if (q <= 0) { puffs.splice(i, 1); continue; }
        pf.k = 190 * q * q;
      }
      for (i = blobs.length - 1; i >= 0; i--) {
        var b = blobs[i]; b.t += dt; b.y -= U * dt * 0.5;
        q = 1 - b.t / 1.1; if (q <= 0) { blobs.splice(i, 1); continue; }
        b.k = q * q;
      }
      for (var l = lines.length - 1; l >= 0; l--) {
        var L = lines[l], X = L.x, Y = L.y, A = L.a, cap = L.cap, sp = L.off * (L.touch ? 0.9 : 1.1);
        if (L.on) {
          L.acc += dt;
          while (L.acc > L.emit) {
            L.acc -= L.emit;
            /* ほんのわずかな揺らぎ。これが高いところで別々の道になる */
            X[L.head] = L.sx + L.off * 0.22 + (Math.random() - 0.5) * 0.12; Y[L.head] = L.sy - 3; A[L.head] = L.acc;
            L.head = (L.head + 1) % cap; if (L.n < cap) L.n++;
          }
        }
        var live = 0;
        for (n = 0; n < L.n; n++) {
          var k = (L.head - 1 - n + cap) % cap;
          if (A[k] > L.life) break;
          vel(X[k], Y[k], L.zp);
          /* 煙は昇りながら横へ広がる */
          if (A[k] < 5) vu += sp;
          X[k] += vu * dt; Y[k] += vv * dt; A[k] += dt; live++;
        }
        L.n = live;
        if (!L.on && live === 0) lines.splice(l, 1);
      }
    }

    function shade(L, age) {
      var t = age / L.life, a = Math.min(1, age * 2.5) * (1 - t * t * t);
      if (L.touch) { col[0] = P6[0]; col[1] = P6[1]; col[2] = P6[2]; return a * 1.7; }
      /* 火のそばでは橙に照らされ、昇るにつれて白から薄紫へ冷めていく */
      var m = Math.min(1, age / 8), w = Math.exp(-age * 1.3);
      col[0] = P3[0] + (P2[0] - P3[0]) * m; col[1] = P3[1] + (P2[1] - P3[1]) * m; col[2] = P3[2] + (P2[2] - P3[2]) * m;
      col[0] += (P5[0] * 1.6 - col[0]) * w; col[1] += (P5[1] * 1.6 - col[1]) * w; col[2] += (P5[2] * 1.6 - col[2]) * w;
      return a;
    }

    function draw() {
      for (var l = 0; l < lines.length; l++) {
        var L = lines[l], N = lines[l + 1], cap = L.cap, n = L.n;
        if (n < 2) continue;
        /* となりの筋（同じ線香・同じ指から出た、ひとつ奥の筋）とのあいだに膜を張る */
        var veil = N && N.sx === L.sx && N.sy === L.sy && N.touch === L.touch && N.head === L.head ? Math.min(n, N.n) : 0;
        var k = (L.head - 1 + cap) % cap, px = L.x[k], py = L.y[k];
        for (var i = 1; i < n; i++) {
          k = (L.head - 1 - i + cap) % cap;
          var x = L.x[k], y = L.y[k], age = L.a[k];
          if (y < -40) break;
          var dx = x - px, dy = y - py, d = Math.sqrt(dx * dx + dy * dy);
          var a = shade(L, age);
          if (d < 70) {
            /* 引き伸ばされたところは薄くほどけ、古い煙は太くぼやけていく */
            var st = d < 11 ? 1 : 121 / (d * d), o = age > 5 ? (age - 5) * (age - 5) * 0.22 : 0, w = 1.7 + age * 0.15 + o;
            g.seg(px, py, x, y, w, col, 0.21 * a * st * 2.4 / (w + 0.7), 0.6);
            if (i < veil) {
              var ex = N.x[k] - x, ey = N.y[k] - y, e = Math.sqrt(ex * ex + ey * ey);
              if (e < 34 + o) g.seg(x, y, x + ex, y + ey, 2 * d + 4 + o * 2, col, 0.085 * a * Math.min(1, 9 / (e + 1)) * st * (d + 1) / (d + 2 + o), 1);
            }
          }
          px = x; py = y;
        }
      }
    }

    build();
    return {
      frame: function (dt) {
        advance(dt * (0.35 + S.k.speed * 1.3));
        tips.fill(0);
        for (var i = 0; i < sticks.length && i < 9; i++) {
          var s = sticks[i];
          tips.set([s.x, s.y, 0.75 + 0.25 * Math.sin(T * 0.9 + s.ph) * Math.sin(T * 2.3 + s.ph * 2), 0], i * 4);
        }
        draw();
        /* 指の先の小さな明かり */
        for (i = 0; i < S.ptr.length; i++) g.dot(S.ptr[i].x, S.ptr[i].y, 26, P6, 0.16);
      },
      uniforms: function () { return { uTip: tips, uFloor: H * 0.968 }; },
      down: function (p) {
        /* 指の下から押し広げる風と、上向きに巻き上がる渦の対。指の先からは翡翠色の煙 */
        puffs.push({ x: p.x, y: p.y, t: 0, k: 190 });
        vort.push({ x: p.x - 26, y: p.y, g: -22000, t: 0, k: 1 }, { x: p.x + 26, y: p.y, g: 22000, t: 0, k: 1 });
        var mine = 0, old = null;
        for (var i = 0; i < lines.length; i++) if (lines[i].touch && lines[i].on) { mine++; old = old || lines[i]; }
        if (mine >= 18) for (i = 0; i < lines.length; i++) if (lines[i].touch && lines[i].id === old.id) lines[i].on = false;
        for (var k = 0; k < 6; k++) { var L = makeLine(p.x, p.y, k, 6, true); L.id = p.id; lines.push(L); }
      },
      drag: function (p) {
        for (var i = 0; i < lines.length; i++) if (lines[i].touch && lines[i].on && lines[i].id === p.id) { lines[i].sx = p.x; lines[i].sy = p.y; }
        var v = Math.hypot(p.vx, p.vy), sc = v > 700 ? 700 / v : 1;
        if (Math.hypot(p.dx, p.dy) < 3) return;
        blobs.push({ x: p.x, y: p.y, vx: p.vx * sc, vy: p.vy * sc, t: 0, k: 1 });
        if (blobs.length > 28) blobs.shift();
      },
      up: function (p) { for (var i = 0; i < lines.length; i++) if (lines[i].touch && lines[i].id === p.id) lines[i].on = false; },
      set: function (k) { if (k === 'sticks') build(); }
    };
  }
});
