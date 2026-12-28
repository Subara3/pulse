/* BEADS — 台の上の磁石の玉。力は JS で解き、玉の位置をテクスチャにして、シェーダーで 1 つずつ金と銀の球として描く */
PULSE.piece('beads', {
  pal: ['#03040a', '#0d1830', '#f0a92a', '#c3d0e2', '#3f7dff', '#ff6a48', '#fffdf2'],
  look: { bloom: 0.75, thr: 0.78, grain: 0.03, vig: 0.4 },
  music: { mood: 'glass', touch: 'mallet' },
  tex: ['beads', 'grid'],
  order: 'frag glow',
  ctl: [
    { k: 'density', label: 'DENSITY', v: 0.5 },
    { k: 'shake', label: 'SHAKE', v: 0.4 },
    { k: 'scatter', label: 'SCATTER', act: true }
  ],
  frag: `
uniform float uR, uCS;
/* 点 q にいちばん近い玉をさがす（半径 uR まで）。マス目ごとに玉の番号が 4 つまで入っている */
float find(vec2 q, out vec4 bd, out vec2 e) {
  ivec2 c0 = ivec2(floor(q / uCS - .5)), sz = textureSize(u_grid, 0);
  float best = 1e9; bd = vec4(0.); e = vec2(0.);
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    ivec2 c = c0 + ivec2(i, j);
    if (c.x < 0 || c.y < 0 || c.x >= sz.x || c.y >= sz.y) continue;
    vec4 ids = texelFetch(u_grid, c, 0);
    for (int k = 0; k < 4; k++) {
      float id = ids[k];
      if (id < 0.) break;
      vec4 b = texelFetch(u_beads, ivec2(int(id + .5), 0), 0);
      vec2 d = q - b.xy; float d2 = dot(d, d);
      if (d2 < best) { best = d2; bd = b; e = d; }
    }
  }
  return best;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 台: 左上に灯りの溜まり。細かい目のある暗い面 */
  vec2 lp = p - vec2(-.45, -.4);
  float pool = exp(-dot(lp, lp) * .5);
  vec3 c = mix(uPal[0], uPal[1], .18 + .95 * pool) * (.86 + .28 * n2(xy * vec2(.8, .11)) * n2(xy * .013 + 5.));
  c += uPal[4] * .012 * pool;
  vec4 b; vec2 e;
  /* 玉の影と、台への映りこみ */
  float sd = sqrt(find(xy - vec2(.5, .62) * uR, b, e));
  c *= 1. - .88 * smoothstep(uR * 1.02, uR * .35, sd);
  float rd = sqrt(find(xy - vec2(0., 1.55) * uR, b, e));
  c += mix(uPal[3], uPal[2], smoothstep(-.05, .05, dot(e, vec2(cos(b.z), sin(b.z))))) * .035 * smoothstep(uR, uR * .3, rd) * (.4 + pool);

  float d = sqrt(find(xy, b, e));
  if (d < uR) {
    vec3 n = vec3(e / uR, 0.); n.z = sqrt(max(0., 1. - dot(n.xy, n.xy)));
    /* 磁石の向き: N 側が金、S 側が銀 */
    float pol = dot(n.xy, vec2(cos(b.z), sin(b.z)));
    vec3 alb = mix(uPal[3], uPal[2], smoothstep(-.05, .05, pol));
    vec3 r = vec3(2. * n.z * n.xy, 2. * n.z * n.z - 1.);
    float k1 = sat(dot(r, normalize(vec3(-.55, -.6, .58))));
    float k2 = sat(dot(r, normalize(vec3(.72, .5, .28))));
    vec3 env = vec3(.07) + vec3(pow(k1, 3.) * .75 + pow(k1, 70.) * 7.);
    env += uPal[4] * pow(k2, 2.5) * .9;
    env += vec3(.22) * smoothstep(.2, -.6, r.y);
    vec3 col = alb * env;
    col *= .78 + .22 * smoothstep(0., .07, abs(pol));
    col *= .3 + .7 * smoothstep(0., .5, n.z);
    col += uPal[5] * b.w * (.14 + .95 * pow(1. - n.z, 2.));
    c = mix(c, col, smoothstep(uR, uR - 1.3, d));
  }
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, m = Math.min(W, H);
    var R = Math.max(10, Math.min(18, m / 42)), CS = 2 * R, DC = R * 6.5, K = 40 * R, KT = 12, DAMP = 3.2, DAMPR = 5;
    var RW = Math.max(90, m * 0.18);
    var GX = Math.max(1, Math.ceil(W / DC)), GY = Math.max(1, Math.ceil(H / DC)), head = new Int32Array(GX * GY);
    var TX = Math.ceil(W / CS) + 1, TY = Math.ceil(H / CS) + 1, grid = new Float32Array(TX * TY * 4);
    var N, x, y, vx, vy, th, om, hl, ax, ay, tq, cs, sn, next, data, snaps = 0;
    var nextQuake = 3, coral = S.pal[5];

    function gauss() { var u = 1 - Math.random(), v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2831853 * v); }
    function alloc() {
      var phi = 0.13 + S.k.density * 0.17;
      N = Math.min(520, Math.max(90, Math.round(phi * W * H / (Math.PI * R * R))));
      x = new Float32Array(N); y = new Float32Array(N); vx = new Float32Array(N); vy = new Float32Array(N);
      th = new Float32Array(N); om = new Float32Array(N); hl = new Float32Array(N); ax = new Float32Array(N); ay = new Float32Array(N);
      tq = new Float32Array(N); cs = new Float32Array(N); sn = new Float32Array(N); next = new Int32Array(N); data = new Float32Array(N * 4);
      for (var i = 0; i < N; i++) { x[i] = S.rand(R, W - R); y[i] = S.rand(R, H - R); th[i] = S.rand(0, 6.2831853); }
      /* 開いた瞬間から鎖が見えるよう、先に進めておく */
      for (var s = 0; s < 170; s++) step(1 / 60, 0.4);
    }

    function step(h, shake) {
      var i, j, c, R2 = 2 * R, DC2 = DC * DC, ptrs = S.ptr;
      head.fill(-1);
      for (i = 0; i < N; i++) {
        c = Math.min(GY - 1, Math.max(0, (y[i] / DC) | 0)) * GX + Math.min(GX - 1, Math.max(0, (x[i] / DC) | 0));
        next[i] = head[c]; head[c] = i;
        cs[i] = Math.cos(th[i]); sn[i] = Math.sin(th[i]); ax[i] = 0; ay[i] = 0; tq[i] = 0;
      }
      for (i = 0; i < N; i++) {
        var cx = Math.min(GX - 1, Math.max(0, (x[i] / DC) | 0)), cy = Math.min(GY - 1, Math.max(0, (y[i] / DC) | 0));
        var mix = cs[i], miy = sn[i];
        for (var oy = -1; oy <= 1; oy++) {
          var yy = cy + oy;
          if (yy < 0 || yy >= GY) continue;
          for (var ox = -1; ox <= 1; ox++) {
            var xx = cx + ox;
            if (xx < 0 || xx >= GX) continue;
            for (j = head[yy * GX + xx]; j >= 0; j = next[j]) {
              if (j <= i) continue;
              var dx = x[i] - x[j], dy = y[i] - y[j], d2 = dx * dx + dy * dy;
              if (d2 > DC2 || d2 < 1e-6) continue;
              var d = Math.sqrt(d2), ux = dx / d, uy = dy / d, mjx = cs[j], mjy = sn[j];
              var a = mix * ux + miy * uy, b = mjx * ux + mjy * uy, cc = mix * mjx + miy * mjy;
              var s = Math.max(0.9, d / R2), s2 = s * s;
              /* 2 つの磁石のあいだの力と、向きをそろえるねじれ */
              var f = K / (s2 * s2);
              var fx = f * (cc * ux + mix * b + mjx * a - 5 * a * b * ux), fy = f * (cc * uy + miy * b + mjy * a - 5 * a * b * uy);
              ax[i] += fx; ay[i] += fy; ax[j] -= fx; ay[j] -= fy;
              var gq = KT / (s2 * s), mm = mix * mjy - miy * mjx;
              tq[i] += gq * (3 * b * (mix * uy - miy * ux) - mm);
              tq[j] += gq * (3 * a * (mjx * uy - mjy * ux) + mm);
              if (d < R2) {
                /* 重なりを押し戻し、近づく速さを消す */
                var ov = (R2 - d) * 0.5;
                x[i] += ux * ov; y[i] += uy * ov; x[j] -= ux * ov; y[j] -= uy * ov;
                var vn = (vx[i] - vx[j]) * ux + (vy[i] - vy[j]) * uy;
                if (vn < 0) {
                  if (vn < -R * 5) snaps++;
                  var imp = -vn * 0.6;
                  vx[i] += imp * ux; vy[i] += imp * uy; vx[j] -= imp * ux; vy[j] -= imp * uy;
                }
                /* 触れている玉どうしで熱が少しずつ伝わる */
                if (hl[i] > hl[j]) hl[j] += (hl[i] * 0.92 - hl[j]) * 0.06; else hl[i] += (hl[j] * 0.92 - hl[i]) * 0.06;
              }
            }
          }
        }
      }
      var dv = Math.exp(-DAMP * h), dr = Math.exp(-DAMPR * h), sq = Math.sqrt(h), nv = shake * R * 7 * sq, nr = shake * 2.2 * sq, blend = Math.min(1, 7 * h);
      for (i = 0; i < N; i++) {
        var axx = ax[i], ayy = ay[i];
        for (var q = 0; q < ptrs.length; q++) {
          var pt = ptrs[q], ddx = pt.x - x[i], ddy = pt.y - y[i], dd = Math.sqrt(ddx * ddx + ddy * ddy);
          if (dd < RW && dd > 0.01) {
            var k = 1 - dd / RW, pull = 1900 * k * Math.min(1, dd / (R * 3));
            axx += ddx / dd * pull; ayy += ddy / dd * pull;
            /* 指へ向けて磁石が回り、指から放射状に鎖が立つ */
            om[i] += Math.sin(Math.atan2(ddy, ddx) - th[i]) * 26 * k * h;
            if (dd < RW * 0.5) { vx[i] += (pt.vx - vx[i]) * blend * k; vy[i] += (pt.vy - vy[i]) * blend * k; }
            if (dd < RW * 0.75) hl[i] = Math.max(hl[i], Math.min(1, k * 2.2));
          }
        }
        vx[i] = (vx[i] + axx * h) * dv + gauss() * nv; vy[i] = (vy[i] + ayy * h) * dv + gauss() * nv;
        om[i] = (om[i] + tq[i] * h) * dr + gauss() * nr;
        var sp = vx[i] * vx[i] + vy[i] * vy[i], vmax = R * 90;
        if (sp > vmax * vmax) { sp = vmax / Math.sqrt(sp); vx[i] *= sp; vy[i] *= sp; }
        x[i] += vx[i] * h; y[i] += vy[i] * h; th[i] += om[i] * h;
        if (x[i] < R) { x[i] = R; vx[i] = Math.abs(vx[i]) * 0.3; } else if (x[i] > W - R) { x[i] = W - R; vx[i] = -Math.abs(vx[i]) * 0.3; }
        if (y[i] < R) { y[i] = R; vy[i] = Math.abs(vy[i]) * 0.3; } else if (y[i] > H - R) { y[i] = H - R; vy[i] = -Math.abs(vy[i]) * 0.3; }
      }
    }
    /* 台の一部を揺すって、そこだけ鎖をほどく */
    function quake(qx, qy, rad, power) {
      for (var i = 0; i < N; i++) {
        var d = Math.hypot(x[i] - qx, y[i] - qy);
        if (d > rad) continue;
        var k = 1 - d / rad;
        vx[i] += gauss() * R * 22 * power * k; vy[i] += gauss() * R * 22 * power * k; om[i] += gauss() * 7 * power * k;
        hl[i] = Math.max(hl[i], k * 0.35);
      }
    }
    function upload() {
      grid.fill(-1);
      for (var i = 0; i < N; i++) {
        var o = i * 4;
        data[o] = x[i]; data[o + 1] = y[i]; data[o + 2] = th[i]; data[o + 3] = hl[i];
        var c = (((y[i] / CS) | 0) * TX + ((x[i] / CS) | 0)) * 4;
        if (grid[c] < 0) grid[c] = i; else if (grid[c + 1] < 0) grid[c + 1] = i; else if (grid[c + 2] < 0) grid[c + 2] = i; else grid[c + 3] = i;
      }
      S.tex('beads', N, 1, data, { fmt: 'rgba32f', linear: false });
      S.tex('grid', TX, TY, grid, { fmt: 'rgba32f', linear: false });
    }
    alloc(); upload();

    return {
      frame: function (dt) {
        var shake = 0.05 + S.k.shake * 0.9, i;
        nextQuake -= dt;
        if (nextQuake <= 0) {
          nextQuake = S.rand(4, 7);
          var qx = S.rand(0, W), qy = S.rand(0, H);
          quake(qx, qy, m * S.rand(0.2, 0.34), 0.9 + shake);
          S.ping(qx, qy, 0.3);
        }
        snaps = 0;
        step(dt * 0.5, shake); step(dt * 0.5, shake);
        var fade = Math.exp(-0.55 * dt);
        for (i = 0; i < N; i++) {
          hl[i] *= fade;
          if (hl[i] > 0.04) g.dot(x[i], y[i], R * 1.8, coral, hl[i] * 0.11);
        }
        upload();
        for (i = 0; i < S.ptr.length; i++) g.dot(S.ptr[i].x, S.ptr[i].y, RW * 0.7, coral, 0.07);
      },
      uniforms: function () { return { uR: R, uCS: CS }; },
      /* 放すと指の下の塊がほぐれて、鎖に戻っていく */
      up: function (p) { quake(p.x, p.y, RW * 0.8, 0.8); },
      set: function (k) {
        if (k === 'density') alloc();
        if (k === 'scatter') quake(W / 2, H / 2, Math.hypot(W, H), 1.6);
      }
    };
  }
});
