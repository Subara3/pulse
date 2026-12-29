/* FALLEN — 真上から見た落ち葉。葉は 2D で重ね、土と木もれ日は シェーダーで合わせる */
PULSE.piece('fallen', {
  /*     0 地      1 土       2 深紅     3 朱       4 銀杏     5 臙脂紫   6 苔       7 日差し */
  pal: ['#070404', '#2a1a14', '#a8141c', '#f2521a', '#ffc01e', '#6a1f45', '#6f8a26', '#ffe3a8'],
  look: { bloom: 0.5, thr: 0.8, grain: 0.035, vig: 0.42 },
  music: { mood: 'warm', touch: 'soft' },
  ink: 'data',
  ctl: [
    { k: 'fall', label: 'FALL', v: 0.45 },
    { k: 'wind', label: 'WIND', v: 0.4 },
    { k: 'kind', opts: ['MIX', 'MAPLE', 'GINKGO'] }
  ],
  frag: `
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 湿った土と苔 */
  float n = fbm2(xy * .012), m = n2(xy * .19), f = n2(xy * .55 + 9.);
  vec3 soil = uPal[1] * (.25 + .7 * n) * (.55 + .6 * m) * (.7 + .5 * f);
  soil = mix(soil, uPal[6] * .3 * (.4 + .9 * f) * (.5 + m), smoothstep(.5, .68, fbm2(xy * .007 + 5.)));
  vec4 t = texture(uInk, uv);
  vec3 leaf = pow(max(t.rgb / max(t.a, .004), 0.), vec3(2.2));
  vec3 c = mix(soil, leaf, t.a);
  /* 梢ごしの光。明るいところと陰がゆっくり動く */
  vec2 q = p * 1.15 + vec2(.1 * sin(uT * .13), uT * .012);
  float a = fbm2(q + .12 * vec2(sin(uT * .31 + p.y * 3.), cos(uT * .27 + p.x * 3.)));
  float b = n2(p * 5.5 + .25 * vec2(sin(uT * .5), cos(uT * .41)));
  float sun = smoothstep(.42, .64, a + .13 * (b - .5));
  vec3 lit = mix(vec3(.42, .38, .56), uPal[7] * 1.55, sun);
  c *= lit;
  c += uPal[7] * .012 * sun;
  float d = length(xy - uPtr.xy);
  c += c * uPal[7] * 1.1 * uPtr.w * exp(-d * d / 26000.);
  return vec4(c, 1.);
}`,
  make: function (S) {
    var c = S.c, g = S.g, W = S.W, H = S.H, TAU = Math.PI * 2, rnd = S.rand;
    var Z = Math.max(58, Math.min(104, Math.min(W, H) * 0.125));   // 葉の大きさ
    var MAX = Math.min(820, Math.round(W * H / (Z * Z * 0.21)));
    var SZ = 176, i, k;

    /* ---- 葉の絵。先端が +x。半径 1 の形を SZ の絵に描く */
    function pathMaple(x, sh) {
      x.beginPath();
      var tips = [0, 0.82, -0.82, 1.72, -1.72, 2.5, -2.5].sort(function (a, b) { return a - b; }), len = { 0: 1, 0.82: 0.92, 1.72: 0.72, 2.5: 0.42 };
      x.moveTo(-0.34, 0);
      for (var i = 0; i < tips.length; i++) {
        var a = tips[i], l = len[Math.abs(a)], w = 0.16 + l * 0.07 * sh;
        var prev = i ? (tips[i - 1] + a) / 2 : a - 0.42, next = i < 6 ? (a + tips[i + 1]) / 2 : a + 0.42;
        x.lineTo(-0.1 + Math.cos(prev) * 0.3, Math.sin(prev) * 0.3);
        for (var s = -1; s <= 1; s += 2) {
          var at = function (r, o) { x.lineTo(-0.1 + Math.cos(a) * r - Math.sin(a) * o, Math.sin(a) * r + Math.cos(a) * o); };
          if (s < 0) { at(l * 0.55, -w * 0.95); at(l * 0.62, -w * 0.72); at(l * 0.74, -w * 0.78); at(l * 0.8, -w * 0.4); at(l * 1.06, 0); }
          else { at(l * 0.8, w * 0.4); at(l * 0.74, w * 0.78); at(l * 0.62, w * 0.72); at(l * 0.55, w * 0.95); }
        }
        x.lineTo(-0.1 + Math.cos(next) * 0.3, Math.sin(next) * 0.3);
      }
      x.closePath();
    }
    function pathGinkgo(x) {
      x.beginPath(); x.moveTo(-0.55, 0); x.quadraticCurveTo(-0.1, -0.2, 0.1, -0.88);
      for (var i = 0; i <= 26; i++) {
        var a = -1.12 + i / 26 * 2.24, r = 1.12 + 0.03 * Math.sin(i * 2.3) - 0.34 * Math.exp(-Math.pow((a - 0.03) / 0.07, 2));
        x.lineTo(-0.36 + Math.cos(a) * r, Math.sin(a) * r * 0.98);
      }
      x.quadraticCurveTo(-0.1, 0.2, -0.55, 0); x.closePath();
    }
    function pathOval(x, w) {
      x.beginPath(); x.moveTo(1, 0);
      for (var s = 1; s >= -1; s -= 2) for (var i = 1; i <= 22; i++) {
        var u = s > 0 ? i / 22 : 1 - i / 22, h = w * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.86)), 0.8) + (i % 2 ? 0.018 : 0);
        x.lineTo(1 - 1.85 * u, h * s);
      }
      x.closePath();
    }
    function outline(x, kind, v) { if (kind === 0) pathMaple(x, v ? 1 : 1.7); else if (kind === 1) pathGinkgo(x); else pathOval(x, v ? 0.42 : 0.32); }
    function veins(x, kind) {
      var i, s; x.beginPath();
      if (kind === 0) [0, 0.82, -0.82, 1.72, -1.72, 2.5, -2.5].forEach(function (a, i) {
        var l = [0.92, 0.84, 0.84, 0.64, 0.64, 0.34, 0.34][i]; x.moveTo(-0.1, 0); x.lineTo(-0.1 + Math.cos(a) * l, Math.sin(a) * l);
        for (var q = 0.4; q < 0.75; q += 0.17) for (var s = -1; s <= 1; s += 2) { x.moveTo(-0.1 + Math.cos(a) * l * q, Math.sin(a) * l * q); x.lineTo(-0.1 + Math.cos(a) * l * (q + 0.12) - Math.sin(a) * s * 0.1, Math.sin(a) * l * (q + 0.12) + Math.cos(a) * s * 0.1); }
      });
      else if (kind === 1) for (i = 0; i < 17; i++) { var a = -1.05 + i / 16 * 2.1; x.moveTo(-0.5, 0); x.quadraticCurveTo(-0.15, Math.sin(a) * 0.16, -0.36 + Math.cos(a) * 1.02, Math.sin(a) * 1); }
      else { x.moveTo(-0.85, 0); x.lineTo(0.95, 0); for (i = 0; i < 7; i++) for (s = -1; s <= 1; s += 2) { x.moveTo(-0.65 + i * 0.22, 0); x.quadraticCurveTo(-0.5 + i * 0.22, s * 0.13, -0.38 + i * 0.22, s * 0.27); } }
      x.stroke();
    }
    var LOOK = [[0, 2, 3, 0], [0, 3, 4, 0], [0, 2, 5, 1], [0, 3, 2, 1], [1, 4, 7, 0], [1, 4, 6, 0], [2, 3, 4, 0], [2, 5, 2, 1], [2, 6, 4, 0], [2, 4, 3, 1]];
    function leafArt(l, age) {
      var cv = document.createElement('canvas'); cv.width = cv.height = SZ;
      var x = cv.getContext('2d'), kind = l[0], gr, i;
      x.translate(SZ / 2, SZ / 2); x.scale(SZ * 0.4, SZ * 0.4);
      x.save(); x.shadowColor = 'rgba(3,0,4,0.85)'; x.shadowBlur = 13; x.shadowOffsetX = 4; x.shadowOffsetY = 6;
      x.strokeStyle = S.mixc(l[1], 0, 0.35 + age * 0.2); x.lineWidth = 0.055; x.lineCap = 'round';
      x.beginPath(); x.moveTo(kind === 2 ? -0.8 : -0.4, 0); x.quadraticCurveTo(-0.85, 0.02, -1.13, 0.1); x.stroke();
      outline(x, kind, l[3]); x.fillStyle = S.col(l[1]); x.fill(); x.restore();
      outline(x, kind, l[3]); x.save(); x.clip();
      gr = x.createRadialGradient(-0.15, 0, 0.05, 0, 0, 1.1);
      gr.addColorStop(0, S.mixc(l[1], l[2], 0.75)); gr.addColorStop(0.5, S.mixc(l[1], l[2], 0.2)); gr.addColorStop(1, S.mixc(l[1], 2, kind === 1 ? 0.08 : 0.3));
      x.fillStyle = gr; x.fillRect(-1.3, -1.3, 2.6, 2.6);
      gr = x.createLinearGradient(0, -0.8, 0, 0.8); gr.addColorStop(0, 'rgba(255,240,200,0.24)'); gr.addColorStop(0.5, 'rgba(255,240,200,0)'); gr.addColorStop(1, 'rgba(20,0,16,0.34)');
      x.fillStyle = gr; x.fillRect(-1.3, -1.3, 2.6, 2.6);
      for (i = 0; i < 12; i++) { x.fillStyle = 'rgba(40,8,8,' + rnd(0.05, 0.22) + ')'; x.beginPath(); x.arc(rnd(-0.8, 0.9), rnd(-0.8, 0.8), rnd(0.02, 0.09), 0, TAU); x.fill(); }
      x.strokeStyle = 'rgba(30,2,8,0.4)'; x.lineWidth = 0.034; veins(x, kind);
      x.translate(0, -0.014); x.strokeStyle = S.col(7, 0.42); x.lineWidth = 0.015; veins(x, kind); x.translate(0, 0.014);
      if (age) { x.fillStyle = S.mixc(1, 0, 0.3, age === 1 ? 0.4 : 0.72); x.fillRect(-1.3, -1.3, 2.6, 2.6); }
      x.restore();
      return cv;
    }
    var art = LOOK.map(function (l) { return [leafArt(l, 0), leafArt(l, 1), leafArt(l, 2)]; });
    var shade = [0, 1, 2].map(function (kind) {
      var cv = document.createElement('canvas'); cv.width = cv.height = 96; var x = cv.getContext('2d');
      x.translate(48, 48); x.shadowColor = 'rgba(4,0,8,1)'; x.shadowBlur = 9; x.scale(35, 35); outline(x, kind, 1); x.fillStyle = 'rgba(4,0,8,1)'; x.fill(); return cv;
    });

    var ground = [], air = [];
    function pick() {
      if (S.k.kind === 1) return Math.floor(rnd(0, 4)); if (S.k.kind === 2) return Math.random() < 0.7 ? 4 : 5;
      return Math.floor(rnd(0, LOOK.length));
    }
    function leaf(x, y) { return { l: pick(), x: x, y: y, a: rnd(0, TAU), s: Z * rnd(0.72, 1.25), sq: rnd(0.8, 1), vx: 0, vy: 0, va: 0, age: 0, z: 0, vz: 0, tm: 0, vt: 0, ph: rnd(0, TAU), hot: 0, in: 1 }; }
    for (i = 0; i < MAX * 0.94; i++) { var q = leaf(rnd(-0.03, 1.03) * W, rnd(-0.03, 1.03) * H); q.age = (1 - i / MAX) * 1.05; ground.push(q); }
    function drop() {
      var f = leaf(rnd(-0.05, 1.0) * W, rnd(-0.05, 1.05) * H);
      f.z = 1; f.vz = -rnd(0.1, 0.17); f.vt = rnd(0.7, 1.6); f.tm = rnd(0, TAU); f.va = rnd(-0.8, 0.8); f.in = 0; air.push(f);
    }
    for (i = 0; i < 16; i++) { drop(); air[i].z = Math.random(); air[i].in = 1; }
    function lift(i, vx, vy, vz) {   // 地面の葉を舞い上げる
      var f = ground[i]; ground.splice(i, 1);
      f.vx = vx; f.vy = vy; f.vz = vz; f.vt = rnd(2, 5) * (Math.random() < 0.5 ? 1 : -1); f.tm = 0; f.va = rnd(-3, 3); f.age = 0; f.in = 1; f.z = 0.01; air.push(f);
    }
    var acc = 0, gustT = 6, gust = 0, ga = 0;
    function put(img, f, x, y, s, sy, al, half) {
      c.save(); c.translate(x, y); c.rotate(f.a); c.scale(s / half, s / half * sy); c.globalAlpha = al; c.drawImage(img, -img.width / 2, -img.height / 2); c.restore();
    }

    return {
      frame: function (dt) {
        var i, f, n, wind = S.k.wind, drag = Math.exp(-dt * 3.2);
        acc += dt * (1 + S.k.fall * 11) * Math.min(1.4, W * H / 900000 + 0.3);
        while (acc > 1) { acc--; if (air.length < 130) drop(); }
        gustT -= dt; if (gustT < 0) { gustT = rnd(6, 12); gust = 1; ga = rnd(-0.5, 0.5); }
        gust *= Math.exp(-dt * 0.7);
        var wx = Math.cos(ga) * (12 + 130 * gust) * wind, wy = Math.sin(ga) * (12 + 130 * gust) * wind;
        /* 風が強いときは、上のほうの葉が何枚かめくれて飛ぶ */
        if (gust > 0.3 && Math.random() < dt * 14 * wind && ground.length > 50) { i = ground.length - 1 - Math.floor(Math.random() * 60); lift(i, wx * 0.8 + rnd(-20, 20), wy + rnd(-30, 30), rnd(0.35, 0.6)); }

        while (ground.length > MAX) ground.shift();
        n = ground.length;
        for (i = 0; i < n; i++) {
          f = ground[i];
          if (f.vx || f.vy) { f.x += f.vx * dt; f.y += f.vy * dt; f.a += f.va * dt; f.vx *= drag; f.vy *= drag; f.va *= drag; if (Math.abs(f.vx) + Math.abs(f.vy) < 1) f.vx = f.vy = f.va = 0; }
          var rank = 1 - i / MAX; if (f.age < rank) f.age += dt * 0.05;
          var lv = f.age < 0.42 ? 0 : f.age < 0.75 ? 1 : 2, sink = Math.min(1, (i + MAX - n) / 26);
          if (f.x < -Z || f.x > W + Z || f.y < -Z || f.y > H + Z) continue;
          put(art[f.l][lv], f, f.x, f.y, f.s * 0.62, f.sq, sink, SZ * 0.4);
        }
        for (i = 0; i < air.length; i++) { f = air[i]; var al = 0.42 * (1 - f.z * 0.6) * f.in; put(shade[LOOK[f.l][0]], f, f.x + f.z * Z * 0.9, f.y + f.z * Z * 1.3, f.s * 0.62 * (1 + f.z * 0.25), Math.max(0.16, Math.abs(Math.cos(f.tm))), al, 35); }
        for (i = air.length - 1; i >= 0; i--) {
          f = air[i];
          f.in = Math.min(1, f.in + dt * 0.9); f.tm += f.vt * dt * (f.z > 0.12 ? 1 : 0.4); f.a += (f.va + Math.sin(S.t * 1.3 + f.ph) * 0.5) * dt;
          f.vz += (-0.15 - f.vz) * dt * 1.5; f.z += f.vz * dt;
          f.vx += (wx + Math.cos(S.t * 1.1 + f.ph) * 42 - f.vx) * dt * 1.4; f.vy += (wy + Math.sin(S.t * 0.9 + f.ph) * 34 - f.vy) * dt * 1.4;
          f.x += f.vx * dt; f.y += f.vy * dt;
          if (f.z <= 0) { f.z = 0; f.vx *= 0.3; f.vy *= 0.3; f.va *= 0.3; f.age = 0; ground.push(f); air.splice(i, 1); if (f.x > 0 && f.x < W && Math.random() < 0.06) S.ping(f.x, f.y, 0.2); continue; }
          var flat = Math.min(1, f.z * 5), cs = Math.cos(f.tm), sy = f.sq * (1 - flat) + flat * (Math.abs(cs) * 0.86 + 0.14);
          put(art[f.l][0], f, f.x, f.y, f.s * 0.62 * (1 + f.z * 0.75), sy, f.in, SZ * 0.4);
        }
        /* 日差しの中のほこり */
        for (i = 0; i < 50; i++) {
          var mx = (i * 137.5 + S.t * (4 + i % 5) + W) % W, my = (i * 91.7 + Math.sin(S.t * 0.25 + i) * 40 + H) % H;
          g.dot(mx, my, 1.6 + i % 3, S.pal[7], 0.32 * Math.max(0, Math.sin(S.t * 0.5 + i * 1.9)));
        }
      },
      down: function (p) {
        var R = Math.max(120, Z * 1.9), left = 80;
        for (var i = ground.length - 1; i >= 0 && left; i--) {
          var f = ground[i], dx = f.x - p.x, dy = f.y - p.y, d = Math.hypot(dx, dy) || 1;
          if (d > R) continue;
          var v = 260 * (1 - d / R) + 60; lift(i, dx / d * v + rnd(-40, 40), dy / d * v + rnd(-40, 40), rnd(0.5, 1.1)); left--;
        }
      },
      drag: function (p) {
        var R = Z * 1.05, sp = Math.hypot(p.vx, p.vy); if (sp < 5) return;
        var ux = p.vx / sp, uy = p.vy / sp, k = Math.min(420, sp * 0.55 + 90);
        for (var i = 0; i < ground.length; i++) {
          var f = ground[i], dx = f.x - p.x, dy = f.y - p.y, d = Math.hypot(dx, dy) || 1;
          if (d > R) continue;
          var side = (dx * -uy + dy * ux) >= 0 ? 1 : -1;
          f.vx = ux * k * 0.45 - uy * side * k * 0.75; f.vy = uy * k * 0.45 + ux * side * k * 0.75; f.va = side * rnd(1, 5);
        }
        if (Math.random() < 0.4) for (i = ground.length - 1; i > ground.length - 200 && i >= 0; i--) if (Math.hypot(ground[i].x - p.x, ground[i].y - p.y) < R) { lift(i, p.vx * 0.4 + rnd(-50, 50), p.vy * 0.4 + rnd(-50, 50), rnd(0.35, 0.7)); break; }
      },
      up: function (p) {
        for (var i = ground.length - 1, n = 8; i >= 0 && n; i--) if (Math.hypot(ground[i].x - p.x, ground[i].y - p.y) < Z * 1.8) { lift(i, rnd(-90, 90), rnd(-90, 90), rnd(0.4, 0.7)); n--; }
      },
      set: function (k) { if (k === 'kind') for (var i = 0; i < ground.length; i++) ground[i].l = pick(); }
    };
  }
});
