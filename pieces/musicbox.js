/* MUSIC BOX — オルゴールの筒と櫛。銀の筒と櫛の歯は シェーダー、突起と立ちのぼる音の粒は光の層 */
PULSE.piece('musicbox', {
  /*     0 地      1 箱の奥    2 鋼       3 銀       4 灯の橙   5 白い照り  6 青緑の映り */
  pal: ['#020506', '#08242a', '#55747e', '#d2e8ec', '#ff9d3a', '#fff0d0', '#1f9aa0'],
  look: { bloom: 0.9, thr: 0.72, grain: 0.04, vig: 0.4 },
  music: { mood: 'night', touch: 'bell' },
  tex: ['teeth'],
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.4 },
    { k: 'pins', label: 'PINS', v: 0.55 },
    { k: 'mode', opts: ['MIX', 'COUNT', 'SLANT'] }
  ],
  frag: `
uniform vec4 uG;   // 筒の中心の高さ, 半径, 列の間隔, 左端の列の x
uniform vec4 uQ;   // 列の数, 櫛の歯先の高さ, 回った角度
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float CY = uG.x, R = uG.y, PH = uG.z, C = uQ.x, YC = uQ.y;
  float cx = (xy.x - uG.w) / PH, ci = clamp(floor(cx + .5), 0., C - 1.), dx = xy.x - (uG.w + ci * PH);
  vec4 tt = texture(u_teeth, vec2((ci + .5) / C, .5));        // その列の歯: たわみ, 灯り, 指の突起
  float near = texture(u_teeth, vec2((cx + .5) / C, .5)).g;   // となりの列までならした灯り
  vec3 c = mix(uPal[0], uPal[1], .3 + .4 * fbm2(p * 1.5 + 2.));
  float sy = (xy.y - CY) / R;
  if (abs(sy) < 1.) {
    /* 筒: 横向きの円柱。上からの明かりと、下の櫛の灯りが映りこむ */
    float f = asin(sy), cf = sqrt(1. - sy * sy), u = uQ.z - f;
    vec3 m = uPal[1] * (.1 + .4 * cf);
    m += uPal[2] * exp(-(f + .55) * (f + .55) * 5.) * .6;
    m += uPal[3] * (exp(-(f + .8) * (f + .8) * 160.) * 1.2 + exp(-(f + 1.02) * (f + 1.02) * 500.) * .45);
    m += uPal[6] * (exp(-(f - .1) * (f - .1) * 9.) * .1 + exp(-(f + 1.25) * (f + 1.25) * 30.) * .25);
    /* 櫛の歯が筒の下のほうに映る。灯った歯は橙のすじになる */
    float stripe = smoothstep(PH * .4, PH * .28, abs(dx)) * exp(-(f - .47) * (f - .47) * 40.);
    m += (uPal[2] * .22 + uPal[4] * tt.g * .9) * stripe;
    m += uPal[4] * (.03 + .7 * near) * exp(-(f - .8) * (f - .8) * 26.);
    m *= .78 + .3 * n2(vec2(xy.x * 1.4, u * 2.)) + .5 * (fbm2(vec2(xy.x * .007, u * 1.3)) - .5);
    m *= 1. - .3 * smoothstep(1.8, .3, abs(abs(dx) - PH * .5));
    m *= smoothstep(0., .3, cf);
    c = mix(c, m, smoothstep(1., .992, abs(sy)));
  } else if (sy > 1.) c *= .5;
  if (xy.y > YC - PH) {
    /* 櫛: 左ほど長い歯。はじかれた歯は橙に灯り、付け根の板にも映る */
    float span = uRes.y - YC, cn = max(C - 1., 1.);
    float tipY = YC + (tt.r - .5) * PH * .5, ty = xy.y - tipY;
    float rootC = YC + span * (.84 - .46 * cx / cn);
    float hw = PH * .38 * (.74 + .26 * smoothstep(0., PH * .9, ty));
    float nx = dx / hw, g = tt.g, hot = tt.b;
    /* 歯の影が筒に落ちる */
    float sh = smoothstep(hw + 3., hw - 2., abs(dx - PH * .14)) * smoothstep(-2., 6., ty - PH * .2);
    c *= 1. - .5 * sh * step(xy.y, rootC);
    vec3 st = uPal[2] * (.3 + .55 * (1. - nx * nx)) + uPal[3] * exp(-(nx + .42) * (nx + .42) * 9.) * .55;
    st *= 1.15 - .6 * smoothstep(0., span * .7, ty);
    st += uPal[3] * exp(-ty / (PH * .35)) * .35;
    vec3 gc = mix(uPal[4], uPal[5], hot * .45);
    st += gc * g * (.08 + 1. * exp(-ty / (PH * 2.4))) + uPal[5] * g * g * exp(-ty / (PH * .7)) * .6;
    float tooth = smoothstep(hw + .7, hw - .7, abs(dx)) * smoothstep(-.7, .7, ty);
    c = mix(c, st, tooth);
    /* 付け根の板 */
    float pl = xy.y - rootC;
    vec3 pc = uPal[2] * (.2 + .22 * n2(vec2(xy.x * .5, xy.y * 3.))) + uPal[3] * exp(-pl * pl * .08) * .5;
    pc += uPal[4] * near * .35 * exp(-pl / (span * .25)) + uPal[6] * .03;
    pc *= 1. - .45 * smoothstep(span * .1, span * .6, pl);
    c = mix(c, pc, smoothstep(-1., 1., pl));
  }
  vec2 dp = xy - uPtr.xy;
  c *= 1. + .9 * uPtr.w * exp(-dot(dp, dp) / 22000.);
  c += uPal[4] * uPtr.w * .012 * exp(-dot(dp, dp) / 9000.);
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, pal = S.pal, TAU = Math.PI * 2, HALF = Math.PI / 2;
    var CY = H * 0.465, R = H * 0.44, FC = 0.6, YC = CY + R * Math.sin(FC);
    var PH = Math.max(18, Math.min(34, W / 40)), C = Math.ceil(W / PH) + 1, X0 = (W - (C - 1) * PH) / 2;
    var hgt = PH * 0.66, rad = PH * 0.2;
    var roll = S.rand(0, 40), built = Math.floor((roll - HALF) / TAU);
    var pins = [], hots = 0;
    var bend = new Float32Array(C), amp = new Float32Array(C), tt = new Float32Array(C), gl = new Float32Array(C), th = new Float32Array(C), push = new Float32Array(C);
    var u8 = new Uint8Array(C * 4), pingT = 0;

    function add(c, u, hot) { pins.push({ c: c, u: u, g: hot ? 0 : 1, hot: hot, hit: roll - u > FC }); }
    /* 1 周ぶんの突起の並び。1 周ごとに替わる */
    function turn(n) {
      var md = S.k.mode, kind = md === 1 ? 0 : md === 2 ? 1 : ((n % 3) + 3) % 3, i, j, k;
      var most = Math.floor(TAU * R / PH * (0.3 + 0.5 * S.k.pins));
      if (kind === 0) {
        /* 列を 1 つ進むごとに、1 周の突起が 1 本ずつ増える */
        var flip = n % 2 !== 0;
        for (i = 0; i < C; i++) {
          k = 2 + Math.round((flip ? C - 1 - i : i) * Math.min(1, (most - 2) / C));
          for (j = 0; j < k; j++) add(i, TAU * (n + j / k), 0);
        }
      } else if (kind === 1) {
        /* 黄金比で進む並び: 斜めの列が何通りにも見える */
        var N = Math.floor(C * most * 0.5);
        for (j = 0; j < N; j++) add(Math.floor((j * 0.6180339887) % 1 * C), TAU * (n + j / N), 0);
      } else {
        /* 中央からの距離を 2 乗してずらす並び: 弓なりの列が重なる */
        var Sn = Math.max(6, Math.round(most * 0.4)), mid = (C - 1) / 2;
        for (i = 0; i < C; i++) for (j = 0; j < Sn; j++) {
          var q = (j + (i - mid) * (i - mid) / C * 0.62) / Sn;
          add(i, TAU * (n + (q - Math.floor(q))), 0);
        }
      }
    }
    function build() { while (built * TAU < roll + HALF + 0.4) turn(built++); }
    build();

    function pluck(c, pw, hot) {
      if (c < 0 || c >= C) return;
      amp[c] = pw; tt[c] = 0; gl[c] = Math.max(gl[c], Math.min(1, pw)); if (hot) th[c] = 1;
      var x = X0 + c * PH;
      mote(x, YC, hot ? 3 : 1, hot);
      if (pingT > 2.4 && Math.random() < 0.4) { pingT = 0; S.ping(x, YC, 0.25); }
    }
    /* はじかれた歯から立ちのぼる音の粒 */
    var MN = 200, mx = new Float32Array(MN), my = new Float32Array(MN), mv = new Float32Array(MN), ml = new Float32Array(MN), mp = new Float32Array(MN), mh = new Uint8Array(MN), mi = 0;
    function mote(x, y, n, hot) {
      for (var j = 0; j < n; j++) {
        mi = (mi + 1) % MN;
        mx[mi] = x + (Math.random() - 0.5) * PH * 0.5; my[mi] = y - Math.random() * 6; mv[mi] = 22 + Math.random() * 38; ml[mi] = 1; mp[mi] = Math.random() * 6.28; mh[mi] = hot ? 1 : 0;
      }
    }
    var col = [0, 0, 0], dark = [0.002, 0.004, 0.005];
    function pinDraw(p, f) {
      var bx = X0 + p.c * PH, sn = Math.sin(f), h = hgt * p.g, by = CY + R * sn, ty = CY + (R + h) * sn;
      var k = Math.max(0, Math.cos(f + 0.55)), vis = Math.min(1, (FC + 0.04 - f) * 30) * Math.min(1, (f + HALF + 0.1) * 8);
      if (vis <= 0) return;
      var r = rad * (0.75 + 0.25 * Math.cos(f)) * (0.5 + 0.5 * p.g);
      for (var q = 0; q < 3; q++) col[q] = p.hot ? pal[4][q] * (0.45 + 0.9 * k) + pal[5][q] * 0.15 : pal[2][q] * (0.3 + 0.5 * k) + pal[3][q] * k * k * 0.75;
      g.bar(bx, by, bx, ty, r * 2, col, vis);
      g.disc(bx, ty, r, col, vis);
      g.dot(bx - r * 0.3, ty - r * 0.35, r * 0.7, p.hot ? pal[5] : pal[3], (0.25 + 0.75 * k) * vis, 0.5);
      if (p.hot) g.dot(bx, ty, r * 4.5, pal[4], 0.3 * vis * p.g);
    }
    function touch(p, first) {
      var c = Math.round((p.x - X0) / PH);
      if (p.y > YC - PH * 0.4) { if (first || c !== p.lastC) pluck(c, 1.3, true); p.lastC = c; return; }
      var sy = Math.max(-0.98, Math.min(0.98, (p.y - CY) / R)), u = roll - Math.asin(sy), du = PH / R;
      var slot = Math.round(u / du);
      if (!first && c === p.lastC && slot === p.lastS) return;
      p.lastC = c; p.lastS = slot;
      add(c, u, 1); hots++;
      if (first) { add(c - 1, u + du * 0.5, 1); add(c + 1, u + du * 0.5, 1); add(c - 1, u - du * 0.5, 1); add(c + 1, u - du * 0.5, 1); hots += 4; }
    }
    var marks = {};

    return {
      frame: function (dt) {
        var i, p, f, c;
        roll += dt * (0.05 + S.k.speed * 0.55);
        pingT += dt;
        build();
        push.fill(0);
        /* 突起: 影 → 奥の半分 → 手前の半分 の順に描く */
        var n = 0;
        for (i = 0; i < pins.length; i++) {
          p = pins[i]; f = roll - p.u;
          if (f > FC + 0.3 || (p.c < 0 || p.c >= C)) { if (p.hot) hots--; continue; }
          pins[n++] = p;
          if (p.g < 1) p.g = Math.min(1, p.g + dt * 7);
          if (f < -HALF - 0.1) continue;
          /* 歯先を押し下げて、通り過ぎるとはじく */
          if (!p.hit) {
            if (f > FC - 0.07) push[p.c] = Math.max(push[p.c], (f - FC + 0.07) / 0.07);
            if (f >= FC) { p.hit = true; pluck(p.c, p.hot ? 1.4 : 1, p.hot); }
          }
          if (f < FC && f > -1.35) {
            var sn = Math.sin(f), bx = X0 + p.c * PH + rad * 0.7, by = CY + R * sn;
            g.bar(bx, by + rad * 0.5, bx, by + rad * 0.5 + hgt * (0.3 + 0.5 * Math.cos(f)) * p.g, rad * 1.9, dark, 0.38);
          }
        }
        pins.length = n;
        for (i = n - 1; i >= 0; i--) { p = pins[i]; f = roll - p.u; if (f < 0 && f > -HALF - 0.1) pinDraw(p, f); }
        for (i = 0; i < n; i++) { p = pins[i]; f = roll - p.u; if (f >= 0 && f < FC + 0.04) pinDraw(p, f); }

        /* 歯: はじかれると震えながら静まる */
        for (c = 0; c < C; c++) {
          tt[c] += dt;
          var vib = amp[c] * Math.exp(-tt[c] * 3.2) * Math.cos(tt[c] * (38 + 30 * c / C));
          bend[c] += ((push[c] > 0 ? push[c] : vib * 0.8) - bend[c]) * Math.min(1, dt * 40);
          gl[c] *= Math.exp(-dt * 2.3); th[c] *= Math.exp(-dt * 0.9);
          u8[c * 4] = Math.max(0, Math.min(255, 127.5 + bend[c] * 127)); u8[c * 4 + 1] = gl[c] * 255; u8[c * 4 + 2] = th[c] * 255; u8[c * 4 + 3] = 255;
          if (gl[c] > 0.04) g.dot(X0 + c * PH, YC + PH * 0.3, PH * 1.3, pal[4], gl[c] * gl[c] * 0.22);
        }
        S.tex('teeth', C, 1, u8, { fmt: 'rgba8', linear: true });
        for (i = 0; i < MN; i++) {
          if (ml[i] <= 0) continue;
          ml[i] -= dt * 0.3; mp[i] += dt * 1.6;
          my[i] -= mv[i] * dt; mx[i] += Math.sin(mp[i]) * 9 * dt;
          var a = Math.min(1, ml[i] * 2.5) * Math.min(1, (1 - ml[i]) * 12);
          g.dot(mx[i], my[i], (mh[i] ? 3.2 : 2.2) + 2.5 * (1 - ml[i]), mh[i] ? pal[5] : pal[4], a * (mh[i] ? 0.7 : 0.45), 0.8);
        }
      },
      uniforms: function () { return { uG: [CY, R, PH, X0], uQ: [C, YC, roll, 0] }; },
      down: function (p) { marks[p.id] = { lastC: -9, lastS: -9 }; var m = marks[p.id]; m.x = p.x; m.y = p.y; touch(m, true); },
      drag: function (p) { var m = marks[p.id]; if (!m) return; m.x = p.x; m.y = p.y; touch(m, false); },
      up: function (p) { delete marks[p.id]; },
      set: function () {}
    };
  }
});
