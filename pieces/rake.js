/* RAKE — 枯山水。砂の筋の高さを シェーダー で解いて低い日ざしで照らし、石・苔・影を重ねる。熊手と紅葉は 2D */
PULSE.piece('rake', {
  pal: ['#05060b', '#1b2138', '#99a2c6', '#ffb877', '#2c5f22', '#9ccb3c', '#e0371c', '#5a5f6e'],
  look: { bloom: 0.5, thr: 0.85, grain: 0.05, vig: 0.42 },
  music: { mood: 'wood', touch: 'pluck' },
  ink: true,
  ctl: [
    { k: 'pace', label: 'PACE', v: 0.45 },
    { k: 'rings', label: 'RINGS', v: 0.4 },
    { k: 'clear', label: 'CLEAR', act: true }
  ],
  frag: `
uniform vec4 uSt[8], uSb[8], uPo, uPn, uRk; uniform float uSp, uRg, uHh; uniform int uCn;
float edge(int i, vec2 v) { float a = atan(v.y, v.x); return uSt[i].z * (1. + .13 * sin(3. * a + uSb[i].x) + .07 * sin(5. * a + uSb[i].y)); }
float base(vec4 q, vec2 x) { return x.y + q.x * sin(x.x * q.y + q.z) + q.w * (x.x - uRes.x * .5); }
/* 熊手がもう通ったか */
float raked(vec2 x) {
  float r = floor(x.y / uHh), c = uRk.z;
  if (uRk.w < 0.) { r = -r; c = -c; }
  if (r < c) return 1.; if (r > c) return 0.;
  return smoothstep(-6., 6., (uRk.x - x.x) * uRk.y);
}
/* 筋の番号（整数が山）。石のそばは輪、ほかは石をよける流れ */
float hgt(vec2 x) {
  float bo = base(uPo, x), bn = base(uPn, x), so = bo, sn = bn, rho = 1e4;
  for (int i = 0; i < 8; i++) {
    if (i >= uCn) break;
    vec2 v = x - uSt[i].xy; float r = uSt[i].z, R = r * 1.05 + (uRg + .35) * uSp, d2 = dot(v, v), f = R * R / max(d2, R * R);
    so -= (bo - uSb[i].z) * f; sn -= (bn - uSb[i].w) * f;
    rho = min(rho, sqrt(d2) - (d2 < R * R * 2. ? edge(i, v) : r));
  }
  float k = raked(x), q = rho / uSp;
  float a = mix(cos(TAU * so / uSp), cos(TAU * sn / uSp), k), b = cos(TAU * (q - .1));
  float h = mix(b, a, smoothstep(uRg - .12, uRg + .12, q));
  h = .5 + .5 * h; h = 1. - pow(1. - h, 1.6);
  return h * smoothstep(-.1, .5, q);
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 l = normalize(vec2(-.8, -.52)); vec3 L = normalize(vec3(l * .95, .5)), N, c;
  float g1 = h21(floor(xy * 1.6)), g2 = n2(xy * .9);
  /* 木の間からさす夕日。ゆっくり動く */
  float sunl = smoothstep(.3, .68, fbm2(rot(.55) * p * vec2(.55, 1.5) + vec2(uT * .04, uT * .024) + 4.));
  float sh = 1., mossy = 0., gl = 0., near = 1e4; int id = -1; float e = 1.; vec2 w = vec2(0.);
  for (int i = 0; i < 8; i++) {
    if (i >= uCn) break;
    vec2 v = xy - uSt[i].xy; float r = uSt[i].z; if (r < 1.) continue;
    float al = -dot(v, l), pr = abs(dot(v, vec2(-l.y, l.x)));
    float wd = r * sqrt(max(0., 1. - pow(max(al, 0.) / (r * 2.7), 2.)));
    if (al > 0. && al < r * 2.7) sh = min(sh, smoothstep(wd - r * .16, wd + r * .1, pr));
    if (dot(v, v) > r * r * 12. + 9e3) continue;
    float E = edge(i, v), d = length(v), q = d - E;
    if (q < near) near = q;
    if (q < 0.) { id = i; e = E; w = v; }
    gl += uSt[i].w * exp(-max(q, 0.) / (uSp * 2.3)) * (.6 + .4 * cos(q / uSp * TAU - uT * 5.));
  }
  float ml = near / uSp + (fbm2(xy * .06) - .5) * 1.7;
  if (id >= 0) {
    /* 石: 丸みと割れ目。日の当たらない側に苔 */
    float t = length(w) / e, z = sqrt(max(0., 1. - t * t * .96));
    float m = fbm2(w * .05 + uSb[id].xy), f = fbm2(w * .14 + 7.);
    vec2 cr = vec2(fbm2(w * .05 + uSb[id].xy + vec2(.09, 0.)), fbm2(w * .05 + uSb[id].xy + vec2(0., .09))) - m;
    N = normalize(vec3(w / e * .95 - cr * 5., z + .12));
    float dif = max(dot(N, L), 0.);
    vec3 b = uPal[7] * (.55 + .9 * f);
    float mo = smoothstep(.5, .62, m + .22 * N.y + .12 * N.x);
    b = mix(b, mix(uPal[4], uPal[5], f * f * 1.1) * (.7 + .6 * g2), mo * .9);
    c = b * (uPal[1] * 2.6 * (.5 + .5 * N.z) + uPal[3] * dif * 2.1 * (.35 + .65 * sunl)) + uPal[3] * pow(max(dot(N, normalize(L + vec3(0., 0., 1.))), 0.), 24.) * .16 * (1. - mo);
    c += b * uSt[id].w * uPal[3] * .5;
  } else {
    float h = hgt(xy), hx = hgt(xy + vec2(1., 0.)), hy = hgt(xy + vec2(0., 1.));
    N = normalize(vec3(-vec2(hx - h, hy - h) * uSp * .3 + (vec2(g1, h21(floor(xy * 1.6) + 9.)) - .5) * .3, 1.));
    float dif = max(dot(N, L), 0.), lit = sh * (.16 + .84 * sunl);
    vec3 b = uPal[2] * (.72 + .28 * h) * (.86 + .28 * g1);
    c = b * (uPal[1] * 2.7 * (.45 + .55 * h) + uPal[3] * dif * 2.9 * lit);
    /* 石の根もとの苔 */
    float ms = smoothstep(.95, .75, ml);
    if (ms > 0.) {
      float t = n2(xy * .55) * .6 + n2(xy * 1.3) * .4;
      vec3 mc = mix(uPal[4] * .5, uPal[5], t * t * 1.1) * (uPal[1] * 2.4 + uPal[3] * (.25 + .75 * lit) * .95);
      c = mix(c, mc, ms);
    }
    c *= mix(1., .5 + .5 * smoothstep(0., uSp * .7, near), .8);
    c += (uPal[3] * .3 + uPal[6] * .06) * gl * (.25 + .75 * h);
  }
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, M = Math.min(W, H), c = S.c, TAU = Math.PI * 2;
    var SP = Math.max(12, Math.min(26, M / 38)), rows = Math.max(3, Math.round(H / (SP * 9))), HH = H / rows;
    var st = [], own = {}, uSt = new Float32Array(32), uSb = new Float32Array(32), kind = 0, T = 0;
    var tall = H > W;
    function pat() {
      var k; do { k = (Math.random() * 3) | 0; } while (k === kind); kind = k;
      if (k === 0) return [0, 0.01, 0, S.rand(-0.12, 0.12)];
      if (k === 1) return [SP * S.rand(0.9, 1.6), TAU / (M * S.rand(0.24, 0.4)), S.rand(0, 6), 0];
      return [SP * S.rand(2.4, 3.6), TAU / (M * S.rand(0.9, 1.4)), S.rand(0, 6), S.rand(-0.04, 0.04)];
    }
    function B(q, x, y) { return y + q[0] * Math.sin(x * q[1] + q[2]) + q[3] * (x - W / 2); }
    function stone(x, y, r, u) { var s = { x: x, y: y, tx: x, ty: y, r: r, sc: u ? 0.3 : 1, to: 1, gl: u ? 1 : 0, user: u, a: S.rand(0, 6), b: S.rand(0, 6), held: false }; st.push(s); return s; }
    /* 大小を寄せ、1 つを離して置く */
    stone(W * (tall ? 0.36 : 0.27), H * (tall ? 0.25 : 0.42), M * 0.125, false);
    stone(W * (tall ? 0.68 : 0.41), H * (tall ? 0.37 : 0.66), M * 0.065, false);
    stone(W * (tall ? 0.6 : 0.75), H * (tall ? 0.74 : 0.5), M * 0.095, false);
    var po = [0, 0.01, 0, 0], pn = pat(), row = (rows / 2) | 0, vd = 1, dir = 1, fx = W * 0.35, lift = 0;

    /* 紅葉 */
    var leaves = [], LN = Math.round(Math.max(12, Math.min(26, W * H / 45000)));
    function leaf(o, air) {
      o.x = S.rand(0, W); o.y = S.rand(0, H); o.a = S.rand(0, TAU); o.s = M * S.rand(0.024, 0.038) + 4; o.z = air ? 1 : 0; o.f = 1; o.go = false; o.c = Math.random(); o.w = S.rand(0, 6); o.wait = air ? S.rand(0, 9) : 0; o.vx = 0;
      return o;
    }
    for (var i = 0; i < LN; i++) leaves.push(leaf({}, i % 4 === 3));
    function leafPath(r) {
      c.beginPath();
      for (var k = 0; k < 7; k++) {
        var a = (k - 3) * 0.72, R = r * (1.15 - Math.abs(k - 3) * 0.17);
        c.lineTo(Math.sin(a - 0.36) * r * 0.5, -Math.cos(a - 0.36) * r * 0.5);
        c.lineTo(Math.sin(a - 0.2) * R * 0.72, -Math.cos(a - 0.2) * R * 0.72);
        c.lineTo(Math.sin(a) * R, -Math.cos(a) * R);
        c.lineTo(Math.sin(a + 0.2) * R * 0.72, -Math.cos(a + 0.2) * R * 0.72);
      }
      c.lineTo(r * 0.05, r * 0.3); c.lineTo(r * 0.09, r * 0.95); c.lineTo(-r * 0.03, r * 0.95); c.closePath();
    }
    function drawLeaf(o) {
      if (o.wait > 0 || o.f <= 0) return;
      var z = o.z, s = o.s * (1 + z * 0.7), sx = Math.cos(o.w * (z > 0 ? 1 : 0)) * 0.35 + 0.65, x = o.x, y = o.y;
      for (var q = 0; q < 2; q++) {
        c.save();
        c.translate(x + (q ? 0 : 3 + z * 70), y + (q ? 0 : 3 + z * 46)); c.rotate(o.a); c.scale(sx, 1);
        c.globalAlpha = o.f * (q ? 1 : 0.5 - z * 0.35);
        leafPath(s); c.fillStyle = q ? S.mixc(6, o.c > 0.6 ? 3 : 6, o.c > 0.6 ? (o.c - 0.6) * 1.1 : 0, 1) : S.col(0, 1); c.fill();
        if (q) { c.strokeStyle = S.col(3, 0.4); c.lineWidth = Math.max(0.6, s * 0.05); c.beginPath(); c.moveTo(0, s * 0.3); c.lineTo(0, -s * 0.8); c.moveTo(0, s * 0.2); c.lineTo(s * 0.5, -s * 0.4); c.moveTo(0, s * 0.2); c.lineTo(-s * 0.5, -s * 0.4); c.stroke(); }
        c.restore();
      }
    }
    function moveLeaf(o, dt) {
      if (o.wait > 0) { o.wait -= dt; return; }
      if (o.z > 0) {
        o.z = Math.max(0, o.z - dt * 0.2); o.w += dt * 2.2; o.a += Math.sin(o.w) * dt * 0.9;
        o.x += (18 + Math.sin(o.w * 0.8) * 34) * dt; o.y += (14 + Math.cos(o.w * 0.6) * 16) * dt;
        if (o.z === 0) { o.w = 0; if (Math.random() < 0.5) S.ping(o.x, o.y, 0.25); }
      } else if (o.go) {
        /* 熊手に引かれて運ばれ、薄れて次の葉になる */
        o.x += (fx + dir * 5 - o.x) * Math.min(1, dt * 8); o.a += dt * 0.8; o.f -= dt * 0.7;
        if (o.f <= 0) leaf(o, true);
      } else if (lift < 0.3 && Math.abs(o.x - fx) < 9 && ((o.y / HH) | 0) === row) o.go = true;
      for (var i = 0; i < S.ptr.length; i++) {
        var p = S.ptr[i], dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy) + 1, R = M * 0.13;
        if (d < R) { o.x += dx / d * (R - d) * dt * 7; o.y += dy / d * (R - d) * dt * 7; o.a += dt * 3; }
      }
    }
    function rake() {
      var y = (row + 0.5) * HH, h = HH * 0.94, w = Math.max(7, SP * 0.62), up = lift * SP, L = M * 0.62;
      for (var q = 0; q < 2; q++) {
        c.save(); c.translate(fx + (q ? 0 : 6 + up * 1.8), y + (q ? -up * 0.4 : 5 + up * 1.3));
        c.globalAlpha = q ? 1 : 0.42; c.lineCap = 'round';
        var dk = q ? S.mixc(0, 3, 0.16, 1) : S.col(0, 1), md = q ? S.mixc(0, 3, 0.5, 1) : dk;
        /* 歯 */
        c.strokeStyle = dk; c.lineWidth = w * 0.55; c.beginPath();
        for (var t = -h / 2 + SP * 0.5; t < h / 2; t += SP) { c.moveTo(0, t); c.lineTo(-dir * w * 1.7, t); }
        c.stroke();
        /* 柄は進む向きへ伸びる */
        c.strokeStyle = dk; c.lineWidth = w * 1.05; c.beginPath(); c.moveTo(0, 0); c.lineTo(dir * L, -L * 0.2); c.stroke();
        c.beginPath(); c.moveTo(0, -h / 2); c.lineTo(0, h / 2); c.lineWidth = w * 1.5; c.stroke();
        if (q) {
          c.strokeStyle = md; c.lineWidth = w * 0.6; c.beginPath(); c.moveTo(0, -1); c.lineTo(dir * L, -L * 0.2 - 1); c.stroke();
          c.lineWidth = w * 0.85; c.beginPath(); c.moveTo(-1, -h / 2); c.lineTo(-1, h / 2); c.stroke();
          c.strokeStyle = S.col(3, 0.8); c.lineWidth = Math.max(1, w * 0.18); c.beginPath(); c.moveTo(-w * 0.3, -h / 2); c.lineTo(-w * 0.3, h / 2); c.moveTo(0, -w * 0.25); c.lineTo(dir * L, -L * 0.2 - w * 0.25); c.stroke();
        }
        c.restore();
      }
    }
    return {
      frame: function (dt) {
        T += dt;
        fx += dir * M * (0.12 + S.k.pace * 0.4) * dt;
        var m = M * 0.1;
        if (fx > W + m || fx < -m) {
          dir = -dir; row += vd;
          if (row < 0 || row >= rows) { vd = -vd; row = vd > 0 ? 0 : rows - 1; po = pn; pn = pat(); }
        }
        var near = 0;
        for (var i = st.length - 1; i >= 0; i--) {
          var s = st[i];
          s.sc += (s.to - s.sc) * Math.min(1, dt * (s.to ? 10 : 2.5));
          if (!s.to && s.sc < 0.04) { st.splice(i, 1); continue; }
          s.x += (s.tx - s.x) * Math.min(1, dt * 18); s.y += (s.ty - s.y) * Math.min(1, dt * 18);
          s.gl = s.held ? 1 : Math.max(0, s.gl - dt * 0.35);
          if (Math.abs(s.x - fx) < s.r + SP * 2 && Math.abs(s.y - (row + 0.5) * HH) < s.r + HH * 0.5) near = 1;
        }
        lift += (near - lift) * Math.min(1, dt * 5);
        for (i = 0; i < LN; i++) { moveLeaf(leaves[i], dt); if (leaves[i].z === 0) drawLeaf(leaves[i]); }
        rake();
        for (i = 0; i < LN; i++) if (leaves[i].z > 0) drawLeaf(leaves[i]);
      },
      uniforms: function () {
        for (var i = 0; i < st.length && i < 8; i++) {
          var s = st[i], o = i * 4;
          uSt[o] = s.x; uSt[o + 1] = s.y; uSt[o + 2] = s.r * s.sc; uSt[o + 3] = s.gl;
          uSb[o] = s.a; uSb[o + 1] = s.b; uSb[o + 2] = B(po, s.x, s.y); uSb[o + 3] = B(pn, s.x, s.y);
        }
        return { uSt: uSt, uSb: uSb, uPo: po, uPn: pn, uRk: [fx, dir, row, vd], uSp: SP, uRg: 2 + Math.round(S.k.rings * 4) - 0.1, uHh: HH, uCn: Math.min(8, st.length) };
      },
      down: function (p) {
        var s = null, bd = 16;
        for (var i = 0; i < st.length; i++) { var d = Math.hypot(p.x - st[i].x, p.y - st[i].y) - st[i].r; if (st[i].to && !st[i].held && d < bd) { bd = d; s = st[i]; } }
        if (!s) {
          /* 石は 8 つまで。いちばん古い石が砂に沈む */
          var us = st.filter(function (q) { return q.user && q.to && !q.held; });
          if (us.length > 2) us[0].to = 0;
          if (st.length >= 8) { var g = st.findIndex(function (q) { return !q.to; }); if (g < 0) g = st.findIndex(function (q) { return !q.held; }); st.splice(g, 1); }
          s = stone(p.x, p.y, M * S.rand(0.05, 0.075), true);
        }
        s.held = true; own[p.id] = s; s.tx = p.x; s.ty = p.y;
      },
      drag: function (p) { var s = own[p.id]; if (s) { s.tx = p.x; s.ty = p.y; } },
      up: function (p) { if (own[p.id]) { own[p.id].held = false; delete own[p.id]; } },
      set: function (k) { if (k === 'clear') for (var i = 0; i < st.length; i++) if (st[i].user) st[i].to = 0; }
    };
  }
});
