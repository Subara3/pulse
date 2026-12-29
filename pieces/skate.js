/* SKATE — 夜のリンク。刃の跡は消さない 2D 面に刻み、シェーダーが溝として読んで灯りで光らせる。人と整氷車は最前面の円と棒 */
PULSE.piece('skate', {
  pal: ['#03050d', '#0a2440', '#3f86b8', '#e2f6ff', '#ff4a62', '#ffb545', '#a35cff', '#37dba0'],
  look: { bloom: 0.75, thr: 0.8, grain: 0.03, vig: 0.4 },
  music: { mood: 'night', touch: 'bell' },
  ink: 'data',
  keep: true,
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.4 },
    { k: 'crowd', label: 'CROWD', v: 0.5 },
    { k: 'clean', label: 'CLEAN', act: true }
  ],
  frag: `
uniform vec4 uLt[6], uZm; uniform vec3 uFk[5]; uniform float uSc, uMg, uCr, uZb;
float ink(vec2 q) { return texture(uInk, q).a; }
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 hw = uRes * .5 - uMg, a = abs(xy - uRes * .5) - hw + uCr;
  float sd = length(max(a, 0.)) + min(max(a.x, a.y), 0.) - uCr;
  vec2 e = 1. / uRes; vec4 k = texture(uInk, uv);
  vec2 g = vec2(ink(uv + vec2(e.x, 0.)) - ink(uv - vec2(e.x, 0.)), ink(uv + vec2(0., e.y)) - ink(uv - vec2(0., e.y)));
  vec3 tint = k.a > .01 ? k.rgb / k.a : vec3(1.);
  /* 氷: 奥に沈んだひびと白い濁り */
  float cl = fbm2(p * 1.7 + 3.), fr = n2(xy * .7) * .5 + n2(xy * .23) * .5;
  vec2 q = p * 1.5 + (vec2(fbm2(p * 3.), fbm2(p * 3. + 8.)) - .5) * .7;
  float ck = smoothstep(.035, 0., voro(q).y) * smoothstep(.42, .7, fbm2(p * 1.1 + 11.));
  vec3 al = mix(uPal[1], uPal[2], .12 + .5 * cl * cl + .1 * fr);
  /* 氷の下の線と円 */
  vec2 c = xy - uRes * .5; float M = min(uRes.x, uRes.y), w = M * .006;
  float ln = smoothstep(w, w * .6, abs(length(c) - M * .2));
  ln = max(ln, smoothstep(w, w * .6, abs(uRes.x > uRes.y ? c.x : c.y)));
  al = mix(al, uPal[4] * .8, ln * .55); al += uPal[3] * ck * .16;
  vec3 col = al * .15; vec3 V = vec3(0., 0., 1.);
  vec3 N = normalize(vec3(-g * 1.6 + (vec2(fr, cl) - .5) * .05, 1.));
  /* つるした灯り。氷に映り、溝のふちで光る */
  for (int i = 0; i < 6; i++) {
    vec3 L = vec3(uLt[i].xy - xy, M * .34); float d2 = dot(L, L) / (M * M); L = normalize(L);
    vec3 lc = uPal[int(uLt[i].z)]; float at = uLt[i].w / (.35 + d2 * 5.5);
    float sp = max(dot(N, normalize(L + V)), 0.);
    col += lc * at * (al * 1.0 + tint * k.a * .24 + .8 * k.a * pow(sp, 30.) + pow(sp, 220.) * .8 + pow(sp, 26.) * .06);
    float gr = abs(dot(g, normalize(L.xy + 1e-4)));
    col += (lc * .7 + uPal[3] * .25) * at * gr * .62;
  }
  /* 指の場所にはスポットライト */
  for (int i = 0; i < 5; i++) {
    if (uFk[i].z < .01) continue;
    float d = length(xy - uFk[i].xy) / (M * .23), s = smoothstep(1., .82, d) * (.55 + .45 * (1. - d)) * uFk[i].z;
    col += (uPal[3] * .55 + uPal[5] * .45) * s * (al * .9 + tint * k.a * .6 + .03);
  }
  /* 整氷車のうしろは濡れて光る */
  vec2 z = xy - uZm.xy; z = vec2(dot(z, uZm.zw), dot(z, vec2(-uZm.w, uZm.z)));
  float wet = smoothstep(uZb * .5, uZb * .44, abs(z.y)) * smoothstep(-uZb * 5., -uZb * .3, z.x) * step(z.x, 0.);
  col += (uPal[3] * .02 + col * .5) * wet;
  float hd = smoothstep(0., uZb * .6, z.x) * exp(-z.x / (uZb * 1.5)) * smoothstep(.55, .1, abs(z.y) / (uZb * .6 + max(z.x, 0.) * .8));
  col += uPal[5] * hd * .22 * (al + .1);
  /* 縁の壁と、外の雪 */
  float b = smoothstep(-1., 1., sd);
  col *= 1. - .55 * smoothstep(-uSc * 12., 0., sd);
  vec3 sn = uPal[1] * (.25 + .5 * fr);
  sn = mix(sn, uPal[5] * .55, smoothstep(2.6, 1.4, abs(sd - 2.)));
  return vec4(mix(col, sn, b), 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, M = Math.min(W, H), c = S.c, g = S.top, TAU = Math.PI * 2, wide = W > H;
    var s0 = Math.max(0.72, Math.min(1.6, Math.sqrt(W * H) / 950)), MG = Math.max(8, M * 0.018), CR = M * 0.17;
    var sk = [], own = {}, lt = new Float32Array(24), fk = new Float32Array(15), foc = [], T = 0, fade = 0;
    var white = S.pal[3], lamp = [5, 6, 4, 7, 5, 6], dark = [0.004, 0.006, 0.014];
    var coat = [4, 5, 7, 6, 3], tint = coat.map(function (i) { return S.mixc(3, i, i === 3 ? 0 : 0.42, 1); });
    for (var i = 0; i < 6; i++) {
      var u = ((i % 3) + 0.5) / 3, v = i < 3 ? 0.2 : 0.8; if (i >= 3) u += i % 2 ? 0.06 : -0.06;
      lt[i * 4] = (wide ? u : v) * W; lt[i * 4 + 1] = (wide ? v : u) * H; lt[i * 4 + 2] = lamp[i];
    }
    function wall(x, y) { var a = Math.abs(x - W / 2) - (W / 2 - MG) + CR, b = Math.abs(y - H / 2) - (H / 2 - MG) + CR; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - CR; }
    function wrap(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }
    function prog(s) {
      var r = Math.random(); s.t = 0; s.turn = 0; s.sg = Math.random() < 0.5 ? -1 : 1;
      if (r < 0.14) { s.m = 0; s.R = S.rand(190, 330) * s0; s.d = S.rand(3, 6); }
      else if (r < 0.5) { s.m = 1; s.R = S.rand(55, 95) * s0; s.d = S.rand(9, 15); }
      else if (r < 0.74) { s.m = 2; s.R = S.rand(170, 240) * s0; s.d = S.rand(6, 9); }
      else if (r < 0.92) { s.m = 3; s.R = S.rand(50, 80) * s0; s.d = S.rand(6, 10); }
      else { s.m = 4; s.R = 15 * s0; s.d = S.rand(2.5, 4); }
    }
    function add(x, y, user) {
      var s = { x: x, y: y, h: S.rand(0, TAU), v: 90 * s0, b: S.rand(80, 125) * s0, k: 0, wd: 0, lx: NaN, ly: 0, nx: 0, ny: 0, a: 0, out: false, user: user, c: (Math.random() * 5) | 0, st: S.rand(0, 6), hot: 0, held: null, ph: 0, sr: 0, hat: Math.random() };
      prog(s); sk.push(s); return s;
    }
    /* 刃の跡: 弧の内側へ何本もの細い溝を並べる。きつく曲がるほど幅が広がり、扇や花の形になる */
    function carve(s) {
      if (s.out || s.a < 0.3) { s.lx = NaN; return; }
      var dx = s.x - s.lx, dy = s.y - s.ly, d2 = dx * dx + dy * dy;
      if (d2 < (s.m === 4 && !s.held ? 2 : 8) * s0) return;
      var k = s.k, w = Math.max(-1, Math.min(1, k * 125 * s0)) * 58 * s0;
      if (Math.abs(k) > 1e-4) w = Math.max(-0.8 / Math.abs(k), Math.min(0.8 / Math.abs(k), w));
      if (s.held) w = (20 + Math.min(26, s.v * 0.05)) * s0;
      s.wd += (w - s.wd) * 0.1;
      var nx = -Math.sin(s.h) * s.wd, ny = Math.cos(s.h) * s.wd;
      if (d2 < 16000 * s0 * s0) {
        var col = tint[s.c]; c.fillStyle = col; c.strokeStyle = col; c.lineCap = 'butt';
        c.globalAlpha = 0.045 + 0.06 * s.hot;
        c.beginPath(); c.moveTo(s.lx, s.ly); c.lineTo(s.x, s.y); c.lineTo(s.x + nx, s.y + ny); c.lineTo(s.lx + s.nx, s.ly + s.ny); c.fill();
        for (var i = 0; i < 8; i++) {
          var f = i / 7; f = f * f * 0.45 + f * 0.55;
          c.lineWidth = (i ? 1 : 2.3) * Math.max(0.9, s0); c.globalAlpha = Math.min(1, (i ? 0.44 * (1 - f * 0.72) : 0.9) * (0.8 + s.hot * 0.4));
          c.beginPath(); c.moveTo(s.lx + s.nx * f, s.ly + s.ny * f); c.lineTo(s.x + nx * f, s.y + ny * f); c.stroke();
        }
        c.globalAlpha = 1;
      }
      s.lx = s.x; s.ly = s.y; s.nx = nx; s.ny = ny;
    }
    /* 整氷車: 端から端へ往復して、通った帯の跡を消す */
    var LL = wide ? W : H, CC = wide ? H : W, rows = Math.max(3, Math.round(CC / (M * 0.17))), ZB = (CC - MG * 2) / rows;
    var z = { u: LL * 0.3, r: (Math.random() * rows) | 0, d: 1, vd: 1, a: 0, c: 0 }; z.c = MG + (z.r + 0.5) * ZB;
    function zam(dt) {
      var tc = MG + (z.r + 0.5) * ZB, off = Math.abs(tc - z.c), want;
      if (off > 1) { z.c += Math.sign(tc - z.c) * Math.min(off, dt * M * 0.05); want = Math.sign(tc - z.c) * 1.5708; }
      else {
        z.u += z.d * dt * M * (0.05 + 0.03 * S.k.speed); want = z.d > 0 ? 0 : Math.PI;
        var ed = MG + ZB * ((z.r === 0 || z.r === rows - 1) ? 1.1 : 0.7);
        if ((z.d > 0 && z.u > LL - ed) || (z.d < 0 && z.u < ed)) { z.d = -z.d; if (z.r + z.vd < 0 || z.r + z.vd >= rows) z.vd = -z.vd; z.r += z.vd; }
      }
      z.a += wrap(want - z.a) * Math.min(1, dt * 1.6);
      z.x = wide ? z.u : z.c; z.y = wide ? z.c : z.u; z.an = wide ? z.a : 1.5708 - z.a;
      c.save(); c.globalCompositeOperation = 'destination-out'; c.translate(z.x, z.y); c.rotate(z.an); c.fillRect(-ZB * 0.35, -ZB * 0.5, ZB * 0.5, ZB); c.restore();
    }
    function step(dt) {
      T += dt;
      var n = Math.round(Math.max(3, Math.min(22, W * H / (s0 * s0 * 62000) * (0.35 + S.k.crowd * 1.1)))), have = 0, us = 0, i, s, q;
      for (i = sk.length - 1; i >= 0; i--) { s = sk[i]; if (s.out) continue; if (s.user) { if (++us > 5 && !s.held) s.out = true; } else if (++have > n) s.out = true; }
      while (have++ < n) add(S.rand(0.15, 0.85) * W, S.rand(0.15, 0.85) * H, false);
      for (i = sk.length - 1; i >= 0; i--) {
        s = sk[i];
        s.a = s.out ? s.a - dt / 1.4 : Math.min(1, s.a + dt * (s.user ? 6 : 1));
        if (s.a <= 0) { sk.splice(i, 1); continue; }
        s.st += dt * (1.6 + s.v / (70 * s0));
        if (s.held) {
          /* 指についてくる。止まっていれば、その場で回る */
          q = s.held; var ox = s.ax, oy = s.ay, e = 1 - Math.exp(-dt * 16);
          s.ax += (q.x - s.ax) * e; s.ay += (q.y - s.ay) * e;
          var mv = Math.hypot(s.ax - ox, s.ay - oy) / Math.max(dt, 1e-3);
          s.sr += ((mv < 40 * s0 ? 27 * s0 : 0) - s.sr) * (1 - Math.exp(-dt * 6)); s.ph += 4 * dt;
          var X = s.ax + Math.cos(s.ph) * s.sr, Y = s.ay + Math.sin(s.ph) * s.sr, dl = Math.hypot(X - s.x, Y - s.y);
          if (dl > 0.2) s.h += wrap(Math.atan2(Y - s.y, X - s.x) - s.h) * 0.6;
          s.v = s.v * 0.7 + dl / Math.max(dt, 1e-3) * 0.3; s.x = X; s.y = Y; s.hot = 1; s.k = 0.02; carve(s); continue;
        }
        s.t += dt; if (s.t > s.d) prog(s);
        var k = s.sg / s.R, vt = s.b * (0.6 + S.k.speed), sharp = 1 / (30 * s0);
        if (s.m === 0) k *= 1 + 0.35 * Math.sin(s.t * 0.6);
        else if (s.m === 2) k = s.sg / Math.max(30 * s0, s.R * Math.exp(-s.t / 3.4));
        else if (s.m === 3) k = Math.sin(s.t * 1.3) / s.R;
        else if (s.m === 4) vt = 60 * s0;
        /* 押している指のまわりへ集まって、円を描く */
        var best = null, bd = M * 0.42;
        for (var j = 0; j < foc.length; j++) { var d = Math.hypot(foc[j].x - s.x, foc[j].y - s.y); if (foc[j].on && d < bd) { bd = d; best = foc[j]; } }
        if (best) {
          var R = (72 + (i % 4) * 26) * s0, rx = (s.x - best.x) / bd, ry = (s.y - best.y) / bd, o = i % 2 ? 1 : -1, cr = Math.max(-1, Math.min(1, (bd - R) / R));
          k = Math.max(-sharp * 1.4, Math.min(sharp * 1.4, wrap(Math.atan2(rx * o - ry * cr, -ry * o - rx * cr) - s.h) * 3 / s.v)); s.hot = 1; if (s.m === 4) prog(s);
        } else s.hot = Math.max(0, s.hot - dt * 0.4);
        /* 壁と整氷車をよける */
        var Lk = 85 * s0, lx = s.x + Math.cos(s.h) * Lk, ly = s.y + Math.sin(s.h) * Lk, zd = Math.hypot(lx - z.x, ly - z.y), av = 0, tx = W / 2 - s.x, ty = H / 2 - s.y;
        /* 壁が近づいたら、内側の一点へ向くまで回りこむ */
        if (!s.tn && wall(lx, ly) > -26 * s0) { s.tn = 1; s.tx = W * S.rand(0.28, 0.72); s.ty = H * S.rand(0.28, 0.72); s.ts = wrap(Math.atan2(s.ty - s.y, s.tx - s.x) - s.h) >= 0 ? 1 : -1; }
        if (s.tn) {
          if (Math.abs(wrap(Math.atan2(s.ty - s.y, s.tx - s.x) - s.h)) < 0.35) { s.tn = 0; prog(s); }
          else k = s.ts * sharp * (wall(s.x, s.y) > -30 * s0 ? 1 : 0.6);
        } else if (zd < ZB * 1.2) { av = 1; tx = lx - z.x; ty = ly - z.y; }
        if (av > 0) k = k * (1 - av) + (wrap(Math.atan2(ty, tx) - s.h) >= 0 ? 1 : -1) * av * sharp;
        s.k += (k - s.k) * (1 - Math.exp(-dt * 5)); s.v += (vt - s.v) * (1 - Math.exp(-dt * 1.6));
        s.h += s.k * s.v * dt;
        if (s.m === 1) { s.turn += s.k * s.v * dt; if (Math.abs(s.turn) > TAU * 1.03) { s.sg = -s.sg; s.turn = 0; } }
        s.x += Math.cos(s.h) * s.v * dt; s.y += Math.sin(s.h) * s.v * dt;
        if (wall(s.x, s.y) > -6) { s.x += (W / 2 - s.x) * dt; s.y += (H / 2 - s.y) * dt; }
        carve(s);
      }
      zam(dt);
      /* 古い跡は少しずつ薄れる */
      fade += dt; if (fade > 0.5) { fade = 0; c.save(); c.globalCompositeOperation = 'destination-out'; c.globalAlpha = 0.012; c.fillRect(0, 0, W, H); c.restore(); }
    }
    function person(s) {
      var u = 17 * s0, a = s.a, ch = Math.cos(s.h), sh = Math.sin(s.h), ln = Math.max(-1, Math.min(1, s.k * 60 * s0)), col = S.pal[coat[s.c]], x = s.x, y = s.y;
      function X(f, r) { return x + (ch * f - sh * r) * u; } function Y(f, r) { return y + (sh * f + ch * r) * u; }
      /* 灯りごとに向きの違う影 */
      for (var i = 0; i < 6; i++) {
        var dx = x - lt[i * 4], dy = y - lt[i * 4 + 1], d = Math.hypot(dx, dy) + 1, L = Math.min(4.2, d / (M * 0.13)) * u, q = 0.42 * a / (1 + d * d / (M * M * 0.06));
        if (q > 0.05) g.bar(x, y, x + dx / d * L, y + dy / d * L, u * 1.25, dark, q);
      }
      /* すべり足 */
      var p = Math.sin(s.st), sp = s.m === 4 && !s.held ? 0.2 : 1;
      g.bar(X(0.1, 0.3), Y(0.1, 0.3), X(-0.2 - 1.25 * Math.max(0, p) * sp, 0.4 + 0.45 * Math.max(0, p)), Y(-0.2 - 1.25 * Math.max(0, p) * sp, 0.4 + 0.45 * Math.max(0, p)), u * 0.42, dark, a);
      g.bar(X(0.1, -0.3), Y(0.1, -0.3), X(-0.2 - 1.25 * Math.max(0, -p) * sp, -0.4 - 0.45 * Math.max(0, -p)), Y(-0.2 - 1.25 * Math.max(0, -p) * sp, -0.4 - 0.45 * Math.max(0, -p)), u * 0.42, dark, a);
      /* 腕・胴・えりまき・頭 */
      var c1 = [col[0] * 0.5, col[1] * 0.5, col[2] * 0.5], c2 = [col[0] * 0.95 + 0.03, col[1] * 0.95 + 0.03, col[2] * 0.95 + 0.03], sw = 0.35 * p;
      g.bar(X(0, 0.5), Y(0, 0.5), X(0.15 + sw + ln * 0.5, 1.55), Y(0.15 + sw + ln * 0.5, 1.55), u * 0.42, c1, a);
      g.bar(X(0, -0.5), Y(0, -0.5), X(0.15 - sw - ln * 0.5, -1.55), Y(0.15 - sw - ln * 0.5, -1.55), u * 0.42, c1, a);
      g.disc(X(0.18 + sw + ln * 0.5, 1.68), Y(0.18 + sw + ln * 0.5, 1.68), u * 0.2, white, a * 0.9); g.disc(X(0.18 - sw - ln * 0.5, -1.68), Y(0.18 - sw - ln * 0.5, -1.68), u * 0.2, white, a * 0.9);
      g.bar(X(0, 0.42), Y(0, 0.42), X(0, -0.42), Y(0, -0.42), u * 1.12, c1, a);
      g.bar(X(0.07, 0.42), Y(0.07, 0.42), X(0.07, -0.42), Y(0.07, -0.42), u * 0.82, c2, a);
      var sc = S.pal[coat[(s.c + 2) % 5]], w1 = Math.sin(s.st * 1.7) * 0.25;
      g.bar(X(0, 0.1), Y(0, 0.1), X(-0.8, 0.2 + w1), Y(-0.8, 0.2 + w1), u * 0.3, sc, a); g.bar(X(-0.8, 0.2 + w1), Y(-0.8, 0.2 + w1), X(-1.35, 0.15 - w1), Y(-1.35, 0.15 - w1), u * 0.26, sc, a);
      g.disc(X(0.12, 0), Y(0.12, 0), u * 0.47, s.hat > 0.5 ? sc : [0.03, 0.015, 0.012], a); g.disc(X(0.2, -0.1), Y(0.2, -0.1), u * 0.2, s.hat > 0.5 ? white : [0.12, 0.06, 0.04], a * 0.8);
      /* 刃が削る氷の粉 */
      if (s.v > 40 * s0) for (i = 0; i < 4; i++) S.g.dot(X(-1 - Math.random() * 1.6, (Math.random() - 0.5) * 1.4 + ln), Y(-1 - Math.random() * 1.6, (Math.random() - 0.5) * 1.4 + ln), S.rand(0.8, 1.8) * s0, white, a * (0.1 + 0.3 * Math.abs(ln) + 0.3 * s.hot), 0.6);
    }
    function machine() {
      var ch = Math.cos(z.an), sh = Math.sin(z.an), b = ZB * 0.5;
      function B(f0, r0, f1, r1, w, col) { g.bar(z.x + (ch * f0 - sh * r0) * b, z.y + (sh * f0 + ch * r0) * b, z.x + (ch * f1 - sh * r1) * b, z.y + (sh * f1 + ch * r1) * b, w * b, col, 1); }
      function m(i, k) { return [S.pal[i][0] * k, S.pal[i][1] * k, S.pal[i][2] * k]; }
      g.bar(z.x + 5 * s0, z.y + 9 * s0, z.x + 5 * s0 - ch * b * 0.5, z.y + 9 * s0 - sh * b * 0.5, b * 1.7, dark, 0.5);
      B(-0.62, -0.82, -0.62, 0.82, 0.24, m(2, 0.35));
      B(-0.3, -0.42, 0.62, -0.42, 0.5, m(5, 0.42)); B(-0.3, 0.42, 0.62, 0.42, 0.5, m(5, 0.42)); B(-0.3, 0, 0.62, 0, 0.7, m(5, 0.42));
      B(0.05, -0.3, 0.6, -0.3, 0.42, m(5, 0.75)); B(0.05, 0.3, 0.6, 0.3, 0.42, m(5, 0.75)); B(0.05, 0, 0.6, 0, 0.4, m(5, 0.75));
      B(-0.28, -0.25, -0.28, 0.25, 0.3, m(1, 0.4)); B(-0.26, 0, -0.26, 0.01, 0.34, m(4, 0.8)); B(-0.22, 0, -0.22, 0.01, 0.2, m(3, 0.6));
      for (var i = -1; i < 2; i += 2) g.dot(z.x + (ch * 0.9 - sh * 0.45 * i) * b, z.y + (sh * 0.9 + ch * 0.45 * i) * b, b * 0.22, S.pal[5], 1.1);
    }
    var clear = function () { c.save(); c.globalCompositeOperation = 'destination-out'; c.fillRect(0, 0, W, H); c.restore(); };
    clear();
    for (i = 0; i < 1500; i++) step(1 / 50);
    for (i = 0; i < sk.length; i++) sk[i].a = 1;
    return {
      frame: function (dt) {
        for (var i = foc.length - 1; i >= 0; i--) { var f = foc[i]; f.g += ((f.on ? 1 : 0) - f.g) * Math.min(1, dt * (f.on ? 12 : 1.6)); if (!f.on && f.g < 0.02) foc.splice(i, 1); }
        step(dt);
        machine();
        for (i = 0; i < sk.length; i++) person(sk[i]);
        /* つるした電球 */
        for (i = 0; i < 6; i++) {
          lt[i * 4 + 3] = 0.62 + 0.12 * Math.sin(T * 0.5 + i * 1.9);
          S.g.dot(lt[i * 4], lt[i * 4 + 1], 30 * s0, S.pal[lamp[i]], 0.16); S.g.dot(lt[i * 4], lt[i * 4 + 1], 6 * s0, S.pal[lamp[i]], 0.7);
        }
      },
      uniforms: function () {
        fk.fill(0);
        for (var i = 0; i < foc.length && i < 5; i++) { fk[i * 3] = foc[i].x; fk[i * 3 + 1] = foc[i].y; fk[i * 3 + 2] = foc[i].g; }
        return { uLt: lt, uFk: fk, uSc: s0, uMg: MG, uCr: CR, uZm: [z.x, z.y, Math.cos(z.an), Math.sin(z.an)], uZb: ZB };
      },
      down: function (p) {
        var f = { x: p.x, y: p.y, on: true, g: 0.3 }, s = add(p.x, p.y, true);
        if (foc.length > 4) foc.shift();
        foc.push(f); s.held = f; s.ax = p.x; s.ay = p.y; s.a = 0.4; own[p.id] = s;
      },
      drag: function (p) { var s = own[p.id]; if (s) { s.held.x = p.x; s.held.y = p.y; } },
      up: function (p) { var s = own[p.id]; if (s) { s.held.on = false; s.held = null; s.v = Math.min(s.v, 160 * s0); prog(s); delete own[p.id]; } },
      set: function (k) { if (k === 'clean') clear(); }
    };
  }
});
