/* RINGS — 惑星の環。環のずれを 角度×半径 の sim で回しながら解き、星・環・影は シェーダー、環の粒のきらめきは光の点 */
PULSE.piece('rings', {
  pal: ['#020308', '#0a1626', '#0c5f78', '#59d3c0', '#f0fff0', '#c4602e', '#ffd49a', '#ff5f7a'],
  look: { bloom: 0.75, thr: 0.8, grain: 0.03, vig: 0.3 },
  music: { mood: 'deep', touch: 'chime' },
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.4 },
    { k: 'tilt', label: 'TILT', v: 0.45 },
    { k: 'clear', label: 'CLEAR', act: true }
  ],
  /* x=環のずれ y=その速さ z=すき間の深さ w=触った跡の明かり */
  sims: [{ name: 'd', size: [1024, 256], max: 1024, steps: 2, wrap: 'repeat', frag: `
uniform vec4 uMo[8], uMp[8]; uniform float uSpd, uInit;
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  if (uInit > .5) return vec4(0.);
  float r = 1.1 + 1.75 * uv.y, th = uv.x * TAU, dt = uDT * uSpd, om = .42 / (r * sqrt(r));
  vec4 s = texture(uSelf, vec2(uv.x - om * dt / TAU, uv.y));
  s.w = mix(s.w, texture(uSelf, vec2(uv.x - om * dt / TAU, clamp(uv.y + uPx.y, 0., 1.))).w, .05);
  float K = om * 7.;
  s.y += (-K * K * s.x - .55 * s.y) * dt; s.x += s.y * dt;
  s.z *= exp(-dt * .3); s.w *= exp(-dt * .28);
  vec2 P2 = r * vec2(cos(th), sin(th));
  for (int i = 0; i < 8; i++) {
    float rc = uMo[i].z * uMo[i].w; if (rc < .004) continue;
    vec2 a = uMp[i].xy, b = uMo[i].xy - a, v = P2 - a;
    float t = sat(dot(v, b) / max(dot(b, b), 1e-6)); vec2 c = a + b * t; float d = length(P2 - c);
    if (d > rc * 2.4) continue;
    float g = smoothstep(rc, rc * .72, d), sg = r > length(c) ? 1. : -1., f = 1. - d / (rc * 2.4);
    g = max(g, smoothstep(1., .55, abs(r - length(c)) / (rc * .8 * f + 1e-4)) * smoothstep(0., .25, f));   // 左右に分かれた環のあいだは空く
    s.z = max(s.z, g);
    float k = min(1., uDT * 26.) * smoothstep(0., .3, f);
    s.x = mix(s.x, sg * rc * .8 * f, k); s.y *= 1. - k;
    s.w = max(s.w, uMp[i].z * smoothstep(0., .5, f));
  }
  return vec4(clamp(s.xy, vec2(-.4), vec2(.4)), s.zw);
}` }],
  frag: `
uniform vec4 uMo[8], uMp[8], uCam; uniform float uInc, uClk; uniform vec2 uC;
/* 半径ごとの濃さ。内は薄く、まん中が濃く、すき間をはさんで外の帯と細い輪 */
float prof(float r) {
  float d = smoothstep(1.24, 1.3, r) * .32;
  d = mix(d, .95, smoothstep(1.5, 1.56, r)); d = mix(d, .05, smoothstep(2.02, 2.035, r));
  d = mix(d, .72, smoothstep(2.12, 2.135, r)); d *= 1. - .9 * smoothstep(.018, .01, abs(r - 2.36));
  d *= smoothstep(2.5, 2.49, r); d += .8 * smoothstep(.014, .004, abs(r - 2.6));
  float f = n2(vec2(r * 46., 3.)) * .5 + n2(vec2(r * 130., 8.)) * .5;
  return d * (.12 + 1.35 * smoothstep(.12, .85, f));
}
/* 環の粒のむら。内側ほど速く回るので、二つの時刻を混ぜて巻きつきを防ぐ */
float lumps(vec2 P2, float r) {
  float om = .42 / (r * sqrt(r)), a = fract(uClk / 9.), b = fract(uClk / 9. + .5);
  vec2 A = rot(-om * (a - .5) * 9.) * P2, B = rot(-om * (b - .5) * 9.) * P2 + 40.;
  /* 細かいむらと、いっしょに回る大きな濃淡 */
  float fa = n2(A * 34.) * .5 + n2(A * 4.5) * .8, fb = n2(B * 34.) * .5 + n2(B * 4.5) * .8;
  return mix(fa, fb, abs(a * 2. - 1.)) * 1.15 - .2;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 v = xy - uC; v = vec2(v.x * uCam.x + v.y * uCam.y, v.y * uCam.x - v.x * uCam.y) / uCam.z;
  float ce = sqrt(1. - uInc * uInc), L1 = length(v), w = 1. / uCam.z;
  vec3 Ls = normalize(vec3(-.82, .3, .4));
  /* 空: 星とうすい雲 */
  float nb = fbm2(p * .9 + 5.); vec3 c = uPal[0] * .6 + mix(uPal[2], uPal[7], n2(p * .8)) * nb * nb * nb * .035;
  vec2 g = floor(xy / 13.), o = h22(g); float st = step(.8, h21(g + 7.));
  c += mix(uPal[3], uPal[6], o.x) * st * smoothstep(1.3, 0., length(xy - (g + .2 + .6 * o) * 13.)) * o.y * o.y * (.8 + .3 * sin(uT * .7 + o.x * 40.));
  /* 惑星 */
  vec3 pc = vec3(0.); float pa = smoothstep(1. + w, 1. - w, L1);
  if (pa > 0.) {
    vec3 N = vec3(v, sqrt(max(0., 1. - L1 * L1)));
    vec3 q = vec3(N.x, N.y * uInc + N.z * ce, -N.y * ce + N.z * uInc);
    float lat = q.z, lon = atan(q.y, q.x) - uClk * .1, dif = dot(q, Ls);
    vec2 s = rot(uClk * .1) * q.xy;
    float tw = fbm3(vec3(s * 2.2, lat * 5. + uClk * .015)), fi = fbm3(vec3(s * 5., lat * 16.));
    float b = n2(vec2(lat * 6.5 + (tw - .5) * .9, 2.)) * .65 + n2(vec2(lat * 21. + (fi - .5) * 1.5, 6.)) * .4;
    pc = mix(uPal[2] * .55, uPal[3], smoothstep(.3, .85, b)); pc = mix(pc, uPal[4], smoothstep(.66, 1., b) * .62); pc *= .5 + .5 * smoothstep(.1, .6, fi) ;
    /* 大きな渦 */
    vec2 e = vec2(sin(lon + 1.2) * step(0., cos(lon + 1.2)) , (lat + .38) * 2.4); float ed = length(e * vec2(2.6, 2.6));
    if (cos(lon + 1.2) > 0.) pc = mix(pc, mix(uPal[5], uPal[6], .5 + .5 * sin(ed * 12. - uClk * .5 + atan(e.y, e.x))), smoothstep(.8, .55, ed) * .75);
    float lit = smoothstep(-.12, .75, dif);
    if (q.z < 0.) { vec2 h = q.xy - Ls.xy * q.z / Ls.z; float hr = length(h); if (dif > 0.) lit *= 1. - .8 * sat(prof(hr)); }
    float rim = pow(1. - N.z, 3.);
    pc = pc * (.012 + .82 * lit) + uPal[3] * rim * (.05 + .7 * lit);
  } else c += uPal[3] * .16 * exp(-(L1 - 1.) * 16.) * smoothstep(-.7, .6, dot(vec3(v / L1, 0.), vec3(Ls.x, -Ls.z, 0.)));
  /* 環 */
  vec2 P2 = vec2(v.x, v.y / uInc); float r = length(P2), ra = 0.; vec3 rc = vec3(0.);
  if (r > 1.15 && r < 2.84) {
    vec4 s = texture(u_d, vec2(atan(P2.y, P2.x) / TAU, (r - 1.1) / 1.75));
    float A = r - s.x, d = prof(A) * (1. - s.z);
    float lm = lumps(P2, r);
    d *= .55 + .75 * lm; ra = sat(d * 1.15);
    vec3 b = mix(uPal[5], uPal[6], sat(n2(vec2(A * 17., 1.)) * 1.3 - .3 + (A - 1.9) * .3)); b = mix(b, uPal[4], .25 * smoothstep(.5, .9, n2(vec2(A * 61., 4.))));
    float al = dot(vec3(P2, 0.), Ls), ps = length(vec3(P2, 0.) - Ls * al);
    float sh = al < 0. ? smoothstep(.97, 1.03, ps) : 1.;
    rc = b * (.03 + .97 * sh) * (.42 + .75 * lm + s.y * 2.) + (uPal[7] * .9 + uPal[6] * .35) * s.w * s.w * 1.5;
    rc *= ra;
  }
  if (v.y > 0.) { c = mix(c, pc, pa); c = c * (1. - ra) + rc; }
  else { c = c * (1. - ra) + rc; c = mix(c, pc, pa); }
  /* 月 */
  for (int i = 0; i < 8; i++) {
    if (uMo[i].w < .01) continue;
    vec2 m = vec2(uMo[i].x, uMo[i].y * uInc), q = v - m; float R = uMp[i].w * uMo[i].w, D = length(q);
    if (m.y < 0. && L1 < 1.) continue;
    float us = uMp[i].z;
    c += uPal[7] * us * .02 * uMo[i].w / (D * D * 14. + .03);
    if (D < R + w) { vec3 N = vec3(q, sqrt(max(0., R * R - D * D))) / R; float lf = sat(dot(vec3(N.x, N.y * uInc + N.z * ce, -N.y * ce + N.z * uInc), Ls));
      vec3 mc = mix(uPal[4] * .8, uPal[7] * 1.2 + .25, us) * (.06 + lf + us * .55) * (.75 + .5 * n2(q / R * 3. + float(i) * 9.));
      c = mix(c, mc, smoothstep(R + w, R - w, D)); }
  }
  c += (uPal[7] * .5 + c) * exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 5200.) * uPtr.w * .16;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, TAU = Math.PI * 2, wide = W > H;
    var ro = wide ? -0.27 : -1.12, U = wide ? Math.min(W / 4.75, H / 2.65) : Math.min(H / 5.0, W / 2.35);
    var co = Math.cos(ro), si = Math.sin(ro), cx = W / 2, cy = H / 2, K = 0.4, clk = S.rand(0, 60);
    var ms = [], own = {}, mo = new Float32Array(32), mp = new Float32Array(32);
    function moon(r, a, reach, R) { return { r: r, a: a, x: r * Math.cos(a), y: r * Math.sin(a), px: 0, py: 0, reach: reach, R: R, w: 1, user: 0, held: false, age: 0 }; }
    ms.push(moon(2.075, 1.1, 0.05, 0.03), moon(2.36, 2.7, 0.045, 0.024), moon(1.74, 0.2, 0.032, 0.015), moon(2.68, 5.2, 0.05, 0.04));
    /* 環の中のきらめく粒 */
    var N = Math.round(Math.min(15000, 5000 + W * H / 130)), pr = new Float32Array(N), pa = new Float32Array(N), pb = new Float32Array(N), po = new Float32Array(N);
    for (var i = 0; i < N; i++) {
      var r; do { r = S.rand(1.3, 2.62); } while ((r > 2.02 && r < 2.13) || (r > 2.49 && r < 2.59) || (r < 1.52 && Math.random() < 0.7));
      pr[i] = r; pa[i] = Math.random() * TAU; pb[i] = Math.pow(Math.random(), 5); po[i] = 0.42 / (r * Math.sqrt(r));
    }
    function plane(p, o) {
      var x = p.x - cx, y = p.y - cy, u = (x * co + y * si) / U, v = (y * co - x * si) / U / K, r = Math.hypot(u, v) || 1e-3, f = r < 1.26 ? 1.26 / r : 1;
      o.tx = u * f; o.ty = v * f;
    }
    var LX = -0.8538, LY = 0.3124;
    return {
      frame: function (dt) {
        var sp = 0.3 + S.k.speed * 1.9, g = S.g, h = dt * sp;
        clk += h; K += (0.2 + S.k.tilt * 0.42 - K) * Math.min(1, dt * 4);
        for (var i = ms.length - 1; i >= 0; i--) {
          var m = ms[i]; m.px = m.x; m.py = m.y;
          if (m.held) { m.x += (m.tx - m.x) * Math.min(1, dt * 18); m.y += (m.ty - m.y) * Math.min(1, dt * 18); m.r = Math.hypot(m.x, m.y); m.a = Math.atan2(m.y, m.x); m.w = Math.min(1, m.w + dt * 6); }
          else {
            m.a += 0.42 / (m.r * Math.sqrt(m.r)) * h; m.x = m.r * Math.cos(m.a); m.y = m.r * Math.sin(m.a);
            if (m.user) { m.age += dt; m.w = m.age > 20 ? m.w - dt / 5 : Math.min(1, m.w + dt * 6); if (m.w <= 0) ms.splice(i, 1); }
          }
        }
        for (i = 0; i < N; i++) {
          var a = pa[i] += po[i] * h, r = pr[i], x = Math.cos(a), y = Math.sin(a), glow = 0;
          if (a > TAU) pa[i] = a - TAU;
          var X = x * r, Y = y * r, skip = false;
          for (var j = 0; j < ms.length; j++) {
            var q = ms[j], dx = X - q.x, dy = Y - q.y, rc = q.reach * q.w, d2 = dx * dx + dy * dy;
            if (d2 < rc * rc) { skip = true; break; }
            if (q.user && d2 < rc * rc * 7) glow = 1 - Math.sqrt(d2) / (rc * 2.65);
          }
          if (skip) continue;
          var al = X * LX + Y * LY; if (al < 0 && r * r - al * al < 1.02) continue;
          var v = Y * K; if (Y < 0 && X * X + v * v < 1.01) continue;
          /* 粒は向きが変わるたびにちらっと光る */
          var tw = 0.5 + 0.5 * Math.sin(a * 9 + i), b = pb[i];
          g.dot(cx + (X * co - v * si) * U, cy + (X * si + v * co) * U, 0.75 + b * 1.2 + glow, glow > 0.1 ? S.pal[7] : S.pal[i % 3 ? 6 : 4], (0.05 + 0.7 * b) * (0.35 + tw * 0.65) + glow * 0.5, 0.6);
        }
      },
      uniforms: function () {
        mo.fill(0); mp.fill(0);
        for (var i = 0; i < ms.length && i < 8; i++) {
          var m = ms[i], o = i * 4;
          mo[o] = m.x; mo[o + 1] = m.y; mo[o + 2] = m.reach; mo[o + 3] = m.w;
          mp[o] = m.held ? m.px : m.x; mp[o + 1] = m.held ? m.py : m.y; mp[o + 2] = m.user; mp[o + 3] = m.R;
        }
        return { uMo: mo, uMp: mp, uCam: [co, si, U, 0], uInc: K, uC: [cx, cy], uClk: clk, uSpd: 0.3 + S.k.speed * 1.9 };
      },
      down: function (p) {
        var n = 0, old = -1;
        for (var i = 0; i < ms.length; i++) if (ms[i].user) { n++; if (old < 0 && !ms[i].held) old = i; }
        if (n > 3) { if (old < 0) return; ms.splice(old, 1); }
        var m = moon(1, 0, 0.19, 0.055); m.user = 1; m.held = true; m.w = 0.4;
        plane(p, m); m.x = m.px = m.tx; m.y = m.py = m.ty; m.r = Math.hypot(m.x, m.y);
        ms.push(m); own[p.id] = m;
      },
      drag: function (p) { if (own[p.id]) plane(p, own[p.id]); },
      up: function (p) { if (own[p.id]) { own[p.id].held = false; delete own[p.id]; } },
      set: function (k) { if (k === 'clear') for (var i = 0; i < ms.length; i++) if (ms[i].user && !ms[i].held) ms[i].age = 21; }
    };
  }
});
