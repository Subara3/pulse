/* HUDDLE — 吹雪の氷の上で押し合うペンギンを真上から。氷と地吹雪とぬくもりはシェーダー、ペンギンと雪は光の層の塗りで描く */
PULSE.piece('huddle', {
  pal: ['#03060b', '#0c2a44', '#4f8fb4', '#e4f4ff', '#ffc23d', '#ff6a24', '#06080e', '#33445e'],
  look: { bloom: 0.7, thr: 0.75, grain: 0.04, vig: 0.42 },
  music: { mood: 'drift', touch: 'soft' },
  tex: ['heat'],
  ctl: [
    { k: 'wind', label: 'WIND', v: 0.55 },
    { k: 'snow', label: 'SNOW', v: 0.5 },
    { k: 'gather', label: 'GATHER', act: true }
  ],
  frag: `
uniform vec3 uWind;   // 向き（cos, sin）, 流れた距離
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 w = uWind.xy, wn = vec2(-w.y, w.x);
  float al = dot(p, w), ac = dot(p, wn);
  /* 氷: 風の向きにのびた雪だまりと、青く透ける割れ目 */
  float drift = fbm2(vec2(dot(p, vec2(.94, .34)) * 1.3, dot(p, vec2(-.34, .94)) * 4.6) + 3.);
  vec3 vv = voro(p * 2.3 + .3 * vec2(n2(p * 3.), n2(p * 3. + 7.)));
  vec3 c = mix(uPal[1] * .55, uPal[2] * .5, smoothstep(.3, .75, drift));
  c = mix(c, uPal[0], smoothstep(.035, 0., vv.y) * .5 * (1. - drift));
  c += uPal[2] * smoothstep(.12, .02, vv.y) * .16 * (1. - drift);
  /* 風が削った細かいうね */
  float rg = n2(vec2(dot(p, vec2(.94, .34)) * 7., dot(p, vec2(-.34, .94)) * 46.));
  c += uPal[3] * (smoothstep(.62, .9, drift) * .06 + smoothstep(.6, .95, rg) * (.02 + .07 * drift));
  /* 群れのぬくもり。体のすき間から橙がもれる */
  vec2 e = 1.2 / vec2(textureSize(u_heat, 0));
  float h = texture(u_heat, uv).r * .4 + (texture(u_heat, uv + e).r + texture(u_heat, uv - e).r
          + texture(u_heat, uv + vec2(e.x, -e.y)).r + texture(u_heat, uv + vec2(-e.x, e.y)).r) * .15;
  c += uPal[5] * h * h * 1.6 + uPal[4] * pow(h, 4.) * .9;
  /* 地吹雪: 氷の上を風下へ流れる雪の筋 */
  float s1 = fbm2(vec2(al * 1.4 - uWind.z, ac * 7.));
  float s2 = fbm2(vec2(al * 2.6 - uWind.z * 1.7 + 9., ac * 15.));
  float st = smoothstep(.5, .85, s1) * .6 + smoothstep(.55, .9, s2) * .4;
  c += uPal[3] * st * .1 * (1. - .7 * smoothstep(.05, .3, h));
  /* 指のまわりは、踏みあらされて明るい雪がのぞく */
  float dd = length(xy - uPtr.xy);
  c += uPal[3] * (smoothstep(90., 0., dd) * .1 + smoothstep(6., 0., abs(dd - 60. * uPtr.w)) * .06) * uPtr.w;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, i, j, k;
    var R = Math.max(8.5, Math.min(19, Math.min(W, H) / 46));
    var A = W * 0.47, B = H * 0.46, CX = W / 2, CY = H / 2;
    /* 楕円の中に六方に並べる。開いたときから 1 つの塊になっている */
    var pts = [], sp = R * 2.02, rh = sp * 0.866, sd = S.rand(0, 6.28);
    for (j = -Math.ceil(B / rh); j <= Math.ceil(B / rh); j++) for (i = -Math.ceil(A / sp) - 1; i <= Math.ceil(A / sp) + 1; i++) {
      var x0 = i * sp + (j & 1 ? sp / 2 : 0), y0 = j * rh;
      var an = Math.atan2(y0 / B, x0 / A), lim = 0.88 + 0.1 * Math.sin(an * 3 + sd) + 0.07 * Math.sin(an * 5 + sd * 2.3);
      if (x0 * x0 / (A * A) + y0 * y0 / (B * B) < lim * lim) pts.push(x0, y0);
    }
    var N = pts.length / 2;
    var px = new Float32Array(N), py = new Float32Array(N), vx = new Float32Array(N), vy = new Float32Array(N);
    var hd = new Float32Array(N), cold = new Float32Array(N), walk = new Float32Array(N), tuck = new Float32Array(N);
    var fear = new Float32Array(N), side = new Float32Array(N), ox = new Float32Array(N), oy = new Float32Array(N);
    var nb = new Uint8Array(N), ph = new Float32Array(N), wav = new Float32Array(N), wm = new Float32Array(N);
    var CELL = R * 2.7, GX = Math.ceil(W / CELL) + 3, GY = Math.ceil(H / CELL) + 3;
    var head = new Int32Array(GX * GY), next = new Int32Array(N);
    var SRC = 1.5 / (A * B / (R * R * 4)), windA = 0.35, gust = 1, blown = 0, wave = -1, waveNext = 2.5, T = 0;
    function place() {
      for (var k = 0; k < N; k++) {
        px[k] = CX + pts[k * 2] + S.rand(-0.15, 0.15) * R; py[k] = CY + pts[k * 2 + 1] + S.rand(-0.15, 0.15) * R;
        vx[k] = vy[k] = walk[k] = tuck[k] = fear[k] = wav[k] = 0;
        hd[k] = windA + S.rand(-0.3, 0.3); cold[k] = Math.random() * 0.8;
        side[k] = Math.random() < 0.5 ? -1 : 1; ph[k] = Math.random();
        wm[k] = Math.max(0, 0.8 - pts[k * 2] * pts[k * 2] / (A * A) - pts[k * 2 + 1] * pts[k * 2 + 1] / (B * B));
      }
    }
    place();
    /* ぬくもりの地図（粗いマス目）。シェーダーへ渡す */
    var HC = R * 1.5, HW = Math.ceil(W / HC) + 1, HH = Math.ceil(H / HC) + 1;
    var heat = new Float32Array(HW * HH), acc = new Float32Array(HW * HH), hpx = new Uint8Array(HW * HH);
    /* 雪 */
    var NS = Math.round(Math.min(900, W * H / 2200));
    var sx = new Float32Array(NS), sy = new Float32Array(NS), ss = new Float32Array(NS);
    for (k = 0; k < NS; k++) { sx[k] = S.rand(0, W); sy[k] = S.rand(0, H); ss[k] = S.rand(0.35, 1); }
    var wu = new Float32Array(3);

    function step(dt, wind) {
      var wx = Math.cos(windA), wy = Math.sin(windA), R2 = R * 2, NR2 = CELL * CELL;
      var AA = A * A, BB = B * B, sq = Math.sqrt(A * B), damp = Math.exp(-6 * dt);
      var ptrs = S.ptr, np = ptrs.length, k, m, q;
      head.fill(-1);
      for (k = 0; k < N; k++) {
        var c = Math.min(GY - 1, Math.max(0, Math.floor(py[k] / CELL) + 1)) * GX + Math.min(GX - 1, Math.max(0, Math.floor(px[k] / CELL) + 1));
        next[k] = head[c]; head[c] = k;
      }
      for (k = 0; k < N; k++) {
        var x = px[k], y = py[k], ax = 0, ay = 0, sxn = 0, syn = 0, cnt = 0, ws = 0;
        var gx = Math.min(GX - 1, Math.max(0, Math.floor(x / CELL) + 1)), gy = Math.min(GY - 1, Math.max(0, Math.floor(y / CELL) + 1));
        for (var jj = Math.max(0, gy - 1); jj <= Math.min(GY - 1, gy + 1); jj++) for (var ii = Math.max(0, gx - 1); ii <= Math.min(GX - 1, gx + 1); ii++) {
          for (m = head[jj * GX + ii]; m >= 0; m = next[m]) {
            if (m === k) continue;
            var dx = x - px[m], dy = y - py[m], d2 = dx * dx + dy * dy;
            if (d2 > NR2 || d2 < 1e-6) continue;
            var d = Math.sqrt(d2);
            sxn -= dx / d; syn -= dy / d; cnt++; ws += wm[m];
            if (d < R2) { var f = (R2 - d) / d * 220; ax += dx * f; ay += dy * f; }
          }
        }
        /* 外向き = 仲間のいない側。塊の中では打ち消し合って 0 に近い */
        var oxk = -sxn, oyk = -syn, ol = Math.sqrt(oxk * oxk + oyk * oyk);
        var edge = Math.max(0, Math.min(1, (ol - 1) / 1.6)) * (cnt < 6 ? 1 : 0.4);
        if (ol > 1e-3) { oxk /= ol; oyk /= ol; }
        ox[k] = oxk; oy[k] = oyk; nb[k] = cnt;
        /* ぬくもりは隣から隣へ伝わり、縁から逃げる。塊の奥ほど温かい */
        wm[k] = Math.min(1, ws / Math.max(cnt, 6) + (cnt >= 6 ? SRC : 0));
        /* 中心へ寄る。楕円の形を保つよう、縦横で強さを変える */
        var cx = x - CX, cy = y - CY, qn = Math.sqrt(cx * cx / AA + cy * cy / BB) + 1e-6;
        var gq = R * (1.2 + edge * 5 + Math.max(0, qn - 1) * 40);
        ax -= cx / AA / qn * sq * gq; ay -= cy / BB / qn * sq * gq;
        /* 風上の縁で冷え、中で温まる。冷えきったら縁を歩いて風下へ回り、もぐりこむ */
        var expo = edge * Math.max(0, -(oxk * wx + oyk * wy) + 0.2);
        cold[k] = Math.max(0, cold[k] + (expo * 0.55 * (0.3 + wind * 1.4) * gust - (edge < 0.15 ? 0.12 : 0.02)) * dt);
        if (walk[k] > 0) {
          var tx = -oyk, ty = oxk, tw = tx * wx + ty * wy;
          if (Math.abs(tw) < 0.15) { tx *= side[k]; ty *= side[k]; } else if (tw < 0) { tx = -tx; ty = -ty; }
          var wsp = R * (3.2 + wind * 2.5);
          ax += (tx * wsp - vx[k]) * 3 + wx * R * 1.5 - oxk * R * 2;
          ay += (ty * wsp - vy[k]) * 3 + wy * R * 1.5 - oyk * R * 2;
          walk[k] += dt;
          if ((oxk * wx + oyk * wy > 0.35 && walk[k] > 1.2) || walk[k] > 14) { walk[k] = 0; tuck[k] = 2.2; cold[k] = 0; }
        } else if (cold[k] > 1) { walk[k] = 0.001; cold[k] = 0.6; }
        if (tuck[k] > 0) {
          tuck[k] -= dt;
          var il = Math.sqrt(cx * cx + cy * cy) + 1;
          ax -= cx / il * R * 9; ay -= cy / il * R * 9;
        }
        /* 指: 押しのける */
        for (q = 0; q < np; q++) {
          var ex = x - ptrs[q].x, ey = y - ptrs[q].y, e2 = ex * ex + ey * ey, rr = R * 4.6;
          if (e2 < rr * rr * 2.2) {
            var e = Math.sqrt(e2) + 0.5, pf = Math.max(0, rr - e) * 60 + Math.max(0, rr * 1.48 - e) * 6;
            ax += ex / e * pf; ay += ey / e * pf;
            fear[k] = Math.min(1, fear[k] + dt * 6);
          }
        }
        if (fear[k] > 0) fear[k] = Math.max(0, fear[k] - dt * 0.38);
        /* 足踏みの波: 風下の端から風上へ、一歩ずつ詰める帯が渡っていく */
        if (wave >= 0) {
          var hit = Math.max(0, 1 - Math.abs((cx * wx + cy * wy) / sq - (1.1 - wave)) * 9);
          if (hit > 0) { ax += wx * R * 14 * hit; ay += wy * R * 14 * hit; if (hit > wav[k]) wav[k] = hit; }
        }
        if (wav[k] > 0) wav[k] = Math.max(0, wav[k] - dt * 1.2);
        ax += (Math.random() - 0.5) * R * 6; ay += (Math.random() - 0.5) * R * 6;
        vx[k] = (vx[k] + ax * dt) * damp; vy[k] = (vy[k] + ay * dt) * damp;
      }
      var vmax = R * 30;
      for (k = 0; k < N; k++) {
        var v = Math.sqrt(vx[k] * vx[k] + vy[k] * vy[k]);
        if (v > vmax) { vx[k] *= vmax / v; vy[k] *= vmax / v; }
        px[k] = Math.max(-R * 4, Math.min(W + R * 4, px[k] + vx[k] * dt));
        py[k] = Math.max(-R * 4, Math.min(H + R * 4, py[k] + vy[k] * dt));
        /* 向き: 歩くものは進む向き、驚いたものは逃げる向き、ほかは風下 */
        var mv = fear[k] > 0.3 || (walk[k] > 0 && v > R * 0.8);
        var dd = (mv ? Math.atan2(vy[k], vx[k]) : windA + side[k] * 0.25) - hd[k];
        hd[k] += Math.atan2(Math.sin(dd), Math.cos(dd)) * Math.min(1, dt * (mv ? 5 : 0.8));
      }
    }
    function scare(x, y, rad, kick) {
      for (var k = 0; k < N; k++) {
        var ex = px[k] - x, ey = py[k] - y, e2 = ex * ex + ey * ey;
        if (e2 > rad * rad) continue;
        var e = Math.sqrt(e2) + 1, s = (1 - e / rad) * kick;
        vx[k] += ex / e * s; vy[k] += ey / e * s;
        fear[k] = Math.max(fear[k], 1 - e / rad * 0.6);
      }
    }
    var colB = [0, 0, 0], colR = [0, 0, 0], P = S.pal, lastPing = 0;
    function mix3(o, a, b, t) { o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; o[2] = a[2] + (b[2] - a[2]) * t; }

    return {
      frame: function (dt) {
        var wind = S.k.wind, k;
        T += dt;
        /* 風向きはゆっくり振れ、強さは息をするように揺れる */
        windA = 0.35 + Math.sin(T * 0.045) * 0.55 + Math.sin(T * 0.017 + 2) * 0.25;
        gust = 0.8 + 0.25 * Math.sin(T * 0.37) + 0.15 * Math.sin(T * 0.93 + 1.7);
        blown += dt * (0.25 + wind * 0.9) * gust;
        if (wave >= 0) { wave += dt * 0.32; if (wave > 2.2) { wave = -1; waveNext = T + S.rand(4, 9); } }
        else if (T > waveNext) wave = 0;
        step(dt * 0.5, wind); step(dt * 0.5, wind);

        /* ぬくもり: 仲間に囲まれているほど温かい */
        acc.fill(0);
        for (k = 0; k < N; k++) {
          var hi = Math.floor(py[k] / HC + 0.5) * HW + Math.floor(px[k] / HC + 0.5);
          if (hi >= 0 && hi < acc.length) acc[hi] += wm[k] * 0.55;
        }
        var kk = Math.min(1, dt * 2.5);
        for (k = 0; k < acc.length; k++) { heat[k] += (Math.max(0, Math.min(1, acc[k])) - heat[k]) * kk; hpx[k] = heat[k] * 255; }
        S.tex('heat', HW, HH, hpx, { fmt: 'r8', linear: true });

        /* 影 → ふち → 体 の順に重ねる */
        var bw = R * 1.5, tucked = 0;
        for (k = 0; k < N; k++) {
          var c = Math.cos(hd[k]), s = Math.sin(hd[k]), x = px[k] + R * 0.3, y = py[k] + R * 0.42;
          g.bar(x - c * R * 0.42, y - s * R * 0.42, x + c * R * 0.3, y + s * R * 0.3, bw, P[0], 0.4);
        }
        for (k = 0; k < N; k++) {
          var h = hd[k] + Math.sin(T * (0.5 + ph[k] * 0.4) + ph[k] * 40) * 0.2;
          c = Math.cos(h); s = Math.sin(h); x = px[k]; y = py[k];
          var cd = Math.min(1, cold[k]), fr = fear[k], warm;
          var wk = walk[k] > 0 ? 1 : 0;
          /* 脇に白い腹がのぞく。冷えた鳥と驚いた鳥は雪をかぶって白い */
          var wt = Math.max(cd * 0.8, fr, wav[k] * 0.8, wk * 0.6);
          mix3(colR, P[2], P[3], 0.45 + 0.55 * wt);
          g.bar(x - c * R * 0.25, y - s * R * 0.25, x + c * R * 0.3, y + s * R * 0.3, bw + R * 0.26, colR, 0.6 + 0.4 * wt);
          g.bar(x - c * R * 0.62, y - s * R * 0.62, x - c * R * 1.08, y - s * R * 1.08, R * 0.44, P[6], 1);
          g.bar(x - c * R * 0.36, y - s * R * 0.36, x + c * R * 0.3, y + s * R * 0.3, bw, P[6], 1);
          /* 背中: 灰青で、左上から光が当たる。冷えるほど雪をかぶって白い */
          mix3(colB, P[7], P[3], Math.max(cd * 0.8, wav[k] * 0.45, fr * 0.4));
          g.bar(x - c * R * 0.46, y - s * R * 0.46, x + c * R * 0.1, y + s * R * 0.1, R * 1.02, colB, 0.92);
          g.bar(x - c * R * 0.4 - R * 0.14, y - s * R * 0.4 - R * 0.18, x - R * 0.14, y - R * 0.18, R * 0.42, P[2], 0.22 + 0.5 * cd);
          /* 歩く鳥・驚いた鳥はフリッパーを開く */
          var fl = Math.max(wk, fr) * (0.7 + 0.3 * Math.sin(T * 9 + ph[k] * 30));
          if (fl > 0.05) {
            g.bar(x - s * R * 0.6, y + c * R * 0.6, x - s * R * (0.75 + 0.5 * fl) - c * R * 0.5, y + c * R * (0.75 + 0.5 * fl) - s * R * 0.5, R * 0.34, P[6], 1);
            g.bar(x + s * R * 0.6, y - c * R * 0.6, x + s * R * (0.75 + 0.5 * fl) - c * R * 0.5, y - c * R * (0.75 + 0.5 * fl) - s * R * 0.5, R * 0.34, P[6], 1);
          }
          /* 首の黄色、頭、くちばし */
          var nx = x + c * R * 0.46, ny = y + s * R * 0.46;
          g.disc(nx - s * R * 0.36, ny + c * R * 0.36, R * 0.24, P[4], 0.95);
          g.disc(nx + s * R * 0.36, ny - c * R * 0.36, R * 0.24, P[4], 0.95);
          g.disc(x + c * R * 0.62, y + s * R * 0.62, R * 0.43, P[6], 1);
          g.bar(x + c * R * 0.9, y + s * R * 0.9, x + c * R * 1.22, y + s * R * 1.22, R * 0.17, P[7], 1);
          if (tuck[k] > 2.1) tucked++;
        }
        /* 塊の中ほどから立つ湯気。橙の光がペンギンの背にかかる */
        for (k = 0; k < N; k += 2) {
          warm = wm[k] * wm[k] * (1 - fear[k]);
          if (warm > 0.02) g.dot(px[k] + Math.sin(T * 0.6 + ph[k] * 20) * R, py[k] + Math.cos(T * 0.5 + ph[k] * 31) * R, R * 3.4, P[5], 0.07 * warm * (0.8 + 0.2 * Math.sin(T * 0.8 + ph[k] * 50)));
        }
        if (tucked && T - lastPing > 3.5) { lastPing = T; S.ping(CX, CY, 0.2); }

        /* 雪: 風に流される短い筋。大きい粒ほど手前で速い */
        var wx = Math.cos(windA), wy = Math.sin(windA), spd = (120 + wind * 420) * gust, show = Math.round(NS * (0.15 + S.k.snow * 0.85));
        for (k = 0; k < show; k++) {
          var v = spd * ss[k];
          sx[k] += (wx * v + Math.sin(T * 1.3 + k) * 14) * dt; sy[k] += (wy * v + Math.cos(T * 1.1 + k * 0.7) * 14) * dt;
          if (sx[k] < -30) sx[k] += W + 60; else if (sx[k] > W + 30) sx[k] -= W + 60;
          if (sy[k] < -30) sy[k] += H + 60; else if (sy[k] > H + 30) sy[k] -= H + 60;
          var L = 3 + v * 0.035, big = ss[k] > 0.88;
          g.line(sx[k], sy[k], sx[k] - wx * L, sy[k] - wy * L, big ? 3.4 : 1.1 + ss[k], P[3], big ? 0.16 : 0.2 + 0.3 * ss[k], big ? 1 : 0);
        }
      },
      uniforms: function () { wu[0] = Math.cos(windA); wu[1] = Math.sin(windA); wu[2] = blown; return { uWind: wu }; },
      down: function (p) { scare(p.x, p.y, R * 7, R * 22); },
      drag: function (p) { if (Math.abs(p.dx) + Math.abs(p.dy) > 2) scare(p.x, p.y, R * 4.5, R * 3); },
      set: function (k) { if (k === 'gather') place(); }
    };
  }
});
