/* MAGNETPENDULUM — 磁石の上で揺れる振り子。画面の 1 点 1 点が「そこから放した振り子」で、
   GPU の上で全部を同時に揺らし、いまいちばん近い磁石の色で塗る。止まると、どの磁石に着いたかの地図になる */
PULSE.piece('magnetpendulum', {
  pal: ['#05060a', '#0e1220', '#0b9296', '#d23262', '#eaa030', '#4b5bd6', '#6fb548', '#fff4e0'],
  look: { bloom: 0.6, thr: 0.8, grain: 0.04, vig: 0.42, trail: 0.965, emit: 0.4 },
  music: { mood: 'glass', touch: 'chime' },
  ink: true,
  ctl: [
    { k: 'drag', label: 'DRAG', v: 0.18 },
    { k: 'n', opts: ['THREE', 'FOUR', 'FIVE'] },
    { k: 'again', label: 'AGAIN', act: true }
  ],
  sims: [{
    /* 振り子の位置と速さ（xy, zw）。止まった点はもう動かさない */
    name: 's', scale: 0.5, max: 640, fmt: 'rgba32f', filter: 'nearest',
    frag: `
uniform float uInit;
uniform vec2 uMag[5];
uniform float uN;
uniform float uDrag;
uniform vec2 uWave;   // 放し直す輪: 前の半径, 今の半径
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 w0 = p * 1.7;
  float r = length(w0);
  if (uInit > .5 || (r >= uWave.x && r < uWave.y)) return vec4(w0, 0., 0.);
  vec4 s = texture(uSelf, uv);
  if (texture(u_m, uv).r > -.5) return s;
  vec2 x = s.xy, v = s.zw;
  for (int k = 0; k < 3; k++) {
    vec2 a = -.5 * x - uDrag * v;
    for (int i = 0; i < 5; i++) {
      if (float(i) >= uN) break;
      vec2 d = uMag[i] - x;
      float r2 = dot(d, d) + .0729;
      a += d / (r2 * sqrt(r2));
    }
    v += a * .045; x += v * .045;
  }
  return vec4(x, v);
}`
  }, {
    /* r=着いた磁石（-1 はまだ揺れている）, g=着くまでにかかった長さ 0..1 */
    name: 'm', scale: 0.5, max: 640, filter: 'nearest',
    frag: `
uniform float uInit;
uniform vec2 uMag[5];
uniform float uN;
uniform vec2 uWave;
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float r = length(p * 1.7);
  if (uInit > .5 || (r >= uWave.x && r < uWave.y)) return vec4(-1., 0., 0., 1.);
  vec4 m = texture(uSelf, uv);
  if (m.r > -.5) return m;
  vec4 s = texture(u_s, uv);
  float t = m.g + 3. / 1400., lab = -1., best = 1e9;
  bool slow = dot(s.zw, s.zw) < .04;
  for (int i = 0; i < 5; i++) {
    if (float(i) >= uN) break;
    vec2 d = uMag[i] - s.xy;
    float dd = dot(d, d);
    if (slow && dd < .02) lab = float(i);
    if (t >= 1. && dd < best) { best = dd; lab = float(i); }
  }
  return vec4(lab, t, 0., 1.);
}`
  }],
  frag: `
uniform vec2 uMag[5];
uniform float uN;
uniform vec2 uHl;     // 押さえている所から着く磁石, その強さ
/* 1 点ぶんの色。lab に着いた磁石を返す */
vec3 cell(vec2 tc, vec2 ts, out float lab) {
  vec2 u = (tc + .5) / ts;
  vec4 m = texture(u_m, u);
  lab = m.r;
  if (m.r > -.5) {
    vec3 col = uPal[2 + int(m.r + .5)];
    /* 着くまで長くかかった所ほど暗く、年輪のような縞も入る */
    float sh = mix(1., .26, smoothstep(.02, .45, m.g)) * (.88 + .12 * cos(m.g * 48.));
    float hit = 1. - step(.5, abs(m.r - uHl.x));
    return col * sh * mix(1., mix(.42, 1.7, hit), uHl.y) + uPal[7] * hit * uHl.y * .05;
  }
  vec4 s = texture(u_s, u);
  int ni = 0; float best = 1e9;
  for (int i = 0; i < 5; i++) {
    if (float(i) >= uN) break;
    vec2 d = uMag[i] - s.xy; float dd = dot(d, d);
    if (dd < best) { best = dd; ni = i; }
  }
  float sp = length(s.zw);
  vec3 col = uPal[2 + ni] * (.3 + .55 * sat(sp * .55));
  return mix(col, uPal[7], sat(sp * .3 - .12) * .55) * (1. - .35 * uHl.y);
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 ts = vec2(textureSize(u_m, 0));
  vec2 g = uv * ts - .5, i0 = floor(g), f = fract(g);
  float a, b, c2, d;
  vec3 c = mix(mix(cell(i0, ts, a), cell(i0 + vec2(1., 0.), ts, b), f.x),
               mix(cell(i0 + vec2(0., 1.), ts, c2), cell(i0 + vec2(1., 1.), ts, d), f.x), f.y);
  /* 行き先の違う点が隣り合う所は、少し沈める */
  float ed = sat(abs(a - b) + abs(a - c2) + abs(a - d));
  c *= 1. - .22 * ed;
  /* ガラスのむらと、磁石のまわりの明かり */
  c *= .78 + .3 * fbm2(p * 2.6 + 3.);
  vec2 w = p * 1.7;
  for (int i = 0; i < 5; i++) {
    if (float(i) >= uN) break;
    vec2 q = w - uMag[i];
    c += uPal[2 + i] * exp(-dot(q, q) * 9.) * .35;
  }
  /* 外へ行くほど暗くして、磁石のまわりを主役にする */
  c *= .86 * mix(1., .34, smoothstep(.9, 3.2, length(w)));
  vec2 t = xy - uPtr.xy;
  c += uPal[7] * exp(-dot(t, t) / 7000.) * uPtr.w * .12;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var c = S.c, g = S.g, W = S.W, H = S.H;
    var SC = Math.min(W, H) / 3.4, MAXR = Math.hypot(W, H) / 2 / SC + 0.1;
    var K = 0.5, HH2 = 0.0729, drag = 0.16;
    var nMag = 3, spin = S.rand(0, 6.28), rad = 1;
    var mx = new Float32Array(5), my = new Float32Array(5), dx = new Float32Array(5), dy = new Float32Array(5), magU = new Float32Array(10);
    function place(snap) {
      for (var i = 0; i < 5; i++) {
        var a = spin + i / nMag * 6.2832 - 1.5708;
        mx[i] = Math.cos(a) * rad; my[i] = Math.sin(a) * rad;
        if (snap || i >= nMag) { dx[i] = mx[i]; dy[i] = my[i]; }
        magU[i * 2] = mx[i]; magU[i * 2 + 1] = my[i];
      }
    }
    function readCtl() { drag = 0.1 + S.k.drag * 0.32; nMag = 3 + Math.round(S.k.n); }
    readCtl(); place(true);

    var A = [0, 0];
    function accel(x, y, vx, vy) {
      var ax = -K * x - drag * vx, ay = -K * y - drag * vy;
      for (var i = 0; i < nMag; i++) {
        var ex = mx[i] - x, ey = my[i] - y, r2 = ex * ex + ey * ey + HH2, f = 1 / (r2 * Math.sqrt(r2));
        ax += ex * f; ay += ey * f;
      }
      A[0] = ax; A[1] = ay;
    }
    /* 放した先でどの磁石に着くか（道筋も残す） */
    var path = new Float32Array(1400), pathN = 0;
    function settle(x, y) {
      var vx = 0, vy = 0, h = 0.045, i;
      pathN = 0;
      for (var s = 0; s < 1400; s++) {
        accel(x, y, vx, vy);
        vx += A[0] * h; vy += A[1] * h; x += vx * h; y += vy * h;
        if ((s & 1) === 0 && pathN < 700) { path[pathN * 2] = x; path[pathN * 2 + 1] = y; pathN++; }
        if ((s & 7) === 0 && vx * vx + vy * vy < 0.04) {
          for (i = 0; i < nMag; i++) if ((mx[i] - x) * (mx[i] - x) + (my[i] - y) * (my[i] - y) < 0.02) return i;
        }
      }
      var best = 0, bd = 1e9;
      for (i = 0; i < nMag; i++) { var d = (mx[i] - x) * (mx[i] - x) + (my[i] - y) * (my[i] - y); if (d < bd) { bd = d; best = i; } }
      return best;
    }
    function sx(x) { return W / 2 + x * SC; }
    function sy(y) { return H / 2 + y * SC; }

    /* 放し直す輪。中心から外へ広がり、通った所の振り子がその場所から揺れ直す */
    var waveR = 1e9, prevR = 1e9, turnT = 9, pend = -1;
    function wave(turn) {
      if (turn) {
        spin += S.rand(0.4, 1.2) * (Math.random() < 0.5 ? -1 : 1);
        rad = S.rand(0.85, 1.2);
        place(false);
      }
      waveR = 0; prevR = 0; turnT = 22;
      S.ping(W / 2, H / 2, 0.35);
    }

    var bobs = [], held = null, hl = -1, hlA = 0, autoT = 0.4, pulse = new Float32Array(5);
    function addBob(x, y, mine) {
      if (bobs.length > 6) bobs.shift();
      var b = { x: x, y: y, vx: 0, vy: 0, px: NaN, py: NaN, mine: mine, hold: false, done: -1, life: 1 };
      bobs.push(b);
      return b;
    }

    return {
      frame: function (dt) {
        var i, k, b;
        /* 輪を進める */
        prevR = waveR;
        if (waveR < MAXR) waveR += dt * 0.8; else { waveR = prevR = 1e9; }
        if (pend > 0) { pend -= dt; if (pend <= 0) wave(false); }
        if (waveR > 1e8 && !held) { turnT -= dt; if (turnT <= 0) wave(true); }

        /* 磁石の絵は、新しい場所へなめらかに寄せる */
        var e = Math.min(1, dt * 3.5);
        for (i = 0; i < nMag; i++) { dx[i] += (mx[i] - dx[i]) * e; dy[i] += (my[i] - dy[i]) * e; pulse[i] = Math.max(0, pulse[i] - dt * 0.8); }

        autoT -= dt;
        if (autoT <= 0) {
          var free = 0;
          for (i = 0; i < bobs.length; i++) if (!bobs[i].mine) free++;
          if (free < 3) { var an = S.rand(0, 6.28), rr = S.rand(0.9, 1.8); addBob(Math.cos(an) * rr * Math.min(1.6, W / H), Math.sin(an) * rr * Math.min(1.3, H / W * 1.2), false); }
          autoT = S.rand(3, 5.5);
        }

        hlA = held ? Math.min(1, hlA + dt * 9) : Math.max(0, hlA - dt * 0.9);
        var R = Math.max(11, SC * 0.085);

        /* 押さえている所から放したときの道筋 */
        if (held && pathN > 1) {
          c.lineCap = 'round'; c.lineJoin = 'round';
          c.strokeStyle = S.col(0, 0.35); c.lineWidth = 4.5;
          c.beginPath(); c.moveTo(sx(held.x), sy(held.y));
          for (k = 0; k < pathN; k++) c.lineTo(sx(path[k * 2]), sy(path[k * 2 + 1]));
          c.stroke();
          c.strokeStyle = S.col(7, 0.95); c.lineWidth = 1.6; c.stroke();
        }

        /* 磁石: 影 → 黒い台 → 色の輪 → 芯 */
        for (i = 0; i < nMag; i++) {
          var X = sx(dx[i]), Y = sy(dy[i]);
          c.fillStyle = 'rgba(0,0,0,0.42)';
          c.beginPath(); c.arc(X + R * 0.28, Y + R * 0.36, R * 1.12, 0, 6.283); c.fill();
          var mg = c.createRadialGradient(X - R * 0.35, Y - R * 0.4, R * 0.1, X, Y, R);
          mg.addColorStop(0, 'rgb(70,72,84)'); mg.addColorStop(0.6, 'rgb(22,23,30)'); mg.addColorStop(1, 'rgb(6,6,10)');
          c.fillStyle = mg; c.beginPath(); c.arc(X, Y, R, 0, 6.283); c.fill();
          c.strokeStyle = S.mixc(2 + i, 7, 0.25 + 0.5 * Math.max(pulse[i], hl === i ? hlA : 0)); c.lineWidth = Math.max(2, R * 0.2);
          c.beginPath(); c.arc(X, Y, R * 0.86, 0, 6.283); c.stroke();
          c.fillStyle = S.mixc(2 + i, 7, 0.55);
          c.beginPath(); c.arc(X, Y, R * 0.3, 0, 6.283); c.fill();
          if (pulse[i] > 0) g.dot(X, Y, R * (2 + (1 - pulse[i]) * 5), S.pal[2 + i], 0.03 * pulse[i]);
          if (hl === i && hlA > 0.01) g.dot(X, Y, R * 3.2, S.pal[7], 0.012 * hlA);
        }

        /* おもり */
        var h = dt * 3.2 / 6;
        for (k = bobs.length - 1; k >= 0; k--) {
          b = bobs[k];
          if (!b.hold) {
            for (var s = 0; s < 6; s++) { accel(b.x, b.y, b.vx, b.vy); b.vx += A[0] * h; b.vy += A[1] * h; b.x += b.vx * h; b.y += b.vy * h; }
            if (b.done < 0 && b.vx * b.vx + b.vy * b.vy < 0.002) {
              for (i = 0; i < nMag; i++) {
                if ((mx[i] - b.x) * (mx[i] - b.x) + (my[i] - b.y) * (my[i] - b.y) < 0.03) { b.done = 0; pulse[i] = 1; S.ping(sx(b.x), sy(b.y), b.mine ? 0.5 : 0.25); break; }
              }
            }
            if (b.done >= 0) { b.done += dt; b.life = Math.max(0, 1 - b.done / 2.5); }
          }
          if (b.life <= 0) { bobs.splice(k, 1); continue; }
          var bx = sx(b.x), by = sy(b.y);
          if (b.px === b.px && !b.hold && Math.abs(bx - b.px) + Math.abs(by - b.py) > 0.3) {
            g.seg(b.px, b.py, bx, by, R * 0.42, S.pal[7], 0.16 * b.life);
            g.seg(b.px, b.py, bx, by, R * 1.8, S.pal[7], 0.012 * b.life, 1);
          }
          b.px = bx; b.py = by;
          /* 影と玉 */
          c.fillStyle = 'rgba(0,0,0,' + 0.4 * b.life + ')';
          c.beginPath(); c.arc(bx + R * 0.3, by + R * 0.4, R * 0.62, 0, 6.283); c.fill();
          var bg = c.createRadialGradient(bx - R * 0.2, by - R * 0.22, R * 0.05, bx, by, R * 0.6);
          bg.addColorStop(0, S.col(7, b.life)); bg.addColorStop(1, S.mixc(7, 0, 0.45, b.life));
          c.fillStyle = bg; c.beginPath(); c.arc(bx, by, R * (b.hold ? 0.72 : 0.58), 0, 6.283); c.fill();
        }
      },
      uniforms: function () {
        return { uMag: magU, uN: nMag, uDrag: drag, uWave: [prevR, waveR], uHl: [hl, hlA] };
      },
      down: function (p) {
        if (held) return;
        var x = (p.x - W / 2) / SC, y = (p.y - H / 2) / SC;
        held = addBob(x, y, true); held.hold = true; held.id = p.id;
        hl = settle(x, y);
      },
      drag: function (p) {
        if (!held || held.id !== p.id) return;
        held.x = (p.x - W / 2) / SC; held.y = (p.y - H / 2) / SC;
        hl = settle(held.x, held.y);
      },
      up: function (p) {
        if (!held || held.id !== p.id) return;
        held.hold = false; held.px = NaN; held = null;
      },
      set: function (k) {
        if (k === 'again') { wave(true); return; }
        var n0 = nMag;
        readCtl();
        if (nMag !== n0) { place(true); wave(false); }
        else pend = 0.3;   /* スライダーを動かし終えてから放し直す */
      }
    };
  }
});
