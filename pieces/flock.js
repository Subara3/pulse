/* FLOCK — 夕暮れの沼の上を飛ぶ鳥の大群。空と水面はシェーダー、鳥は下を隠す塗りで影絵にする */
PULSE.piece('flock', {
  pal: ['#06050d', '#231c4c', '#b5476f', '#ff8f52', '#ffe0a6', '#0a0711'],
  look: { bloom: 0.75, thr: 0.72, grain: 0.035, vig: 0.36 },
  music: { mood: 'drift', touch: 'soft' },
  ctl: [
    { k: 'birds', label: 'BIRDS', v: 0.8 },
    { k: 'speed', label: 'SPEED', v: 0.45 }
  ],
  frag: `
const float HZ = .8;     // 水平線の高さ（uv.y）
/* 空の色。y: 0=てっぺん … 1=水平線 */
vec3 skyc(float y, float x) {
  vec3 c = mix(uPal[0], uPal[1], smoothstep(-.3, .5, y));
  c = mix(c, uPal[2], smoothstep(.38, .88, y) * .82);
  c = mix(c, uPal[3], smoothstep(.7, 1., y) * .9);
  float sx = x - .3;
  c += uPal[4] * exp(-sx * sx * 7. - (1. - y) * (1. - y) * 60.) * .75;
  c += uPal[3] * exp(-sx * sx * 1.6 - (1. - y) * (1. - y) * 9.) * .25;
  return c;
}
vec3 skyAll(vec2 uv, vec2 p) {
  float y = uv.y / HZ;
  vec3 c = skyc(y, uv.x);
  /* 横に長い雲。下から夕日が当たる */
  float cl = fbm2(vec2(p.x * 1.1 + uT * .012, p.y * 5.2 + 3.));
  cl = smoothstep(.5, .78, cl) * smoothstep(1.02, .5, y) * smoothstep(.02, .3, y);
  float cl2 = fbm2(vec2(p.x * 1.1 + uT * .012, p.y * 5.2 + 3.14));
  vec3 lit = mix(uPal[1] * .7, mix(uPal[2], uPal[3], smoothstep(.45, .95, y)) * 1.25, smoothstep(.45, .8, cl2 + y * .25));
  c = mix(c, lit, cl * .62);
  /* 上のほうに星 */
  vec2 sg = floor(uv * uRes / 46.), sf = fract(uv * uRes / 46.) - .5;
  vec2 so = h22(sg) - .5;
  float st = smoothstep(.05, 0., length(sf - so * .8)) * step(.72, h21(sg + 7.)) * smoothstep(.45, .0, y);
  c += uPal[4] * st * (.5 + .5 * sin(uT * 1.3 + h21(sg) * 40.)) * .8;
  return c;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec3 c;
  float tree = .012 + .034 * fbm2(vec2(uv.x * 7., 2.)) + .01 * n2(vec2(uv.x * 90., 5.));
  if (uv.y < HZ) {
    c = skyAll(uv, p);
    /* 遠くの木立 */
    float far = .03 + .05 * fbm2(vec2(uv.x * 3. + 9., 4.));
    c = mix(c, mix(uPal[1], uPal[2], .35) * .55, smoothstep(HZ - far - .004, HZ - far + .004, uv.y));
    c = mix(c, uPal[5], smoothstep(HZ - tree - .003, HZ - tree + .003, uv.y));
  } else {
    /* 水面: 空を逆さに映して、横のさざ波でちぎる */
    float d = (uv.y - HZ) / (1. - HZ);
    float rip = sn2(vec2(p.x * 2.5 + uT * .05, uv.y * 90. - uT * .5)) * (.004 + .02 * d);
    vec2 ruv = vec2(uv.x + rip * .5, HZ - (uv.y - HZ) * 1.5 + rip);
    c = skyAll(ruv, vec2(p.x, -p.y)) * (.62 - .25 * d);
    c = mix(c, uPal[5], smoothstep(HZ - tree * 1.5 - .003, HZ - tree * 1.5 + .012, ruv.y) * .85);
    float gl = smoothstep(.55, .9, n2(vec2(p.x * 5. + uT * .1, uv.y * 160. - uT * .8)));
    c += skyc(.96, uv.x) * gl * .16 * (1. - d * .5);
  }
  /* 手前の葦 */
  float bw = 7.;
  float reed = 0.;
  for (int k = -2; k <= 2; k++) {
    float id = floor(xy.x / bw) + float(k);
    float r1 = h11(id * 1.7 + 3.), r2 = h11(id * 3.1 + 11.);
    if (r2 < .25) continue;
    float hh = uRes.y * (.04 + .13 * r1 * r1 + .03 * sin(id * .21));
    float t = (uRes.y - xy.y) / hh;
    if (t > 1.) continue;
    float sway = (sin(uT * .7 + id * .35) * .6 + sin(uT * .31 + id * .11)) * 5. + (r2 - .6) * 22.;
    float cx = (id + .5) * bw + sway * t * t;
    float w = mix(1.9, .5, t);
    reed = max(reed, smoothstep(w + .8, w - .2, abs(xy.x - cx)));
  }
  c = mix(c, uPal[5] * .7, reed);
  float dd = dot(xy - uPtr.xy, xy - uPtr.xy);
  c += uPal[4] * exp(-dd / 16000.) * uPtr.w * .1;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g;
    var unit = Math.max(0.72, Math.min(1.5, Math.min(W, H) / 720));
    var NMAX = Math.round(Math.min(2200, Math.max(460, W * H / 470 * Math.min(1, W / 700))));
    var X = new Float32Array(NMAX), Y = new Float32Array(NMAX), VX = new Float32Array(NMAX), VY = new Float32Array(NMAX);
    var Z = new Float32Array(NMAX), PH = new Float32Array(NMAX);
    var R = 52 * unit, SEP = 27 * unit, MG = 260;
    var GW = Math.ceil((W + MG * 2) / R), GH = Math.ceil((H + MG * 2) / R);
    var head = new Int32Array(GW * GH), next = new Int32Array(NMAX);
    var a0 = S.rand(0, 6.28), i;
    for (i = 0; i < NMAX; i++) {
      var ra = S.rand(0, 6.28), rr = Math.sqrt(Math.random()) * Math.min(W, H) * 0.3;
      X[i] = W * 0.5 + Math.cos(ra) * rr * 1.5; Y[i] = H * 0.41 + Math.sin(ra) * rr * 0.7;
      VX[i] = Math.cos(a0) * 110 * Math.min(1, W / 1100) + S.rand(-30, 30); VY[i] = Math.sin(a0) * 50 * unit + S.rand(-30, 30);
      Z[i] = Math.random(); PH[i] = S.rand(0, 6.28);
    }
    /* 群れが巡る幅。狭い画面では横に振らず、縦に振る */
    var AX = Math.max(W * 0.07, W * 0.5 - 330 * unit), AY = Math.max(H * 0.1, Math.min(H * 0.24, H * 0.4 - 200 * unit));
    var WL = Math.max(W * 0.1, 95 * unit);
    var sw = Math.max(0.6, Math.min(1, W / 1000)), PK = 0.3 / (sw * sw);
    var dark = S.pal[5], far = S.mix(5, 1, 0.5);

    function kick(x, y, rad, pw) {
      for (var i = 0; i < NMAX; i++) {
        var dx = X[i] - x, dy = Y[i] - y, d2 = dx * dx + dy * dy;
        if (d2 > rad * rad) continue;
        var d = Math.sqrt(d2) || 1, f = (1 - d / rad) * pw;
        VX[i] += dx / d * f; VY[i] += dy / d * f;
      }
    }

    return {
      frame: function (dt) {
        var N = Math.round(NMAX * (0.3 + 0.7 * S.k.birds)), t = S.t;
        var v0 = (90 + S.k.speed * 110) * unit * sw;
        var cellOf = function (x, y) {
          var cx = Math.floor((x + MG) / R), cy = Math.floor((y + MG) / R);
          if (cx < 0) cx = 0; else if (cx >= GW) cx = GW - 1;
          if (cy < 0) cy = 0; else if (cy >= GH) cy = GH - 1;
          return cy * GW + cx;
        };
        head.fill(-1);
        for (i = 0; i < N; i++) { var c = cellOf(X[i], Y[i]); next[i] = head[c]; head[c] = i; }
        /* 群れが向かう先。ゆっくり画面の中を巡る */
        var tx = W * 0.5 + AX * (0.82 * Math.sin(t * 0.11 + a0) + 0.18 * Math.sin(t * 0.37)), ty = H * (W < H ? 0.47 : 0.41) + AY * Math.sin(t * 0.17 + a0 * 2);
        var ptrs = S.ptr, np = ptrs.length, FR = 230 * unit;
        for (i = 0; i < N; i++) {
          var x = X[i], y = Y[i], vx = VX[i], vy = VY[i];
          var cx0 = Math.floor((x + MG) / R), cy0 = Math.floor((y + MG) / R);
          var sx = 0, sy = 0, avx = 0, avy = 0, mx = 0, my = 0, m = 0;
          var zi = Z[i];
          for (var gy = cy0 - 1; gy <= cy0 + 1; gy++) {
            if (gy < 0 || gy >= GH) continue;
            for (var gx = cx0 - 1; gx <= cx0 + 1; gx++) {
              if (gx < 0 || gx >= GW) continue;
              for (var j = head[gy * GW + gx]; j >= 0; j = next[j]) {
                if (j === i) continue;
                var dx = X[j] - x, dy = Y[j] - y, d2 = dx * dx + dy * dy;
                if (d2 > R * R) continue;
                m++; avx += VX[j]; avy += VY[j]; mx += dx; my += dy;
                /* 押し合うのは、奥行きの近い鳥どうしだけ。奥と手前は重なって濃く見える */
                var dz = Z[j] - zi;
                if (d2 < SEP * SEP && dz < 0.15 && dz > -0.15) { var d = Math.sqrt(d2) || 1, f = 1 - d / SEP; sx -= dx / d * f; sy -= dy / d * f; }
              }
            }
          }
          var ax = sx * 560, ay = sy * 560;
          if (m) { ax += (avx / m - vx) * 2.2 + mx / m * 0.95; ay += (avy / m - vy) * 2.2 + my / m * 0.95; }
          var ex = tx - x, ey = ty - y, ed = Math.sqrt(ex * ex + ey * ey) || 1, pull = Math.min(130, ed * PK) * unit;
          ax += ex / ed * pull; ay += ey / ed * pull * 1.25;
          /* ゆるい風のむら。群れを引き伸ばしたり、ねじったりする */
          var na = Math.sin(x * 0.0037 + t * 0.21) * 2.3 + Math.cos(y * 0.0061 - t * 0.17) * 2.3;
          ax += Math.cos(na) * 62; ay += Math.sin(na) * 62;
          /* 水面と画面の端には近づかない */
          if (y > H * 0.68) ay -= (y - H * 0.68) * 5; else if (y < H * 0.15) ay += (H * 0.15 - y) * 5;
          if (x < WL) ax += (WL - x) * 7; else if (x > W - WL) ax -= (x - W + WL) * 7;
          for (var q = 0; q < np; q++) {
            var fx = x - ptrs[q].x, fy = y - ptrs[q].y, f2 = fx * fx + fy * fy;
            if (f2 < FR * FR) { var fd = Math.sqrt(f2) || 1, ff = (1 - fd / FR) * 1700; ax += fx / fd * ff; ay += fy / fd * ff; }
          }
          vx += ax * dt; vy += ay * dt;
          var sp = Math.sqrt(vx * vx + vy * vy) || 1, want = v0 * (0.82 + 0.36 * Z[i]);
          var ns = sp + (want - sp) * Math.min(1, dt * 1.6);
          if (ns > v0 * 2.6) ns = v0 * 2.6;
          vx *= ns / sp; vy *= ns / sp;
          VX[i] = vx; VY[i] = vy; X[i] = x + vx * dt; Y[i] = y + vy * dt;

          /* 影絵の鳥: 胴と、羽ばたく 2 枚の翼 */
          var hx = vx / ns, hy = vy / ns, z = Z[i], s = (4.2 + 6.2 * z) * unit;
          PH[i] += dt * (9 + 5 * z + ns * 0.012);
          var fl = Math.sin(PH[i]), wsp = s * (0.5 + 0.5 * Math.abs(fl)), bk = s * (0.42 + 0.3 * fl);
          var col = z > 0.3 ? dark : far, al = 0.62 + 0.36 * z;
          x = X[i]; y = Y[i];
          g.disc(x + hx * s * 0.12, y + hy * s * 0.12, 1.1 + 1.2 * z, col, al);
          g.bar(x, y, x - hy * wsp - hx * bk, y + hx * wsp - hy * bk, 1.2 + 1.1 * z, col, al);
          g.bar(x, y, x + hy * wsp - hx * bk, y - hx * wsp - hy * bk, 1.2 + 1.1 * z, col, al);
        }
      },
      down: function (p) { kick(p.x, p.y, 200 * unit, 330); },
      drag: function (p) {
        /* 指の動いた向きへ、近くの鳥をあおる */
        var rad = 170 * unit;
        for (var i = 0; i < NMAX; i++) {
          var dx = X[i] - p.x, dy = Y[i] - p.y, d2 = dx * dx + dy * dy;
          if (d2 > rad * rad) continue;
          var f = (1 - Math.sqrt(d2) / rad) * 2.2;
          VX[i] += p.dx * f; VY[i] += p.dy * f;
        }
      }
    };
  }
});
