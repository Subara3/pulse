/* FOURIER — 円の上で円が回り、先端が図形を描く。図形は少しずつ回した紙の花びらのように
   2D の面で何重にも重ね、その上に円と腕と、ペン先のなぞった線を光の層で置く */
PULSE.piece('fourier', {
  /*     0 地      1 紫の地    2 青紫     3 赤紫     4 金       5 白       6 影 */
  pal: ['#06030d', '#110720', '#5a3df0', '#ff46c0', '#ffcf70', '#fff2fb', '#030108'],
  ink: true,
  look: { bloom: 1.0, thr: 0.5, grain: 0.03, vig: 0.38 },
  music: { mood: 'glass', touch: 'keys' },
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.35 },
    { k: 'circles', label: 'CIRCLES', v: 0.7 },
    { k: 'look', opts: ['ARMS', 'TRACE'] }
  ],
  frag: `
uniform vec3 uTip;    // ペン先 x, y（CSS px）と明るさ
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float r = length(p);
  /* 紫のもやと、うっすら見える輪 */
  vec3 c = uPal[2] * .05 * fbm2(p * 1.1 + vec2(uT * .02, -uT * .013)) + uPal[3] * .03 * fbm2(p * 1.7 - uT * .017 + 5.);
  float ring = smoothstep(.02, 0., abs(fract(r * 4. - uT * .01) - .5)) * smoothstep(2.4, .2, r);
  c += uPal[2] * ring * .07;
  vec2 d = xy - uTip.xy;
  c += uPal[3] * uTip.z * .16 * exp(-dot(d, d) / 26000.);
  d = xy - uPtr.xy;
  c += uPal[4] * uPtr.w * .1 * exp(-dot(d, d) / 16000.);
  return vec4(c, 0.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, pal = S.pal, CX = W / 2, CY = H / 2, TAU = Math.PI * 2;
    var view = { s: 300, cx: 0, cy: 0, init: false };
    /* 係数は k = -K..K の複素数 */
    var K = 64, NK = 2 * K + 1;
    var curR = new Float64Array(NK), curI = new Float64Array(NK);
    var fromR = new Float64Array(NK), fromI = new Float64Array(NK), toR = new Float64Array(NK), toI = new Float64Array(NK);
    var morph = 1, morphDur = 9, hold = 30, userShape = false, shapeNo = Math.floor(Math.random() * 10);
    var SYM = [5, 7, 6, 8, 5, 9, 6, 7, 4, 8];
    /* m 回対称の花: k ≡ 1 (mod m) の項だけを使う */
    function flower(outR, outI) {
      outR.fill(0); outI.fill(0);
      var m = SYM[shapeNo % SYM.length]; shapeNo++;
      var base = Math.random() * TAU;
      function put(k, a, flip) {
        if (k < -K || k > K) return;
        var ph = base * (1 - k) + (flip ? Math.PI : 0);
        outR[k + K] += a * Math.cos(ph); outI[k + K] += a * Math.sin(ph);
      }
      put(1, 0.6, false);
      var am = (0.7 + Math.random() * 0.55) / m, fl = Math.random() < 0.5;
      put(1 - m, am, fl);
      put(1 + m, am * (0.35 + Math.random() * 0.5), Math.random() < 0.5 ? fl : !fl);
      if (Math.random() < 0.65) put(1 - 2 * m, (0.03 + Math.random() * 0.09) / m, Math.random() < 0.5);
      if (Math.random() < 0.35) put(1 + 2 * m, (0.04 + Math.random() * 0.1) / m, Math.random() < 0.5);
    }
    /* 円の並び順は、移り変わりの前後で大きいほうの半径で決める（途中で順番が入れ替わらない） */
    var order = [], amp = new Float64Array(NK), nTerm = 1;
    for (var k0 = -K; k0 <= K; k0++) order.push(k0);
    function sortTerms() {
      for (var i = 0; i < NK; i++) amp[i] = Math.max(fromR[i] * fromR[i] + fromI[i] * fromI[i], toR[i] * toR[i] + toI[i] * toI[i]);
      order.sort(function (a, b) { return a === 0 ? -1 : b === 0 ? 1 : amp[b + K] - amp[a + K]; });
      nTerm = 1;
      while (nTerm < NK && amp[order[nTerm] + K] > 1e-8) nTerm++;
    }
    var cut = -1, ghostA = 0;
    function startMorph(dur) {
      fromR.set(curR); fromI.set(curI);
      morph = 0; morphDur = dur; sortTerms();
      cut = phase; ghostA = 1;
    }
    var ev = [0, 0];
    function evalAt(ss, n) {
      var x = 0, y = 0;
      for (var i = 0; i < n; i++) {
        var k = order[i], r = curR[k + K], im = curI[k + K], th = TAU * k * ss, c = Math.cos(th), sn = Math.sin(th);
        x += r * c - im * sn; y += r * sn + im * c;
      }
      ev[0] = x; ev[1] = y;
    }
    /* 押したところへ線が引き寄せられる */
    var pk = { x: 0, y: 0, a: 0, hold: false, id: -1 }, wq = [0, 0];
    function wp(X, Y) {
      if (pk.a > 0.002) {
        var dx = pk.x - X, dy = pk.y - Y, e = Math.exp(-(dx * dx + dy * dy) / 44000) * 0.8 * pk.a;
        X += dx * e; Y += dy * e;
      }
      wq[0] = X; wq[1] = Y;
    }
    var DN = 240, OX = new Float32Array(DN + 1), OY = new Float32Array(DN + 1);
    var TN = 2048, TX = new Float32Array(TN), TY = new Float32Array(TN), TP = new Float32Array(TN), th = 0, tn = 0;
    var s = 0.5, phase = 0.5, keep = 0.92, echoT = Math.random() * 30, draftA = 1;
    var col = [0, 0, 0], tip = [CX, CY, 1];
    function mixTo(i, j, t, m) { for (var q = 0; q < 3; q++) col[q] = (pal[i][q] + (pal[j][q] - pal[i][q]) * t) * m; }
    /* 火花 */
    var PN = 90, px = new Float32Array(PN), py = new Float32Array(PN), pvx = new Float32Array(PN), pvy = new Float32Array(PN), pl = new Float32Array(PN), pi = 0;
    var stroke = null;

    flower(toR, toI); curR.set(toR); curI.set(toI); fromR.set(toR); fromI.set(toI); sortTerms();
    /* 最初の半周は描いた状態で始める */
    (function () {
      for (var i = 0; i < 420; i++) { evalAt(i / 840, nTerm); TX[i] = ev[0]; TY[i] = ev[1]; TP[i] = i / 840; }
      th = 420; tn = 420;
    })();

    function fromStroke(pts) {
      /* 弧の長さで 256 点に取り直し、閉じた線としてフーリエ変換する */
      var N = 256, len = [0], i;
      for (i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      var last = pts.length - 1, closeLen = Math.hypot(pts[0][0] - pts[last][0], pts[0][1] - pts[last][1]);
      var total = len[last] + closeLen, zx = new Float64Array(N), zy = new Float64Array(N), seg = 0;
      for (var n = 0; n < N; n++) {
        var d = total * n / N;
        if (d >= len[last]) {
          var f = closeLen > 0 ? (d - len[last]) / closeLen : 0;
          zx[n] = pts[last][0] + (pts[0][0] - pts[last][0]) * f; zy[n] = pts[last][1] + (pts[0][1] - pts[last][1]) * f;
        } else {
          while (len[seg + 1] < d) seg++;
          var f2 = (d - len[seg]) / Math.max(1e-6, len[seg + 1] - len[seg]);
          zx[n] = pts[seg][0] + (pts[seg + 1][0] - pts[seg][0]) * f2; zy[n] = pts[seg][1] + (pts[seg + 1][1] - pts[seg][1]) * f2;
        }
        zx[n] = (zx[n] - CX) / view.s + view.cx; zy[n] = (zy[n] - CY) / view.s + view.cy;
      }
      for (var k = -K; k <= K; k++) {
        var sr = 0, si = 0;
        for (var m = 0; m < N; m++) {
          var t2 = -TAU * k * m / N, c = Math.cos(t2), s2 = Math.sin(t2);
          sr += zx[m] * c - zy[m] * s2; si += zx[m] * s2 + zy[m] * c;
        }
        toR[k + K] = sr / N; toI[k + K] = si / N;
      }
    }

    return {
      frame: function (dt) {
        var i, j, q, speed = 1 / (26 - S.k.speed * 20), nC = Math.round(3 + Math.pow(S.k.circles, 1.6) * 60);
        /* 描いた線へ形が移りきるまでは、ペンを止めて待つ */
        var still = userShape && morph < 1;
        if (!still) { s = (s + dt * speed) % 1; phase += dt * speed; }
        echoT += dt;
        pk.a = pk.hold ? Math.min(1, pk.a + dt * 7) : pk.a * Math.exp(-dt * 1.5);
        if (morph < 1) {
          morph = Math.min(1, morph + dt / morphDur);
          var e = morph * morph * (3 - 2 * morph);
          for (i = 0; i < NK; i++) { curR[i] = fromR[i] + (toR[i] - fromR[i]) * e; curI[i] = fromI[i] + (toI[i] - fromI[i]) * e; }
        } else {
          hold -= dt;
          if (hold <= 0) {
            flower(toR, toI); startMorph(userShape ? 6 : 10);
            userShape = false; hold = 1.6 / speed;
            S.ping(CX, CY, 0.3);
          }
        }
        var n = Math.min(nTerm, nC + 1);

        /* 今の係数が描く図形の全体 */
        var bx0 = 1e9, bx1 = -1e9, by0 = 1e9, by1 = -1e9;
        for (j = 0; j <= DN; j++) {
          evalAt(j / DN, n);
          OX[j] = ev[0]; OY[j] = ev[1];
          if (ev[0] < bx0) bx0 = ev[0]; if (ev[0] > bx1) bx1 = ev[0];
          if (ev[1] < by0) by0 = ev[1]; if (ev[1] > by1) by1 = ev[1];
        }
        var bw = Math.max(0.05, bx1 - bx0), bh = Math.max(0.05, by1 - by0);
        var tgt = Math.min(H * 0.76 / bh, W * 0.88 / bw), fk = view.init ? Math.min(1, dt * 1.2) : 1;
        view.init = true;
        view.s += (tgt - view.s) * fk; view.cx += ((bx0 + bx1) / 2 - view.cx) * fk; view.cy += ((by0 + by1) / 2 - view.cy) * fk;
        var vs = view.s;
        for (j = 0; j <= DN; j++) { wp(CX + (OX[j] - view.cx) * vs, CY + (OY[j] - view.cy) * vs); OX[j] = wq[0]; OY[j] = wq[1]; }

        /* 同じ図形を、少しずつ大きさを変え、少しずつ回して重ねる。大きいものほど奥で暗く、芯に近いほど金に光る */
        var tw = 0.13 * Math.sin(echoT * 0.21) + 0.05 * Math.sin(echoT * 0.083 + 1), cx2 = S.c;
        var reach = Math.min(bw, bh) * vs * 0.5, diag = Math.hypot(W, H) * 0.5, gTop = -Math.min(13, Math.ceil(Math.log(diag / reach) / 0.15) + 2);
        cx2.lineJoin = 'round';
        for (var gI = gTop; gI <= 15; gI++) {
          var sc = Math.exp(-0.15 * gI), an2 = tw * gI, ca = Math.cos(an2) * sc, sa = Math.sin(an2) * sc;
          var R0 = Math.max(bw, bh) * vs * 0.55 * sc, dp = gI < 0 ? gI / gTop : 0, t0 = Math.max(0, gI) / 15;
          cx2.beginPath();
          for (j = 0; j < DN; j += 1) {
            var x1 = CX + (OX[j] - CX) * ca - (OY[j] - CY) * sa, y1 = CY + (OX[j] - CX) * sa + (OY[j] - CY) * ca;
            if (j) cx2.lineTo(x1, y1); else cx2.moveTo(x1, y1);
          }
          cx2.closePath();
          /* 影: ずらして暗く塗る */
          cx2.save(); cx2.translate(3 + 5 * sc, 5 + 8 * sc); cx2.fillStyle = S.col(6, 0.5); cx2.fill(); cx2.restore();
          /* 息をするように、明るさの波が芯から外へ渡る */
          var wv = 0.5 + 0.5 * Math.sin(gI * 0.75 - echoT * 0.7), gr = cx2.createLinearGradient(CX - R0 * 0.7, CY - R0 * 0.7, CX + R0 * 0.7, CY + R0 * 0.7);
          if (gI < 0) {
            gr.addColorStop(0, S.mixc(2, 0, 0.42 + 0.5 * dp - 0.12 * wv, 1)); gr.addColorStop(1, S.mixc(1, 0, 0.3 + 0.6 * dp, 1));
          } else if (t0 < 0.55) {
            var h1 = t0 / 0.55;
            gr.addColorStop(0, S.mixc(2, 3, h1 * 0.85 + 0.12 * wv, 1)); gr.addColorStop(1, S.mixc(1, 3, 0.18 + 0.4 * h1 + 0.1 * wv, 1));
          } else {
            var h2 = (t0 - 0.55) / 0.45;
            gr.addColorStop(0, S.mixc(3, 4, 0.15 + 0.7 * h2 + 0.12 * wv, 1)); gr.addColorStop(1, S.mixc(1, 3, 0.6 + 0.4 * h2, 1));
          }
          cx2.fillStyle = gr; cx2.fill();
          cx2.lineWidth = Math.max(0.8, 1.6 * Math.sqrt(sc)); cx2.strokeStyle = gI < 0 ? S.mixc(2, 3, 0.2, 0.55 * (1 - dp) + 0.08) : S.mixc(3, 4, t0, 0.35 + 0.35 * wv);
          cx2.stroke();
        }
        /* 下書きの輪郭。つままれている間は赤紫に光る */
        draftA += ((morph < 1 ? 0.25 : 1) - draftA) * Math.min(1, dt * 2.4);
        mixTo(2, 3, 0.25 + 0.75 * pk.a, 1 + pk.a);
        for (j = 1; j <= DN; j++) g.seg(OX[j - 1], OY[j - 1], OX[j], OY[j], 1.6 + pk.a * 1.6, col, 0.55 * draftA + 0.4 * pk.a, 0.3);

        /* ペン先がなぞった跡: 新しいほど白く、古いほど青紫に沈む */
        evalAt(s, n);
        var penX = ev[0], penY = ev[1];
        if (!still) { TX[th] = penX; TY[th] = penY; TP[th] = phase; th = (th + 1) % TN; if (tn < TN) tn++; }
        keep += ((morph < 1 ? 0.3 : 0.92) - keep) * Math.min(1, dt * 0.8);
        ghostA = Math.max(0, ghostA - dt / 1.1);
        var first = true, lx = 0, ly = 0, old = false;
        for (i = tn - 1; i >= 0; i--) {
          q = (th - 1 - i + TN * 2) % TN;
          var u = (phase - TP[q]) / keep;
          if (u > 1) continue;
          if (userShape && old && TP[q] > cut) first = true;   // 前の形の跡と、描いた線の跡はつながない
          old = TP[q] <= cut;
          wp(CX + (TX[q] - view.cx) * vs, CY + (TY[q] - view.cy) * vs);
          if (!first) {
            var fade = (1 - u) * (TP[q] < cut ? ghostA : 1);
            if (fade > 0.004) {
              if (u < 0.1) mixTo(5, 3, u / 0.1, 1.5); else mixTo(3, 2, (u - 0.1) / 0.9, 1.3);
              g.seg(lx, ly, wq[0], wq[1], 9, col, 0.1 * fade, 1);
              g.seg(lx, ly, wq[0], wq[1], 2.4 + 1.6 * (1 - u), col, 0.25 + 0.75 * fade, 0.25);
            }
          }
          lx = wq[0]; ly = wq[1]; first = false;
        }
        wp(CX + (penX - view.cx) * vs, CY + (penY - view.cy) * vs);
        var tx = wq[0], ty = wq[1];

        /* 円と腕。少し前の腕も薄く残して、動きを見せる */
        if (S.k.look === 0) {
          for (var gh = 5; gh >= 0; gh--) {
            var ss = s - gh * 0.0035, x = CX + (curR[K] - view.cx) * vs, y = CY + (curI[K] - view.cy) * vs;
            wp(x, y); var jx = wq[0], jy = wq[1];
            for (var c = 1; c < n; c++) {
              var kk = order[c], r = curR[kk + K], im = curI[kk + K], rad = Math.hypot(r, im) * vs;
              if (gh === 0 && rad > 3) {
                g.dot(jx, jy, rad * 1.02, pal[4], 0.05, 0.1);
                var seg = Math.max(18, Math.min(72, Math.round(rad * 0.45))), cxp = jx + rad, cyp = jy;
                for (j = 1; j <= seg; j++) {
                  var an = TAU * j / seg, nx = jx + Math.cos(an) * rad, ny = jy + Math.sin(an) * rad;
                  g.seg(cxp, cyp, nx, ny, 1.8, pal[4], 0.55, 0.2);
                  cxp = nx; cyp = ny;
                }
              }
              var t3 = TAU * kk * ss, co = Math.cos(t3), sn = Math.sin(t3);
              x += (r * co - im * sn) * vs; y += (r * sn + im * co) * vs;
              wp(x, y);
              if (gh === 0) { g.line(jx, jy, wq[0], wq[1], 3, pal[4], 0.62, 0.15); if (rad > 4) g.dot(jx, jy, 5, pal[4], 0.8, 0.2); }
              else if (rad > 6) g.line(jx, jy, wq[0], wq[1], 1.4, pal[4], 0.16 * (1 - gh / 6));
              jx = wq[0]; jy = wq[1];
            }
          }
        }
        /* ペン先と火花 */
        g.dot(tx, ty, 30, pal[3], 0.22); g.dot(tx, ty, 5, pal[5], 1, 0.4);
        tip[0] = tx; tip[1] = ty;
        if (Math.random() < dt * 26) {
          var pa = Math.random() * TAU, pv = 10 + Math.random() * 40;
          px[pi] = tx; py[pi] = ty; pvx[pi] = Math.cos(pa) * pv; pvy[pi] = Math.sin(pa) * pv; pl[pi] = 1; pi = (pi + 1) % PN;
        }
        for (i = 0; i < PN; i++) {
          if (pl[i] <= 0) continue;
          pl[i] -= dt * 0.9; px[i] += pvx[i] * dt; py[i] += pvy[i] * dt; pvx[i] *= 1 - dt * 1.5; pvy[i] *= 1 - dt * 1.5;
          g.dot(px[i], py[i], 1.8, pal[i % 2 ? 4 : 3], pl[i] * 0.8);
        }
        /* 指で描いている線 */
        if (stroke && stroke.length > 1) {
          for (j = 1; j < stroke.length; j++) {
            g.seg(stroke[j - 1][0], stroke[j - 1][1], stroke[j][0], stroke[j][1], 10, pal[4], 0.14, 1);
            g.seg(stroke[j - 1][0], stroke[j - 1][1], stroke[j][0], stroke[j][1], 3, pal[4], 1, 0.3);
          }
        }
      },
      uniforms: function () { return { uTip: tip }; },
      down: function (p) {
        if (stroke) return;
        stroke = [[p.x, p.y]]; stroke.id = p.id;
        pk.x = p.x; pk.y = p.y; pk.a = Math.max(pk.a, 0.5); pk.hold = true;
      },
      drag: function (p) {
        if (!stroke || stroke.id !== p.id) return;
        var l = stroke[stroke.length - 1];
        if (Math.hypot(p.x - l[0], p.y - l[1]) < 3) return;
        if (stroke.length < 1500) stroke.push([p.x, p.y]);
        /* 線を描き始めたら、引き寄せはやめる */
        if (stroke.length > 6) pk.hold = false;
      },
      up: function (p) {
        if (!stroke || stroke.id !== p.id) return;
        var pts = stroke, span = 0, i; stroke = null; pk.hold = false;
        var speed = 1 / (26 - S.k.speed * 20);
        for (i = 1; i < pts.length; i++) span += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        if (pts.length > 8 && span > 80) {
          /* 閉じていない線は、戻りを横へふくらませて、葉のような閉じた形にする */
          var last = pts.length - 1, gap = Math.hypot(pts[0][0] - pts[last][0], pts[0][1] - pts[last][1]);
          if (gap > span * 0.2) {
            var nx = -(pts[last][1] - pts[0][1]) * 0.42, ny = (pts[last][0] - pts[0][0]) * 0.42, back = [];
            for (var j = last - 1; j > 0; j--) { var bl = Math.sin(Math.PI * j / last); back.push([pts[j][0] + nx * bl, pts[j][1] + ny * bl]); }
            pts = pts.concat(back);
          }
          fromStroke(pts); startMorph(0.9);
          s = 0; userShape = true; hold = 2 / speed;   // 描いた線は 2 周なぞってから花に戻る
        } else {
          /* 軽く触っただけなら、次の花へ移る */
          flower(toR, toI); startMorph(4);
          userShape = false; hold = 2 / speed;
        }
      }
    };
  }
});
