/* HOSE — 夕方の庭で暴れるホース。節をつないだ鎖の先に、噴く水の反動が後ろ向きにかかる。
   水は 1 瞬ごとに何本かの筋に分けて飛ばし、同じ筋の前後を光る線で結んで幕にする。
   池の水面は横 1 列の波として解き、庭の明かり・しぶきの霧・虹はシェーダーで描く */
(function () {
  var NC = 192;
  PULSE.piece('hose', {
    pal: ['#030805', '#12331c', '#ffd21e', '#ff5a36', '#58c83a', '#d9f7ff', '#ffb85c', '#2f8f9e'],
    look: { bloom: 0.75, thr: 0.62, grain: 0.035, vig: 0.34 },
    music: { mood: 'rain', touch: 'drop' },
    ink: true,
    tex: ['surf'],
    ctl: [
      { k: 'press', label: 'PRESSURE', v: 0.5 },
      { k: 'flow', label: 'FLOW', v: 0.6 },
      { k: 'spray', label: 'SPRAY', v: 0.45 }
    ],
    frag: `
uniform vec4 uP;   // 水面の高さ, 縮尺
vec4 sf(float x) {
  float f = clamp(x / uRes.x, 0., 1.) * ${NC - 1}., i = min(floor(f), ${NC - 2}.);
  return mix(texelFetch(u_surf, ivec2(int(i), 0), 0), texelFetch(u_surf, ivec2(int(i) + 1, 0), 0), f - i);
}
vec3 garden(vec2 xy) {
  float u = uP.y, up = sat(1. - xy.y / uP.x);
  vec2 q = xy / u;
  /* 生け垣のむこうの夕日 */
  vec2 sd = (xy - vec2(uRes.x * .72, uP.x * .62)) / uRes.y;
  float sun = exp(-dot(sd, sd) * 5.5);
  vec3 c = mix(uPal[1] * .55, uPal[0], up * .8) + uPal[6] * sun * .03 + uPal[7] * .03 * (1. - up);
  float lf = fbm2(q * .013), l2 = fbm2(q * .034 + 9.);
  c *= .5 + .9 * smoothstep(.3, .7, lf);
  c += uPal[4] * .03 * smoothstep(.45, .75, l2) * (.35 + sun);
  /* 葉のすき間からもれる丸い光 */
  for (int k = 0; k < 2; k++) {
    float s = k == 0 ? 92. : 57.;
    vec2 g = q / s + float(k) * 7.3, id = floor(g), f = fract(g) - .5;
    vec2 r = h22(id + float(k) * 31.);
    float rr = .16 + .2 * r.y, d = length(f - (r - .5) * .36);
    float on = step(.7, h21(id + 3.7)) * (.6 + .4 * sin(uT * .5 + r.x * 40.));
    c += mix(uPal[6], uPal[4], r.x * .7) * on * smoothstep(rr, rr - .07, d) * (.5 + 1.2 * d) * (.03 + .4 * sun) * (.4 + lf);
  }
  return c;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float u = uP.y;
  vec4 s = sf(xy.x);
  float sy = uP.x - s.r, below = smoothstep(-1., 1., xy.y - sy);
  float dep = max(xy.y - sy, 0.) / u, wet = s.g;
  float sl = (sf(xy.x + 16. * u).r - sf(xy.x - 16. * u).r) / (32. * u);
  vec2 q = xy;
  if (below > .5) q = vec2(xy.x + (sl * 22. + 11. * sn2(vec2(xy.x / u * .012, dep * .11 - uT * .7))) * u * (.3 + dep * .02), sy - dep * u * 2.2);
  vec3 c = garden(q);
  /* 霧と虹 */
  float hgt = max(uP.x - q.y, 0.) / uRes.y;
  float mist = (.12 + .88 * sat(wet)) * exp(-hgt * 6.) * (.4 + .9 * fbm2(q / u * .009 + vec2(uT * .05, uT * .09)));
  c += mix(uPal[5], uPal[6], .45) * mist * .09;
  float rr = length((q - vec2(uRes.x * .4, uP.x + uRes.y * .1)) / vec2(uRes.x * .46, uRes.y * .8)), b = (rr - .86) / .14;
  if (b > 0. && b < 1.) c += (.5 + .5 * cos(TAU * (vec3(.0, .33, .67) + .02 - (1. - b) * .82))) * sin(b * PI) * .13 * (.45 + .55 * fbm2(q / u * .006 - uT * .05)) * smoothstep(1., .1, hgt * 1.15);
  if (below > .5) {
    c = c * .7 + uPal[7] * .035 * exp(-dep * .012);
    c += (uPal[5] * .3 + uPal[6] * .3) * exp(-dep * .55) * (.35 + .65 * sat(wet + abs(sl) * 4.));
    float gl = sn2(vec2(xy.x / u * .022 + uT * .15, dep * .16 - uT * .8));
    c += uPal[6] * .1 * smoothstep(.55, .95, gl) * exp(-pow((uv.x - .72) * 3., 2.));
    c += uPal[5] * .07 * smoothstep(.6, 1., gl) * sat(wet);
  }
  vec2 d = (xy - uPtr.xy) / u;
  c += uPal[5] * uPtr.w * .035 * exp(-dot(d, d) / 5000.);
  return vec4(c, 1.);
}`,
    make: function (S) {
      var W = S.W, H = S.H, c = S.c, g = S.g, wide = W > H, u = Math.min(W, H) / 720 * (wide ? 1 : 1.35), i, j, k;
      var POOL = H * 0.85, PIPE = H * 0.075, NH = Math.max(3, Math.min(6, Math.round(W / (250 * u)))), NODE = 18, LEN = H * (wide ? 0.4 : 0.34) / (NODE - 1);
      var G = 620 * u, GH = 420 * u, SL = 150, NF = 9, STEP = 1 / 240;
      var hoses = [], surf = new Float32Array(NC * 4), hv = new Float32Array(NC), acc = 0, eacc = 0, T = 0;
      var COL = [2, 3, 4], uP = [POOL, u, 0, 0];
      /* しぶき */
      var MD = 1600, nd = 0, D = new Float32Array(MD * 6);
      function drop(x, y, vx, vy, r, k) { if (nd >= MD) return; D.set([x, y, vx, vy, r, k], nd * 6); nd++; }
      for (i = 0; i < NH; i++) {
        var h = { ax: W * (i + 0.5) / NH, x: new Float32Array(NODE), y: new Float32Array(NODE), ox: new Float32Array(NODE), oy: new Float32Array(NODE), col: COL[i % 3],
          w: S.rand(0.9, 1.1), ph: S.rand(0, 9), st: 1, boost: 0, own: null, hot: 0,
          sx: new Float32Array(SL * NF), sy: new Float32Array(SL * NF), svx: new Float32Array(SL * NF), svy: new Float32Array(SL * NF), on: new Uint8Array(SL * NF), age: new Float32Array(SL).fill(9), h: new Float32Array(SL), head: 0 };
        var an = S.rand(-0.5, 0.5);
        for (k = 0; k < NODE; k++) { h.x[k] = h.ox[k] = h.ax + Math.sin(an * k / NODE) * LEN * k; h.y[k] = h.oy[k] = PIPE + Math.cos(an) * LEN * k; }
        hoses.push(h);
      }
      function col(x) { return Math.max(1, Math.min(NC - 2, Math.round(x / W * (NC - 1)))); }
      function poke(x, v, wt) { var q = col(x); hv[q] += v; var a = Math.max(1, q - 3), b = Math.min(NC - 2, q + 3); hv[a] -= v * 0.5; hv[b] -= v * 0.5; surf[q * 4 + 1] = Math.min(1.4, surf[q * 4 + 1] + wt); }

      function hoseStep(h) {
        var n = NODE - 1, damp = Math.exp(-STEP * 1.5), k, it, dx, dy, d, f;
        var tx = h.x[n] - h.x[n - 2], ty = h.y[n] - h.y[n - 2], tl = Math.hypot(tx, ty) || 1;
        tx /= tl; ty /= tl;
        var thr = NODE * GH * (0.85 + S.k.press * 1.3 + h.boost * 0.6) * (h.own ? 0.25 : 1), wob = Math.sin(T * 1.7 + h.ph) * 0.35 + Math.sin(T * 0.63 + h.ph * 3) * 0.3;
        for (k = 1; k <= n; k++) {
          var vx = (h.x[k] - h.ox[k]) * damp, vy = (h.y[k] - h.oy[k]) * damp, sp = Math.hypot(vx, vy), lim = 820 * u * STEP;
          if (sp > lim) { vx *= lim / sp; vy *= lim / sp; }
          h.ox[k] = h.x[k]; h.oy[k] = h.y[k];
          var fx = 0, fy = GH;
          if (k === n) { fx = (-tx - ty * wob) * thr; fy += (-ty + tx * wob) * thr; }
          h.x[k] += vx + fx * STEP * STEP; h.y[k] += vy + fy * STEP * STEP;
        }
        /* つかまれているあいだは、先が指へ引かれ、届かなければ少し伸びる */
        var need = 1;
        if (h.own) {
          h.x[n] += (h.own.x - h.x[n]) * 0.022; h.y[n] += (h.own.y - h.y[n]) * 0.022;
          need = Math.max(1, Math.hypot(h.own.x - h.ax, h.own.y - PIPE) / (LEN * n) * 1.03);
        }
        h.st += (need - h.st) * 0.03;
        var L = LEN * h.st;
        for (k = 1; k < n; k++) {
          dx = (h.x[k - 1] + h.x[k + 1]) / 2 - h.x[k]; dy = (h.y[k - 1] + h.y[k + 1]) / 2 - h.y[k];
          f = 0.24; h.x[k] += dx * f; h.y[k] += dy * f;
          h.x[k + 1] -= dx * f * 0.5; h.y[k + 1] -= dy * f * 0.5;
          if (k > 1) { h.x[k - 1] -= dx * f * 0.5; h.y[k - 1] -= dy * f * 0.5; }
        }
        for (it = 0; it < 7; it++) {
          h.x[0] = h.ax; h.y[0] = PIPE; h.x[1] += (h.ax - h.x[1]) * 0.3;
          for (k = 1; k <= n; k++) {
            dx = h.x[k] - h.x[k - 1]; dy = h.y[k] - h.y[k - 1]; d = Math.hypot(dx, dy) || 1; f = (d - L) / d * 0.5;
            if (k === 1) { h.x[k] -= dx * f * 2; h.y[k] -= dy * f * 2; } else { h.x[k] -= dx * f; h.y[k] -= dy * f; h.x[k - 1] += dx * f; h.y[k - 1] += dy * f; }
          }
        }
        for (k = 1; k <= n; k++) {
          if (h.y[k] > POOL - 10 * u) h.y[k] = POOL - 10 * u;
          if (h.x[k] < 12 * u) h.x[k] = 12 * u; else if (h.x[k] > W - 12 * u) h.x[k] = W - 12 * u;
        }
      }
      function emit(h) {
        var n = NODE - 1, tx = h.x[n] - h.x[n - 2], ty = h.y[n] - h.y[n - 2], tl = Math.hypot(tx, ty) || 1, q = h.head = (h.head + 1) % SL;
        tx /= tl; ty /= tl; h.age[q] = 0; h.h[q] = h.hot;
        var v = (400 + S.k.press * 330 + h.boost * 220) * u, lm = function (a) { a = a / STEP * 0.18; return Math.max(-90 * u, Math.min(90 * u, a)); }, hx = lm(h.x[n] - h.ox[n]), hy = lm(h.y[n] - h.oy[n]);
        for (var f = 0; f < NF; f++) {
          var s = f / (NF - 1) - 0.5, sp = v * (1 + 0.07 * Math.sin(f * 2.4)) , a = s * (0.05 + S.k.spray * 0.3), z = q * NF + f, ca = Math.cos(a), sa = Math.sin(a);
          h.sx[z] = h.x[n] - ty * s * 9 * u; h.sy[z] = h.y[n] + tx * s * 9 * u;
          h.svx[z] = (tx * ca - ty * sa) * sp + hx; h.svy[z] = (tx * sa + ty * ca) * sp + hy; h.on[z] = 1;
        }
      }
      function water(h, dt) {
        for (var q = 0; q < SL; q++) {
          if (h.age[q] > 4) continue;
          h.age[q] += dt;
          for (var f = 0, z = q * NF; f < NF; f++, z++) {
            if (!h.on[z]) continue;
            h.svy[z] += G * dt; h.sx[z] += h.svx[z] * dt; h.sy[z] += h.svy[z] * dt;
            var x = h.sx[z];
            if (h.sy[z] > POOL) {
              h.on[z] = 0;
              if (x > 0 && x < W) {
                poke(x, -h.svy[z] * 0.006 * Math.random(), 0.05);
                if (Math.random() < 0.16 + S.k.spray * 0.25) drop(x, POOL - 2, S.rand(-80, 80) * u + h.svx[z] * 0.15, -S.rand(60, 260) * u, S.rand(0.8, 1.9) * u, h.h[q] > 0.5 ? 1 : 0);
              }
            }
          }
        }
      }
      function advance(dt) {
        T += dt; acc = Math.min(acc + dt, 0.05); eacc = Math.min(eacc + dt, 0.05);
        while (acc >= STEP) { acc -= STEP; for (i = 0; i < NH; i++) hoseStep(hoses[i]); }
        for (i = 0; i < NH; i++) water(hoses[i], dt);
        while (eacc >= 1 / 60) { eacc -= 1 / 60; for (i = 0; i < NH; i++) emit(hoses[i]); }
        for (i = 0; i < NH; i++) { hoses[i].boost *= Math.exp(-dt * 0.9); hoses[i].hot += ((hoses[i].own ? 1 : 0) - hoses[i].hot) * Math.min(1, dt * 5); }
        /* 水面の波 */
        for (var r = 0; r < 2; r++) {
          for (i = 1; i < NC - 1; i++) hv[i] += ((surf[i * 4 - 4] + surf[i * 4 + 4]) / 2 - surf[i * 4]) * 26 * dt - surf[i * 4] * 1.5 * dt;
          for (i = 1; i < NC - 1; i++) { hv[i] *= 1 - 1.3 * dt; surf[i * 4] = Math.max(-26 * u, Math.min(26 * u, surf[i * 4] + hv[i] * dt * 13)); }
          surf[0] = surf[4]; surf[NC * 4 - 4] = surf[NC * 4 - 8];
        }
        for (i = 1; i < NC - 1; i++) { k = i * 4 + 1; surf[k] = (surf[k] * 0.8 + (surf[k - 4] + surf[k + 4]) * 0.1) * (1 - 0.9 * dt); k--; surf[k] = surf[k] * 0.7 + (surf[Math.max(0, k - 4)] + surf[k + 4]) * 0.15; }
        for (i = nd - 1; i >= 0; i--) {
          k = i * 6; D[k + 3] += G * dt; D[k] += D[k + 2] * dt; D[k + 1] += D[k + 3] * dt;
          if (D[k + 1] > POOL + 2 && D[k + 3] > 0) { nd--; for (j = 0; j < 6; j++) D[k + j] = D[nd * 6 + j]; }
        }
      }
      for (var s0 = 0; s0 < 200; s0++) advance(1 / 60);

      function drawWater(h) {
        var white = S.pal[5], gold = S.pal[6], aq = S.mix(7, 5, 0.35), wd = 1 + S.k.flow * 2.4, al = 0.1 + S.k.flow * 0.2;
        for (var a = 0; a < SL - 2; a++) {
          var q = (h.head - a + SL) % SL, r = (q - 1 + SL) % SL, ag = h.age[r];
          if (ag > 3.4 || h.age[q] > ag) break;
          var fd = Math.max(0, 1 - ag / 3.4), br = Math.max(0, Math.min(1, (ag - 0.3) / 0.9));
          for (var f = 0; f < NF; f++) {
            var z = q * NF + f, y = r * NF + f;
            if (!h.on[z] || !h.on[y]) continue;
            var cl = h.h[q] > 0.4 ? (f % 3 ? aq : white) : (f % 3 === 1 ? gold : white);
            var e = f === 0 || f === NF - 1 ? 1.5 : 0.8;
            /* 遠くへ行くほど幕はちぎれて粒になる */
            var gap = 0.5 + 0.5 * Math.sin((q * 1.9 + f * 4.1) * 1.3), w0 = 0.5 + 0.5 * Math.sin(q * 0.31 + f * 2.7) * Math.sin(q * 0.173 + f * 5.1 + h.ph), st = w0 * w0 * 1.7 + 0.1;
            var A = al * e * st * 1.5 * fd * (1 - br * (0.45 + 0.5 * gap));
            g.seg(h.sx[z], h.sy[z], h.sx[y], h.sy[y], (1.5 + br * 0.8) * wd * u, cl, A, 0.6);
            /* 筋のあいだの膜。となりの筋までの幅いっぱいにぼかして張る */
            var o = f ? z - 1 : z + 1, gw = Math.hypot(h.sx[o] - h.sx[z], h.sy[o] - h.sy[z]);
            g.seg(h.sx[z], h.sy[z], h.sx[y], h.sy[y], 5 * u + Math.min(gw, 15 * u) * 1.5, f % 3 === 1 ? gold : aq, (0.035 + 0.1 * S.k.flow) * fd * (0.35 + st * 0.65) * (1 - br * 0.45), 1);
            if (br > 0.1 && (q * 7 + f * 5) % 3 === 0) g.dot(h.sx[z] + Math.sin(q * 9.1 + f * 3) * 13 * ag * u, h.sy[z] + Math.cos(q * 5.3 + f * 7) * 13 * ag * u, (1.3 + (q * 3 + f) % 4 * 0.8) * u * 1.3, cl, 0.95 * fd * br, 0.35);
          }
        }
      }
      function path(h, ox, oy) {
        c.beginPath(); c.moveTo(h.x[0] + ox, h.y[0] - 14 * u + oy);
        for (var k = 0; k < NODE - 1; k++) c.quadraticCurveTo(h.x[k] + ox, h.y[k] + oy, (h.x[k] + h.x[k + 1]) / 2 + ox, (h.y[k] + h.y[k + 1]) / 2 + oy);
        c.lineTo(h.x[NODE - 1] + ox, h.y[NODE - 1] + oy);
      }
      function drawHose(h) {
        var n = NODE - 1, w = 22 * u * h.w, m = h.col, a = Math.atan2(h.y[n] - h.y[n - 2], h.x[n] - h.x[n - 2]);
        c.lineJoin = 'round'; c.lineCap = 'butt';
        path(h, 0, 0); c.strokeStyle = S.mixc(m, 0, 0.8, 1); c.lineWidth = w; c.stroke();
        path(h, w * 0.08, -w * 0.06); c.strokeStyle = S.mixc(m, 0, 0.38, 1); c.lineWidth = w * 0.7; c.stroke();
        path(h, w * 0.16, -w * 0.1); c.strokeStyle = S.mixc(m, 0, 0.08, 1); c.lineWidth = w * 0.34; c.stroke();
        path(h, w * 0.22, -w * 0.14); c.strokeStyle = S.mixc(m, 5, 0.75, 0.75); c.lineWidth = w * 0.09; c.stroke();
        /* 真ちゅうの口 */
        c.save(); c.translate(h.x[n], h.y[n]); c.rotate(a);
        var gd = c.createLinearGradient(0, -w * 0.7, 0, w * 0.7);
        gd.addColorStop(0, S.mixc(6, 0, 0.5, 1)); gd.addColorStop(0.35, S.mixc(6, 5, 0.55, 1)); gd.addColorStop(0.6, S.mixc(6, 0, 0.35, 1)); gd.addColorStop(1, S.mixc(6, 0, 0.85, 1));
        c.fillStyle = gd; c.fillRect(-w * 1.1, -w * 0.62, w * 0.75, w * 1.24);
        c.beginPath(); c.moveTo(-w * 0.35, -w * 0.5); c.lineTo(w * 0.7, -w * 0.33); c.lineTo(w * 0.7, w * 0.33); c.lineTo(-w * 0.35, w * 0.5); c.fill();
        c.restore();
      }
      function pipe() {
        var y = PIPE - 26 * u, r = 13 * u, gd = c.createLinearGradient(0, y - r, 0, y + r);
        gd.addColorStop(0, S.mixc(7, 0, 0.7, 1)); gd.addColorStop(0.3, S.mixc(7, 5, 0.5, 1)); gd.addColorStop(0.55, S.mixc(7, 0, 0.5, 1)); gd.addColorStop(1, S.mixc(7, 0, 0.92, 1));
        c.fillStyle = gd; c.fillRect(0, y - r, W, r * 2);
        for (var i = 0; i < NH; i++) {
          var x = hoses[i].ax, w = 15 * u;
          c.fillStyle = gd; c.fillRect(x - w * 1.5, y - r * 1.25, w * 3, r * 2.5);
          gd = c.createLinearGradient(x - w, 0, x + w, 0);
          gd.addColorStop(0, S.mixc(6, 0, 0.8, 1)); gd.addColorStop(0.62, S.mixc(6, 5, 0.4, 1)); gd.addColorStop(1, S.mixc(6, 0, 0.75, 1));
          c.fillStyle = gd; c.fillRect(x - w * 0.85, y + r, w * 1.7, 24 * u);
          gd = c.createLinearGradient(0, y - r, 0, y + r);
          gd.addColorStop(0, S.mixc(7, 0, 0.6, 1)); gd.addColorStop(0.3, S.mixc(7, 5, 0.6, 1)); gd.addColorStop(1, S.mixc(7, 0, 0.9, 1));
        }
      }
      function near(x, all) { var b = null, bd = 1e9; hoses.forEach(function (h) { if (h.own && !all) return; var d = all ? Math.abs(h.ax - x.x) : Math.hypot(h.x[NODE - 1] - x.x, h.y[NODE - 1] - x.y); if (d < bd) { bd = d; b = h; } }); return b; }

      return {
        frame: function (dt) {
          advance(dt);
          S.tex('surf', NC, 1, surf, { fmt: 'rgba32f', linear: false });
          for (i = 0; i < NH; i++) { drawWater(hoses[i]); drawHose(hoses[i]); }
          pipe();
          for (i = 0; i < nd; i++) { k = i * 6; g.dot(D[k], D[k + 1], D[k + 4] * 1.7, S.pal[D[k + 5] ? 5 : i % 2 ? 6 : 5], 0.75, 0.4); }
        },
        uniforms: function () { return { uP: uP }; },
        down: function (p) {
          if (p.y > POOL) {
            /* 池: 水がはね上がり、上のホースの勢いが増す */
            for (i = 0; i < 70; i++) drop(p.x + S.rand(-16, 16) * u, POOL - 2, S.rand(-210, 210) * u, -S.rand(160, 640) * u, S.rand(1, 2.6) * u, 1);
            for (i = -4; i <= 4; i++) poke(p.x + i * W / NC, -14 * u, 0.5);
            near(p, true).boost = 1.3;
            return;
          }
          var h = near(p); if (h) { h.own = p; h.id = p.id; }
          for (i = 0; i < 26; i++) drop(p.x, p.y, S.rand(-190, 190) * u, S.rand(-260, 90) * u, S.rand(1, 2.2) * u, 1);
        },
        drag: function (p) {
          hoses.forEach(function (h) { if (h.own && h.id === p.id) h.own = p; });
          if (p.y > POOL) poke(p.x, -Math.min(7, Math.hypot(p.dx, p.dy)) * u, 0.2);
        },
        up: function (p) { hoses.forEach(function (h) { if (h.own && h.id === p.id) { h.own = null; h.boost = Math.max(h.boost, 0.5); } }); }
      };
    }
  });
})();
