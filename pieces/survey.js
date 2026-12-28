/* SURVEY — 暗い洞窟を探査機が進み、灯りの届いた壁と岩の層が図面に浮かんでいく。
   洞窟と「測った濃さ」は JS のマス目で持ってテクスチャにし、シェーダー が岩の層・床・灯りを描く */
PULSE.piece('survey', {
  pal: ['#050404', '#0a2428', '#8a3216', '#d9782c', '#f8c877', '#fff1cf', '#5fe6cf'],
  look: { bloom: 0.9, thr: 0.6, grain: 0.04, vig: 0.4 },
  music: { mood: 'deep', touch: 'chime' },
  bg: 'flat',
  tex: ['cave', 'map'],
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.4 },
    { k: 'range', label: 'RANGE', v: 0.5 },
    { k: 'fresh', label: 'NEW', act: true }
  ],
  frag: `
uniform vec2 uGrid;
uniform vec4 uProbe[6];   // x, y（CSS px）, 灯りの届く距離, 明るさ
uniform vec4 uPing[4];    // x, y, 半径, 強さ
uniform float uVis;
float cv(ivec2 q) { return texelFetch(u_cave, clamp(q, ivec2(0), ivec2(uGrid) - 1), 0).r; }
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 洞窟の形: 岩の中が正、床が負。マスのあいだは自前でなめらかにつなぐ */
  vec2 gp = uv * uGrid - .5; ivec2 id = ivec2(floor(gp)); vec2 f = fract(gp);
  float a = cv(id), b = cv(id + ivec2(1, 0)), c0 = cv(id + ivec2(0, 1)), d = cv(id + ivec2(1, 1));
  float F = mix(mix(a, b, f.x), mix(c0, d, f.x), f.y);
  vec2 gr = vec2(mix(b - a, d - c0, f.y), mix(c0 - a, d - b, f.x));
  float cs = uRes.x / uGrid.x, gl = max(length(gr) / cs, 2e-4);
  vec2 gn = gr / max(length(gr), 1e-5);
  vec2 mo = .8 / uGrid;   // マスの角が見えないよう、少しぼかして読む
  vec4 M = (texture(u_map, uv + mo) + texture(u_map, uv - mo) + texture(u_map, uv + vec2(mo.x, -mo.y)) + texture(u_map, uv + vec2(-mo.x, mo.y))) * .25;
  float seen = max(smoothstep(0., .5, M.r), .05), hot = M.b;

  /* 灯り: 探査機から届く光。影は「いま照らされているマス」で決まる */
  float L = 0.; vec2 ld = vec2(0.);
  for (int i = 0; i < 6; i++) {
    vec4 pr = uProbe[i];
    if (pr.w <= 0.) continue;
    vec2 dv = pr.xy - xy; float l = pr.w * exp(-dot(dv, dv) / (pr.z * pr.z * .34));
    L += l; ld += dv / (length(dv) + 1.) * l;
  }
  L *= M.g;
  float face = sat(dot(-gn, ld / (length(ld) + 1e-4)) * .8 + .35);
  float grain = .6 + .8 * fbm2(xy * .035 + 2.);

  /* 岩: 壁から奥へ、層が何重にも重なる */
  const float K = 7.;
  float dep = max(F, 0.), bi = floor(dep * K);
  float dpx = abs(fract(dep * K + .5) - .5) / (K * gl);
  float ln = smoothstep(1.5, .4, dpx) * exp(-dep * .8);
  float wl = smoothstep(2.6, 1.2, abs(F) / gl);
  vec3 lc = mix(uPal[4], uPal[3], sat(dep * 2.2)); lc = mix(lc, uPal[2], sat(dep * 1.5 - .5));
  vec3 band = mix(uPal[2], uPal[3], h11(bi + 3.) * .8) * (.07 + .2 * h11(bi * 1.7 + 1.)) * exp(-dep * .7) * grain;
  vec3 rock = (band + lc * ln * .75) * seen;
  rock += (band * 5. + uPal[4] * .5 * exp(-dep * 9.) * face + lc * ln * 1.6) * L * exp(-dep * 2.2);
  rock += uPal[6] * hot * (ln * 1.6 + .07) * exp(-dep * .6);

  /* 床: 測量の点が並ぶ。壁ぎわは影 */
  float sp = cs * 3.; vec2 q = (fract(xy / sp) - .5) * sp;
  float dm = smoothstep(1.5, .6, length(q)), wd = sat(-F / gl / (cs * 2.5));
  vec3 fl = (mix(uPal[0], uPal[1], .35 + .65 * wd) * grain + uPal[6] * dm * .09) * seen;
  fl += (mix(uPal[3], uPal[4], .5) * (.05 + .08 * wd) * grain + uPal[5] * dm * .35) * L;
  fl += uPal[6] * hot * (.1 + dm * .9);

  vec3 c = mix(fl, rock, smoothstep(-.8, .8, F / gl));
  c += (mix(uPal[4], uPal[5], sat(L)) * (seen * .7 + L * 1.6) + uPal[6] * hot * 2.4) * wl;
  for (int i = 0; i < 4; i++) {
    vec4 pg = uPing[i];
    if (pg.w <= 0.) continue;
    float rd = abs(length(xy - pg.xy) - pg.z);
    c += uPal[6] * pg.w * (smoothstep(3.5, 0., rd) * 1.3 + smoothstep(26., 0., rd) * .16);
  }
  return vec4(c * uVis, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, pal = S.pal, U = Math.min(W, H), us = Math.max(0.8, Math.min(1.5, U / 720));
    var D = Math.sqrt(W * H) * 0.75, cs = Math.max(U / 120, Math.sqrt(W * H / 30000)), PEN = Math.round(D * 0.16 / cs);
    var NX = Math.ceil(W / cs), NY = Math.ceil(H / cs), N = NX * NY;
    var F = new Float32Array(N), wall = new Uint8Array(N);
    var seen = new Float32Array(N), lit = new Float32Array(N), glow = new Float32Array(N), px = new Uint8Array(N * 4);
    var queue = new Int32Array(N), parent = new Int32Array(N), lab = new Int32Array(N), floor = new Int32Array(N), nFloor = 0;
    var probes = [], pings = [], probeU = new Float32Array(24), pingU = new Float32Array(16);
    var NRAY = 120, age = 0, vis = 0, leader = null, finger = null, leadT = 0, lastPing = -9;

    function hash(i, j, s) { var h = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return h - Math.floor(h); }
    function vn(x, y, s) {
      var i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
      fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      var a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s);
      return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
    }
    function fb(x, y, s) { return vn(x, y, s) * 0.62 + vn(x * 2.1 + 5.3, y * 2.1 + 1.7, s + 1) * 0.27 + vn(x * 4.3, y * 4.3, s + 2) * 0.11; }

    /* 洞窟: うねる通路と広間。つながっていない穴は岩に戻す */
    function build() {
      var k, i, j;
      for (var tries = 0; tries < 14; tries++) {
        var sd = Math.random() * 90, l1 = 0.3 * D / cs, l2 = 0.36 * D / cs;
        for (j = 0; j < NY; j++) for (i = 0; i < NX; i++) {
          /* 2 組のうねる通路が網になって交わり、ところどころに広間がある */
          F[j * NX + i] = Math.min(Math.abs(fb(i / l1, j / l1, sd) - 0.5) / 0.062, Math.abs(fb(i / l1 + 31, j / l1 + 17, sd + 3) - 0.5) / 0.062,
            fb(i / l2 + 9, j / l2, sd + 7) / 0.25) - 1;
        }
        lab.fill(0);
        var id = 0, best = 0, bestN = 0, open = 0;
        for (var s0 = 0; s0 < N; s0++) {
          if (F[s0] >= 0 || lab[s0]) continue;
          id++; var h = 0, t = 0, x0 = NX, x1 = 0, y0 = NY, y1 = 0; queue[t++] = s0; lab[s0] = id;
          while (h < t) {
            k = queue[h++]; var x = k % NX, y = Math.floor(k / NX);
            if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
            if (x > 0 && F[k - 1] < 0 && !lab[k - 1]) { lab[k - 1] = id; queue[t++] = k - 1; }
            if (x < NX - 1 && F[k + 1] < 0 && !lab[k + 1]) { lab[k + 1] = id; queue[t++] = k + 1; }
            if (k >= NX && F[k - NX] < 0 && !lab[k - NX]) { lab[k - NX] = id; queue[t++] = k - NX; }
            if (k + NX < N && F[k + NX] < 0 && !lab[k + NX]) { lab[k + NX] = id; queue[t++] = k + NX; }
          }
          open += t;
          if (t > bestN) { bestN = t; best = id; var span = Math.min((x1 - x0) / NX, (y1 - y0) / NY); }
        }
        /* 画面の端から端まで 1 つにつながった洞窟だけ採る */
        if ((span > 0.88 && bestN > open * 0.85 && bestN > N * 0.3 && bestN < N * 0.52) || tries === 13) break;
      }
      nFloor = 0;
      for (k = 0; k < N; k++) {
        if (F[k] < 0 && lab[k] !== best) F[k] = -F[k];
        wall[k] = F[k] >= 0 ? 1 : 0;
        if (!wall[k]) floor[nFloor++] = k;
      }
      S.tex('cave', NX, NY, F, { fmt: 'r32f', linear: false });
      seen.fill(0); lit.fill(0); glow.fill(0); pings.length = 0; leader = null; age = 0;
      probes = [];
      var n = Math.max(3, Math.min(6, Math.round(nFloor * cs * cs / (D * D * 0.17))));
      for (i = 0; i < n; i++) {
        k = floor[Math.floor(Math.random() * nFloor)];
        probes.push({ x: k % NX + 0.5, y: Math.floor(k / NX) + 0.5, vx: 0, vy: 0, dir: S.rand(0, 6.28), path: [], pi: 0, target: -1,
          replan: 0, hold: 0, hits: new Float32Array(NRAY), off: 0, sweep: S.rand(0, 6.28), tr: new Float32Array(80), tn: 0, tt: 0 });
      }
      /* 開いたときには、もうある程度測り終えている */
      for (var st = 0; st < 260; st++) {
        fade(0.1);
        for (i = 0; i < n; i++) { move(probes[i], 0.1); scan(probes[i], 40, 0.8); }
      }
    }
    function fade(dt) {
      var fd = dt / 28, ld = Math.exp(-dt * 5), gd = dt * 0.5;
      for (var k = 0; k < N; k++) {
        if (seen[k] > 0) seen[k] = Math.max(0, seen[k] - fd);
        lit[k] *= ld;
        if (glow[k] > 0) glow[k] = Math.max(0, glow[k] - gd);
      }
    }
    function nearestFloor(gx, gy) {
      var bi = floor[0], bd = 1e9;
      for (var n = 0; n < nFloor; n++) {
        var k = floor[n], dx = k % NX + 0.5 - gx, dy = Math.floor(k / NX) + 0.5 - gy, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; bi = k; }
      }
      return bi;
    }
    /* 幅優先で道を探す。goal が -1 なら、まだ測っていない床のうち最寄りで、ほかの探査機の行き先から離れたところへ */
    function plan(p, goal) {
      var start = Math.floor(p.y) * NX + Math.floor(p.x);
      if (start < 0 || start >= N || wall[start]) start = nearestFloor(p.x, p.y);
      parent.fill(-2);
      var h = 0, t = 0, found = -1, R2 = Math.pow(U * 0.3 / cs, 2);
      queue[t++] = start; parent[start] = -1;
      while (h < t) {
        var k = queue[h++];
        if (goal >= 0 ? k === goal : (seen[k] < 0.3 && k !== start)) {
          if (goal >= 0) { found = k; break; }
          var kx = k % NX, ky = Math.floor(k / NX), ok = true;
          for (var q = 0; q < probes.length && ok; q++) {
            var o = probes[q];
            if (o === p || o.target < 0) continue;
            var dx = o.target % NX - kx, dy = Math.floor(o.target / NX) - ky;
            if (dx * dx + dy * dy < R2) ok = false;
          }
          if (ok) { found = k; break; }
        }
        var x = k % NX;
        if (x > 0 && !wall[k - 1] && parent[k - 1] === -2) { parent[k - 1] = k; queue[t++] = k - 1; }
        if (x < NX - 1 && !wall[k + 1] && parent[k + 1] === -2) { parent[k + 1] = k; queue[t++] = k + 1; }
        if (k >= NX && !wall[k - NX] && parent[k - NX] === -2) { parent[k - NX] = k; queue[t++] = k - NX; }
        if (k + NX < N && !wall[k + NX] && parent[k + NX] === -2) { parent[k + NX] = k; queue[t++] = k + NX; }
      }
      if (found < 0 && goal < 0) found = floor[Math.floor(Math.random() * nFloor)];
      p.path.length = 0; p.pi = 0; p.target = -1;
      if (found < 0 || parent[found] === -2) return;
      for (var c = found; c !== -1 && p.path.length < 6000; c = parent[c]) p.path.push(c);
      p.path.reverse(); p.target = found; p.pi = Math.min(1, p.path.length - 1);
    }
    /* 光線で壁を測る。通った床と当たった壁、その少し奥までを「測った」にする */
    function scan(p, nray, step) {
      var R = D * (0.13 + S.k.range * 0.13) / cs;
      p.off = Math.random() * 6.283 / nray;
      for (var r = 0; r < nray; r++) {
        var a = r / nray * 6.2832 + p.off, cx = Math.cos(a), cy = Math.sin(a), d = 0, hit = R;
        while (d < R) {
          d += step;
          var gx = p.x + cx * d, gy = p.y + cy * d;
          if (gx < 0 || gy < 0 || gx >= NX || gy >= NY) { hit = d; break; }
          var k = Math.floor(gy) * NX + Math.floor(gx), v = 1 - d / R * 0.45;
          if (seen[k] < v) seen[k] = v;
          lit[k] = 1;
          if (wall[k]) {
            hit = d;
            for (var j = 1; j < PEN; j++) {
              gx += cx * 0.8; gy += cy * 0.8;
              if (gx < 0 || gy < 0 || gx >= NX || gy >= NY) break;
              k = Math.floor(gy) * NX + Math.floor(gx);
              var v2 = v * (1 - j / PEN);
              if (seen[k] < v2) seen[k] = v2;
              if (j < 4) lit[k] = Math.max(lit[k], 1 - j / 4);
            }
            break;
          }
        }
        if (nray === NRAY) p.hits[r] = hit;
      }
    }
    function move(p, dt) {
      p.replan -= dt;
      if (p.hold > 0) p.hold -= dt;
      var arrived = !p.path.length || p.pi >= p.path.length;
      var spoiled = p.hold <= 0 && p.target >= 0 && seen[p.target] > 0.75;
      if (p !== leader && (arrived || spoiled || p.replan < 0)) {
        if (p.hold > 0 && p.target >= 0 && !arrived) plan(p, p.target); else plan(p, -1);
        p.replan = 5;
      }
      var v = D * (0.035 + S.k.speed * 0.13) / cs, tx = p.x, ty = p.y;
      if (p.pi < p.path.length) {
        var c = p.path[p.pi];
        tx = c % NX + 0.5; ty = Math.floor(c / NX) + 0.5;
        if (Math.hypot(tx - p.x, ty - p.y) < 0.7) p.pi++;
      }
      var dx = tx - p.x, dy = ty - p.y, dl = Math.hypot(dx, dy) || 1, want = p.pi < p.path.length ? v : 0, kk = Math.min(1, dt * 5);
      p.vx += (dx / dl * want - p.vx) * kk; p.vy += (dy / dl * want - p.vy) * kk;
      for (var q = 0; q < probes.length; q++) {
        var o = probes[q];
        if (o === p) continue;
        var ox = p.x - o.x, oy = p.y - o.y, d2 = ox * ox + oy * oy;
        if (d2 < 30 && d2 > 1e-4) { p.vx += ox / d2 * dt * 30; p.vy += oy / d2 * dt * 30; }
      }
      /* 壁にぶつかったら、縦か横だけで滑る */
      var nx = Math.max(0.5, Math.min(NX - 0.5, p.x + p.vx * dt)), ny = Math.max(0.5, Math.min(NY - 0.5, p.y + p.vy * dt));
      if (!wall[Math.floor(ny) * NX + Math.floor(nx)]) { p.x = nx; p.y = ny; }
      else if (!wall[Math.floor(p.y) * NX + Math.floor(nx)]) { p.x = nx; p.vy *= 0.5; }
      else if (!wall[Math.floor(ny) * NX + Math.floor(p.x)]) { p.y = ny; p.vx *= 0.5; }
      else { p.vx *= 0.3; p.vy *= 0.3; }
      if (Math.hypot(p.vx, p.vy) > v * 0.15) {
        var da = Math.atan2(p.vy, p.vx) - p.dir;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        p.dir += da * Math.min(1, dt * 4);
      }
      p.sweep += dt * 2.2;
      p.tt -= dt;
      if (p.tt < 0) { p.tt = 0.3; p.tr[p.tn % 40 * 2] = p.x; p.tr[p.tn % 40 * 2 + 1] = p.y; p.tn++; }
    }
    function reveal(gx, gy, rad) {
      for (var j = Math.max(0, Math.floor(gy - rad)); j <= Math.min(NY - 1, Math.ceil(gy + rad)); j++) {
        for (var i = Math.max(0, Math.floor(gx - rad)); i <= Math.min(NX - 1, Math.ceil(gx + rad)); i++) {
          var d = Math.hypot(i + 0.5 - gx, j + 0.5 - gy);
          if (d > rad) continue;
          var k = j * NX + i, gv = Math.min(1, (1 - d / rad) * 2.5);
          if (seen[k] < gv) seen[k] = gv;
          if (glow[k] < gv) glow[k] = gv;
        }
      }
    }
    function closest(gx, gy, skip) {
      var best = null, bd = 1e9;
      for (var i = 0; i < probes.length; i++) {
        var d = Math.hypot(probes[i].x - gx, probes[i].y - gy);
        if (probes[i] !== skip && d < bd) { bd = d; best = probes[i]; }
      }
      return best;
    }
    function upload() {
      for (var k = 0, o = 0; k < N; k++, o += 4) { px[o] = seen[k] * 255; px[o + 1] = Math.min(1, lit[k]) * 255; px[o + 2] = glow[k] * 255; }
      S.tex('map', NX, NY, px, { fmt: 'rgba8', linear: true });
    }

    build(); upload();

    return {
      frame: function (dt) {
        var i, r, n, p;
        age += dt;
        /* 長く測ったら、暗転して別の洞窟へ */
        if (age > 150 && !finger) { vis -= dt * 0.9; if (vis <= 0) { vis = 0; build(); } }
        else vis = Math.min(1, vis + dt * 1.2);
        fade(dt);
        if (leader && finger) {
          leadT -= dt;
          if (leadT < 0) { leadT = 0.25; plan(leader, nearestFloor(finger.x / cs, finger.y / cs)); }
        }
        /* 触ったところから輪が広がり、通ったところが浮かぶ */
        pingU.fill(0);
        for (n = pings.length - 1; n >= 0; n--) {
          var pg = pings[n], r0 = pg.r;
          pg.r += dt * U * 0.55 / cs;
          if (pg.r > pg.max * 1.25) { pings.splice(n, 1); continue; }
          var r1 = Math.min(pg.r, pg.max);
          if (r1 > r0) {
            for (var j = Math.max(0, Math.floor(pg.y - r1)); j <= Math.min(NY - 1, Math.ceil(pg.y + r1)); j++) {
              for (i = Math.max(0, Math.floor(pg.x - r1)); i <= Math.min(NX - 1, Math.ceil(pg.x + r1)); i++) {
                var d = Math.hypot(i + 0.5 - pg.x, j + 0.5 - pg.y);
                if (d < r0 || d > r1) continue;
                var k = j * NX + i, gv = Math.min(1, (1 - d / pg.max) * 2.2);
                if (seen[k] < gv) seen[k] = gv;
                if (glow[k] < gv) glow[k] = gv;
              }
            }
          }
          if (n < 4) pingU.set([pg.x * cs, pg.y * cs, pg.r * cs, Math.max(0, 1 - pg.r / (pg.max * 1.25))], n * 4);
        }
        probeU.fill(0);
        var Rpx = D * (0.13 + S.k.range * 0.13), sand = pal[4], lamp = pal[5];
        for (n = 0; n < probes.length; n++) {
          p = probes[n];
          move(p, dt); scan(p, NRAY, 0.5);
          var x = p.x * cs, y = p.y * cs, hot = p === leader || p.hold > 0;
          probeU.set([x, y, Rpx, 1], n * 4);
          /* 通った道の点 */
          for (i = 0; i < Math.min(p.tn, 40); i++) g.dot(p.tr[i * 2] * cs, p.tr[i * 2 + 1] * cs, 1.7 * us, pal[6], 0.5 * vis, 0.3);
          /* 回る走査線と、壁に当たった点 */
          for (r = 0; r < NRAY; r++) {
            var a = r / NRAY * 6.2832 + p.off, lag = (p.sweep - a) % 6.2832;
            if (lag < 0) lag += 6.2832;
            if (lag > 1) continue;
            var f = (1 - lag) * vis, hx = x + Math.cos(a) * p.hits[r] * cs, hy = y + Math.sin(a) * p.hits[r] * cs;
            g.line(x, y, hx, hy, 1.3 * us, sand, 0.11 * f * f);
            g.dot(hx, hy, 2.4 * us, hot ? pal[6] : lamp, 0.9 * f, 0.4);
          }
          /* 本体: 左右の履帯と丸い胴、前を向いた灯り */
          var b = 8.5 * us, c = Math.cos(p.dir), s = Math.sin(p.dir);
          g.dot(x, y, 34 * us, hot ? pal[6] : sand, 0.3 * vis);
          g.bar(x - c * b - s * b * 0.85, y - s * b + c * b * 0.85, x + c * b - s * b * 0.85, y + s * b + c * b * 0.85, b * 0.6, pal[3], vis);
          g.bar(x - c * b + s * b * 0.85, y - s * b - c * b * 0.85, x + c * b + s * b * 0.85, y + s * b - c * b * 0.85, b * 0.6, pal[3], vis);
          g.disc(x, y, b * 0.85, pal[1], vis);
          g.dot(x + c * b * 0.3, y + s * b * 0.3, b * 0.5, hot ? pal[6] : lamp, 1.6 * vis, 0.3);
        }
        if (finger) g.dot(finger.x, finger.y, 50 * us, pal[6], 0.12);
        upload();
      },
      uniforms: function () { return { uGrid: [NX, NY], uProbe: probeU, uPing: pingU, uVis: vis }; },
      down: function (p) {
        var gx = p.x / cs, gy = p.y / cs;
        reveal(gx, gy, U * 0.08 / cs);
        pings.push({ x: gx, y: gy, r: 0, max: U * (0.2 + S.k.range * 0.14) / cs });
        if (pings.length > 4) pings.shift();
        if (finger) return;
        finger = { id: p.id, x: p.x, y: p.y };
        /* 近くの 2 台が向かってくる。1 台は指についてくる */
        var goal = nearestFloor(gx, gy);
        leader = closest(gx, gy, null);
        if (leader) { plan(leader, goal); leadT = 0.25; }
        var second = closest(gx, gy, leader);
        if (second) { second.hold = 6; plan(second, goal); }
      },
      drag: function (p) {
        var d = Math.hypot(p.dx, p.dy), n = Math.max(1, Math.ceil(d / (cs * 2)));
        for (var i = 1; i <= n; i++) reveal((p.x - p.dx * (1 - i / n)) / cs, (p.y - p.dy * (1 - i / n)) / cs, U * 0.085 / cs);
        if (finger && finger.id === p.id) { finger.x = p.x; finger.y = p.y; }
      },
      up: function (p) {
        if (!finger || finger.id !== p.id) return;
        finger = null;
        if (leader) { leader.hold = 3; leader.replan = 3; }
        leader = null;
      },
      set: function (k) { if (k === 'fresh') { vis = 0; build(); } }
    };
  }
});
