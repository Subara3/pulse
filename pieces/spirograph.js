/* SPIROGRAPH — 歯のついた輪の内側を歯車が転がり、穴に差したペンが色の線を描く。線は光の層、線に囲まれた色の面と輪と歯車は 2D キャンバス、下敷きはシェーダー */
PULSE.piece('spirograph', {
  pal: ['#07060f', '#1c1840', '#9aa3d6', '#ffd447', '#ff5fa2', '#3fe0c5', '#f6f3ec'],
  look: { bloom: 0.8, thr: 0.5, grain: 0.04, vig: 0.34 },
  music: { mood: 'glass', touch: 'pluck' },
  ink: true,
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.4 },
    { k: 'ring', opts: ['OVAL', 'ROUND'] },
    { k: 'clear', label: 'CLEAR', act: true }
  ],
  frag: `
uniform vec4 uGear;   // 歯車の中心 x, y（CSS px）, 半径, 明るさ
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 下敷き: 暗い板に薄い方眼 */
  vec2 q = (xy - .5 * uRes) / 26.;
  vec2 a = abs(fract(q) - .5), b = abs(fract(q / 5.) - .5);
  float fine = smoothstep(.46, .5, max(a.x, a.y)), major = smoothstep(.488, .5, max(b.x, b.y));
  float mura = fbm2(p * 2.2 + 3.);
  vec3 c = uPal[2] * (fine * .016 + major * .03) * (.5 + mura);
  c += uPal[1] * (mura - .45) * .5;
  /* 歯車の下だけ、板が少し明るい */
  vec2 d = (xy - uGear.xy) / uGear.z;
  c += uPal[2] * exp(-dot(d, d) * 1.1) * .07 * uGear.w;
  return vec4(max(c, 0.), 0.);
}`,
  make: function (S) {
    var c = S.c, g = S.g, W = S.W, H = S.H, TAU = Math.PI * 2;
    var vert = H > W, cx = W / 2, cy = H / 2;
    var T = 144;                       // 輪の歯の数
    var rho = 1, L = 0, P = 1, pitch = 1, td = 1, band = 1;
    /* ペンを差す穴（歯車の半径に対する位置, 角度）。3 本を同時に差す。1 回目と 2 回目で穴を替える */
    var HOLES = [[[0.88, 0], [0.62, 0.85], [0.36, 1.7]], [[0.75, 0.42], [0.49, 1.27], [0.22, 2.12]]];
    var PENS = [3, 4, 5];
    var groups = [], cur = null, sNow = 0, wheelId = 0, phase = 0, wheelT = 0, r = 1;
    var pause = 0, rigA = 1, goal = 0, held = -1, swap = false;
    var gp = [], R2 = 105 * 105;
    var o = { x: 0, y: 0, nx: 0, ny: 0, al: 0 }, pen = [0, 0, 0, 0, 0], tmp = [0, 0, 0], gearU = [0, 0, 1, 1], white = S.pal[6];
    var ringPath = null, wheelPath = null;

    function gcd(a, b) { while (b) { var t = a % b; a = b; b = t; } return a; }

    /* 輪のピッチ線の上の点（s = 線に沿った長さ）。輪の向きに沿った座標で返す */
    function ringPt(s, q) {
      var lap = Math.floor(s / P), m = s - lap * P, A = Math.PI * rho, a;
      if (m < A) { a = -Math.PI / 2 + m / rho; q.nx = Math.cos(a); q.ny = Math.sin(a); q.x = L / 2 + rho * q.nx; q.y = rho * q.ny; }
      else if (m < A + L) { a = Math.PI / 2; q.nx = 0; q.ny = 1; q.x = L / 2 - (m - A); q.y = rho; }
      else if (m < 2 * A + L) { a = Math.PI / 2 + (m - A - L) / rho; q.nx = Math.cos(a); q.ny = Math.sin(a); q.x = -L / 2 + rho * q.nx; q.y = rho * q.ny; }
      else { a = Math.PI * 1.5; q.nx = 0; q.ny = -1; q.x = -L / 2 + (m - 2 * A - L); q.y = -rho; }
      q.al = a + lap * TAU;
    }
    /* 画面の点にいちばん近い、輪の上の位置 */
    function sOf(x, y) {
      var lx = vert ? y - cy : x - cx, ly = vert ? x - cx : y - cy, A = Math.PI * rho, a;
      if (lx > L / 2) return (Math.atan2(ly, lx - L / 2) + Math.PI / 2) * rho;
      if (lx < -L / 2) { a = Math.atan2(ly, lx + L / 2); if (a < 0) a += TAU; return A + L + (a - Math.PI / 2) * rho; }
      return ly > 0 ? A + (L / 2 - lx) : 2 * A + L + (lx + L / 2);
    }
    /* 歯車の中心（out[0,1]）と、穴 h のペン先（out[2,3]）。画面の座標 */
    function penAt(gr, h, s, out) {
      ringPt(s, o);
      var wx = o.x - o.nx * gr.r, wy = o.y - o.ny * gr.r, ph = o.al - s / gr.r + h[1], d = h[0] * gr.r;
      var px = wx + d * Math.cos(ph), py = wy + d * Math.sin(ph);
      if (vert) { out[0] = cx + wy; out[1] = cy + wx; out[2] = cx + py; out[3] = cy + px; }
      else { out[0] = cx + wx; out[1] = cy + wy; out[2] = cx + px; out[3] = cy + py; }
    }

    function shape() {
      var a = Math.min(W, H), b = Math.max(W, H);
      rho = a * 0.435;
      L = S.k.ring ? 0 : Math.max(0, Math.min(rho * 2.4, b - 2 * rho - a * 0.13));
      P = TAU * rho + 2 * L; pitch = P / T; td = pitch * 0.44; band = pitch * 0.85;
      /* 輪: 外枠と、内向きの歯 */
      var p = new Path2D(), e = rho + td / 2 + band, i, k, f = [-0.27, -0.1, 0.1, 0.27], h = [0.5, -0.5, -0.5, 0.5];
      p.arc(L / 2, 0, e, -Math.PI / 2, Math.PI / 2); p.arc(-L / 2, 0, e, Math.PI / 2, Math.PI * 1.5); p.closePath();
      for (i = 0; i <= T; i++) for (k = 0; k < 4; k++) {
        ringPt((i + f[k]) * pitch, o);
        var x = o.x + o.nx * td * h[k], y = o.y + o.ny * td * h[k];
        if (!i && !k) p.moveTo(x, y); else p.lineTo(x, y);
      }
      ringPath = p;
    }
    function pickWheel() {
      /* 輪の丸いところに入る大きさで、4〜11 周で線が閉じる歯数から選ぶ */
      var list = [], k = P / (T * TAU * rho), t, lp, f, pass;
      for (pass = 0; pass < 2 && !list.length; pass++) for (t = 16; t < T; t++) {
        lp = t / gcd(T, t); f = t * k;
        if (f > (pass ? 0.4 : 0.52) && f < 0.8 && lp >= (pass ? 3 : 4) && lp <= (pass ? 14 : 11) && t !== wheelT) list.push(t);
      }
      wheelT = list.length ? list[Math.floor(Math.random() * list.length)] : 60;
      r = wheelT * pitch / TAU; wheelId++;
      /* 歯車: 歯のついた輪郭（歯車の中心が原点） */
      var p = new Path2D(), i, j, f2 = [0.23, 0.4, 0.6, 0.77], h = [-0.5, 0.5, 0.5, -0.5];
      for (i = 0; i <= wheelT; i++) for (j = 0; j < 4; j++) {
        var a = (i + f2[j]) / wheelT * TAU, rr = r + td * h[j] * 0.9;
        if (!i && !j) p.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else p.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      wheelPath = p;
    }
    function begin(s0) {
      var lp = wheelT / gcd(T, wheelT), total = lp * P;
      var ds = Math.max(2.8, total / 7000), n = Math.ceil(total / ds) + 3, i;
      cur = { r: r, holes: HOLES[phase], s0: s0, ds: ds, total: total, n: 0, pts: [], cols: [], al: 0, to: 1, dead: false, wheel: wheelId, fill: null, lit: 0 };
      for (i = 0; i < 3; i++) { cur.pts.push(new Float32Array(n * 2)); cur.cols.push(PENS[(i + phase + wheelId) % 3]); }
      groups.push(cur); sNow = s0; goal = s0;
      /* 前の歯車で描いた線は薄く残し、その次で消す */
      for (i = 0; i < groups.length - 1; i++) {
        var q = groups[i];
        if (q.dead) continue;
        if (q.wheel === wheelId) q.to = 0.7;
        else if (q.wheel === wheelId - 1 && !phase) q.to = 0.24;
        else { q.to = 0; q.dead = true; }
      }
    }
    /* ペンが進んだ分だけ点を足す。戻った分は消す */
    function sync() {
      var gr = cur, want = Math.min(gr.pts[0].length / 2, Math.floor((sNow - gr.s0) / gr.ds + 1e-6) + 1), h;
      while (gr.n < want) {
        for (h = 0; h < 3; h++) { penAt(gr, gr.holes[h], gr.s0 + gr.n * gr.ds, pen); gr.pts[h][gr.n * 2] = pen[2]; gr.pts[h][gr.n * 2 + 1] = pen[3]; }
        gr.n++;
      }
      if (gr.n > want) gr.n = Math.max(1, want);
    }
    function nextGroup() {
      phase++;
      if (phase > 1) { phase = 0; pickWheel(); sNow -= Math.floor(sNow / P) * P; }
      begin(sNow);
    }
    function restart() {
      for (var i = 0; i < groups.length; i++) { groups[i].dead = true; groups[i].to = 0; }
      phase = 0; pickWheel(); pause = 0; swap = false;
      begin(sNow - Math.floor(sNow / P) * P);
    }

    /* 描き終えた線に囲まれたところを、1 つおきに塗る。重なりが色ガラスのような花びらになる */
    function drawFill(gr, dt) {
      var h, i, n = gr.n, st, last = gp.length ? gp[gp.length - 1] : null;
      var done = gr.n * gr.ds >= gr.total - gr.ds * 2;
      gr.lit += ((done ? 1 : 0) - gr.lit) * Math.min(1, dt * 1.1);
      if (done && !gr.fill) {
        gr.fill = []; st = Math.max(1, Math.round(9 / gr.ds));
        for (h = 0; h < 3; h++) {
          var p = new Path2D(), q = gr.pts[h];
          p.moveTo(q[0], q[1]);
          for (i = st; i < n; i += st) p.lineTo(q[2 * i], q[2 * i + 1]);
          p.closePath(); gr.fill.push(p);
        }
      }
      var a = gr.al * gr.lit;
      if (!gr.fill || a < 0.01) return;
      var e = L / 2 + rho;
      for (h = 0; h < 3; h++) {
        var k = gr.cols[h], lg = c.createRadialGradient(cx, cy, rho * 0.1, cx, cy, e);
        lg.addColorStop(0, S.mixc(k, 1, 0.1, 0.62 * a)); lg.addColorStop(0.55, S.mixc(k, 1, 0.42, 0.5 * a)); lg.addColorStop(1, S.mixc(k, 1, 0.15, 0.66 * a));
        c.fillStyle = lg; c.fill(gr.fill[h], 'evenodd');
        if (last) {
          /* 指のまわりの面に灯りがともる */
          var t = c.createRadialGradient(last.x, last.y, 0, last.x, last.y, rho * 0.85);
          t.addColorStop(0, S.mixc(k, 6, 0.15, 0.45 * last.a * a)); t.addColorStop(1, S.col(k, 0));
          c.fillStyle = t; c.fill(gr.fill[h], 'evenodd');
        }
      }
    }

    function drawGroup(gr) {
      /* 何周もする歯車ほど線が重なるので、1 本を薄くする */
      var thin = Math.min(1, 4.5 * P / gr.total), n = gr.n, a0 = 0.62 * gr.al * (0.35 + 0.65 * thin), ng = gp.length, hot = gr === cur ? 110 : 0, i, k, h;
      if (a0 < 0.004) return;
      var lift = Math.max(gr.al, 0.45);
      for (h = 0; h < 3; h++) {
        var p = gr.pts[h], col = S.pal[gr.cols[h]];
        for (i = 1; i < n; i++) {
          var x0 = p[2 * i - 2], y0 = p[2 * i - 1], x1 = p[2 * i], y1 = p[2 * i + 1], a = a0, w = 2.4, b = 0;
          if (hot && i > n - hot) { var f = 1 - (n - i) / hot; a += f * 0.4; w += f * 1.2; }
          for (k = 0; k < ng; k++) {
            var dx = x1 - gp[k].x, dy = y1 - gp[k].y, d2 = dx * dx + dy * dy;
            if (d2 < R2) { var q = 1 - d2 / R2; b += q * q * gp[k].a; }
          }
          if (b > 0.01) {
            /* 指のまわりの線は、太く明るくなる */
            if (b > 1) b = 1;
            var m = b * 0.2;
            tmp[0] = col[0] + (white[0] - col[0]) * m; tmp[1] = col[1] + (white[1] - col[1]) * m; tmp[2] = col[2] + (white[2] - col[2]) * m;
            g.seg(x0, y0, x1, y1, w + b * 1.6 * thin, tmp, a + b * 0.3 * lift * thin);
          } else g.seg(x0, y0, x1, y1, w, col, a);
        }
        if (gr === cur && n > 0) {
          penAt(gr, gr.holes[h], sNow, pen);
          g.seg(p[2 * n - 2], p[2 * n - 1], pen[2], pen[3], 3.2, col, a0 + 0.4);
          g.dot(pen[2], pen[3], 12, col, 0.75 * rigA);
          g.dot(pen[2], pen[3], 3, white, rigA, 0);
        }
      }
    }

    function holesPath(gr, hr) {
      var k, j;
      c.beginPath(); c.arc(0, 0, hr * 1.5, 0, TAU);
      for (j = 0; j < 2; j++) for (k = 0; k < 3; k++) {
        var q = HOLES[j][k], hx = Math.cos(q[1]) * q[0] * gr.r, hy = Math.sin(q[1]) * q[0] * gr.r;
        c.moveTo(hx + hr, hy); c.arc(hx, hy, hr, 0, TAU);
      }
    }
    function drawRig() {
      var gr = cur;
      c.save();
      c.translate(cx, cy);
      if (vert) c.transform(0, 1, 1, 0, 0, 0);
      c.lineJoin = 'round';
      /* 輪 */
      var e = rho + td / 2 + band, lg = c.createLinearGradient(0, -e, 0, e);
      lg.addColorStop(0, S.mixc(2, 0, 0.5)); lg.addColorStop(0.5, S.mixc(2, 0, 0.74)); lg.addColorStop(1, S.mixc(2, 0, 0.6));
      c.fillStyle = lg; c.fill(ringPath, 'evenodd');
      c.strokeStyle = S.col(2, 0.55); c.lineWidth = 1; c.stroke(ringPath);
      /* 歯車: 影 → 半透明の板 → 穴をくり抜く */
      ringPt(sNow, o);
      var wx = o.x - o.nx * gr.r, wy = o.y - o.ny * gr.r, ph = o.al - sNow / gr.r;
      c.globalAlpha = rigA;
      c.save(); c.translate(wx + 5, wy + 7); c.rotate(ph); c.fillStyle = 'rgba(0,0,0,0.3)'; c.fill(wheelPath); c.restore();
      c.translate(wx, wy); c.rotate(ph);
      var wg = c.createRadialGradient(0, 0, gr.r * 0.1, 0, 0, gr.r);
      wg.addColorStop(0, S.col(2, 0.1)); wg.addColorStop(0.8, S.col(2, 0.17)); wg.addColorStop(1, S.col(2, 0.32));
      c.fillStyle = wg; c.fill(wheelPath);
      c.strokeStyle = S.col(6, 0.62); c.lineWidth = 1.3; c.stroke(wheelPath);
      c.strokeStyle = S.col(6, 0.16); c.lineWidth = 1;
      c.beginPath(); c.arc(0, 0, gr.r - td * 1.6, 0, TAU); c.stroke();
      var hr = Math.max(2.5, gr.r * 0.035);
      c.globalCompositeOperation = 'destination-out';
      holesPath(gr, hr); c.fill();
      c.globalCompositeOperation = 'source-over';
      c.strokeStyle = S.col(6, 0.4);
      holesPath(gr, hr); c.stroke();
      c.restore();
    }

    /* 開いたときから模様が見えるように、1 回目は描き終えた状態、2 回目は途中から始める */
    shape(); pickWheel();
    begin(0); sNow = cur.s0 + cur.total; sync();
    phase = 1; begin(sNow); sNow = cur.s0 + cur.total * 0.22; sync(); goal = sNow;
    for (var i0 = 0; i0 < groups.length; i0++) { groups[i0].al = groups[i0].to; groups[i0].lit = i0 ? 0 : 1; }

    function aim(p, first) {
      var m = sNow - Math.floor(sNow / P) * P, d = sOf(p.x, p.y) - m;
      d -= Math.round(d / P) * P;
      /* 押したときは、歯車が指のところまで前へ転がる（すぐ後ろなら戻る） */
      if (first && d < -P * 0.2) d += P;
      goal = Math.max(cur.s0, Math.min(cur.s0 + cur.total, sNow + d));
    }
    function touch(p) {
      var l = gp[gp.length - 1];
      if (!l || Math.hypot(l.x - p.x, l.y - p.y) > 34) { gp.push({ x: p.x, y: p.y, a: 1 }); if (gp.length > 10) gp.shift(); }
      else { l.a = 1; }
    }

    return {
      frame: function (dt) {
        var i, end = cur.s0 + cur.total;
        for (i = gp.length - 1; i >= 0; i--) {
          if (held >= 0 && i === gp.length - 1) { gp[i].a = 1; continue; }
          gp[i].a -= dt * 0.75; if (gp[i].a <= 0) gp.splice(i, 1);
        }
        if (held >= 0 || Math.abs(goal - sNow) > 0.5) {
          var st = (goal - sNow) * Math.min(1, dt * 7), mx = P * 0.75 * dt;
          sNow += Math.max(-mx, Math.min(mx, st));
          if (held < 0 && Math.abs(goal - sNow) <= 0.5) goal = sNow;
        } else if (pause > 0) {
          pause -= dt;
          if (pause <= 0) { nextGroup(); end = cur.s0 + cur.total; swap = false; }
        } else {
          sNow = Math.min(end, sNow + P / 5.2 * (0.4 + S.k.speed * 1.5) * dt); goal = sNow;
          if (sNow >= end - 1e-3) { pause = 1.5; swap = phase === 1; penAt(cur, cur.holes[0], sNow, pen); S.ping(pen[2], pen[3], 0.35); }
        }
        if (sNow > end) sNow = end;
        sync();
        /* 歯車を取り替えるあいだは、歯車を薄くする */
        var to = swap && pause > 0 ? 0 : 1;
        rigA += (to - rigA) * Math.min(1, dt * (to ? 3 : 5));

        for (i = 0; i < groups.length; i++) drawFill(groups[i], dt);
        drawRig();
        for (i = groups.length - 1; i >= 0; i--) {
          var gr = groups[i];
          gr.al += (gr.to - gr.al) * Math.min(1, dt * (gr.dead ? 1.6 : 0.7));
          if (gr.dead && gr.al < 0.01) groups.splice(i, 1);
        }
        for (i = 0; i < groups.length; i++) drawGroup(groups[i]);
        penAt(cur, cur.holes[0], sNow, pen);
        gearU[0] = pen[0]; gearU[1] = pen[1]; gearU[2] = cur.r; gearU[3] = rigA;
      },
      uniforms: function () { return { uGear: gearU }; },
      down: function (p) { if (held < 0) { held = p.id; aim(p, true); } touch(p); },
      drag: function (p) { if (held === p.id) aim(p, false); touch(p); },
      up: function (p) { if (held === p.id) { held = -1; goal = sNow; } },
      set: function (k) {
        if (k === 'ring') { shape(); restart(); }
        if (k === 'clear') restart();
      }
    };
  }
});
