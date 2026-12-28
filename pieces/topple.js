/* TOPPLE — ドミノ倒し。倒れ方は JS の格子で進め、1 枚ずつ箱として シェーダー で斜め上から描く（光線と箱の交差） */
PULSE.piece('topple', {
  pal: ['#04080b', '#0e202a', '#f2356d', '#ffc526', '#f6ecd9', '#fff3c4'],
  look: { bloom: 0.7, thr: 0.82, grain: 0.035, vig: 0.42 },
  music: { mood: 'wood', touch: 'mallet' },
  tex: ['dom'],
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.45 },
    { k: 'rest', label: 'REST', v: 0.5 },
    { k: 'stand', label: 'STAND', act: true }
  ],
  frag: `
uniform vec2 uGrid;    // ドミノの数
uniform vec2 uOrg;     // (0,0) の足もと（CSS px）
uniform float uC;      // となりとの間隔（CSS px）
const float PHI = .6;                               // カメラの傾き（真上から）
const vec3 BX = vec3(.2, .56, .9) * .5;            // 厚み・幅・高さの半分（間隔を 1 として）
const vec3 LD = vec3(-.55, .3, .78);              // 光の来るほう
/* ドミノ 1 枚（箱）と光線の交差。倒れる側の下の辺を軸に回す */
bool box(vec3 ro, vec3 rd, vec2 id, out float tN, out float tF, out vec3 nl, out vec3 pl, out mat3 B, out vec4 s) {
  s = texture(u_dom, (id + .5) / uGrid);
  float a = s.r * 255. / 256. * TAU, th = s.g * 1.45;
  vec2 u = vec2(cos(a), sin(a));
  float c = cos(th), sn = sin(th);
  B = mat3(vec3(u * c, -sn), vec3(-u.y, u.x, 0.), vec3(u * sn, c));
  vec3 o = ro - vec3(id + u * BX.x, 0.);
  vec3 rl = o * B - vec3(-BX.x, 0., BX.z), dl = rd * B + 1e-5;
  vec3 m = 1. / dl, n = m * rl, k = abs(m) * BX;
  vec3 t1 = -n - k, t2 = -n + k;
  tN = max(max(t1.x, t1.y), t1.z); tF = min(min(t2.x, t2.y), t2.z);
  if (tN > tF || tF < 0.) return false;
  nl = -sign(dl) * step(t1.yzx, t1.xyz) * step(t1.zxy, t1.xyz);
  pl = rl + dl * tN;
  return true;
}
/* 目の数（0〜6）の点 */
float pips(vec2 q, float n) {
  vec2 g = q / .56, ij = clamp(floor(g + .5), -1., 1.);
  float on = 0.;
  if (ij == vec2(0.)) on = mod(n, 2.);
  else if (ij.x * ij.y > .5) on = step(2., n);
  else if (ij.x * ij.y < -.5) on = step(4., n);
  else if (ij.y == 0.) on = step(6., n);
  return on * smoothstep(.2, .12, length((g - ij) * vec2(1.12, 1.)));
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float cp = cos(PHI), sp = sin(PHI);
  vec2 G = vec2((xy.x - uOrg.x) / uC, (xy.y - uOrg.y) / (uC * cp));
  vec3 rd = vec3(0., -sp, -cp), ro = vec3(G, 0.) - rd * 3.;
  vec2 base = floor(G + .5);
  float best = 3., tN, tF; vec3 nl, pl, bn, bp; mat3 B, bB; vec4 s, bs; vec2 bid;
  for (int j = -1; j <= 2; j++) for (int i = -1; i <= 1; i++) {
    vec2 id = base + vec2(float(i), float(j));
    if (box(ro, rd, id, tN, tF, nl, pl, B, s) && tN < best) { best = tN; bn = nl; bp = pl; bB = B; bs = s; bid = id; }
  }
  vec3 L = normalize(LD), c;
  if (best < 3.) {
    vec3 N = bB * bn, hp = ro + rd * best;
    float dif = max(dot(N, L), 0.), acc = bs.b;
    vec3 col = uPal[4] * .72;
    if (abs(bn.x) > .5) {
      /* 広い面: 表は赤、裏は黄。まん中の筋と目の点は生成り */
      bool red = (bn.x > 0.) != (bs.a > .5);
      col = red ? uPal[2] : uPal[3] * .9;
      float hz = sign(bp.z), n = floor(h21(bid * 1.7 + hz * 3.1 + (red ? 7. : 0.)) * 7.);
      float mk = max(pips(vec2(bp.y / BX.y, (abs(bp.z) - BX.z * .5) / (BX.z * .5)), n), smoothstep(.035, .015, abs(bp.z)) * step(abs(bp.y), BX.y * .8));
      col = mix(col, uPal[4] * .9, mk);
    }
    float spec = pow(max(dot(reflect(-L, N), -rd), 0.), 26.);
    c = col * (.22 + .1 * N.z + .85 * dif) * mix(.5, 1., sat(hp.z * 2.4 + .15)) + uPal[5] * spec * .3;
    c += (uPal[5] * .3 + col * .5) * acc * acc * .55;
  } else {
    /* 床: 暗い青緑。左手前からの明かりで影が右奥へ落ちる */
    float fl = fbm2(G * .22 + 3.);
    c = mix(uPal[0], uPal[1], sat(.25 + .75 * fl)) * (.8 + .5 * smoothstep(.9, .1, length(p - vec2(-.5, -.3)) * .6));
    vec2 f = fract(G + .5) - .5;
    c += uPal[1] * .5 * smoothstep(.07, .02, length(f));
    float sh = 0., glow = 0.; vec3 bounce = vec3(0.);
    vec3 so = vec3(G, .002);
    for (int j = -1; j <= 2; j++) for (int i = -2; i <= 1; i++) {
      vec2 id = base + vec2(float(i), float(j));
      if (box(so, L, id, tN, tF, nl, pl, B, s)) sh = max(sh, smoothstep(0., .16, tF - max(tN, 0.)));
    }
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 id = base + vec2(float(i), float(j));
      vec4 q = texture(u_dom, (id + .5) / uGrid);
      float w = exp(-dot(G - id, G - id) * 1.4);
      glow += q.b * q.b * w;
      bounce += (q.a > .5 ? uPal[2] : uPal[3]) * q.g * q.g * w;   // 倒れた面の色が床に映る
    }
    c *= 1. - .75 * sh;
    c += bounce * .012 + uPal[5] * glow * .04;
    float t = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 9000.) * uPtr.w;
    c += uPal[5] * t * .02;
  }
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, CP = Math.cos(0.6), TAU = Math.PI * 2;
    /* 状態: 0 立っている / 1 倒れていく / 2 倒れた / 3 起き上がる */
    var C = Math.max(24, Math.min(54, Math.sqrt(W * H) / 23));
    var NX = Math.ceil(W / C) + 2, NY = Math.ceil(H / (C * CP)) + 3, N = NX * NY;
    var ox = (W - (NX - 1) * C) / 2, oy = -C * CP * 0.5;
    var ax = new Float32Array(N), fd = new Float32Array(N), pr = new Float32Array(N);
    var tm = new Float32Array(N), rest = new Float32Array(N), acc = new Float32Array(N);
    var st = new Uint8Array(N), pushed = new Uint8Array(N), back = new Uint8Array(N), px = new Uint8Array(N * 4);
    var T = 0, kickAcc = 0, pingT = 0;
    var ph = [S.rand(0, 6), S.rand(0, 6), S.rand(0, 6)];

    /* ゆっくり動く向きの場。倒れる道筋はこれに沿って流れる */
    function field(i, j, t) {
      var k = TAU / 26;
      /* 広い面がこちらを向くのを基本に、左右へ 70 度ほどまで振る。赤い面を見せる一帯と黄の面を見せる一帯に分かれる */
      var fl = Math.sin(i * k * 0.55 - j * k * 0.8 + ph[1] * 2 + t * 0.012) + 0.6 * Math.sin(i * k * 0.9 + j * k * 0.4 + ph[2] * 3 - t * 0.009);
      return (fl > 0 ? 1.5708 : -1.5708) + 0.36 * (1.5 * Math.sin(i * k + ph[0] + t * 0.03)
           + 1.2 * Math.cos(j * k * 1.3 + ph[1] - t * 0.025)
           + 0.8 * Math.sin((i - j) * k * 0.7 + ph[2] + t * 0.02));
    }
    function tip(k, dir, flip, mark) {
      st[k] = 1; pr[k] = 0; pushed[k] = 0; fd[k] = dir; tm[k] = 0; back[k] = flip;
      if (mark) acc[k] = 1;
    }
    /* 押された向きに近いほうへ倒す。向きが合わないドミノは倒れない */
    function push(k, dir) {
      if (st[k] !== 0) return;
      var c = Math.cos(ax[k] - dir);
      if (Math.abs(c) < 0.3) return;
      tip(k, c > 0 ? ax[k] : ax[k] + Math.PI, c > 0 ? 0 : 1, acc[k] > 0.3);
    }
    function kick() {
      for (var tries = 0; tries < 30; tries++) {
        var k = (Math.random() * N) | 0;
        if (st[k] === 0) { var b = Math.random() < 0.5 ? 0 : 1; tip(k, ax[k] + b * Math.PI, b, false); return k; }
      }
      return -1;
    }
    function step(dt, quiet) {
      T += dt;
      var fall = 1.4 + S.k.speed * 3.2, restBase = 3 + S.k.rest * 9;
      for (var j = 0; j < NY; j++) {
        for (var i = 0; i < NX; i++) {
          var k = j * NX + i, s = st[k];
          if (acc[k] > 0 && s !== 1) acc[k] = Math.max(0, acc[k] - dt * 0.35);
          if (s === 0) {
            /* 立っているドミノは、場の向きへゆっくり回る */
            var d = field(i, j, T) - ax[k];
            d = Math.atan2(Math.sin(d), Math.cos(d));
            ax[k] += d * Math.min(1, dt * 0.15);
          } else if (s === 1) {
            pr[k] += dt * fall * (0.6 + pr[k]);
            if (!pushed[k] && pr[k] > 0.55) {
              pushed[k] = 1;
              for (var o = -1; o <= 1; o++) {
                if (o !== 0 && Math.random() > 0.38) continue;
                var a = fd[k] + o * 0.62;
                var ti = Math.round(i + Math.cos(a)), tj = Math.round(j + Math.sin(a));
                if (ti < 0 || tj < 0 || ti >= NX || tj >= NY) continue;
                var t2 = tj * NX + ti;
                if (acc[k] > 0.3 && st[t2] === 0) acc[t2] = Math.max(acc[t2], acc[k] * 0.9);
                push(t2, a);
              }
            }
            if (pr[k] >= 1) { pr[k] = 1; st[k] = 2; tm[k] = 0; }
          } else if (s === 2) {
            tm[k] += dt;
            if (tm[k] > restBase * (0.7 + rest[k] * 0.9)) st[k] = 3;
          } else {
            pr[k] -= dt * 0.55;
            if (pr[k] <= 0) { pr[k] = 0; st[k] = 0; ax[k] = fd[k] + back[k] * Math.PI; back[k] = 0; }
          }
        }
      }
      kickAcc += dt * (0.4 + S.k.speed * 0.5) * Math.max(1, N / 1400);
      pingT -= dt;
      while (kickAcc > 1) {
        kickAcc -= 1;
        var kk = kick();
        if (kk >= 0 && !quiet && pingT < 0) { pingT = 3; S.ping(ox + (kk % NX) * C, oy + ((kk / NX) | 0) * C * CP, 0.3); }
      }
    }
    function upload() {
      for (var k = 0; k < N; k++) {
        var o = k * 4, s = st[k], a = (s === 0 ? ax[k] : fd[k]) / TAU;
        /* 起き上がるときは、ふわりと減速して立つ */
        var q = s === 0 ? 0 : s === 2 ? 1 : s === 3 ? pr[k] * pr[k] * (3 - 2 * pr[k]) : pr[k];
        px[o] = Math.round((a - Math.floor(a)) * 256) & 255; px[o + 1] = q * 255; px[o + 2] = Math.min(1, acc[k]) * 255; px[o + 3] = back[k] * 255;
      }
      S.tex('dom', NX, NY, px, { fmt: 'rgba8', linear: false });
    }
    function cellNear(x, y, rr, fn) {
      var ci = (x - ox) / C, cj = (y - oy + C * 0.25) / (C * CP);
      for (var j = Math.max(0, Math.floor(cj - rr)); j <= Math.min(NY - 1, Math.ceil(cj + rr)); j++) {
        for (var i = Math.max(0, Math.floor(ci - rr)); i <= Math.min(NX - 1, Math.ceil(ci + rr)); i++) {
          var dx = i - ci, dy = j - cj, d = Math.hypot(dx, dy);
          if (d <= rr) fn(j * NX + i, d, Math.atan2(dy, dx));
        }
      }
    }
    for (var j0 = 0; j0 < NY; j0++) for (var i0 = 0; i0 < NX; i0++) { ax[j0 * NX + i0] = field(i0, j0, 0); rest[j0 * NX + i0] = Math.random(); }
    /* 開いた瞬間から倒れた筋が見えるよう、裏で少し進めておく */
    for (var n0 = 0; n0 < 5; n0++) kick();
    for (var s0 = 0; s0 < 480; s0++) step(1 / 60, true);
    upload();

    return {
      frame: function (dt) {
        step(dt, false);
        upload();
        /* 倒れていく最中の 1 枚ごとに、小さな明かりを足す */
        for (var k = 0; k < N; k++) {
          if (st[k] !== 1) continue;
          var e = pr[k] * (1 - pr[k]) * 4, i = k % NX, j = (k / NX) | 0;
          g.dot(ox + (i + Math.cos(fd[k]) * 0.5) * C, oy + (j + Math.sin(fd[k]) * 0.5) * C * CP - C * 0.3, C * 1.3, S.pal[back[k] ? 2 : 3], 0.05 * e);
        }
      },
      uniforms: function () { return { uGrid: [NX, NY], uOrg: [ox, oy], uC: C }; },
      down: function (p) {
        /* まわりを起こして外向きに並べ、内側から倒す。輪になって外へ広がる */
        cellNear(p.x, p.y, 3.6, function (k, d, a) {
          if (d < 1.3) { ax[k] = a; tip(k, a, 0, true); }
          else { st[k] = 0; pr[k] = 0; ax[k] = a; back[k] = 0; acc[k] = 1; }
        });
      },
      drag: function (p) {
        var ex = p.x - p.px, ey = (p.y - p.py) / CP, dist = Math.hypot(ex, ey);
        if (dist < 1.5) return;
        var dir = Math.atan2(ey, ex), n = Math.ceil(dist / (C * 0.5));
        for (var s = 1; s <= n; s++) {
          cellNear(p.px + (p.x - p.px) * s / n, p.py + (p.y - p.py) * s / n, 1.15, function (k) {
            if (st[k] === 1 && acc[k] > 0.9) return;
            ax[k] = dir; tip(k, dir, 0, true);
          });
        }
      },
      set: function (k) {
        if (k === 'stand') for (var i = 0; i < N; i++) if (st[i] === 2 || st[i] === 1) { st[i] = 3; if (pr[i] === 0) pr[i] = 1; }
      }
    };
  }
});
