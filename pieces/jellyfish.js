/* JELLYFISH — 深い青の水を昇る橙のクラゲ。水と光の筋はシェーダー、傘と口腕は 2D キャンバス、触手と光る粒は光の線で描く */
PULSE.piece('jellyfish', {
  pal: ['#02050f', '#0a2c62', '#ff8436', '#ffdcb4', '#c2431f', '#5cbcf0', '#f2fbff'],
  look: { bloom: 0.9, thr: 0.6, grain: 0.035, vig: 0.42, emit: 0.55 },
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
    var jel = [], puffs = [];
    var base = Math.max(8, Math.min(22, W * H / 50000));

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
      var R = (baby ? S.rand(12, 17) : 23 + 56 * Math.pow(z, 1.7)) * unit, nt = baby ? 6 : z > 0.45 ? 12 : 8;
      var J = { x: x, y: y, z: z, R: R, a: -PI / 2 + S.rand(-0.5, 0.5), sp: S.rand(6, 18) * unit, ph: Math.random(), per: (2.3 + 2.1 * z) * S.rand(0.9, 1.1),
        sd: S.rand(0, 100), nt: nt, seg: R * 0.34, sq: 0, baby: baby, T: new Float32Array(nt * NK * 2), A: new Float32Array(4 * NA * 2) };
      lay(J);
      jel.push(J); jel.sort(function (p, q) { return p.z - q.z; });
      return J;
    }
    function count() { var n = 0; for (var i = 0; i < jel.length; i++) if (!jel[i].baby) n++; return n; }
    for (i = 0; i < Math.round(base * (0.5 + 0.8 * S.k.count)); i++) mk(Math.pow(Math.random(), 0.8), S.rand(0.04, 0.96) * W, S.rand(0.05, 1.05) * H, false);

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
      var rad = 235 * unit;
      for (var i = 0; i < jel.length; i++) {
        var J = jel[i], dx = J.x - x, dy = J.y - y, d = Math.sqrt(dx * dx + dy * dy);
        if (d > rad) continue;
        var da = Math.atan2(dy, dx) - J.a; da = Math.atan2(Math.sin(da), Math.cos(da));
        J.a += da * 0.75 * (1 - d / rad * 0.5); J.ph = Math.floor(J.ph); J.sp += 22 * unit;
      }
    }
    function light(x, y, rad, v) {
      for (var i = 0; i < NP; i++) {
        var dx = PX[i] - x, dy = PY[i] - y, d2 = dx * dx + dy * dy;
        if (d2 < rad * rad) PL[i] = Math.max(PL[i], v * (1 - d2 / (rad * rad)));
      }
    }

    function bell(J, al, fog) {
      var R = J.R, sq = J.sq, w = R * (1 - 0.3 * sq), h = R * 1.02 * (1 + 0.24 * sq), n = 8, i;
      c.save(); c.translate(J.x, J.y); c.rotate(J.a + PI / 2);
      c.beginPath();
      c.moveTo(-w, 0);
      c.bezierCurveTo(-w * 1.1, -h * 0.72, -w * 0.58, -h, 0, -h);
      c.bezierCurveTo(w * 0.58, -h, w * 1.1, -h * 0.72, w, 0);
      for (i = 0; i < n; i++) { var x0 = w - (i + 0.5) * 2 * w / n, x1 = w - (i + 1) * 2 * w / n; c.quadraticCurveTo(x0, R * 0.17 * (1 - 0.4 * sq), x1, 0); }
      var gr = c.createRadialGradient(0, -h * 0.6, R * 0.05, 0, -h * 0.4, R * 1.25);
      gr.addColorStop(0, S.mixc(3, 1, fog * 0.6, 0.82 * al)); gr.addColorStop(0.45, S.mixc(2, 1, fog, 0.5 * al)); gr.addColorStop(1, S.mixc(4, 1, fog, 0.74 * al));
      c.fillStyle = gr; c.fill();
      c.strokeStyle = S.mixc(3, 1, fog, 0.6 * al); c.lineWidth = Math.max(1, R * 0.035); c.stroke();
      /* 傘の放射状の筋 */
      c.strokeStyle = S.mixc(4, 1, fog, 0.42 * al); c.lineWidth = Math.max(0.8, R * 0.04);
      c.beginPath();
      for (i = 1; i < n; i++) { var rx = -w + i * 2 * w / n; c.moveTo(0, -h * 0.93); c.quadraticCurveTo(rx * 1.12, -h * 0.62, rx, 0); }
      c.stroke();
      /* 中の明るい部分と、上からの照り返し */
      c.fillStyle = S.mixc(3, 1, fog * 0.5, 0.34 * al);
      c.beginPath(); c.ellipse(0, -h * 0.42, w * 0.42, h * 0.24, 0, 0, TAU); c.fill();
      c.fillStyle = 'rgba(255,255,255,' + (0.2 * al) + ')';
      c.beginPath(); c.ellipse(-w * 0.3, -h * 0.72, w * 0.22, h * 0.1, -0.5, 0, TAU); c.fill();
      c.restore();
    }
    function arms(J, al, fog) {
      var P = J.A, R = J.R, t = S.t;
      for (var pass = 0; pass < 2; pass++) {
        c.strokeStyle = pass ? S.mixc(3, 1, fog, 0.4 * al) : S.mixc(2, 1, fog, 0.3 * al);
        c.lineWidth = pass ? R * 0.06 : R * 0.2;
        c.beginPath();
        for (var a = 0; a < 4; a++) {
          var o = a * NA * 2, lx = P[o], ly = P[o + 1];
          c.moveTo(lx, ly);
          for (var k = 1; k < NA; k++) {
            var fr = Math.sin(k * 1.9 + t * 1.6 + J.sd + a * 2) * R * 0.09 * (pass ? 1.6 : 1);
            var x = P[o + k * 2] + fr, y = P[o + k * 2 + 1] + fr * 0.4;
            c.quadraticCurveTo(lx, ly, (lx + x) / 2, (ly + y) / 2); lx = x; ly = y;
          }
        }
        c.stroke();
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
          var f = puffs[q]; f.life -= dt * 0.7; f.x += f.vx * dt * 0.5; f.y += f.vy * dt * 0.5;
          if (f.life <= 0) puffs.splice(q, 1);
        }
        c.lineCap = 'round'; c.lineJoin = 'round';

        for (i = 0; i < jel.length; i++) {
          J = jel[i];
          /* 近くのクラゲと、縮める拍子と進む向きをゆるく揃える */
          var dph = 0, dax = 0, day = 0;
          for (j = 0; j < jel.length; j++) {
            if (j === i) continue;
            O = jel[j]; var ex = O.x - J.x, ey = O.y - J.y, lim = 260 * unit;
            var e2 = ex * ex + ey * ey, near = (O.R + J.R) * 1.15;
            if (e2 < lim * lim) { dph += Math.sin((O.ph - J.ph) * TAU); dax += Math.cos(O.a); day += Math.sin(O.a); }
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
          tcol[0] = S.pal[2][0] * (1 - fog) + S.pal[1][0] * fog; tcol[1] = S.pal[2][1] * (1 - fog) + S.pal[1][1] * fog; tcol[2] = S.pal[2][2] * (1 - fog) + S.pal[1][2] * fog;
          var tw = Math.max(1, J.R * 0.035), ta = 0.5 * al * (0.75 + 0.5 * J.sq);
          for (k = 0; k < J.nt; k++) {
            var o = k * NK * 2;
            for (n = 1; n < NK; n++) g.seg(P[o + n * 2 - 2], P[o + n * 2 - 1], P[o + n * 2], P[o + n * 2 + 1], tw, tcol, ta * (1 - n / NK * 0.85), 0.4);
          }
          /* 縮んだときに、傘の縁がほのかに光る */
          g.dot(J.x, J.y, J.R * 1.7, tcol, 0.05 * al * J.sq);
        }

        /* 水の粒: ゆっくり沈み、水が動いたところは青白く光る */
        var np = puffs.length;
        for (i = 0; i < NP; i++) {
          if (np) { flow(PX[i], PY[i]); var fs = Math.sqrt(FX * FX + FY * FY); if (fs > 30) PL[i] = Math.max(PL[i], Math.min(1, fs / 160)); } else { FX = 0; FY = 0; }
          var z = PZ[i];
          PX[i] += (FX * 0.7 + Math.sin(t * 0.3 + i) * 3) * dt; PY[i] += (FY * 0.7 + 4 + 9 * z) * dt;
          if (PY[i] > H + 5) { PY[i] = -5; PX[i] = S.rand(0, W); } else if (PY[i] < -8) PY[i] = H + 4;
          if (PX[i] < -5) PX[i] = W + 4; else if (PX[i] > W + 5) PX[i] = -4;
          var l = PL[i]; if (l > 0) PL[i] = Math.max(0, l - dt * 0.6);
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
        mk(0.95, p.x, p.y, true).ph = 0;
      },
      drag: function (p) {
        var v = Math.hypot(p.vx, p.vy), k = v > 520 ? 520 / v : 1;
        if (v > 20) { if (puffs.length >= 14) puffs.shift(); puffs.push({ x: p.x, y: p.y, vx: p.vx * k * 0.5, vy: p.vy * k * 0.5, r2: 190 * 190 * unit * unit, life: 1 }); }
        light(p.x, p.y, 90 * unit, 0.8);
      }
    };
  }
});
