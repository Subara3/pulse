/* COIL — 上から落ちる蜜の糸が、下へ流れる板の上に輪や 8 の字を描いて積もる。板は シェーダー、糸は 2D、照りと光は光の層 */
PULSE.piece('coil', {
  pal: ['#070403', '#21130a', '#6b2f06', '#d9820f', '#ffc136', '#fff4c6'],
  look: { bloom: 0.85, thr: 0.74, grain: 0.035, vig: 0.42, emit: 0.22 },
  music: { mood: 'warm', touch: 'soft' },
  ink: true,
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.4 },
    { k: 'size', label: 'SIZE', v: 0.5 }
  ],
  frag: `
uniform float uScroll;
uniform vec4 uC[10];   // 糸が板に着く点: x, y（CSS px）, 熱, 使っている
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 流れる板: 流れに沿った木目と、横の継ぎ目 */
  float m = min(uRes.x, uRes.y);
  vec2 q = vec2(xy.x, xy.y - uScroll) / m;
  float gr = fbm2(vec2(q.x * 34., q.y * 1.6)) * .7 + fbm2(vec2(q.x * 7., q.y * .5) + 4.) * .5;
  vec3 c = mix(uPal[0], uPal[1], .25 + gr * .95);
  c += uPal[2] * .1 * smoothstep(.55, .9, gr);
  float sy = q.y * 2.2, seam = abs(fract(sy) - .5);
  c *= 1. - .6 * smoothstep(.008, .0, seam) * step(.2, h11(floor(sy + .5) + floor(q.x * 1.3 + h11(floor(sy + .5)) * 7.) * .37) + .8);
  c *= .5 + .7 * smoothstep(1.15, -.1, uv.y);
  /* 落ちたばかりの蜜が、板を下から照らす */
  for (int i = 0; i < 10; i++) {
    if (uC[i].w < .5) continue;
    vec2 d = xy - uC[i].xy;
    c += mix(uPal[3], uPal[5], uC[i].z * .6) * exp(-dot(d, d) / (m * m * .02)) * (.035 + .05 * uC[i].z);
  }
  return vec4(c, 1.);
}`,
  make: function (S) {
    var c = S.c, g = S.g, W = S.W, H = S.H;
    var CAP = 5000, CH = 36;
    var n = Math.max(3, Math.min(10, Math.round(W / 170))), spacing = W / n;
    var rowY = Math.max(100, H * 0.2), pushR = Math.max(60, Math.min(W, H) * 0.12);
    var wd = Math.max(4, Math.min(6.5, Math.min(W, H) / 150)), gapMin = wd * 0.8;
    var scroll = 0, clock = 0, V = 30, fall = 20;
    var held = {}, cu = new Float32Array(40);
    var nozzles = [];
    for (var k = 0; k < n; k++) {
      nozzles.push({ k: k, home: (k + 0.5) * spacing, x: (k + 0.5) * spacing, y: rowY, th: S.rand(0, 6.28), ps: S.rand(0, 6.28),
        dir: Math.random() < 0.5 ? -1 : 1, flipIn: S.rand(6, 18), heat: 0, hold: null,
        bx: new Float32Array(CAP), by: new Float64Array(CAP), bh: new Float32Array(CAP), bt: new Float32Array(CAP),
        head: 0, count: 0, lx: 1e9, ly: 1e9, cx: 0, cy: 0 });
    }

    /* 糸は「板の座標」で覚える。板が流れた分 scroll が増え、画面の y = 板の y + scroll */
    function push(nz, x, y, h) {
      var yb = y - scroll;
      if (Math.abs(x - nz.lx) + Math.abs(yb - nz.ly) < gapMin) return;
      var i = nz.head;
      nz.bx[i] = x; nz.by[i] = yb; nz.bh[i] = h; nz.bt[i] = clock;
      nz.head = (i + 1) % CAP;
      if (nz.count < CAP) nz.count++;
      nz.lx = x; nz.ly = yb;
    }
    function advance(dt, warm) {
      var SUB = 3, h = dt / SUB;
      V = H * (0.018 + S.k.speed * 0.06);
      fall = (H - rowY) / V + 2;
      var Rb = spacing * (0.16 + S.k.size * 0.3);
      for (var s = 0; s < SUB; s++) {
        clock += h; scroll += V * h;
        for (var i = 0; i < n; i++) {
          var nz = nozzles[i], t = clock, kk = nz.k;
          var R = Rb * (0.62 + 0.42 * Math.sin(t * 0.11 + kk * 1.7));
          var w = 6 + 2 * Math.sin(t * 0.05 + kk * 2.3);
          if (nz.hold) {
            R *= 1.2; nz.heat = 1;
            var a = 1 - Math.exp(-h * 18);
            nz.x += (nz.hold.x - nz.x) * a; nz.y += (nz.hold.y - nz.y) * a;
          } else {
            nz.heat = Math.max(0, nz.heat - h * 0.4);
            var hx = nz.home + spacing * 0.32 * Math.sin(t * 0.09 + kk * 2.1), b = 1 - Math.exp(-h * 1.2);
            nz.x += (hx - nz.x) * b; nz.y += (rowY - nz.y) * b;
          }
          nz.flipIn -= h;
          if (nz.flipIn < 0) { nz.dir = -nz.dir; nz.flipIn = S.rand(7, 21); if (!warm) S.ping(nz.x, nz.y, 0.2); }
          nz.th += w * nz.dir * h; nz.ps += w * 0.6 * h;
          /* 板に着く点: 輪を描く巻き方と、左右に振る巻き方（8 の字）を行き来する */
          var m = 0.5 + 0.5 * Math.sin(t * 0.07 + kk * 1.9);
          m = m * m * (3 - 2 * m);
          var ox = R * Math.cos(nz.th), oy = R * Math.sin(nz.th);
          nz.cx = nz.x + ox + (1.5 * R * Math.sin(nz.ps) - ox) * m;
          nz.cy = nz.y + oy + (0.7 * R * Math.sin(2 * nz.ps) - oy) * m;
          push(nz, nz.cx, nz.cy, nz.heat);
        }
      }
    }
    /* 開いた瞬間から画面が埋まっているように、板が一度流れきるまで先に回しておく */
    advance(0, true);
    for (var t0 = 0; t0 < fall; t0 += 1 / 30) advance(1 / 30, true);

    var col = [0, 0, 0];
    function draw() {
      c.lineJoin = 'bevel';
      for (var i = 0; i < n; i++) {
        var nz = nozzles[i], bx = nz.bx, by = nz.by, cnt = nz.count, j, q, idx;
        /* 板といっしょに画面の下へ出た分は忘れる */
        while (cnt > 2 && by[(nz.head - cnt + CAP) % CAP] + scroll > H + 60) cnt--;
        nz.count = cnt;
        var base = nz.head - cnt + CAP;
        for (var cs = 0; cs < cnt - 1; cs += CH) {
          var ce = Math.min(cnt - 1, cs + CH), mid = (base + ((cs + ce) >> 1)) % CAP;
          var age = Math.min(1, (clock - nz.bt[mid]) / fall), hot = nz.bh[mid] * Math.max(0, 1 - (clock - nz.bt[mid]) / 9);
          c.beginPath();
          idx = (base + cs) % CAP; c.moveTo(bx[idx], by[idx] + scroll);
          for (j = cs + 1; j <= ce; j++) { idx = (base + j) % CAP; c.lineTo(bx[idx], by[idx] + scroll); }
          if (ce === cnt - 1) c.lineTo(nz.cx, nz.cy);
          /* 古い糸ほど沈んで、色が深く、幅が広くなる。暗い縁 → 蜜の色 → 照り */
          var w = wd * (1 + 0.3 * age);
          c.lineCap = 'butt';
          c.strokeStyle = S.mixc(2, 0, 0.35 + 0.3 * age, 0.9); c.lineWidth = w + 3; c.stroke();
          c.lineCap = 'round';
          c.strokeStyle = hot > 0.03 ? S.mixc(4, 5, Math.min(1, hot * 1.2)) : age < 0.35 ? S.mixc(4, 3, age / 0.35) : S.mixc(3, 2, (age - 0.35) * 0.9);
          c.lineWidth = w; c.stroke();
          c.strokeStyle = S.col(5, 0.75 - 0.5 * age + 0.2 * hot); c.lineWidth = w * 0.26; c.stroke();
        }
        /* 新しい糸と、指が落とした糸は光る。ところどころ照りがまたたく */
        for (q = 1; q < cnt; q++) {
          idx = (base + q) % CAP;
          var ag = clock - nz.bt[idx], ht = nz.bh[idx] * Math.max(0, 1 - ag / 9), fresh = Math.max(0, 1 - ag / 2.5);
          var y1 = by[idx] + scroll;
          if (ht > 0.03 || fresh > 0) {
            var pi = (idx + CAP - 1) % CAP;
            g.seg(bx[pi], by[pi] + scroll, bx[idx], y1, wd * 1.5, S.pal[ht > 0.03 ? 5 : 4], 0.12 * fresh + 0.3 * ht);
          }
          if (idx % 23 === 0) {
            var tw = Math.sin(clock * 1.3 + idx * 2.399);
            if (tw > 0.55) g.dot(bx[idx] - wd * 0.2, y1 - wd * 0.2, wd * 0.9, S.pal[5], (tw - 0.55) * 1.6 * (1 - 0.7 * Math.min(1, ag / fall)));
          }
        }
        /* 上から落ちてくる糸。板に着く手前で少ししなる */
        var hx = nz.x + (nz.cx - nz.x) * 0.25, hy = nz.cy * 0.55, hv = nz.heat;
        for (var pass = 0; pass < 3; pass++) {
          c.beginPath(); c.moveTo(nz.x, -12); c.quadraticCurveTo(hx, hy, nz.cx, nz.cy);
          if (pass === 0) { c.strokeStyle = S.mixc(2, 0, 0.3, 0.85); c.lineWidth = wd * 0.9 + 3; }
          else if (pass === 1) { c.strokeStyle = S.mixc(4, 5, 0.25 + 0.6 * hv); c.lineWidth = wd * 0.9; }
          else { c.strokeStyle = S.col(5, 0.85); c.lineWidth = wd * 0.26; }
          c.stroke();
        }
        g.line(nz.x, -12, nz.cx, nz.cy, wd * 2.2, S.pal[4], 0.1 + 0.12 * hv);
        g.dot(nz.cx, nz.cy, wd * 3.2, S.pal[hv > 0.3 ? 5 : 4], 0.3 + 0.25 * hv);
        cu[i * 4] = nz.cx; cu[i * 4 + 1] = nz.cy; cu[i * 4 + 2] = hv; cu[i * 4 + 3] = 1;
      }
    }
    function nearest(p) {
      var best = null, bd = 1e18;
      for (var i = 0; i < n; i++) {
        if (nozzles[i].hold) continue;
        var d = Math.abs(nozzles[i].x - p.x) + Math.abs(nozzles[i].y - p.y) * 0.3;
        if (d < bd) { bd = d; best = nozzles[i]; }
      }
      return best;
    }
    return {
      frame: function (dt) { advance(dt, false); draw(); },
      uniforms: function () { return { uScroll: scroll, uC: cu }; },
      /* 押すと近くの糸が指の上へ寄ってきて、そこへ落ちる */
      down: function (p) { var nz = nearest(p); if (nz) { nz.hold = p; held[p.id] = nz; } },
      /* なぞると、指のまわりに積もった糸が指に引かれて流れる */
      drag: function (p) {
        if (!p.dx && !p.dy) return;
        var r2 = pushR * pushR;
        for (var i = 0; i < n; i++) {
          var nz = nozzles[i], bx = nz.bx, by = nz.by;
          for (var q = nz.hold ? 30 : 0; q < nz.count; q++) {
            var idx = (nz.head - 1 - q + CAP) % CAP, dx = bx[idx] - p.x, dy = by[idx] + scroll - p.y, d2 = dx * dx + dy * dy;
            if (d2 >= r2) continue;
            var f = 1 - d2 / r2; f *= f * 0.8;
            bx[idx] += p.dx * f; by[idx] += p.dy * f;
          }
        }
      },
      up: function (p) { var nz = held[p.id]; if (nz) { nz.hold = null; delete held[p.id]; } }
    };
  }
});
