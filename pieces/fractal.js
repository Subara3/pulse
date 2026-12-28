/* FRACTAL — マンデルブロ集合の縁へ潜り続ける。
   基準の 1 点の軌道だけ JS（倍精度）で求め、各画素はそこからのずれを シェーダー で進める（深く潜っても崩れない） */
PULSE.piece('fractal', {
  pal: ['#05030d', '#170d38', '#5a2bd8', '#e23bb0', '#ff9463', '#fff0dc'],
  look: { bloom: 0.55, thr: 0.85, grain: 0.03, vig: 0.3 },
  music: { mood: 'deep', touch: 'glass' },
  bg: 'flat',
  tex: ['orb', 'orb2'],
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.4 },
    { k: 'look', opts: ['GLOW', 'BANDS'] },
    { k: 'next', label: 'NEXT', act: true }
  ],
  frag: `
uniform vec4 uV1, uV2;     // ずれ x, y（p 座標）, 拡大（p の 1 が複素平面でいくつか）, 1px の大きさ
uniform vec2 uN1, uN2;     // 基準の軌道の長さ, 反復の上限
uniform float uMix;        // 前の旅の残り（1 → 0）
uniform vec4 uLens;        // 指の下の窓: x, y, 半径, 濃さ
uniform vec2 uJc;          // 窓に映す図形を決める点
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
/* 戻り値: x=外へ出た 1/0, y=なめらかな反復回数, z=縁までの距離（複素平面）, w=軌道が原点に最も近づいた距離。nor=縁から外へ向く向き */
vec4 mand(vec2 dc, sampler2D orb, vec2 nn, out vec2 nor) {
  int refN = int(nn.x), maxIt = int(nn.y);
  vec2 dz = vec2(0.), z = vec2(0.), d = vec2(0.);
  int m = 0; float trap = 1e9;
  nor = vec2(0.);
  for (int i = 0; i < 900; i++) {
    if (i >= maxIt) break;
    vec4 R = texelFetch(orb, ivec2(m, 0), 0);
    z = (R.xy + dz) + R.zw;
    float r2 = dot(z, z);
    if (r2 > 1e6) {
      float lz = .5 * log(r2), dl = length(d);
      /* なかなか出ていかない点は傾きが桁あふれする。縁のすぐそばとして扱う */
      if (!(dl > 1e-30 && dl < 1e30)) return vec4(1., float(i) + 1. - log2(lz), 0., trap);
      vec2 dn = d / dl;
      nor = normalize(vec2(z.x * dn.x + z.y * dn.y, z.y * dn.x - z.x * dn.y));
      return vec4(1., float(i) + 1. - log2(lz), sqrt(r2) * lz / dl, trap);
    }
    if (i > 0) trap = min(trap, r2);
    d = 2. * cmul(z, d) + vec2(1., 0.);
    /* ずれのほうが大きくなったら、基準を軌道の頭に付け替える */
    if (r2 < dot(dz, dz) || m >= refN - 1) { dz = z; m = 0; R = vec4(0.); }
    dz = 2. * cmul(R.xy, dz) + cmul(dz, dz) + dc;
    m++;
  }
  return vec4(0., 0., 0., trap);
}
vec3 shade(vec4 r, vec2 nor, float px) {
  if (r.x < .5) {
    /* 内側: ほぼ黒。軌道が原点にどこまで寄ったかで、うっすら輪の模様をつける */
    float tr = sqrt(r.w);
    return uPal[0] * .4 + uPal[2] * (.015 + .3 * tr * tr * (.6 + .4 * cos(tr * 24.))) + uPal[3] * .1 * tr * tr * tr;
  }
  float dp = r.z / px;
  float lg = log2(r.y + 3.);
  float fine = smoothstep(.6, 3.5, dp);   // 1px より細かい所は回数がばらつくので、色を混ぜてならす
  float s = .5 + .5 * cos(TAU * lg * 1.5);
  /* 縁の向きで陰影をつけて、外側を浮き彫りにする */
  float li = dot(nor, normalize(vec2(-.6, .8)));
  float rel = .62 + .5 * li;
  vec3 c = mix(uPal[1], uPal[2], .06 + .4 * s) * (.32 + .8 * rel * rel);
  c += uPal[3] * .16 * smoothstep(.2, 1., li) * (1. - s);
  c += uPal[2] * .4 * exp(-dp / 60.);
  c += uPal[3] * .6 * exp(-dp / 10.) * mix(.45, .5 + .5 * rel, fine);
  /* 縁の光は回数で色を変える。枝が込み合ったところも一色にならない */
  float s2 = mix(.62, .5 + .5 * cos(TAU * lg * 3.1 + 1.), fine);
  float core = smoothstep(0., 2.2, dp);   // 枝が込み合って縁だらけの所は、明るさを落として面にする
  float s3 = .5 + .5 * cos(lg * 2.4 + .6);
  c += mix(uPal[3], uPal[4], mix(s3 * .85, s2, core)) * 1.05 * exp(-dp / 2.4) * mix(.32, 1., core);
  c += uPal[5] * .75 * smoothstep(.1, .9, dp) * exp(-dp / .7) * (.4 + .6 * s2);
  if (uK[1] > .5) {
    /* 等しい回数の線。縁の近くは細かすぎるので消す */
    float f = abs(fract(lg * 6.) - .5);
    c += mix(uPal[3], uPal[4], s) * smoothstep(.07, .0, f) * .7 * smoothstep(1.5, 8., dp);
  }
  return c;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 q = p - uV1.xy;
  vec2 nor;
  vec4 r = mand(vec2(q.x, -q.y) * uV1.z, u_orb, uN1, nor);
  vec3 c = shade(r, nor, uV1.w);
  if (uMix > .001) {
    q = p - uV2.xy;
    r = mand(vec2(q.x, -q.y) * uV2.z, u_orb2, uN2, nor);
    vec3 c2 = shade(r, nor, uV2.w);
    c = mix(c, c2, smoothstep(0., 1., uMix));
  }
  /* 指の下の丸い窓: 触った点から決まる別の図形（ジュリア集合） */
  if (uLens.w > .01) {
    vec2 l = (xy - uLens.xy) / uLens.z;
    float ll = length(l);
    if (ll < 1.06) {
      vec2 z = vec2(l.x, -l.y) * 1.65, d = vec2(1., 0.);
      float r2 = 0.; int n = 0;
      for (int i = 0; i < 140; i++) {
        d = 2. * cmul(z, d);
        z = cmul(z, z) + uJc;
        r2 = dot(z, z);
        if (r2 > 1e6) break;
        n++;
      }
      vec3 j = uPal[0] * .4;
      if (r2 > 1e6) {
        float lz = .5 * log(r2), dp = sqrt(r2) * lz / max(length(d), 1e-30) / (1.65 / uLens.z);
        float s = .5 + .5 * cos(float(n) * .55);
        j = uPal[0] + uPal[1] * (.5 + .4 * s) + uPal[4] * .7 * exp(-dp / 26.) + uPal[5] * 1.5 * exp(-dp / 1.6) + uPal[3] * .5 * exp(-dp / 7.);
      }
      float inr = smoothstep(1., .985, ll);
      c = mix(c, j, inr * uLens.w);
      c += uPal[5] * smoothstep(.03, .0, abs(ll - 1.)) * 1.2 * uLens.w;
    }
    c += uPal[3] * exp(-ll * ll * .6) * .05 * uLens.w;
  }
  if (any(isnan(c))) c = uPal[0];
  return vec4(c, 1.);
}`,
  make: function (S) {
    var MAXREF = 1024, m = Math.min(S.W, S.H);
    /* 縁がよく見える場所。拡大してもつぶれない点を選んである */
    var SPOTS = [
      [-0.743643887037151, 0.131825904205330],
      [-0.1010963638456221, 0.9562865108091415],
      [0.3602404434376143, -0.6413130610648032],
      [0.281717921930775, 0.5771052841488505],
      [-0.5621, 0.6428],
      [0.432539867, 0.226118675],
      [-0.235125, 0.827215],
      [-1.25066, 0.02012]
    ];
    var spot = Math.floor(Math.random() * SPOTS.length);
    var U0 = S.W >= S.H ? 1.2 : 1.5;        // 全体が入る拡大
    var UEND = 2e-7;
    var J = null, old = null, mixOld = 0, boost = 0, tRef = 0;
    var lens = { on: false, id: -1, x: 0, y: 0, s: 0, cx: 0, cy: 0 };
    var u1 = new Float32Array(4), u2 = new Float32Array(4), n1 = [0, 0], n2 = [0, 0], uL = new Float32Array(4), uJ = [0, 0];

    /* 縁までの距離（複素平面の長さ）。内側なら -1 */
    function dist(cx, cy, maxIt) {
      var zx = 0, zy = 0, dx = 0, dy = 0, x2 = 0, y2 = 0;
      for (var n = 0; n < maxIt; n++) {
        var nd = 2 * (zx * dx - zy * dy) + 1; dy = 2 * (zx * dy + zy * dx); dx = nd;
        zy = 2 * zx * zy + cy; zx = x2 - y2 + cx; x2 = zx * zx; y2 = zy * zy;
        if (x2 + y2 > 1e8) { var a = Math.sqrt(x2 + y2); return a * Math.log(a) / (Math.sqrt(dx * dx + dy * dy) || 1e-300); }
      }
      return -1;
    }
    function maxIt(j) { return Math.round(Math.min(850, 110 + 46 * Math.log2(U0 / j.u))); }
    /* 基準の点の軌道を倍精度で求め、上の桁と下の桁に分けてテクスチャへ */
    function orbit(j) {
      var a = j.orb, zx = 0, zy = 0, n = 0;
      for (; n < MAXREF; n++) {
        var fx = Math.fround(zx), fy = Math.fround(zy);
        a[n * 4] = fx; a[n * 4 + 1] = fy; a[n * 4 + 2] = zx - fx; a[n * 4 + 3] = zy - fy;
        if (zx * zx + zy * zy > 1e6) { n++; break; }
        var t = zx * zx - zy * zy + j.ax; zy = 2 * zx * zy + j.ay; zx = t;
      }
      j.refN = n; j.dirty = true;
    }
    function journey() {
      var sp = SPOTS[spot % SPOTS.length]; spot++;
      var j = { ax: sp[0], ay: sp[1], u: U0, ox: 0, oy: 0, orb: new Float32Array(MAXREF * 4), refN: 0, dirty: true, age: 0 };
      /* はじめは全体が見える位置に置く */
      j.ox = (j.ax + 0.6) / j.u; j.oy = (0 - j.ay) / j.u;
      orbit(j);
      return j;
    }
    /* 基準の点を (cx, cy) へ移す。絵は動かさず、ずれのほうを直す */
    function anchor(j, cx, cy) {
      j.ox += (cx - j.ax) / j.u; j.oy -= (cy - j.ay) / j.u;
      j.ax = cx; j.ay = cy;
      orbit(j);
    }
    /* (cx, cy) のまわり半径 rad（px）で、いちばん近い縁を探す。見つからなければ null */
    function nearEdge(j, cx, cy, rad, n) {
      var px = j.u * 2 / m, it = maxIt(j), best = null, bs = 1e30, ext = 0;
      for (var b = -n; b <= n; b++) for (var a = -n; a <= n; a++) {
        var x = cx + a / n * rad * px, y = cy + b / n * rad * px, d = dist(x, y, it);
        if (d < 0) continue;
        ext++;
        var sc = d / px + Math.hypot(a, b) / n * rad * 0.35;
        if (sc < bs) { bs = sc; best = [x, y, d / px]; }
      }
      if (!best || (ext === (2 * n + 1) * (2 * n + 1) && best[2] > rad * 1.2)) return null;
      return best;
    }
    function refine(j) {
      var e = nearEdge(j, j.ax, j.ay, 22, 3) || nearEdge(j, j.ax, j.ay, 90, 5);
      if (!e) return j.u < U0 * 0.2 ? false : true;
      if (e[0] !== j.ax || e[1] !== j.ay) anchor(j, e[0], e[1]);
      return true;
    }
    function next() {
      if (mixOld > 0) return;
      old = J; mixOld = 1; J = journey(); old.dirty = true; boost = 0;
      S.ping(S.W / 2, S.H / 2, 0.3);
    }
    function step(j, dt, rate) {
      j.u *= Math.exp(-rate * dt); j.age += dt;
      var k = Math.exp(-rate * 0.5 * dt - dt * 0.12);
      j.ox *= k; j.oy *= k;
    }
    function fill(j, v, nn) {
      v[0] = j.ox; v[1] = j.oy; v[2] = j.u; v[3] = j.u * 2 / m;
      nn[0] = j.refN; nn[1] = maxIt(j);
    }

    /* 手前に漂う光の粒。拡大に合わせて外へ流れる */
    var ND = 110, DX = new Float32Array(ND), DY = new Float32Array(ND), DS = new Float32Array(ND);
    for (var i = 0; i < ND; i++) { DX[i] = S.rand(-1, 1); DY[i] = S.rand(-1, 1); DS[i] = S.rand(0.3, 1); }

    J = journey();
    return {
      frame: function (dt) {
        var rate = 0.045 + S.k.speed * 0.22;
        boost = Math.max(0, boost - dt * 0.4);
        var r = rate * (1 + boost * 1.5) * (lens.on ? 0.35 : 1);
        step(J, dt, r);
        if (old) { step(old, dt, r); mixOld -= dt / 3.2; if (mixOld <= 0) { old = null; mixOld = 0; } }
        tRef += dt;
        if (tRef > 0.3 && !lens.on) { tRef = 0; if (!refine(J)) next(); }
        if (J.u < UEND) next();
        if (J.dirty) { S.tex('orb', MAXREF, 1, J.orb, { fmt: 'rgba32f', linear: false }); J.dirty = false; }
        if (old && old.dirty) { S.tex('orb2', MAXREF, 1, old.orb, { fmt: 'rgba32f', linear: false }); old.dirty = false; }

        lens.s += ((lens.on ? 1 : 0) - lens.s) * Math.min(1, dt * (lens.on ? 12 : 1.6));

        /* 粒: 基準の点から放射状に流れ、端へ出たら中へ戻す */
        var g = S.g, cx = S.W / 2 + J.ox * m / 2, cy = S.H / 2 + J.oy * m / 2, R = Math.hypot(S.W, S.H) * 0.55;
        for (var i = 0; i < ND; i++) {
          var k = 1 + r * dt * (0.6 + DS[i]);
          DX[i] *= k; DY[i] *= k;
          var d = Math.hypot(DX[i], DY[i]);
          if (d > 1) { var a = S.rand(0, 6.283), q = S.rand(0.03, 0.2); DX[i] = Math.cos(a) * q; DY[i] = Math.sin(a) * q; d = q; }
          var tw = 0.6 + 0.4 * Math.sin(S.t * (0.7 + DS[i]) + i);
          g.dot(cx + DX[i] * R, cy + DY[i] * R, (1.2 + 2.6 * d) * (0.6 + DS[i]), S.pal[i % 3 === 0 ? 4 : 5], 0.5 * tw * Math.min(1, d * 5) * DS[i]);
        }
      },
      uniforms: function () {
        fill(J, u1, n1);
        if (old) fill(old, u2, n2);
        uL[0] = lens.x; uL[1] = lens.y; uL[2] = m * 0.24; uL[3] = lens.s;
        uJ[0] = lens.cx; uJ[1] = lens.cy;
        return { uV1: u1, uV2: u2, uN1: n1, uN2: n2, uMix: mixOld, uLens: uL, uJc: uJ };
      },
      down: function (p) {
        if (lens.on) return;
        /* 触った点から近い縁を拾って、そこへ潜る先を移す */
        var px = J.u * 2 / m;
        var cx = J.ax + ((p.x - S.W / 2) * 2 / m - J.ox) * J.u, cy = J.ay - ((p.y - S.H / 2) * 2 / m - J.oy) * J.u;
        var e = nearEdge(J, cx, cy, 80, 6) || [cx, cy];
        anchor(J, e[0], e[1]);
        lens.on = true; lens.id = p.id; lens.x = p.x; lens.y = p.y; lens.cx = e[0]; lens.cy = e[1];
        boost = 1; tRef = 0;
      },
      drag: function (p) {
        if (!lens.on || p.id !== lens.id) return;
        /* なぞると図形が指についてずれる */
        J.ox += p.dx * 2 / m; J.oy += p.dy * 2 / m;
        lens.x = p.x; lens.y = p.y;
      },
      up: function (p) { if (p.id === lens.id) { lens.on = false; lens.id = -1; } },
      set: function (k) { if (k === 'next') next(); }
    };
  }
});
