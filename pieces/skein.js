/* SKEIN — 空から見おろした雁の列。畑と川は シェーダーで流し、鳥と影は 2D、雲と朝の光は光の層 */
PULSE.piece('skein', {
  /*     0 地      1 牧草     2 麦       3 耕した土 4 川       5 羽の白   6 朝日     7 風切り */
  pal: ['#05070c', '#3f6a30', '#d0a03c', '#6a3f50', '#8fcbe6', '#fffaf2', '#ff8f4a', '#1b2330'],
  look: { bloom: 0.55, thr: 0.86, grain: 0.03, vig: 0.42 },
  music: { mood: 'drift', touch: 'chime' },
  ink: true,
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.45 },
    { k: 'count', label: 'COUNT', v: 0.5 }
  ],
  frag: `
uniform float uGo;    // 飛んできた距離
uniform float uUnit;
const float FA = -.95;   // 群れの進む向き
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 f = vec2(cos(FA), sin(FA)), s = vec2(-f.y, f.x), r = (xy - uRes * .5) / uUnit;
  vec2 w = vec2(dot(r, s), dot(r, f) + uGo);         // x: 横, y: 進む向き
  w += 9. * vec2(sn2(w * .004), sn2(w * .004 + 9.));
  /* 畑: 列ごとに区切りのずれた区画 */
  float cw = 210., col = floor(w.x / cw), ch = 130. + 120. * h11(col + 3.);
  float ry = w.y / ch + h11(col + 8.) * 7.;
  vec2 id = vec2(col, floor(ry)), q = vec2(fract(w.x / cw) * cw, fract(ry) * ch);
  float k = h21(id + 2.), k2 = h21(id + 17.);
  float e = min(min(q.x, cw - q.x), min(q.y, ch - q.y));
  vec3 c = k < .42 ? uPal[1] : (k < .76 ? uPal[2] : uPal[3]);
  c = mix(c, k2 < .5 ? uPal[1] : uPal[2], .3 * k2) * (.55 + .6 * k2);
  /* うね */
  vec2 d = k2 < .5 ? vec2(1., .12) : vec2(.1, 1.);
  c *= .82 + .2 * sin(dot(w, d) * (.55 + .4 * k)) + .25 * (fbm2(w * .03) - .5) + .16 * (n2(w * .5) - .5);
  /* 生け垣と並木。朝日で長い影をひく */
  float tr = n2(w * .16 + 4.), hed = smoothstep(7. + 6. * tr, 2., e);
  c = mix(c, uPal[1] * .16, hed * smoothstep(.3, .5, tr + .15));
  c = mix(c, uPal[2] * .5 + uPal[6] * .12, smoothstep(3., 1., abs(e - 9.)) * step(.62, k2) * .6);
  float wood = smoothstep(.6, .66, fbm2(w * .0055 + 30.));
  c = mix(c, uPal[1] * (.12 + .42 * pow(n2(w * .13), 2.)), wood);
  /* 川 */
  float mid = 60. + 120. * sn2(vec2(w.y * .0021, 2.)) + 34. * sn2(vec2(w.y * .008, 7.));
  float wd = 30. + 12. * sn2(vec2(w.y * .005, 4.)), rv = abs(w.x - mid);
  c = mix(c, uPal[1] * .2, smoothstep(wd + 20., wd + 4., rv + 9. * tr));
  float rm = smoothstep(wd + 1.5, wd - 1.5, rv);
  float glit = pow(n2(vec2(w.x * .1, w.y * .22) + uT * vec2(.3, .5)), 5.);
  vec3 wat = mix(uPal[4] * .42, uPal[6] * .75, smoothstep(.25, .85, uv.x * .6 + (1. - uv.y) * .5)) * (.75 + .4 * n2(w * vec2(.05, .02) + uT * .1)) + uPal[5] * glit * 1.3;
  c = mix(c, wat, rm);
  c *= .5;
  /* 朝の斜めの光と、谷にたまったもや */
  float sun = smoothstep(1.5, .0, length((uv - vec2(1.02, -.05)) * vec2(1., .9)));
  c *= mix(vec3(.62, .68, 1.), vec3(1.5, 1.2, .9), sun);
  float mist = smoothstep(.5, .85, fbm2(w * .0032 + vec2(uT * .01, 0.)));
  c = mix(c, uPal[4] * .24 + uPal[6] * .3 * sun, mist * .55);
  c += uPal[6] * .13 * sun * sun;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var c = S.c, g = S.g, W = S.W, H = S.H, TAU = Math.PI * 2, rnd = S.rand, i, k;
    var FA = -0.95, fx = Math.cos(FA), fy = Math.sin(FA), unit = Math.max(0.62, Math.min(1.35, Math.min(W, H) / 720));
    var WS = 50 * unit, go = rnd(0, 3000), flocks = [], birds = [], press = {}, clouds = [];

    /* V の k 番目の席。先頭が 0、左右に交互 */
    function seat(k, a, z, out) {
      var n = Math.ceil(k / 2), sd = k % 2 ? 1 : -1, bk = n * WS * 1.3 * z, sw = sd * n * WS * 1.02 * z;
      out[0] = -Math.cos(a) * bk - Math.sin(a) * sw; out[1] = -Math.sin(a) * bk + Math.cos(a) * sw; return out;
    }
    var o = [0, 0];
    function place(f, first) {
      var span = Math.hypot(W, H) * 0.5 + 60;
      f.v = rnd(8, 15); f.turn = rnd(9, 20); f.ph = rnd(0, TAU); f.hold = 0;
      if (!first) { f.x = W / 2 - fx * span + (-fy) * rnd(-0.42, 0.42) * W; f.y = H / 2 - fy * span + fx * rnd(-0.42, 0.42) * W; }
      f.b.forEach(function (b, k) { if (b.hand === null) { seat(k, FA, f.z, o); b.x = f.x + o[0]; b.y = f.y + o[1]; } });
    }
    function newBird(f) { return { f: f, x: f.x, y: f.y, vx: 0, vy: 0, a: FA, hand: null, hk: 0, hot: 0, ph: 0, sz: rnd(0.93, 1.07), jx: rnd(0, TAU) }; }
    /* 奥の群れは小さく、手前は大きい */
    var spots = W > H ? [[0.6, 0.16, 1.2, 11], [0.2, 0.2, 0.8, 9], [0.95, 0.44, 0.85, 9], [0.42, 0.66, 0.98, 9], [0.8, 0.84, 0.7, 7]]
      : [[0.62, 0.2, 1.15, 9], [0.3, 0.44, 0.8, 7], [0.74, 0.58, 0.9, 9], [0.36, 0.76, 1.05, 9]];
    spots.forEach(function (q) { var f = { x: q[0] * W, y: q[1] * H, z: q[2], n: q[3], b: [] }; flocks.push(f); });
    flocks.sort(function (a, b) { return a.z - b.z; });
    function size(f) { return Math.max(3, Math.round(f.n * (0.5 + S.k.count))); }
    flocks.forEach(function (f) { for (var k = 0; k < size(f); k++) { var b = newBird(f); f.b.push(b); birds.push(b); } place(f, true); });
    for (i = 0; i < 9; i++) clouds.push({ x: rnd(-0.1, 1.1) * W, y: rnd(-0.1, 1.1) * H, r: rnd(90, 190) * unit, ph: rnd(0, TAU) });

    /* 片方の翼。k=1/-1、up: 羽ばたき -1..1 */
    function wing(s, k, up, fill) {
      var sp = s * (1 - 0.2 * Math.abs(up) - 0.06 * up), sw = s * (0.1 + 0.12 * up);
      c.beginPath(); c.moveTo(s * 0.2, k * s * 0.05);
      c.quadraticCurveTo(s * 0.34, k * sp * 0.34, s * 0.2 - sw * 0.2, k * sp * 0.52);
      c.quadraticCurveTo(s * 0.06 - sw, k * sp * 0.82, -s * 0.22 - sw, k * sp);
      c.quadraticCurveTo(-s * 0.24 - sw * 0.6, k * sp * 0.68, -s * 0.17, k * sp * 0.46);
      c.quadraticCurveTo(-s * 0.2, k * sp * 0.24, -s * 0.2, k * s * 0.05); c.closePath(); c.fillStyle = fill; c.fill();
      return sp;
    }
    var white = S.col(5), pale = S.mixc(5, 4, 0.3), dim = S.mixc(5, 7, 0.42), dark = S.col(7), bill = S.col(6), warm = S.mixc(5, 6, 0.32);
    function body(s, fill) {
      c.beginPath(); c.moveTo(s * 0.86, 0);
      c.quadraticCurveTo(s * 0.8, -s * 0.062, s * 0.7, -s * 0.045); c.quadraticCurveTo(s * 0.45, -s * 0.035, s * 0.3, -s * 0.1);
      c.quadraticCurveTo(0, -s * 0.17, -s * 0.38, -s * 0.05); c.lineTo(-s * 0.56, -s * 0.1); c.lineTo(-s * 0.56, s * 0.1); c.lineTo(-s * 0.38, s * 0.05);
      c.quadraticCurveTo(0, s * 0.17, s * 0.3, s * 0.1); c.quadraticCurveTo(s * 0.45, s * 0.035, s * 0.7, s * 0.045); c.quadraticCurveTo(s * 0.8, s * 0.062, s * 0.86, 0);
      c.closePath(); c.fillStyle = fill; c.fill();
    }
    function drawBird(b, s) {
      var up = b.up, k, t;
      c.save(); c.translate(b.x, b.y); c.rotate(b.a);
      for (k = -1; k <= 1; k += 2) {
        /* 朝日は右上から。右の翼と左の翼で明るさを変え、羽ばたきでも変える */
        t = 0.5 + 0.5 * up * -k;
        var sp = wing(s, k, up, t > 0.62 ? white : t > 0.34 ? pale : dim);
        c.save(); c.clip();
        c.fillStyle = 'rgba(70,90,130,0.3)'; c.fillRect(-s * 0.4, k > 0 ? 0 : -s, s * 0.3, s);
        c.fillStyle = dark; c.beginPath(); c.moveTo(s * 0.3, k * sp * 0.8); c.lineTo(-s * 0.6, k * sp * 0.6); c.lineTo(-s * 0.7, k * sp * 1.1); c.lineTo(s * 0.3, k * sp * 1.1); c.fill();
        c.strokeStyle = 'rgba(40,55,90,0.35)'; c.lineWidth = Math.max(0.6, s * 0.014); c.beginPath();
        for (var q = 0; q < 6; q++) { c.moveTo(s * 0.02, k * sp * (0.14 + q * 0.12)); c.lineTo(-s * 0.4, k * sp * (0.2 + q * 0.14)); }
        c.stroke(); c.restore();
      }
      body(s, 'rgba(50,65,100,0.55)'); c.translate(s * 0.015, -s * 0.02); c.scale(0.95, 0.86); body(s, b.hot > 0.3 ? warm : white);
      c.fillStyle = bill; c.beginPath(); c.moveTo(s * 0.83, -s * 0.032); c.lineTo(s * 0.97, 0); c.lineTo(s * 0.83, s * 0.032); c.fill();
      c.restore();
    }

    return {
      frame: function (dt) {
        var i, k, b, f, q, id, sp = 0.4 + S.k.speed * 1.4;
        go += dt * 46 * sp;
        for (i = 0; i < flocks.length; i++) {
          f = flocks[i]; var n = size(f);
          while (f.b.length < n) { b = newBird(f); seat(f.b.length + 3, FA, f.z, o); b.x += o[0]; b.y += o[1]; f.b.push(b); birds.push(b); }
          while (f.b.length > n) { b = f.b.pop(); birds.splice(birds.indexOf(b), 1); }
          f.x += (fx * f.v * sp - fy * Math.sin(S.t * 0.11 + f.ph) * 7) * dt; f.y += (fy * f.v * sp + fx * Math.sin(S.t * 0.11 + f.ph) * 7) * dt;
          f.a = FA + 0.12 * Math.sin(S.t * 0.13 + f.ph);
          /* 先頭の交替: 片側の列のいちばん後ろへ回り、その側の鳥だけが 1 つずつ前へ出る */
          f.turn -= dt * sp; if (f.turn < 0) { f.turn = rnd(11, 22); if (f.b[0].hand === null) {
            f.side = f.side === 1 ? 2 : 1; var lead = f.b[0], j = 0, nj = f.side;
            while (nj < f.b.length) { f.b[j] = f.b[nj]; j = nj; nj += 2; }
            f.b[j] = lead; if (f.x > 0 && f.x < W && f.y > 0 && f.y < H) S.ping(f.x, f.y, 0.22); } }
          var back = Math.ceil(n / 2) * WS * f.z * 1.6;
          if ((f.x - W / 2) * fx + (f.y - H / 2) * fy > Math.abs(W / 2 * fx) + Math.abs(H / 2 * fy) + back * 0.75) place(f, false);
          for (k = 0; k < f.b.length; k++) { f.b[k].k = k; }
        }
        for (id in press) { q = press[id]; if (q.gone) { q.t -= dt; if (q.t < 0) { for (i = 0; i < birds.length; i++) if (birds[i].hand === q) birds[i].hand = null; delete press[id]; } } }

        for (i = 0; i < birds.length; i++) {
          b = birds[i]; f = b.f; var a, z = f.z, tx, ty, kk;
          if (b.hand) { q = b.hand; a = q.a; kk = b.hk; seat(kk, a, 1, o); tx = q.x + o[0]; ty = q.y + o[1]; }
          else { a = f.a; kk = b.k; seat(kk, a, z, o); tx = f.x + o[0]; ty = f.y + o[1]; }
          tx += Math.sin(S.t * 0.7 + b.jx) * 4 * z; ty += Math.cos(S.t * 0.6 + b.jx) * 4 * z;
          /* 席へ寄る。急がないよう速さに上限をつける */
          var dx = tx - b.x, dy = ty - b.y, d = Math.hypot(dx, dy) || 1, top = b.hand ? 520 : 170, v = Math.min(top, d * (b.hand ? 3.2 : 1.1));
          b.vx += (dx / d * v - b.vx) * Math.min(1, dt * (b.hand ? 6 : 2.4)); b.vy += (dy / d * v - b.vy) * Math.min(1, dt * (b.hand ? 6 : 2.4));
          b.x += b.vx * dt; b.y += b.vy * dt;
          /* 体の向き: 前へ飛ぶ速さに、横へのずれを足した向き */
          var wa = Math.atan2(Math.sin(a) * 170 + b.vy, Math.cos(a) * 170 + b.vx) - b.a; wa = Math.atan2(Math.sin(wa), Math.cos(wa)); b.a += wa * Math.min(1, dt * 4);
          b.hot += ((b.hand ? 1 : 0) - b.hot) * Math.min(1, dt * (b.hand ? 6 : 1));
          /* 羽ばたきは先頭から後ろへ伝わる。ときどき滑空する */
          var wv = S.t * 5.2 * (0.7 + 0.3 * sp) - Math.ceil(kk / 2) * 0.62 + f.ph, gl = 0.35 + 0.65 * Math.min(1, Math.max(0, 0.75 + Math.sin(S.t * 0.35 - kk * 0.12 + f.ph * 2) * 1.2));
          b.up = Math.sin(wv) * Math.min(1, gl + b.hot * 0.4);
          b.s = WS * (z + (1.05 - z) * b.hot * 0.6) * b.sz;
        }
        /* 地面に落ちる影。高いところを飛ぶ群れほど遠くに落ちる */
        for (i = 0; i < birds.length; i++) {
          b = birds[i]; c.save(); c.translate(b.x - 46 * unit * b.f.z, b.y + 78 * unit * b.f.z); c.rotate(b.a); var s2 = b.s * 0.86;
          wing(s2, 1, b.up, 'rgba(4,8,22,0.36)'); wing(s2, -1, b.up, 'rgba(4,8,22,0.36)'); body(s2, 'rgba(4,8,22,0.36)'); c.restore();
        }
        for (i = 0; i < birds.length; i++) if (!birds[i].hand) drawBird(birds[i], birds[i].s);
        for (i = 0; i < birds.length; i++) {
          b = birds[i]; if (b.hand) drawBird(b, b.s);
          if (b.hot > 0.02) {
            g.dot(b.x, b.y, b.s * 1.1, S.pal[6], 0.13 * b.hot);
            for (k = -1; k <= 1; k += 2) {   // 翼の先から引く光の筋
              var ex = b.x - Math.cos(b.a) * b.s * 0.3 - Math.sin(b.a) * k * b.s * 0.86, ey = b.y - Math.sin(b.a) * b.s * 0.3 + Math.cos(b.a) * k * b.s * 0.86;
              for (var m = 0; m < 6; m++) g.seg(ex - Math.cos(b.a) * m * b.s * 0.3, ey - Math.sin(b.a) * m * b.s * 0.3, ex - Math.cos(b.a) * (m + 1) * b.s * 0.3, ey - Math.sin(b.a) * (m + 1) * b.s * 0.3, 2.2, S.pal[6], 0.4 * b.hot * (1 - m / 6));
            }
          }
        }
        /* 手前を流れる薄い雲 */
        for (i = 0; i < clouds.length; i++) {
          q = clouds[i]; q.x -= fx * 74 * sp * dt; q.y -= fy * 74 * sp * dt;
          if (q.y > H + q.r * 2 || q.x < -q.r * 2) { if (Math.random() < 0.5) { q.x = rnd(0, 1.3) * W; q.y = -q.r * 1.9; } else { q.x = W + q.r * 1.9; q.y = rnd(-0.2, 0.9) * H; } }
          for (k = 0; k < 7; k++) g.dot(q.x + Math.cos(q.ph + k * 1.9) * q.r * 0.75, q.y + Math.sin(q.ph * 2 + k * 2.3) * q.r * 0.42, q.r * (0.6 + 0.35 * Math.sin(k * 1.7 + q.ph)), S.pal[k % 3 ? 5 : 6], 0.022);
        }
        for (id in press) if (!press[id].gone) g.dot(press[id].x, press[id].y, 60 * unit, S.pal[6], 0.12);
      },
      uniforms: function () { return { uGo: go, uUnit: unit }; },
      down: function (p) {
        if (press[p.id]) { var old = press[p.id]; birds.forEach(function (b) { if (b.hand === old) b.hand = null; }); }
        var q = press[p.id] = { x: p.x, y: p.y, a: FA, gone: false, t: 0 };
        birds.filter(function (b) { return !b.hand; }).sort(function (a, b) { return Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y); }).slice(0, W > H ? 13 : 9)
          .forEach(function (b, k) { b.hand = q; b.hk = k; });
      },
      drag: function (p) {
        var q = press[p.id]; if (!q || q.gone) return; q.x = p.x; q.y = p.y;
        var sp = Math.hypot(p.vx, p.vy);
        if (sp > 40) { var da = Math.atan2(p.vy, p.vx) - q.a; q.a += Math.atan2(Math.sin(da), Math.cos(da)) * 0.07; }
      },
      up: function (p) { var q = press[p.id]; if (q) { q.gone = true; q.t = 1.2; } }
    };
  }
});
