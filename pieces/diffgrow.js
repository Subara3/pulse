/* DIFFGROW — 伸びながら折りたたまれる 1 本の輪。通った跡を 2D キャンバスに「いつ覆ったか」で塗りため、
   シェーダーがそれを瑪瑙のような縞の石に描く。輪そのものは光の線 */
PULSE.piece('diffgrow', {
  pal: ['#08080c', '#1a1e2c', '#3d5a80', '#5c1a33', '#c4502c', '#f2a444', '#fff1da'],
  look: { bloom: 0.8, thr: 0.72, grain: 0.04, vig: 0.34 },
  music: { mood: 'warm', touch: 'soft' },
  ink: true,
  order: 'ink frag glow',   // 2D キャンバスは絵ではなくデータ。シェーダーが上から全面を塗る
  ctl: [
    { k: 'grow', label: 'GROW', v: 0.5 },
    { k: 'fold', label: 'FOLD', v: 0.5 },
    { k: 'fresh', label: 'NEW', act: true }
  ],
  frag: `
uniform float uNow;   // 覆った時刻の時計（0..1 で一巡 = 120 秒）
/* キャンバスの中身: r,g = 縞の位相（円の上の点） b = 覆った時刻 a = 輪の内側 */
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 e = 1. / uRes;
  /* となりと混ぜてから読む（縁のぎざぎざと、うすい画素の色の乱れを消す） */
  vec4 s = texture(uInk, uv) * .4 + (texture(uInk, uv + vec2(e.x, 0.)) + texture(uInk, uv - vec2(e.x, 0.))
         + texture(uInk, uv + vec2(0., e.y)) + texture(uInk, uv - vec2(0., e.y))) * .15;
  float a = s.a;
  vec3 q = s.rgb / max(a, .004);
  float ph = atan(q.g - .5, q.r - .5);
  float age = fract(uNow - q.b + 1.) * 120.;
  /* 縞: 覆った時刻がそのまま層になる */
  float wob = sn2(p * 2.6) * .7;
  float k = .5 + .3 * cos(ph + wob) + .2 * cos(3. * ph + 1.3 + wob * 2.);
  /* 覆ったばかりは白く熱く、時間がたつと 琥珀 → 赤錆 → 葡萄酒 → 青鼠 と冷めていく */
  vec3 col = mix(uPal[6] * 1.15, uPal[5], smoothstep(.1, 1.6, age));
  col = mix(col, uPal[4], smoothstep(2.4, 9., age));
  col = mix(col, uPal[3], smoothstep(8., 24., age));
  col = mix(col, uPal[2] * .8, smoothstep(22., 60., age) * .85);
  float solid = smoothstep(.55, 1., a);
  /* 縞の段差に光と影をつける（左上から光） */
  vec2 gk = vec2(dFdx(k), dFdy(k)) * (uFB.x / uRes.x);
  float emb = clamp(dot(gk, vec2(.6, .8)) * 16., -.45, .6) * solid;
  float lit = .5 + .62 * k + emb;
  /* 縁の面取り */
  float ax = texture(uInk, uv + vec2(2.5, 0.) * e).a - texture(uInk, uv - vec2(2.5, 0.) * e).a;
  float ay = texture(uInk, uv + vec2(0., 2.5) * e).a - texture(uInk, uv - vec2(0., 2.5) * e).a;
  float bev = dot(vec2(ax, ay), vec2(.6, .8));
  lit += clamp(bev, -.6, .8) * .6;
  /* 磨いた石のつや */
  float gloss = pow(fbm2(p * 1.2 + vec2(uT * .015, 0.)), 3.) * 1.4;
  vec3 stone = col * lit + uPal[6] * gloss * .22 * solid;
  stone += uPal[6] * step(.992, h21(floor(xy / 1.6))) * .25 * k * solid;
  /* 地の岩。石の影が右下に落ちる */
  float sh = texture(uInk, uv - vec2(7., 10.) * e).a * .45 + texture(uInk, uv - vec2(14., 19.) * e).a * .25
           + texture(uInk, uv - vec2(3., 4.) * e).a * .2;
  float f1 = fbm2(p * 2.2 + 3.), cr = voro(p * 2.8 + f1 * .6).y;
  vec3 rock = mix(uPal[0], uPal[1], f1 * .9) * (1.15 - .5 * smoothstep(.06, 0., cr));
  rock += uPal[2] * .05 * fbm2(p * 6.);
  rock *= 1. - .78 * sh;
  vec3 c = mix(rock, stone, a);
  float t = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 14000.) * uPtr.w;
  c += uPal[5] * t * (.1 + .12 * a);
  return vec4(c, 1.);
}`,
  make: function (S) {
    var c = S.c, g = S.g, W = S.W, H = S.H;
    var unit = Math.max(0.7, Math.min(1.4, Math.min(W, H) / 720));
    var RR = 42 * unit, L = RR * 0.28, CAP = 4600;
    var X = new Float32Array(CAP), Y = new Float32Array(CAP), VX = new Float32Array(CAP), VY = new Float32Array(CAP),
        HOT = new Float32Array(CAP), TX = new Float32Array(CAP), TY = new Float32Array(CAP), n = 0;
    var OX = new Float32Array(CAP), OY = new Float32Array(CAP), on = 0, oFade = 0;
    var GW = Math.ceil(W / RR) + 1, GH = Math.ceil(H / RR) + 1, head = new Int32Array(GW * GH), nxt = new Int32Array(CAP);
    var T = 0, acc = 0, phase = 0, phaseT = 0, bacc = 0, oldFade = 0, rings = [];
    /* 塗りためる面（いまの輪）と、ひとつ前の輪の面 */
    var cw = c.canvas.width, ch = c.canvas.height;
    function layer() {
      var cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
      var x = cv.getContext('2d'); x.setTransform(cw / W, 0, 0, ch / H, 0, 0);
      return { cv: cv, x: x };
    }
    var map = layer(), old = layer();
    var mgx = W * 0.03 + RR * 0.6, mgy = H * 0.03 + RR * 0.6;

    function start() {
      var cx = W * S.rand(0.4, 0.6), cy = H * S.rand(0.4, 0.6), r0 = Math.min(W, H) * 0.13, m = Math.round(r0 * 6.2832 / L);
      var p1 = S.rand(0, 6.28), p2 = S.rand(0, 6.28);
      n = m;
      for (var i = 0; i < m; i++) {
        var a = i / m * 6.2832, r = r0 * (1 + Math.sin(a * 5 + p1) * 0.1 + Math.sin(a * 3 + p2) * 0.12);
        X[i] = cx + Math.cos(a) * r; Y[i] = cy + Math.sin(a) * r; VX[i] = VY[i] = 0; HOT[i] = 0;
      }
      phase = 0; phaseT = 0;
    }
    function insertAfter(i) {
      if (n >= CAP) return;
      var j = i + 1 === n ? 0 : i + 1, mx = (X[i] + X[j]) * 0.5, my = (Y[i] + Y[j]) * 0.5, h = HOT[i];
      X.copyWithin(i + 2, i + 1, n); Y.copyWithin(i + 2, i + 1, n); VX.copyWithin(i + 2, i + 1, n); VY.copyWithin(i + 2, i + 1, n); HOT.copyWithin(i + 2, i + 1, n);
      X[i + 1] = mx; Y[i + 1] = my; VX[i + 1] = VY[i + 1] = 0; HOT[i + 1] = h;
      n++;
    }
    /* 1 歩: 隣とは引き合い、近くの別の点とは押し合い、ところどころで点が増えて長くなる */
    function step(births) {
      var i, k, ptrs = S.ptr;
      head.fill(-1);
      for (i = 0; i < n; i++) {
        var gx = (X[i] / RR) | 0, gy = (Y[i] / RR) | 0;
        if (gx < 0) gx = 0; else if (gx >= GW) gx = GW - 1;
        if (gy < 0) gy = 0; else if (gy >= GH) gy = GH - 1;
        k = gy * GW + gx; nxt[i] = head[k]; head[k] = i;
      }
      var kr = (0.22 + S.k.fold * 0.3) * 1.6, R2 = RR * RR, PR = 95 * unit;
      for (i = 0; i < n; i++) {
        var x = X[i], y = Y[i], a = i === 0 ? n - 1 : i - 1, b = i === n - 1 ? 0 : i + 1;
        var fx = ((X[a] + X[b]) * 0.5 - x) * 0.45, fy = ((Y[a] + Y[b]) * 0.5 - y) * 0.45;
        var cgx = (x / RR) | 0, cgy = (y / RR) | 0;
        for (var oy = -1; oy <= 1; oy++) {
          var yy = cgy + oy;
          if (yy < 0 || yy >= GH) continue;
          for (var ox = -1; ox <= 1; ox++) {
            var xx = cgx + ox;
            if (xx < 0 || xx >= GW) continue;
            for (var j = head[yy * GW + xx]; j >= 0; j = nxt[j]) {
              if (j === i || j === a || j === b) continue;
              var dx = x - X[j], dy = y - Y[j], d2 = dx * dx + dy * dy;
              if (d2 >= R2 || d2 < 1e-6) continue;
              var d = Math.sqrt(d2), f = (RR - d) / RR * kr / d;
              fx += dx * f; fy += dy * f;
            }
          }
        }
        /* 画面の端からは、やわらかく押し戻される */
        if (x < mgx) fx += (mgx - x) * 0.08; else if (x > W - mgx) fx -= (x - W + mgx) * 0.08;
        if (y < mgy) fy += (mgy - y) * 0.08; else if (y > H - mgy) fy -= (y - H + mgy) * 0.08;
        /* 指のまわりの線は外へ押され、熱を持ってよく伸びる。押しすぎて線どうしを交わらせない */
        for (k = 0; k < ptrs.length; k++) {
          var qx = x - ptrs[k].x, qy = y - ptrs[k].y, q2 = qx * qx + qy * qy;
          if (q2 > PR * PR * 5) continue;
          var qd = Math.sqrt(q2) + 1e-3;
          if (qd < PR) { var pf = (1 - qd / PR) * 3 + 0.4; fx += qx / qd * pf; fy += qy / qd * pf; HOT[i] = 1; }
          else if (HOT[i] < 0.55) HOT[i] = 0.55;
        }
        TX[i] = fx; TY[i] = fy;
      }
      for (i = 0; i < n; i++) {
        VX[i] = (VX[i] + TX[i]) * 0.5; VY[i] = (VY[i] + TY[i]) * 0.5;
        var sp = VX[i] * VX[i] + VY[i] * VY[i], cap = HOT[i] > 0.9 ? 2.3 : 1.3;
        if (sp > cap * cap) { sp = cap / Math.sqrt(sp); VX[i] *= sp; VY[i] *= sp; }
        X[i] += VX[i]; Y[i] += VY[i];
        if (HOT[i] > 0) HOT[i] = HOT[i] > 0.006 ? HOT[i] - 0.006 : 0;
      }
      if (phase !== 0) return;
      for (i = n - 1; i >= 0; i--) {
        var i2 = i === n - 1 ? 0 : i + 1, ex = X[i2] - X[i], ey = Y[i2] - Y[i];
        if (ex * ex + ey * ey > L * L * 2.1) insertAfter(i);
      }
      bacc += births;
      while (bacc >= 1) {
        bacc -= 1;
        var r = (Math.random() * n) | 0;
        /* 熱を持った区間に当たるまで、何度か引き直す */
        for (k = 0; k < 3 && HOT[r] < 0.2 && Math.random() < 0.5; k++) r = (Math.random() * n) | 0;
        insertAfter(r);
        if (HOT[r] > 0.2) insertAfter(r);
      }
    }
    /* いまの輪の内側を「いま」の色で、すでに塗ってある色の下に塗る。輪の外に出た分は消す */
    function paint() {
      var m = map.x, i;
      m.beginPath(); m.moveTo(X[0], Y[0]);
      for (i = 1; i < n; i++) m.lineTo(X[i], Y[i]);
      m.closePath();
      m.globalCompositeOperation = 'destination-in'; m.fillStyle = 'rgb(0,0,0)'; m.fill();
      m.globalCompositeOperation = 'destination-over';
      var ph = T * 0.6;
      m.fillStyle = 'rgb(' + Math.round(127.5 + 127 * Math.cos(ph)) + ',' + Math.round(127.5 + 127 * Math.sin(ph)) + ',' + Math.round((T / 120 % 1) * 255) + ')';
      m.fill();
    }
    function restart() {
      /* いまの石は奥へ回って、ゆっくり薄れる */
      var t = old; old = map; map = t;
      map.x.globalCompositeOperation = 'source-over'; map.x.clearRect(0, 0, W, H);
      oldFade = 1;
      OX.set(X.subarray(0, n)); OY.set(Y.subarray(0, n)); on = n; oFade = 1;
      start();
      S.ping(W / 2, H / 2, 0.35);
    }

    /* 開いたときからひだが見えるよう、先に育てておく */
    start();
    for (var q = 0; q < 360; q++) { T += 1 / 24; step(3.4); if (q % 5 === 4) paint(); }

    return {
      frame: function (dt) {
        var i, j;
        T += dt;
        acc += dt * 60;
        var steps = Math.min(3, acc | 0);
        acc -= steps; if (acc > 3) acc = 0;
        var rate = (8 + S.k.grow * 30) * (n < 700 ? 3 : 1) / 60;
        for (i = 0; i < steps; i++) step(rate);
        paint();
        phaseT += dt;
        if (phase === 0 && (n > CAP - 260 || phaseT > 78)) { phase = 1; phaseT = 0; }
        else if (phase === 1 && phaseT > 5) restart();

        /* データの面: 奥に前の石、手前にいまの石 */
        if (oldFade > 0) {
          oldFade = Math.max(0, oldFade - dt / 14);
          c.globalAlpha = oldFade * oldFade; c.drawImage(old.cv, 0, 0, W, H); c.globalAlpha = 1;
        }
        c.drawImage(map.cv, 0, 0, W, H);

        /* 輪そのもの: 熱を持ったところほど白く光る */
        var warm = S.pal[5], hot = S.pal[6], lw = 2.4 * unit, col = [0, 0, 0];
        for (i = 0; i < n; i++) {
          j = i === n - 1 ? 0 : i + 1;
          var h = HOT[i];
          col[0] = warm[0] + (hot[0] - warm[0]) * h; col[1] = warm[1] + (hot[1] - warm[1]) * h; col[2] = warm[2] + (hot[2] - warm[2]) * h;
          g.line(X[i], Y[i], X[j], Y[j], lw * (1 + h * 0.5), col, 0.42 + h * 0.4);
        }
        if (oFade > 0) {
          oFade = Math.max(0, oFade - dt / 2.5);
          for (i = 0; i < on; i++) { j = i === on - 1 ? 0 : i + 1; g.line(OX[i], OY[i], OX[j], OY[j], lw, warm, 0.4 * oFade); }
        }
        /* 触ったところから広がる輪 */
        for (i = rings.length - 1; i >= 0; i--) {
          var rg = rings[i]; rg.t += dt;
          var ra = 1 - rg.t / 1.3;
          if (ra <= 0) { rings.splice(i, 1); continue; }
          var rr = (20 + rg.t * 150) * unit, px = rg.x + rr, py = rg.y;
          for (j = 1; j <= 40; j++) {
            var an = j / 40 * 6.2832, nx = rg.x + Math.cos(an) * rr, ny = rg.y + Math.sin(an) * rr;
            g.line(px, py, nx, ny, 2 * unit, hot, 0.5 * ra * ra);
            px = nx; py = ny;
          }
        }
        for (i = 0; i < S.ptr.length; i++) g.dot(S.ptr[i].x, S.ptr[i].y, 70 * unit, warm, 0.1);
      },
      uniforms: function () { return { uNow: T / 120 % 1 }; },
      down: function (p) { rings.push({ x: p.x, y: p.y, t: 0 }); if (rings.length > 8) rings.shift(); },
      drag: function (p) {
        var r = rings[rings.length - 1];
        if (!r || Math.hypot(p.x - r.x, p.y - r.y) > 110 * unit) { rings.push({ x: p.x, y: p.y, t: 0.25 }); if (rings.length > 8) rings.shift(); }
      },
      set: function (k) { if (k === 'fresh' && phase === 0 && n > 200) { phase = 1; phaseT = 4.2; } }
    };
  }
});
