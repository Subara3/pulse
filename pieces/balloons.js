/* BALLOONS — 夕暮れの空に、杭に結ばれた風船の束。空はシェーダー、風船と糸は 2D キャンバス、照りは光の層で描く */
PULSE.piece('balloons', {
  pal: ['#070a1c', '#47285f', '#ff9466', '#ff4a5c', '#ffd23f', '#35d0ac', '#4aa2ff', '#fff3e0'],
  look: { bloom: 0.6, thr: 0.8, grain: 0.03, vig: 0.3, emit: 0.12 },
  music: { mood: 'warm', touch: 'soft' },
  ink: true,
  ctl: [
    { k: 'wind', label: 'WIND', v: 0.45 },
    { k: 'lift', label: 'LIFT', v: 0.5 },
    { k: 'free', label: 'FREE', act: true }
  ],
  frag: `
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float asp = uRes.x / uRes.y;
  /* 夕空: 上は藍、地平へ向かって紫から橙へ。日は左下に沈んだところ */
  vec3 c = mix(uPal[0], uPal[1] * .55, smoothstep(-.05, .72, uv.y));
  c = mix(c, uPal[2] * .62, pow(smoothstep(.42, 1.08, uv.y), 1.8));
  vec2 sp = vec2((uv.x - .27) * asp, uv.y - 1.03);
  c += uPal[4] * .3 * exp(-dot(sp, sp) * 9.) + uPal[3] * .16 * exp(-dot(sp, sp) * 1.6);
  /* 星: 上のほうにだけ */
  vec2 sg = xy / 46., si = floor(sg);
  vec2 so = h22(si) * .8 + .1;
  float st = smoothstep(.05, 0., length(fract(sg) - so)) * step(.72, h21(si + 7.)) * (.5 + .5 * sin(uT * (1. + h21(si) * 2.) + h21(si) * 40.));
  c += uPal[7] * st * .7 * smoothstep(.55, .05, uv.y);
  /* 雲: 横に長く、下から橙に照らされる */
  vec2 cq = vec2(p.x * .8 + uT * .014, p.y * 2.7);
  float cl = fbm2(cq + 3.), lit = fbm2(cq + vec2(.02, .09) + 3.);
  float cov = smoothstep(.5, .78, cl) * smoothstep(.02, .3, uv.y);
  vec3 cc = mix(uPal[1] * .42, mix(uPal[3], uPal[2], .6) * .8, sat((lit - cl) * 9. + .35) * smoothstep(.15, .9, uv.y));
  c = mix(c, cc, cov * .7);
  /* 遠くの丘 */
  float hill = .935 + .03 * fbm2(vec2(uv.x * asp * 2.2, 2.)) + .012 * n2(vec2(uv.x * asp * 40., 5.));
  c = mix(c, uPal[0] * .55, smoothstep(hill - .003, hill + .003, uv.y));
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, c = S.c, g = S.g;
    var SG = 8, S1 = SG + 1, MAXN = 150, FIXED = 1 / 60;
    var px = new Float32Array(MAXN * S1), py = new Float32Array(MAXN * S1), ox = new Float32Array(MAXN * S1), oy = new Float32Array(MAXN * S1);
    var R = new Float32Array(MAXN), R0 = new Float32Array(MAXN), Z = new Float32Array(MAXN), L = new Float32Array(MAXN);
    var GLOW = new Float32Array(MAXN), FREE = new Uint8Array(MAXN), GROW = new Float32Array(MAXN), COL = new Uint8Array(MAXN);
    var paint = [], order = [], anchors = [], grabs = {}, time = S.rand(0, 60), acc = 0, nextLoose = 5;
    var windK = 130 * Math.min(1, 1.3 * Math.pow(W / H, 1.5));   // 縦長では糸が長いぶん、風を弱める
    var scale = Math.max(0.6, Math.min(1.3, Math.sqrt(W * H) / 900));
    var K = Math.max(2, Math.min(7, Math.round(W / 250)));
    var N = Math.max(28, Math.min(MAXN, Math.round((W < H ? 0.3 : 0.36) * W * H / (Math.PI * 900 * scale * scale))));

    /* 色: 風船の色を、奥のものほど夕空の紫へ寄せる */
    function rgb(h) { var n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
    var P = S.hex.map(rgb), HUES = [3, 4, 5, 6, 3, 4, 5, 6, 7, 2];
    function mx(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
    function css(a, al) { return 'rgba(' + (a[0] | 0) + ',' + (a[1] | 0) + ',' + (a[2] | 0) + ',' + al + ')'; }
    function tint(i) {
      var z = Z[i], base = mx(P[COL[i]], P[1], (1 - z) * 0.42), k = 0.62 + 0.38 * z;
      base = [base[0] * k, base[1] * k, base[2] * k];
      paint[i] = {
        hi: css(mx(base, P[7], 0.62), 0.97), mid: css(base, 0.95), lo: css(mx(base, P[0], 0.55), 0.95),
        rim: css(mx(mx(base, P[0], 0.3), P[2], 0.3), 0.93), knot: css(mx(base, P[0], 0.4), 1),
        lin: [Math.pow(base[0] / 255, 2.2), Math.pow(base[1] / 255, 2.2), Math.pow(base[2] / 255, 2.2)]
      };
    }
    function place(i, ax, ay, len, r, spread) {
      L[i] = len; R0[i] = r; R[i] = r;
      var ang = -Math.PI / 2 + S.rand(-spread, spread), bx = ax + Math.cos(ang) * len, by = ay + Math.sin(ang) * len;
      for (var s = 0; s <= SG; s++) { var k = i * S1 + s, t = s / SG; px[k] = ox[k] = ax + (bx - ax) * t; py[k] = oy[k] = ay + (by - ay) * t; }
      FREE[i] = 0; GLOW[i] = 0; GROW[i] = 1;
      COL[i] = HUES[Math.floor(Math.random() * HUES.length)];
      tint(i);
    }
    function newLen(r) { return S.rand(0.3, 0.9) * H - r; }
    function newR() { return S.rand(24, 40) * scale; }

    /* 風: ゆっくり向きを変える基調 + 横切っていく突風の帯 */
    function windAt(x, y) {
      var base = 0.35 * Math.sin(time * 0.11) + 0.2 * Math.sin(time * 0.047 + 1.3), gs = 0;
      for (var n = 0; n < 3; n++) {
        var cc = ((time * (70 + n * 23) + n * 777) % (W + 900)) - 450, d = (x - cc) / (260 + n * 60);
        gs += Math.exp(-d * d) * (n === 0 ? 1 : n === 1 ? -1 : Math.sin(time * 0.05)) * (0.6 + 0.4 * Math.sin(time * 0.3 + n));
      }
      return (base + gs + 0.25 * Math.sin(y * 0.012 + time * 0.9) * Math.cos(x * 0.009 - time * 0.6)) * S.k.wind * windK;
    }
    function reborn(i) {
      var an = anchors[(Math.random() * anchors.length) | 0];
      place(i, an.x, an.y, newLen(R0[i]), newR(), 0.05);
      var b0 = i * S1;
      for (var s = 1; s <= SG; s++) { py[b0 + s] = oy[b0 + s] = an.y - s * 3; px[b0 + s] = ox[b0 + s] = an.x; }
      GROW[i] = 0; R[i] = R0[i] * 0.25;
    }
    function loosen() {
      for (var t = 0; t < 12; t++) {
        var i = (Math.random() * N) | 0, held = false;
        for (var id in grabs) if (grabs[id] === i) held = true;
        if (!FREE[i] && !held && GROW[i] >= 1) { FREE[i] = 1; S.ping(px[i * S1 + SG], py[i * S1 + SG], 0.3); return; }
      }
    }
    function step(dt) {
      time += dt;
      var up = 40 + S.k.lift * 110, dt2 = dt * dt, ptrs = S.ptr, i, s, k, q, id;
      for (i = 0; i < N; i++) {
        var b0 = i * S1;
        if (GROW[i] < 1) { GROW[i] = Math.min(1, GROW[i] + dt * 0.6); R[i] = R0[i] * (0.25 + 0.75 * GROW[i]); }
        for (s = FREE[i] ? 0 : 1; s <= SG; s++) {
          k = b0 + s;
          var vx = px[k] - ox[k], vy = py[k] - oy[k], isB = s === SG;
          var ax = (windAt(px[k], py[k]) - vx / dt) * (isB ? 0.9 : 1.4);
          var ay = isB ? -up * (0.7 + 0.6 * R[i] / R0[i] * GROW[i]) : 25;
          /* 指でなぞった流れに乗る */
          for (q = 0; q < ptrs.length; q++) {
            var pt = ptrs[q], dx = px[k] - pt.x, dy = py[k] - pt.y, d2 = dx * dx + dy * dy, rr = 170 * scale + 40;
            if (d2 < rr * rr) {
              var f = 1 - Math.sqrt(d2) / rr;
              var fvx = Math.max(-900, Math.min(900, pt.vx)), fvy = Math.max(-900, Math.min(900, pt.vy));
              ax += (fvx - vx / dt) * f * 6; ay += (fvy - vy / dt) * f * 6;
              if (isB && Math.abs(fvx) + Math.abs(fvy) > 60) GLOW[i] = Math.max(GLOW[i], f * 0.9);
            }
          }
          ox[k] = px[k]; oy[k] = py[k];
          px[k] += vx * (isB ? 0.985 : 0.95) + ax * dt2; py[k] += vy * (isB ? 0.985 : 0.95) + ay * dt2;
        }
      }
      /* つかんだ風船は指へ引かれる */
      for (id in grabs) {
        i = grabs[id];
        for (q = 0; q < ptrs.length; q++) if (ptrs[q].id == id) {
          k = i * S1 + SG; px[k] += (ptrs[q].x - px[k]) * 0.22; py[k] += (ptrs[q].y - py[k]) * 0.22; GLOW[i] = 1;
        }
      }
      for (var it = 0; it < 5; it++) {
        /* 糸の長さを保つ。杭は動かない、風船は重め */
        for (var j = 0; j < N; j++) {
          var seg = L[j] / SG, c0 = j * S1;
          for (q = 0; q < SG; q++) {
            var a = c0 + q, bb = a + 1, wa = (q === 0 && !FREE[j]) ? 0 : 1, wb = q + 1 === SG ? 0.35 : 1;
            var ddx = px[bb] - px[a], ddy = py[bb] - py[a], dd = Math.sqrt(ddx * ddx + ddy * ddy) || 1e-4;
            if (dd < seg && q + 1 < SG) continue;   // 糸はたるめる
            var diff = (dd - seg) / dd / (wa + wb);
            px[a] += ddx * diff * wa; py[a] += ddy * diff * wa; px[bb] -= ddx * diff * wb; py[bb] -= ddy * diff * wb;
          }
        }
        /* 風船どうしはぶつかって押し合う */
        for (var m = 0; m < N; m++) {
          var km = m * S1 + SG;
          for (var n = m + 1; n < N; n++) {
            var kn = n * S1 + SG, ex = px[kn] - px[km], ey = py[kn] - py[km], rs = (R[m] + R[n]) * 0.9;
            if (ex > rs || ex < -rs || ey > rs || ey < -rs) continue;
            var e2 = ex * ex + ey * ey;
            if (e2 >= rs * rs || e2 < 1e-6) continue;
            var e = Math.sqrt(e2), push = (rs - e) / e * 0.5;
            px[km] -= ex * push; py[km] -= ey * push; px[kn] += ex * push; py[kn] += ey * push;
            if (GLOW[m] > 0.6 && GLOW[n] < 0.45) GLOW[n] = 0.45; else if (GLOW[n] > 0.6 && GLOW[m] < 0.45) GLOW[m] = 0.45;
          }
        }
      }
      for (i = 0; i < N; i++) {
        k = i * S1 + SG;
        if (!FREE[i]) {
          if (py[k] < R[i] + 4) py[k] += (R[i] + 4 - py[k]) * 0.3;
          if (px[k] < R[i]) px[k] += (R[i] - px[k]) * 0.2;
          if (px[k] > W - R[i]) px[k] -= (px[k] - W + R[i]) * 0.2;
        }
        GLOW[i] = Math.max(0, GLOW[i] - dt * 0.55);
        /* ほどけた風船は空の外まで昇ったら、杭で新しくふくらませ直す */
        if (FREE[i] && py[i * S1] < -40) reborn(i);
      }
    }

    for (var a0 = 0; a0 < K; a0++) anchors.push({ x: (a0 + 0.5) / K * W + S.rand(-0.12, 0.12) * W / K, y: H + 6 });
    for (var i0 = 0; i0 < N; i0++) { Z[i0] = Math.random(); var r0 = newR(); place(i0, anchors[i0 % K].x, anchors[i0 % K].y, newLen(r0), r0, 0.6); order.push(i0); }
    order.sort(function (p, q) { return Z[p] - Z[q]; });
    /* 開いた瞬間から落ち着いた束に見えるよう、先に回しておく */
    for (var n0 = 0; n0 < 200; n0++) step(FIXED);

    function string(b0) {
      c.moveTo(px[b0], py[b0]);
      for (var s = 1; s < SG; s++) c.quadraticCurveTo(px[b0 + s], py[b0 + s], (px[b0 + s] + px[b0 + s + 1]) / 2, (py[b0 + s] + py[b0 + s + 1]) / 2);
      c.lineTo(px[b0 + SG], py[b0 + SG]);
    }

    return {
      frame: function (dt) {
        acc += dt;
        var n = 0, i;
        while (acc >= FIXED && n < 3) { step(FIXED); acc -= FIXED; n++; }
        if (n === 3) acc = 0;
        nextLoose -= dt;
        if (nextLoose <= 0) { loosen(); nextLoose = S.rand(6, 11); }

        /* 糸 */
        c.lineWidth = Math.max(1, 1.1 * scale); c.strokeStyle = S.col(7, 0.42);
        c.beginPath();
        for (i = 0; i < N; i++) string(i * S1);
        c.stroke();
        /* 風船（奥から） */
        for (var o = 0; o < N; o++) {
          var b = order[o], k = b * S1 + SG, r = R[b], gl = GLOW[b], pt = paint[b];
          var ang = Math.atan2(py[k] - py[k - 1], px[k] - px[k - 1]) + Math.PI / 2;
          if (ang > Math.PI) ang -= Math.PI * 2;
          ang = Math.max(-0.55, Math.min(0.55, ang));   // 糸がたるんでも横倒しにしない
          var cs = Math.cos(ang), sn = Math.sin(ang), bx = px[k] + sn * r * 0.95, by = py[k] - cs * r * 0.95;
          c.setTransform(cs, sn, -sn, cs, bx, by);
          /* 結び目 */
          c.fillStyle = pt.knot;
          c.beginPath(); c.moveTo(0, r * 0.96); c.lineTo(-r * 0.13, r * 1.13); c.lineTo(r * 0.13, r * 1.13); c.closePath(); c.fill();
          /* 体: 上がふくらみ、下がすぼまる。左上から光、右下に夕日の照り返し */
          var gr = c.createRadialGradient(-r * 0.3, -r * 0.42, r * 0.06, 0, -r * 0.05, r * 1.1);
          gr.addColorStop(0, pt.hi); gr.addColorStop(0.32, pt.mid); gr.addColorStop(0.8, pt.lo); gr.addColorStop(1, pt.rim);
          c.fillStyle = gr;
          c.beginPath();
          c.moveTo(0, r);
          c.bezierCurveTo(-r * 0.5, r * 0.86, -r * 0.9, r * 0.36, -r * 0.9, -r * 0.14);
          c.bezierCurveTo(-r * 0.9, -r * 0.7, -r * 0.5, -r, 0, -r);
          c.bezierCurveTo(r * 0.5, -r, r * 0.9, -r * 0.7, r * 0.9, -r * 0.14);
          c.bezierCurveTo(r * 0.9, r * 0.36, r * 0.5, r * 0.86, 0, r);
          c.fill();
          if (gl > 0.03) { c.fillStyle = S.col(7, gl * 0.3); c.fill(); }
          c.strokeStyle = S.col(2, 0.34 + 0.3 * Z[b]); c.lineWidth = Math.max(1, r * 0.06);
          c.beginPath(); c.ellipse(0, -r * 0.05, r * 0.8, r * 0.9, 0, 0.25, 1.35); c.stroke();
          c.fillStyle = S.col(7, 0.5 + 0.3 * Z[b]);
          c.beginPath(); c.ellipse(-r * 0.36, -r * 0.5, r * 0.11, r * 0.2, 0.6, 0, 6.2832); c.fill();
          /* 照りのにじみと、触られた風船の灯り */
          g.dot(bx - (cs * 0.36 - sn * 0.5) * r, by - (sn * 0.36 + cs * 0.5) * r, r * 0.42, S.pal[7], 0.16 + 0.2 * Z[b]);
          if (gl > 0.03) g.dot(bx, by, r * 1.7, pt.lin, gl * 0.5);
        }
        c.setTransform(1, 0, 0, 1, 0, 0);
        for (i = 0; i < S.ptr.length; i++) g.dot(S.ptr[i].x, S.ptr[i].y, 60 * scale, S.pal[7], 0.05);
      },
      /* 押すと、いちばん近い風船が指へ引かれ、まわりは押しのけられる */
      down: function (p) {
        var best = -1, bd = Infinity, i, k, d;
        for (i = 0; i < N; i++) {
          if (FREE[i]) continue;
          k = i * S1 + SG; d = Math.hypot(px[k] - p.x, py[k] - R[i] - p.y);
          if (d < bd) { bd = d; best = i; }
        }
        if (best >= 0) grabs[p.id] = best;
        var rr = 150 * scale + 50;
        for (i = 0; i < N; i++) {
          if (i === best) continue;
          k = i * S1 + SG;
          var dx = px[k] - p.x, dy = py[k] - p.y; d = Math.hypot(dx, dy);
          if (d < rr && d > 0.1) { var f = (1 - d / rr) * 14; ox[k] = px[k] - dx / d * f; oy[k] = py[k] - dy / d * f; GLOW[i] = Math.max(GLOW[i], 1 - d / rr); }
        }
      },
      up: function (p) { delete grabs[p.id]; },
      set: function (k) { if (k === 'free') loosen(); }
    };
  }
});
