/* SOROBAN — ひとりでに数えるそろばん。玉の位置を JS で進めてテクスチャで渡し、瑠璃の玉と金の軸を シェーダー で描く */
PULSE.piece('soroban', {
  /*     0 地      1 黒漆     2 瑠璃の影  3 瑠璃     4 金の軸   5 金の光   6 白い照り */
  pal: ['#02030a', '#0a0d1f', '#0b1c7a', '#2f6bff', '#c69a3a', '#ffc64a', '#fff3d2'],
  look: { bloom: 0.85, thr: 0.74, grain: 0.035, vig: 0.36 },
  music: { mood: 'glass', touch: 'mallet' },
  tex: ['b'],
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.4 },
    { k: 'clear', label: 'CLEAR', act: true }
  ],
  frag: `
uniform vec4 uL;   // 左端, 上端, 桁の幅, 玉の高さ
uniform vec4 uM;   // 桁の数, 段の数, 枠の高さ, 段のすきま
uniform float uSide;
float boxD(vec2 q, vec2 b) { vec2 d = abs(q) - b; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
/* 玉の形（そろばん玉を横から見たひし形）。内側が負 */
float beadD(vec2 q, float w, float h) {
  float hole = w * .15, hx = w * .5 - hole, hy = h * .5; vec2 a = abs(q);
  return max(a.y - hy, ((a.x - hole) * hy + a.y * hx - hx * hy) / length(vec2(hx, hy)));
}
vec4 bead(vec2 q, float w, float h, float act, float glow, float hot, float seed) {
  float m = smoothstep(.8, -.8, beadD(q, w, h));
  if (m <= 0.) return vec4(0.);
  float hole = w * .15, hx = w * .5 - hole, hy = h * .5, L = length(vec2(hx, hy));
  float rho = hole + hx * (1. - abs(q.y) / hy);
  float sp = clamp(q.x / rho, -1., 1.), cp = sqrt(1. - sp * sp);
  vec3 n = vec3(sp * hy / L, sign(q.y) * hx / L, cp * hy / L);
  vec3 l = normalize(vec3(-.3 + .25 * sin(uT * .13), -.7, .6));
  float df = max(dot(n, l), 0.);
  float sc = pow(max(dot(n, normalize(l + vec3(0., 0., 1.))), 0.), 42.);
  /* 瑠璃の石目と、金の粒 */
  vec2 tq = q * (3. / w) + seed * vec2(17.3, 9.1);
  float v = fbm2(tq * 2.4), fl = pow(n2(tq * 12.), 16.) * 4.;
  vec3 alb = mix(uPal[2], uPal[3], sat(v * 1.6 - .42 + .3 * act)) * (.5 + .8 * act);
  vec3 c = alb * (.09 + 1.25 * df + .1 * cp);
  c += uPal[3] * .1 * (1. - cp) * step(0., q.y) * (.3 + act);
  c += uPal[5] * fl * (.15 + df) * (.4 + act);
  c += uPal[6] * sc * (.35 + 1.1 * act);
  c += uPal[6] * exp(-q.y * q.y * .7) * .1 * (.25 + act) * cp;
  /* 動いたばかりの玉は金色に灯る */
  float g = max(glow * .75, hot);
  vec3 gc = uPal[5] * (.2 + 1.5 * df + .5 * pow(1. - cp, 1.5)) + uPal[6] * sc * 1.4;
  c = mix(c, gc * (.45 + .75 * act), smoothstep(.48, .66, g));
  c += uPal[5] * sat(g * 2.) * (.5 * pow(1. - cp, 1.5) + .3 * exp(-q.y * q.y * .5)) * (.35 + .65 * act);
  return vec4(c, m);
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float s = uL.z, hb = uL.w, n = uM.x, FH = uM.z, pitch = uM.z + uM.w;
  float r = clamp(floor((xy.y - uL.y + uM.w * .5) / pitch), 0., uM.y - 1.);
  vec2 q = vec2(xy.x - uL.x, xy.y - uL.y - r * pitch);
  float fb = hb * .5, pad = hb * .3, tb = hb * .42, wIn = n * s;
  float barTop = fb + pad + 2. * hb, barBot = barTop + tb;
  vec2 mid = vec2(wIn * .5, FH * .5);
  float dOut = boxD(q - mid, vec2(wIn * .5 + uSide, FH * .5) - 4.) - 4.;
  float dIn = boxD(q - mid, vec2(wIn * .5 + uSide - min(uSide, fb), FH * .5 - fb));

  /* 枠の外の地 */
  vec3 c = uPal[0] + uPal[1] * .25 * fbm2(p * 2. + 1.);
  c *= .45 + .55 * smoothstep(0., hb * .9, dOut);
  if (dOut < 1.) {
    /* 黒漆の枠。上の縁に照りが乗り、内側に金の線が 1 本入る */
    float e = -dOut / fb;
    vec3 fc = uPal[1] * (.9 + 2.2 * smoothstep(.6, .0, e) * smoothstep(-.5, .5, -q.y + FH * .5 + (xy.x - uRes.x * .5) * .0) + .6 * fbm2(vec2(xy.x * .012, xy.y * .5)));
    fc += uPal[3] * .1 * smoothstep(.3, 0., e);
    fc += uPal[4] * smoothstep(1.8, .5, abs(dIn - fb * .3)) * .8;
    c = mix(c, fc, smoothstep(1., -1., dOut));
  }
  if (dIn < 0.) {
    float cf = clamp(floor(q.x / s), 0., n - 1.), dx = q.x - (cf + .5) * s;
    ivec2 ti = ivec2(int(cf), int(r) * 2);
    vec4 ta = texelFetch(u_b, ti, 0), tx = texelFetch(u_b, ti + ivec2(0, 1), 0);
    float glow = tx.g, hot = tx.b;
    /* 奥の板 */
    vec3 bc = uPal[1] * (.32 + .5 * smoothstep(0., FH, q.y)) + uPal[2] * .05;
    bc += uPal[5] * .05 * glow * exp(-dx * dx / (s * s * .2));
    bc *= .55 + .45 * smoothstep(0., hb * .8, -dIn);
    /* 軸 */
    float rr = s * .05, nx = dx / rr;
    vec3 rc = uPal[4] * (.16 + 1.05 * exp(-(nx + .4) * (nx + .4) * 2.6)) * (1. + 1.6 * glow) + uPal[5] * glow * .25;
    bc = mix(bc, rc, smoothstep(rr + .7, rr - .7, abs(dx)));
    /* 玉の影（右下へ落ちる） */
    vec2 qs = q - vec2(s * .12, hb * .3);
    float cs = clamp(floor(qs.x / s), 0., n - 1.), dxs = qs.x - (cs + .5) * s;
    ivec2 tj = ivec2(int(cs), int(r) * 2);
    vec4 sa = texelFetch(u_b, tj, 0); float sh0 = texelFetch(u_b, tj + ivec2(0, 1), 0).r, shd = 0.;
    float bw = s * .88, bh = hb * .97;
    for (int k = 0; k < 5; k++) {
      float a = k == 0 ? sh0 : sa[k - 1];
      float yc = k == 0 ? fb + pad + hb * .5 + a * hb : barBot + hb * (float(k) - .5) + (1. - a) * hb;
      shd = max(shd, smoothstep(4., -4., beadD(vec2(dxs, qs.y - yc), bw, bh)));
    }
    bc *= 1. - .62 * shd;
    /* 梁と定位点 */
    if (q.y > barTop - 1. && q.y < barBot + 1.) {
      float by = (q.y - barTop) / tb;
      vec3 mc = uPal[1] * (1.1 + 1.6 * smoothstep(.5, 0., by)) + uPal[4] * (smoothstep(.2, .0, by) * .55 + .05);
      mc += uPal[5] * glow * .16 * exp(-dx * dx / (s * s * .1));
      float dot3 = mod(n - 1. - cf, 3.) < .5 ? smoothstep(tb * .2 + .7, tb * .2 - .7, length(vec2(dx, q.y - barTop - tb * .5))) : 0.;
      mc = mix(mc, uPal[6] * (.8 + glow), dot3);
      bc = mix(bc, mc * (1. - .3 * shd), smoothstep(-1., .5, q.y - barTop) * smoothstep(1., -.5, q.y - barBot));
    }
    /* 玉 */
    for (int k = 0; k < 5; k++) {
      float a = k == 0 ? tx.r : ta[k - 1];
      float yc = k == 0 ? fb + pad + hb * .5 + a * hb : barBot + hb * (float(k) - .5) + (1. - a) * hb;
      if (abs(q.y - yc) > hb) continue;
      vec4 b = bead(vec2(dx, q.y - yc), bw, bh, a, glow, hot, cf * 7.1 + r * 31.7 + float(k) * 3.3);
      bc = mix(bc, b.rgb, b.a);
    }
    c = mix(c, bc, smoothstep(.8, -.8, dIn));
  }
  /* ゆっくり動く明かりと、指の灯り */
  vec2 lp = vec2(.7 * sin(uT * .06), .45 * cos(uT * .047)) * uRes / min(uRes.x, uRes.y);
  vec2 dp = xy - uPtr.xy;
  c *= .5 + .75 * exp(-dot(p - lp, p - lp) * .45) + .8 * uPtr.w * exp(-dot(dp, dp) / 26000.);
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, pal = S.pal;
    /* 段と桁の割りふり。玉の高さから桁の幅を決めて、どの向きでも画面を埋める */
    var s0 = Math.max(40, Math.min(80, W / 17));
    var R = Math.max(2, Math.round(H / (s0 * 0.5 * 9.6)));
    var hb = H / (R * 9.02 + (R - 1) * 0.55 + 0.7), s = hb * 2;
    var n = Math.max(5, Math.floor((W - hb * 0.9) / s)), gap = hb * 0.55, FH = hb * 9.02;
    var x0 = (W - n * s) / 2, y0 = (H - R * FH - (R - 1) * gap) / 2, side = Math.min(x0 - 2, hb * 0.75);
    var barMid = hb * (0.5 + 0.3 + 2 + 0.21);

    var OPS = ['add', 'fib', 'count', 'double', 'tri', 'add'];
    var STEP = { count: 0.55, add: 0.95, double: 1.7, tri: 0.85, fib: 1.5 };
    var ADDS = [7, 37, 123, 999, 4321], CARRY = 0.05;
    var rows = [], now = 0, pingT = 0;
    var f = new Float32Array(R * n * 5), gl = new Float32Array(R * n), hot = new Float32Array(R * n);
    var u8 = new Uint8Array(n * R * 2 * 4);

    function randomize(A) { for (var i = 0; i < n; i++) A[i] = (Math.random() * 10) | 0; }
    function isZero(A) { for (var i = 0; i < n; i++) if (A[i]) return false; return true; }
    function addSmall(A, pos, v) { for (var i = pos; v && i < n; i++) { var t = A[i] + v; A[i] = t % 10; v = (t / 10) | 0; } }
    function addInto(A, B) { var c = 0; for (var i = 0; i < n; i++) { var t = A[i] + B[i] + c; A[i] = t % 10; c = t >= 10 ? 1 : 0; } }
    for (var r = 0; r < R; r++) {
      var row = { op: OPS[r % OPS.length], k: ADDS[(Math.random() * ADDS.length) | 0], tri: 1 + ((Math.random() * 40) | 0),
        val: new Int8Array(n), a: new Int8Array(n), tgt: new Int8Array(n), cur: new Int8Array(n), due: new Float32Array(n), touch: new Uint8Array(n),
        t: Math.random() * 0.8, life: 25 + Math.random() * 25 };
      randomize(row.val); randomize(row.a);
      row.tgt.set(row.val); row.cur.set(row.val); row.due.fill(-1);
      rows.push(row);
      for (var c = 0; c < n; c++) {
        var d = row.cur[n - 1 - c], b = (r * n + c) * 5;
        f[b] = d >= 5 ? 1 : 0;
        for (var k = 0; k < 4; k++) f[b + 1 + k] = k < d % 5 ? 1 : 0;
      }
    }
    /* 新しい値を、下の桁から順に時間差で見せる（繰り上がりが左へ走る） */
    function show(row, from, touched, step) {
      for (var i = from; i < n; i++) {
        if (row.val[i] === row.tgt[i]) continue;
        row.tgt[i] = row.val[i];
        var t = now + (i - from) * (step || CARRY);
        row.due[i] = row.due[i] >= 0 ? Math.min(row.due[i], t) : t;
        if (touched) row.touch[i] = 1;
      }
    }
    function advance(row) {
      if (row.op === 'count') addSmall(row.val, 0, 1);
      else if (row.op === 'add') addSmall(row.val, 0, row.k);
      else if (row.op === 'tri') { addSmall(row.val, 0, row.tri); row.tri = row.tri > 9000 ? 1 : row.tri + 1; }
      else if (row.op === 'double') { if (isZero(row.val)) row.val[0] = 1; else addInto(row.val, row.val); }
      else {
        var t = new Int8Array(row.val);
        addInto(row.val, row.a); row.a = t;
        if (isZero(row.val) && isZero(row.a)) row.val[0] = 1;
      }
      show(row, 0, false);
    }

    /* 金の火の粉 */
    var SN = 180, sx = new Float32Array(SN), sy = new Float32Array(SN), svx = new Float32Array(SN), svy = new Float32Array(SN), sl = new Float32Array(SN), si = 0;
    function spark(x, y, m, pw) {
      for (var j = 0; j < m; j++) {
        si = (si + 1) % SN;
        var a = Math.random() * 6.283, v = (20 + Math.random() * 70) * pw;
        sx[si] = x + (Math.random() - 0.5) * s * 0.6; sy[si] = y; svx[si] = Math.cos(a) * v; svy[si] = Math.sin(a) * v - 30 * pw; sl[si] = 0.5 + Math.random() * 0.7;
      }
    }
    function rodX(c) { return x0 + (c + 0.5) * s; }
    function beamY(r) { return y0 + r * (FH + gap) + barMid; }

    function hit(x, y) {
      var r = Math.max(0, Math.min(R - 1, Math.floor((y - y0 + gap / 2) / (FH + gap))));
      var c = Math.max(0, Math.min(n - 1, Math.floor((x - x0) / s)));
      return { r: r, c: c, v: y < beamY(r) ? 5 : 1 };
    }
    function poke(h, big) {
      var row = rows[h.r], i = n - 1 - h.c, gi = h.r * n + h.c;
      addSmall(row.val, i, h.v);
      show(row, i, true);
      hot[gi] = 1;
      /* 押した桁はすぐ動かす */
      if (row.due[i] >= 0) { row.due[i] = -1; row.cur[i] = row.tgt[i]; gl[gi] = 1; row.touch[i] = 0; }
      spark(rodX(h.c), beamY(h.r), big ? 12 : 5, big ? 1 : 0.6);
    }
    var holds = [];
    function held(id) { for (var q = 0; q < holds.length; q++) if (holds[q].id === id) return holds[q]; return null; }

    return {
      frame: function (dt) {
        var speed = 0.25 + S.k.speed * 2.4, r, i, k, q;
        now += dt; pingT += dt;
        for (q = 0; q < holds.length; q++) {
          holds[q].t += dt;
          if (holds[q].t > 0.32) { holds[q].t = 0; poke(holds[q].h, false); }
        }
        var e = 1 - Math.exp(-dt * 11);
        for (r = 0; r < R; r++) {
          var row = rows[r];
          row.t += dt * speed;
          if (row.t >= STEP[row.op]) { row.t -= STEP[row.op]; advance(row); }
          row.life -= dt;
          if (row.life <= 0) {
            /* しばらくごとに数え方を替える。値はそのまま続ける */
            var o = row.op;
            while (o === row.op) o = OPS[(Math.random() * OPS.length) | 0];
            row.op = o; row.life = 25 + Math.random() * 25; row.k = ADDS[(Math.random() * ADDS.length) | 0];
            row.a.set(row.val); addSmall(row.a, 0, 1);
          }
          for (i = 0; i < n; i++) {
            var c = n - 1 - i, gi = r * n + c;
            if (row.due[i] >= 0 && now >= row.due[i]) {
              row.due[i] = -1; row.cur[i] = row.tgt[i]; gl[gi] = 1;
              if (row.touch[i]) { hot[gi] = 1; row.touch[i] = 0; spark(rodX(c), beamY(r), 3, 0.5); }
              else if (i >= 3) {
                spark(rodX(c), beamY(r), 1, 0.35);
                if (pingT > 2.8 && i >= 5) { pingT = 0; S.ping(rodX(c), beamY(r), 0.25); }
              }
            }
            var d = row.cur[i], b = gi * 5, o4 = (r * 2 * n + c) * 4, o5 = ((r * 2 + 1) * n + c) * 4;
            f[b] += ((d >= 5 ? 1 : 0) - f[b]) * e;
            for (k = 0; k < 4; k++) { f[b + 1 + k] += ((k < d % 5 ? 1 : 0) - f[b + 1 + k]) * e; u8[o4 + k] = f[b + 1 + k] * 255; }
            gl[gi] = Math.max(0, gl[gi] - dt * 1.3); hot[gi] = Math.max(0, hot[gi] - dt * 0.5);
            u8[o5] = f[b] * 255; u8[o5 + 1] = gl[gi] * 255; u8[o5 + 2] = hot[gi] * 255; u8[o5 + 3] = 255;
            var lv = Math.max(gl[gi] * 0.6, hot[gi]);
            if (lv > 0.04) g.dot(rodX(c), beamY(r), s * 1.5, pal[5], lv * 0.14);
          }
        }
        S.tex('b', n, R * 2, u8, { fmt: 'rgba8', linear: false });
        for (i = 0; i < SN; i++) {
          if (sl[i] <= 0) continue;
          sl[i] -= dt; svy[i] += 70 * dt; svx[i] *= 1 - dt * 1.5;
          sx[i] += svx[i] * dt; sy[i] += svy[i] * dt;
          g.dot(sx[i], sy[i], 1.4 + 2.2 * sl[i], pal[5], Math.min(1, sl[i] * 1.6), 0.5);
        }
      },
      uniforms: function () { return { uL: [x0, y0, s, hb], uM: [n, R, FH, gap], uSide: side }; },
      down: function (p) { var h = hit(p.x, p.y); holds.push({ id: p.id, h: h, t: -0.15 }); poke(h, true); },
      drag: function (p) {
        var hd = held(p.id), h = hit(p.x, p.y);
        if (!hd || (hd.h.r === h.r && hd.h.c === h.c)) return;
        hd.h = h; hd.t = 0; poke(h, false);
      },
      up: function (p) { var hd = held(p.id); if (hd) holds.splice(holds.indexOf(hd), 1); },
      set: function (k) {
        if (k !== 'clear') return;
        /* ご破算: 左の桁から順に玉が払われる */
        for (var r = 0; r < R; r++) {
          var row = rows[r];
          row.val.fill(0); row.a.fill(0); row.tri = 1; row.t = -1.2;
          for (var i = 0; i < n; i++) if (row.tgt[i] !== 0) { row.tgt[i] = 0; row.due[i] = now + (n - 1 - i) * 0.03; row.touch[i] = 1; }
        }
      }
    };
  }
});
