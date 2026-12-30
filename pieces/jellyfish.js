/* JELLYFISH — 深い青の水を昇る橙のクラゲ。水と光の筋はシェーダー、傘と口腕は 2D キャンバス、触手と光る粒は光の線で描く */
PULSE.piece('jellyfish', {
  pal: ['#02050f', '#0a2c62', '#ff8436', '#ffdcb4', '#c2431f', '#5cbcf0', '#f2fbff', '#c46cf0'],
  look: { bloom: 0.75, thr: 0.66, grain: 0.035, vig: 0.42, emit: 0.3 },
  music: { mood: 'deep', touch: 'drop' },
  ink: true,
  ctl: [
    { k: 'count', label: 'JELLIES', v: 0.6 },
    { k: 'pulse', label: 'PULSE', v: 0.45 }
  ],
  frag: `
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 上は青く、下は暗い。水のむらがゆっくり動く */
  vec3 c = mix(uPal[1], uPal[0], smoothstep(-.15, .95, uv.y));
  c *= .75 + .5 * fbm2(p * 1.1 + vec2(uT * .015, -uT * .02));
  /* 水面から差す光の筋 */
  float a = p.x + p.y * .34;
  float r = n2(vec2(a * 2.4 + uT * .035, 1.)) * n2(vec2(a * 6.1 - uT * .06, 4.));
  c += uPal[5] * smoothstep(.16, .62, r) * smoothstep(1.1, 0., uv.y) * .05;
  /* いちばん上に、水面の光の網 */
  vec2 nq = vec2(p.x * 5., p.y * 11.) + .25 * vec2(sn2(p * 3. + uT * .1), sn2(p * 3. + 7. - uT * .08));
  float net = pow(sat(1. - voro(nq + vec2(uT * .1, uT * .06)).y * 2.2), 5.) + .7 * pow(sat(1. - voro(nq * 1.6 - vec2(uT * .08, -uT * .05) + 3.3).y * 2.2), 5.);
  c += uPal[5] * net * smoothstep(.24, 0., uv.y) * .07;
  float d = dot(xy - uPtr.xy, xy - uPtr.xy);
  c += uPal[5] * exp(-d / 12000.) * uPtr.w * .035;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, c = S.c, g = S.g, PI = Math.PI, TAU = PI * 2;
    var unit = Math.max(0.75, Math.min(1.45, Math.min(W, H) / 720));
    var NK = 9, NA = 7, FX = 0, FY = 0, i, k;
    var jel = [], puffs = [], born = 0;
    var base = Math.max(7, Math.min(20, W * H / 62000));

    function lay(J) {   // 触手と口腕を、傘の後ろへまっすぐ垂らす
      var bx = Math.cos(J.a), by = Math.sin(J.a), t, k;
      for (t = 0; t < J.nt; t++) for (k = 0; k < NK; k++) {
        J.T[(t * NK + k) * 2] = J.x + (t / (J.nt - 1) - 0.5) * 1.8 * J.R * by * -1 - bx * k * J.seg;
        J.T[(t * NK + k) * 2 + 1] = J.y + (t / (J.nt - 1) - 0.5) * 1.8 * J.R * bx - by * k * J.seg;
      }
      for (t = 0; t < 4; t++) for (k = 0; k < NA; k++) {
        J.A[(t * NA + k) * 2] = J.x - bx * k * J.seg * 1.2; J.A[(t * NA + k) * 2 + 1] = J.y - by * k * J.seg * 1.2;
      }
    }
    function mk(z, x, y, baby) {
      var R = (baby ? S.rand(24, 32) : 26 + 96 * Math.pow(z, 1.6)) * unit, nt = baby ? 8 : z > 0.45 ? 16 : 10;
      var J = { x: x, y: y, z: z, R: R, a: -PI / 2 + S.rand(-0.5, 0.5), sp: S.rand(6, 18) * unit, ph: Math.random(), per: (2.3 + 2.1 * z) * S.rand(0.9, 1.1),
        sd: S.rand(0, 100), nt: nt, seg: R * 0.34, sq: 0, baby: baby, glow: baby ? 1 : 0, kind: born++ % 3 === 1 ? 1 : 0, T: new Float32Array(nt * NK * 2), A: new Float32Array(4 * NA * 2) };
      lay(J);
      jel.push(J); jel.sort(function (p, q) { return p.z - q.z; });
      return J;
    }
    function count() { var n = 0; for (var i = 0; i < jel.length; i++) if (!jel[i].baby) n++; return n; }
    for (i = 0; i < Math.round(base * (0.5 + 0.8 * S.k.count)); i++) mk((i * 0.618 + 0.55) % 1, ((i * 0.7549 + 0.2) % 1 * 0.92 + 0.04) * W, ((i * 0.5698 + 0.3) % 1 * 1.05 + 0.05) * H, false);

    /* 水の粒（指で水が動くと光る） */
    var NP = Math.round(Math.min(220, W * H / 5200));
    var PX = new Float32Array(NP), PY = new Float32Array(NP), PZ = new Float32Array(NP), PL = new Float32Array(NP);
    for (i = 0; i < NP; i++) { PX[i] = S.rand(0, W); PY[i] = S.rand(0, H); PZ[i] = Math.random(); }
    var cyan = S.pal[5], white = S.pal[6], tcol = [0, 0, 0];

    /* 指が起こした水の流れ（その場所での向きと速さを FX, FY に入れる） */
    function flow(x, y) {
      FX = 0; FY = 0;
      for (var q = 0; q < puffs.length; q++) {
        var f = puffs[q], dx = x - f.x, dy = y - f.y, d2 = dx * dx + dy * dy;
        if (d2 < f.r2) { var w = 1 - d2 / f.r2; w *= w * f.life; FX += f.vx * w; FY += f.vy * w; }
      }
    }
    function chain(P, off, n, ax, ay, seg, J, dt, sd, sink) {
      var bx = Math.cos(J.a), by = Math.sin(J.a), t = S.t, np = puffs.length;
      P[off] = ax; P[off + 1] = ay;
      for (var k = 1; k < n; k++) {
        var o = off + k * 2, x = P[o], y = P[o + 1];
        if (np) flow(x, y);
        var wv = Math.sin(t * 1.1 - k * 0.8 + sd) * 7 * unit;
        x += (FX - bx * sink - by * wv) * dt; y += (FY - by * sink + bx * wv + 5 * unit) * dt;
        var dx = x - P[o - 2], dy = y - P[o - 1], d = Math.sqrt(dx * dx + dy * dy) || 1;
        P[o] = P[o - 2] + dx / d * seg; P[o + 1] = P[o - 1] + dy / d * seg;
      }
    }
    function startle(x, y) {
      var rad = 330 * unit;
      for (var i = 0; i < jel.length; i++) {
        var J = jel[i], dx = J.x - x, dy = J.y - y, d = Math.sqrt(dx * dx + dy * dy);
        if (d > rad) continue;
        var da = Math.atan2(dy, dx) - J.a; da = Math.atan2(Math.sin(da), Math.cos(da));
        J.a += da * 0.75 * (1 - d / rad * 0.5); J.ph = Math.floor(J.ph); J.sp += 34 * unit; J.glow = Math.max(J.glow, 1.2 - d / rad);
      }
    }
    function light(x, y, rad, v) {
      for (var i = 0; i < NP; i++) {
        var dx = PX[i] - x, dy = PY[i] - y, d2 = dx * dx + dy * dy;
        if (d2 < rad * rad) PL[i] = Math.max(PL[i], v * (1 - d2 / (rad * rad)));
      }
    }

    /* 傘: 奥の縁 → 透ける丸み → 筋 → 内側の灯り → ひらひらの縁 の順に重ねる */
    function bell(J, al, fog) {
      var R = J.R, sq = J.sq, w = R * (1 - 0.3 * sq), h = R * 1.02 * (1 + 0.24 * sq), n = 12, e = R * 0.2 * (1 - 0.35 * sq), i, a, x, m = J.kind, gl = Math.min(1, J.glow);
      function col(q, k, al2) { return S.mixc(q, 1, k, al2 * al); }
      c.save(); c.translate(J.x, J.y); c.rotate(J.a + PI / 2);
      c.fillStyle = col(4 + m * 3, 0.35 + fog * 0.5, 0.55); c.beginPath(); c.ellipse(0, 0, w * 0.97, e, 0, 0, TAU); c.fill();
      function dome() {
        c.beginPath(); c.moveTo(-w, 0);
        c.bezierCurveTo(-w * 1.12, -h * 0.72, -w * 0.6, -h, 0, -h); c.bezierCurveTo(w * 0.6, -h, w * 1.12, -h * 0.72, w, 0);
        for (i = 0; i < n; i++) {
          var a0 = (i + 0.5) / n * PI, a1 = (i + 1) / n * PI, f = 1.45 + 0.12 * Math.sin(S.t * 1.7 + i * 1.3 + J.sd);
          c.quadraticCurveTo(Math.cos(a0) * w * 1.05, Math.sin(a0) * e * f + R * 0.07, Math.cos(a1) * w, Math.sin(a1) * e);
        }
      }
      var gr = c.createRadialGradient(-w * 0.12, -h * 0.55, R * 0.05, 0, -h * 0.35, R * 1.15);
      gr.addColorStop(0, col(3, fog * 0.6, 0.62 + 0.3 * gl)); gr.addColorStop(0.42, col(2 + m * 5, fog, 0.42 + 0.3 * gl)); gr.addColorStop(0.8, col(4 + m * 3, fog + 0.12 * m, 0.6)); gr.addColorStop(1, col(2 + m * 5, fog, 0.85));
      dome(); c.fillStyle = gr; c.fill();
      c.strokeStyle = col(3, fog, 0.75); c.lineWidth = Math.max(1, R * 0.028); c.stroke();
      /* 丸みに沿った筋。太い帯と細い線 */
      for (var ps = 0; ps < 2; ps++) {
        c.strokeStyle = ps ? col(3, fog, 0.34) : col(4 + m * 3, fog * 0.8, 0.4); c.lineWidth = R * (ps ? 0.018 : 0.075);
        c.beginPath();
        for (i = 1; i < n; i++) { a = i / n * PI; x = Math.cos(a) * w; c.moveTo(x * 0.16, -h * 0.94); c.bezierCurveTo(x * 0.85, -h * 0.85, x * 1.1, -h * 0.4, x, Math.sin(a) * e); }
        c.stroke();
      }
      /* 内側にもう 1 枚、灯りのともる小さな丸み */
      var iw = w * 0.52, ih = h * 0.6;
      gr = c.createLinearGradient(0, -h * 0.84, 0, -h * 0.16);
      gr.addColorStop(0, col(3, fog * 0.6, 0.5 + 0.4 * gl)); gr.addColorStop(1, col(2 + m * 5, fog, 0.04 + 0.3 * gl));
      c.fillStyle = gr; c.beginPath(); c.moveTo(-iw, -h * 0.2);
      c.bezierCurveTo(-iw * 1.1, -h * 0.2 - ih * 0.8, -iw * 0.5, -h * 0.2 - ih, 0, -h * 0.2 - ih); c.bezierCurveTo(iw * 0.5, -h * 0.2 - ih, iw * 1.1, -h * 0.2 - ih * 0.8, iw, -h * 0.2);
      for (i = 0; i < 5; i++) c.quadraticCurveTo(iw * (1 - (i + 0.5) * 0.4), -h * 0.02, iw * (1 - (i + 1) * 0.4), -h * 0.2);
      c.fill();
      /* 縁の光る点と、上からの照り */
      c.fillStyle = col(6, fog * 0.7, 0.75);
      c.beginPath(); for (i = 0; i <= n; i++) { a = i / n * PI; x = Math.cos(a) * w; c.moveTo(x + R * 0.03, Math.sin(a) * e); c.arc(x, Math.sin(a) * e, R * 0.03, 0, TAU); } c.fill();
      c.strokeStyle = col(6, fog, 0.42); c.lineCap = 'round'; c.lineWidth = R * 0.075;
      c.beginPath(); c.moveTo(-w * 0.74, -h * 0.5); c.quadraticCurveTo(-w * 0.6, -h * 0.8, -w * 0.28, -h * 0.9); c.stroke();
      c.restore();
    }
    /* 口腕: 縁の波打つ帯 */
    function arms(J, al, fog) {
      var P = J.A, R = J.R, t = S.t, m = J.kind, side, k, o, a, ex = [], ey = [];
      for (a = 0; a < 4; a++) {
        o = a * NA * 2; var q = 0;
        for (side = -1; side < 2; side += 2) for (var j = 0; j <= (NA - 1) * 3; j++) {
          var jj = side < 0 ? j : (NA - 1) * 3 - j, u = jj / 3; k = Math.min(NA - 2, Math.floor(u)); var f = u - k, i0 = o + k * 2;
          var dx = P[i0 + 2] - P[i0], dy = P[i0 + 3] - P[i0 + 1], d = Math.sqrt(dx * dx + dy * dy) || 1, tp = 1 - u / (NA - 1);
          var wd = R * (0.05 + 0.15 * tp) * (1 + 0.55 * Math.sin(jj * 1.7 + side * 1.1 - t * 1.8 + J.sd + a * 2)) * side;
          ex[q] = P[i0] + dx * f - dy / d * wd; ey[q++] = P[i0 + 1] + dy * f + dx / d * wd;
        }
        c.beginPath(); c.moveTo(ex[0], ey[0]);
        for (k = 1; k < q - 1; k++) c.quadraticCurveTo(ex[k], ey[k], (ex[k] + ex[k + 1]) / 2, (ey[k] + ey[k + 1]) / 2);
        c.fillStyle = S.mixc(2 + m * 5, 1, fog, 0.36 * al); c.fill();
        c.strokeStyle = S.mixc(3, 1, fog, 0.5 * al); c.lineWidth = Math.max(0.8, R * 0.022); c.stroke();
      }
    }

    return {
      frame: function (dt) {
        var t = S.t, n, j, J, O, q, sp = 0.55 + S.k.pulse * 1.1;
        /* 数を合わせる（押して生まれた小さいクラゲは数えない） */
        var want = Math.round(base * (0.5 + 0.8 * S.k.count)), have = count();
        if (have < want) mk(Math.pow(Math.random(), 0.8), S.rand(0.04, 0.96) * W, H + 90 * unit, false);
        else if (have > want) for (i = 0; i < jel.length; i++) if (!jel[i].baby) { jel.splice(i, 1); break; }

        for (q = puffs.length - 1; q >= 0; q--) {
          var f = puffs[q]; f.life -= dt * 0.55; f.x += f.vx * dt * 0.5; f.y += f.vy * dt * 0.5;
          if (f.life <= 0) { puffs.splice(q, 1); continue; }
          /* なぞった跡の水が青白く光って残る */
          g.dot(f.x, f.y, (46 + 60 * (1 - f.life)) * unit, cyan, 0.13 * f.life); g.dot(f.x, f.y, 17 * unit, white, 0.1 * f.life * f.life);
        }
        c.lineCap = 'round'; c.lineJoin = 'round';

        for (i = 0; i < jel.length; i++) {
          J = jel[i];
          /* 近くのクラゲと、縮める拍子と進む向きをゆるく揃える */
          var dph = 0, dax = 0, day = 0;
          for (j = 0; j < jel.length; j++) {
            if (j === i) continue;
            O = jel[j]; var ex = O.x - J.x, ey = O.y - J.y, lim = 330 * unit;
            var e2 = ex * ex + ey * ey, near = (O.R + J.R) * 1.15;
            if (e2 < lim * lim) { if (O.glow > 0.35 && J.glow < O.glow * 0.62) J.glow += dt * 1.6; dph += Math.sin((O.ph - J.ph) * TAU); dax += Math.cos(O.a); day += Math.sin(O.a); }
            /* 重なりそうなら、少し横へよける */
            if (e2 < near * near && e2 > 0.01) { var ed = Math.sqrt(e2); J.x -= ex / ed * (near - ed) * dt * 0.6; J.y -= ey / ed * (near - ed) * dt * 0.3; }
          }
          J.ph += dt / J.per * sp * (1 + 0.16 * Math.max(-1, Math.min(1, dph)));
          var u = J.ph % 1, C = 0.28;
          J.sq = u < C ? Math.sin(u / C * PI / 2) : Math.pow(Math.cos((u - C) / (1 - C) * PI / 2), 2);
          if (u < C) J.sp += (46 + 40 * J.z) * unit * dt * sp / (C * J.per);
          J.sp *= Math.exp(-dt * 0.8);
          /* 向き: 上へ戻ろうとしながら、ゆっくりふらつく */
          var tg = -PI / 2 + Math.sin(t * 0.13 + J.sd) * 0.7;
          if (dax || day) tg += Math.atan2(Math.sin(Math.atan2(day, dax) - tg), Math.cos(Math.atan2(day, dax) - tg)) * 0.35;
          var da = tg - J.a; da = Math.atan2(Math.sin(da), Math.cos(da));
          J.a += da * dt * 0.35;
          flow(J.x, J.y);
          var fl = Math.sqrt(FX * FX + FY * FY); if (fl > 25) J.glow = Math.max(J.glow, Math.min(1, fl / 130));
          J.glow = Math.max(0, J.glow - dt * 0.42);
          J.x += (Math.cos(J.a) * J.sp + FX * 0.3) * dt; J.y += (Math.sin(J.a) * J.sp + FY * 0.3) * dt;
          var out = J.R * 2 + J.seg * NK;
          if (J.y < -out || J.x < -out * 1.5 || J.x > W + out * 1.5) {
            if (J.baby) { jel.splice(i, 1); i--; continue; }
            J.x = S.rand(0.04, 0.96) * W; J.y = H + J.R * 1.6; J.a = -PI / 2 + S.rand(-0.4, 0.4); lay(J);
          }

          /* 触手と口腕を、傘の縁と中心から引きずる */
          var th = J.a + PI / 2, cs = Math.cos(th), sn = Math.sin(th), w = J.R * (1 - 0.3 * J.sq);
          var fog = (1 - J.z) * 0.55, al = 0.5 + 0.5 * J.z, P = J.T;
          for (k = 0; k < 4; k++) chain(J.A, k * NA * 2, NA, J.x + (k - 1.5) * w * 0.22 * cs, J.y + (k - 1.5) * w * 0.22 * sn, J.seg * 1.15, J, dt, J.sd + k * 1.7, 9 * unit);
          for (k = 0; k < J.nt; k++) {
            var lx = (k / (J.nt - 1) * 2 - 1) * w * 0.95;
            chain(P, k * NK * 2, NK, J.x + lx * cs, J.y + lx * sn, J.seg, J, dt, J.sd + k * 2.3, 12 * unit);
          }
          arms(J, al, fog);
          bell(J, al, fog);
          for (k = 0; k < 3; k++) tcol[k] = S.pal[2 + J.kind * 5][k] * (1 - fog) + S.pal[1][k] * fog;
          var tw = Math.max(1, J.R * 0.026), ta = al * (0.36 + 0.2 * J.sq + 0.5 * J.glow);
          for (k = 0; k < J.nt; k++) {
            var o = k * NK * 2;
            for (n = 1; n < NK; n++) g.seg(P[o + n * 2 - 2], P[o + n * 2 - 1], P[o + n * 2], P[o + n * 2 + 1], tw, tcol, ta * (1 - n / NK * 0.85), 0.4);
          }
          /* 縮んだときに、傘の縁がほのかに光る */
          g.dot(J.x + Math.cos(J.a) * J.R * 0.4, J.y + Math.sin(J.a) * J.R * 0.4, J.R * 2, tcol, al * (0.05 * J.sq + 0.34 * J.glow));
        }

        /* 水の粒: ゆっくり沈み、水が動いたところは青白く光る */
        var np = puffs.length;
        for (i = 0; i < NP; i++) {
          if (np) { flow(PX[i], PY[i]); var fs = Math.sqrt(FX * FX + FY * FY); if (fs > 30) PL[i] = Math.max(PL[i], Math.min(1, fs / 160)); } else { FX = 0; FY = 0; }
          var z = PZ[i];
          PX[i] += (FX * 0.7 + Math.sin(t * 0.3 + i) * 3) * dt; PY[i] += (FY * 0.7 + 4 + 9 * z) * dt;
          if (PY[i] > H + 5) { PY[i] = -5; PX[i] = S.rand(0, W); } else if (PY[i] < -8) PY[i] = H + 4;
          if (PX[i] < -5) PX[i] = W + 4; else if (PX[i] > W + 5) PX[i] = -4;
          var l = PL[i]; if (l > 0) PL[i] = Math.max(0, l - dt * 0.4);
          g.dot(PX[i], PY[i], (0.9 + 1.5 * z) * unit + l * 2, l > 0.05 ? white : cyan, 0.1 + 0.2 * z + l * 0.7, 0.6);
          if (l > 0.05) g.dot(PX[i], PY[i], 14 * unit, cyan, l * 0.22);
        }
      },
      down: function (p) {
        startle(p.x, p.y); light(p.x, p.y, 210 * unit, 1);
        /* 押した場所から小さなクラゲが生まれる（多すぎたら古いものから消える） */
        var nb = 0, first = -1;
        for (var i = 0; i < jel.length; i++) if (jel[i].baby) { nb++; if (first < 0) first = i; }
        if (nb >= 6) jel.splice(first, 1);
        mk(0.99, p.x, p.y, true).ph = 0;
      },
      drag: function (p) {
        var v = Math.hypot(p.vx, p.vy), k = v > 520 ? 520 / v : 1;
        if (v > 20) { if (puffs.length >= 14) puffs.shift(); puffs.push({ x: p.x, y: p.y, vx: p.vx * k * 0.5, vy: p.vy * k * 0.5, r2: 190 * 190 * unit * unit, life: 1 }); }
        light(p.x, p.y, 90 * unit, 0.8);
      }
    };
  }
});
