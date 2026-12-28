/* WEAVE — 織物。糸の上下は JS の格子で持ち、1 本ずつ丸みと撚りと艶のある糸として シェーダー で描く */
PULSE.piece('weave', {
  pal: ['#06050a', '#14121d', '#2b56c0', '#b8322e', '#f0e4cc', '#f4b02e', '#ff9648'],
  look: { bloom: 0.75, thr: 0.8, grain: 0.04, vig: 0.36 },
  music: { mood: 'warm', touch: 'pluck' },
  tex: ['cloth'],
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.4 },
    { k: 'size', label: 'SIZE', v: 0.5 }
  ],
  frag: `
uniform vec2 uGrid;      // 交点の数
uniform vec2 uOrg;       // 交点 (0,0) の場所（CSS px）
uniform float uS;        // 糸の間隔（CSS px）
uniform vec4 uFront[6];  // 織り方が変わる境目: x, y, 半径, 強さ
/* 横糸の染め色。藍が地で、茜と黄の帯がところどころに入る */
vec3 dye(float row) {
  float b = h11(floor(row / 7.) * 7.31 + 2.), b2 = h11(floor(row / 2.) * 3.17 + 5.);
  vec3 c = uPal[2];
  if (b > .6) c = uPal[3];
  if (b > .88 || b2 > .93) c = uPal[5] * .85;
  return c;
}
/* 糸 1 本の明るさ。n=幅方向 -1..1、al=長さ方向、z=高さ -1..1、sl=傾き、A/T=幅と長さの向き */
vec3 yarn(vec3 col, float n, float al, float z, float sl, vec3 A, vec3 T, vec3 L, vec3 Hh, float seed) {
  float rz = sqrt(max(0., 1. - n * n));
  vec3 N = normalize(A * n * .95 + vec3(0., 0., rz + .15) - T * sl * .45);
  vec3 Tt = normalize(T + vec3(0., 0., sl * .5));
  float dif = sat(dot(N, L));
  float th = dot(Tt, Hh);
  float spec = pow(sqrt(max(0., 1. - th * th)), 26.) * rz * rz * smoothstep(2.2, .8, abs(sl));
  float tw = sin((al * 6. + n * 1.5 + seed * 6.) * PI);          // 撚り
  float fib = h21(floor(vec2(al * 37. + n * 9., n * 5. + seed * 91.)));
  vec3 c = col * (.16 + .95 * dif) * (.45 + .55 * rz) * mix(.3, 1., smoothstep(-1., .7, z)) * (.86 + .12 * tw + .12 * fib);
  return c + (col * 1.1 + uPal[4] * .05) * spec * smoothstep(-.4, .8, z);
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 g0 = (xy - uOrg) / uS;
  vec4 t0 = texture(u_cloth, (g0 + .5) / uGrid);
  vec2 q = g0 - (t0.ba * 255. - 128.) / 64.;
  q += .09 * vec2(sin(uT * .5 + q.y * .23 + q.x * .05), sin(uT * .42 + q.x * .19 - q.y * .04));
  vec2 id = floor(q + .5), f = q - id;
  /* 糸に沿って上下をなめらかにつなぐ。縦糸は列の中心、横糸は行の中心で読む */
  float zw = sin((texture(u_cloth, (vec2(id.x, q.y) + .5) / uGrid).r - .5) * PI);
  float zf = -sin((texture(u_cloth, (vec2(q.x, id.y) + .5) / uGrid).r - .5) * PI);
  float sw = clamp(dFdy(zw) * uS, -3., 3.), sf = clamp(dFdx(zf) * uS, -3., 3.);
  float aa = 1.3 / uS;
  float hw = .36 + .04 * zw, hf = .36 + .04 * zf;
  float mW = smoothstep(hw, hw - aa, abs(f.x)), mF = smoothstep(hf, hf - aa, abs(f.y));
  /* 明かりはゆっくり回る。縦糸と横糸が代わる代わる艶を拾う */
  float a = uT * .11 + 1.;
  vec3 L = normalize(vec3(cos(a), sin(a), .6)), Hh = normalize(L + vec3(0., 0., 1.));
  vec3 ivory = uPal[4] * (.7 + .12 * h11(id.x * 1.7 + 3.));
  vec3 cw = yarn(ivory, f.x / hw, q.y, zw, sw, vec3(1., 0., 0.), vec3(0., 1., 0.), L, Hh, h11(id.x));
  vec3 cf = yarn(dye(id.y), f.y / hf, q.x, zf, sf, vec3(0., 1., 0.), vec3(1., 0., 0.), L, Hh, h11(id.y + 40.));
  /* 布の向こうの灯り。糸のすき間から漏れる */
  float lamp = pow(sat(fbm2(p * .8 + vec2(uT * .035, -uT * .022)) * 2. - .68), 3.);
  vec3 c = uPal[0] * .6 + uPal[6] * lamp * 1.7;
  bool top = texture(u_cloth, (id + .5) / uGrid).r > .5;   // どちらが上かは交点ごとに決める
  vec3 lo = top ? cf : cw, hi = top ? cw : cf;
  float mlo = top ? mF : mW, mhi = top ? mW : mF;
  float nh = top ? abs(f.x) / hw : abs(f.y) / hf;
  lo *= mix(1., .35, smoothstep(1.45, 1., nh));    // 上の糸のきわに落ちる影
  float fold = .74 + .42 * fbm2(p * 1.1 + 7. + uT * .012);
  vec3 th = mix(lo, hi, mhi) * fold + uPal[6] * lamp * .06;
  float m = max(mlo, mhi);
  /* 触った糸は黄金色に灯る */
  float tg = t0.g;
  th += uPal[5] * tg * (.18 + lum(th) * 1.6);
  /* 織り方の境目が通るところは糸が浮いて明るむ */
  float band = 0.;
  for (int i = 0; i < 6; i++) {
    vec4 fr = uFront[i];
    float d = (length(xy - fr.xy) - fr.z) / (uS * 1.6);
    band += fr.w * exp(-d * d);
  }
  th *= 1. + band * .55;
  c = mix(c, th, m);
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H;
    var s, NC, NR, N, ox, oy, maxD;
    var bx, by, dx, dy, vx, vy, up, glow, flip, pid, px;
    var pats = new Array(16), patN = 0, fronts = [], frU = new Float32Array(24);
    var t = 0, shift = 0, nextFront = 2.5, sizeNow = -1;

    function tri(n, p) { var q = 2 * p, m = ((n % q) + q) % q; return m < p ? m : q - m; }
    function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
    /* 織り方: 綾（斜め）と、それを折り返した山形・菱 */
    function newPat() {
      var m = pick([4, 4, 5, 6, 6, 8]);
      var k = Math.max(1, Math.min(m - 1, Math.round(m / 2 + (Math.random() - 0.5) * 2)));
      var per = [0, 0, 4, 6, 8, 8, 12];
      patN = (patN + 1) % pats.length;
      pats[patN] = { m: m, k: k, a: m % 2 && Math.random() < 0.5 ? 2 : 1, b: Math.random() < 0.5 ? 1 : -1, pc: pick(per), pr: pick(per) };
      return patN;
    }
    function target(i) {
      var p = pats[pid[i]], c = i % NC, r = (i / NC) | 0;
      var zc = p.pc ? tri(c, p.pc) : c, zr = p.pr ? tri(r, p.pr) : r;
      /* 1 段ずらす境目が、斜めに画面を渡っていく */
      var v = p.a * zc + p.b * zr + Math.floor(shift + c * 0.045 + r * 0.03);
      return (((v % p.m) + p.m) % p.m) < p.k ? 1 : 0;
    }
    function alloc() {
      sizeNow = S.k.size;
      var base = Math.max(15, Math.min(27, Math.sqrt(W * H) / 42));
      s = base * (1.45 - sizeNow * 0.9);
      NC = Math.ceil(W / s) + 4; NR = Math.ceil(H / s) + 4; N = NC * NR;
      ox = (W - (NC - 1) * s) / 2; oy = (H - (NR - 1) * s) / 2;
      maxD = Math.hypot(W, H) + s * 4;
      bx = new Float32Array(N); by = new Float32Array(N);
      dx = new Float32Array(N); dy = new Float32Array(N);
      vx = new Float32Array(N); vy = new Float32Array(N);
      up = new Float32Array(N); glow = new Float32Array(N); flip = new Float32Array(N);
      pid = new Uint8Array(N); px = new Uint8Array(N * 4);
      var p0 = newPat(), i;
      fronts.length = 0;
      for (i = 0; i < N; i++) { bx[i] = ox + (i % NC) * s; by[i] = oy + ((i / NC) | 0) * s; pid[i] = p0; }
      /* 開いた時点で、違う織り方の布が 3 つ隣り合っているようにする */
      for (var k = 0; k < 2; k++) {
        var cx = W * (k ? 0.82 : 0.12) + S.rand(-60, 60), cy = H * (k ? 0.25 : 0.8) + S.rand(-60, 60), rr = Math.max(W, H) * 0.42, id = newPat();
        for (i = 0; i < N; i++) if (Math.hypot(bx[i] - cx, by[i] - cy) < rr) pid[i] = id;
      }
      for (i = 0; i < N; i++) up[i] = target(i);
    }
    function launch(x, y, v) {
      fronts.push({ x: x, y: y, r: 0, v: v, id: newPat() });
      if (fronts.length > 6) fronts.shift();
    }
    function near(x, y, rad, fn) {
      var c0 = Math.max(0, Math.floor((x - rad - ox) / s) - 2), c1 = Math.min(NC - 1, Math.ceil((x + rad - ox) / s) + 2);
      var r0 = Math.max(0, Math.floor((y - rad - oy) / s) - 2), r1 = Math.min(NR - 1, Math.ceil((y + rad - oy) / s) + 2);
      for (var r = r0; r <= r1; r++) for (var c = c0; c <= c1; c++) {
        var i = r * NC + c, d = Math.hypot(bx[i] + dx[i] - x, by[i] + dy[i] - y);
        if (d < rad) fn(i, d / rad);
      }
    }
    function upload() {
      var lim = s * 1.95, k = 64 / s;
      for (var i = 0; i < N; i++) {
        var o = i * 4, ex = dx[i], ey = dy[i];
        if (ex > lim) ex = lim; else if (ex < -lim) ex = -lim;
        if (ey > lim) ey = lim; else if (ey < -lim) ey = -lim;
        px[o] = up[i] * 255; px[o + 1] = Math.min(1, glow[i]) * 255; px[o + 2] = 128 + ex * k; px[o + 3] = 128 + ey * k;
      }
      S.tex('cloth', NC, NR, px, { fmt: 'rgba8', linear: true });
    }
    alloc(); upload();
    /* 手前を漂う綿ぼこり。灯りを受けてぼんやり光る */
    var MN = 22, mo = new Float32Array(MN * 5);
    for (var mi = 0; mi < MN; mi++) mo.set([S.rand(0, W), S.rand(0, H), S.rand(5, 26), S.rand(0, 6.28), S.rand(0.5, 1)], mi * 5);

    return {
      frame: function (dt) {
        var speed = S.k.speed, sp = 0.35 + speed * 1.3, i, q;
        t += dt * sp;
        shift += dt * (0.08 + speed * 0.45);
        nextFront -= dt * sp;
        if (nextFront <= 0) {
          nextFront = 6 + Math.random() * 3;
          var side = Math.random();
          var fx = side < 0.5 ? (side < 0.25 ? 0 : W) : Math.random() * W, fy = side < 0.5 ? Math.random() * H : (side < 0.75 ? 0 : H);
          launch(fx, fy, 120);
          S.ping(fx, fy, 0.3);
        }
        frU.fill(0);
        for (var f = fronts.length - 1; f >= 0; f--) {
          var fr = fronts[f];
          fr.r += fr.v * dt * sp;
          if (fr.r > maxD) { fronts.splice(f, 1); continue; }
        }
        for (f = 0; f < fronts.length; f++) {
          fr = fronts[f];
          frU[f * 4] = fr.x; frU[f * 4 + 1] = fr.y; frU[f * 4 + 2] = fr.r; frU[f * 4 + 3] = Math.min(1, fr.r / 60) * (fr.v > 200 ? 1 : 0.6);
        }
        var K = 30, C = 5, R2 = Math.pow(s * 5, 2);
        var ek = Math.min(1, dt * 7), gk = Math.exp(-dt * 1.1), ptrs = S.ptr, np = ptrs.length, nf = fronts.length;
        for (i = 0; i < N; i++) {
          for (q = 0; q < nf; q++) {
            var fq = fronts[q], ddx = bx[i] - fq.x, ddy = by[i] - fq.y;
            if (ddx * ddx + ddy * ddy < fq.r * fq.r) pid[i] = fq.id;
          }
          var ax = -K * dx[i] - C * vx[i], ay = -K * dy[i] - C * vy[i];
          /* 押さえているあいだ、まわりの糸が指のほうへ寄る */
          for (q = 0; q < np; q++) {
            var hx = ptrs[q].x - bx[i] - dx[i], hy = ptrs[q].y - by[i] - dy[i], gg = Math.exp(-(hx * hx + hy * hy) / R2);
            if (gg > 0.01) {
              ax += hx * gg * 26; ay += hy * gg * 26;
              if (gg > 0.3 && glow[i] < gg * 0.75) glow[i] = gg * 0.75;
            }
          }
          vx[i] += ax * dt; vy[i] += ay * dt;
          dx[i] += vx[i] * dt; dy[i] += vy[i] * dt;
          var tg = target(i);
          if (flip[i] > 0) { flip[i] -= dt; tg = 1 - tg; }
          up[i] += (tg - up[i]) * ek;
          glow[i] *= gk;
        }
        upload();
        for (i = 0; i < MN; i++) {
          var o = i * 5, mr = mo[o + 2];
          mo[o] += (Math.cos(mo[o + 3] + t * 0.13) * 9 + 5) * dt * mo[o + 4]; mo[o + 1] += (Math.sin(mo[o + 3] * 1.7 + t * 0.1) * 7 - 4) * dt * mo[o + 4];
          if (mo[o] > W + 40) mo[o] = -40; if (mo[o + 1] < -40) mo[o + 1] = H + 40; if (mo[o + 1] > H + 40) mo[o + 1] = -40;
          S.g.dot(mo[o], mo[o + 1], mr, S.pal[i % 3 ? 4 : 6], (0.02 + 0.5 / mr) * (0.6 + 0.4 * Math.sin(t * 0.5 + i)));
        }
      },
      uniforms: function () { return { uGrid: [NC, NR], uOrg: [ox, oy], uS: s, uFront: frU }; },
      down: function (p) {
        launch(p.x, p.y, 260);
        near(p.x, p.y, s * 4, function (i, k) { glow[i] = Math.max(glow[i], 1 - k * 0.6); });
      },
      drag: function (p) {
        var dist = Math.hypot(p.x - p.px, p.y - p.py);
        if (dist < 1) return;
        var mx = (p.x - p.px) / dist, my = (p.y - p.py) / dist, push = Math.min(dist, 40) * 6;
        var n = Math.ceil(dist / (s * 0.5));
        for (var j = 1; j <= n; j++) {
          var qx = p.px + (p.x - p.px) * j / n, qy = p.py + (p.y - p.py) * j / n;
          /* 指の跡に沿って糸の上下が入れ替わる */
          near(qx, qy, s * 1.5, function (i, k) {
            if (flip[i] < 4.5) flip[i] = 5;
            glow[i] = Math.max(glow[i], 1 - k * 0.3);
          });
          near(qx, qy, s * 3, function (i, k) {
            var f = (1 - k) / n;
            vx[i] += mx * push * f; vy[i] += my * push * f;
          });
        }
      },
      set: function (k) { if (k === 'size' && Math.abs(S.k.size - sizeNow) > 0.001) { alloc(); upload(); } }
    };
  }
});
