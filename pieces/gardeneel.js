/* GARDEN EEL — 砂から生えたチンアナゴの群れ。海と砂はシェーダー、体とエイは 2D キャンバス、漂う餌と舞う砂は光の層 */
PULSE.piece('gardeneel', {
  pal: ['#02080f', '#06303f', '#2b9aa8', '#d8b98a', '#ff8426', '#fff4de', '#17120f', '#ff6f7d'],
  look: { bloom: 0.6, thr: 0.8, grain: 0.03, vig: 0.34, emit: 0.1 },
  music: { mood: 'deep', touch: 'mallet' },
  ink: true,
  ctl: [
    { k: 'eels', label: 'EELS', v: 0.6 },
    { k: 'tide', label: 'TIDE', v: 0.4 },
    { k: 'ray', label: 'RAY', act: true }
  ],
  frag: `
uniform float uHor;   // 砂の始まる高さ（0..1）
uniform vec4 uRay;    // エイの影: x, y, 半径, 濃さ
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float asp = uRes.x / uRes.y, x = (uv.x - .5) * asp;
  /* 水: 上ほど明るく、斜めの光が差す */
  float up = sat(1. - uv.y / uHor);
  vec3 w = mix(uPal[2] * .16, uPal[1] * 1.1, sat(up * 1.4)) + uPal[2] * .14 * up * up;
  float sl = x * 5. + uv.y * 2.2;
  w += uPal[2] * .22 * pow(n2(vec2(sl, uT * .12)), 3.) * sat(1.1 - uv.y * 1.3);
  /* 遠くの珊瑚の影を 2 枚 */
  float h1 = .015 + .11 * fbm2(vec2(x * 3.2 + 4., 1.)) + .035 * n2(vec2(x * 24., 3.));
  float h2 = .11 * fbm2(vec2(x * 4.6 + 19., 7.)) + .03 * n2(vec2(x * 38., 9.));
  w = mix(w, uPal[2] * .1 + uPal[7] * .03, smoothstep(0., .012, uv.y - uHor + h1));
  vec3 cor = mix(uPal[7], uPal[4], smoothstep(.4, .6, n2(vec2(x * 5., 2.))));
  float tex = fbm2(vec2(x * 34., uv.y * 46.)), lift = sat((uv.y - uHor + h2) / max(h2, .01));
  w = mix(w, uPal[1] * .5 + cor * (.02 + .2 * tex * tex) * (1.25 - lift), smoothstep(0., .008, uv.y - uHor + h2 - .012));
  /* 砂: 奥へ縮む座標で、さざ波の筋と光の網 */
  float v = max((uv.y - uHor) / (1. - uHor), 0.), k = 1. / (v + .16);
  vec2 q = vec2(x * k * 1.5, k * 2.4);
  float rip = sin(q.y * 9. + 3.5 * fbm2(q * vec2(.9, 1.3)) + q.x * 1.2) * .5 + .5;
  float net = pow(sat(1. - voro(q * 1.5 + vec2(uT * .1, uT * .06)).y * 2.6), 5.);
  vec3 s = uPal[3] * (.055 + .12 * v + (.05 + .07 * v) * rip * smoothstep(0., .25, v));
  s *= .8 + .4 * n2(xy * .5);
  s += (uPal[3] * .5 + uPal[2] * .5) * net * (.05 + .13 * v);
  s = mix(uPal[2] * .13, s, smoothstep(0., .4, v));
  vec2 d = (xy - uRay.xy) / vec2(uRay.z, uRay.z * .34);
  s *= 1. - uRay.w * smoothstep(1.3, .4, length(d));
  vec3 c = mix(w, s, smoothstep(-.004, .008, uv.y - uHor));
  /* 指のまわりに、灯りのような明るさ */
  float pr = length((xy - uPtr.xy) / (min(uRes.x, uRes.y) * .28));
  c += (uPal[5] * .10 + c * 1.2) * exp(-pr * pr * 2.2) * uPtr.w;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var c = S.c, g = S.g, W = S.W, H = S.H, TAU = Math.PI * 2;
    var hor = H > W ? 0.3 : 0.33, U = Math.sqrt(W * H) * 0.4, N = 13, MAX = 105;
    var eels = [], puffs = [], food = [], ray = null, nextRay = 9, rayU = [0, 0, 1, 0], tideT = S.rand(0.6, 1.2);
    var px = new Float32Array(N + 1), py = new Float32Array(N + 1), nx = new Float32Array(N + 1), ny = new Float32Array(N + 1), hw = new Float32Array(N + 1);
    var i, j, tries;

    /* 砂の上に、間をあけて穴を並べる（奥ほど小さい） */
    for (i = 0, tries = 0; i < MAX && tries < 6000; tries++) {
      var z = Math.pow(Math.random(), 0.8), s = 0.26 + 0.74 * z;
      var x = S.rand(-0.02, 1.02) * W, y = H * (hor + 0.05 + (0.97 - hor - 0.05) * z), ok = true;
      for (j = 0; j < eels.length && ok; j++) {
        var o = eels[j], dx = o.x - x, dy = (o.y - y) * 2.2, m = U * 0.24 * Math.min(o.s, s);
        if (dx * dx + dy * dy < m * m) ok = false;
      }
      if (!ok) continue;
      i++;
      var kind = Math.random() < 0.36 ? 1 : 0, len = U * s * S.rand(0.74, 1.08), fog = 0.62 * Math.pow(1 - z, 1.4), spots = [];
      if (!kind) for (j = 0; j < 30; j++) spots.push(S.rand(0.1, 1), S.rand(-0.7, 0.7), S.rand(0.09, 0.2));
      eels.push({ x: x, y: y, s: s, len: len, w: U * s * (kind ? 0.036 : 0.033), kind: kind, id: i, ph: S.rand(0, TAU),
        out: S.rand(0.5, 1), top: 1, hide: 0, peek: 0, trig: -1, pow: 0, face: 0, near: [], spots: spots, peck: 0, shy: S.rand(0.7, 1.5),
        base: S.mixc(kind ? 4 : 5, 2, fog), band: S.mixc(5, 2, fog), dark: S.mixc(6, 1, fog), shade: S.mixc(kind ? 6 : 1, 1, 0.4, 0.44), lit: S.mixc(5, 2, fog, 0.55) });
    }
    eels.sort(function (a, b) { return a.y - b.y; });
    for (i = 0; i < eels.length; i++) for (j = 0; j < eels.length; j++) {
      if (i !== j && Math.hypot(eels[i].x - eels[j].x, (eels[i].y - eels[j].y) * 2) < U * 0.5 * eels[i].s) eels[i].near.push(eels[j]);
    }
    for (i = 0; i < 130; i++) food.push({ x: S.rand(0, W), y: S.rand(0, H * 0.85), z: S.rand(0.3, 1), ph: S.rand(0, TAU) });

    function scare(e, delay, pw) { if (e.trig < 0 && e.hide <= 0) { e.trig = delay; e.pow = pw; } else if (e.hide > 0) e.hide = Math.max(e.hide, pw * e.shy); }
    /* 穴から頭までの線と、指との近さ */
    function distTo(e, x, y) {
      var t = Math.max(0, Math.min(1, (e.y - y) / (e.len * 0.9)));
      return Math.hypot(e.x - x, e.y - t * e.len * 0.9 - y);
    }
    function touch(x, y, R, pw) {
      for (var i = 0; i < eels.length; i++) { var d = distTo(eels[i], x, y); if (d < R) scare(eels[i], d / R * 0.22, pw); }
    }
    function puff(x, y, s, n) {
      for (var i = 0; i < n && puffs.length < 260; i++) puffs.push({ x: x + S.rand(-0.05, 0.05) * U * s, y: y, vx: S.rand(-0.16, 0.16) * U * s, vy: -S.rand(0.04, 0.24) * U * s, r: S.rand(0.02, 0.055) * U * s, a: 1 });
    }
    function sendRay() {
      if (ray) return;
      var d = Math.random() < 0.5 ? 1 : -1;
      ray = { d: d, x: d > 0 ? -U * 0.8 : W + U * 0.8, y: H * S.rand(0.21, 0.27), sy: H * S.rand(0.6, 0.78), ph: 0 };
    }

    function side(k, f) { c.lineTo(px[k] + nx[k] * hw[k] * f, py[k] + ny[k] * hw[k] * f); }
    function drawEel(e, tide) {
      var L = e.len * (e.out + e.peck * 0.05), w = e.w, k, a, t, u = e.face;
      c.fillStyle = 'rgba(8,10,12,0.5)';
      c.beginPath(); c.ellipse(e.x, e.y, w * 1.9, w * 0.75, 0, 0, TAU); c.fill();
      if (e.out < 0.015) return;
      /* 体: 流れに押されてしなり、頭だけ流れの来る方へ曲がる */
      var ds = L / N, x = e.x, y = e.y;
      for (k = 0; k <= N; k++) {
        t = (L - k * ds) / e.len;
        var hook = Math.max(0, 1 - t / 0.3); hook = hook * hook * (3 - 2 * hook);
        a = tide * 0.42 * Math.min(1, k / 5) * (1 - hook) + u * 1.42 * hook * Math.min(1, e.out * 1.7) + Math.sin(S.t * 1.15 + e.ph - k * 0.42) * 0.13 * Math.min(1, k / 4);
        px[k] = x; py[k] = y; nx[k] = Math.cos(a); ny[k] = Math.sin(a);
        hw[k] = w * (1.02 - 0.2 * k / N) * (k === N ? 0.62 : k === N - 1 ? 1.08 : 1);
        x += Math.sin(a) * ds; y -= Math.cos(a) * ds;
      }
      var tx = Math.sin(a), ty = -Math.cos(a);   // 頭の向き（nx,ny は体の右）
      /* 砂に落ちる影 */
      c.strokeStyle = 'rgba(2,10,16,0.26)'; c.lineWidth = w * 1.7; c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(e.x, e.y);
      for (k = 2; k <= N; k += 2) c.lineTo(e.x + (px[k] - e.x) * 0.5 + (e.y - py[k]) * 0.42, e.y - (e.y - py[k]) * 0.1);
      c.stroke();
      /* 輪郭 */
      c.beginPath(); c.moveTo(px[0] - nx[0] * hw[0], py[0] - ny[0] * hw[0]);
      for (k = 1; k <= N; k++) side(k, -1);
      var sx = px[N] + tx * w * 1.15, sy = py[N] + ty * w * 1.15;
      c.quadraticCurveTo(sx - nx[N] * w * 0.6, sy - ny[N] * w * 0.6, sx, sy);
      c.quadraticCurveTo(sx + nx[N] * w * 0.6, sy + ny[N] * w * 0.6, px[N] + nx[N] * hw[N], py[N] + ny[N] * hw[N]);
      for (k = N - 1; k >= 0; k--) side(k, 1);
      c.closePath(); c.fillStyle = e.base; c.fill();
      /* 模様は体についたまま、穴を出入りする */
      var n, f, q, b, r;
      if (e.kind) {
        c.fillStyle = e.band; c.beginPath();
        for (b = 0.13; b < L / e.len; b += 0.12) {
          for (n = 0; n < 2; n++) {
            f = (L - (b + n * 0.05) * e.len) / ds; k = Math.max(0, Math.min(N - 1, Math.floor(f))); q = Math.max(0, f - k);
            var mx = px[k] + (px[k + 1] - px[k]) * q, my = py[k] + (py[k + 1] - py[k]) * q, h = hw[k];
            if (!n) { c.moveTo(mx - nx[k] * h, my - ny[k] * h); c.lineTo(mx + nx[k] * h, my + ny[k] * h); }
            else { c.lineTo(mx + nx[k] * h, my + ny[k] * h); c.lineTo(mx - nx[k] * h, my - ny[k] * h); }
          }
          c.closePath();
        }
        c.fill();
      } else {
        c.fillStyle = e.dark; c.beginPath();
        for (n = -2; n < e.spots.length / 3; n++) {
          b = n < 0 ? (n < -1 ? 0.2 : 0.46) : e.spots[n * 3];
          f = (L - b * e.len) / ds; if (f < 0.2) continue;
          k = Math.min(N - 1, Math.floor(f)); q = f - k; r = n < 0 ? w * 0.74 : w * e.spots[n * 3 + 2];
          h = n < 0 ? 0 : e.spots[n * 3 + 1] * hw[k];
          mx = px[k] + (px[k + 1] - px[k]) * q + nx[k] * h; my = py[k] + (py[k + 1] - py[k]) * q + ny[k] * h;
          c.moveTo(mx + r, my); c.arc(mx, my, r, 0, TAU);
        }
        c.fill();
      }
      /* 根元ほど暗く沈める */
      var bg = c.createLinearGradient(0, e.y, 0, e.y - e.len * 0.62);
      bg.addColorStop(0, S.col(1, 0.72)); bg.addColorStop(1, S.col(1, 0));
      c.lineCap = 'butt'; c.strokeStyle = bg; c.lineWidth = w * 2.04;
      c.beginPath(); c.moveTo(px[0], py[0]); for (k = 1; k < N; k++) side(k, 0); c.stroke();
      /* 丸み: 片側に影、反対側に光 */
      c.lineCap = 'butt';
      c.strokeStyle = e.shade; c.lineWidth = w * 0.62; c.beginPath(); c.moveTo(px[0] + nx[0] * w * 0.68, py[0] + ny[0] * w * 0.68); for (k = 1; k <= N; k++) side(k, 0.68); c.stroke();
      c.strokeStyle = e.lit; c.lineWidth = w * 0.26; c.beginPath(); c.moveTo(px[0] - nx[0] * w * 0.5, py[0] - ny[0] * w * 0.5); for (k = 1; k <= N; k++) side(k, -0.5); c.stroke();
      /* 目と口。目は上になる側に付ける */
      var up = ny[N] > 0 ? -1 : 1, ex = px[N] + nx[N] * up * w * 0.16, ey = py[N] + ny[N] * up * w * 0.16;
      c.fillStyle = e.band; c.beginPath(); c.arc(ex, ey, w * 0.48, 0, TAU); c.fill();
      c.fillStyle = e.dark; c.beginPath(); c.arc(ex + tx * w * 0.08, ey + ty * w * 0.08, w * 0.34, 0, TAU); c.fill();
      if (e.s > 0.5) {
        c.fillStyle = S.col(5, 0.95); c.beginPath(); c.arc(ex - w * 0.08, ey - w * 0.13, w * 0.11, 0, TAU); c.fill();
        c.strokeStyle = e.dark; c.lineWidth = Math.max(0.8, w * 0.1); c.beginPath();
        c.moveTo(sx - nx[N] * up * w * 0.12, sy - ny[N] * up * w * 0.12); c.lineTo(px[N] + tx * w * 0.42 - nx[N] * up * w * 0.34, py[N] + ty * w * 0.42 - ny[N] * up * w * 0.34); c.stroke();
      }
      /* 穴の手前の砂 */
      c.fillStyle = S.mixc(3, 1, 0.5 + 0.2 * (1 - e.s)); c.beginPath(); c.ellipse(e.x, e.y + w * 0.35, w * 1.7, w * 0.55, 0, 0, Math.PI); c.ellipse(e.x, e.y + w * 0.35, w * 1.7, w * 0.2, 0, Math.PI, 0, true); c.fill();
    }

    function drawRay(r) {
      var s = U * 0.62, f = Math.sin(r.ph) * 0.3, d = r.d;
      c.save(); c.translate(r.x, r.y + Math.sin(r.ph) * s * 0.04); c.scale(d * s, s);
      c.strokeStyle = S.mixc(1, 2, 0.35); c.lineWidth = 0.022; c.lineCap = 'round';
      c.beginPath(); c.moveTo(-0.4, 0); c.quadraticCurveTo(-0.85, -0.05 - f * 0.2, -1.25, 0.05 + f * 0.25); c.stroke();
      /* 奥のひれ → 手前のひれと体 */
      c.fillStyle = S.mixc(1, 2, 0.3);
      c.beginPath(); c.moveTo(0.42, 0); c.quadraticCurveTo(0.2, -0.16, -0.08, -0.34 - f); c.quadraticCurveTo(-0.16, -0.12, -0.42, 0); c.fill();
      var gr = c.createLinearGradient(0, -0.1, 0, 0.42);
      gr.addColorStop(0, S.mixc(2, 1, 0.35)); gr.addColorStop(1, S.mixc(1, 0, 0.25));
      c.fillStyle = gr;
      c.beginPath(); c.moveTo(0.52, 0.01); c.quadraticCurveTo(0.36, -0.13, 0.1, -0.12); c.quadraticCurveTo(-0.2, -0.1, -0.44, 0);
      c.quadraticCurveTo(-0.24, 0.12, -0.16, 0.4 + f); c.quadraticCurveTo(0.16, 0.22 + f * 0.3, 0.52, 0.01); c.fill();
      c.fillStyle = S.col(5, 0.5); c.beginPath();
      for (var i = 0; i < 9; i++) { var qx = 0.2 - i * 0.055, qy = 0.02 + (i * 0.37 % 1) * (0.13 + f * 0.2); c.moveTo(qx + 0.013, qy); c.arc(qx, qy, 0.013, 0, TAU); }
      c.fill();
      c.fillStyle = S.col(5, 0.9); c.beginPath(); c.arc(0.36, -0.045, 0.018, 0, TAU); c.fill();
      c.restore();
    }

    return {
      frame: function (dt) {
        var i, k, e, n = Math.min(eels.length, Math.round(35 + S.k.eels * 70)), P = S.ptr, R = U * 0.42;
        tideT += dt * (0.08 + S.k.tide * 0.42);
        nextRay -= dt; if (nextRay <= 0) { sendRay(); nextRay = 34; }
        if (ray) {
          ray.x += ray.d * dt * (W + U * 1.6) / 11; ray.ph += dt * 2.1;
          if (ray.x < -U * 0.9 || ray.x > W + U * 0.9) ray = null;
        }
        rayU[3] += ((ray ? 0.62 : 0) - rayU[3]) * Math.min(1, dt * 3);
        if (ray) { rayU[0] = ray.x; rayU[1] = ray.sy; rayU[2] = U * 0.6; drawRay(ray); }
        for (k = 0; k < P.length; k++) touch(P[k].x, P[k].y, R * 0.8, 1.1);

        for (i = 0; i < eels.length; i++) {
          e = eels[i];
          var tide = Math.sin(tideT - e.x / W * 1.3 + e.s * 0.3); tide = tide * 1.7 / (1 + Math.abs(tide) * 0.7);
          if (ray && Math.abs(e.x - ray.x - ray.d * U * 0.12) < U * 0.42 && Math.abs(e.y - ray.sy) < H * 0.13) scare(e, 0.05, 1.4);
          if (e.trig >= 0) {
            e.trig -= dt;
            if (e.trig < 0) {
              /* 引っ込む。驚きは、弱まりながら隣へうつる */
              e.hide = e.pow * e.shy + 0.4; e.peek = S.rand(0.5, 1.8);
              if (e.out > 0.5 && e.id <= n) puff(e.x, e.y, e.s, 3);
              if (e.pow > 0.7) for (k = 0; k < e.near.length; k++) if (Math.random() < 0.45) scare(e.near[k], S.rand(0.08, 0.2), e.pow * 0.62);
            }
          }
          var to = 1;
          if (e.id > n || e.hide > 0) { to = 0; e.hide -= dt; }
          else if (e.peek > 0) { to = 0.24; if (e.out > 0.18) e.peek -= dt; }
          if (to < e.out) e.out += (to - e.out) * Math.min(1, dt * 11);
          else e.out = Math.min(to, e.out + dt * (0.16 + 0.5 * (to - e.out)) * (to < 1 ? 1.4 : 1));
          /* ふだんは流れの来る方を向き、近くに指があればそちらを見る */
          var look = -tide * 1.25;
          for (k = 0; k < P.length; k++) if (Math.hypot(P[k].x - e.x, P[k].y - e.y + e.len * 0.6) < R * 3.4) look = (P[k].x - e.x) / (U * 0.2);
          look = Math.max(-1, Math.min(1, look));
          e.face += (look - e.face) * Math.min(1, dt * 3.2);
          if (Math.random() < dt * 0.12) e.peck = 1;
          e.peck *= Math.pow(0.02, dt);
          if (e.out > 0.01 || e.id <= n) drawEel(e, tide);
        }

        /* 漂う餌と、舞い上がる砂 */
        var fl = Math.sin(tideT - 0.6);
        for (i = 0; i < food.length; i++) {
          var f = food[i];
          f.x += (fl * 46 * f.z + Math.sin(S.t * 0.5 + f.ph) * 7) * dt; f.y += Math.cos(S.t * 0.4 + f.ph * 2) * 6 * dt;
          for (k = 0; k < P.length; k++) { var dx = P[k].x - f.x, dy = P[k].y - f.y, d = Math.hypot(dx, dy) + 20; if (d < R * 1.5) { f.x += (dx * 0.4 - dy) / d * 90 * dt; f.y += (dy * 0.4 + dx) / d * 90 * dt; } }
          if (f.x < -10) f.x = W + 9; if (f.x > W + 10) f.x = -9; if (f.y < -10) f.y = H * 0.8; if (f.y > H * 0.9) f.y = 0;
          g.dot(f.x, f.y, 0.8 + f.z * f.z * 2, S.pal[5], 0.1 + 0.26 * f.z);
        }
        for (i = puffs.length - 1; i >= 0; i--) {
          var p = puffs[i]; p.a -= dt * 0.7; if (p.a <= 0) { puffs.splice(i, 1); continue; }
          p.x += p.vx * dt; p.y += p.vy * dt; p.vy += U * 0.08 * dt; p.vx *= 1 - dt; p.r += U * 0.03 * dt;
          g.dot(p.x, p.y, p.r, S.pal[3], p.a * 0.16);
        }
      },
      uniforms: function () { return { uHor: hor, uRay: rayU }; },
      down: function (p) { touch(p.x, p.y, U * 0.6, 2); if (p.y > H * hor) puff(p.x, p.y, 1.1, 16); },
      drag: function (p) { if (p.y > H * hor && Math.random() < 0.3) puff(p.x, p.y, 0.8, 2); },
      set: function (k) { if (k === 'ray') sendRay(); }
    };
  }
});
