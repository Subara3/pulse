/* BUBBLES — 水の底の穴から立ちのぼる泡。水・光の筋・水底は シェーダー、泡は光の線で 1 つずつ輪郭を描く。
   泡は上からの光で左上の縁が光り、底の穴の灯りで下の縁が珊瑚色に染まる */
PULSE.piece('bubbles', {
  pal: ['#020a10', '#06304a', '#0fa5a8', '#a4fff0', '#ff7d5a', '#fff7e6', '#ffd166'],
  look: { bloom: 0.85, thr: 0.62, grain: 0.03, vig: 0.36 },
  music: { mood: 'deep', touch: 'drop' },
  ctl: [
    { k: 'air', label: 'AIR', v: 0.5 },
    { k: 'drift', label: 'DRIFT', v: 0.4 }
  ],
  frag: `
uniform vec4 uVent[8];   // x, y, 勢い, 0
uniform vec4 uPop[8];    // x, 経った秒, 強さ, 0
uniform vec2 uGeo;       // 水面の高さ, 水底の高さ
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float u = min(uRes.x, uRes.y) / 720.;
  vec2 rq = xy / u;
  float bump = 0.;
  for (int i = 0; i < 8; i++) {
    vec4 q = uPop[i];
    if (q.z <= 0.) continue;
    float dx = abs(xy.x - q.x) - q.y * 130. * u;
    bump += q.z * exp(-q.y * 2.6) * exp(-dx * dx / (260. * u * u));
  }
  float sy = uGeo.x + (3.5 * sin(rq.x * .011 + uT * .8) + 2. * sin(rq.x * .029 - uT * 1.2) - 9. * bump) * u;
  float d = (xy.y - sy) / (uRes.y - sy);
  /* 水: 水面の近くは明るい青緑、深いほど暗い */
  vec3 c = mix(uPal[2] * .34 + uPal[1] * .55, uPal[1] * .8, smoothstep(0., .35, d));
  c = mix(c, uPal[0], smoothstep(.25, 1., d));
  /* 水面から斜めに差しこむ光の筋 */
  float q = rq.x + (xy.y - sy) / u * .42;
  float ray = smoothstep(.42, .78, fbm2(vec2(q * .0055, uT * .045))) * (.55 + .45 * n2(vec2(q * .035, uT * .25)));
  c += uPal[2] * ray * exp(-d * 2.4) * .17 + uPal[3] * ray * exp(-d * 5.) * .07;
  /* 水の中の濃淡 */
  c *= .8 + .45 * fbm2(rq * .004 + vec2(uT * .012, -uT * .02));
  if (xy.y < sy) {
    /* 水面を下から見上げる: 揺れる光の網 */
    float t = (sy - xy.y) / max(sy, 1.);
    vec2 sq = vec2(rq.x * .02 / (.45 + t * .9), 4.5 * sqrt(t));
    sq += .35 * vec2(sn2(sq * .7 + uT * .11), sn2(sq * .7 + 5. - uT * .09));
    float net = pow(sat(1. - voro(sq + vec2(uT * .05, -uT * .12)).y * 2.2), 4.) + .6 * pow(sat(1. - voro(sq * 1.7 - vec2(uT * .04, uT * .1) + 3.).y * 2.2), 4.);
    c = mix(uPal[2] * .4 + uPal[1] * .3, uPal[1] * .45, t);
    c += uPal[3] * net * .4 * (1. - t * .45);
  }
  float ln = abs(xy.y - sy);
  c += uPal[3] * exp(-ln / (3. * u)) * (.45 + 1.6 * bump) + uPal[5] * exp(-ln / u) * .35;
  /* 水底と、灯りのともった穴 */
  float fy = uGeo.y + (12. * sin(rq.x / 140. + 1.) + 6. * sin(rq.x / 53. + 4.)) * u;
  float bed = smoothstep(-1., 1.5, xy.y - fy);
  float peb = voro(rq * .045).x;
  vec3 bc = mix(uPal[0], uPal[1] * .35, fbm2(rq * .02 + 5.)) * (.5 + peb) + uPal[2] * .1 * exp(-max(xy.y - fy, 0.) / (4. * u));
  vec3 lamp = vec3(0.);
  for (int i = 0; i < 8; i++) {
    vec4 v = uVent[i];
    if (v.z <= 0.) continue;
    vec2 dv = (xy - v.xy) / u;
    /* 穴の灯りは水の中へ縦に長くにじむ */
    lamp += uPal[4] * v.z * (.12 * exp(-(dv.x * dv.x / 3000. + dv.y * dv.y / 26000.)) * step(dv.y, 30.)
                              + .22 * exp(-dot(dv, dv) / 2600.));
    bc += uPal[4] * v.z * (.42 * (.35 + peb) * exp(-dot(dv, dv) / 4200.) + 2.2 * exp(-(dv.x * dv.x / 260. + dv.y * dv.y / 30.)))
        + uPal[5] * v.z * .8 * exp(-(dv.x * dv.x / 120. + dv.y * dv.y / 12.));
  }
  c = mix(c + lamp, bc, bed);
  c += uPal[3] * exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / (8000. * u * u)) * uPtr.w * .07;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, unit = Math.min(W, H) / 720;
    var surfY = H * 0.085, floorY = H * 0.91;
    function floorAt(x) { var q = x / unit; return floorY + (12 * Math.sin(q / 140 + 1) + 6 * Math.sin(q / 53 + 4)) * unit; }
    var M = 420, bx = new Float32Array(M), by = new Float32Array(M), br = new Float32Array(M), bvx = new Float32Array(M), bvy = new Float32Array(M),
      bph = new Float32Array(M), bw = new Float32Array(M), bt = new Float32Array(M), st = new Uint8Array(M), kind = new Uint8Array(M), free = 0;
    /* 流れの格子（指が起こす） */
    var CS = 44, FW = Math.ceil(W / CS) + 1, FH = Math.ceil(H / CS) + 1, fu = new Float32Array(FW * FH), fv = new Float32Array(FW * FH);
    /* 水中の粒と、弾けたあとの細かい泡 */
    var NS = 120, sx = new Float32Array(NS), sy = new Float32Array(NS), ss = new Float32Array(NS);
    var NP = 180, qx = new Float32Array(NP), qy = new Float32Array(NP), qvx = new Float32Array(NP), qvy = new Float32Array(NP), ql = new Float32Array(NP), qh = 0;
    var rings = [], pops = [], popU = new Float32Array(32), ventU = new Float32Array(32), geo = [surfY, floorY];
    var vents = [], nV = Math.max(3, Math.min(7, Math.round(W / (200 * unit)))), t = 0, pingCool = 0, i;
    for (i = 0; i < nV; i++) {
      vents.push({ x0: (i + 0.5 + S.rand(-0.22, 0.22)) / nV * W, x: 0, y: 0, f: S.rand(0.05, 0.12), ph: S.rand(0, 6.28), amp: S.rand(14, 40) * unit,
        acc: 0, burst: 0, next: S.rand(2, 12), pow: 1, rate: S.rand(0.7, 1.3) });
    }
    for (i = 0; i < NS; i++) { sx[i] = S.rand(0, W); sy[i] = S.rand(surfY, floorY); ss[i] = S.rand(0.5, 1.5); }
    var CT = new Float32Array(25), SN = new Float32Array(25);
    for (i = 0; i <= 24; i++) { CT[i] = Math.cos(i / 24 * 6.28319); SN[i] = Math.sin(i / 24 * 6.28319); }
    var cTop = S.mix(3, 5, 0.45), cWarm = S.pal[4], cGold = S.pal[6], cFill = S.pal[2], cSnow = S.mix(2, 3, 0.5), cBody = S.mix(1, 2, 0.25);

    function emit(x, y, r, vx, vy, kd) {
      for (var n = 0; n < M; n++) { free = (free + 1) % M; if (!st[free]) break; }
      if (st[free]) return;
      var b = free;
      bx[b] = x; by[b] = y; br[b] = r; bvx[b] = vx; bvy[b] = vy; bph[b] = S.rand(0, 6.28); bw[b] = 0.6; bt[b] = 0; st[b] = 1; kind[b] = kd;
    }
    function size() { var q = Math.random(); return (q < 0.64 ? S.rand(2.4, 6) : q < 0.91 ? S.rand(7, 15) : S.rand(17, 30)) * unit; }
    function pop(b) {
      st[b] = 0;
      var pw = Math.min(1, br[b] / (20 * unit));
      pops.unshift({ x: bx[b], t: 0, a: 0.25 + pw }); if (pops.length > 8) pops.pop();
      for (var n = 0, m = 2 + Math.round(br[b] / (3 * unit)); n < m; n++) {
        qh = (qh + 1) % NP;
        qx[qh] = bx[b] + S.rand(-1, 1) * br[b]; qy[qh] = surfY + S.rand(1, 6) * unit;
        qvx[qh] = S.rand(-1, 1) * (40 + 90 * pw) * unit; qvy[qh] = S.rand(8, 60) * unit; ql[qh] = S.rand(0.5, 1.2);
      }
      if (pw > 0.45 && pingCool <= 0) { S.ping(bx[b], surfY, 0.2 + pw * 0.3); pingCool = 1.6; }
    }
    function flowAt(x, y) { return Math.max(0, Math.min(FW - 1, Math.round(x / CS))) + Math.max(0, Math.min(FH - 1, Math.round(y / CS))) * FW; }

    function step(dt) {
      var b, k, v, air = 0.35 + S.k.air * 1.5, drift = S.k.drift * 46 * unit;
      t += dt; pingCool -= dt;
      var dec = Math.pow(0.45, dt);
      for (k = 0; k < fu.length; k++) { fu[k] *= dec; fv[k] *= dec; }
      /* 穴はゆっくり横へずれ、ときどき勢いよく吹く */
      for (k = 0; k < nV; k++) {
        v = vents[k];
        v.x = v.x0 + Math.sin(t * v.f + v.ph) * v.amp; v.y = floorAt(v.x);
        v.next -= dt; if (v.next < 0) { v.next = S.rand(7, 16); v.burst = S.rand(1, 1.8); }
        v.burst -= dt;
        v.pow += ((v.burst > 0 ? 2.1 : 1) - v.pow) * Math.min(1, dt * 4);
        v.acc += dt * 8 * air * v.rate * (v.burst > 0 ? 4 : 1) * (0.6 + 0.4 * Math.sin(t * 1.7 + v.ph * 3));
        while (v.acc > 1) {
          v.acc -= 1;
          emit(v.x + S.rand(-7, 7) * unit, v.y - 2 * unit, v.burst > 0 && Math.random() < 0.4 ? S.rand(7, 20) * unit : size(), S.rand(-18, 18) * unit, -S.rand(30, 90) * unit, 0);
        }
      }
      for (b = 0; b < M; b++) {
        if (!st[b]) continue;
        var r = br[b], ru = r / unit, f = flowAt(bx[b], by[b]);
        var cur = drift * Math.sin(by[b] / (150 * unit) + t * 0.23) + drift * 0.5 * Math.sin(by[b] / (61 * unit) - t * 0.31 + bx[b] / (400 * unit));
        bph[b] += dt * (ru < 7 ? 6.5 - ru * 0.35 : 3.2);
        bw[b] *= Math.pow(0.25, dt);
        if (st[b] === 2) {
          /* 水面に浮いた泡: しばらく漂ってから弾ける */
          bt[b] -= dt;
          bvx[b] += (cur * 0.6 + fu[f] - bvx[b]) * Math.min(1, dt * 2);
          bx[b] += bvx[b] * dt; by[b] += (surfY + r * 0.62 - by[b]) * Math.min(1, dt * 10);
          if (bt[b] <= 0) pop(b);
          continue;
        }
        var vt = (30 + 27 * Math.sqrt(ru)) * unit;
        var zig = ru < 7 ? Math.sin(bph[b]) * (20 + ru * 4) * unit : Math.sin(bph[b]) * 9 * unit;
        var k4 = Math.min(1, dt * 4);
        bvx[b] += (zig + cur + fu[f] - bvx[b]) * k4; bvy[b] += (-vt + fv[f] - bvy[b]) * k4;
        bx[b] += bvx[b] * dt; by[b] += bvy[b] * dt;
        if (bx[b] < -40 || bx[b] > W + 40 || by[b] > H + 40) { st[b] = 0; continue; }
        if (by[b] - r * 0.6 < surfY) { st[b] = 2; bt[b] = 0.25 + ru * 0.085 + Math.random() * 0.4; bw[b] = 1; }
      }
      /* 泡どうし: 重なったら押し合い、ときどきくっつく */
      var cap = 42 * unit;
      for (b = 0; b < M; b++) {
        if (!st[b]) continue;
        for (k = b + 1; k < M; k++) {
          if (!st[k]) continue;
          var dy = by[k] - by[b], rr = br[b] + br[k];
          if (dy > rr || dy < -rr) continue;
          var dx = bx[k] - bx[b], d2 = dx * dx + dy * dy;
          if (d2 > rr * rr * 0.81) continue;
          var a2 = br[b] * br[b] + br[k] * br[k];
          if (a2 < cap * cap && st[b] === 1 && st[k] === 1 && Math.random() < dt * 5) {
            var big = br[b] >= br[k] ? b : k, sm = big === b ? k : b, wq = br[sm] * br[sm] / a2;
            bx[big] += (bx[sm] - bx[big]) * wq; by[big] += (by[sm] - by[big]) * wq;
            br[big] = Math.sqrt(a2); bw[big] = 1; if (kind[sm]) kind[big] = 1; st[sm] = 0;
            if (sm === b) break;
          } else {
            var d = Math.sqrt(d2) || 1, ov = (rr * 0.9 - d) * 0.5 / d, mb = br[k] / rr;
            bx[b] -= dx * ov * mb * 2; by[b] -= dy * ov * mb * 2; bx[k] += dx * ov * (1 - mb) * 2; by[k] += dy * ov * (1 - mb) * 2;
          }
        }
      }
    }
    for (i = 0; i < 260; i++) step(1 / 30);

    function draw(b) {
      var x = bx[b], y = by[b], r = br[b], ru = r / unit;
      var dim = 0.5 + 0.5 * (1 - (y - surfY) / (floorY - surfY));
      var low = Math.max(0, 1 - (floorY - y) / (H * 0.45));
      var top = kind[b] ? cGold : cTop;
      if (ru < 3.4) { g.dot(x, y, r, top, 0.55 * dim, 0.25); g.dot(x - r * 0.3, y - r * 0.3, r * 0.45, S.pal[5], 0.7 * dim, 0.3); return; }
      var n = ru < 7 ? 8 : ru < 15 ? 12 : 24, stp = 24 / n;
      var sq = 0.1 * Math.min(1, ru / 18) + bw[b] * 0.1 * Math.sin(bph[b] * 2.3), big = Math.min(1, Math.max(0, (ru - 11) / 16));
      if (st[b] === 2) sq += 0.16;
      var ax = r * (1 + sq), ay = r * (1 - sq), w = (1.5 + ru * 0.07) * unit, px = 0, py = 0, ix = 0, iy = 0;
      /* 中は水より少し暗く、ふちへ向けて明るい */
      if (ru > 6) g.disc(x, y - (st[b] === 2 ? 0 : r * 0.14 * big), Math.min(ax, ay * (1 - 0.2 * big)) * 0.94, cBody, 0.3);
      g.dot(x, y, r * 1.05, cFill, 0.1 * dim, 0.9);
      for (var k = 0; k <= n; k++) {
        var ct = CT[k * stp], sn = SN[k * stp], wob = 1 + bw[b] * 0.09 * Math.cos(k * stp * 0.7854 + bph[b]);
        var ex = x + ct * ax * wob, ey = sn * ay * wob;
        if (ey > 0) ey *= 1 - 0.42 * big;
        ey += y;
        if (k) {
          var l = Math.max(0, -(ct * 0.55 + sn * 0.83)), wl = Math.max(0, sn * 0.95 - 0.2);
          g.seg(px, py, ex, ey, w, top, dim * (0.3 + 0.7 * l * l), 0.35);
          if (wl > 0) g.seg(px, py, ex, ey, w, cWarm, (0.2 + 0.6 * low) * wl, 0.35);
          /* 光の当たる側は、内側にもう 1 本重ねて厚みを出す */
          if (l > 0.25 && ru > 6) g.seg(ix, iy, x + (ex - x) * 0.84, y + (ey - y) * 0.84, w * 2.2, top, dim * 0.3 * l, 1);
        }
        px = ex; py = ey; ix = x + (ex - x) * 0.84; iy = y + (ey - y) * 0.84;
      }
      g.dot(x - ax * 0.4, y - ay * 0.44, r * 0.2, S.pal[5], 0.85 * dim, 0.5);
      g.dot(x + ax * 0.32, y + ay * 0.3 * (1 - 0.4 * big), r * 0.09, cWarm, 0.22 + 0.3 * low, 0.8);
    }

    return {
      frame: function (dt) {
        var k, b, p, ptrs = S.ptr;
        /* 押さえているあいだは、指の下から泡が湧き続ける */
        for (k = 0; k < ptrs.length; k++) {
          p = ptrs[k];
          if (Math.random() < dt * 22) emit(p.x + S.rand(-10, 10) * unit, p.y + S.rand(-10, 10) * unit, S.rand(2.5, 9) * unit, S.rand(-40, 40) * unit, -S.rand(10, 70) * unit, 1);
          g.dot(p.x, p.y, 60 * unit, cGold, 0.12);
        }
        step(dt);
        ventU.fill(0); popU.fill(0);
        for (k = 0; k < nV; k++) ventU.set([vents[k].x, vents[k].y, vents[k].pow, 0], k * 4);
        for (k = pops.length - 1; k >= 0; k--) {
          pops[k].t += dt;
          if (pops[k].t > 2) { pops.splice(k, 1); continue; }
          popU.set([pops[k].x, pops[k].t, pops[k].a, 0], k * 4);
        }
        for (k = 0; k < NS; k++) {
          var f = flowAt(sx[k], sy[k]);
          sx[k] += (fu[f] * 0.9 + S.k.drift * 30 * unit * Math.sin(sy[k] / (150 * unit) + t * 0.23)) * dt;
          sy[k] += (fv[f] * 0.9 + 5 * unit * ss[k]) * dt;
          if (sy[k] > floorY) { sy[k] = surfY + 4; sx[k] = S.rand(0, W); }
          if (sy[k] < surfY) sy[k] = surfY + 2;
          if (sx[k] < 0) sx[k] += W; else if (sx[k] > W) sx[k] -= W;
          g.dot(sx[k], sy[k], 1.3 * unit * ss[k], cSnow, 0.16);
        }
        for (b = 0; b < M; b++) if (st[b]) draw(b);
        /* 押したところから広がる輪 */
        for (k = rings.length - 1; k >= 0; k--) {
          var rg = rings[k]; rg.t += dt;
          if (rg.t > 0.9) { rings.splice(k, 1); continue; }
          var rad = (16 + 250 * rg.t * (1.6 - rg.t)) * unit, al = (1 - rg.t / 0.9) * 0.4;
          for (b = 0; b < 24; b++) g.seg(rg.x + CT[b] * rad, rg.y + SN[b] * rad, rg.x + CT[b + 1] * rad, rg.y + SN[b + 1] * rad, 2.5 * unit, cGold, al, 0.6);
        }
        for (k = 0; k < NP; k++) {
          if (ql[k] <= 0) continue;
          ql[k] -= dt; qvx[k] *= Math.pow(0.2, dt);
          qx[k] += qvx[k] * dt; qy[k] += qvy[k] * dt; qvy[k] -= 70 * unit * dt;
          if (qy[k] < surfY + unit) { qy[k] = surfY + unit; qvy[k] = 0; }
          g.dot(qx[k], qy[k], 1.5 * unit, cTop, Math.min(1, ql[k] * 2) * 0.6, 0.3);
        }
      },
      uniforms: function () { return { uVent: ventU, uPop: popU, uGeo: geo }; },
      down: function (p) {
        var b, k, v, n;
        rings.push({ x: p.x, y: p.y, t: 0 });
        /* 指のまわりの泡を押しのけ、そこから金色の泡がまとめて湧く */
        for (b = 0; b < M; b++) {
          if (!st[b]) continue;
          var dx = bx[b] - p.x, dy = by[b] - p.y, d = Math.hypot(dx, dy) || 1, R = 150 * unit;
          if (d < R) { var f = (1 - d / R) * 260 * unit / d; bvx[b] += dx * f; bvy[b] += dy * f; bw[b] = 1; }
        }
        for (n = 0; n < 22; n++) {
          var an = S.rand(0, 6.28), sp = S.rand(30, 170) * unit;
          emit(p.x + Math.cos(an) * 8 * unit, p.y + Math.sin(an) * 8 * unit, S.rand(3, 16) * unit, Math.cos(an) * sp, Math.sin(an) * sp - 30 * unit, 1);
        }
        /* 水底を押したら、いちばん近い穴が吹く */
        if (p.y > floorY - 50 * unit) {
          v = vents[0];
          for (k = 1; k < nV; k++) if (Math.abs(vents[k].x - p.x) < Math.abs(v.x - p.x)) v = vents[k];
          v.burst = 1.6; v.next = S.rand(8, 16);
        }
      },
      drag: function (p) {
        var sp = Math.hypot(p.vx, p.vy), lim = 520 * unit, s = sp > lim ? lim / sp : 1, vx = p.vx * s, vy = p.vy * s, R = 110 * unit;
        var ci = Math.round(p.x / CS), cj = Math.round(p.y / CS), n = Math.ceil(R / CS), i, j, b;
        for (j = cj - n; j <= cj + n; j++) for (i = ci - n; i <= ci + n; i++) {
          if (i < 0 || j < 0 || i >= FW || j >= FH) continue;
          var d = Math.hypot(i * CS - p.x, j * CS - p.y);
          if (d < R) { var w = (1 - d / R) * 0.5, q = j * FW + i; fu[q] += (vx * 0.7 - fu[q]) * w; fv[q] += (vy * 0.7 - fv[q]) * w; }
        }
        /* 指が通ったところの泡は、すぐに指の向きへ押される */
        for (b = 0; b < M; b++) {
          if (!st[b]) continue;
          var e = Math.hypot(bx[b] - p.x, by[b] - p.y);
          if (e < R * 0.8) { var m = (1 - e / (R * 0.8)) * 0.35; bvx[b] += (vx - bvx[b]) * m; bvy[b] += (vy - bvy[b]) * m; bw[b] = Math.max(bw[b], 0.7); }
        }
      }
    };
  }
});
