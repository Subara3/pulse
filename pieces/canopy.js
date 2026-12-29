/* CANOPY — 夜桜を真下から見上げる。空と月は シェーダー、2 つに分かれ続ける枝は 2D キャンバス、花と花びらは光の点で描く */
PULSE.piece('canopy', {
  pal: ['#04050c', '#16296e', '#2a1a20', '#ff78aa', '#ffc2da', '#fff2f6', '#b4ceff', '#8c5c4c'],
  look: { bloom: 0.85, thr: 0.7, grain: 0.035, vig: 0.36 },
  music: { mood: 'night', touch: 'chime' },
  ink: true,
  ctl: [
    { k: 'wind', label: 'WIND', v: 0.45 },
    { k: 'petal', label: 'PETALS', v: 0.5 }
  ],
  frag: `
uniform vec2 uMoon;   // 月（CSS px）
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 見上げた夜空: まん中が明るい藍。薄い雲が流れ、月のまわりがにじむ */
  float r = length(p);
  vec3 c = mix(uPal[1] * 1.15, uPal[0], smoothstep(.1, 1.9, r));
  float hz = fbm2(p * 1.1 + vec2(uT * .012, -uT * .008));
  c += uPal[1] * .5 * smoothstep(.42, .8, hz);
  vec2 m = (xy - uMoon) / min(uRes.x, uRes.y) * 2.;
  float d = length(m);
  c += uPal[6] * (.5 * exp(-d * 2.6) * (.6 + .8 * hz) + 1.2 * exp(-d * 9.)) + uPal[5] * 2.2 * smoothstep(.105, .09, d);
  float st = h21(floor(xy / 2.5));
  c += uPal[6] * step(.997, st) * (.4 + .35 * sin(uT * (1. + st * 3.) + st * 700.));
  float t = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 16000.) * uPtr.w;
  c += uPal[3] * t * .05;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var c = S.c, g = S.g, W = S.W, H = S.H, U = Math.min(W, H);
    var D = 8, NN = (1 << (D + 1)) - 1, NT = W > H * 1.2 ? 7 : 6, NBK = 8;
    var dep = new Uint8Array(NN), i, k;
    for (i = 0; i < NN; i++) dep[i] = Math.floor(Math.log2(i + 1) + 1e-9);
    /* 花の色を先に作っておく（桃色 → 淡い桃色 → 白） */
    var BC = [];
    for (i = 0; i < 8; i++) BC.push(i < 5 ? S.mix(3, 4, i / 4) : S.mix(4, 5, (i - 4) / 3));
    var TWIG = S.mix(2, 1, 0.2);
    var push = [];   // 指が枝を押しのける力: {id, x, y, st, rel}
    var moon = [W * 0.5 + U * 0.16, H * 0.5 - U * 0.12];

    function edgePoint(s) {   // 画面のまわりを 0..1 で一周
      var per = 2 * (W + H), q = ((s % 1) + 1) % 1 * per, m = U * 0.05;
      if (q < W) return [q, -m];
      if (q < W + H) return [W + m, q - W];
      if (q < 2 * W + H) return [W - (q - W - H), H + m];
      return [-m, H - (q - 2 * W - H)];
    }
    function build(t, slot, grown) {
      var b = edgePoint((slot + S.rand(-0.3, 0.3)) / NT + 0.04);
      var tx = W * S.rand(0.36, 0.64), ty = H * S.rand(0.36, 0.64), dist = Math.hypot(tx - b[0], ty - b[1]);
      t.bx = b[0]; t.by = b[1]; t.a0 = Math.atan2(ty - b[1], tx - b[0]);
      t.tier = slot % 2 === 0 ? 1 : 0;
      t.ph = S.rand(0, 6.28); t.g = grown ? 1 : 0; t.alpha = 1; t.age = 0;
      var w0 = U * (t.tier ? 0.055 : 0.03);
      t.len[0] = dist * (t.tier ? 0.36 : 0.32); t.ang[0] = 0; t.wd[0] = w0;
      for (var i = 1; i < NN; i += 2) {
        var p = (i - 1) >> 1, main = Math.random() < 0.5 ? 0 : 1, sgn = Math.random() < 0.5 ? -1 : 1;
        for (var s = 0; s < 2; s++) {
          var n = i + s, isMain = s === main, d = dep[n];
          t.ang[n] = isMain ? -sgn * S.rand(0.04, 0.24) : sgn * S.rand(0.42, 0.85);
          t.len[n] = t.len[p] * (isMain ? S.rand(0.76, 0.88) : S.rand(0.6, 0.76)) * (d > 6 ? 1.08 : 1);
          t.wd[n] = Math.max(0.7, t.wd[p] * (isMain ? 0.8 : 0.6));
          t.bk[n] = Math.max(0, Math.min(NBK - 1, Math.floor(Math.log(t.wd[n] / 0.7) / Math.log(1.75))));
        }
      }
      t.bk[0] = NBK - 1;
      /* 花: 細い枝に沿って房になって付く */
      var nb = 0, k;
      for (i = 15; i < NN; i++) {
        var cnt = dep[i] >= D ? 5 : dep[i] >= 7 ? 4 : dep[i] >= 5 ? 2 : 1;
        for (k = 0; k < cnt && nb < t.bn.length; k++) {
          t.bn[nb] = i; t.bt[nb] = dep[i] >= D ? S.rand(0.3, 1.1) : S.rand(0, 1);
          t.bo[nb] = S.rand(-1, 1) * U * 0.012;
          t.br[nb] = U * S.rand(0.005, 0.011) * (t.tier ? 1 : 0.7);
          t.bc[nb] = Math.floor(Math.random() * Math.random() * 8); t.bp[nb] = S.rand(0, 6.28);
          nb++;
        }
      }
      t.nb = nb;
    }
    var trees = [];
    for (k = 0; k < NT; k++) {
      var t = { len: new Float32Array(NN), ang: new Float32Array(NN), wd: new Float32Array(NN), bk: new Uint8Array(NN),
        A: new Float32Array(NN), UX: new Float32Array(NN), UY: new Float32Array(NN), X: new Float32Array(NN), Y: new Float32Array(NN),
        bn: new Uint16Array(2600), bt: new Float32Array(2600), bo: new Float32Array(2600), br: new Float32Array(2600),
        bc: new Uint8Array(2600), bp: new Float32Array(2600), nb: 0, slot: k };
      build(t, k, true);
      /* 1 本ずつ順に散って、別の場所からまた伸びる */
      t.life = 16 + k * 21 + S.rand(0, 6);
      trees.push(t);
    }

    /* 散る花びら */
    var NP = 220, PX = new Float32Array(NP), PY = new Float32Array(NP), PVX = new Float32Array(NP), PVY = new Float32Array(NP);
    var PA = new Float32Array(NP), PL = new Float32Array(NP), PS = new Float32Array(NP), PPH = new Float32Array(NP), pn = 0, pacc = 0;
    for (i = 0; i < NP; i++) PA[i] = 1e9;
    function petal(x, y, vx, vy) {
      var i = pn; pn = (pn + 1) % NP;
      PX[i] = x; PY[i] = y; PVX[i] = vx; PVY[i] = vy; PA[i] = 0; PL[i] = S.rand(5, 10); PS[i] = S.rand(0.6, 1.5); PPH[i] = S.rand(0, 6.28);
    }
    function shed(t, vx, vy) {
      var n = 127 + Math.floor(Math.random() * (NN - 127));
      if (dep[n] + 1.5 > t.g * (D + 2)) return;
      petal(t.X[n], t.Y[n], vx + S.rand(-8, 8), vy + S.rand(-8, 8));
    }
    /* 指のそばの枝先から花びらを散らす */
    function shake(x, y, tries, max) {
      var R = U * 0.2, made = 0;
      for (var q = 0; q < tries && made < max; q++) {
        var t = trees[Math.floor(Math.random() * NT)], n = 127 + Math.floor(Math.random() * (NN - 127));
        var dx = t.X[n] - x, dy = t.Y[n] - y, d2 = dx * dx + dy * dy;
        if (d2 > R * R || dep[n] + 1.5 > t.g * (D + 2) || t.alpha < 0.5) continue;
        var d = Math.sqrt(d2) + 1;
        petal(t.X[n], t.Y[n], dx / d * S.rand(20, 60), dy / d * S.rand(20, 60)); made++;
      }
    }
    function pose(t, time, wind) {
      var G = t.g * (D + 2), R = U * 0.2, R2 = R * R, np = push.length;
      for (var i = 0; i < NN; i++) {
        var p = (i - 1) >> 1, d = dep[i], gl = G - d;
        var sx = i ? t.UX[p] : t.bx, sy = i ? t.UY[p] : t.by, a = i ? t.A[p] : t.a0;
        gl = gl < 0 ? 0 : gl > 1 ? 1 : gl;
        a += t.ang[i] + Math.sin(time * (0.45 + 0.06 * d) + t.ph + i * 0.37) * wind * 0.011 * d
           + Math.sin(time * 0.23 + t.ph) * wind * 0.012;
        t.A[i] = a;
        var ex = sx + Math.cos(a) * t.len[i] * gl, ey = sy + Math.sin(a) * t.len[i] * gl;
        t.UX[i] = ex; t.UY[i] = ey;
        var k = d < 6 ? d / 6 : 1;
        for (var q = 0; q < np; q++) {
          var P = push[q], dx = ex - P.x, dy = ey - P.y, d2 = dx * dx + dy * dy;
          if (d2 > R2 * 6) continue;
          var f = P.st * Math.exp(-d2 / R2) * R * 0.55 * k / (Math.sqrt(d2) + R * 0.25);
          ex += dx * f; ey += dy * f;
        }
        t.X[i] = ex; t.Y[i] = ey;
      }
    }

    return {
      frame: function (dt) {
        var time = S.t, wind = 0.3 + S.k.wind * 1.6, i, k, q, t, n;
        for (q = push.length - 1; q >= 0; q--) {
          var P = push[q];
          if (P.rel < 0) P.st += (1 - P.st) * Math.min(1, dt * 12);
          else { P.rel += dt; P.st = P.s0 * Math.exp(-2.4 * P.rel) * Math.cos(6.5 * P.rel); if (P.rel > 2.5) push.splice(q, 1); }
        }
        for (k = 0; k < NT; k++) {
          t = trees[k]; t.age += dt;
          if (t.g < 1) t.g = Math.min(1, t.g + dt / 13);
          if (t.age > t.life) {
            /* 散るとき: 花びらをまとめて落としながら薄れる */
            t.alpha -= dt / 7;
            if (Math.random() < dt * 14) shed(t, S.rand(-10, 10), S.rand(4, 16));
            if (t.alpha <= 0) { build(t, t.slot + S.rand(-0.2, 0.2), false); t.life = NT * 21 + S.rand(0, 8); S.ping(t.bx, t.by, 0.3); }
          }
          pose(t, time, wind);
        }
        /* 枝: 奥の木 → 手前の木。太さごとにまとめて塗る */
        c.lineCap = 'round'; c.lineJoin = 'round';
        for (var tier = 0; tier < 2; tier++) for (k = 0; k < NT; k++) {
          t = trees[k];
          if (t.tier !== tier || t.alpha <= 0) continue;
          c.globalAlpha = Math.max(0, t.alpha) * (tier ? 1 : 0.8);
          for (var pass = 0; pass < 2; pass++) {
            for (var b = NBK - 1; b >= (pass ? 4 : 3); b--) {
              var lw = 0.7 * Math.pow(1.75, b + 0.5);
              c.beginPath();
              for (i = 0; i < NN; i++) {
                if (t.bk[i] !== b) continue;
                var p = (i - 1) >> 1, sx = i ? t.X[p] : t.bx, sy = i ? t.Y[p] : t.by;
                if (sx === t.X[i] && sy === t.Y[i]) continue;
                /* 2 回目は、月のある側の縁だけ明るくなぞる */
                if (pass) { var o = lw * 0.28; c.moveTo(sx + o, sy - o); c.lineTo(t.X[i] + o, t.Y[i] - o); }
                else { c.moveTo(sx, sy); c.lineTo(t.X[i], t.Y[i]); }
              }
              c.lineWidth = pass ? lw * 0.3 : lw;
              c.strokeStyle = pass ? S.mixc(7, 6, 0.25, tier ? 0.4 : 0.2) : tier ? S.mixc(2, 0, 0.1) : S.mixc(2, 1, 0.45);
              c.stroke();
            }
          }
        }
        c.globalAlpha = 1;
        /* 数の多い細い枝は、光の層の塗りでまとめて描く */
        for (k = 0; k < NT; k++) {
          t = trees[k];
          if (t.alpha <= 0) continue;
          for (i = 1; i < NN; i++) {
            if (t.bk[i] > 2) continue;
            var pi = (i - 1) >> 1;
            if (t.X[pi] === t.X[i] && t.Y[pi] === t.Y[i]) continue;
            g.bar(t.X[pi], t.Y[pi], t.X[i], t.Y[i], 0.7 * Math.pow(1.75, t.bk[i] + 0.5), TWIG, t.alpha * (t.tier ? 1 : 0.8));
          }
        }
        /* 花 */
        var np = push.length, R2 = U * U * 0.05;
        for (k = 0; k < NT; k++) {
          t = trees[k];
          if (t.alpha <= 0) continue;
          var G = t.g * (D + 2), base = (t.tier ? 0.2 : 0.1) * t.alpha;
          for (i = 0; i < t.nb; i++) {
            n = t.bn[i];
            var op = G - dep[n] - 1.2;
            if (op <= 0) continue;
            if (op > 1) op = 1;
            var pp = (n - 1) >> 1, u = t.bt[i], x0 = t.X[pp], y0 = t.Y[pp], x1 = t.X[n], y1 = t.Y[n];
            var x = x0 + (x1 - x0) * u + Math.cos(t.bp[i]) * t.bo[i], y = y0 + (y1 - y0) * u + Math.sin(t.bp[i]) * t.bo[i];
            if (x < -20 || x > W + 20 || y < -20 || y > H + 20) continue;
            var a = base * op * (0.72 + 0.28 * Math.sin(time * 0.7 + t.bp[i] * 3)), ci = t.bc[i];
            for (q = 0; q < np; q++) {
              var dx = x - push[q].x, dy = y - push[q].y, e = Math.exp(-(dx * dx + dy * dy) / R2) * Math.abs(push[q].st);
              if (e > 0.05) { a *= 1 + e * 0.9; ci = Math.min(7, ci + Math.round(e * 4)); }
            }
            g.dot(x, y, t.br[i] * (0.6 + 0.4 * op), BC[ci], a, 0.55);
          }
        }
        /* 花びら: 風に流れながら手前へ落ちてくる（だんだん大きく、ぼやける） */
        pacc += dt * (2 + S.k.petal * 22);
        while (pacc > 1) { pacc -= 1; t = trees[Math.floor(Math.random() * NT)]; if (t.alpha > 0.3) shed(t, 0, 0); }
        var wx = Math.cos(time * 0.05) * 14 * wind, wy = 9 + Math.sin(time * 0.07) * 6;
        for (i = 0; i < NP; i++) {
          if (PA[i] > PL[i]) continue;
          PA[i] += dt;
          var u2 = PA[i] / PL[i], dr = Math.pow(0.4, dt);
          PVX[i] = PVX[i] * dr + (wx + Math.sin(time * 1.3 + PPH[i]) * 16) * (1 - dr);
          PVY[i] = PVY[i] * dr + (wy + Math.cos(time * 1.1 + PPH[i] * 2) * 10) * (1 - dr);
          PX[i] += PVX[i] * dt * (1 + u2); PY[i] += PVY[i] * dt * (1 + u2);
          var fl = 0.55 + 0.45 * Math.sin(time * 3.1 + PPH[i] * 5);
          var al = Math.min(1, u2 * 8) * (1 - u2) * fl;
          g.dot(PX[i], PY[i], U * 0.0045 * PS[i] * (1 + u2 * 1.6), BC[5], al * 0.5, 0.25 + u2 * 0.6);
        }
        for (q = 0; q < np; q++) if (push[q].rel < 0) g.dot(push[q].x, push[q].y, U * 0.11, S.pal[4], 0.05);
      },
      uniforms: function () { return { uMoon: moon }; },
      down: function (p) {
        push.push({ id: p.id, x: p.x, y: p.y, st: 0.25, s0: 1, rel: -1 });
        if (push.length > 7) push.shift();
        shake(p.x, p.y, 500, 26);
      },
      drag: function (p) {
        for (var q = 0; q < push.length; q++) if (push[q].id === p.id && push[q].rel < 0) { push[q].x = p.x; push[q].y = p.y; }
        if (Math.hypot(p.dx, p.dy) > 2) shake(p.x, p.y, 40, 2);
      },
      up: function (p) {
        for (var q = 0; q < push.length; q++) if (push[q].id === p.id && push[q].rel < 0) { push[q].rel = 0; push[q].s0 = push[q].st; }
      }
    };
  }
});
