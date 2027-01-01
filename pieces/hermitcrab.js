/* HERMIT CRAB — 貝を探すヤドカリ。砂と海は シェーダー、貝は開くときに 1 画素ずつ陰影をつけて絵にしておき、ヤドカリは 2D で描く */
PULSE.piece('hermitcrab', {
  /*     0 地      1 濡れた砂  2 砂      3 夜光虫    4 橙       5 生成り   6 珊瑚     7 菫 */
  pal: ['#05070d', '#2b2530', '#b08a68', '#2fd6d0', '#ff6a32', '#ffe9cc', '#e2486e', '#6d5fd0'],
  look: { bloom: 0.6, thr: 0.8, grain: 0.035, vig: 0.4 },
  music: { mood: 'night', touch: 'mallet' },
  ink: true,
  ctl: [
    { k: 'crabs', label: 'CRABS', v: 0.5 },
    { k: 'speed', label: 'SPEED', v: 0.45 }
  ],
  frag: `
uniform vec4 uHit[6];   // 貝の落ちた所: x, y, 経った秒, 強さ
float edge(float x) { return uRes.y * (.17 + .022 * sin(uT * .42) + .012 * sin(x * .006 + uT * .25) + .028 * n2(vec2(x * .006, uT * .07))); }
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float e = edge(xy.x), d = xy.y - e, dep = sat((uv.y - .15) / .85);
  /* 砂: 風の跡と粒。手前ほど大きく、月の側が明るい */
  vec2 q = vec2((uv.x - .5) * uRes.x / (.5 + dep), 260. * log(.35 + dep)) * .011;
  float rip = sin(q.y * 9. + 2.6 * fbm2(q * .8 + 3.) + q.x * .7);
  float big = fbm2(q * .55 + 1.);
  vec3 sand = mix(uPal[1] * .75, uPal[2] * .5, sat(.04 + .72 * big + .24 * rip)) * (.76 + .48 * n2(xy * .75));
  sand += uPal[5] * .16 * step(.985, h21(floor(xy / 1.5))) * big;
  sand *= mix(vec3(.62, .78, 1.15), vec3(1.05, .96, .88), sat(dep * 1.15));
  sand *= .68 + .75 * exp(-dot(p - vec2(-.1, .15), p - vec2(-.1, .15)) * .55);
  /* 波の引いたあとは濡れて暗く、海の光が映る */
  float wet = exp(-max(d, 0.) / (uRes.y * .07));
  sand = mix(sand, uPal[1] * .3 + uPal[3] * .05 * n2(vec2(xy.x * .03, xy.y * .1)), wet * .85);
  for (int i = 0; i < 6; i++) {
    vec4 h = uHit[i]; vec2 v = (xy - h.xy) * vec2(1., 1.9); float l = length(v), r = 30. + 190. * (1. - exp(-h.z * 2.2));
    float f = h.w * exp(-h.z * 1.3);
    sand += f * (uPal[3] * .5 * exp(-pow((l - r) / 13., 2.)) + uPal[3] * .18 * exp(-l * l / (r * r)));
  }
  /* 海: 波の背が青く光る */
  float y = max(-d, 0.) / uRes.y;
  float w1 = sn2(vec2(xy.x * .004, y * 34. + uT * .3)), w2 = sn2(vec2(xy.x * .011 + 4., y * 75. + uT * .5));
  vec3 sea = mix(uPal[0] * 1.5 + uPal[3] * .02, uPal[7] * .07, sat(y * 5.));
  sea += uPal[3] * (.35 * pow(sat(w1), 4.) + .25 * pow(sat(w2), 5.)) * (.35 + exp(-y * 14.));
  sea += uPal[5] * .5 * pow(sat(w2 * .6 + w1 * .5), 6.) * exp(-pow((uv.x - .42) * 6., 2.));
  vec3 c = mix(sand, sea, smoothstep(3., -3., d));
  float lace = n2(vec2(xy.x * .05, xy.y * .09 - uT * .3));
  c += (uPal[3] * .8 + uPal[5] * .15) * exp(-pow(d / (4. + 5. * lace), 2.)) * (.35 + .8 * lace);
  c += uPal[3] * .1 * exp(-abs(d) / 24.);
  return vec4(c, 1.);
}`,
  make: function (S) {
    var c = S.c, g = S.g, W = S.W, H = S.H, TAU = Math.PI * 2, rnd = S.rand, pal = S.pal, i, j, k;
    var U = Math.sqrt(W * H) * (W > H ? 0.055 : 0.07), TOP = H * 0.3, BOT = H * 0.95, MAX = 1.35, MIN = 0.55;
    function depth(y) { return 0.66 + 0.5 * (y - TOP) / (BOT - TOP); }

    /* ---- 貝の絵。螺層を楕円玉の積み重ねとみて、面の向きから陰影をつける */
    var PX = 84, OX = 2.55, OY = 2.5, SW = Math.round(PX * 4), SH = Math.round(PX * 3.6);
    /* q=巻きの縮み n=巻き数 h=高さ gap=段の間 sz=大きさ 模様(0 縦縞 1 帯 2 ぶち) 地の色 模様の色 */
    var KIND = [
      [0.68, 6, 0.72, 0.66, 0.92, 0, 5, 6], [0.8, 9, 0.56, 0.5, 0.74, 1, 5, 7], [0.5, 5, 0.86, 0.6, 1, 2, 5, 4],
      [0.66, 6, 0.74, 0.7, 0.92, 1, 6, 5], [0.79, 9, 0.56, 0.52, 0.74, 0, 4, 5], [0.52, 5, 0.86, 0.6, 1, 0, 7, 5], [0.67, 6, 0.72, 0.68, 0.92, 1, 3, 5]
    ];
    var art = KIND.map(function (K) {
      var cv = document.createElement('canvas'), x = cv.getContext('2d'), im, D, n = K[1], w = [], d = [], i, k, ix, iy; cv.width = SW; cv.height = SH;
      im = x.createImageData(SW, SH); D = im.data;
      for (k = 0; k < n; k++) { w.push(K[4] * Math.pow(K[0], k)); d.push(k ? d[k - 1] + K[3] * w[k - 1] * 0.95 : 0); }
      var ax = -0.78, ay = -0.625, bx = 0.625, by = -0.78, base = pal[K[6]], mark = pal[K[7]];
      for (iy = 0; iy < SH; iy++) for (ix = 0; ix < SW; ix++) {
        var X = (ix + 0.5) / PX - OX, Y = (iy + 0.5) / PX - OY, a = X * ax + Y * ay, b = X * bx + Y * by, prev = 9, o = (iy * SW + ix) * 4;
        for (k = 0; k < n; k++) {
          var u = (a - d[k] - 0.16 * b) / (K[2] * w[k]), v = b / w[k], r2 = u * u + v * v;
          if (r2 >= 1) { prev = r2; continue; }
          var z = Math.sqrt(1 - r2), nx = u * ax + v * bx, ny = u * ay + v * by, lon = Math.asin(Math.max(-1, Math.min(1, v / Math.sqrt(1 - u * u + 1e-4))));
          var lit = Math.max(0, nx * -0.3 + ny * -0.72 + z * 0.62), bounce = Math.max(0, ny) * 0.16, t;
          if (K[5] === 0) t = Math.sin(lon * 7 + u * 2.2 + k * 1.3) > 0.15 ? 0.95 : 0;
          else if (K[5] === 1) t = Math.abs(u - 0.15) < 0.17 || Math.abs(u + 0.5) < 0.09 ? 0.95 : 0;
          else t = Math.sin(lon * 9 + k) * Math.sin(u * 8 + lon * 2) > 0.3 ? 0.85 : 0;
          var rib = 0.9 + 0.1 * Math.sin(lon * 34 + u * 3), ao = k ? 0.35 + 0.65 * Math.min(1, (prev - 1) * 1.5) : 1, sp = Math.pow(Math.max(0, nx * -0.3 + ny * -0.56 + z * 0.78), 26) * 0.55;
          for (i = 0; i < 3; i++) {
            var q = (base[i] + (mark[i] - base[i]) * t) * (0.06 + 0.92 * lit) * rib * ao + bounce * pal[2][i] * 0.5 + sp + pal[3][i] * 0.16 * Math.pow(1 - z, 3);
            D[o + i] = 255 * Math.pow(Math.min(1, q), 1 / 2.2);
          }
          D[o + 3] = 255 * Math.min(1, (1 - Math.sqrt(r2)) * w[k] * PX * 0.7);
          break;
        }
      }
      x.putImageData(im, 0, 0);
      /* 口 */
      x.translate(OX * PX, OY * PX); x.scale(PX, PX); x.translate(0.42, 0.34); x.rotate(-0.75);
      x.fillStyle = S.mixc(5, K[6], 0.25); x.beginPath(); x.ellipse(0, 0, 0.56, 0.42, 0, 0, TAU); x.fill();
      var gr = x.createRadialGradient(-0.12, -0.05, 0.04, 0, 0, 0.5); gr.addColorStop(0, S.col(0, 1)); gr.addColorStop(0.6, S.mixc(0, 6, 0.3)); gr.addColorStop(1, S.mixc(6, 5, 0.3));
      x.fillStyle = gr; x.beginPath(); x.ellipse(0, 0, 0.47, 0.33, 0, 0, TAU); x.fill();
      return cv;
    });

    /* ---- 小石とヒトデ */
    var bed = document.createElement('canvas'), bs = Math.min(2, window.devicePixelRatio || 1); bed.width = W * bs; bed.height = H * bs;
    (function () {
      var x = bed.getContext('2d'), n = Math.min(150, 40 + W * H / 9000); x.scale(bs, bs);
      for (i = 0; i < n; i++) {
        var py = TOP + Math.pow(i / n, 1.1) * (H - TOP), px = rnd(0, W), r = U * depth(py) * (i % 17 === 5 ? rnd(0.22, 0.4) : rnd(0.03, 0.11));
        x.fillStyle = 'rgba(3,4,9,0.5)'; x.beginPath(); x.ellipse(px + r * 0.35, py + r * 0.35, r * 1.15, r * 0.7, 0, 0, TAU); x.fill();
        var q = x.createRadialGradient(px - r * 0.3, py - r * 0.4, 0, px, py, r * 1.1), m = [2, 7, 3][i % 3];
        q.addColorStop(0, S.mixc(m, 5, 0.3)); q.addColorStop(0.5, S.mixc(1, m, 0.3)); q.addColorStop(1, S.mixc(1, 0, 0.6));
        x.fillStyle = q; x.beginPath(); x.ellipse(px, py, r, r * 0.72, rnd(-0.3, 0.3), 0, TAU); x.fill();
      }
      for (i = 0; i < 4; i++) {
        var sy = rnd(0.42, 0.95) * H, sx = (i + rnd(0.2, 0.8)) / 4 * W, R = U * depth(sy) * 0.55, a0 = rnd(0, 6);
        for (k = 0; k < 3; k++) {
          x.beginPath();
          for (j = 0; j < 50; j++) { var a = j / 50 * TAU, m2 = R * (0.34 + 0.66 * Math.pow(Math.abs(Math.cos(a * 2.5)), 2.6)) * (1 - k * 0.14); x.lineTo(sx + (k ? 0 : R * 0.16) + Math.cos(a + a0) * m2, sy + (k ? -k * 1.5 : R * 0.18) + Math.sin(a + a0) * m2 * 0.62); }
          x.closePath(); x.fillStyle = k ? S.mixc(6, k === 1 ? 0 : 4, k === 1 ? 0.5 : 0.3, 0.9) : 'rgba(3,4,9,0.5)'; x.fill();
        }
      }
    })();

    /* ---- 貝とヤドカリ。s.own=入っている者 s.by=次に入るつもりの者 */
    var shells = [], crabs = [], marks = [], mi = 0, hits = [], hu = new Float32Array(24), press = {}, furrow = [], list = [], seaNext = 3, puffs = [];
    function shell(x, y, r, drop) { var s = { x: x, y: y, r: r, kind: Math.floor(rnd(0, KIND.length)), own: null, by: null, z: drop || 0, vz: 0, age: 0, dir: Math.random() < 0.5 ? 1 : -1, sink: 0, rock: 0, roll: 0, lit: 0 }; shells.push(s); return s; }
    function crab(x, y, r) {
      var s = shell(x, y, r), q = { x: x, y: y, sh: s, goal: null, dir: s.dir, f: s.dir, tx: x, ty: y, rest: rnd(0, 2), ph: rnd(0, 6), sd: rnd(0, 6), walk: 0, hide: 0, scare: 0, look: 0, hop: -1, hx: 0, hy: 0, stay: 0, leave: false, step: 0, v: rnd(0.85, 1.2), hue: rnd(0, 0.35), r: r };
      s.own = q; crabs.push(q); return q;
    }
    function count() { return Math.round((4 + S.k.crabs * 12) * Math.min(1.25, Math.max(0.75, W * H / 800000))); }
    /* 歩く先は、すいている所を選ぶ */
    function spot(q) {
      for (var t = 0, best = -1; t < 6; t++) {
        var x = rnd(0.07, 0.93) * W, y = rnd(TOP, BOT), m = 1e9;
        for (var o = 0; o < crabs.length; o++) if (crabs[o] !== q) m = Math.min(m, Math.hypot(crabs[o].x - x, (crabs[o].y - y) * 1.5), Math.hypot(crabs[o].tx - x, (crabs[o].ty - y) * 1.5));
        if (m > best) { best = m; q.tx = x; q.ty = y; }
      }
    }
    for (i = 0; i < count(); i++) { var q0 = crab((i + 0.5 + rnd(-0.3, 0.3)) / count() * W, TOP + ((i * 0.618) % 1) * (BOT - TOP), MIN + (MAX - 0.15 - MIN) * ((i * 0.382 + 0.2) % 1)); spot(q0); }
    shell(W * 0.5, H * 0.62, 1.15); shell(W * 0.25, H * 0.5, 0.9);
    for (i = 0; i < 500; i++) marks.push({ x: 0, y: 0, a: 0, r: 1 });
    function size(o) { return U * o.r * depth(o.y); }
    /* いまより少し大きい貝を探す。空きそうな貝（引っ越し前の誰かの貝）にも並ぶ */
    function seek(q) {
      var best = null, bd = 1e9, t;
      for (t = 0; t < shells.length; t++) {
        var s = shells[t], m = s.r / q.sh.r;
        if (s.by || s === q.sh || s.sink > 0 || m < 1.05 || m > 1.75 || s.own && !s.own.goal) continue;
        var d = Math.hypot(s.x - q.x, (s.y - q.y) * 1.5) * (1 + Math.abs(m - 1.25)); if (d < bd) { bd = d; best = s; }
      }
      if (best && bd < Math.max(W, H) * 0.42) { q.goal = best; best.by = q; q.stay = 0; q.rest = 0; }
    }
    function drop(q) { if (q.goal) { q.goal.by = null; q.goal = null; q.side = 0; } }
    function puff(x, y, n, v) { for (var t = 0; t < n; t++) { var a = rnd(0, TAU); puffs.push({ x: x, y: y, vx: Math.cos(a) * v * rnd(0.3, 1), vy: Math.sin(a) * v * 0.45 * rnd(0.3, 1) - v * 0.5, t: 0 }); } if (puffs.length > 160) puffs.splice(0, puffs.length - 160); }

    /* ---- 絵 */
    function drawShell(s, R, dx, dy, tilt) { c.save(); c.translate(dx, dy); c.rotate(tilt); c.scale(R / PX, R / PX); c.drawImage(art[s.kind], -OX * PX, -OY * PX); c.restore(); }
    function shadow(x, y, R, a) { c.fillStyle = 'rgba(2,3,8,' + a + ')'; c.beginPath(); c.ellipse(x, y, R * 1.35, R * 0.34, 0, 0, TAU); c.fill(); }
    var cD, cM, cL;
    function limb(x0, y0, x1, y1, x2, y2, w, far) {
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.lineTo(x2, y2);
      c.strokeStyle = S.col(0, 0.85); c.lineWidth = w + 0.05; c.stroke(); c.strokeStyle = far ? cD : cM; c.lineWidth = w; c.stroke();
      if (!far) { c.beginPath(); c.moveTo(x0, y0 - w * 0.22); c.lineTo(x1, y1 - w * 0.22); c.lineTo(x2 - w * 0.1, y2 - w * 0.3); c.strokeStyle = cL; c.lineWidth = w * 0.3; c.stroke(); }
      c.beginPath(); c.moveTo(x1 * 0.3 + x2 * 0.7, y1 * 0.3 + y2 * 0.7); c.lineTo(x2, y2); c.strokeStyle = S.col(5, far ? 0.35 : 0.85); c.lineWidth = w * 0.55; c.stroke();
    }
    function claw(x, y, a, r, open, far) {
      c.save(); c.translate(x, y); c.rotate(a);
      for (var t = 0; t < 2; t++) {
        c.fillStyle = t ? far ? cD : cM : S.col(0, 0.85); var m = t ? 0 : 0.03;
        c.beginPath(); c.ellipse(0, 0, r + m, r * 0.74 + m, 0, 0, TAU); c.fill();
        for (var h = -1; h <= 1; h += 2) { c.save(); c.translate(r * 0.55, h * r * 0.22); c.rotate(h * (0.1 + open)); c.beginPath(); c.moveTo(-r * 0.3, -h * r * 0.2 - m * h); c.quadraticCurveTo(r * 0.5, h * (r * 0.75 + m), r * 1.15 + m, h * -r * 0.05); c.quadraticCurveTo(r * 0.5, h * (r * 0.1 - m), -r * 0.3, -h * r * 0.2); c.fill(); c.restore(); }
      }
      if (!far) { c.fillStyle = cL; c.beginPath(); c.ellipse(-r * 0.1, -r * 0.32, r * 0.6, r * 0.2, -0.1, 0, TAU); c.fill(); c.fillStyle = S.col(5, 0.7); for (t = 0; t < 5; t++) { c.beginPath(); c.arc(-r * 0.45 + t * r * 0.26, r * 0.12 * Math.sin(t * 2.4), r * 0.07, 0, TAU); c.fill(); } }
      c.restore();
    }
    /* 体。原点は貝の中心、1 = 貝の半径、地面は y=0.86 */
    function drawBody(q, bare) {
      var e = 1 - q.hide, sx = -0.62 * q.hide, t, ph = q.ph, gy = 0.86, am = 0.24 * q.walk, tap = q.stay > 0 ? 1 : 0;
      cD = S.mixc(4, 0, 0.62); cM = S.mixc(4, 6, q.hue); cL = S.mixc(4, 5, 0.5, 0.8); c.lineCap = 'round'; c.lineJoin = 'round';
      function leg(rx, off, far) { var f = ph + off, fx = sx + 0.55 + (rx - 0.55) * (0.35 + 0.65 * e) + Math.cos(f) * am, fy = gy - Math.max(0, -Math.sin(f)) * 0.2 * q.walk - 0.25 * q.hide, hx = sx + 0.78, hy = 0.42; limb(hx, hy, (hx + fx) / 2 + 0.14, Math.min(hy, fy) - 0.1 - 0.1 * e + (far ? 0.02 : 0.08), fx, fy, far ? 0.13 : 0.16, far); }
      leg(1.95, 2.2, true); leg(1.5, 5.3, true);
      if (bare) for (t = 7; t >= 0; t--) { var ba = 0.4 + t * 0.32; c.fillStyle = S.mixc(6, 5, 0.35 + 0.05 * t); c.beginPath(); c.arc(0.62 - Math.sin(ba) * t * 0.12, 0.35 - (1 - Math.cos(ba)) * t * 0.055 + t * 0.03, 0.34 - t * 0.03, 0, TAU); c.fill(); }
      claw(sx + 1.5 - 0.3 * q.hide, 0.3 + 0.05 * Math.sin(S.t * 1.3 + q.sd) + tap * 0.12 * Math.sin(S.t * 7), 0.35, 0.17, 0.15, true);
      /* 胴 */
      c.fillStyle = S.col(0, 0.85); c.beginPath(); c.ellipse(sx + 0.85, 0.34, 0.45, 0.31, -0.12, 0, TAU); c.fill();
      c.fillStyle = cM; c.beginPath(); c.ellipse(sx + 0.85, 0.34, 0.42, 0.28, -0.12, 0, TAU); c.fill();
      c.fillStyle = cL; c.beginPath(); c.ellipse(sx + 0.86, 0.22, 0.27, 0.1, -0.12, 0, TAU); c.fill();
      /* 触角と目 */
      var nod = 0.05 * Math.sin(S.t * 1.7 + q.sd), lk = q.look * 0.2;
      for (t = 0; t < 2; t++) {
        c.strokeStyle = cM; c.lineWidth = 0.035; c.beginPath(); c.moveTo(sx + 1.15, 0.2);
        c.quadraticCurveTo(sx + 1.5, -0.55 - t * 0.2, sx + 1.15 + e * (1.1 - t * 0.35), -0.2 - e * (0.4 + t * 0.25) + 0.12 * Math.sin(S.t * 1.1 + t * 2 + q.sd)); c.stroke();
      }
      for (t = 0; t < 2; t++) {
        var ex = sx + 1.0 + t * 0.2 + nod, ey = 0.12 - (0.38 + lk - t * 0.05) * (0.3 + 0.7 * e);
        c.strokeStyle = S.col(0, 0.85); c.lineWidth = 0.13; c.beginPath(); c.moveTo(sx + 0.98 + t * 0.12, 0.2); c.lineTo(ex, ey); c.stroke(); c.strokeStyle = t ? cM : S.mixc(4, 5, 0.3); c.lineWidth = 0.085; c.stroke();
        c.fillStyle = S.col(5, 1); c.beginPath(); c.arc(ex, ey, 0.115, 0, TAU); c.fill(); c.fillStyle = S.col(0, 1); c.beginPath(); c.arc(ex + 0.025, ey, 0.085, 0, TAU); c.fill(); c.fillStyle = S.col(5, 1); c.beginPath(); c.arc(ex - 0.01, ey - 0.035, 0.03, 0, TAU); c.fill();
      }
      leg(1.7, 0, false); leg(1.22, 3.1, false);
      /* 大きいはさみ */
      var cx = sx + 1.42 - 0.38 * q.hide, cy = 0.46 - 0.12 * q.look + 0.04 * Math.sin(S.t * 1.1 + q.sd) - tap * 0.16 * Math.max(0, Math.sin(S.t * 6));
      limb(sx + 0.9, 0.42, sx + 1.12 - 0.1 * q.hide, 0.3, cx - 0.1, cy, 0.17, false);
      claw(cx, cy, 0.15 - 0.4 * q.look + q.hide * 0.9, 0.27, 0.12 + 0.16 * Math.max(0, Math.sin(S.t * 0.9 + q.sd)) + tap * 0.15, false);
    }
    function drawThing(o) {
      var s = o.sh || o, q = o.sh ? o : null, R = size(s), y = o.y;
      if (!q) {
        shadow(s.x, y, R * (1 - s.z / (H * 1.2)), 0.5 * (1 - s.sink)); c.save();
        if (s.sink > 0) { c.beginPath(); c.rect(s.x - R * 4, y - R * 6, R * 8, R * 6.05); c.clip(); }
        c.translate(s.x, y - s.z + s.sink * R * 2.6); c.scale(s.dir, 1); drawShell(s, R, 0, -0.8 * R, 0.12 * Math.sin(s.rock * 9) * Math.min(1, s.rock) + s.roll); c.restore(); return;
      }
      var fl = q.f < 0 ? Math.min(-0.25, q.f) : Math.max(0.25, q.f);
      if (q.hop >= 0) {   // 裸で乗り移る
        var u = q.hop, ez = u * u * (3 - 2 * u), bx = q.hx + (q.goal.x - q.hx) * ez, by = q.hy + (q.goal.y - q.hy) * ez;
        shadow(bx, by, R * 0.7, 0.4); c.save(); c.translate(bx, by - 0.86 * R - Math.sin(u * Math.PI) * R * 1.3); c.scale(fl * R, R); c.rotate(-0.25 * Math.sin(u * TAU)); drawBody(q, true); c.restore(); return;
      }
      shadow(q.x + R * 0.2 * fl, y, R * 1.15, 0.55);
      c.save(); c.translate(q.x, y - (0.86 + 0.02 * Math.sin(q.ph * 2) * q.walk) * R); c.scale(fl, 1);
      drawShell(s, R, 0, -0.1 * R * (1 - q.hide), 0.05 * Math.sin(q.ph) * q.walk - 0.06 * (1 - q.hide));
      c.scale(R, R); drawBody(q, false); c.restore();
    }

    return {
      frame: function (dt) {
        var sp = 0.45 + S.k.speed * 1.5, n = count(), i, k, q, s, id, free = 0, movers = 0, leaving = 0;
        while (crabs.length < n) { q = crab(Math.random() < 0.5 ? -U * 2 : W + U * 2, rnd(TOP, BOT), rnd(MIN, 0.75)); spot(q); q.rest = 0; }
        /* 波が、ときどき貝を置いていく */
        for (i = 0; i < shells.length; i++) if (!shells[i].own && !shells[i].sink) free++;
        seaNext -= dt * sp;
        if (seaNext < 0) { seaNext = rnd(4, 7); if (free < 4) { s = shell(rnd(0.12, 0.88) * W, H * 0.2, rnd(0.8, MAX + 0.1)); s.slide = TOP + rnd(0.02, 0.3) * (BOT - TOP); } }

        for (i = shells.length - 1; i >= 0; i--) {
          s = shells[i]; if (s.own) { s.age = 0; continue; }
          s.age += dt; s.rock = Math.max(0, s.rock - dt); s.lit = Math.max(0, s.lit - dt * 0.35);
          if (s.slide) { var go = s.slide - s.y; s.y += go * Math.min(1, dt * 0.9); s.roll = -go / U * 0.9; if (go < 2) { s.slide = 0; s.roll = 0; } }
          if (s.z > 0 || s.vz) { s.vz -= H * 9 * dt; s.z += s.vz * dt; if (s.z <= 0) { s.z = 0; if (s.vz < -H * 0.5) { s.vz *= -0.16; puff(s.x, s.y, 16, 120); s.rock = 1; } else s.vz = 0; } }
          if (!s.by && s.age > (s.r < 0.8 ? 12 : 34) || s.sink > 0) { s.sink += dt * 0.25; if (s.sink >= 1) shells.splice(i, 1); }
        }
        for (i = crabs.length - 1; i >= 0; i--) {
          q = crabs[i]; var R = size(q.sh), run = 0, gx = q.tx, gy = q.ty, scared = false; if (q.goal) movers++;
          for (id in press) { var f = press[id]; if (f.move > 14 && Math.hypot(f.x - q.x, (f.y - R - q.y) * 1.2) < R * 1.2 + U * 1.5) scared = true; }
          if (scared) q.scare = 1.3 + 0.3 * Math.sin(q.sd);
          q.scare -= dt; q.hide += ((q.scare > 0 && q.hop < 0 ? 1 : 0) - q.hide) * Math.min(1, dt * (q.scare > 0 ? 16 : 2.4));
          q.look += ((q.goal ? 1 : 0) - q.look) * Math.min(1, dt * 3);
          if (q.hop >= 0) {
            q.hop += dt * (0.55 + 0.35 * sp);
            if (q.hop >= 1) { s = q.goal; s.own = q; s.by = null; s.slide = 0; s.roll = 0; q.sh = s; q.x = s.x; q.y = s.y; q.dir = q.f = s.dir; q.goal = null; q.side = 0; q.hop = -1; q.stay = 0; q.rest = rnd(1, 2.5); q.cool = rnd(5, 11); spot(q); S.ping(q.x, q.y, 0.35); }
            continue;
          }
          q.cool = (q.cool || 0) - dt;
          if (q.leave) leaving++;
          /* 大きくなった者から去り、小さい新顔と入れ替わる */
          else if (i >= n || q.sh.r > 1.15 && q.cool < -12 && !q.goal && leaving < 1) { q.leave = true; leaving++; drop(q); }
          if (q.leave) { gx = q.x < W / 2 ? -U * 8 : W + U * 8; gy = q.y; if (q.x < -U * 3.5 || q.x > W + U * 3.5) { shells.splice(shells.indexOf(q.sh), 1); crabs.splice(i, 1); continue; } }
          else if (!q.goal && q.cool < 0 && q.x > 0 && q.x < W && movers < n * 0.45 && Math.random() < dt * 2.5) seek(q);
          if (q.goal) {
            s = q.goal; if (s.sink > 0 || shells.indexOf(s) < 0) { drop(q); continue; }
            /* 空いた貝なら手前に、まだ人のいる貝ならそのうしろに並んで待つ */
            var sd = s.own && s.own.side ? s.own.side : q.side || (q.x < s.x ? -1 : 1), SR = size(s);
            gx = s.x + sd * (SR * 1.5 + R * 1.45); gy = s.y + 2;
            if (gx < R || gx > W - R) { if (s.own) { gx = s.x; gy += (s.y > (TOP + BOT) / 2 ? -1 : 1) * R * 1.6; } else { sd = -sd; gx = s.x + sd * (SR * 1.5 + R * 1.45); } } q.side = sd;
            gy = Math.max(TOP, Math.min(BOT, gy));
            if (Math.hypot(gx - q.x, gy - q.y) < R * 0.35) {
              q.dir = -sd;
              if (!s.own && !s.z && !s.slide && q.scare < 0) { if (!q.stay) s.rock = 1; q.stay += dt * sp; if (Math.random() < dt * 0.9) s.rock = 0.6; }
              if (q.stay > 2) { q.hop = 0; q.hx = q.x; q.hy = q.y; q.sh.own = null; q.sh.x = q.x; q.sh.y = q.y; q.sh.dir = q.dir; q.sh.age = 0; puff(q.x, q.y, 6, 60); continue; }
            } else run = 1.5;
          } else if (q.rest > 0) q.rest -= dt * sp;
          else if (Math.hypot(gx - q.x, gy - q.y) < R * 0.4) { q.rest = rnd(0.6, 3); spot(q); }
          else run = 1;
          if (q.hide > 0.3) run = 0;
          /* ほかの者をよける */
          var vx = 0, vy = 0, d = Math.hypot(gx - q.x, gy - q.y) || 1;
          if (run) { vx = (gx - q.x) / d; vy = (gy - q.y) / d; }
          for (k = 0; k < crabs.length; k++) { var o = crabs[k]; if (o === q || o.hop >= 0) continue; var dx = q.x - o.x, dy = (q.y - o.y) * 1.45, dd = Math.hypot(dx, dy) || 1, mn = (R + size(o.sh)) * (q.goal === o.sh ? 0.95 : 1.5); if (dd < mn) { var fo = (mn - dd) / mn * 2.2 * (q.hide > 0.3 ? 0 : 1); vx += dx / dd * fo; vy += dy / dd * fo * 0.7; } }
          var v = U * 0.95 * sp * q.v * (run || 0.6), m = Math.hypot(vx, vy); if (m > 1) { vx /= m; vy /= m; m = 1; }
          if (m < 0.06) m = 0;
          q.walk += ((m ? 1 : 0) - q.walk) * Math.min(1, dt * 6);
          if (m) { q.x += vx * v * dt; q.y = Math.max(TOP, Math.min(BOT, q.y + vy * v * 0.8 * dt)); q.ph += v * m * dt / R * 5.5; if (run && Math.abs(vx) > 0.15) q.dir = vx > 0 ? 1 : -1; }
          q.f += (q.dir - q.f) * Math.min(1, dt * 7);
          q.step += v * m * dt;
          if (q.step > R * 0.3) { q.step = 0; for (k = 0; k < 2; k++) { var M = marks[mi = (mi + 1) % marks.length]; M.x = q.x + q.dir * R * 0.9 + rnd(-2, 2); M.y = q.y + (k ? R * 0.14 : -R * 0.14); M.a = 1; M.r = R * 0.07; } }
          q.sh.x = q.x; q.sh.y = q.y; q.sh.dir = q.dir;
        }

        c.drawImage(bed, 0, 0, W, H);
        /* 足あと。古いものから薄く */
        for (k = 0; k < 4; k++) {
          c.beginPath();
          for (i = 0; i < marks.length; i++) { var mk = marks[i]; if (!k) mk.a -= dt * 0.045; if (mk.a <= 0 || Math.min(3, Math.floor(mk.a * 4)) !== k) continue; c.moveTo(mk.x + mk.r, mk.y); c.ellipse(mk.x, mk.y, mk.r, mk.r * 0.6, 0, 0, TAU); }
          c.fillStyle = 'rgba(4,4,10,' + (0.13 + 0.15 * k) + ')'; c.fill();
        }
        /* 指でなぞった溝。夜光虫が光る */
        c.lineCap = 'round';
        for (i = furrow.length - 1; i >= 0; i--) {
          var w = furrow[i]; w.t += dt; if (w.t > 6) { furrow.splice(i, 1); continue; }
          var fa = Math.min(1, (6 - w.t) / 4), fw = U * 0.6 * depth(Math.max(TOP, w.y));
          c.strokeStyle = S.col(0, 0.5 * fa); c.lineWidth = fw; c.beginPath(); c.moveTo(w.px, w.py); c.lineTo(w.x, w.y); c.stroke();
          g.seg(w.px, w.py, w.x, w.y, Math.min(fw * 0.55, w.l + 4), pal[3], 0.55 * fa * fa * (0.8 + 0.2 * Math.sin(S.t * 2 + w.t * 5)), 1);
          for (k = 0; k < 2; k++) g.dot(w.x + w.s[k] * fw, w.y + w.s[k + 2] * fw * 0.7, 2.6, pal[k ? 5 : 3], 0.9 * fa * (0.5 + 0.5 * Math.sin(S.t * 1.6 + w.s[k] * 20)));
        }
        /* 奥から順に */
        list.length = 0; for (i = 0; i < shells.length; i++) if (!shells[i].own) list.push(shells[i]);
        for (i = 0; i < crabs.length; i++) list.push(crabs[i]);
        list.sort(function (a, b) { return a.y - b.y; });
        for (i = 0; i < list.length; i++) drawThing(list[i]);
        for (i = 0; i < shells.length; i++) { s = shells[i]; if (s.lit > 0) { R = size(s); g.dot(s.x, s.y - s.z - R * 0.7, R * 2.6, pal[3], 0.16 * s.lit); } }
        for (i = puffs.length - 1; i >= 0; i--) { var pf = puffs[i]; pf.t += dt; pf.vy += 260 * dt; pf.x += pf.vx * dt; pf.y += pf.vy * dt; if (pf.t > 0.7) { puffs.splice(i, 1); continue; } g.dot(pf.x, pf.y, 3.2, pal[i % 2 ? 2 : 3], 0.9 * (1 - pf.t / 0.7)); }
        for (id in press) g.dot(press[id].x, press[id].y, U * 1.5, pal[3], 0.16);
        hu.fill(0); for (i = 0; i < hits.length; i++) { var h = hits[i]; h.t += dt; hu[i * 4] = h.x; hu[i * 4 + 1] = h.y; hu[i * 4 + 2] = h.t; hu[i * 4 + 3] = 1; }
      },
      uniforms: function () { return { uHit: hu }; },
      down: function (p) {
        press[p.id] = { x: p.x, y: p.y, move: 0 };
        var y = Math.max(TOP, Math.min(BOT, p.y + U * 0.5)), near = null, nd = 1e9, t, emp = 0;
        hits.push({ x: p.x, y: y, t: 0 }); if (hits.length > 6) hits.shift();
        /* いちばん近いヤドカリに、ちょうどひとまわり大きい貝 */
        for (t = 0; t < crabs.length; t++) { var d = Math.hypot(crabs[t].x - p.x, crabs[t].y - y); if (!crabs[t].goal && crabs[t].hop < 0 && crabs[t].sh.r < 1.2 && d < nd) { nd = d; near = crabs[t]; } }
        for (t = 0; t < shells.length; t++) if (!shells[t].own && !shells[t].by && !shells[t].sink) { if (++emp > 7) shells[t].sink = 0.01; }
        var s = shell(p.x, y, near ? Math.min(MAX, near.sh.r * 1.25) : rnd(0.9, MAX), H * 0.22); s.vz = -H * 0.6; s.lit = 1;
        if (near) { near.cool = 0; near.goal = s; s.by = near; near.stay = 0; near.rest = 0; }
      },
      drag: function (p) {
        var q = press[p.id]; if (!q) return; var l = Math.hypot(p.x - q.x, p.y - q.y); if (l < 5) return;
        furrow.push({ px: q.x, py: q.y, x: p.x, y: p.y, l: l, t: 0, s: [rnd(-1, 1), rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)] }); if (furrow.length > 260) furrow.shift();
        q.x = p.x; q.y = p.y; q.move += l;
      },
      up: function (p) { delete press[p.id]; }
    };
  }
});
