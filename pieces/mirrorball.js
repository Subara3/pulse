/* MIRROR BALL — 天井から下がったミラーボール。
   玉は半径 1 の球で、小さな鏡が緯度の帯に並ぶ。灯り 3 つがどの鏡ではね返り、壁のどこへ落ちるかを画素ごとに逆算する。
   霧の中の光の筋は、同じ並びの鏡を JS でもたどって線で描く */
(function () {
  var ROWS = 24;
  PULSE.piece('mirrorball', {
    pal: ['#060208', '#34091f', '#ff3f8e', '#ffb43c', '#2fe0d0', '#fff1e2', '#5a1a3c'],
    look: { bloom: 0.85, thr: 0.6, grain: 0.035, vig: 0.32 },
    music: { mood: 'glass', touch: 'chime' },
    ctl: [
      { k: 'speed', label: 'SPEED', v: 0.4 },
      { k: 'haze', label: 'HAZE', v: 0.5 },
      { k: 'lamps', opts: ['ONE', 'TWO', 'THREE'], v: 2 }
    ],
    frag: `
uniform vec4 uCam;     // 玉の中心 x, y / 焦点距離 / カメラまでの距離
uniform vec4 uRoom;    // 部屋の半幅, 天井, 床, 奥の壁
uniform vec4 uM[3];    // 玉の向き（行）
uniform vec4 uL[3];    // 灯りの向き, 明るさ
vec3 toB(vec3 v) { return vec3(dot(uM[0].xyz, v), dot(uM[1].xyz, v), dot(uM[2].xyz, v)); }
vec3 frB(vec3 v) { return uM[0].xyz * v.x + uM[1].xyz * v.y + uM[2].xyz * v.z; }
/* 玉の上の向き n に当たる鏡: 中心の向きと、帯に沿う向き */
vec3 facet(vec3 n, out vec3 tu, out vec2 cell, out vec2 id) {
  const float R = ${ROWS}.;
  float la = asin(clamp(n.y, -1., 1.)) / PI + .5, i = min(floor(la * R), R - 1.);
  float lc = ((i + .5) / R - .5) * PI, m = max(4., floor(2. * R * cos(lc)));
  float lo = atan(n.z, n.x) / TAU + .5, j = min(floor(lo * m), m - 1.);
  cell = vec2(fract(lo * m), fract(la * R)) - .5;
  id = vec2(i, j);
  lc += .02 * sin(i * 1.7 + j * 2.3);
  float o = ((j + .5) / m - .5) * TAU + .02 * sin(i * 2.9 + j * 1.3);
  tu = vec3(-sin(o), 0., cos(o));
  return vec3(cos(lc) * cos(o), sin(lc), cos(lc) * sin(o));
}
vec3 lampCol(int i) { return i == 0 ? uPal[2] : i == 1 ? uPal[3] : uPal[4]; }
/* 壁の点 X に落ちる、鏡のはね返した光 */
vec3 spots(vec3 X, float g) {
  float D = length(X);
  vec3 d = X / D, s = vec3(0.);
  for (int i = 0; i < 3; i++) {
    vec3 L = uL[i].xyz, h = d + L;
    float hl = length(h);
    if (hl < .12 || uL[i].w <= 0.) continue;
    vec3 tu; vec2 cell, id;
    vec3 nb = facet(toB(h / hl), tu, cell, id), n = frB(nb);
    tu = frB(tu);
    vec3 e = d - (2. * dot(n, L) * n - L), tv = cross(n, tu);
    vec2 q = abs(vec2(dot(e, tu), dot(e, tv)));
    float z = .024 * g, f = .007 * g, nl = dot(n, L);
    float k = smoothstep(z + f, z - f, q.x) * smoothstep(z + f, z - f, q.y);
    float fl = .55 + .45 * sin(id.x * 7.1 + id.y * 3.7);
    s += mix(lampCol(i), uPal[5], .12) * (k + .035 * exp(-dot(q, q) * 500.)) * uL[i].w * smoothstep(.16, .5, nl) * fl * 48. / (12. + D * D);
  }
  return s;
}
/* 箱の部屋。kind: 0=奥 1=横 2=天井 3=床 */
float box(vec3 o, vec3 r, out float kind) {
  float a = r.x == 0. ? 1e5 : ((r.x > 0. ? uRoom.x : -uRoom.x) - o.x) / r.x;
  float b = r.y == 0. ? 1e5 : ((r.y > 0. ? uRoom.z : -uRoom.y) - o.y) / r.y;
  float c = r.z == 0. ? 1e5 : ((r.z > 0. ? uRoom.w : -uCam.w) - o.z) / r.z;
  float t = min(a, min(b, c));
  kind = t == c ? 0. : t == a ? 1. : r.y < 0. ? 2. : 3.;
  return t;
}
vec3 wall(vec3 X, float kind, float g) {
  float along = kind < .5 ? X.x : X.z, fold = 1., glow = 0.;
  vec3 al = uPal[1];
  if (kind < 1.5) {
    /* ビロードの幕のひだ */
    float a = along * 6.5 + .7 * sin(along * 2.3) + .25 * sin(X.y * .9 + along);
    fold = .5 + .5 * sin(a); fold = .3 + .7 * fold * fold + .15 * sin(a * 2. + 1.);
    al = mix(uPal[1], uPal[6], fold);
  } else al = uPal[0] * 1.6;
  vec3 amb = vec3(.0);
  for (int i = 0; i < 3; i++) {
    float w = pow(max(dot(normalize(X), normalize(uL[i].xyz * vec3(-1., .3, 0.) + vec3(0., 0., .7))), 0.), 3.);
    amb += lampCol(i) * uL[i].w * w;
  }
  vec3 c = al * (.12 + amb * .6) * (.35 + .65 * fold);
  return c + spots(X, g) * (kind < 1.5 ? .35 + .75 * fold : .8);
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 押したところへ、まわりの光が寄る */
  vec2 q = xy - uPtr.xy;
  float un = min(uRes.x, uRes.y), pk = uPtr.w * exp(-dot(q, q) / (un * un * .05));
  vec2 s = uPtr.xy + q * (1. + 1.5 * pk);
  vec3 o = vec3(0., 0., -uCam.w), r0 = normalize(vec3(xy - uCam.xy, uCam.z)), r = normalize(vec3(s - uCam.xy, uCam.z));
  float kind, t = box(o, r, kind);
  vec3 X = o + r * t, c;
  if (kind > 2.5) {
    /* 磨いた床: 奥の壁が逆さに映る */
    vec2 tl = X.xz * .8, tf = abs(fract(tl) - .5);
    float ck = mod(floor(tl.x) + floor(tl.y), 2.), k2;
    c = mix(uPal[0], uPal[1], .15 + .4 * ck) * .5 + spots(X, 1.) * .75;
    vec3 rr = normalize(vec3(r.x + .012 * sin(X.z * 9.), -r.y, r.z)), Y = X + rr * box(X, rr, k2);
    c += wall(Y, k2, 1.35) * (.2 + .6 * pow(1. - abs(r.y), 4.)) * (.75 + .25 * ck);
    c *= .6 + .4 * smoothstep(.5, .485, max(tf.x, tf.y));
    /* 玉の映り */
    float bb = dot(rr, -X), dd = length(X + rr * bb);
    c = mix(c, uPal[5] * .1, .5 * smoothstep(1.02, .96, dd));
  } else c = wall(X, kind, 1.);
  c += pk * (c * .8 + uPal[5] * .03);
  /* つり下げる棒 */
  vec2 rd = xy - uCam.xy;
  float R = uCam.z / uCam.w;
  if (rd.y < 0.) c = mix(c, uPal[5] * .1 * (1. + rd.x / (R * .03)), smoothstep(R * .032, R * .022, abs(rd.x)));
  /* 玉 */
  float b = dot(o, r0), h = b * b - dot(o, o) + 1., rad = length(rd) / (R * 1.014);
  float hz = exp(-max(rad - 1., 0.) * 2.6);
  c += (uPal[2] * uL[0].w + uPal[3] * uL[1].w + uPal[4] * uL[2].w) * .018 * hz;
  if (h > 0.) {
    vec3 N = o + r0 * (-b - sqrt(h)), tu; vec2 cell, id;
    vec3 n = frB(facet(toB(N), tu, cell, id)), v = reflect(r0, n);
    vec2 g = abs(cell);
    float rim = smoothstep(.0, .22, sqrt(h)), k2;
    /* 鏡に映る部屋: 灯りはまぶしく、幕は暗く */
    vec3 m = uPal[1] * (.35 + .5 * sin(v.x * 9. + v.z * 4.) * sin(v.y * 6.)) + uPal[5] * .035 * (1. + sin(id.x * 5.3 + id.y * 8.1));
    for (int i = 0; i < 3; i++) {
      float a = max(dot(v, uL[i].xyz), 0.);
      m += mix(lampCol(i), uPal[5], pow(a, 40.) * .8) * uL[i].w * (.16 * pow(a, 2.) + .7 * pow(a, 14.) + 5. * pow(a, 160.));
    }
    m *= .6 + .4 * sin(id.x * 3.1 + id.y * 5.7);
    m *= smoothstep(.49, .43, max(g.x, g.y)) * .92 + .08;
    m += uPal[5] * uPtr.w * exp(-dot(q, q) / (R * R * .12)) * .8 * (.5 + .5 * sin(id.x * 9. + id.y * 7. + uT * 3.));
    c = mix(c, m * (.3 + .7 * rim), smoothstep(0., .03, h));
  }
  return vec4(c, 1.);
}`,
    make: function (S) {
      var W = S.W, H = S.H, g = S.g, wide = W > H, i, j;
      var R = wide ? Math.min(H * 0.25, W * 0.2) : W * 0.32, ZC = 6, F = R * ZC, CX = W / 2, CY = H * (wide ? 0.42 : 0.4), ZB = 4.6;
      var far = (ZB + ZC) / F, XW = CX * far * (wide ? 0.74 : 0.86), YT = CY * far * 0.72, YF = (H - CY) * far * (wide ? 0.56 : 0.6);
      var cam = [CX, CY, F, ZC], room = [XW, YT, YF, ZB], M = new Float32Array(12), UL = new Float32Array(12);
      var L = [[-0.88, -0.34, 0.12], [0.88, -0.3, 0.05], [0.12, -0.55, -0.82]], on = [1, 1, 1];
      L.forEach(function (v) { var d = Math.hypot(v[0], v[1], v[2]); v[0] /= d; v[1] /= d; v[2] /= d; });
      var rot = 0.4, om = 0, tilt = 0, vt = 0, grab = 0, fk = 0, fx = 0, fy = 0, T = 0;
      /* 鏡の並び（シェーダーの facet と同じ式） */
      var fn = [];
      for (i = 0; i < ROWS; i++) {
        var l0 = ((i + 0.5) / ROWS - 0.5) * Math.PI, m = Math.max(4, Math.floor(2 * ROWS * Math.cos(l0)));
        for (j = 0; j < m; j++) {
          var lc = l0 + 0.02 * Math.sin(i * 1.7 + j * 2.3), o = ((j + 0.5) / m - 0.5) * Math.PI * 2 + 0.02 * Math.sin(i * 2.9 + j * 1.3);
          fn.push(Math.cos(lc) * Math.cos(o), Math.sin(lc), Math.cos(lc) * Math.sin(o), 0.55 + 0.45 * Math.sin(i * 7.1 + j * 3.7));
        }
      }
      var NF = fn.length / 4; fn = new Float32Array(fn);
      var dust = new Float32Array(90 * 4);
      for (i = 0; i < 90; i++) dust.set([S.rand(0, W), S.rand(0, H), S.rand(0.4, 1), S.rand(0, 6.3)], i * 4);
      function hot(p) { fx = p.x; fy = p.y; }

      return {
        frame: function (dt) {
          var a, k, base = 0.03 + S.k.speed * 0.26;
          T += dt;
          om += (0 - om) * (1 - Math.exp(-dt * (grab ? 5 : 0.8)));
          vt += (-tilt * 1.6 - vt * 1.3) * dt * (grab ? 0 : 1); if (!grab) tilt += vt * dt;
          rot += (base * (grab ? 0.25 : 1) + om) * dt;
          fk += ((S.ptr.length ? 1 : 0) - fk) * (1 - Math.exp(-dt * (S.ptr.length ? 9 : 2.2)));
          for (i = 0; i < 3; i++) { a = i <= S.k.lamps ? 1 : 0; on[i] += (a - on[i]) * (1 - Math.exp(-dt * 3)); UL.set([L[i][0], L[i][1], L[i][2], on[i] < 0.01 ? 0 : on[i] * (S.k.lamps === 0 ? 1.5 : S.k.lamps === 1 ? 1.2 : 1)], i * 4); }
          var cr = Math.cos(rot), sr = Math.sin(rot), ct = Math.cos(tilt), st = Math.sin(tilt);
          M.set([cr, sr * st, sr * ct, 0, 0, ct, -st, 0, -sr, cr * st, cr * ct, 0]);
          /* 霧の中の光の筋 */
          var hz = 0.002 + S.k.haze * 0.034, pull = R * 0.9;
          for (i = 0; i < NF; i++) {
            var bx = fn[i * 4], by = fn[i * 4 + 1], bz = fn[i * 4 + 2], fl = fn[i * 4 + 3];
            var nx = M[0] * bx + M[4] * by + M[8] * bz, ny = M[1] * bx + M[5] * by + M[9] * bz, nz = M[2] * bx + M[6] * by + M[10] * bz;
            /* 鏡がまっすぐこちらへ光を返した瞬間だけ、きらりと光る */
            var ex = nx, ey = ny, ez = nz + ZC, el = Math.hypot(ex, ey, ez), vn = (ex * nx + ey * ny + ez * nz) / el;
            var sx = CX + ex / ez * F, sy = CY + ey / ez * F;
            for (k = 0; k < 3; k++) {
              if (UL[k * 4 + 3] <= 0) continue;
              var l = L[k], nl = nx * l[0] + ny * l[1] + nz * l[2], col = S.pal[2 + k];
              if (nl < 0.08) continue;
              if (vn < -0.1) {
                var s = (ex / el - 2 * vn * nx) * l[0] + (ey / el - 2 * vn * ny) * l[1] + (ez / el - 2 * vn * nz) * l[2];
                if (s > 0.975) {
                  s = (s - 0.975) / 0.025; s *= s * UL[k * 4 + 3];
                  S.top.dot(sx, sy, R * 0.34, col, s * 0.35); S.top.dot(sx, sy, R * 0.06, S.pal[5], s);
                  var q = R * (0.2 + 0.42 * s);
                  S.top.line(sx - q, sy, sx + q, sy, 1.6, col, s * 0.35); S.top.line(sx, sy - q, sx, sy + q, 1.6, col, s * 0.35);
                }
              }
              if (fl < 0.35) continue;
              var rx = 2 * nl * nx - l[0], ry = 2 * nl * ny - l[1], rz = 2 * nl * nz - l[2];
              var t = Math.min(XW / Math.abs(rx), (ry > 0 ? YF : YT) / Math.abs(ry), rz > 0 ? ZB / rz : 3.6 / -rz);
              var z = rz * t + ZC;
              if (z < 1.5) continue;
              var px = CX + rx * t / z * F, py = CY + ry * t / z * F;
              /* 押しているあいだ、近くの筋は指へ曲がって集まる */
              var A = hz * fl * Math.min(1, Math.max(0, nl * 2.9 - 0.46)) * UL[k * 4 + 3];
              if (fk > 0.01) { var dx = fx - px, dy = fy - py, n = fk * Math.exp(-(dx * dx + dy * dy) / (pull * pull * 2.4)); px += dx * n * 0.75; py += dy * n * 0.75; A *= 1 + n * 5; }
              if (px < -W * 0.4 || px > W * 1.4 || py < -H * 0.4 || py > H * 1.4) continue;
              var u0 = nz > 0 ? 0.3 : 0, qx = sx + (px - sx) * u0, qy = sy + (py - sy) * u0;
              if (nz > 0 && Math.hypot(qx - CX, qy - CY) < R) { var hp = Math.hypot(px - CX, py - CY); if (hp < R * 1.1) continue; qx = CX + (px - CX) / hp * R * 1.03; qy = CY + (py - CY) / hp * R * 1.03; }
              g.line(qx, qy, px, py, R * 0.04, col, A, 1);
            }
          }
          for (i = 0; i < 90; i++) {
            var d = i * 4, p = dust[d + 3];
            dust[d] = (dust[d] + (Math.sin(T * 0.2 + p) * 7 + 3) * dt + W) % W; dust[d + 1] = (dust[d + 1] + (Math.cos(T * 0.17 + p) * 6 - 3) * dt + H) % H;
            g.dot(dust[d], dust[d + 1], 2.6 * dust[d + 2], S.pal[2 + i % 4], 0.22 * dust[d + 2] * (0.5 + 0.5 * Math.sin(T * 0.7 + p)));
          }
        },
        uniforms: function () { return { uCam: cam, uRoom: room, uM: M, uL: UL }; },
        down: function (p) { grab++; hot(p); vt = 0; },
        drag: function (p) {
          hot(p);
          /* 玉の上では表面が、壁では光が、指の向きに動く */
          var ball = Math.hypot(p.x0 - CX, p.y0 - CY) < R, s = ball ? 1 / R : 0.55 / R;
          rot += p.dx * s; om = Math.max(-1.6, Math.min(1.6, p.vx * s * 0.7));
          tilt = Math.max(-0.7, Math.min(0.7, tilt - p.dy * s * 0.6)); vt = 0;
        },
        up: function () { grab = Math.max(0, grab - 1); }
      };
    }
  });
})();
