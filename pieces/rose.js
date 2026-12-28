/* ROSE — バラ曲線の上を一定の角度ずつ進んだ点を、まっすぐな線で順に結ぶ。花びらの面はシェーダー、網目と光の粒は光の層 */
PULSE.piece('rose', {
  pal: ['#090205', '#2b0714', '#b5123f', '#ff4f7b', '#ffb3c1', '#ffe2a8'],
  look: { bloom: 0.9, thr: 0.55, grain: 0.04, vig: 0.4 },
  music: { mood: 'warm', touch: 'chime' },
  ctl: [
    { k: 'pace', label: 'PACE', v: 0.4 },
    { k: 'mesh', label: 'MESH', v: 0.6 },
    { k: 'next', label: 'NEXT', act: true }
  ],
  frag: `
uniform vec2 uCtr;    // 花の中心（CSS px）
uniform vec2 uRad;    // 花の横と縦の半径（CSS px）
uniform vec3 uRose;   // 花びらの数を決める n, 濃さ, n が奇数なら 1
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 q = (xy - uCtr) / uRad;
  float rr = length(q), th = atan(q.y, q.x);
  float s = sin(uRose.x * th);
  float pet = mix(abs(s), max(s, 0.), uRose.z);
  float f = rr / max(pet, 1e-3);
  float inside = smoothstep(1.03, .94, f);
  /* 花びら: 付け根は暗く、縁へ行くほど明るい。布のようなむらを少し */
  float nap = .75 + .5 * fbm2(q * 5. + 2.);
  vec3 c = uPal[2] * inside * (.05 + .4 * pow(sat(f), 2.5)) * nap;
  c += uPal[3] * inside * pow(sat(f), 9.) * .28;
  /* 花びらの外へにじむ光と、芯の灯り */
  /* 花の形をした薄い輪が、外へゆっくり広がっていく */
  float e = max(rr - pet, 0.);
  c += uPal[2] * (1. - inside) * (exp(-e * 7.) * .1 + pow(.5 + .5 * cos(e * 13. - uT * .35), 3.) * exp(-e * .9) * .15);
  c += uPal[5] * exp(-rr * rr / .006) * .3 + uPal[3] * exp(-rr * rr / .06) * .08;
  vec2 d = xy - uPtr.xy;
  c += uPal[4] * exp(-dot(d, d) / 9000.) * uPtr.w * .07;
  return vec4(c * uRose.y, 0.);
}`,
  make: function (S) {
    var g = S.g, W = S.W, H = S.H, cx = W / 2, cy = H / 2, RAD = Math.PI / 180;
    /* 横長でも縦長でも画面いっぱいに描く。縦横の伸ばし方の差は 1.5 倍まで */
    var rx = Math.min(W * 0.47, H * 0.47 * 1.5), ry = Math.min(H * 0.46, W * 0.47 * 1.5);
    /* r = sin(nθ) の上を d 度ずつ進む */
    var FIG = [[6, 71], [2, 39], [3, 47], [4, 31], [5, 97], [3, 101], [2, 29], [4, 83]];
    var fi = Math.floor(S.rand(0, FIG.length)), n = FIG[fi][0], d0 = FIG[fi][1];
    var fade = 0.6, fadeTo = 1, tau = S.rand(0, 60), turn = 0;
    var PX = new Float32Array(361), PY = new Float32Array(361), CL = new Float32Array(360 * 3);
    var dents = [], col = [0, 0, 0], hotc = [0, 0, 0], out = [0, 0, 0];
    var uCtr = [cx, cy], uRad = [rx, ry], uRose = [n, 1, n % 2];
    var R = Math.max(110, Math.min(W, H) * 0.2);

    /* 線の色: 進むにつれて 深紅 → 薔薇色 → 淡い桃色 → 深紅 と一周する */
    for (var k = 0; k < 360; k++) {
      var t = k / 360 * 3, c3 = t < 1 ? S.mix(2, 3, t) : t < 2 ? S.mix(3, 4, t - 1) : S.mix(4, 2, t - 2);
      CL.set(c3, k * 3);
    }
    /* 指のまわりの点は外へ押しのけられる。out = 動いたあとの x, y と、明るくする量 */
    function push(x, y) {
      var ox = 0, oy = 0, b = 0;
      for (var i = 0; i < dents.length; i++) {
        var q = dents[i], vx = x - q.x, vy = y - q.y, d2 = vx * vx + vy * vy;
        if (d2 >= R * R) continue;
        var dd = Math.sqrt(d2) || 1, u = 1 - dd / R, m = u * u * q.s;
        ox += vx / dd * m * R * 0.5; oy += vy / dd * m * R * 0.5; b += m;
      }
      /* いくつ重なっても、押しのける量は 1 か所ぶんを超えない */
      var l = Math.hypot(ox, oy), mx = R * 0.5;
      if (l > mx) { ox *= mx / l; oy *= mx / l; }
      out[0] = x + ox; out[1] = y + oy; out[2] = b > 1 ? 1 : b;
    }
    function chord(x0, y0, x1, y1, a, w, hot) {
      if (!dents.length) {
        g.line(x0, y0, x1, y1, 7, col, a * 0.13, 1);
        g.line(x0, y0, x1, y1, w, hot > 0 ? hotc : col, a);
        return;
      }
      /* 細かく刻んでから曲げる */
      var len = Math.hypot(x1 - x0, y1 - y0), m = Math.max(1, Math.min(22, Math.ceil(len / 34)));
      push(x0, y0);
      var ax = out[0], ay = out[1], ab = out[2];
      for (var i = 1; i <= m; i++) {
        push(x0 + (x1 - x0) * i / m, y0 + (y1 - y0) * i / m);
        var bx = out[0], by = out[1], bb = out[2], e = (ab + bb) * 0.5;
        g.line(ax, ay, bx, by, 7, col, a * 0.13, 1);
        if (e > 0.02) {
          var e2 = e * 0.6;
          hotc[0] = col[0] + (S.pal[5][0] - col[0]) * e2; hotc[1] = col[1] + (S.pal[5][1] - col[1]) * e2; hotc[2] = col[2] + (S.pal[5][2] - col[2]) * e2;
          g.line(ax, ay, bx, by, w + e * 1.1, hotc, a + e * 0.2);
        } else g.line(ax, ay, bx, by, w, col, a);
        ax = bx; ay = by; ab = bb;
      }
    }

    return {
      frame: function (dt) {
        var i, k;
        tau += dt * (0.3 + S.k.pace * 1.7); turn += dt;
        /* 形と形のあいだは、いちど薄くしてから次の形を濃くする */
        if (turn > 34) fadeTo = 0;
        if (fadeTo === 0 && fade < 0.03) { fi = (fi + 1) % FIG.length; n = FIG[fi][0]; d0 = FIG[fi][1]; fadeTo = 1; turn = 0; S.ping(cx, cy, 0.3); }
        fade += (fadeTo - fade) * Math.min(1, dt * (fadeTo ? 1.1 : 2.2));
        uRose[0] = n; uRose[1] = fade; uRose[2] = n % 2;
        /* 進む角度をごくわずかに揺らし続ける。あとの点ほど大きく動いて、網目が組み変わる */
        var d = d0 + 0.12 * Math.sin(tau * 0.1) + 0.04 * Math.sin(tau * 0.23 + 1.3);
        var sc = (0.9 + 0.1 * fade) * (1 + 0.012 * Math.sin(S.t * 0.4));
        uRad[0] = rx * sc; uRad[1] = ry * sc;
        for (k = 0; k <= 360; k++) {
          var th = k * d * RAD, r = Math.sin(n * th);
          PX[k] = cx + rx * sc * r * Math.cos(th); PY[k] = cy + ry * sc * r * Math.sin(th);
        }
        for (i = dents.length - 1; i >= 0; i--) {
          var q = dents[i];
          if (q.id >= 0) q.s += (1 - q.s) * Math.min(1, dt * 14);
          else { q.s -= dt * 0.85; if (q.s <= 0) dents.splice(i, 1); }
        }

        var mesh = 0.12 + S.k.mesh * 0.36, wk = (S.t * 4.5) % 360;
        /* 奥に、同じ網目を大きく薄く広げておく。ゆっくり回る */
        var BR = Math.hypot(W, H) * 0.62, ba = S.t * 0.012, bc = Math.cos(ba), bs = Math.sin(ba), bx0 = 0, by0 = 0;
        for (k = 0; k <= 360; k++) {
          var ux = (PX[k] - cx) / (rx * sc), uy = (PY[k] - cy) / (ry * sc), bx1 = cx + (ux * bc - uy * bs) * BR, by1 = cy + (ux * bs + uy * bc) * BR;
          if (k) g.line(bx0, by0, bx1, by1, 5, S.pal[2], 0.05 * fade, 1);
          bx0 = bx1; by0 = by1;
        }
        for (k = 0; k < 360; k++) {
          col[0] = CL[k * 3]; col[1] = CL[k * 3 + 1]; col[2] = CL[k * 3 + 2];
          var x0 = PX[k], y0 = PY[k], x1 = PX[k + 1], y1 = PY[k + 1], len = Math.hypot(x1 - x0, y1 - y0);
          /* 長い線は芯に重なるので薄く。いま結んでいる線のあたりは明るい */
          var a = mesh * Math.max(0.28, Math.min(1, 200 / (len + 1))) * fade, dk = (wk - k + 360) % 360, hot = dk < 18 ? 1 - dk / 18 : 0;
          if (hot > 0) {
            hotc[0] = col[0] + (S.pal[5][0] - col[0]) * hot; hotc[1] = col[1] + (S.pal[5][1] - col[1]) * hot; hotc[2] = col[2] + (S.pal[5][2] - col[2]) * hot;
            a += hot * 0.3 * fade;
          }
          chord(x0, y0, x1, y1, a, 1.4 + hot * 1.2, hot);
        }
        /* 曲線そのもの（花びらの縁）と、線の折れる点 */
        var N2 = 540, span = (n % 2 ? 1 : 2) * Math.PI, px = 0, py = 0;
        for (i = 0; i <= N2; i++) {
          var t2 = i / N2 * span, r2 = Math.sin(n * t2);
          if (dents.length) { push(cx + rx * sc * r2 * Math.cos(t2), cy + ry * sc * r2 * Math.sin(t2)); } else { out[0] = cx + rx * sc * r2 * Math.cos(t2); out[1] = cy + ry * sc * r2 * Math.sin(t2); }
          if (i) g.line(px, py, out[0], out[1], 2.4, S.pal[3], 0.55 * fade);
          px = out[0]; py = out[1];
        }
        for (k = 0; k < 360; k++) {
          if (dents.length) push(PX[k], PY[k]); else { out[0] = PX[k]; out[1] = PY[k]; }
          g.dot(out[0], out[1], 2.6, S.pal[4], 0.55 * fade, 0.5);
        }
        var wi = Math.floor(wk), wf = wk - wi;
        g.dot(PX[wi] + (PX[wi + 1] - PX[wi]) * wf, PY[wi] + (PY[wi + 1] - PY[wi]) * wf, 9, S.pal[5], 0.7 * fade);
        for (i = 0; i < S.ptr.length; i++) g.dot(S.ptr[i].x, S.ptr[i].y, 26, S.pal[5], 0.1);
      },
      uniforms: function () { return { uCtr: uCtr, uRad: uRad, uRose: uRose }; },
      down: function (p) { dents.push({ id: p.id, x: p.x, y: p.y, s: 0.25, lx: p.x, ly: p.y }); if (dents.length > 12) dents.shift(); },
      drag: function (p) {
        for (var i = 0; i < dents.length; i++) {
          var q = dents[i];
          if (q.id !== p.id) continue;
          q.x = p.x; q.y = p.y;
          /* 通った跡は、少しのあいだ曲がったまま残る */
          if (Math.hypot(p.x - q.lx, p.y - q.ly) > 64) { dents.unshift({ id: -1, x: q.lx, y: q.ly, s: 0.8 }); q.lx = p.x; q.ly = p.y; if (dents.length > 12) dents.splice(1, 1); }
          break;
        }
      },
      up: function (p) { for (var i = 0; i < dents.length; i++) if (dents[i].id === p.id) dents[i].id = -1; },
      set: function (k) { if (k === 'next') fadeTo = 0; }
    };
  }
});
