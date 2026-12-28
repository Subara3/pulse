/* NETWORK — 漂う点が近くの点と結ばれて網になり、光の知らせが線を伝って網じゅうを巡る。
   地の霧は シェーダー、三角の膜は 2D、点・線・知らせは光の層 */
PULSE.piece('network', {
  pal: ['#05030c', '#190a2c', '#6d3df5', '#ff4d9d', '#8df2ff', '#fff0fa'],
  look: { bloom: 0.9, thr: 0.58, grain: 0.035, vig: 0.38 },
  music: { mood: 'night', touch: 'pluck' },
  ink: true,
  order: 'frag ink glow',
  ctl: [
    { k: 'links', label: 'LINKS', v: 0.55 },
    { k: 'drift', label: 'DRIFT', v: 0.45 },
    { k: 'pulse', label: 'PULSE', act: true },
    { k: 'cut', label: 'CUT', act: true }
  ],
  frag: `
/* 奥の霧。紫の雲がゆっくり流れ、指のまわりだけ少し明るい */
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float a = fbm2(p * 1.1 + vec2(uT * .016, -uT * .011));
  float b = fbm2(p * 2.1 - vec2(uT * .02, uT * .013) + a * 1.7);
  vec3 c = uPal[1] * (.2 + 1.1 * a * a);
  c += uPal[2] * .16 * pow(b, 3.) + uPal[3] * .07 * pow(sat(a * b * 2.4), 2.);
  float t = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 26000.) * uPtr.w;
  c += mix(uPal[2], uPal[3], .5) * t * .16;
  return vec4(c, 0.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, c = S.c;
    var N = Math.max(56, Math.min(170, Math.round(W * H / 6000)));
    var sp = Math.sqrt(W * H / N);            // 点どうしの間合い
    var REST = sp * 0.82, NEAR = sp * 1.28, FAR = sp * 2.1;
    var X = new Float32Array(N), Y = new Float32Array(N), VX = new Float32Array(N), VY = new Float32Array(N);
    var deg = new Uint8Array(N), cap = new Uint8Array(N), heat = new Float32Array(N), cs = new Float32Array(N), csT = new Float32Array(N);
    var wave = new Int32Array(N), root = new Int16Array(N), cnt = new Int16Array(N), ph = new Float32Array(N);
    var adj = new Uint8Array(N * N);
    var ML = N * 6, LA = new Int16Array(ML), LB = new Int16Array(ML), LT = new Float32Array(ML), LH = new Float32Array(ML), LD = new Uint8Array(ML), nl = 0;
    var MP = 900, PA = new Int16Array(MP), PB = new Int16Array(MP), PT = new Float32Array(MP), PW = new Int32Array(MP), np = 0;
    var MT = 600, TR = new Int16Array(MT * 3), nt = 0;
    var waveId = 1, lastWave = -9, lastPing = -9, compT = 0, autoT = 2.5, season = 0.9;
    var grabs = [];   // 指ごとに、つかんでいる点

    /* ずらした格子に置くと、最初から画面いっぱいに散らばる */
    var cols = Math.round(Math.sqrt(N * W / H)), rows = Math.ceil(N / cols), i, k;
    for (i = 0; i < N; i++) {
      X[i] = ((i % cols) + 0.5 + S.rand(-0.38, 0.38)) / cols * W;
      Y[i] = (Math.floor(i / cols) + 0.5 + S.rand(-0.38, 0.38)) / rows * H;
      cap[i] = Math.random() < 0.14 ? 8 : Math.random() < 0.5 ? 5 : 4;
      ph[i] = S.rand(0, 6.28);
    }
    /* 奥の網（小さく暗い。動かない線で遠くの網に見せる） */
    var FN = Math.round(N * 0.5), FX = new Float32Array(FN), FY = new Float32Array(FN), FP = new Float32Array(FN), FL = [];
    for (i = 0; i < FN; i++) { FX[i] = S.rand(-0.05, 1.05) * W; FY[i] = S.rand(-0.05, 1.05) * H; FP[i] = S.rand(0, 6.28); }
    for (i = 0; i < FN; i++) {
      var b1 = -1, b2 = -1, d1 = 1e9, d2 = 1e9;
      for (k = 0; k < FN; k++) {
        if (k === i) continue;
        var fd = (FX[k] - FX[i]) * (FX[k] - FX[i]) + (FY[k] - FY[i]) * (FY[k] - FY[i]);
        if (fd < d1) { d2 = d1; b2 = b1; d1 = fd; b1 = k; } else if (fd < d2) { d2 = fd; b2 = k; }
      }
      if (b1 > i || b1 >= 0 && FL.indexOf(b1 * 1000 + i) < 0) FL.push(i * 1000 + b1);
      if (b2 >= 0 && d2 < sp * sp * 3.2) FL.push(i * 1000 + b2);
    }

    function link(a, b, fast) {
      if (a === b || adj[a * N + b] || nl >= ML) return -1;
      adj[a * N + b] = adj[b * N + a] = 1; deg[a]++; deg[b]++;
      LA[nl] = a; LB[nl] = b; LT[nl] = fast ? 0.5 : 0; LH[nl] = 1; LD[nl] = 0;
      return nl++;
    }
    function unlink(li) {
      var a = LA[li], b = LB[li];
      adj[a * N + b] = adj[b * N + a] = 0; deg[a]--; deg[b]--;
      nl--;
      LA[li] = LA[nl]; LB[li] = LB[nl]; LT[li] = LT[nl]; LH[li] = LH[nl]; LD[li] = LD[nl];
    }
    /* 知らせ: 点に届くと、まだ届いていない隣へ線を伝って広がる */
    function fire(n, id) {
      wave[n] = id; heat[n] = 1;
      for (var li = 0; li < nl; li++) {
        if (LD[li]) continue;
        var o = LA[li] === n ? LB[li] : LB[li] === n ? LA[li] : -1;
        if (o < 0 || wave[o] >= id || np >= MP) continue;   // 新しい知らせが通ったあとへは戻らない
        PA[np] = n; PB[np] = o; PT[np] = 0; PW[np] = id; np++;
        LH[li] = 1;
      }
    }
    function start(n) { waveId++; fire(n, waveId); lastWave = S.t; }
    function find(r) { while (root[r] !== r) r = root[r] = root[root[r]]; return r; }
    function comps() {
      var li, a, b;
      for (a = 0; a < N; a++) { root[a] = a; cnt[a] = 0; }
      for (li = 0; li < nl; li++) { if (LD[li]) continue; a = find(LA[li]); b = find(LB[li]); if (a !== b) root[a] = b; }
      for (a = 0; a < N; a++) cnt[find(a)]++;
      for (a = 0; a < N; a++) csT[a] = Math.min(1, cnt[find(a)] / (N * 0.45));
      /* 3 つが互いに結ばれたところに膜を張る */
      nt = 0;
      for (li = 0; li < nl && nt < MT; li++) {
        if (LD[li] || LT[li] < 1) continue;
        a = LA[li]; b = LB[li];
        for (var q = Math.max(a, b) + 1; q < N && nt < MT; q++) {
          if (adj[a * N + q] && adj[b * N + q]) { TR[nt * 3] = a; TR[nt * 3 + 1] = b; TR[nt * 3 + 2] = q; nt++; }
        }
      }
    }
    function nearest(x, y, maxD) {
      var best = -1, bd = maxD * maxD;
      for (var n = 0; n < N; n++) { var d = (X[n] - x) * (X[n] - x) + (Y[n] - y) * (Y[n] - y); if (d < bd) { bd = d; best = n; } }
      return best;
    }
    /* つかんだ点を、近くのまだ結ばれていない点と結ぶ */
    function reach(n, many) {
      var made = 0;
      for (var tries = 0; tries < many; tries++) {
        var best = -1, bd = FAR * FAR * 0.8;
        for (var o = 0; o < N; o++) {
          if (o === n || adj[n * N + o]) continue;
          var d = (X[o] - X[n]) * (X[o] - X[n]) + (Y[o] - Y[n]) * (Y[o] - Y[n]);
          if (d < bd) { bd = d; best = o; }
        }
        if (best < 0 || deg[n] >= 9) break;
        link(n, best, true); made++;
      }
      return made;
    }

    /* 最初から少しつながっている */
    for (var a0 = 0; a0 < N; a0++) for (var b0 = a0 + 1; b0 < N; b0++) {
      var dd = Math.hypot(X[a0] - X[b0], Y[a0] - Y[b0]);
      if (dd < NEAR && deg[a0] < cap[a0] && deg[b0] < cap[b0] && Math.random() < 0.5) { var l0 = link(a0, b0); LT[l0] = 1; LH[l0] = 0; }
    }
    comps();
    for (i = 0; i < N; i++) cs[i] = csT[i];

    var col = [0, 0, 0], col2 = [0, 0, 0];
    function mix3(out, A, B, t) { out[0] = A[0] + (B[0] - A[0]) * t; out[1] = A[1] + (B[1] - A[1]) * t; out[2] = A[2] + (B[2] - A[2]) * t; return out; }

    return {
      frame: function (dt) {
        var t = S.t, a, b, li, dx, dy, d, f, q, pal = S.pal;
        /* 季節: つながる時期とほどける時期がゆっくり入れ替わる */
        season += dt;
        var grow = 0.5 - 0.5 * Math.cos(season * 6.283 / 46 + 1.2);
        var formR = (0.004 + 0.045 * grow) * (0.35 + 1.3 * S.k.links), breakR = 0.004 + 0.075 * Math.pow(1 - grow, 3);
        var drift = 5 + S.k.drift * 26;

        /* 力: 流れ・押し合い・線のばね・岸・指 */
        for (a = 0; a < N; a++) {
          var fx = Math.sin(Y[a] * 0.0052 + t * 0.11 + ph[a] * 0.2) + Math.cos(Y[a] * 0.011 - t * 0.07) * 0.6;
          var fy = Math.cos(X[a] * 0.0047 - t * 0.09 + ph[a] * 0.2) + Math.sin(X[a] * 0.012 + t * 0.06) * 0.6;
          VX[a] += fx * drift * dt; VY[a] += fy * drift * dt;
          var m = 46;
          if (X[a] < m) VX[a] += (m - X[a]) * 3 * dt; if (X[a] > W - m) VX[a] -= (X[a] - W + m) * 3 * dt;
          if (Y[a] < m) VY[a] += (m - Y[a]) * 3 * dt; if (Y[a] > H - m) VY[a] -= (Y[a] - H + m) * 3 * dt;
        }
        for (a = 0; a < N; a++) for (b = a + 1; b < N; b++) {
          dx = X[b] - X[a]; dy = Y[b] - Y[a];
          if (dx > NEAR || dx < -NEAR || dy > NEAR || dy < -NEAR) continue;
          d = Math.sqrt(dx * dx + dy * dy) + 0.01;
          if (d < REST * 0.9) {
            f = (REST * 0.9 - d) / d * 9 * dt;
            VX[a] -= dx * f; VY[a] -= dy * f; VX[b] += dx * f; VY[b] += dy * f;
          }
          if (d < NEAR && !adj[a * N + b] && deg[a] < cap[a] && deg[b] < cap[b] && Math.random() < formR * dt) {
            var merge = find(a) !== find(b);
            li = link(a, b);
            if (li >= 0 && merge) {
              root[find(a)] = find(b);
              /* まとまりどうしが初めてつながったら、知らせが走る */
              if (t - lastWave > 0.9) start(a);
              if (t - lastPing > 2.6) { S.ping((X[a] + X[b]) / 2, (Y[a] + Y[b]) / 2, 0.3); lastPing = t; }
            }
          }
        }
        for (li = nl - 1; li >= 0; li--) {
          a = LA[li]; b = LB[li];
          dx = X[b] - X[a]; dy = Y[b] - Y[a]; d = Math.sqrt(dx * dx + dy * dy) + 0.01;
          if (LD[li]) { LT[li] -= dt * 2.2; if (LT[li] <= 0) unlink(li); continue; }
          LT[li] = Math.min(1, LT[li] + dt * 2.6);
          LH[li] = Math.max(0, LH[li] - dt * 1.7);
          f = (d - REST) / d * 2.2 * dt;
          VX[a] += dx * f; VY[a] += dy * f; VX[b] -= dx * f; VY[b] -= dy * f;
          if (d > FAR || Math.random() < breakR * dt) LD[li] = 1;   // 縮んで消える
        }
        /* 指: つかんだ点はぴったりつき、まわりの点は寄ってくる */
        for (q = 0; q < grabs.length; q++) {
          var G = grabs[q];
          for (a = 0; a < N; a++) {
            if (a === G.n) continue;
            dx = G.x - X[a]; dy = G.y - Y[a]; d = Math.sqrt(dx * dx + dy * dy) + 0.01;
            if (d < 260 && d > REST * 1.1) { f = (1 - d / 260) * 260 * dt / d; VX[a] += dx * f; VY[a] += dy * f; }
          }
          G.acc += dt;
          if (G.acc > 0.22) { G.acc = 0; reach(G.n, 1); }
          heat[G.n] = 1;
          for (li = 0; li < nl; li++) if (LA[li] === G.n || LB[li] === G.n) LH[li] = Math.max(LH[li], 0.6);
          G.w += dt;
          if (G.w > 2.6) { G.w = 0; start(G.n); }
        }
        var damp = Math.pow(0.12, dt);
        for (a = 0; a < N; a++) {
          VX[a] *= damp; VY[a] *= damp;
          X[a] += VX[a] * dt; Y[a] += VY[a] * dt;
          heat[a] = Math.max(0, heat[a] - dt * 1.5);
          cs[a] += (csT[a] - cs[a]) * Math.min(1, dt * 2.5);
        }
        for (q = 0; q < grabs.length; q++) { G = grabs[q]; X[G.n] = G.x; Y[G.n] = G.y; VX[G.n] = VY[G.n] = 0; }

        compT -= dt;
        if (compT <= 0) { compT = 0.2; comps(); }
        /* 放っておいても、ときどきどこかから知らせが出る */
        autoT -= dt;
        if (autoT <= 0) { autoT = S.rand(3.2, 5.5); if (t - lastWave > 1.5) start(Math.floor(Math.random() * N)); }

        /* ---- 描く: 膜（2D） */
        for (q = 0; q < nt; q++) {
          a = TR[q * 3]; b = TR[q * 3 + 1]; var e = TR[q * 3 + 2];
          if (!adj[a * N + b] || !adj[a * N + e] || !adj[b * N + e]) continue;
          var hh = Math.max(heat[a], heat[b], heat[e]);
          c.fillStyle = S.mixc(2, 3, cs[a], 0.17 + 0.12 * hh);
          c.beginPath(); c.moveTo(X[a], Y[a]); c.lineTo(X[b], Y[b]); c.lineTo(X[e], Y[e]); c.fill();
        }
        /* 奥の網 */
        var ox = Math.sin(t * 0.05) * 14, oy = Math.cos(t * 0.04) * 10;
        for (q = 0; q < FL.length; q++) {
          a = Math.floor(FL[q] / 1000); b = FL[q] % 1000;
          g.line(FX[a] + ox, FY[a] + oy, FX[b] + ox, FY[b] + oy, 1.3, pal[2], 0.16);
        }
        for (a = 0; a < FN; a++) g.dot(FX[a] + ox, FY[a] + oy, 5, pal[2], 0.16 + 0.1 * Math.sin(t * 0.7 + FP[a]));

        /* 線: まとまりが大きいほど紫から桃色へ。知らせが通ると明るむ */
        for (li = 0; li < nl; li++) {
          a = LA[li]; b = LB[li];
          var lt = LT[li], h = LH[li];
          var ex = X[a] + (X[b] - X[a]) * lt, ey = Y[a] + (Y[b] - Y[a]) * lt;
          mix3(col, pal[2], pal[3], (cs[a] + cs[b]) * 0.5);
          if (h > 0) mix3(col, col, pal[4], h * 0.4);
          var al = LD[li] ? lt * 0.3 : 0.36 + 0.26 * h;
          g.line(X[a], Y[a], ex, ey, 9, col, 0.085, 1);
          g.line(X[a], Y[a], ex, ey, 2.3 + h * 0.7, col, al);
        }
        /* 知らせの粒 */
        for (q = np - 1; q >= 0; q--) {
          a = PA[q]; b = PB[q];
          dx = X[b] - X[a]; dy = Y[b] - Y[a]; d = Math.sqrt(dx * dx + dy * dy) + 0.01;
          PT[q] += dt * 210 / d;
          if (PT[q] >= 1) {
            if (wave[b] < PW[q] && adj[a * N + b]) fire(b, PW[q]); else heat[b] = Math.max(heat[b], 0.5);
            np--; PA[q] = PA[np]; PB[q] = PB[np]; PT[q] = PT[np]; PW[q] = PW[np];
            continue;
          }
          var px = X[a] + dx * PT[q], py = Y[a] + dy * PT[q], tl = Math.min(PT[q] * d, 26);
          g.line(px - dx / d * tl, py - dy / d * tl, px, py, 3, pal[4], 0.35, 1);
          g.dot(px, py, 8, pal[4], 0.35);
          g.dot(px, py, 2.4, pal[5], 1, 0);
        }
        /* 点: 線の多い点ほど大きい */
        for (a = 0; a < N; a++) {
          var r = 3.2 + Math.min(deg[a], 7) * 1.05 + heat[a] * 1.4, br = 0.75 + 0.25 * Math.sin(t * 1.3 + ph[a]);
          mix3(col, pal[2], pal[3], cs[a]);
          mix3(col2, col, pal[5], 0.35 + 0.65 * heat[a]);
          g.dot(X[a], Y[a], Math.min(34, r * 4), heat[a] > 0.05 ? mix3(col, col, pal[4], heat[a] * 0.5) : col, (0.2 + 0.22 * heat[a]) * br);
          g.dot(X[a], Y[a], r, col2, 0.95, 0.25);
        }
        for (q = 0; q < grabs.length; q++) { g.dot(grabs[q].x, grabs[q].y, 80, pal[3], 0.14); g.dot(grabs[q].x, grabs[q].y, 10, pal[5], 0.7, 0.3); }
      },
      down: function (p) {
        var n = nearest(p.x, p.y, 1e5);
        if (n < 0) return;
        grabs.push({ id: p.id, n: n, x: p.x, y: p.y, acc: 0, w: 0 });
        X[n] = p.x; Y[n] = p.y;
        reach(n, 3);
        start(n);
      },
      drag: function (p) {
        for (var q = 0; q < grabs.length; q++) if (grabs[q].id === p.id) { grabs[q].x = p.x; grabs[q].y = p.y; }
      },
      up: function (p) {
        for (var q = grabs.length - 1; q >= 0; q--) if (grabs[q].id === p.id) { start(grabs[q].n); grabs.splice(q, 1); }
      },
      set: function (k) {
        if (k === 'pulse') start(Math.floor(Math.random() * N));
        if (k === 'cut') for (var li = 0; li < nl; li++) if (Math.random() < 0.7) LD[li] = 1;
      }
    };
  }
});
