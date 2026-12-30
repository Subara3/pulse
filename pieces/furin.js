/* FURIN — 夕暮れの軒に並ぶガラスの風鈴。空と灯りはシェーダー、風鈴は先に描いておいた絵を揺らし、短冊は毎フレーム描く */
PULSE.piece('furin', {
  pal: ['#060817', '#27306e', '#ea3f4f', '#2f86ea', '#35c4a0', '#ffc258', '#eef4ff', '#e8785a'],
  look: { bloom: 0.65, thr: 0.72, grain: 0.03, vig: 0.3, emit: 0.1 },
  music: { mood: 'dawn', touch: 'chime' },
  ink: true,
  ctl: [
    { k: 'wind', label: 'WIND', v: 0.5 },
    { k: 'gust', label: 'GUST', act: true }
  ],
  frag: `
uniform vec4 uWave[5];
vec3 lamps(vec2 q, float r, float sd) {
  vec2 id = floor(q), f = fract(q) - .5;
  vec2 o = (h22(id + sd) - .5) * .5;
  float h = h21(id * 1.7 + sd), d = length(f - o);
  float a = smoothstep(r, r * .86, d) * (.55 + .45 * smoothstep(r * .4, r, d));
  vec3 col = h < .5 ? uPal[5] : h < .72 ? uPal[7] : h < .88 ? uPal[2] : uPal[4];
  return col * a * step(.42, h21(id + sd * 3.1)) * (.65 + .35 * sin(uT * (.25 + h * .5) + h * 40.));
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 風の輪が通ったところは、奥の景色が少しずれて見える */
  float lit = 0.;
  for (int i = 0; i < 5; i++) {
    vec2 d = xy - uWave[i].xy; float l = length(d) + .01;
    float e = (l - uWave[i].z) / 46.; float w = exp(-e * e) * uWave[i].w;
    p += PS(16.) * d / l * w; lit += w;
  }
  /* 日の沈んだあとの空: 上は藍、下へ茜 */
  float y = uv.y + .03 * sin(uT * .05);
  vec3 c = mix(uPal[0] * 1.6, uPal[1] * .55, smoothstep(-.05, .55, y));
  c = mix(c, uPal[7] * .2, smoothstep(.45, 1.1, y) * (.75 + .25 * sin(uT * .043)));
  c *= .8 + .4 * fbm2(vec2(p.x * .7 + uT * .02, p.y * 2.4));
  /* 庭の木の影と、そのあいだに提灯の灯り */
  float tr = fbm2(p * 1.5 + 9.) + .35 * (uv.y - .5);
  c *= mix(1., .38, smoothstep(.45, .68, tr));
  vec2 q = p + vec2(.03 * sin(uT * .07), .02 * sin(uT * .09));
  c += lamps(q * 2.1 + 3., .3, 1.) * .055 * smoothstep(.1, .8, uv.y);
  c += lamps(q * 3.6 + 8., .24, 5.) * .1 * smoothstep(.0, .7, uv.y);
  c += lamps(q * 6.5 + 1., .17, 9.) * .13 * smoothstep(.2, .6, uv.y);
  c += mix(uPal[5], uPal[6], .5) * min(lit, 1.2) * .2;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, c = S.c, g = S.g, PI = Math.PI, TAU = PI * 2, FIX = 1 / 60;
    var R = Math.max(35, Math.min(74, Math.sqrt(W * H) / 18.5)), TH = 0.804;
    var time = S.rand(0, 40), acc = 0, pingT = 1, bells = [], beams = [], waves = [], gusts = [], nextGust = 1.2;
    var uW = new Float32Array(20), Q = 2;

    /* ---- 風鈴の絵（種類 × 前後の 2 枚を、開いたときに描いておく） ---- */
    var KINDS = [[6, 0, 2], [3, 3, 6], [2, 4, 6], [4, 5, 6], [6, 1, 3], [5, 3, 2], [3, 2, 5], [6, 4, 4], [7, 5, 5], [4, 0, 2]];   // ガラスの色, 柄, 柄の色
    function fish(x, s, y, a, col, r) {
      s.save(); s.translate(x * r, y * r); s.rotate(a);
      s.fillStyle = col;
      s.beginPath(); s.ellipse(0, 0, r * 0.25, r * 0.13, 0, 0, TAU); s.fill();
      s.beginPath(); s.moveTo(-r * 0.18, 0);
      s.quadraticCurveTo(-r * 0.4, -r * 0.28, -r * 0.56, -r * 0.2); s.quadraticCurveTo(-r * 0.42, -r * 0.04, -r * 0.42, 0);
      s.quadraticCurveTo(-r * 0.42, r * 0.06, -r * 0.54, r * 0.22); s.quadraticCurveTo(-r * 0.36, r * 0.26, -r * 0.18, 0); s.fill();
      s.beginPath(); s.moveTo(r * 0.04, -r * 0.1); s.lineTo(-r * 0.1, -r * 0.24); s.lineTo(-r * 0.12, -r * 0.08); s.fill();
      s.fillStyle = S.col(6, 0.95); s.beginPath(); s.arc(r * 0.15, -r * 0.03, r * 0.035, 0, TAU); s.fill();
      s.restore();
    }
    function pattern(s, k, i, r) {
      var n, m, x, y, a, col = S.col(i, 0.92);
      s.lineCap = 'round';
      if (k === 0) {            // 金魚
        s.strokeStyle = S.col(3, 0.6); s.lineWidth = r * 0.045;
        for (n = 0; n < 3; n++) { s.beginPath(); s.ellipse(0, r * (1.36 + n * 0.12), r * (0.8 - n * 0.06), r * 0.1, 0, 0.3, PI - 0.3); s.stroke(); }
        fish(-0.22, s, 0.82, -0.35, col, r); fish(0.4, s, 1.18, 0.2, S.col(7, 0.92), r);
      } else if (k === 1) {     // 朝顔
        s.strokeStyle = S.col(4, 0.85); s.lineWidth = r * 0.05;
        s.beginPath(); s.moveTo(-r * 0.7, r * 1.5); s.bezierCurveTo(-r * 0.1, r * 1.5, -r * 0.2, r * 0.7, r * 0.6, r * 0.55); s.stroke();
        s.fillStyle = S.col(4, 0.85);
        [[-0.1, 1.45, 0.4], [0.62, 1.0, -0.6], [-0.65, 0.75, 1.2]].forEach(function (l) { s.beginPath(); s.ellipse(l[0] * r, l[1] * r, r * 0.2, r * 0.1, l[2], 0, TAU); s.fill(); });
        [[-0.32, 1.05, 0.33, 3], [0.36, 0.72, 0.27, 2], [0.36, 1.4, 0.21, 3]].forEach(function (f) {
          s.fillStyle = S.col(f[3], 0.95); s.beginPath(); s.arc(f[0] * r, f[1] * r, f[2] * r, 0, TAU); s.fill();
          s.strokeStyle = S.col(6, 0.85); s.lineWidth = r * 0.05; s.beginPath();
          for (n = 0; n < 5; n++) { a = n / 5 * TAU - 1.57; s.moveTo(f[0] * r, f[1] * r); s.lineTo((f[0] + Math.cos(a) * f[2] * 0.85) * r, (f[1] + Math.sin(a) * f[2] * 0.85) * r); }
          s.stroke();
        });
      } else if (k === 2) {     // 花火
        [[-0.2, 0.85, 0.52, i], [0.45, 1.3, 0.33, 2]].forEach(function (f) {
          s.strokeStyle = s.fillStyle = S.col(f[3], 0.95); s.lineWidth = r * 0.035;
          for (n = 0; n < 14; n++) {
            a = n / 14 * TAU; x = Math.cos(a) * r; y = Math.sin(a) * r;
            s.beginPath(); s.moveTo(f[0] * r + x * f[2] * 0.3, f[1] * r + y * f[2] * 0.3); s.lineTo(f[0] * r + x * f[2] * 0.75, f[1] * r + y * f[2] * 0.75); s.stroke();
            s.beginPath(); s.arc(f[0] * r + x * f[2], f[1] * r + y * f[2], r * 0.045, 0, TAU); s.fill();
          }
        });
      } else if (k === 3) {     // 縦縞
        s.strokeStyle = col; s.lineWidth = r * 0.09;
        for (n = 0; n < 5; n++) { s.globalAlpha = 0.75; s.beginPath(); s.ellipse(0, r, r * Math.abs(Math.sin((n - 2) * 0.62)) + 0.1, r, 0, n < 2 ? PI / 2 : -PI / 2, n < 2 ? PI * 1.5 : PI / 2); s.stroke(); }
        s.globalAlpha = 1;
      } else if (k === 4) {     // 水玉
        s.fillStyle = col;
        for (n = -2; n <= 2; n++) for (m = -3; m <= 3; m++) {
          a = n * 0.42 + 0.15; x = (m + (n & 1) * 0.5) * 0.52;
          if (Math.abs(x) > 1.4) continue;
          s.beginPath(); s.ellipse(Math.sin(x) * Math.cos(a) * r, r + Math.sin(a) * r, r * 0.11 * Math.cos(x) + 0.5, r * 0.11, 0, 0, TAU); s.fill();
        }
      } else {                  // 波
        s.strokeStyle = col; s.lineWidth = r * 0.045;
        for (n = 0; n < 4; n++) for (m = -3; m <= 3; m++) for (a = 1; a < 4; a++) {
          s.beginPath(); s.arc((m + (n & 1) * 0.5) * r * 0.46, r * (1.15 + n * 0.2), r * 0.075 * a, PI, TAU); s.stroke();
        }
      }
    }
    function sprite(kind, r, back) {
      var cv = document.createElement('canvas'), z = Math.ceil(r * 2.6 * Q); cv.width = z; cv.height = z;
      var s = cv.getContext('2d'), gl = KINDS[kind][0], gr;
      s.scale(Q, Q); s.translate(r * 1.3, r * 0.4);
      function body() { s.beginPath(); s.arc(0, r, r, PI - TH, TAU + TH); s.ellipse(0, r * 1.72, r * 0.694, r * 0.13, 0, 0, PI); }
      /* ガラス: まん中は透け、縁ほど色が濃い */
      gr = s.createRadialGradient(-r * 0.1, r * 0.85, r * 0.1, 0, r, r * 1.02);
      gr.addColorStop(0, S.col(gl, gl === 6 ? 0.13 : 0.3)); gr.addColorStop(0.62, S.mixc(gl, 1, 0.15, gl === 6 ? 0.2 : 0.46)); gr.addColorStop(1, S.mixc(gl, 6, 0.2, gl === 6 ? 0.55 : 0.85));
      body(); s.fillStyle = gr; s.fill();
      s.fillStyle = S.col(0, 0.4); s.beginPath(); s.ellipse(0, r * 1.72, r * 0.68, r * 0.12, 0, 0, TAU); s.fill();
      s.save(); body(); s.clip(); pattern(s, KINDS[kind][1], KINDS[kind][2], r);
      /* 下から夕日の照り返し、右に丸みの影 */
      gr = s.createLinearGradient(-r, 0, r, r * 0.5);
      gr.addColorStop(0.5, S.col(0, 0)); gr.addColorStop(1, S.col(0, 0.45));
      s.fillStyle = gr; s.fillRect(-r, 0, r * 2, r * 2);
      s.strokeStyle = S.col(7, 0.75); s.lineWidth = r * 0.09; s.beginPath(); s.arc(0, r, r * 0.9, 0.05, 0.75); s.stroke();
      s.restore();
      s.strokeStyle = S.col(6, 0.62); s.lineWidth = r * 0.035; s.beginPath(); s.arc(0, r, r * 0.985, PI - TH, TAU + TH); s.stroke();
      s.strokeStyle = S.col(6, 0.9); s.lineWidth = r * 0.05; s.beginPath(); s.ellipse(0, r * 1.72, r * 0.69, r * 0.125, 0, 0, TAU); s.stroke();
      /* 窓の映り込み */
      s.lineCap = 'round'; s.strokeStyle = S.col(6, 0.85); s.lineWidth = r * 0.11; s.beginPath(); s.arc(0, r, r * 0.76, PI + 0.35, PI + 0.95); s.stroke();
      s.lineWidth = r * 0.07; s.beginPath(); s.arc(0, r, r * 0.76, PI + 1.18, PI + 1.3); s.stroke();
      /* 口金 */
      s.fillStyle = S.mixc(5, 0, 0.25, 1); s.beginPath(); s.ellipse(0, r * 0.03, r * 0.17, r * 0.09, 0, 0, TAU); s.fill();
      if (back) { s.globalCompositeOperation = 'source-atop'; s.fillStyle = S.mixc(1, 0, 0.35, 0.5); s.setTransform(1, 0, 0, 1, 0, 0); s.fillRect(0, 0, z, z); }
      return cv;
    }

    /* ---- 並べる ---- */
    function layer(r, back) {
      var pics = KINDS.map(function (k, i) { return sprite(i, r, back); });
      var rows = Math.max(back ? 3 : 2, Math.round(H / (r * 7.1))), cols = Math.max(3, Math.round(W / (r * 2.85))), pit = W / cols;
      for (var j = 0; j < rows; j++) {
        var by = (j + (back ? 0.36 : 0)) * H / rows + r * 0.14;
        beams.push({ y: by, h: r * 0.3, back: back });
        for (var i = 0; i < cols + (back ? 1 : 0); i++) {
          var kd = (i * 3 + j * 4 + (back ? 5 : 0)) % KINDS.length;
          bells.push({ x: (i + (back ? 0 : 0.5)) * pit, y: by, r: r, back: back, pic: pics[kd], lin: S.pal[KINDS[kd][0] === 6 ? KINDS[kd][2] : KINDS[kd][0]],
            pc: [2, 6, 5, 4, 3, 7][(i * 5 + j * 2) % 6], len: r * (0.95 + 0.42 * Math.sin(i * 1.25 + j * 2.1) + S.rand(-0.1, 0.1)),
            a: 0, va: 0, b: 0, vb: 0, e: 0, tw: S.rand(-0.5, 0.5), vt: 0, sd: S.rand(0, 90), lit: 0, cool: S.rand(0, 1), w: 0 });
        }
      }
    }
    layer(R * 0.56, true); var firstFront = bells.length, firstBeam = beams.length; layer(R, false);

    /* 風に乗る細かい光 */
    var NP = 70, fx = new Float32Array(NP), fy = new Float32Array(NP), fv = new Float32Array(NP);
    for (var n0 = 0; n0 < NP; n0++) { fx[n0] = S.rand(0, W); fy[n0] = S.rand(0, H); }

    function gust(pow) { var d = Math.random() < 0.72 ? 1 : -1, wd = Math.max(130, W * 0.13); gusts.push({ d: d, x: d > 0 ? -wd * 2 : W + wd * 2, wd: wd, v: Math.max(150, W * 0.2), p: pow, sl: S.rand(-0.35, 0.35) }); }
    function windAt(x, y) {
      var w = 0.16 * Math.sin(time * 0.5 + x * 0.004) + 0.1 * Math.sin(time * 1.1 - x * 0.007 + y * 0.01), i, d;
      for (i = 0; i < gusts.length; i++) { var u = gusts[i]; d = (x - u.x + (y - H / 2) * u.sl) / u.wd; if (d < 3 && d > -3) w += u.d * u.p * Math.exp(-d * d); }
      w *= 0.25 + S.k.wind * 1.5;
      for (i = 0; i < S.ptr.length; i++) {
        var p = S.ptr[i], dx = x - p.x, dy = y - p.y, rr = R * 3; d = (dx * dx + dy * dy) / (rr * rr);
        if (d < 4) w += Math.max(-1.7, Math.min(1.7, p.vx / 330 + (dx > 0 ? 1 : -1) * Math.abs(p.vy) / 700)) * Math.exp(-d);
      }
      return Math.max(-2, Math.min(2, w));
    }
    function step(dt, quiet) {
      time += dt; nextGust -= dt; pingT -= dt;
      if (nextGust < 0) { gust(S.rand(0.75, 1.15)); nextGust = S.rand(3.5, 6.5); }
      var i, k, B, w;
      for (i = gusts.length - 1; i >= 0; i--) { gusts[i].x += gusts[i].d * gusts[i].v * dt; if (gusts[i].x < -W || gusts[i].x > W * 2) gusts.splice(i, 1); }
      for (k = waves.length - 1; k >= 0; k--) { var q = waves[k]; q.r0 = q.r; q.r += q.v * dt; q.life -= dt / 1.9; if (q.life <= 0) waves.splice(k, 1); }
      for (i = 0; i < bells.length; i++) {
        B = bells[i]; var cy = B.y + B.len + B.r * 1.6;
        w = B.w = windAt(B.x, cy);
        for (k = 0; k < waves.length; k++) {
          var dx = B.x - waves[k].x, dy = cy - waves[k].y, d = Math.sqrt(dx * dx + dy * dy);
          if (d >= waves[k].r0 && d < waves[k].r) {
            var f = Math.exp(-d / (R * 9)) * waves[k].p, s = Math.abs(dx) < B.r * 0.3 ? (B.sd > 45 ? 0.7 : -0.7) : dx / (Math.abs(dx) + B.r);
            B.va += s * 2.6 * f; B.vb += s * 9 * f; B.vt += s * 9 * f; B.lit = Math.max(B.lit, f * 1.15); B.cool = 0.5;
          }
        }
        /* 風鈴の体は重くてゆっくり、短冊は軽くて風をよく受ける */
        B.va += (-9 * Math.sin(B.a) - 0.9 * B.va + w * 2.3) * dt; B.a += B.va * dt;
        B.vb += (-13 * Math.sin(B.b) - 1.7 * B.vb + w * 10.5 * Math.cos(B.b) + Math.abs(w) * 4 * Math.sin(time * 5.2 + B.sd)) * dt; B.b += B.vb * dt;
        B.e += (B.b + B.vb * 0.08 + w * 0.4 + w * 0.35 * Math.sin(time * 6 + B.sd * 2) - B.e) * Math.min(1, dt * 6);
        B.vt += (-3.2 * B.tw - 0.7 * B.vt + w * 5 * Math.sin(time * 1.6 + B.sd)) * dt; B.tw += B.vt * dt;
        B.cool -= dt; B.lit = Math.max(0, B.lit - dt * (0.25 + B.lit * 0.45));
        /* 舌がガラスに当たると、灯りがともる */
        var df = B.b - B.a;
        if (Math.abs(df) > 0.36 && B.cool <= 0) {
          B.cool = 1.6; B.lit = Math.max(B.lit, Math.min(0.8, 0.3 + Math.abs(w) * 0.5)); B.va += (df > 0 ? 1 : -1) * 0.25;
          if (!quiet && !B.back && pingT <= 0) { pingT = S.rand(1.6, 3.2); S.ping(B.x, cy, 0.35); }
        }
      }
    }
    for (var n1 = 0; n1 < 150; n1++) step(FIX, true);

    function beam(b) {
      var h = b.h, gr = c.createLinearGradient(0, b.y - h, 0, b.y);
      gr.addColorStop(0, S.mixc(7, 0, b.back ? 0.86 : 0.55, 1)); gr.addColorStop(0.25, S.mixc(7, 0, b.back ? 0.9 : 0.74, 1)); gr.addColorStop(1, S.mixc(1, 0, 0.85, 1));
      c.fillStyle = gr; c.fillRect(0, b.y - h, W, h);
    }
    function draw(B) {
      var r = B.r, sa = Math.sin(B.a), ca = Math.cos(B.a), tx = B.x + sa * B.len, ty = B.y + ca * B.len, al = B.back ? 0.5 : 1;
      c.strokeStyle = B.back ? S.mixc(2, 1, 0.6, 0.8) : S.mixc(2, 6, 0.15, 0.95); c.lineWidth = r * 0.055;
      c.beginPath(); c.moveTo(B.x, B.y); c.lineTo(tx, ty); c.stroke();
      /* 舌と短冊。ガラスの中から下がる */
      var px = tx + sa * r * 0.7, py = ty + ca * r * 0.7, sb = Math.sin(B.b), cb = Math.cos(B.b), L = r * 1.75;
      var qx = px + sb * L, qy = py + cb * L;
      c.strokeStyle = S.col(6, 0.7 * al); c.lineWidth = Math.max(1, r * 0.03); c.beginPath(); c.moveTo(px, py); c.lineTo(qx, qy); c.stroke();
      c.fillStyle = S.mixc(5, 6, 0.5, al); c.beginPath(); c.arc(px + sb * r * 0.72, py + cb * r * 0.72, r * 0.1, 0, TAU); c.fill();
      var N = 7, sl = r * 2.25 / N, x = qx, y = qy, i;
      for (i = 0; i < N; i++) {
        var u = i / N, an = B.b + (B.e - B.b) * u * 1.7 + 0.12 * B.w * Math.sin(time * 6 - i * 0.9 + B.sd), tw = B.tw + 0.35 + u * (B.vt * 0.12), fc = Math.cos(tw);
        var tw2 = B.tw + 0.35 + (i + 1) / N * (B.vt * 0.12), h1 = r * 0.33 * fc, h2 = r * 0.33 * Math.cos(tw2);
        var nx = x + Math.sin(an) * sl, ny = y + Math.cos(an) * sl, ox = Math.cos(an), oy = -Math.sin(an);
        var sh = 0.12 + 0.5 * (1 - Math.abs(fc)) + (B.back ? 0.32 : 0), cI = i === 1 || i === N - 2 ? (B.pc === 6 ? 2 : 6) : B.pc;
        c.fillStyle = S.mixc(cI, B.back ? 1 : 0, sh, B.back ? 0.8 : 0.97);
        c.beginPath(); c.moveTo(x - ox * h1, y - oy * h1); c.lineTo(x + ox * h1, y + oy * h1); c.lineTo(nx + ox * h2 + sb, ny + oy * h2 + 0.7); c.lineTo(nx - ox * h2 + sb, ny - oy * h2 + 0.7); c.closePath(); c.fill();
        x = nx; y = ny;
      }
      c.save(); c.translate(tx, ty); c.rotate(-B.a); c.drawImage(B.pic, -r * 1.3, -r * 0.4, r * 2.6, r * 2.6); c.restore();
      /* 鳴った風鈴の灯り */
      var gx = tx + sa * r, gy = ty + ca * r;
      if (B.lit > 0.01) { g.dot(gx, gy, r * 2.3, B.lin, B.lit * 0.3 * al); g.dot(gx, gy + r * 0.2, r * 1.05, S.pal[5], B.lit * 0.65 * al); }
      if (!B.back) g.dot(gx - r * 0.5, gy - r * 0.52, r * 0.3, S.pal[6], 0.25);
    }

    return {
      frame: function (dt) {
        var i, n = 0; acc += dt;
        while (acc >= FIX && n < 4) { step(FIX); acc -= FIX; n++; }
        if (n === 4) acc = 0;
        for (i = 0; i < firstBeam; i++) beam(beams[i]);
        for (i = 0; i < firstFront; i++) draw(bells[i]);
        for (i = firstBeam; i < beams.length; i++) beam(beams[i]);
        for (; i - beams.length + firstFront < bells.length; i++) draw(bells[i - beams.length + firstFront]);
        for (i = 0; i < NP; i++) {
          var w = windAt(fx[i], fy[i]); fv[i] += (w * (60 + (i * 37 % 100)) - fv[i]) * Math.min(1, dt * 3);
          fx[i] += (fv[i] + 8) * dt; fy[i] += (Math.sin(time * 0.7 + i) * 14 + 5 + (i % 5) * 3) * dt;
          if (fx[i] < -30) fx[i] = W + 20; else if (fx[i] > W + 30) fx[i] = -20;
          if (fy[i] > H + 9) fy[i] = -8;
          var sp = Math.min(1, Math.abs(fv[i]) / 120);
          g.dot(fx[i], fy[i], 2 + (i % 4), S.pal[i % 4 ? 5 : 6], 0.25 + 0.35 * sp);
        }
      },
      uniforms: function () {
        uW.fill(0);
        for (var i = 0; i < waves.length && i < 5; i++) { uW[i * 4] = waves[i].x; uW[i * 4 + 1] = waves[i].y; uW[i * 4 + 2] = waves[i].r; uW[i * 4 + 3] = waves[i].life * waves[i].p; }
        return { uWave: uW };
      },
      /* 押すと風の輪が広がり、近い風鈴から順に鳴って灯る */
      down: function (p) { if (waves.length > 4) waves.shift(); waves.push({ x: p.x, y: p.y, r: 0, r0: 0, v: R * 9, life: 1, p: 1 }); },
      drag: function (p) {
        for (var i = 0; i < bells.length; i++) {
          var B = bells[i], d = Math.hypot(B.x - p.x, B.y + B.len + B.r * 1.5 - p.y) / (R * 2.9);
          if (d < 1) B.lit = Math.max(B.lit, (1 - d * d) * Math.min(1.5, 0.7 + Math.hypot(p.vx, p.vy) / 500));
        }
      },
      up: function (p) { if (waves.length > 4) waves.shift(); waves.push({ x: p.x, y: p.y, r: 0, r0: 0, v: R * 7, life: 0.8, p: 0.55 }); },
      set: function (k) { if (k === 'gust') gust(1.7); }
    };
  }
});
