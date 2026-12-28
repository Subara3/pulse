/* RRT — 1 つの点から青い枝が岩をよけて広がり、目指す点に届くと金色の道が灯る。
   枝は光の層に描き（根に近いほど太く明るい）、岩と目印は シェーダー で描く */
PULSE.piece('rrt', {
  pal: ['#02030c', '#0a1030', '#2f58ee', '#4fc8ff', '#eaf6ff', '#ffc23c', '#ff7a3c'],
  look: { bloom: 0.95, thr: 0.58, grain: 0.035, vig: 0.34 },
  music: { mood: 'glass', touch: 'pluck' },
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.4 },
    { k: 'stride', label: 'STRIDE', v: 0.45 },
    { k: 'rocks', label: 'ROCKS', v: 0.55 }
  ],
  frag: `
uniform vec4 uRock[24];   // x, y（CSS px）, 半径, 濃さ
uniform vec4 uMark;       // 根 x, y / 目指す点 x, y
uniform vec2 uHit;        // 道がつながっている 0..1 / 画面の縮尺
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec3 c = vec3(0.); float al = 0.;
  /* 奥のもや */
  float hz = fbm2(p * 1.5 + vec2(uT * .014, -uT * .01));
  c += uPal[2] * .02 * hz * hz * hz + uPal[1] * .25 * hz * hz;
  float nz = fbm2(xy * .018 + 4.), us = uHit.y;
  /* 岩: 左上から光が当たる丸い石。右下に影を落とす */
  for (int i = 0; i < 24; i++) {
    vec4 r = uRock[i];
    if (r.w <= 0.) continue;
    vec2 d = xy - r.xy; float L = length(d);
    if (L > r.z * 1.7) continue;
    float sh = smoothstep(r.z * 1.22, r.z * .7, length(d - vec2(.1, .16) * r.z)) * .6 * r.w;
    c *= 1. - sh; al += sh * (1. - al);
    vec2 dn = d / max(L, 1.);
    float R = r.z * (.84 + .16 * n2(dn * 1.9 + r.xy * .017));   // いびつな輪郭（当たり判定の円より外へは出ない）
    float m = smoothstep(R + 1., R - 1., L) * r.w;
    if (m <= 0.) continue;
    /* 上は平らで、縁だけ落ちる。割れ目で面が分かれ、面ごとに明るさが違う */
    float q = L / R, e = smoothstep(.4, 1., q), h = sqrt(max(1. - e * e, 0.));
    vec3 vc = voro(d / r.z * 2.3 + r.xy * .013);
    vec3 n = normalize(vec3(dn * e + (vc.z - .5) * .5, h + .25));
    float dif = max(dot(n, normalize(vec3(-.5, -.62, .6))), 0.);
    vec3 rc = mix(uPal[1], uPal[2] * .22 + uPal[1], vc.z) * (.25 + .5 * nz + 1.5 * dif * dif);
    rc *= 1. - .7 * smoothstep(.06, .0, vc.y);
    rc += uPal[3] * pow(e, 6.) * (.05 + .3 * sat(dot(dn, vec2(-.6, -.75)) + .2));
    c = mix(c, rc, m); al += m * (1. - al);
  }
  /* 根と、目指す点 */
  float dr = length(xy - uMark.xy) / us;
  c += uPal[4] * (smoothstep(1.6, 0., abs(dr - 9.)) * .7 + exp(-dr * dr / 26.) * 1.6) + uPal[3] * exp(-dr * dr / 1400.) * .1;
  vec2 gv = xy - uMark.zw; float dg = length(gv) / us, pu = .5 + .5 * sin(uT * 1.7);
  float dash = smoothstep(-.2, .2, sin(atan(gv.y, gv.x) * 6. + uT * .7));
  c += uPal[5] * (smoothstep(1.8, 0., abs(dg - 13. - pu * 4.)) * (.5 + .5 * dash) * (.7 + uHit.x)
     + exp(-dg * dg / 30.) * 2.2 + exp(-dg * dg / 3200.) * (.07 + .16 * uHit.x));
  return vec4(c, al);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, pal = S.pal, U = Math.min(W, H);
    var us = Math.max(0.75, Math.min(1.5, U / 720));
    var MAXN = 6000, pool = [], fading = [], gen = null;
    var goal = { x: 0, y: 0 }, clock = 0, acc = 0, travel = 0, reveal = 1, hit = 0, held = 0;
    var rockU = new Float32Array(96), col = [0, 0, 0], gold = [pal[5][0] * 1.5, pal[5][1] * 1.5, pal[5][2] * 1.5];

    function stepLen() { return Math.max(9, U * (0.016 + S.k.stride * 0.024)); }
    function inRock(rs, x, y, pad) {
      for (var i = 0; i < rs.length; i++) if (Math.hypot(x - rs[i].x, y - rs[i].y) < rs[i].r + pad) return true;
      return false;
    }
    /* 線分が岩に触れるか */
    function hits(rs, ax, ay, bx, by) {
      var dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
      for (var i = 0; i < rs.length; i++) {
        var r = rs[i], t = ((r.x - ax) * dx + (r.y - ay) * dy) / L;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        var px = ax + dx * t - r.x, py = ay + dy * t - r.y;
        if (px * px + py * py < (r.r + 3) * (r.r + 3)) return true;
      }
      return false;
    }
    function newGen(rx, ry) {
      var G = pool.pop() || {
        x: new Float32Array(MAXN), y: new Float32Array(MAXN), par: new Int32Array(MAXN), cost: new Float32Array(MAXN),
        born: new Float32Array(MAXN), sz: new Int32Array(MAXN), path: new Int32Array(MAXN)
      };
      var s = stepLen();
      G.n = 1; G.s = s; G.rocks = []; G.alpha = 1; G.reached = false; G.reachT = 0; G.pl = 0; G.t0 = clock;
      G.cap = Math.min(MAXN, Math.round(W * H / (s * s) * 0.75));
      var nr = Math.min(12, Math.round(S.k.rocks * 8 * Math.sqrt(W * H) / U)), tries = 0;
      while (G.rocks.length < nr && tries++ < 300) {
        var rr = U * S.rand(0.05, 0.125);
        var ox = S.rand(rr * 0.4, W - rr * 0.4), oy = S.rand(rr * 0.4, H - rr * 0.4);
        if (Math.hypot(ox - rx, oy - ry) < rr + s * 3) continue;
        if (inRock(G.rocks, ox, oy, rr + s * 2.2)) continue;
        G.rocks.push({ x: ox, y: oy, r: rr });
      }
      G.x[0] = rx; G.y[0] = ry; G.par[0] = -1; G.cost[0] = 0; G.born[0] = clock; G.sz[0] = 1;
      gen = G;
      /* 次に目指す点: 根から離れた、岩の外 */
      for (var k = 0; k < 80; k++) {
        var gx = W * S.rand(0.08, 0.92), gy = H * S.rand(0.1, 0.9);
        if (Math.hypot(gx - rx, gy - ry) > Math.min(U * 0.6, Math.max(W, H) * 0.4) && !inRock(G.rocks, gx, gy, s * 1.5)) { goal.x = gx; goal.y = gy; break; }
      }
      travel = 0;
    }
    /* 枝の太さのもと: 自分より先にぶら下がっている枝の数 */
    function bump(G, i, d) { for (var k = 0; i >= 0 && k < MAXN; k++) { G.sz[i] += d; i = G.par[i]; } }

    /* 1 本伸ばす。近い枝のうち根からいちばん近道になる親を選び、まわりの枝もつなぎ替える */
    function grow(sx, sy, when) {
      var G = gen, x = G.x, y = G.y, n = G.n, best = 0, bd = 1e18, i;
      if (n >= MAXN) return;
      for (i = 0; i < n; i++) {
        var dx = x[i] - sx, dy = y[i] - sy, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = i; }
      }
      bd = Math.sqrt(bd);
      if (bd < 1) return;
      var k = Math.min(1, G.s / bd);
      var nx = x[best] + (sx - x[best]) * k, ny = y[best] + (sy - y[best]) * k;
      if (nx < 2 || ny < 2 || nx > W - 2 || ny > H - 2) return;
      if (hits(G.rocks, x[best], y[best], nx, ny)) return;
      var R2 = G.s * G.s * 4.84, par = best, c = G.cost[best] + Math.hypot(nx - x[best], ny - y[best]);
      var nb0 = n, cnt = 0;
      for (i = 0; i < n; i++) {
        var ex = x[i] - nx, ey = y[i] - ny, e2 = ex * ex + ey * ey;
        if (e2 > R2) continue;
        if (e2 < G.s * G.s * 0.06) return;   // すでに枝がある場所には足さない
        if (cnt < 40) near[cnt++] = i;
        var ci = G.cost[i] + Math.sqrt(e2);
        if (ci < c && !hits(G.rocks, x[i], y[i], nx, ny)) { c = ci; par = i; }
      }
      x[n] = nx; y[n] = ny; G.par[n] = par; G.cost[n] = c; G.born[n] = when; G.sz[n] = 0;
      G.n = n + 1;
      bump(G, n, 1);
      for (var j = 0; j < cnt; j++) {
        var m = near[j];
        if (m === par || m === 0) continue;
        var cm = c + Math.hypot(x[m] - nx, y[m] - ny);
        if (cm < G.cost[m] && !hits(G.rocks, x[m], y[m], nx, ny)) {
          bump(G, G.par[m], -G.sz[m]); G.par[m] = nb0; G.cost[m] = cm; bump(G, nb0, G.sz[m]);
        }
      }
    }
    var near = new Int32Array(40);
    function free(when) {
      var G = gen, m = G.s * 0.5;
      if (Math.random() < 0.07) grow(goal.x + S.rand(-G.s, G.s) * 0.5, goal.y + S.rand(-G.s, G.s) * 0.5, when);
      else grow(S.rand(m, W - m), S.rand(m, H - m), when);
    }
    function burst(px, py, count, rad) {
      for (var i = 0; i < count; i++) {
        if (Math.random() < 0.5) { grow(px, py, clock); continue; }
        var a = S.rand(0, 6.283), r = rad * Math.sqrt(Math.random());
        grow(px + Math.cos(a) * r, py + Math.sin(a) * r, clock);
      }
    }
    /* 目指す点にいちばん近道で着く枝から、根までをたどる */
    function findPath() {
      var G = gen, R2 = G.s * G.s * 2.56, best = -1, bc = 1e18;
      for (var i = 0; i < G.n; i++) {
        var dx = G.x[i] - goal.x, dy = G.y[i] - goal.y, d2 = dx * dx + dy * dy;
        if (d2 > R2) continue;
        var c = G.cost[i] + Math.sqrt(d2);
        if (c < bc) { bc = c; best = i; }
      }
      G.pl = 0;
      if (best < 0) return false;
      for (var k = best; k >= 0 && G.pl < G.n; k = G.par[k]) G.path[G.pl++] = k;
      return true;
    }

    function drawTree(G, a) {
      var x = G.x, y = G.y, par = G.par, sz = G.sz, cost = G.cost, born = G.born, n = G.n;
      var lg = 1 / Math.log(n + 2), b = pal[2], cy = pal[3], ice = pal[4], kk = 0.013 / us;
      for (var i = 1; i < n; i++) {
        var p = par[i], q = Math.sqrt(Math.log(sz[i] + 1) * lg), age = clock - born[i];
        /* 根から外へ、明るさの波がゆっくり流れる */
        var wv = Math.sin(cost[i] * kk - clock * 1.9); wv = wv > 0 ? wv * wv * wv : 0;
        var f = age < 0.9 ? 1 - age / 0.9 : 0;
        var t1 = Math.min(1, q * 1.7 + wv * 0.35), t2 = Math.max(f, q > 0.6 ? (q - 0.6) * 1.5 : 0);
        col[0] = b[0] + (cy[0] - b[0]) * t1; col[1] = b[1] + (cy[1] - b[1]) * t1; col[2] = b[2] + (cy[2] - b[2]) * t1;
        if (t2 > 0) { col[0] += (ice[0] - col[0]) * t2; col[1] += (ice[1] - col[1]) * t2; col[2] += (ice[2] - col[2]) * t2; }
        g.seg(x[p], y[p], x[i], y[i], (1.1 + 5 * q * q * q) * us, col, (0.5 + 0.35 * q + 0.5 * wv + 0.7 * f) * a);
        if (f > 0.4) g.dot(x[i], y[i], 3.2 * us, ice, (f - 0.4) * 1.3 * a, 0.7);
      }
    }
    function drawPath(G, a, rev) {
      var n = G.pl, x = G.x, y = G.y, k, k2;
      if (n < 2 || a <= 0) return;
      var upto = Math.max(1, Math.floor(rev * (n - 1)));
      for (var i = 0; i < upto; i++) {
        k = G.path[n - 1 - i]; k2 = G.path[n - 2 - i];
        /* 下の枝を隠してから塗るので、白くならず金色のまま */
        g.bar(x[k], y[k], x[k2], y[k2], 4.4 * us, gold, a);
        g.seg(x[k], y[k], x[k2], y[k2], 16 * us, pal[6], 0.16 * a, 1);
      }
      if (rev >= 1 && G === gen) g.bar(x[G.path[0]], y[G.path[0]], goal.x, goal.y, 4.4 * us, gold, a);
      /* 根から目指す点へ、光の粒が道をたどる */
      for (var j = 0; j < 3; j++) {
        var t = (travel + j / 3) % 1 * (n - 1);
        if (t > upto) continue;
        var at = Math.floor(t), fr = t - at;
        k = G.path[n - 1 - at]; k2 = G.path[Math.max(0, n - 2 - at)];
        var lx = x[k] + (x[k2] - x[k]) * fr, ly = y[k] + (y[k2] - y[k]) * fr;
        g.dot(lx, ly, 14 * us, pal[5], 0.35 * a); g.dot(lx, ly, 3.6 * us, pal[4], a, 0.4);
      }
    }
    function aim(p) {
      var G = gen, x = p.x, y = p.y;
      /* 岩の上を押したら、その岩の縁を目指す */
      for (var i = 0; i < G.rocks.length; i++) {
        var r = G.rocks[i], d = Math.hypot(x - r.x, y - r.y) || 1, m = r.r + G.s;
        if (d < m) { x = r.x + (x - r.x) / d * m; y = r.y + (y - r.y) / d * m; }
      }
      goal.x = Math.max(4, Math.min(W - 4, x)); goal.y = Math.max(4, Math.min(H - 4, y));
    }

    newGen(W * S.rand(0.2, 0.8), H * S.rand(0.25, 0.75));
    /* 開いた瞬間から木が見えるよう、先に育てておく */
    for (var i0 = 0; i0 < gen.cap * 0.5; i0++) free(-9);
    gen.t0 = -9;

    return {
      frame: function (dt) {
        clock += dt;
        var G = gen, i;
        acc += dt * (70 + S.k.speed * 560);
        var lim = held ? MAXN : G.cap;
        while (acc > 1) { acc -= 1; if (G.n < lim) free(clock); }
        if (held) burst(goal.x, goal.y, 5, U * 0.05);

        var ok = findPath();
        if (ok && !G.reached) { G.reached = true; G.reachT = clock; travel = 0; reveal = held ? 1 : 0; S.ping(goal.x, goal.y, 0.5); }
        if (!ok) G.reached = false;
        if (ok) { travel += dt * Math.min(0.5, 240 / Math.max(1, G.pl * G.s)); reveal = Math.min(1, reveal + dt * 1.5); }
        hit += ((ok ? 1 : 0) - hit) * Math.min(1, dt * 4);

        /* 着いてしばらくたつか、木が画面を埋めたら、目指した点から次の木を伸ばす */
        if (!held && ((G.reached && clock - G.reachT > 5.5) || (G.n >= G.cap && !G.reached && clock - G.t0 > 4))) {
          fading.push(G);
          if (fading.length > 2) pool.push(fading.shift());
          newGen(goal.x, goal.y);
          reveal = 1;
        }

        rockU.fill(0);
        var ro = 0, fin = Math.max(0, Math.min(1, (clock - gen.t0 - 1.1) / 1.4));
        for (i = 0; i < gen.rocks.length && ro < 24; i++, ro++) rockU.set([gen.rocks[i].x, gen.rocks[i].y, gen.rocks[i].r, fin], ro * 4);
        for (var k = fading.length - 1; k >= 0; k--) {
          var F = fading[k];
          F.alpha -= dt / 3.6;
          if (F.alpha <= 0) { pool.push(F); fading.splice(k, 1); continue; }
          for (i = 0; i < F.rocks.length && ro < 24; i++, ro++) rockU.set([F.rocks[i].x, F.rocks[i].y, F.rocks[i].r, Math.max(0, F.alpha * 2 - 1)], ro * 4);
          drawTree(F, F.alpha * 0.8);
          drawPath(F, F.alpha, 1);
        }
        drawTree(gen, 1);
        if (ok) drawPath(gen, 1, reveal);
        for (i = 0; i < S.ptr.length; i++) g.dot(S.ptr[i].x, S.ptr[i].y, 60 * us, pal[5], 0.1);
      },
      uniforms: function () { return { uRock: rockU, uMark: [gen.x[0], gen.y[0], goal.x, goal.y], uHit: [hit, us] }; },
      down: function (p) {
        held++; aim(p);
        burst(goal.x, goal.y, 150, U * 0.12);   // 押した瞬間に、枝がそこへ一斉に伸びる
      },
      drag: function (p) {
        if (Math.hypot(p.dx, p.dy) < 0.5) return;
        aim(p);
        burst(goal.x, goal.y, 24, U * 0.06);
      },
      up: function () { held = Math.max(0, held - 1); }
    };
  }
});
