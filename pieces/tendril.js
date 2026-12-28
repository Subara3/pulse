/* TENDRIL — つるが伸び、葉を開き、巻きひげを渦に巻き、花を咲かせる。奥のぼけは シェーダー、つると葉と花は 2D、先端と花芯は光の層 */
PULSE.piece('tendril', {
  pal: ['#060504', '#1b130d', '#1f5a2c', '#7fc843', '#e4f59c', '#ff5fa0', '#fff3f8'],
  look: { bloom: 0.7, thr: 0.78, grain: 0.04, vig: 0.42, emit: 0.08 },
  music: { mood: 'wood', touch: 'pluck' },
  ink: true,
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.45 },
    { k: 'dense', label: 'DENSE', v: 0.5 }
  ],
  frag: `
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 奥の葉むら: ぼけた緑のむらと、玉ぼけ 2 枚 */
  vec3 c = uPal[2] * .07 * smoothstep(.38, .8, fbm2(p * 1.3 + vec2(uT * .012, 3.)));
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    vec3 v = voro(p * (1.5 + fi * 1.3) + vec2(fi * 7.3 + sin(uT * .05 + fi) * .3, uT * .018 * (fi + 1.)));
    float b = smoothstep(.34, .2, v.x) * step(.5, v.z) * (.55 + .45 * sin(uT * .35 + v.z * 40.));
    c += mix(uPal[3], uPal[5], step(.88, v.z)) * b * (.02 - fi * .008);
  }
  vec2 d = xy - uPtr.xy;
  c += uPal[4] * exp(-dot(d, d) / 22000.) * uPtr.w * .035;
  return vec4(c, 0.);
}`,
  make: function (S) {
    var c = S.c, g = S.g, W = S.W, H = S.H;
    var sc = Math.max(0.7, Math.min(1.5, Math.sqrt(W * H) / 900));
    var STEP = 5 * sc, R = 120 * sc;
    var vines = [], total = 0, time = 0, capWait = 0, warm = 1;
    var px = new Float32Array(4096), py = new Float32Array(4096);
    var pull = { x: 0, y: 0, s: 0, v: 0, on: false };   // 指のまわりを寄せる力。離すとばねで戻る
    var leads = {};                                      // 指ごとの、ついてくるつる
    var rnd = S.rand;
    var motes = new Float32Array(40 * 3);
    for (var m = 0; m < 40; m++) { motes[m * 3] = rnd(0, W); motes[m * 3 + 1] = rnd(0, H); motes[m * 3 + 2] = rnd(0, 6.28); }

    function push(v, x, y) {
      if (v.n >= v.cap) {
        var cp = v.cap * 2, nx = new Float32Array(cp), ny = new Float32Array(cp);
        nx.set(v.xs); ny.set(v.ys); v.xs = nx; v.ys = ny; v.cap = cp;
      }
      v.xs[v.n] = x; v.ys[v.n] = y; v.n++; total++;
    }
    /* kind 0=茎 1=巻きひげ。巻きひげは進むほど曲がりが強くなり、最後は小さな渦になる */
    function makeVine(x, y, a, kind, depth, maxLen, root) {
      var cap = Math.max(16, Math.ceil(maxLen / STEP) + 8);
      var v = { xs: new Float32Array(cap), ys: new Float32Array(cap), n: 0, cap: cap, x: x, y: y, a: a, k: 0, kT: 0, kTimer: 0,
        kind: kind, depth: depth, len: 0, maxLen: maxLen, acc: 0, leafAcc: rnd(14, 40) * sc, branchAcc: rnd(40, 90) * sc,
        side: Math.random() < 0.5 ? 1 : -1, leaves: [], flowers: [], done: false, life: 0, hold: rnd(10, 18), alpha: 1, bloom: 0,
        k0: 0, kc: 0, spd: 1, follow: false, kids: [], fading: false, born: time, z: 1 };
      v.root = root || v;
      if (root) root.kids.push(v);
      if (kind === 1) {
        var sg = Math.random() < 0.5 ? 1 : -1;
        v.k0 = sg / (50 * sc); v.kc = (1 / (4.5 * sc) - 1 / (50 * sc)) / maxLen * sg; v.spd = 0.75;
      }
      push(v, x, y); vines.push(v);
      return v;
    }
    function spawnRoot() {
      /* 長い辺ほど選ばれやすい。縦長の画面では左右から伸びて真ん中まで届く */
      /* 候補を 5 つ出し、今あるつるの根元からいちばん遠い場所を選ぶ（片側に固まらない） */
      var bx = 0, by = 0, best = -1, q, i, x, y;
      for (q = 0; q < 5; q++) {
        var u = Math.random() * (W + H), e = u < W / 2 ? 0 : u < W ? 2 : u < W + H / 2 ? 1 : 3, near = 1e9;
        if (e === 0) { x = rnd(0, W); y = -4; }
        else if (e === 1) { x = W + 4; y = rnd(0, H); }
        else if (e === 2) { x = rnd(0, W); y = H + 4; }
        else { x = -4; y = rnd(0, H); }
        for (i = 0; i < vines.length; i++) if (vines[i].root === vines[i] && !vines[i].fading) near = Math.min(near, Math.hypot(vines[i].xs[0] - x, vines[i].ys[0] - y));
        if (near > best) { best = near; bx = x; by = y; }
      }
      var a = Math.atan2(H * rnd(0.15, 0.85) - by, W * rnd(0.15, 0.85) - bx);
      var v = makeVine(bx, by, a, 0, 0, rnd(0.6, 1.05) * Math.max(W, H), null);
      v.kT = rnd(-1, 1) / (70 * sc);
      v.z = Math.random() < 0.35 ? 0 : 1;   // 0=奥（暗く描く）
      return v;
    }
    /* 1 歩ごとに、葉・花・枝分かれの間合いを数える */
    function sprout(v) {
      v.leafAcc -= STEP;
      if (v.leafAcc <= 0) {
        v.leafAcc = rnd(42, 72) * sc;
        v.side = -v.side;
        var size = rnd(24, 42) * sc * (1 - v.depth * 0.14);
        v.leaves.push({ i: v.n - 1, side: v.side, size: size, g: 0, ph: rnd(0, 6.28) });
        if (Math.random() < (v.bloom ? 0.6 : 0.13)) v.flowers.push({ i: v.n - 1, side: -v.side, r: rnd(12, 18) * sc, g: 0, a: rnd(0, 6.28) });
      }
      v.branchAcc -= STEP;
      if (v.branchAcc <= 0) {
        v.branchAcc = rnd(60, 105) * sc;
        var r = Math.random(), sg = Math.random() < 0.5 ? 1 : -1, b;
        if (r < 0.6) {
          b = makeVine(v.x, v.y, v.a + rnd(0.4, 0.9) * sg, 1, v.depth + 1, rnd(80, 170) * sc, v.root);
        } else if (r < 0.85 && v.depth < 2 && total < 11000) {
          b = makeVine(v.x, v.y, v.a + rnd(0.5, 1.0) * sg, 0, v.depth + 1, Math.max(0, v.maxLen - v.len) * rnd(0.3, 0.6) + 50 * sc, v.root);
          b.kT = rnd(-1, 1) / (60 * sc); b.bloom = v.bloom; b.spd = v.spd;
        }
      }
    }
    function grow(v, dt) {
      if (v.done || v.follow) return;
      v.acc += 42 * sc * (0.25 + S.k.speed * 1.6) * v.spd * warm * dt;
      var margin = 30 * sc;
      while (v.acc >= STEP) {
        v.acc -= STEP;
        if (v.kind === 1) v.k = v.k0 + v.kc * v.len;
        else {
          var steer = 0, d;
          /* 画面の外へ向かいかけたら内側へ曲げる */
          if (v.x < margin || v.x > W - margin || v.y < margin || v.y > H - margin) {
            d = Math.atan2(H / 2 - v.y, W / 2 - v.x) - v.a;
            steer = Math.atan2(Math.sin(d), Math.cos(d)) * 0.02;
          }
          /* 押さえているあいだは、近くの先端が指へ向かう */
          if (pull.on && !v.bloom) {
            var dx = pull.x - v.x, dy = pull.y - v.y, dd = Math.hypot(dx, dy);
            if (dd < R * 2.6 && dd > 6) {
              d = Math.atan2(dy, dx) - v.a;
              steer += Math.atan2(Math.sin(d), Math.cos(d)) * 0.05 * (1 - dd / (R * 2.6));
            }
          }
          v.k += (v.kT - v.k) * 0.03;
          v.a += steer;
        }
        v.a += v.k * STEP;
        v.x += Math.cos(v.a) * STEP; v.y += Math.sin(v.a) * STEP; v.len += STEP;
        push(v, v.x, v.y);
        if (v.kind === 0) sprout(v);
        if (v.len >= v.maxLen || v.x < -80 || v.x > W + 80 || v.y < -80 || v.y > H + 80) { v.done = true; break; }
      }
      if (v.kind === 0) {
        v.kTimer -= dt;
        if (v.kTimer <= 0) { v.kTimer = rnd(0.6, 1.6); v.kT = rnd(-1, 1) / (rnd(35, 90) * sc); }
      }
    }
    function growing(root) {
      if (!root.done) return true;
      for (var i = 0; i < root.kids.length; i++) if (!root.kids[i].done) return true;
      return false;
    }
    function update(dt) {
      time += dt;
      var i, l, v;
      for (i = 0; i < vines.length; i++) grow(vines[i], dt);
      /* 根ごとに寿命を数え、育ち終えてしばらくしたら一族ごと薄れて消える */
      var live = 0, oldest = null;
      for (i = 0; i < vines.length; i++) {
        v = vines[i];
        for (l = 0; l < v.leaves.length; l++) if (v.leaves[l].g < 1) v.leaves[l].g = Math.min(1, v.leaves[l].g + dt * 0.9);
        for (l = 0; l < v.flowers.length; l++) if (v.flowers[l].g < 1) v.flowers[l].g = Math.min(1, v.flowers[l].g + dt * 0.45);
        if (v.root !== v) continue;
        if (v.fading) { v.alpha -= dt / 6; continue; }
        if (v.depth === 0) { live++; if (!oldest || v.born < oldest.born) oldest = v; }
        if (!v.follow && !growing(v)) { v.life += dt; if (v.life > v.hold) v.fading = true; }
      }
      /* 線で埋まりすぎたら、いちばん古いつるから薄れさせる */
      capWait -= dt;
      if (total > 12000 && oldest && capWait <= 0) { oldest.fading = true; capWait = 3; }
      for (i = vines.length - 1; i >= 0; i--) if (vines[i].root.alpha <= 0) { total -= vines[i].n; vines.splice(i, 1); }
      var target = Math.round((4 + S.k.dense * 8) * Math.min(1.6, Math.max(0.8, W * H / 900000)));
      if (live < target) { v = spawnRoot(); if (warm === 1 && Math.random() < 0.5) S.ping(v.x, v.y, 0.25); }
      pull.v += (((pull.on ? 1 : 0) - pull.s) * 60 - pull.v * 6) * dt;
      pull.s += pull.v * dt;
    }

    /* 風でわずかに揺らし、指のまわりは指のほうへ寄せる */
    var dX = 0, dY = 0;
    function disp(x, y) {
      var A = 3 * sc;
      dX = x + A * Math.sin(time * 0.5 + y * 0.006);
      dY = y + A * 0.6 * Math.cos(time * 0.43 + x * 0.006);
      if (Math.abs(pull.s) > 0.002) {
        var ex = pull.x - x, ey = pull.y - y, d2 = ex * ex + ey * ey;
        if (d2 < R * R * 9) { var f = pull.s * 0.5 * Math.exp(-d2 / (R * R)); dX += ex * f; dY += ey * f; }
      }
    }
    function part(n, f, st) {   // 根元から f の割合までの線。茎は 1 つおきに結ぶ（軽くする）
      var m = Math.max(2, Math.floor(n * f));
      c.beginPath(); c.moveTo(px[0], py[0]);
      for (var j = st; j < m - 1; j += st) c.lineTo(px[j], py[j]);
      c.lineTo(px[m - 1], py[m - 1]);
    }
    /* 葉の形。mode 0=全体 1=片側（明るい面） 2=葉脈 */
    function leaves(v, n, ox, oy, mode) {
      c.beginPath();
      for (var l = 0; l < v.leaves.length; l++) {
        var lf = v.leaves[l], k = lf.i;
        if (k >= n) continue;
        var k0 = Math.max(0, k - 2), k1 = Math.min(n - 1, k + 2);
        var ta = Math.atan2(py[k1] - py[k0], px[k1] - px[k0]) + lf.side * (0.95 + 0.1 * Math.sin(time * 1.1 + lf.ph));
        var L = lf.size * lf.g * (2 - lf.g), wd = L * 0.62, ca = Math.cos(ta), sa = Math.sin(ta);
        var bx = px[k] + ca * L * 0.22 + ox, by = py[k] + sa * L * 0.22 + oy, tx = bx + ca * L, ty = by + sa * L;
        var mx = bx + ca * L * 0.26, my = by + sa * L * 0.26;
        if (mode === 2) { c.moveTo(px[k], py[k]); c.lineTo(bx + ca * L * 0.86, by + sa * L * 0.86); continue; }
        c.moveTo(bx, by);
        c.quadraticCurveTo(mx - sa * wd * lf.side, my + ca * wd * lf.side, tx, ty);
        if (mode === 0) c.quadraticCurveTo(mx + sa * wd * lf.side, my - ca * wd * lf.side, bx, by);
        else c.lineTo(bx, by);
      }
    }
    function flowers(v, n, al) {
      var fs = v.flowers, l, f, k, q, a;
      for (var pass = 0; pass < 4; pass++) {
        c.beginPath();
        for (l = 0; l < fs.length; l++) {
          f = fs[l]; k = f.i;
          if (k >= n) continue;
          var k0 = Math.max(0, k - 2), k1 = Math.min(n - 1, k + 2);
          var ta = Math.atan2(py[k1] - py[k0], px[k1] - px[k0]) + f.side * 1.2;
          var e = f.g * f.g * (3 - 2 * f.g), r = f.r * (0.25 + 0.75 * e);
          var x = px[k] + Math.cos(ta) * f.r * 1.3, y = py[k] + Math.sin(ta) * f.r * 1.3;
          if (pass === 0) { c.moveTo(x + 4 * sc + r, y + 6 * sc); c.arc(x + 4 * sc, y + 6 * sc, r, 0, 6.283); }
          else if (pass === 1) {
            /* 花びらの縁は 5 つのゆるい山 */
            for (q = 0; q <= 30; q++) {
              a = q / 30 * 6.283 + f.a;
              var rr = r * (1 + 0.07 * Math.cos(5 * (a - f.a)));
              if (q) c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else c.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
            }
          } else if (pass === 2) { c.moveTo(x + r * 0.6, y); c.arc(x, y, r * 0.6, 0, 6.283); }
          else {
            for (q = 0; q < 5; q++) { a = f.a + q * 1.2566; c.moveTo(x, y); c.lineTo(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92); }
            g.dot(x, y, r * 2, S.pal[5], 0.06 * al * e);
            g.dot(x, y, r * 0.34, S.pal[6], 0.4 * al * e);
          }
        }
        if (pass === 0) { c.fillStyle = 'rgba(0,0,0,0.3)'; c.fill(); }
        else if (pass === 1) { c.fillStyle = S.mixc(5, 0, 0.22); c.fill(); }
        else if (pass === 2) { c.fillStyle = S.mixc(5, 6, 0.25, 0.7); c.fill(); }
        else { c.strokeStyle = S.col(6, 0.8); c.lineWidth = 1.7 * sc; c.stroke(); }
      }
    }
    function draw() {
      c.lineCap = 'round'; c.lineJoin = 'bevel';
      var stem = S.mixc(2, 3, 0.3), dark = S.mixc(0, 2, 0.25, 0.75);
      for (var i = 0; i < vines.length * 2; i++) {
        var v = vines[i % vines.length], n = v.n, z = v.root.z;
        if (n < 2 || z !== (i < vines.length ? 0 : 1)) continue;
        var al = Math.max(0, Math.min(1, v.root.alpha)) * (z ? 1 : 0.55), xs = v.xs, ys = v.ys, j;
        if (px.length < n) { px = new Float32Array(n * 2); py = new Float32Array(n * 2); }
        for (j = 0; j < n; j++) { disp(xs[j], ys[j]); px[j] = dX; py[j] = dY; }
        c.globalAlpha = al;
        if (v.kind === 1) {
          part(n, 1, 1);
          c.strokeStyle = S.mixc(3, 4, 0.55); c.lineWidth = 1.7 * sc; c.stroke();
          continue;
        }
        if (v.leaves.length) { leaves(v, n, 5 * sc, 7 * sc, 0); c.fillStyle = 'rgba(0,0,0,0.3)'; c.fill(); }
        /* 茎: 根元ほど太い。暗い縁 → 緑 → 細い照り */
        var w = (v.depth ? 3.4 : 4.6) * sc;
        part(n, 1, 2);
        c.strokeStyle = dark; c.lineWidth = w + 2.2 * sc; c.stroke();
        c.strokeStyle = stem; c.lineWidth = w * 0.6; c.stroke();
        c.strokeStyle = S.col(3, 0.6); c.lineWidth = w * 0.22; c.stroke();
        part(n, 0.55, 2); c.strokeStyle = stem; c.lineWidth = w; c.stroke();
        if (v.leaves.length) {
          leaves(v, n, 0, 0, 0); c.fillStyle = S.mixc(2, 3, 0.42); c.fill();
          leaves(v, n, 0, 0, 1); c.fillStyle = S.mixc(3, 4, 0.2, 0.62); c.fill();
          leaves(v, n, 0, 0, 2); c.strokeStyle = S.col(4, 0.6); c.lineWidth = 1.1 * sc; c.stroke();
        }
        if (v.flowers.length) flowers(v, n, al);
        /* 伸びている先端は芽が光る */
        if (!v.done) {
          g.dot(px[n - 1], py[n - 1], 11 * sc, S.pal[v.bloom ? 5 : 3], 0.35 * al);
          g.dot(px[n - 1], py[n - 1], 2.6 * sc, S.pal[4], 0.9 * al, 0);
        }
      }
      c.globalAlpha = 1;
      /* 手前を漂う光の粒 */
      for (var m = 0; m < 40; m++) {
        var o = m * 3, ph = motes[o + 2];
        motes[o] += Math.sin(time * 0.3 + ph) * 0.12; motes[o + 1] -= 0.06 + 0.05 * Math.sin(ph * 3);
        if (motes[o + 1] < -10) { motes[o + 1] = H + 10; motes[o] = rnd(0, W); }
        var tw = 0.5 + 0.5 * Math.sin(time * 0.9 + ph * 5);
        g.dot(motes[o], motes[o + 1], (2 + (m % 4)) * sc, S.pal[4], 0.08 + 0.3 * tw * tw);
      }
    }

    /* 開いた時点で、もう何本か伸びている状態にしておく */
    warm = 2.5;
    for (var i = 0; i < 170; i++) update(0.05);
    warm = 1;

    return {
      frame: function (dt) {
        pull.on = S.ptr.length > 0;
        if (pull.on) { pull.x = S.ptr[S.ptr.length - 1].x; pull.y = S.ptr[S.ptr.length - 1].y; }
        update(dt);
        draw();
      },
      /* 押した点から花の咲くつるが四方へ。1 本は指についてくる */
      down: function (p) {
        var a0 = rnd(0, 6.28), root = null, v, i;
        for (i = 0; i < 4; i++) {
          v = makeVine(p.x, p.y, a0 + i * Math.PI / 2 + rnd(-0.3, 0.3), 0, 1, rnd(170, 290) * sc, root);
          if (!root) root = v;
          v.bloom = 1; v.spd = 3; v.kT = rnd(-1, 1) / (40 * sc); v.leafAcc = rnd(8, 20) * sc; v.branchAcc = rnd(24, 50) * sc;
          if (i) grow(v, 0.6 / (0.25 + S.k.speed * 1.6));   // 押した瞬間に、もう指のまわりまで伸びている
        }
        root.follow = true; leads[p.id] = root;
        for (i = 0; i < 2; i++) makeVine(p.x, p.y, a0 + Math.PI / 4 + i * Math.PI, 1, 2, rnd(80, 130) * sc, root);
        root.flowers.push({ i: 0, side: 1, r: 16 * sc, g: 0.3, a: a0 });
      },
      drag: function (p) {
        var v = leads[p.id];
        if (!v) return;
        var dx = p.x - v.x, dy = p.y - v.y, d = Math.hypot(dx, dy);
        if (d < STEP) return;
        var a = Math.atan2(dy, dx), n = Math.floor(d / STEP);
        for (var i = 0; i < n; i++) {
          v.a = a; v.x += Math.cos(a) * STEP; v.y += Math.sin(a) * STEP; v.len += STEP;
          push(v, v.x, v.y); sprout(v);
        }
      },
      /* 離したあとは、指の向きのまま自分で伸び続ける */
      up: function (p) {
        var v = leads[p.id];
        if (!v) return;
        v.follow = false; v.maxLen = v.len + rnd(170, 280) * sc; v.done = false; v.k = 0; v.kT = rnd(-1, 1) / (50 * sc);
        delete leads[p.id];
      }
    };
  }
});
