/* WATERFALL — 苔のついた崖を落ちる滝。水の量・横ずれ・落ちてからの時間を GPU の上で運び、
   それを手がかりに シェーダー で白い筋を描く。岩は水を左右に割り、しぶきは光の粒で飛ばす */
(function () {
  var HEAD = `
uniform float uInit;
uniform vec4 uGeo;      // 縁の高さ, 滝つぼの水面, 重力, 縁での速さ
uniform vec4 uRock[4];  // x, y, 半径, 形の種
float unit() { return min(uRes.x, uRes.y) / 720.; }
float lipAt(float x) {
  float u = unit();
  return uGeo.x + (10. * sn2(vec2(x / (170. * u), 1.3)) + 4. * sn2(vec2(x / (41. * u), 5.1))) * u;
}
float flux(float x) { return texture(u_flux, vec2(x / uRes.x, .5)).r; }
`;
  PULSE.piece('waterfall', {
    pal: ['#040605', '#1b2624', '#3f7a35', '#79d2c4', '#f1fbff', '#ffd58a', '#0b3a40'],
    look: { bloom: 0.75, thr: 0.74, grain: 0.035, vig: 0.34 },
    music: { mood: 'wood', touch: 'mallet' },
    tex: ['flux'],
    ctl: [
      { k: 'flow', label: 'FLOW', v: 0.55 },
      { k: 'mist', label: 'MIST', v: 0.55 },
      { k: 'clear', label: 'CLEAR', act: true }
    ],
    sims: [{
      /* r=水の量 g=落ちてくるあいだの横ずれ（px） b=縁を出てからの秒 */
      name: 'w', scale: 0.5, max: 640,
      frag: HEAD + `
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float u = unit(), lip = lipAt(xy.x), h = xy.y - lip;
  if (h < 0.) return vec4(0.);
  float vy = sqrt(uGeo.w * uGeo.w + 2. * uGeo.z * h);
  float t0 = (vy - uGeo.w) / uGeo.z;
  vec2 v = vec2(sn2(vec2(xy.x / (90. * u), xy.y / (260. * u) - uT * .5)) * 12. * u, vy);
  float kill = 0.;
  for (int i = 0; i < 4; i++) {
    vec4 rk = uRock[i];
    if (rk.z < 1.) continue;
    vec2 d = xy - rk.xy;
    float r = length(d);
    vec2 n = d / max(r, 1e-3);
    /* 岩に当たった水は、岩の肩に沿って左右へ逃げる */
    float w = smoothstep(rk.z * 1.9, rk.z, r), vn = dot(v, n);
    if (vn < 0.) v -= n * vn * w;
    float sx = d.x / (abs(d.x) + 3. * u);
    v.x += sx * w * vy * .4 * smoothstep(rk.z * .5, -rk.z * .3, d.y);
    /* 岩の下では、割れた水がまた寄ってくる */
    v.x -= sx * vy * .5 * smoothstep(0., rk.z, d.y) * exp(-d.y / (rk.z * 5.)) * smoothstep(rk.z * 2.2, rk.z * .6, abs(d.x));
    kill = max(kill, smoothstep(rk.z * .95, rk.z * .8, r));
  }
  if (uInit > .5) return vec4(flux(xy.x) * (1. - kill), 0., t0, 1.);
  vec2 q = xy - v * uDT;
  vec4 s;
  if (q.y < lipAt(q.x)) s = vec4(flux(q.x), q.x - xy.x, max(h, 0.) / vy, 1.);
  else {
    vec2 qu = q / uRes;
    s = texture(uSelf, qu);
    /* 岩の影になった筋は、落ちるうちに両側から少しずつ埋まる */
    s.r = mix(s.r, .5 * (texture(uSelf, qu + vec2(uPx.x * 2.5, 0.)).r + texture(uSelf, qu - vec2(uPx.x * 2.5, 0.)).r), .25);
    s.g += q.x - xy.x; s.b += uDT;
  }
  s.r *= 1. - kill;
  s.g = clamp(s.g, -400., 400.); s.b = min(s.b, 9.);
  return s;
}`
    }],
    frag: HEAD + `
uniform vec4 uWave[4];   // 滝つぼの波: x, y, 経った秒, 強さ
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float u = unit(), lip = lipAt(xy.x), pool = uGeo.y, h = xy.y - lip;
  vec2 rq = xy / u;
  float fl = flux(xy.x);
  /* 崖: 横に走る地層と、苔 */
  float strata = fbm2(vec2(rq.x * .0035, rq.y * .028) + 2.);
  float rough = fbm2(vec2(rq.x * .03, rq.y * .011) + 9.);
  vec3 c = mix(uPal[0], uPal[1], sat(.15 + 1.5 * strata * rough));
  c += uPal[1] * .5 * smoothstep(.02, .0, abs(fract(strata * 7.) - .5) - .44);
  float moss = smoothstep(.46, .7, fbm2(rq * .0075 + 3.) + .22 * rough);
  c = mix(c, uPal[2] * (.06 + .85 * rough * rough) + uPal[5] * .05 * rough, moss * .85);
  /* 斜めに差しこむ日の光 */
  float bq = dot(p, vec2(.82, -.57)) - .1 * uRes.x / uRes.y;
  float beam = smoothstep(.62, .05, abs(bq)) * (.25 + .75 * smoothstep(.3, .7, fbm2(vec2(bq * 5., uT * .04))));
  c *= .7 + 1.1 * beam;
  c += uPal[5] * beam * .012;
  if (h < 0.) {
    /* 縁より上: 木立の暗がり。縁のすぐ上は、落ちる前の水が光る */
    c = mix(uPal[0], uPal[2] * .2, fbm2(rq * .012 + 5.) * sat(1. + h / (uGeo.x * .9)));
    c += uPal[5] * .09 * beam * fbm2(rq * .02 + 1.);
    float sheet = smoothstep(-16. * u, -1., h) * fl;
    c = mix(c, mix(uPal[6], uPal[3], .5 + .5 * sn2(vec2(rq.x * .02, uT * .4))) * .8, sheet * .9);
    c += uPal[4] * smoothstep(-4. * u, 0., h) * fl * .5;
  }
  /* 落ちる水 */
  vec4 s = texture(u_w, uv);
  float tE = uT - s.b, xo = (xy.x + s.g) / u;
  float st1 = n2(vec2(xo * .38, tE * 5.5)), st2 = n2(vec2(xo * .1, tE * 2.2) + 7.), st3 = n2(vec2(xo * .028, tE * .7) + 3.);
  /* 岩のわきで筋が押し縮められたところは、細かい筋をならす（縞が出るのを防ぐ） */
  vec2 ex = vec2(1.5 / float(textureSize(u_w, 0).x), 0.);
  float sq = 1. / (1. + 3. * abs(texture(u_w, uv + ex).g - texture(u_w, uv - ex).g) / (3. * ex.x * uRes.x));
  st1 = mix(.45, st1, sq); st2 = mix(.5, st2, sq);
  float k = smoothstep(0., (pool - uGeo.x) * .55, h);
  float body = s.r * (.3 + .9 * st3);
  float a = body * (mix(.7, .14, k) + mix(.3, 2.6, k) * st1 * st2 + .45 * k * st1 * st1 * st3);
  a *= smoothstep(-2., 5. * u, h);
  /* 薄いところは青緑に透け、厚い筋だけが白い */
  vec3 wc = mix(uPal[6] * 1.3, uPal[3], sat(a * 1.7));
  wc = mix(wc, uPal[4], smoothstep(.4, 1.05, a));
  wc = mix(wc, uPal[5], beam * .45 * sat(a));
  c = mix(c, wc * (.55 + .4 * sat(a)), sat(a * 1.7));
  c += uPal[4] * pow(sat(a - .8), 2.) * .6;
  /* 岩 */
  for (int i = 0; i < 4; i++) {
    vec4 rk = uRock[i];
    if (rk.z < 1.) continue;
    vec2 d = xy - rk.xy;
    float r = length(d);
    vec2 n = d / max(r, 1e-3);
    float rr = rk.z * (1. + .15 * sn2(n * .9 + rk.w) + .05 * sn2(n * 2.3 + rk.w));
    float inside = smoothstep(rr + 1.2, rr - 1.2, r);
    /* 角ばった面をつけ、左上からの光で照らす */
    float fc = voro(d / rk.z * 1.7 + rk.w).z;
    float lit = sat(.5 - dot(n, vec2(.5, .86)) * .6) * (.35 + .65 * r / rr) * (.55 + .9 * fc);
    vec3 rc = mix(uPal[0], uPal[1] * 1.5, sat(.12 + 1.3 * lit));
    rc = mix(rc, uPal[2] * (.3 + .5 * fc), smoothstep(-.1, .6, -n.y) * smoothstep(.45, .95, r / rr) * .75);
    rc += uPal[5] * .2 * beam * lit + uPal[3] * .25 * pow(lit, 3.);
    c = mix(c, rc, inside);
    /* 岩の肩で水が白く砕ける */
    float up = texture(u_w, (rk.xy - vec2(0., rk.z * 1.35)) / uRes).r;
    c += uPal[4] * exp(-abs(r - rr) / (3.5 * u)) * smoothstep(.25, -.5, n.y) * up * 1.1;
    c += uPal[4] * exp(-max(r - rr, 0.) / (16. * u)) * smoothstep(.1, -.8, n.y) * up * .22 * (1. - inside);
  }
  /* 滝つぼ */
  float wv = 0., ring = 0.;
  for (int i = 0; i < 4; i++) {
    vec4 w = uWave[i];
    if (w.w <= 0.) continue;
    float rad = w.z * 230. * u, dx = abs(xy.x - w.x) - rad;
    wv += w.w * exp(-w.z * 1.1) * cos(dx / (11. * u)) * exp(-dx * dx / (2600. * u * u));
    float dr = length((xy - w.xy) * vec2(1., 3.2)) - rad;
    ring += w.w * exp(-w.z * 1.3) * exp(-dr * dr / (60. * u * u));
  }
  float sy = pool + wv * 9. * u + (2.2 * sin(rq.x * .021 + uT * 1.6) + 1.4 * sin(rq.x * .047 - uT * 2.3)) * u;
  float land = texture(u_w, vec2(uv.x, (pool - 8. * u) / uRes.y)).r;
  float landW = .3 * land + .2 * (flux(xy.x - 28. * u) + flux(xy.x + 28. * u)) + .15 * (flux(xy.x - 70. * u) + flux(xy.x + 70. * u));
  if (xy.y > sy) {
    float dp = (xy.y - sy) / max(uRes.y - pool, 1.);
    float py = (xy.y - sy) / u / (.3 + dp * 1.8);
    vec3 w = mix(uPal[6] * .75 + uPal[3] * .04, uPal[0], sat(dp * 1.2));
    /* 滝の映りこみと、手前へ広がるさざ波 */
    vec2 ruv = vec2(xy.x + 18. * u * sn2(vec2(rq.x * .012, py * .09 - uT * .7)), pool - (xy.y - sy) * 1.7) / uRes;
    w += uPal[3] * texture(u_w, ruv).r * .22 * (1. - dp);
    w += uPal[3] * pow(n2(vec2(rq.x * .011 + sn2(vec2(py * .05, uT * .2)), py * .17 - uT * 1.1)), 4.) * (1. - dp) * .55;
    /* 泡: 落ち口で白く沸き、ちぎれながら手前へ流れる */
    float tb = fbm2(vec2(rq.x * .022 + sn2(vec2(py * .03, uT * .15)), py * .07 - uT * .5));
    float fd = landW * 1.6 * exp(-dp * 2.3) * (.35 + 1.15 * tb);
    float tb2 = fbm2(vec2(rq.x * .06 - tb * 2., py * .2 - uT * .8) + 4.);
    float lace = smoothstep(.2, .02, voro(vec2(rq.x * .024, py * .11 - uT * .45) + 2.2 * vec2(tb, tb2)).y);
    float solid = smoothstep(.32, .68, fd * (.55 + .9 * tb2));
    float foam = solid * (.7 + .3 * tb2) + lace * smoothstep(.1, .34, fd) * (1. - solid) * .45;
    foam = max(foam, sat(landW * 2.5) * exp(-(xy.y - sy) / (9. * u * (1. + 2. * landW))));
    w += uPal[3] * pow(.5 + .5 * sin(py * .5 - uT * 2.1 + 3. * sn2(vec2(rq.x * .008, py * .03))), 6.) * (1. - dp) * .2 * (.3 + landW);
    w = mix(w, mix(uPal[3], uPal[4], .75) * (.62 + .25 * beam + .2 * tb), sat(foam) * .95);
    w += mix(uPal[3], uPal[4], .5) * ring * .7;
    c = w;
  }
  /* 水けむり */
  float m = fbm3(vec3(rq.x * .005, rq.y * .0065 + uT * .2, uT * .07));
  m = smoothstep(.2, .75, m) * exp(-abs(xy.y - pool + 40. * u) / (190. * u)) * (.15 + landW * 1.3) * uK[1] * 2.3;
  c = mix(c, mix(uPal[3], uPal[4], .5) * (.3 + .35 * beam) + uPal[5] * beam * .55, sat(m * .75));
  /* 指の下 */
  c += uPal[4] * exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / (9000. * u * u)) * uPtr.w * .05;
  return vec4(c, 1.);
}`,
    make: function (S) {
      var W = S.W, H = S.H, g = S.g, unit = Math.min(W, H) / 720;
      var lipY = H * 0.12, poolY = H * 0.8, G = H * 0.75, V0 = H * 0.14;
      var geo = new Float32Array([lipY, poolY, G, V0]);
      var FN = 128, fx = new Uint8Array(FN), ff = new Float32Array(FN);
      var rocks = [], rockU = new Float32Array(16), order = 0;
      var waves = [], waveU = new Float32Array(16);
      var surges = [], nextSurge = 3;
      /* しぶき */
      var N = 700, px = new Float32Array(N), py = new Float32Array(N), vx = new Float32Array(N), vy = new Float32Array(N),
        life = new Float32Array(N), sz = new Float32Array(N), head = 0, acc = 0;
      function spray(x, y, ax, ay, s) {
        var i = head; head = (head + 1) % N;
        px[i] = x; py[i] = y; vx[i] = ax; vy[i] = ay; life[i] = S.rand(0.5, 1.1); sz[i] = s;
      }
      function rock(x, y) {
        var r = { x: x, y: y, R: S.rand(46, 62) * unit, grow: 0, seed: S.rand(0, 40), n: order++, id: null };
        if (rocks.length < 4) rocks.push(r);
        else { var o = 0; for (var i = 1; i < 4; i++) if (rocks[i].n < rocks[o].n) o = i; rocks[o] = r; }
        return r;
      }
      function fluxAt(x) { return ff[Math.max(0, Math.min(FN - 1, Math.round(x / W * (FN - 1))))]; }
      function setFlux(t) {
        for (var i = 0; i < FN; i++) {
          var u = i / (FN - 1), x = u * W / unit / 720;
          var f = 0.5 + 0.3 * Math.sin(x * 5.2 - t * 0.05) + 0.22 * Math.sin(x * 11.7 + t * 0.08 + 1.7) + 0.13 * Math.sin(x * 27 - t * 0.13 + 4);
          for (var k = 0; k < surges.length; k++) { var d = (u - surges[k].u) / surges[k].w; f += surges[k].a * Math.exp(-d * d) * Math.sin(Math.min(1, surges[k].t / surges[k].len) * Math.PI); }
          f = (f - 0.2) * (0.75 + S.k.flow * 1.5);
          ff[i] = Math.max(0, Math.min(1, f)) * Math.min(1, u * 30, (1 - u) * 30);
          fx[i] = ff[i] * 255;
        }
        S.tex('flux', FN, 1, fx, { fmt: 'r8' });
      }
      setFlux(0);
      /* 開いたときから、水の多いところに岩が 2 つある */
      (function () {
        var a = 0.3, b = 0.7, u;
        for (u = 0.12; u < 0.5; u += 0.02) if (fluxAt(u * W) > fluxAt(a * W) + 0.05) a = u;
        for (u = 0.55; u < 0.88; u += 0.02) if (fluxAt(u * W) > fluxAt(b * W) + 0.05) b = u;
        rock(a * W, lipY + (poolY - lipY) * 0.4).grow = 1;
        rock(b * W, lipY + (poolY - lipY) * 0.6).grow = 1;
      })();
      return {
        frame: function (dt) {
          var i, k, r;
          nextSurge -= dt;
          if (nextSurge < 0) { nextSurge = S.rand(4, 8); surges.push({ u: Math.random(), w: S.rand(0.03, 0.08), a: S.rand(0.4, 0.8), t: 0, len: S.rand(5, 9) }); }
          for (i = surges.length - 1; i >= 0; i--) { surges[i].t += dt; if (surges[i].t > surges[i].len) surges.splice(i, 1); }
          setFlux(S.t);
          rockU.fill(0);
          for (i = 0; i < rocks.length; i++) {
            r = rocks[i]; r.grow = Math.min(1, r.grow + dt * 7);
            rockU[i * 4] = r.x; rockU[i * 4 + 1] = r.y; rockU[i * 4 + 2] = r.R * r.grow; rockU[i * 4 + 3] = r.seed;
          }
          waveU.fill(0);
          for (i = waves.length - 1; i >= 0; i--) {
            var w = waves[i]; w.t += dt;
            if (w.t > 4) { waves.splice(i, 1); continue; }
            if (i < 4) waveU.set([w.x, w.y, w.t, w.a], i * 4);
          }
          /* 滝つぼと岩の肩でしぶきが上がる */
          acc += dt * (120 + 260 * S.k.flow) * Math.min(1.6, W / 900);
          while (acc > 1) {
            acc -= 1;
            var x = Math.random() * W, f = fluxAt(x), hit = null;
            if (Math.random() > f) continue;
            for (k = 0; k < rocks.length; k++) if (Math.abs(x - rocks[k].x) < rocks[k].R * 0.9 && rocks[k].y < poolY) hit = rocks[k];
            if (hit) {
              var dx = (x - hit.x) / hit.R;
              spray(x, hit.y - hit.R * Math.sqrt(Math.max(0, 1 - dx * dx)), dx * 190 * unit + S.rand(-40, 40) * unit, -S.rand(40, 190) * unit, S.rand(1, 2.2));
            } else spray(x, poolY + S.rand(-4, 6) * unit, S.rand(-90, 90) * unit, -S.rand(60, 300) * unit * (0.5 + f), S.rand(1, 2.6));
          }
          var wh = S.pal[4], aq = S.mix(3, 4, 0.5);
          for (i = 0; i < N; i++) {
            if (life[i] <= 0) continue;
            life[i] -= dt; vy[i] += 620 * unit * dt;
            px[i] += vx[i] * dt; py[i] += vy[i] * dt;
            if (py[i] > poolY + 10 * unit && vy[i] > 0) { life[i] = 0; continue; }
            var a = Math.min(1, life[i] * 2.2);
            g.line(px[i], py[i], px[i] - vx[i] * 0.022, py[i] - vy[i] * 0.022, sz[i] * unit * 1.5, sz[i] > 1.8 ? wh : aq, a * 0.55, 0.6);
          }
          for (i = 0; i < rocks.length; i++) if (rocks[i].id !== null) g.dot(rocks[i].x, rocks[i].y, rocks[i].R * 2.2, S.pal[5], 0.07);
        },
        uniforms: function () { return { uGeo: geo, uRock: rockU, uWave: waveU }; },
        down: function (p) {
          var i, r;
          if (p.y > poolY) {
            waves.unshift({ x: p.x, y: p.y, t: 0, a: 1 }); if (waves.length > 4) waves.pop();
            for (i = 0; i < 46; i++) { var an = S.rand(-2.9, -0.24); spray(p.x + S.rand(-14, 14) * unit, p.y, Math.cos(an) * S.rand(60, 260) * unit, Math.sin(an) * S.rand(120, 380) * unit, S.rand(1.2, 2.8)); }
            return;
          }
          var y = Math.max(lipY + 30 * unit, p.y), hit = null;
          for (i = 0; i < rocks.length; i++) if (Math.hypot(p.x - rocks[i].x, y - rocks[i].y) < rocks[i].R * 1.3 && rocks[i].id === null) hit = rocks[i];
          r = hit || rock(p.x, y);
          r.id = p.id; r.n = order++; r.ox = r.x - p.x; r.oy = r.y - y;
          for (i = 0; i < 30; i++) { var b = S.rand(-3.14, 0); spray(r.x + Math.cos(b) * r.R, r.y + Math.sin(b) * r.R, Math.cos(b) * S.rand(40, 200) * unit, Math.sin(b) * S.rand(60, 240) * unit, S.rand(1, 2.4)); }
        },
        drag: function (p) {
          if (p.y > poolY && Math.random() < 0.3) spray(p.x, p.y, S.rand(-60, 60) * unit, -S.rand(60, 200) * unit, 1.6);
          for (var i = 0; i < rocks.length; i++) if (rocks[i].id === p.id) {
            rocks[i].x = p.x + rocks[i].ox;
            rocks[i].y = Math.max(lipY + 30 * unit, Math.min(poolY - rocks[i].R * 0.4, p.y + rocks[i].oy));
          }
        },
        up: function (p) { for (var i = 0; i < rocks.length; i++) if (rocks[i].id === p.id) rocks[i].id = null; },
        set: function (k) { if (k === 'clear') rocks.length = 0; }
      };
    }
  });
})();
