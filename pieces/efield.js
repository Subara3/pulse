/* EFIELD — 電気力線。線は 1 画素ずつ式から直接描き（流れ関数の等高線）、線の上を光の粒が＋から−へ流れる */
PULSE.piece('efield', {
  pal: ['#04030b', '#140b2c', '#7a52ff', '#ffd23e', '#ff9ad2', '#fbf4ff'],
  look: { bloom: 0.95, thr: 0.6, grain: 0.035, vig: 0.34, trail: 0.95 },
  music: { mood: 'night', touch: 'glass' },
  ctl: [
    { k: 'lines', label: 'LINES', v: 0.5 },
    { k: 'flow', label: 'FLOW', v: 0.45 },
    { k: 'count', label: 'COUNT', v: 0.5 },
    { k: 'look', opts: ['FLUX', 'MESH'] }
  ],
  frag: `
uniform vec4 uC[12];   // 電荷: x, y（CSS px）, 符号, 現れ具合 0..1
uniform float uNC, uLines, uPhase, uFlowT, uR2, uUnit;
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  int N = int(uNC + .5);
  float psi = 0., phi = 0.; vec2 E = vec2(0.);
  vec3 cg = vec3(0.);
  for (int i = 0; i < 12; i++) {
    if (i >= N) break;
    vec4 ch = uC[i];
    vec2 d = xy - ch.xy; float r2 = dot(d, d) + 3., r = sqrt(r2) / uUnit;
    psi += ch.z * atan(d.y, d.x);
    phi -= ch.z * .5 * log(r2 / uR2);
    E += ch.z * d / r2;
    /* 電荷そのもの: ＋は光る点、−は輪 */
    if (ch.z > 0.) cg += (uPal[3] * (2.6 * smoothstep(7.5, 5.5, r) + .5 * exp(-r * r / 700.)) + uPal[5] * 2. * smoothstep(4., 2., r)) * ch.w;
    else cg += (uPal[2] * (3. * smoothstep(2.4, .9, abs(r - 9.)) + .7 * exp(-r * r / 800.)) + uPal[5] * smoothstep(1.2, .3, abs(r - 9.))) * ch.w;
  }
  float el = length(E);
  float tc = tanh(phi * .85);
  vec3 col = tc > 0. ? mix(uPal[4], uPal[3], tc) : mix(uPal[4], uPal[2], -tc);
  /* 力線: 流れ関数 psi の等高線。1 つの電荷から uLines 本ずつ出る */
  float v = psi * uLines / TAU + uPhase, gl = el * uLines / TAU;
  float dpx = abs(fract(v + .5) - .5) / max(gl, 1e-5) / uUnit;
  float line = smoothstep(1.5, .35, dpx) + .3 * exp(-dpx * dpx / 26.);
  line *= smoothstep(.3, .07, gl * uUnit);
  /* 線ごとにずらした光の粒が、電位の下がるほうへ流れる */
  float id = mod(floor(v + .5), uLines);
  float bead = pow(.5 + .5 * sin(phi * 2.4 + uFlowT + h11(id + 2.) * TAU), 7.);
  vec3 c = col * line * (.3 + 1.7 * bead);
  /* 等電位線の網（奥の地模様） */
  float v2 = phi * 2.6, g2 = el * 2.6;
  float d2 = abs(fract(v2 + .5) - .5) / max(g2, 1e-5) / uUnit;
  c += col * smoothstep(1.3, .2, d2) * smoothstep(.3, .07, g2 * uUnit) * mix(.07, .4, uK[3]);
  /* 電位のもや */
  c += uPal[3] * .02 * sat(phi * .4) + uPal[4] * .02 * sat(phi * .4) + uPal[2] * .12 * sat(-phi * .4);
  c += cg;
  float t = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / (9000. * uUnit * uUnit)) * uPtr.w;
  c += uPal[5] * t * .06;
  return vec4(c, 0.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, MAXC = 12;
    var unit = Math.max(0.6, Math.min(1.3, Math.min(W, H) / 720));
    var ch = [], uC = new Float32Array(MAXC * 4), flashes = [];
    var flowT = 0, lastBirth = 0, sign = 1;
    function add(x, y, q) {
      var c = { x: x, y: y, vx: 0, vy: 0, q: q, age: 0, life: S.rand(34, 70), held: -1, w: 0, ph: S.rand(0, 6.28), mate: null };
      ch.push(c); return c;
    }
    function pairs() { return 1 + Math.round(S.k.count * 4); }
    /* 対で生まれる: 同じ点から＋と−が離れていくので、線はなめらかに現れる */
    function birth(x, y, sp, ang) {
      var a = add(x, y, 1), b = add(x, y, -1);
      a.vx = Math.cos(ang) * sp; a.vy = Math.sin(ang) * sp; b.vx = -a.vx; b.vy = -a.vy;
      a.x += Math.cos(ang) * 2; a.y += Math.sin(ang) * 2; b.x -= Math.cos(ang) * 2; b.y -= Math.sin(ang) * 2;
      flashes.push({ x: x, y: y, t: 0 });
      return [a, b];
    }
    (function () {
      var n = pairs() * 2;
      for (var i = 0; i < n; i++) {
        var a = i / n * 6.283 + S.rand(-0.3, 0.3), rr = S.rand(0.5, 0.82);
        var c = add(W / 2 + Math.cos(a) * W * 0.4 * rr, H / 2 + Math.sin(a) * H * 0.38 * rr, i % 2 ? -1 : 1);
        c.w = 1; c.age = S.rand(0, 25);
      }
    })();

    /* 線に沿って流れる火花 */
    var NS = W * H > 600000 ? 220 : 130;
    var sx = new Float32Array(NS), sy = new Float32Array(NS), sl = new Float32Array(NS);
    function respawn(i) {
      var pos = [], k;
      for (k = 0; k < ch.length; k++) if (ch[k].q > 0) pos.push(ch[k]);
      if (!pos.length) { sx[i] = S.rand(0, W); sy[i] = S.rand(0, H); }
      else { var c = pos[(Math.random() * pos.length) | 0], a = S.rand(0, 6.283); sx[i] = c.x + Math.cos(a) * 11 * unit; sy[i] = c.y + Math.sin(a) * 11 * unit; }
      sl[i] = S.rand(3, 9);
    }
    for (var i = 0; i < NS; i++) { sx[i] = S.rand(0, W); sy[i] = S.rand(0, H); sl[i] = S.rand(0, 8); }
    var col = [0, 0, 0];

    return {
      frame: function (dt) {
        var i, j, a, b, n = ch.length, t = S.t;
        flowT += dt * (0.5 + S.k.flow * 3.2);
        /* 電荷の動き: ゆっくり漂い、古くなった対は引き合って消える */
        for (i = 0; i < n; i++) {
          a = ch[i];
          a.age += dt; a.w = Math.min(1, a.w + dt * 2.5);
          if (a.held >= 0) continue;
          var ax = Math.cos(t * 0.13 + a.ph) * 9 + Math.cos(t * 0.31 + a.ph * 2.3) * 6;
          var ay = Math.sin(t * 0.11 + a.ph * 1.7) * 9 + Math.sin(t * 0.27 + a.ph * 3.1) * 6;
          var mg = 110 * unit;
          if (a.x < mg) ax += (mg - a.x) * 0.9; if (a.x > W - mg) ax -= (a.x - W + mg) * 0.9;
          if (a.y < mg) ay += (mg - a.y) * 0.9; if (a.y > H - mg) ay -= (a.y - H + mg) * 0.9;
          for (j = 0; j < n; j++) {
            if (j === i) continue;
            b = ch[j];
            var dx = b.x - a.x, dy = b.y - a.y, r = Math.hypot(dx, dy) || 1;
            if (a.mate === b && b.held < 0) { var f = 60 + 9000 / (r + 40); ax += dx / r * f; ay += dy / r * f; }
            else if (r < 290 * unit) { var rp = (290 * unit - r) * 0.45; ax -= dx / r * rp; ay -= dy / r * rp; }
          }
          a.vx += ax * dt; a.vy += ay * dt;
          var dm = Math.pow(0.45, dt); a.vx *= dm; a.vy *= dm;
          a.x += a.vx * dt; a.y += a.vy * dt;
        }
        /* 出会った＋と−は消える */
        for (i = n - 1; i > 0; i--) {
          a = ch[i]; if (!a || a.held >= 0) continue;
          for (j = i - 1; j >= 0; j--) {
            b = ch[j];
            if (b.held >= 0 || a.mate !== b) continue;
            if (Math.hypot(a.x - b.x, a.y - b.y) < 13 * unit) {
              flashes.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, t: 0 });
              S.ping((a.x + b.x) / 2, (a.y + b.y) / 2, 0.3);
              ch.splice(i, 1); ch.splice(j, 1); i--; break;
            }
          }
        }
        /* 数を保つ: 足りなければ空いた場所に対が生まれ、多ければ古い対から消えにいく */
        n = ch.length;
        var want = pairs() * 2;
        if (n < want && n <= MAXC - 2 && t - lastBirth > 2.2) {
          /* いちばん空いている場所を選ぶ */
          var bestX = W / 2, bestY = H / 2, bestD = -1;
          for (var tries = 0; tries < 14; tries++) {
            var bx = S.rand(0.16, 0.84) * W, by = S.rand(0.18, 0.82) * H, md2 = 1e9;
            for (j = 0; j < n; j++) md2 = Math.min(md2, Math.hypot(ch[j].x - bx, ch[j].y - by));
            if (md2 > bestD) { bestD = md2; bestX = bx; bestY = by; }
          }
          birth(bestX, bestY, 70 * unit, S.rand(0, 6.283)); lastBirth = t; S.ping(bestX, bestY, 0.2);
        } else if (n > want) {
          var oldest = null, seeking = 0;
          for (j = 0; j < n; j++) {
            if (ch[j].mate) seeking++;
            else if (ch[j].held < 0 && (!oldest || ch[j].age > oldest.age)) oldest = ch[j];
          }
          if (oldest && !seeking) oldest.age = oldest.life + 1;
        }
        /* 寿命が来た電荷は、いちばん近い逆の符号を相手に決めて、引き合う */
        for (i = 0; i < n; i++) {
          a = ch[i];
          if (a.mate && (a.held >= 0 || a.mate.held >= 0 || ch.indexOf(a.mate) < 0)) { if (a.mate.mate === a) a.mate.mate = null; a.mate = null; }
          if (a.age <= a.life || a.mate || a.held >= 0) continue;
          var mt = null, md = 1e9;
          for (j = 0; j < n; j++) {
            b = ch[j];
            if (b.q === a.q || b.mate || b.held >= 0) continue;
            var dd = Math.hypot(b.x - a.x, b.y - a.y);
            if (dd < md) { md = dd; mt = b; }
          }
          if (mt) { a.mate = mt; mt.mate = a; } else a.age = 0;
        }
        n = ch.length;
        uC.fill(0);
        for (i = 0; i < n && i < MAXC; i++) { a = ch[i]; uC[i * 4] = a.x; uC[i * 4 + 1] = a.y; uC[i * 4 + 2] = a.q; uC[i * 4 + 3] = a.w; }

        /* 火花 */
        var sp = (38 + 120 * S.k.flow) * unit, kill = 9 * unit;
        var pos = S.pal[3], neg = S.pal[2], mid = S.pal[5];
        for (i = 0; i < NS; i++) {
          var x = sx[i], y = sy[i], ex = 0, ey = 0, ph = 0, dead = false;
          for (j = 0; j < n; j++) {
            a = ch[j];
            var qx = x - a.x, qy = y - a.y, r2 = qx * qx + qy * qy + 3;
            ex += a.q * qx / r2; ey += a.q * qy / r2; ph -= a.q * Math.log(r2) * 0.5;
            if (a.q < 0 && r2 < kill * kill) dead = true;
          }
          sl[i] -= dt;
          if (dead || sl[i] < 0 || x < -40 || x > W + 40 || y < -40 || y > H + 40) { respawn(i); continue; }
          var el = Math.hypot(ex, ey) || 1e-6;
          var nx = x + ex / el * sp * dt, ny = y + ey / el * sp * dt;
          var w = 0.5 + 0.5 * Math.tanh(ph * 0.6), u = w < 0.5 ? neg : pos, m = Math.abs(w - 0.5) * 2;
          col[0] = mid[0] + (u[0] - mid[0]) * m; col[1] = mid[1] + (u[1] - mid[1]) * m; col[2] = mid[2] + (u[2] - mid[2]) * m;
          g.line(x, y, nx, ny, 1.5 * unit, col, 0.06);
          sx[i] = nx; sy[i] = ny;
        }
        /* 生まれた・消えたときの光と、つかんでいる電荷の光 */
        for (i = flashes.length - 1; i >= 0; i--) {
          var fl = flashes[i]; fl.t += dt;
          if (fl.t > 0.9) { flashes.splice(i, 1); continue; }
          g.dot(fl.x, fl.y, (20 + fl.t * 130) * unit, S.pal[5], 0.02 * (1 - fl.t / 0.9));
        }
        for (i = 0; i < n; i++) if (ch[i].held >= 0) g.dot(ch[i].x, ch[i].y, 42 * unit, ch[i].q > 0 ? pos : neg, 0.025);
      },
      uniforms: function () {
        var r0 = Math.min(W, H) * 0.2;
        return { uC: uC, uNC: Math.min(ch.length, MAXC), uLines: Math.round(8 + 16 * S.k.lines), uPhase: S.t * 0.018, uFlowT: flowT, uR2: r0 * r0, uUnit: unit };
      },
      /* 押す: 近くに電荷があればつかむ。なければ、そこで対が生まれて片方が指に残る */
      down: function (p) {
        var best = null, bd = 1e9, i;
        for (i = 0; i < ch.length; i++) {
          var d = Math.hypot(ch[i].x - p.x, ch[i].y - p.y);
          if (ch[i].held < 0 && d < bd) { bd = d; best = ch[i]; }
        }
        if (best && (bd < 46 * unit || ch.length > MAXC - 2)) { best.held = p.id; best.age = Math.min(best.age, best.life - 12); best.vx = best.vy = 0; return; }
        var pr = birth(p.x, p.y, 170 * unit, S.rand(0, 6.283));
        sign = -sign;
        var mine = sign > 0 ? pr[0] : pr[1];
        mine.held = p.id; mine.x = p.x; mine.y = p.y; mine.vx = mine.vy = 0;
      },
      drag: function (p) {
        for (var i = 0; i < ch.length; i++) if (ch[i].held === p.id) { ch[i].x = p.x; ch[i].y = p.y; }
        if (Math.random() < 0.5) g.dot(p.x, p.y, 16 * unit, S.pal[5], 0.03);
      },
      up: function (p) {
        for (var i = 0; i < ch.length; i++) if (ch[i].held === p.id) {
          ch[i].held = -1;
          ch[i].vx = Math.max(-160, Math.min(160, p.vx * 0.25)); ch[i].vy = Math.max(-160, Math.min(160, p.vy * 0.25));
        }
      }
    };
  }
});
