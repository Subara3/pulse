/* HIVE — ミツバチの巣。部屋の状態を JS のマス目に持ち、蝋の壁と蜜はシェーダー、蜂と枝は 2D で描く */
PULSE.piece('hive', {
  /*     0 地      1 焦げ茶    2 飴       3 蜜       4 蝋       5 光       6 藤の闇    7 ラベンダー */
  pal: ['#070409', '#2c1005', '#8c3a06', '#f28a0c', '#ffce62', '#fff2cc', '#2b1c52', '#9a78e6'],
  look: { bloom: 0.65, thr: 0.8, grain: 0.035, vig: 0.42 },
  music: { mood: 'wood', touch: 'mallet' },
  ink: true,
  tex: ['cells'],
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.45 },
    { k: 'bees', label: 'BEES', v: 0.5 }
  ],
  frag: `
uniform vec4 uGrid;   // 部屋の横の間隔, 縦の間隔, 列の数, 行の数
vec4 cellAt(vec2 id) {
  if (id.x < 0. || id.y < 0. || id.x >= uGrid.z || id.y >= uGrid.w) return vec4(0.);
  return texelFetch(u_cells, ivec2(id), 0);
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 奥: 夕暮れのラベンダー畑。ぼやけた花の穂 */
  float mist = fbm2(p * 1.2 + vec2(uT * .02, 0.));
  vec3 c = mix(uPal[0], uPal[6] * .55, sat(.15 + .7 * mist));
  for (int i = 0; i < 16; i++) {
    float fi = float(i), r = .05 + .1 * h11(fi + 4.);
    vec2 o = vec2(h11(fi * 1.7 + 1.), .1 + .95 * h11(fi * 2.3 + 8.)) * uRes + 14. * vec2(sin(uT * .21 + fi), cos(uT * .17 + fi * 1.7));
    float d = PS(length(xy - o));
    c += mix(uPal[7], uPal[3], step(.78, h11(fi + 31.))) * .13 * smoothstep(r, r * .7, d) * (.6 + .4 * smoothstep(r * .4, r * .9, d));
  }
  /* 下から伸びるラベンダーの穂。奥ほどぼやける */
  float unit = min(uRes.x, uRes.y);
  for (int i = 0; i < 18; i++) {
    float fi = float(i), z = h11(fi + 60.), blur = mix(.5, .16, z);
    float top = uRes.y - unit * (.2 + .3 * h11(fi + 70.)), len = unit * (.13 + .09 * z);
    float t = (xy.y - top) / len;
    vec2 o = vec2((fi + .5 + .8 * (h11(fi + 80.) - .5)) / 18. * uRes.x + unit * .02 * sin(uT * .5 + fi * 1.3) * (uRes.y - xy.y) / unit * 2., 0.);
    float dx = abs(xy.x - o.x) / (unit * (.018 + .014 * z));
    float bump = (.72 + .28 * abs(sin(t * 15. + fi))) * (.25 + .75 * sin(PI * pow(sat(t * .9 + .06), .75)));
    float sp = smoothstep(1. + blur, 1. - blur, dx / bump) * smoothstep(-.05, .2, t) * smoothstep(1.05, .85, t);
    float st = smoothstep(.22, .1, dx) * smoothstep(.8, 1., t);
    c = mix(c, uPal[7] * (.16 + .3 * z) * (.6 + .5 * abs(sin(t * 15. + fi))) + uPal[3] * .03, sp * .85);
    c = mix(c, uPal[6] * .5 + uPal[3] * .015, st * .7);
  }
  /* いちばん近い部屋をさがす */
  float DX = uGrid.x, DY = uGrid.y, r0 = floor(xy.y / DY);
  vec2 id = vec2(0.), l = vec2(1e4);
  for (int k = 0; k < 2; k++) {
    float r = r0 + float(k), odd = mod(r, 2.) * .5, col = floor(xy.x / DX - odd + .5);
    vec2 o = xy - vec2((col + odd) * DX, r * DY);
    if (dot(o, o) < dot(l, l)) { l = o; id = vec2(col, r); }
  }
  vec4 s = cellAt(id);
  if (s.r < .01) return vec4(c, 1.);
  float in0 = DX * .5, d = max(abs(l.x), abs(l.x) * .5 + abs(l.y) * .866), e = (in0 - d) / in0;   // e: 0=壁の芯 1=部屋の中心
  float rnd = h21(id), ang = atan(l.x, l.y) / TAU + .5;
  float done = smoothstep(0., .05, s.r * 1.06 - ang);          // 壁はぐるりと 1 周かけて立つ
  /* 後ろから日が差していて、巣のまん中ほど明るく透ける */
  float back = .55 + .75 * fbm2(xy / DX * .13 + vec2(uT * .03, 3.)) + .12 * sin(rnd * 40.);
  vec2 ln = l / in0;
  /* 部屋の底 */
  vec2 fl = l + vec2(.12, .16) * in0;
  float fd = max(abs(fl.x), abs(fl.x) * .5 + abs(fl.y) * .866) / in0;
  vec3 room = mix(uPal[2] * .5, uPal[1] * .35, smoothstep(.3, .72, fd));
  room *= .7 + .9 * smoothstep(-.7, .8, ln.y);
  room += uPal[3] * .14 * smoothstep(.66, .1, fd) * back;
  /* 蜜 */
  float lev = s.g * 1.05, hm = smoothstep(0., .08, lev - fd * .9);
  vec3 honey = mix(uPal[3] * 1.05, uPal[2] * .9, smoothstep(.15, .95, d / in0 + .25 * ln.y * -1.));
  honey *= .62 + .75 * back * (.6 + .4 * rnd);
  honey += uPal[4] * .5 * pow(sat(1. - length(ln - vec2(.18, .3)) * 1.5), 2.) * back;
  float gl = smoothstep(.17, .08, length((ln - vec2(-.26, -.3)) * rot(.7) * vec2(1., 2.1)));
  honey += uPal[5] * gl * .75;
  room = mix(room, honey, hm);
  /* 蝋のふた */
  float dome = sat(1. - dot(ln, ln) * .9);
  vec3 cap = mix(uPal[2], uPal[4], .28 + .4 * dome + .16 * (n2(xy * .16) - .5)) * (.55 + .4 * back) * (1. - .3 * dot(ln, vec2(.4, .7)));
  room = mix(room, cap, s.a);
  /* 壁。左上から光が当たる */
  float w = smoothstep(.27, .17, e);
  float side = dot(l / max(length(l), .001), normalize(vec2(.5, .8)));
  vec3 wax = mix(uPal[3] * .62, uPal[4], .42 + .38 * side) * (.5 + .5 * back);
  wax += uPal[5] * .3 * smoothstep(.09, .0, abs(e - .16)) * sat(side + .2);
  wax *= .75 + .25 * smoothstep(0., .05, e);
  vec3 h = mix(room * smoothstep(0., .6, s.r), wax, w * done);
  h += (uPal[3] * .5 + uPal[4] * .5) * s.b * (.25 + .8 * hm + .5 * w);
  float m = max(w * done, smoothstep(.1, .7, s.r));
  return vec4(mix(c, h, m), 1.);
}`,
  make: function (S) {
    var c = S.c, g = S.g, W = S.W, H = S.H, TAU = Math.PI * 2, rnd = S.rand;
    var R = Math.max(17, Math.min(30, Math.min(W, H) / 27)), DX = R * Math.sqrt(3), DY = R * 1.5;
    var NC = Math.ceil(W / DX) + 2, NR = Math.ceil(H / DY) + 2, N = NC * NR;
    var build = new Float32Array(N), honey = new Float32Array(N), glow = new Float32Array(N), cap = new Float32Array(N), keep = new Float32Array(N);
    var seed = new Float32Array(N), want = new Uint8Array(N), taken = new Float32Array(N), px = new Uint8Array(N * 4);
    var grid = [DX, DY, NC, NR], todo = [], live = [], scanT = 0, i, j;
    function CX(i) { return (i % NC + ((i / NC | 0) & 1) * 0.5) * DX; }
    function CY(i) { return (i / NC | 0) * DY; }
    var NX = [[-1, 0], [1, 0], [-1, -1], [0, -1], [-1, 1], [0, 1]];
    function near(i, k) {   // 隣の部屋の番号
      var r = i / NC | 0, q = i % NC, o = NX[k], c2 = q + o[0] + (o[1] && (r & 1) ? 1 : 0), r2 = r + o[1];
      return c2 < 0 || c2 >= NC || r2 < 0 || r2 >= NR ? -1 : r2 * NC + c2;
    }
    /* 巣の形: 枝から垂れた舌。長さはゆっくり伸び縮みし、縮むところは部屋がなくなる */
    var combs = W > H ? [[0.19, 0.2, 0.86], [0.565, 0.165, 1.0], [0.885, 0.135, 0.7]] : [[0.33, 0.36, 0.92], [0.89, 0.17, 0.62]];
    combs.forEach(function (q, n) { q.ph = [1.0, -0.6, 2.2][n]; });
    function shape(t) {
      for (var i = 0; i < N; i++) {
        var x = CX(i), y = CY(i), hit = 0;
        for (var k = 0; k < combs.length; k++) {
          var q = combs[k], u = (x / W - q[0]) / q[1];
          if (u <= -1 || u >= 1) continue;
          var L = q[2] * (0.84 + 0.16 * Math.sin(t * 0.045 + q.ph)) * Math.pow(1 - Math.abs(u * u * u), 0.5) * (1 + 0.06 * Math.sin(u * 6.3 + q.ph));
          if (y < L * H) hit = 1;
        }
        want[i] = hit;
      }
    }
    shape(0);
    for (i = 0; i < N; i++) { seed[i] = Math.random(); if (want[i]) { build[i] = 1; honey[i] = fillOf(i, 0); cap[i] = capOf(i, 0); } }
    shape(14);
    function fillOf(i, t) {   // 蜜の量の行き先。上の部屋ほど多い
      var v = 0.62 - 0.75 * CY(i) / H + 0.55 * Math.sin(t * 0.05 + CX(i) / W * 5 + CY(i) / H * 4) + (seed[i] - 0.5) * 1.1;
      return v < 0.12 ? 0 : v > 1 ? 1 : v;
    }
    function capOf(i, t) { return seed[i] > 0.35 && 0.62 - 0.75 * CY(i) / H + 0.55 * Math.sin(t * 0.05 + CX(i) / W * 5 + CY(i) / H * 4) > 0.72 ? 1 : 0; }

    /* 蜂の体は先に描いておく。頭が右 */
    var BL = R * 2.5, spr = document.createElement('canvas'); spr.width = 160; spr.height = 100;
    (function () {
      var x = spr.getContext('2d'), k, gr;
      x.translate(80, 50);
      x.strokeStyle = 'rgba(20,8,4,0.95)'; x.lineWidth = 3.4; x.lineCap = 'round';
      for (k = -1; k <= 1; k++) for (var s = -1; s <= 1; s += 2) { x.beginPath(); x.moveTo(12 + k * 8, s * 12); x.quadraticCurveTo(12 + k * 17, s * 27, 6 + k * 29, s * 33); x.stroke(); }
      x.beginPath(); x.moveTo(44, -4); x.quadraticCurveTo(58, -12, 66, -7); x.moveTo(44, 4); x.quadraticCurveTo(58, 12, 66, 7); x.lineWidth = 2.4; x.stroke();
      x.save(); x.beginPath(); x.ellipse(-28, 0, 36, 19, 0, 0, TAU); x.clip();
      gr = x.createLinearGradient(0, -19, 0, 19); gr.addColorStop(0, S.col(4)); gr.addColorStop(0.45, S.col(3)); gr.addColorStop(1, S.col(2));
      x.fillStyle = gr; x.fillRect(-70, -30, 90, 60);
      x.fillStyle = 'rgba(24,9,4,0.94)';
      for (k = 0; k < 4; k++) { x.beginPath(); x.ellipse(-62 + k * 15, 0, 5 - k * 0.2, 24, 0, 0, TAU); x.fill(); }
      x.fillStyle = 'rgba(255,245,215,0.28)'; x.beginPath(); x.ellipse(-28, -9, 28, 4, 0, 0, TAU); x.fill();
      x.restore();
      gr = x.createRadialGradient(10, -6, 2, 13, 0, 19); gr.addColorStop(0, S.col(4)); gr.addColorStop(0.55, S.mixc(3, 2, 0.4)); gr.addColorStop(1, S.col(1));
      x.fillStyle = gr; x.beginPath(); x.arc(13, 0, 17, 0, TAU); x.fill();
      x.strokeStyle = S.col(4, 0.6); x.lineWidth = 1.3;
      for (k = 0; k < 34; k++) { var a = k / 34 * TAU; x.beginPath(); x.moveTo(13 + Math.cos(a) * 11, Math.sin(a) * 11); x.lineTo(13 + Math.cos(a) * 18.5, Math.sin(a) * 18.5); x.stroke(); }
      x.fillStyle = S.mixc(1, 0, 0.4); x.beginPath(); x.ellipse(37, 0, 9, 12, 0, 0, TAU); x.fill();
      x.fillStyle = 'rgba(255,240,210,0.5)'; x.beginPath(); x.arc(39, -7, 2.4, 0, TAU); x.arc(39, 5, 1.6, 0, TAU); x.fill();
    })();

    var bees = [], call = {};   // call: 指の場所。近くの蜂が集まる
    function makeBee(fresh) {
      var b = { x: rnd(0, W), y: rnd(H * 0.1, H * 0.8), a: rnd(0, TAU), v: 0, ph: rnd(0, TAU), cell: -1, work: 0, fly: Math.random() < 0.28, tx: 0, ty: 0, z: rnd(0.85, 1.1), t: rnd(0, 6) };
      if (!fresh) { b.x = Math.random() < 0.5 ? -40 : W + 40; b.y = rnd(0.3, 0.9) * H; b.fly = true; }
      else if (!b.fly && live.length) { var i = live[Math.floor(Math.random() * live.length)]; b.x = CX(i); b.y = CY(i); }
      if (b.fly) { b.tx = rnd(0, W); b.ty = rnd(0.15, 0.95) * H; }
      return b;
    }
    function count() { return Math.round((8 + S.k.bees * 44) * Math.min(1.25, Math.max(0.5, W * H / 900000))); }
    function scan() {
      todo.length = 0; live.length = 0;
      for (var i = 0; i < N; i++) {
        if (build[i] > 0.9 && CY(i) > H * 0.1) live.push(i);
        if (!want[i] && keep[i] <= 0 || build[i] >= 1 || taken[i] > 0) continue;
        var ok = i < NC;
        for (var k = 0; k < 6 && !ok; k++) { j = near(i, k); if (j >= 0 && build[j] > 0.8) ok = true; }
        if (ok) todo.push(i);
      }
    }
    scan();
    for (i = 0; i < count(); i++) bees.push(makeBee(true));
    function pickCell(b) {
      var best = -1, bd = 1e9, n = todo.length, k, i, d;
      for (k = 0; k < Math.min(24, n); k++) { i = todo[Math.floor(Math.random() * n)]; d = Math.hypot(CX(i) - b.x, CY(i) - b.y); if (taken[i] <= 0 && d < bd) { bd = d; best = i; } }
      if (best >= 0 && bd < Math.min(W, H) * 0.45) { taken[best] = 8; return best; }
      for (k = 0; k < 8 && live.length; k++) { i = live[Math.floor(Math.random() * live.length)]; d = Math.hypot(CX(i) - b.x, CY(i) - b.y); if (d < bd) { bd = d; best = i; } }
      return best;
    }
    /* 指のまわりに部屋をつくる */
    function stamp(x, y, rad, pw) {
      for (var i = 0; i < N; i++) {
        var d = Math.hypot(CX(i) - x, CY(i) - y);
        if (d > rad * DX) continue;
        keep[i] = Math.max(keep[i], 9 + 3 * seed[i]); glow[i] = Math.max(glow[i], pw * (1 - 0.6 * d / (rad * DX)));
      }
    }
    /* 上の枝 */
    var bough = Math.min(W, H) * 0.095, knots = [];
    for (i = 0; i < 26; i++) knots.push(Math.random());
    function branch() {
      var gr = c.createLinearGradient(0, 0, 0, bough * 1.3), x, k;
      gr.addColorStop(0, S.mixc(1, 2, 0.35)); gr.addColorStop(0.4, S.col(1)); gr.addColorStop(1, S.mixc(1, 0, 0.8));
      var sh = c.createLinearGradient(0, bough * 0.8, 0, bough * 1.9);
      sh.addColorStop(0, 'rgba(8,2,2,0.7)'); sh.addColorStop(1, 'rgba(8,2,2,0)'); c.fillStyle = sh; c.fillRect(0, 0, W, bough * 1.9);
      c.fillStyle = gr; c.beginPath(); c.moveTo(0, -4); c.lineTo(W, -4);
      for (x = W; x >= -20; x -= 20) c.lineTo(x, bough * (0.86 + 0.16 * Math.sin(x * 0.011 + 1) + 0.05 * Math.sin(x * 0.047)));
      c.closePath(); c.fill();
      for (k = 0; k < 5; k++) {
        c.strokeStyle = k % 2 ? 'rgba(10,3,2,0.55)' : S.col(3, 0.13); c.lineWidth = 1.6; c.beginPath();
        for (x = 0; x <= W + 20; x += 20) c.lineTo(x, bough * (0.1 + k * 0.17 + 0.05 * Math.sin(x * 0.02 + k * 2) + 0.03 * Math.sin(x * 0.061 + k)));
        c.stroke();
      }
      /* 枝から出た葉 */
      for (k = 0; k < knots.length; k++) {
        var lx = (k + knots[k]) / knots.length * W, sw = Math.sin(S.t * 0.6 + k * 1.7) * 0.07, ll = bough * (0.8 + knots[(k + 5) % 26] * 0.9);
        c.save(); c.translate(lx, bough * 0.75); c.rotate(Math.PI / 2 + (knots[(k + 9) % 26] - 0.5) * 2.2 + sw);
        c.fillStyle = S.mixc(6, k % 3 ? 0 : 7, k % 3 ? 0.35 : 0.22); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(ll * 0.45, -ll * 0.34, ll, 0); c.quadraticCurveTo(ll * 0.45, ll * 0.34, 0, 0); c.fill();
        c.strokeStyle = S.col(7, 0.25); c.lineWidth = 1; c.beginPath(); c.moveTo(0, 0); c.lineTo(ll * 0.9, 0); c.stroke();
        c.restore();
      }
    }

    return {
      frame: function (dt) {
        var i, k, b, sp = 0.35 + S.k.speed * 1.5, t = S.t * sp + 14, id, held;
        scanT -= dt;
        if (scanT < 0) { scanT = 0.35; shape(t); scan(); }
        for (i = 0; i < N; i++) {
          if (taken[i] > 0) taken[i] -= dt;
          if (keep[i] > 0) { keep[i] -= dt; build[i] = Math.min(1, build[i] + dt * 2.2); if (honey[i] < 1) honey[i] = Math.min(1, honey[i] + dt * 0.8); }
          else if (!want[i]) build[i] = Math.max(0, build[i] - dt * 0.22);
          else {
            if (build[i] > 0 && build[i] < 1) build[i] = Math.min(1, build[i] + dt * 0.06 * sp);
            if (build[i] >= 1) { honey[i] += (fillOf(i, t) - honey[i]) * dt * 0.12 * sp; cap[i] += (capOf(i, t) - cap[i]) * dt * 0.25 * sp; }
          }
          if (build[i] <= 0) { honey[i] = 0; cap[i] = 0; }
          if (keep[i] > 0) cap[i] *= 1 - Math.min(1, dt * 3);
          glow[i] *= Math.exp(-dt * 0.55);
          k = i * 4; px[k] = build[i] * 255; px[k + 1] = honey[i] * 255; px[k + 2] = Math.min(1, glow[i]) * 255; px[k + 3] = cap[i] * 255;
        }
        S.tex('cells', NC, NR, px, { fmt: 'rgba8', linear: false });

        var n = count();
        while (bees.length < n) bees.push(makeBee(false));
        if (bees.length > n) bees.length = n;
        for (i = 0; i < bees.length; i++) {
          b = bees[i]; held = null; b.t += dt;
          for (id in call) { var q = call[id], qd = Math.hypot(q.x - b.x, q.y - b.y); if (qd < Math.min(W, H) * 0.42 && (!held || qd < held.d)) held = { x: q.x, y: q.y, d: qd }; }
          var tx, ty, top;
          if (held) {
            var oa = b.ph + S.t * 0.7, or = R * (2 + (i % 4) * 1.1);
            tx = held.x + Math.cos(oa) * or; ty = held.y + Math.sin(oa) * or; top = 190; b.cell = -1; b.work = 0;
          } else if (b.work > 0) {   // 部屋の上で働いている
            b.work -= dt * sp; b.v *= Math.exp(-dt * 8); b.a += Math.sin(b.t * 2.3) * dt * 1.4;
            if (b.cell >= 0) { if (want[b.cell] || keep[b.cell] > 0) build[b.cell] = Math.min(1, build[b.cell] + dt * 0.55 * sp); if (glow[b.cell] < 0.12) glow[b.cell] = 0.12; }
            if (b.work <= 0) {
              if (b.cell >= 0 && Math.random() < 0.03) S.ping(b.x, b.y, 0.2);
              b.cell = -1; if (Math.random() < 0.12) { b.fly = true; b.tx = rnd(-0.1, 1.1) * W; b.ty = rnd(0.2, 1) * H; }
            }
            tx = b.x; ty = b.y; top = 0;
          } else if (b.fly) {
            tx = b.tx; ty = b.ty; top = 130;
            if (Math.hypot(tx - b.x, ty - b.y) < 40) { if (Math.random() < 0.6) b.fly = false; else { b.tx = rnd(-0.05, 1.05) * W; b.ty = rnd(0.15, 1) * H; } }
          } else {
            if (b.cell < 0) b.cell = pickCell(b);
            if (b.cell < 0) { b.fly = true; continue; }
            tx = CX(b.cell); ty = CY(b.cell); top = 34 + 40 * S.k.speed;
            var dd = Math.hypot(tx - b.x, ty - b.y);
            if (dd > R * 9) top = 120;
            if (dd < R * 0.5) b.work = rnd(1.6, 4);
          }
          if (top > 0) {
            var da = Math.atan2(ty - b.y, tx - b.x) + 0.35 * Math.sin(b.t * 1.7 + b.ph) - b.a; da = Math.atan2(Math.sin(da), Math.cos(da));
            b.a += da * Math.min(1, dt * 4.5);
            b.v += (top * (0.35 + 0.65 * Math.max(0, Math.cos(da))) * Math.min(1, 0.25 + Math.hypot(tx - b.x, ty - b.y) / (R * 3)) - b.v) * Math.min(1, dt * 4);
          }
          b.x += Math.cos(b.a) * b.v * dt; b.y += Math.sin(b.a) * b.v * dt;
          var air = b.lift = (b.lift || 0) + ((b.v > 84 ? 1 : 0) - (b.lift || 0)) * Math.min(1, dt * 4);
          var z = BL * b.z * (1 + 0.16 * air) / 128;
          /* 影 → 羽 → 体 */
          c.fillStyle = 'rgba(14,4,2,' + (0.42 - 0.24 * air) + ')';
          c.beginPath(); c.ellipse(b.x + R * (0.2 + air * 0.9), b.y + R * (0.28 + air * 1.2), BL * 0.42, BL * 0.17, b.a, 0, TAU); c.fill();
          c.save(); c.translate(b.x, b.y); c.rotate(b.a); c.scale(z, z);
          c.drawImage(spr, -80, -50);
          var beat = air > 0.2 ? Math.sin(b.t * 31 + b.ph) * 0.3 : 0.05 * Math.sin(b.t * 5);
          for (k = -1; k <= 1; k += 2) {
            c.save(); c.translate(12, k * 7); c.rotate(k * (Math.PI - 0.5 - air * 0.75 - beat));
            c.fillStyle = S.col(5, 0.34 + 0.08 * air); c.strokeStyle = S.col(5, 0.5); c.lineWidth = 1.2;
            c.beginPath(); c.ellipse(27, 0, 29, 10.5, 0, 0, TAU); c.fill(); c.stroke();
            c.rotate(k * 0.42); c.beginPath(); c.ellipse(19, 0, 20, 8, 0, 0, TAU); c.fill();
            c.restore();
          }
          c.restore();
          if (i % 3 === 0) { g.dot(b.x - Math.cos(b.a - 1.2) * R * 0.45, b.y - Math.sin(b.a - 1.2) * R * 0.45, 3.4, S.pal[4], 0.8); g.dot(b.x - Math.cos(b.a + 1.2) * R * 0.45, b.y - Math.sin(b.a + 1.2) * R * 0.45, 3.4, S.pal[4], 0.8); }
        }
        branch();
        /* 漂う花粉 */
        for (i = 0; i < 46; i++) {
          var mx = (knots[i % 26] * 977 * (i + 1) + S.t * (5 + i % 7)) % (W + 40) - 20, my = (knots[(i * 7) % 26] * 641 * (i + 3) + Math.sin(S.t * 0.3 + i) * 30) % H;
          g.dot(mx, my, 1.8 + i % 3 * 0.8, S.pal[i % 4 ? 4 : 7], 0.3 + 0.25 * Math.sin(S.t * 0.8 + i * 2));
        }
        for (id in call) { g.dot(call[id].x, call[id].y, R * 5, S.pal[3], 0.1); stamp(call[id].x, call[id].y, 1.3, 0.5); }
      },
      uniforms: function () { return { uGrid: grid }; },
      down: function (p) { call[p.id] = { x: p.x, y: p.y }; stamp(p.x, p.y, 3.1, 1); },
      drag: function (p) { if (call[p.id]) { call[p.id].x = p.x; call[p.id].y = p.y; stamp(p.x, p.y, 1.6, 0.8); } },
      up: function (p) { if (call[p.id]) stamp(p.x, p.y, 2.2, 0.8); delete call[p.id]; }
    };
  }
});
