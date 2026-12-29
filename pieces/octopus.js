/* OCTOPUS — 石を探るタコ。海底は シェーダー、石は 2D、体は丸を少しずつずらして重ね、丸みのある肌にする */
PULSE.piece('octopus', {
  /*     0 地      1 深い緑   2 浅瀬     3 えんじ   4 赤       5 橙       6 吸盤     7 目 */
  pal: ['#020a0c', '#0c3b3f', '#3fb8a4', '#5e0c2c', '#dc3042', '#ff9560', '#ffe4d2', '#ffd23c'],
  look: { bloom: 0.55, thr: 0.84, grain: 0.035, vig: 0.44 },
  music: { mood: 'deep', touch: 'drop' },
  ink: true,
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.45 },
    { k: 'curl', label: 'CURL', v: 0.55 }
  ],
  frag: `
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 砂の海底: 波の跡と粒、水面からさす光の網 */
  float big = fbm2(p * .9 + 2.);
  float rip = sin((p.y + .35 * p.x + .28 * fbm2(p * 1.6 + 7.)) * 34.);
  float gr = n2(xy * .7), gr2 = h21(floor(xy / 1.6));
  vec3 c = mix(uPal[1] * .4, uPal[1] * 1.15, big) * (.82 + .16 * rip) * (.8 + .36 * gr);
  c += uPal[6] * .05 * step(.975, gr2) * big;
  vec2 q = p * 1.9 + .13 * vec2(sn2(p * 1.6 + uT * .11), sn2(p * 1.6 + 5. - uT * .1));
  float a = voro(q + vec2(uT * .05, uT * .03)).y, b = voro(q * 1.45 - vec2(uT * .04, -uT * .045) + 3.3).y;
  float net = pow(sat(1. - a * 2.3), 6.) * .75 + pow(sat(1. - b * 2.3), 6.) * .45;
  float beam = smoothstep(.3, .75, fbm2(p * .7 - uT * .02 + 9.));
  c += uPal[2] * net * (.07 + .22 * beam);
  c += uPal[2] * .035 * beam;
  float d = length(xy - uPtr.xy);
  c += (uPal[2] * (net + .16) * .8 + uPal[7] * .05) * uPtr.w * exp(-d * d / 15000.);
  return vec4(c, 1.);
}`,
  make: function (S) {
    var c = S.c, g = S.g, W = S.W, H = S.H, TAU = Math.PI * 2, rnd = S.rand, pal = S.pal, i, j, k;
    var G = Math.sqrt(W * H), AL = G * 0.47, AW = G * 0.034, HR = G * 0.062;
    function wrap(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }

    /* ---- 石。1 枚の絵にしておく */
    var stones = [], tries = 0, want = Math.min(26, Math.round(9 + W * H / 62000));
    while (stones.length < want && tries++ < 2500) {
      var r = G * (Math.random() < 0.4 ? rnd(0.036, 0.058) : rnd(0.016, 0.03)), sx = rnd(0, W), sy = rnd(0, H), ok = true;
      for (i = 0; i < stones.length && ok; i++) if (Math.hypot(stones[i].x - sx, stones[i].y - sy) < stones[i].r + r + G * 0.055) ok = false;
      if (ok) stones.push({ x: sx, y: sy, r: r, busy: 0 });
    }
    var bed = document.createElement('canvas'), bs = Math.min(2, window.devicePixelRatio || 1);
    bed.width = W * bs; bed.height = H * bs;
    (function () {
      var x = bed.getContext('2d'), i, q, gr; x.scale(bs, bs);
      function blob(s, p1, p2, sq, grow, dx, dy) {
        x.beginPath();
        for (var t = 0; t < 40; t++) { var a = t / 40 * TAU, m = (1 + 0.08 * Math.sin(2 * a + p1) + 0.05 * Math.sin(3 * a + p2) + 0.018 * Math.sin(9 * a + p1)) * s.r * grow; x.lineTo(s.x + dx + Math.cos(a) * m, s.y + dy + Math.sin(a) * m * sq); }
        x.closePath();
      }
      stones.forEach(function (s, n) {
        var p1 = rnd(0, 6), p2 = rnd(0, 6), sq = rnd(0.78, 0.98), warm = n % 3 === 0;
        x.save(); x.shadowColor = 'rgba(0,6,10,0.9)'; x.shadowBlur = s.r * 0.5 * bs; x.shadowOffsetX = s.r * 0.22 * bs; x.shadowOffsetY = s.r * 0.32 * bs;
        blob(s, p1, p2, sq, 1, 0, 0); x.fillStyle = S.mixc(1, 0, 0.4); x.fill(); x.restore();
        x.save(); x.clip();
        gr = x.createRadialGradient(s.x - s.r * 0.4, s.y - s.r * 0.5, s.r * 0.1, s.x, s.y, s.r * 1.15);
        gr.addColorStop(0, warm ? S.mixc(3, 6, 0.5) : S.mixc(1, 6, 0.5)); gr.addColorStop(0.5, warm ? S.mixc(3, 1, 0.45) : S.mixc(1, 6, 0.15)); gr.addColorStop(1, S.mixc(1, 0, 0.75));
        x.fillStyle = gr; x.fillRect(s.x - s.r * 1.3, s.y - s.r * 1.3, s.r * 2.6, s.r * 2.6);
        for (q = 0; q < 46; q++) { var a = rnd(0, TAU), d = Math.sqrt(Math.random()) * s.r * 1.1; x.fillStyle = q % 3 ? 'rgba(0,10,14,' + rnd(0.08, 0.3) + ')' : S.col(warm ? 5 : 2, rnd(0.08, 0.3)); x.beginPath(); x.arc(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d, s.r * rnd(0.015, 0.09), 0, TAU); x.fill(); }
        x.restore();
      });
      for (i = 0; i < W * H / 9000; i++) { x.fillStyle = S.mixc(1, i % 4 ? 0 : 6, i % 4 ? 0.5 : 0.4, 0.8); x.beginPath(); x.ellipse(rnd(0, W), rnd(0, H), rnd(1, 4), rnd(1, 3), rnd(0, 3), 0, TAU); x.fill(); }
    })();

    /* ---- 体と腕 */
    var body = { x: W * 0.5, y: H * 0.47, h: W > H ? -1.1 : -1.4, tx: W * 0.5, ty: H * 0.47, next: 7, hot: 0 };
    var NB = 34, NC = 34, NT = NB + NC, arms = [], order = [0, 7, 2, 5, 1, 6, 3, 4];
    for (i = 0; i < 8; i++) arms.push({ i: i, off: Math.PI + (i - 3.5) * 0.66, x: 0, y: 0, vx: 0, vy: 0, st: null, spin: rnd(0, TAU), dir: i < 4 ? 1 : -1, t: rnd(1, 6), ph: rnd(0, TAU), curl: rnd(0.4, 1), hot: 0, id: null, linger: 0,
      X: new Float32Array(NT), Y: new Float32Array(NT), R: new Float32Array(NT), NX: new Float32Array(NT), NY: new Float32Array(NT) });
    function rootA(a) { return body.h + a.off; }
    function choose(a, snap) {
      var best = null, bs = -1e9, ra = rootA(a);
      for (var k = 0; k < stones.length; k++) {
        var s = stones[k], dx = s.x - body.x, dy = s.y - body.y, d = Math.hypot(dx, dy), da = Math.abs(wrap(Math.atan2(dy, dx) - ra));
        if (d < HR * 2.2 || d > AL * 1.05 || da > 0.85 || s === a.st) continue;
        var sc = -da * 1.4 - s.busy * 2 + Math.random() * 1.1 + d / AL * 0.8; if (sc > bs) { bs = sc; best = s; }
      }
      if (a.st) a.st.busy--;
      a.st = best; if (best) best.busy++;
      a.fr = rnd(0.62, 0.95); a.fa = rnd(-0.3, 0.3); a.t = rnd(4, 9); a.spin = ra + Math.PI + rnd(-0.6, 0.6);
      if (snap) { var q = goal(a); a.x = q[0]; a.y = q[1]; }
    }
    var gp = [0, 0];
    function goal(a) {
      if (a.st) { gp[0] = a.st.x + Math.cos(a.spin) * a.st.r * 1.12; gp[1] = a.st.y + Math.sin(a.spin) * a.st.r * 1.12; }
      else { var ra = rootA(a) + a.fa + 0.2 * Math.sin(S.t * 0.4 + a.ph); gp[0] = body.x + Math.cos(ra) * AL * a.fr; gp[1] = body.y + Math.sin(ra) * AL * a.fr; }
      return gp;
    }
    arms.forEach(function (a) { choose(a, true); });
    var press = {}, spots = [], motes = [];
    for (i = 0; i < 110; i++) spots.push({ v: rnd(0.05, 1), o: rnd(-0.85, 0.85), r: rnd(0.035, 0.12), ph: rnd(0, TAU), k: Math.random() < 0.55 ? 3 : 5 });
    for (i = 0; i < 60; i++) motes.push({ x: rnd(0, W), y: rnd(0, H), z: rnd(0.3, 1), ph: rnd(0, TAU) });

    function shapeArm(a) {
      var ra = rootA(a), x0 = body.x + Math.cos(ra) * HR * 0.62, y0 = body.y + Math.sin(ra) * HR * 0.62;
      var dx = a.x - x0, dy = a.y - y0, d = Math.hypot(dx, dy) || 1, slack = Math.max(0, AL * 0.62 - d) / AL;
      var ta = a.st || a.id !== null ? a.spin + a.dir * Math.PI / 2 : Math.atan2(dy, dx) + a.dir * 0.5;
      var x1 = x0 + Math.cos(ra) * d * 0.48, y1 = y0 + Math.sin(ra) * d * 0.48, x2 = a.x - Math.cos(ta) * d * 0.34, y2 = a.y - Math.sin(ta) * d * 0.34;
      var i, u, v, px = x0, py = y0, an = ra, sg = AL * 0.33 / NC, cur = (0.35 + S.k.curl * 1.1) * a.curl * (0.8 + 0.3 * Math.sin(S.t * 0.5 + a.ph)) + a.hot * 0.35;
      for (i = 0; i < NT; i++) {
        if (i < NB) {
          u = i / (NB - 1); v = 1 - u;
          var wob = Math.sin(u * 7.5 - S.t * 0.9 * (0.5 + S.k.speed) + a.ph) * Math.sin(Math.PI * u) * AL * (0.035 + slack * 0.42);
          var x = v * v * v * x0 + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u * u * u * a.x - dy / d * wob;
          var y = v * v * v * y0 + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u * u * u * a.y + dx / d * wob;
          if (i) an = Math.atan2(y - py, x - px);
          px = x; py = y;
        } else {
          u = (i - NB + 1) / NC; an += a.dir * cur * (0.05 + 0.34 * u * u + 0.1 * u);
          px += Math.cos(an) * sg * (1 - 0.45 * u); py += Math.sin(an) * sg * (1 - 0.45 * u);
        }
        var s = i / (NT - 1);
        a.X[i] = px; a.Y[i] = py; a.R[i] = AW * (0.075 + 0.95 * Math.pow(1 - s, 1.25)); a.NX[i] = -Math.sin(an) * a.dir; a.NY[i] = Math.cos(an) * a.dir;
      }
    }
    var col = [0, 0, 0], ink = [0.002, 0.004, 0.006], rim = [pal[3][0] * 0.35, pal[3][1] * 0.35, pal[3][2] * 0.4];
    /* 肌の色。t: 0=えんじ 1=赤 2=橙 */
    function skin(t, hot, br) { var a = t < 1 ? pal[3] : pal[4], b = t < 1 ? pal[4] : pal[5], f = t < 1 ? t : Math.min(1, t - 1); for (var q = 0; q < 3; q++) { var v = a[q] + (b[q] - a[q]) * f; col[q] = (v + (pal[5][q] * 1.15 + pal[6][q] * 0.15 - v) * hot * 0.36) * br; } return col; }
    function drawArm(a) {
      var i, r, x, y, X = a.X, Y = a.Y, R = a.R;
      for (i = NT - 1; i >= 0; i--) g.disc(X[i], Y[i], R[i] + 1.6, rim, 1);
      /* 吸盤は巻く側のふちに並ぶ */
      for (i = 5; i < NT; i += 2) {
        r = R[i]; x = X[i] + a.NX[i] * r * 0.82; y = Y[i] + a.NY[i] * r * 0.82; var q = r * 0.3 + 0.9;
        g.disc(x, y, q * 1.25, pal[3], 1); g.disc(x, y, q, pal[6], 0.92); g.disc(x, y, q * 0.45, pal[4], 0.9);
      }
      for (k = 0; k < 4; k++) for (i = NT - 1; i >= 0; i--) {
        r = R[i]; var mot = 0.24 * Math.sin(i * 0.9 + a.ph * 3) + 0.16 * Math.sin(i * 0.37 - S.t * 0.8 + a.ph);
        var sh = [0.35, 0.8, 1.15, 1.55][k] + mot, rr = r * [0.9, 0.74, 0.52, 0.28][k], of = r * [0.02, 0.13, 0.24, 0.36][k];
        /* 巻く側の反対へ寄せて、吸盤を見せる */
        g.disc(X[i] - a.NX[i] * r * 0.12 - of * 0.55, Y[i] - a.NY[i] * r * 0.12 - of * 0.85, rr, skin(sh, a.hot, 1), 1);
      }
      for (i = 2; i < NT; i += 3) { r = R[i]; g.dot(X[i] - r * 0.3, Y[i] - r * 0.44, r * 0.3, pal[6], 0.09 + 0.25 * a.hot); }
    }
    /* 胴: v=0 が頭、v=1 が胴の先 */
    function trunk(v) { return HR * (v < 0.3 ? 1.02 - 0.14 * Math.sin(v / 0.3 * Math.PI) : 1.02 + 0.52 * Math.sin((v - 0.3) / 0.7 * Math.PI * 0.8) - (v > 0.8 ? (v - 0.8) * 1.3 : 0)); }

    return {
      frame: function (dt) {
        var i, k, a, id, sp = 0.35 + S.k.speed * 1.5, n = 0, px = 0, py = 0;
        c.drawImage(bed, 0, 0, W, H);
        for (id in press) { n++; px += press[id].x; py += press[id].y; }
        /* 胴はゆっくり場所を変える */
        body.next -= dt * sp;
        if (body.next < 0) { body.next = rnd(9, 16); body.tx = W * rnd(0.36, 0.64); body.ty = H * rnd(0.38, 0.6); }
        var gx = body.tx, gy = body.ty;
        var hw = Math.sin(S.t * 0.07) * 0.55 + (W > H ? -1.1 : -1.4);
        if (n) {   // 指とのあいだに腕の届く間合いをとり、頭を指へ向ける
          var bx = body.x - px / n, by = body.y - py / n, bd = Math.hypot(bx, by) || 1, far = Math.min(AL * 0.72, Math.min(W, H) * 0.5);
          gx = Math.max(W * 0.2, Math.min(W * 0.8, px / n + bx / bd * far)); gy = Math.max(H * 0.24, Math.min(H * 0.76, py / n + by / bd * far)); hw = Math.atan2(by, bx);
        }
        var mv = Math.min(1, dt * (n ? 1.3 : 0.35 * sp)); body.x += (gx - body.x) * mv; body.y += (gy - body.y) * mv;
        body.h += wrap(hw - body.h) * Math.min(1, dt * (n ? 1.1 : 0.4));
        body.hot += ((n ? 1 : 0) - body.hot) * Math.min(1, dt * 2.5);

        for (i = 0; i < 8; i++) {
          a = arms[i]; var q, held = a.id !== null ? press[a.id] : null;
          if (a.id !== null && !held) { a.linger -= dt; if (a.linger < 0) { a.id = null; choose(a, false); } }
          a.spin += a.dir * dt * (held ? 0.9 : 0.32) * sp;
          if (held) { a.last = held; }
          if (a.id !== null && a.last) { q = gp; var rr = G * (0.03 + 0.012 * (i % 3)); q[0] = a.last.x + Math.cos(a.spin) * rr; q[1] = a.last.y + Math.sin(a.spin) * rr; }
          else { a.t -= dt * sp; if (a.t < 0 || a.st && Math.hypot(a.st.x - body.x, a.st.y - body.y) > AL * 1.25) { choose(a, false); if (Math.random() < 0.4) S.ping(a.x, a.y, 0.2); } q = goal(a); }
          var kf = held ? 34 : 5 * sp, df = 2 * Math.sqrt(kf);
          a.vx += ((q[0] - a.x) * kf - a.vx * df) * dt; a.vy += ((q[1] - a.y) * kf - a.vy * df) * dt; a.x += a.vx * dt; a.y += a.vy * dt;
          a.hot += ((held ? 1 : 0) - a.hot) * Math.min(1, dt * (held ? 7 : 1.2));
          shapeArm(a);
        }
        /* 影をまとめて先に落とす */
        for (i = 0; i < 8; i++) { a = arms[i]; for (k = 0; k < NT; k += 2) g.disc(a.X[k] + AW * 0.45, a.Y[k] + AW * 0.75, a.R[k] * 1.15 + 2, ink, 0.3); }
        var ca = Math.cos(body.h), sa = Math.sin(body.h), puff = 1 + 0.035 * Math.sin(S.t * 1.5), v, r, x, y, LN = HR * 3.1;
        for (k = 0; k <= 14; k++) { v = k / 14; g.disc(body.x + ca * LN * v + AW * 0.8, body.y + sa * LN * v + AW * 1.3, trunk(v) * 1.08, ink, 0.3); }
        for (i = 0; i < 8; i++) drawArm(arms[order[i]]);
        /* 胴。ふち → 赤 → 橙の順に、左上へずらしながら小さくしていく */
        var L = 16;
        for (k = -1; k < L; k++) for (i = 0; i <= 26; i++) {
          v = i / 26; r = trunk(v) * (v > 0.3 ? puff : 1); x = body.x + ca * LN * v; y = body.y + sa * LN * v;
          if (k < 0) { g.disc(x, y, r + 2, rim, 1); continue; }
          var f = k / (L - 1);
          g.disc(x - r * 0.34 * f, y - r * 0.44 * f, r * (1 - 0.74 * f), skin(0.35 + 1.15 * f + 0.1 * Math.sin(i * 1.3 + k), body.hot * 0.5, 1), 1);
        }
        /* 肌の斑点。色が体を波のように流れる */
        for (i = 0; i < spots.length; i++) {
          var s = spots[i]; v = s.v; r = trunk(v) * puff; var wv = 0.5 + 0.5 * Math.sin(v * 7 - S.t * 1.1 + s.ph * 0.35);
          x = body.x + ca * LN * v - sa * s.o * r; y = body.y + sa * LN * v + ca * s.o * r;
          g.disc(x, y, HR * s.r * (0.6 + 0.7 * wv) * Math.sqrt(1.05 - s.o * s.o), pal[s.k], (s.k === 5 ? 0.5 : 0.42) * (0.35 + 0.65 * wv));
        }
        g.dot(body.x + ca * LN * 0.66 - HR * 0.5, body.y + sa * LN * 0.66 - HR * 0.65, HR * 0.55, pal[6], 0.13);
        /* 目 */
        var lk = n ? Math.atan2(py / n - body.y, px / n - body.x) : S.t * 0.2, bl = Math.sin(S.t * 0.37) > 0.995 ? 0.2 : 1;
        for (k = -1; k <= 1; k += 2) {
          x = body.x + ca * HR * 0.42 - sa * k * HR * 0.82; y = body.y + sa * HR * 0.42 + ca * k * HR * 0.82;
          g.disc(x, y, HR * 0.4, rim, 1); g.disc(x - 1, y - 2, HR * 0.36, skin(1.1, body.hot, 1), 1); g.disc(x, y, HR * 0.25, pal[7], 1);
          var ex = x + Math.cos(lk) * HR * 0.05, ey = y + Math.sin(lk) * HR * 0.05;
          g.bar(ex - sa * HR * 0.12, ey + ca * HR * 0.12, ex + sa * HR * 0.12, ey - ca * HR * 0.12, HR * 0.13 * bl, ink, 1);
          g.dot(x - HR * 0.09, y - HR * 0.1, HR * 0.07, pal[6], 0.9, 0.3);
        }
        /* 水中のちり */
        for (i = 0; i < motes.length; i++) {
          var m = motes[i]; m.x += (Math.sin(S.t * 0.2 + m.ph) * 9 + 4) * m.z * dt; m.y -= 5 * m.z * dt;
          if (m.y < -5) { m.y = H + 5; m.x = rnd(0, W); } if (m.x > W + 5) m.x = -5;
          g.dot(m.x, m.y, 1.2 + 2.6 * m.z, pal[i % 3 ? 2 : 6], 0.35 + 0.25 * Math.sin(S.t * 0.7 + m.ph));
        }
      },
      down: function (p) {
        press[p.id] = { x: p.x, y: p.y };
        /* 近くを向いている腕を 3 本、指へ伸ばす */
        var pa = Math.atan2(p.y - body.y, p.x - body.x);
        arms.filter(function (a) { return a.id === null || !press[a.id]; }).sort(function (a, b) { return Math.abs(wrap(rootA(a) - pa)) * AL * 0.6 + Math.hypot(a.x - p.x, a.y - p.y) - Math.abs(wrap(rootA(b) - pa)) * AL * 0.6 - Math.hypot(b.x - p.x, b.y - p.y); })
          .slice(0, 3).forEach(function (a, k) { if (a.st) a.st.busy--; a.st = null; a.id = p.id; a.linger = 1.3; a.spin = pa + Math.PI + (k - 1) * 1.7; });
      },
      drag: function (p) { var q = press[p.id]; if (q) { q.x = p.x; q.y = p.y; } },
      up: function (p) { delete press[p.id]; }
    };
  }
});
