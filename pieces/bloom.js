/* BLOOM — 重なり合って咲く花。花びらは先に作った絵を 1 枚ずつ回して重ね、しべと花粉は光の層で描く */
PULSE.piece('bloom', {
  /*     0 地      1 葉       2 濃い紫    3 藤色     4 珊瑚     5 桃       6 白       7 しべ */
  pal: ['#040507', '#0e3a34', '#4a1f86', '#b592ff', '#ff6a4d', '#ffc3a0', '#fff4ea', '#ffc845'],
  look: { bloom: 0.6, thr: 0.86, grain: 0.03, vig: 0.4, emit: 0.05 },
  music: { mood: 'dawn', touch: 'chime' },
  ink: true,
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.4 },
    { k: 'wind', label: 'WIND', v: 0.4 }
  ],
  frag: `
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 奥の茂み: ぼやけた葉と、もれてくる光 */
  vec2 q = p * 1.7 + .05 * vec2(sin(uT * .2), cos(uT * .17));
  float n = fbm2(q + 3.), m = fbm2(q * 2.3 - uT * .015);
  vec3 c = mix(uPal[0], uPal[1] * .55, smoothstep(.3, .75, n) * (.35 + .65 * m));
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    vec2 o = (vec2(h11(fi + 1.), h11(fi + 21.)) * 2. - 1.) * uRes / min(uRes.x, uRes.y) + .06 * vec2(sin(uT * .13 + fi), cos(uT * .11 + fi * 2.));
    float r = .12 + .16 * h11(fi + 5.), d = length(p - o);
    c += mix(uPal[2], uPal[4], h11(fi + 11.) * .6) * .07 * smoothstep(r, r * .6, d);
  }
  return vec4(c, 1.);
}`,
  make: function (S) {
    var c = S.c, g = S.g, W = S.W, H = S.H, TAU = Math.PI * 2;
    var GOLD = Math.PI * (3 - Math.sqrt(5));
    var rnd = S.rand;
    function smooth(t) { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }

    /* ---- 花びらの絵。形 3 × 色 5 × 明るさ 3。根元が左、先が右 */
    var SW = 200, SH = 120, BX = 12, LEN = 172;
    var TONES = [[2, 3, 6], [4, 5, 6], [4, 6, 6], [2, 4, 5], [4, 7, 6]];   // 根元・中ほど・先の縁
    function shape(x, kind) {
      var my = SH / 2, w = [40, 50, 30][kind], e = BX + LEN;
      x.beginPath(); x.moveTo(BX, my);
      if (kind === 0) {
        x.bezierCurveTo(BX + 40, my - w * 0.5, BX + 80, my - w * 1.15, e - 26, my - w * 0.72);
        x.quadraticCurveTo(e, my - w * 0.4, e, my);
        x.quadraticCurveTo(e, my + w * 0.4, e - 26, my + w * 0.72);
        x.bezierCurveTo(BX + 80, my + w * 1.15, BX + 40, my + w * 0.5, BX, my);
      } else if (kind === 1) {   // 先が浅く割れた幅の広い花びら
        x.bezierCurveTo(BX + 30, my - w * 0.4, BX + 70, my - w * 1.3, e - 18, my - w * 0.78);
        x.quadraticCurveTo(e + 4, my - w * 0.4, e - 10, my);
        x.quadraticCurveTo(e + 4, my + w * 0.4, e - 18, my + w * 0.78);
        x.bezierCurveTo(BX + 70, my + w * 1.3, BX + 30, my + w * 0.4, BX, my);
      } else {   // 先のとがった花びら
        x.bezierCurveTo(BX + 40, my - w * 0.9, BX + 100, my - w * 1.25, e, my);
        x.bezierCurveTo(BX + 100, my + w * 1.25, BX + 40, my + w * 0.9, BX, my);
      }
      x.closePath();
    }
    function petalArt(kind, tone, lv) {
      var cv = document.createElement('canvas'); cv.width = SW; cv.height = SH;
      var x = cv.getContext('2d'), t = TONES[tone], my = SH / 2, i, gr;
      x.save(); x.shadowColor = 'rgba(4,0,10,0.75)'; x.shadowBlur = 11; x.shadowOffsetY = 1;
      shape(x, kind); x.fillStyle = S.col(t[0]); x.fill(); x.restore();
      x.save(); shape(x, kind); x.clip();
      gr = x.createLinearGradient(BX, 0, BX + LEN, 0);
      gr.addColorStop(0, S.mixc(t[0], 0, 0.72)); gr.addColorStop(0.3, S.mixc(t[0], 0, 0.25));
      gr.addColorStop(0.72, S.mixc(t[0], t[1], 0.72)); gr.addColorStop(1, S.mixc(t[1], t[2], 0.35));
      x.fillStyle = gr; x.fillRect(0, 0, SW, SH);
      /* 丸みの陰と、まん中のくぼみ */
      gr = x.createLinearGradient(0, my - 52, 0, my + 52);
      gr.addColorStop(0, 'rgba(255,255,255,0.2)'); gr.addColorStop(0.44, 'rgba(255,255,255,0.02)');
      gr.addColorStop(0.52, 'rgba(10,0,20,0.24)'); gr.addColorStop(0.62, 'rgba(10,0,20,0.04)'); gr.addColorStop(1, 'rgba(10,0,20,0.4)');
      x.fillStyle = gr; x.fillRect(0, 0, SW, SH);
      /* 筋 */
      for (i = -5; i <= 5; i++) {
        x.strokeStyle = i % 2 ? S.col(t[2], 0.13) : S.col(t[0], 0.3); x.lineWidth = 1.3;
        x.beginPath(); x.moveTo(BX, my); x.quadraticCurveTo(BX + LEN * 0.5, my + i * 9.5, BX + LEN * 0.97, my + i * 7); x.stroke();
      }
      if (lv < 2) { x.globalCompositeOperation = 'multiply'; x.fillStyle = S.mixc(t[1], 6, lv ? 0.6 : 0.12); x.fillRect(0, 0, SW, SH); x.globalCompositeOperation = 'source-over'; }
      x.restore();
      shape(x, kind); x.strokeStyle = S.col(t[2], 0.1 + lv * 0.14); x.lineWidth = 1.4; x.stroke();
      return cv;
    }
    var art = [];
    for (var k = 0; k < 3; k++) for (var t = 0; t < 5; t++) for (var l = 0; l < 3; l++) art.push(petalArt(k, t, l));
    /* 葉の絵 */
    var leafArt = [0, 1].map(function (v) {
      var cv = document.createElement('canvas'); cv.width = SW; cv.height = SH;
      var x = cv.getContext('2d'), my = SH / 2, i;
      x.shadowColor = 'rgba(0,0,0,0.8)'; x.shadowBlur = 10;
      shape(x, 2); x.fillStyle = S.mixc(1, 0, 0.3); x.fill(); x.shadowBlur = 0;
      x.save(); x.clip();
      var gr = x.createLinearGradient(0, my - 34, 0, my + 34);
      gr.addColorStop(0, S.mixc(1, 7, v ? 0.24 : 0.1)); gr.addColorStop(0.5, S.col(1)); gr.addColorStop(0.51, S.mixc(1, 0, 0.55)); gr.addColorStop(1, S.mixc(1, 0, 0.2));
      x.fillStyle = gr; x.fillRect(0, 0, SW, SH);
      x.strokeStyle = S.mixc(1, 7, 0.4, 0.4); x.lineWidth = 1.5;
      x.beginPath(); x.moveTo(BX, my); x.lineTo(BX + LEN, my);
      for (i = 1; i < 8; i++) { x.moveTo(BX + i * 21, my); x.lineTo(BX + i * 21 + 26, my - 32); x.moveTo(BX + i * 21, my); x.lineTo(BX + i * 21 + 26, my + 32); }
      x.stroke(); x.restore();
      return cv;
    });
    function draw(img, x, y, a, len, wid, al) {
      c.save(); c.translate(x, y); c.rotate(a); c.scale(len / LEN, wid / 100);
      c.globalAlpha = al; c.drawImage(img, -BX, -SH / 2); c.restore();
    }

    /* ---- 花 */
    var flowers = [], touched = [], loose = [], motes = [];
    var base = Math.sqrt(W * H / (W > H ? 21 : 16)) * 0.62;
    function setup(f) {
      f.kind = Math.floor(rnd(0, 3)); f.n = [30, 22, 38][f.kind] + Math.floor(rnd(-3, 4));
      f.w = [0.5, 0.72, 0.42][f.kind]; f.rot = rnd(0, TAU); f.ph = rnd(0, TAU);
      f.open = rnd(9, 13); f.hold = rnd(16, 34); f.shed = rnd(8, 12); f.gone = 0; f.t = 0; f.rang = false;
      return f;
    }
    var tries = 0, tone = 0;
    while (tries++ < 2600 && flowers.length < 46) {
      var R = base * (tries < 260 ? rnd(1.25, 1.55) : tries < 1000 ? rnd(0.85, 1.1) : rnd(0.42, 0.66));
      var x = rnd(-0.02, 1.02) * W, y = rnd(-0.02, 1.02) * H, ok = true;
      for (var i = 0; i < flowers.length && ok; i++) if (Math.hypot(flowers[i].x - x, flowers[i].y - y) < (flowers[i].R + R) * 0.79) ok = false;
      if (!ok) continue;
      var f = setup({ x: x, y: y, R: R, ox: 0, oy: 0, tone: tone++ % 4, touch: false });
      f.t = Math.random() < 0.68 ? rnd(f.open * 0.75, f.open + f.hold) : rnd(0, f.open * 0.6);
      flowers.push(f);
    }
    flowers.sort(function (a, b) { return a.R - b.R; });
    var leaves = [];
    for (i = 0; i < Math.min(110, W * H / 9000); i++) leaves.push({ x: rnd(0, W), y: rnd(0, H), a: rnd(0, TAU), l: base * rnd(0.8, 1.7), v: i % 2, ph: rnd(0, TAU) });

    function letGo(f, i, x, y, a, len, wid) {
      loose.push({ img: art[(f.kind * 5 + f.tone) * 3 + 2], x: x + Math.cos(a) * len * 0.5, y: y + Math.sin(a) * len * 0.5, a: a, len: len, w: wid,
        vx: Math.cos(a) * 60, vy: Math.sin(a) * 60, va: rnd(-0.7, 0.7), ph: rnd(0, TAU), t: 0, life: rnd(7, 12) });
      if (loose.length > 220) loose.shift();
    }
    function drawFlower(f, dt, rate) {
      f.t += dt * rate;
      var x = f.x + f.ox, y = f.y + f.oy, T1 = f.open, T2 = T1 + f.hold, T3 = T2 + f.shed;
      var sway = Math.sin(S.t * 0.5 + f.ph) * 0.025, n = f.n, wantGone = 0;
      if (f.t > T2) wantGone = Math.min(n, Math.floor((f.t - T2) / f.shed * n));
      var born = f.touch ? smooth(f.t / 0.5) : smooth(f.t / 3), openAll = 0;
      for (var i = f.gone; i < n; i++) {
        var u = i / (n - 1);   // 0=外側 1=内側
        var e = smooth((f.t / T1 - u * 0.62) / 0.38);
        openAll += e;
        /* 開ききった長さは内側ほど短い。つぼみのうちは中心に立って短く見える */
        var full = 1 - 0.72 * Math.pow(u, 0.85);
        var len = f.R * born * (0.2 + 0.1 * (1 - u) + (full - 0.2 - 0.1 * (1 - u)) * e) * (1 + 0.015 * Math.sin(S.t * 0.8 + i + f.ph));
        var wid = f.R * f.w * born * (0.42 + 0.58 * e) * (1 - 0.45 * u);
        var a = f.rot + i * GOLD + sway * (1 + u) + (1 - e) * 1.1;
        if (i < wantGone) { letGo(f, i, x, y, a, len, wid); continue; }
        var lv = f.touch ? 2 : u < 0.22 ? 0 : u < 0.55 ? 1 : 2;
        draw(art[(f.kind * 5 + f.tone) * 3 + lv], x, y, a, len, wid, 1);
      }
      f.gone = Math.max(f.gone, wantGone);
      openAll /= n;
      if (!f.rang && openAll > 0.9) { f.rang = true; if (f.R > base) S.ping(x, y, 0.25); }
      /* しべ */
      var st = smooth((f.t / T1 - 0.72) / 0.28) * (f.t > T3 ? Math.max(0, 1 - (f.t - T3) / 2) : 1);
      if (st > 0.02) {
        var core = f.R * 0.14 * st;
        c.fillStyle = S.mixc(2, 0, 0.5, 0.75 * st); c.beginPath(); c.arc(x, y, core * 1.15, 0, TAU); c.fill();
        for (i = 0; i < 26; i++) {
          var sr = core * Math.sqrt((i + 0.5) / 26) * 1.15, sa = i * GOLD + f.rot + sway * 3;
          g.disc(x + Math.cos(sa) * sr, y + Math.sin(sa) * sr, core * 0.13, S.pal[i > 16 ? 7 : 4], st);
        }
        g.dot(x, y, core * 2.4, S.pal[7], 0.07 * st);
      }
      return f.t > T3 + 2;
    }

    var sw = {};   // 指ごとの、最後に花を置いた場所
    function plant(x, y, R) {
      touched.push(Object.assign(setup({}), { x: x, y: y, R: R, ox: 0, oy: 0, tone: 4, touch: true, open: 1.6, hold: rnd(5, 8), shed: 3.5 }));
      if (touched.length > 12) touched[0].t = Math.max(touched[0].t, touched[0].open + touched[0].hold);
      if (touched.length > 16) touched.shift();
      for (var i = 0; i < 16; i++) mote(x, y, 70);
    }
    function mote(x, y, v) {
      var a = rnd(0, TAU), s = Math.random() * v;
      motes.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: rnd(2, 5), r: rnd(1.6, 3.4) });
      if (motes.length > 200) motes.shift();
    }

    return {
      frame: function (dt) {
        var i, j, f, h, rate = 0.35 + S.k.speed * 1.7, wind = S.k.wind;
        for (i = 0; i < leaves.length; i++) { f = leaves[i]; draw(leafArt[f.v], f.x, f.y, f.a + 0.05 * Math.sin(S.t * 0.4 + f.ph), f.l, f.l * 0.62, 0.95); }

        /* 触って咲いた花が、まわりの花を押しのける */
        for (i = 0; i < flowers.length; i++) {
          f = flowers[i]; var tx = 0, ty = 0;
          for (j = 0; j < touched.length; j++) {
            h = touched[j];
            var dx = f.x - h.x, dy = f.y - h.y, d = Math.hypot(dx, dy) || 1, need = (f.R + h.R) * 0.8 - d;
            if (need > 0) { var on = smooth(h.t / 0.7) * (1 - smooth((h.t - h.open - h.hold) / h.shed)); need = Math.min(need, h.R * 0.9) * on; tx += dx / d * need; ty += dy / d * need; }
          }
          f.ox += (tx - f.ox) * Math.min(1, dt * 5); f.oy += (ty - f.oy) * Math.min(1, dt * 5);
          if (drawFlower(f, dt, rate)) { setup(f); f.tone = Math.floor(rnd(0, 4)); }
        }
        for (i = touched.length - 1; i >= 0; i--) if (touched[i].t > touched[i].open + touched[i].hold + touched[i].shed + 2) touched.splice(i, 1);
        for (i = 0; i < touched.length; i++) drawFlower(touched[i], dt, 1);

        /* 散った花びら */
        var gx = (8 + 46 * wind) * (0.6 + 0.4 * Math.sin(S.t * 0.23)), gy = 10 + 14 * wind;
        for (i = loose.length - 1; i >= 0; i--) {
          var q = loose[i]; q.t += dt;
          if (q.t > q.life) { loose.splice(i, 1); continue; }
          var fx = gx + Math.sin(S.t * 0.9 + q.ph) * 16, fy = gy + Math.cos(S.t * 0.7 + q.ph) * 10;
          for (j = 0; j < S.ptr.length; j++) {
            var p = S.ptr[j], pd = Math.hypot(q.x - p.x, q.y - p.y), near = Math.exp(-pd * pd / 26000);
            fx += p.vx * near * 0.9; fy += p.vy * near * 0.9;
          }
          q.vx += (fx - q.vx) * Math.min(1, dt * 1.8); q.vy += (fy - q.vy) * Math.min(1, dt * 1.8);
          q.x += q.vx * dt; q.y += q.vy * dt; q.a += q.va * dt;
          var fl = 0.62 + 0.38 * Math.cos(q.t * 1.5 + q.ph);
          var al = smooth((q.life - q.t) / 2);
          var sc = 0.55 + 0.45 * smooth(1 - q.t / 1.6), ql = q.len * sc, ca = Math.cos(q.a) * ql * 0.5, sa2 = Math.sin(q.a) * ql * 0.5;
          draw(q.img, q.x - ca, q.y - sa2, q.a, ql, q.w * fl * sc, al);
        }

        /* 花粉 */
        if (Math.random() < dt * 7) mote(rnd(0, W), rnd(0, H), 8);
        for (i = motes.length - 1; i >= 0; i--) {
          var m = motes[i]; m.t += dt;
          if (m.t > m.life) { motes.splice(i, 1); continue; }
          m.vx += (gx * 0.5 - m.vx) * dt; m.vy += (-7 - m.vy) * dt; m.x += m.vx * dt; m.y += m.vy * dt;
          g.dot(m.x, m.y, m.r, S.pal[i % 3 ? 7 : 6], 0.8 * Math.sin(Math.PI * m.t / m.life));
        }
        for (i = 0; i < S.ptr.length; i++) g.dot(S.ptr[i].x, S.ptr[i].y, 90, S.pal[7], 0.05);
      },
      down: function (p) { plant(p.x, p.y, base * 1.15); sw[p.id] = { x: p.x, y: p.y }; },
      drag: function (p) {
        var s = sw[p.id]; if (!s) return;
        if (Math.hypot(p.x - s.x, p.y - s.y) > base * 0.95) { s.x = p.x; s.y = p.y; plant(p.x, p.y, base * rnd(0.6, 0.95)); }
        else if (Math.random() < 0.3) mote(p.x, p.y, 40);
      },
      up: function (p) { delete sw[p.id]; for (var i = 0; i < 14; i++) mote(p.x, p.y, 110); }
    };
  }
});
