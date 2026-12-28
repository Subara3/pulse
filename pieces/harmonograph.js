/* HARMONOGRAPH — 縦と横の振り子につながったペンが、蛍光の緑の細い線を引き続ける。線は光の層で毎フレーム描き直し、古い線から薄れる */
PULSE.piece('harmonograph', {
  pal: ['#010504', '#051a12', '#0c6f78', '#22d27c', '#b9f24c', '#fbffd6'],
  look: { bloom: 1.0, thr: 0.42, grain: 0.045, vig: 0.42 },
  music: { mood: 'night', touch: 'keys' },
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.4 },
    { k: 'drift', label: 'DRIFT', v: 0.45 },
    { k: 'next', label: 'NEXT', act: true }
  ],
  frag: `
uniform vec3 uPen;   // ペン先 x, y（CSS px）, 明るさ
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 暗いガラスの奥に、緑のもやがゆっくり流れる。ペン先のまわりはほんのり明るい */
  float fog = fbm2(p * 1.1 + vec2(uT * .013, -uT * .009));
  vec3 c = uPal[2] * smoothstep(.35, .9, fog) * .07 + uPal[1] * exp(-dot(p, p) * .5) * .5;
  vec2 d = xy - uPen.xy;
  c += uPal[3] * exp(-dot(d, d) / 26000.) * .07 * uPen.z;
  return vec4(c, 0.);
}`,
  make: function (S) {
    var g = S.g, W = S.W, H = S.H, cx = W / 2, cy = H / 2, AX = W * 0.455, AY = H * 0.435;
    var NS = 9000, X = new Float32Array(NS), Y = new Float32Array(NS), head = 0, count = 0;
    /* 横:縦 の揺れの回数の比。長い辺のほうを少なくする */
    var RAT = [[2, 3], [3, 4], [1, 2], [3, 5], [1, 1], [4, 5], [1, 3], [2, 5]];
    var ri = Math.floor(S.rand(0, 4)), FAST = 0.8 * Math.PI * 2, h = 1 / 36;
    /* 振り子 4 つ（横 2・縦 2）。同じ向きの 2 つは速さがわずかに違い、振れ幅がゆっくり伸び縮みする */
    var ph = [S.rand(0, 6.28), S.rand(0, 6.28), S.rand(0, 6.28), S.rand(0, 6.28)], am = [0.7, 0.3, 0.7, 0.3], amTo = [0.7, 0.3, 0.7, 0.3];
    var wx = 1, wy = 1, wxT = 1, wyT = 1, acc = 0, turn = 0, held = null, fx = 0, fy = 0, px = 0, py = 0, grab = 0;
    var LUT = 96, colL = new Float32Array(LUT * 3), aL = new Float32Array(LUT), wL = new Float32Array(LUT), col = [0, 0, 0], penU = [0, 0, 1];

    function ratio() {
      var r = RAT[ri % RAT.length], a = r[0], b = r[1];
      if (H > W) { var t = a; a = b; b = t; }
      var om = FAST / Math.max(a, b);
      wxT = a * om; wyT = b * om;
    }
    function pos(dtp, out) {
      out[0] = am[0] * Math.sin(ph[0] + wx * dtp) + am[1] * Math.sin(ph[1] + wx * 1.0026 * dtp);
      out[1] = am[2] * Math.sin(ph[2] + wy * dtp) + am[3] * Math.sin(ph[3] + wy * 0.9979 * dtp);
    }
    var o2 = [0, 0];
    function step() {
      var det = 1 + (S.k.drift * S.k.drift) * 0.014, k = Math.min(1, h * 0.6);
      wx += (wxT - wx) * k; wy += (wyT * det - wy) * k;
      ph[0] += wx * h; ph[1] += wx * 1.0026 * h; ph[2] += wy * h; ph[3] += wy * 0.9979 * h;
      for (var i = 0; i < 4; i++) am[i] += (amTo[i] - am[i]) * h * 0.22;
      if (held) {
        /* つかまれているあいだは、ペンが指についていく */
        px += (fx - px) * 0.3; py += (fy - py) * 0.3;
      } else { pos(0, o2); px = cx + o2[0] * AX; py = cy + o2[1] * AY; }
      X[head] = px; Y[head] = py; head = (head + 1) % NS; if (count < NS) count++;
    }
    /* 色と濃さの表: 古い線は青緑で薄く、新しい線ほど黄緑で明るい */
    for (var i = 0; i < LUT; i++) {
      var u = i / (LUT - 1), c3 = u < 0.45 ? S.mix(2, 3, u / 0.45) : u < 0.9 ? S.mix(3, 4, (u - 0.45) / 0.45 * 0.7) : S.mix(4, 5, (u - 0.9) / 0.1 * 0.8);
      if (u >= 0.9) { var b = S.mix(3, 4, 0.7), e = (u - 0.9) / 0.1; c3 = [b[0] + (S.pal[5][0] - b[0]) * e * 0.7, b[1] + (S.pal[5][1] - b[1]) * e * 0.7, b[2] + (S.pal[5][2] - b[2]) * e * 0.7]; }
      colL.set(c3, i * 3);
      var hot = Math.max(0, (u - 0.94) / 0.06);
      aL[i] = Math.min(1, u / 0.3) * (0.2 + 0.14 * u) + hot * hot * 0.5;
      wL[i] = 1.5 + hot * 1.3;
    }

    ratio(); wx = wxT; wy = wyT;
    /* 開いたときから模様が見えるように、先に描いておく */
    for (i = 0; i < NS; i++) step();

    return {
      frame: function (dt) {
        var rate = 0.45 + S.k.speed * 1.4;
        acc += dt * rate; turn += dt;
        while (acc >= h) { acc -= h; step(); }
        if (turn > 55 && !held) { turn = 0; ri++; ratio(); }
        grab += ((held ? 1 : 0) - grab) * Math.min(1, dt * 6);

        var start = (head - count + NS) % NS, n = count - 1, i, j, k, l;
        for (i = 0; i < n; i++) {
          j = start + i; if (j >= NS) j -= NS; k = j + 1; if (k >= NS) k -= NS;
          l = Math.floor((i + NS - count) / NS * LUT); if (l < 0) l = 0;
          col[0] = colL[l * 3]; col[1] = colL[l * 3 + 1]; col[2] = colL[l * 3 + 2];
          g.line(X[j], Y[j], X[k], Y[k], wL[l], col, aL[l]);
        }
        /* いちばん新しい点から、いまのペン先まで */
        var hx = px, hy = py;
        if (!held) { pos(acc, o2); hx = cx + o2[0] * AX; hy = cy + o2[1] * AY; }
        j = (head - 1 + NS) % NS;
        g.line(X[j], Y[j], hx, hy, 2.6, S.pal[5], 0.7);
        g.dot(hx, hy, 15 + grab * 14, S.pal[4], 0.75);
        g.dot(hx, hy, 3.4, S.pal[5], 1, 0);
        penU[0] = hx; penU[1] = hy; penU[2] = 1 + grab * 2;
      },
      uniforms: function () { return { uPen: penU }; },
      down: function (p) { if (!held) { held = p.id; fx = p.x; fy = p.y; } },
      drag: function (p) { if (held === p.id) { fx = p.x; fy = p.y; } },
      up: function (p) {
        if (held !== p.id) return;
        held = null;
        /* 離した位置と指の速さから、振り子を揺らし直す。振れ幅はこのあと元の大きさへ戻っていく */
        var rate = 0.45 + S.k.speed * 1.4;
        var x0 = (px - cx) / AX, y0 = (py - cy) / AY, vx = p.vx / AX / rate, vy = p.vy / AY / rate;
        am[0] = Math.max(0.04, Math.min(1, Math.hypot(x0, vx / wx))); ph[0] = Math.atan2(x0 * wx, vx);
        am[2] = Math.max(0.04, Math.min(1, Math.hypot(y0, vy / wy))); ph[2] = Math.atan2(y0 * wy, vy);
        am[1] = 0; am[3] = 0;
        S.ping(px, py, 0.5);
      },
      set: function (k) { if (k === 'next') { turn = 0; ri++; ratio(); } }
    };
  }
});
