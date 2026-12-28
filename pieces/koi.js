/* KOI — 池の鯉。水は シェーダー、鯉と葉は 2D キャンバス、波紋と光は光の層で描く */
PULSE.piece('koi', {
  pal: ['#03100f', '#0b302d', '#3fa79a', '#ff5a26', '#fff5e8', '#14100e'],
  look: { bloom: 0.7, thr: 0.8, grain: 0.035, vig: 0.4, emit: 0.2 },
  music: { mood: 'wood', touch: 'drop' },
  ink: true,
  ctl: [
    { k: 'fish', label: 'FISH', v: 0.55 },
    { k: 'calm', label: 'CALM', v: 0.5 }
  ],
  frag: `
uniform vec4 uRing[6];   // x, y（CSS px）, 半径, 強さ
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 水の底: 暗い緑に、ゆっくり揺れる光の網 */
  vec2 q = p * 2.2;
  q += .12 * vec2(sn2(q * 1.3 + uT * .07), sn2(q * 1.3 + 7. - uT * .06));
  /* ボロノイの境目を 2 枚ずらして重ねると、水底の光の網になる */
  float n1 = voro(q * 1.6 + vec2(uT * .04, uT * .03)).y, n2b = voro(q * 2.3 - vec2(uT * .035, -uT * .05) + 3.7).y;
  float net = pow(sat(1. - n1 * 2.4), 6.) * .7 + pow(sat(1. - n2b * 2.4), 6.) * .5;
  vec3 c = mix(uPal[0], uPal[1], sat(.2 + uv.y * .5 + .35 * fbm2(p * 1.4 + uT * .01)));
  c += uPal[2] * net * (.1 + .12 * fbm2(p * 2. - uT * .03));
  for (int i = 0; i < 6; i++) {
    vec4 r = uRing[i];
    float d = abs(length(xy - r.xy) - r.z);
    c += uPal[2] * r.w * (smoothstep(7., 0., d) * .9 + smoothstep(26., 0., d) * .2);
  }
  return vec4(c, 1.);
}`,
  make: function (S) {
    var c = S.c, g = S.g, W = S.W, H = S.H;
    var unit = Math.max(0.8, Math.min(W, H) / 720);
    var SEG = 9, fishes = [], rings = [], ringU = new Float32Array(24);
    var feed = null;   // 押している場所。鯉が集まる

    function makeFish() {
      var f = { x: S.rand(0, W), y: S.rand(0, H), a: S.rand(0, 6.28), v: S.rand(28, 50), ph: S.rand(0, 6.28),
        len: S.rand(120, 200) * unit, turn: 0, sx: [], sy: [], pat: [] };
      /* 模様: 白地に朱と墨のぶち */
      var kind = Math.random();
      for (var i = 0; i < SEG; i++) {
        f.sx.push(f.x - Math.cos(f.a) * i * f.len / SEG); f.sy.push(f.y - Math.sin(f.a) * i * f.len / SEG);
        f.pat.push(kind < 0.18 ? 3 : Math.random() < (kind < 0.6 ? 0.55 : 0.25) ? 3 : Math.random() < 0.16 ? 5 : 4);
      }
      return f;
    }
    var count = function () { return Math.round((5 + S.k.fish * 18) * Math.min(1.3, Math.max(0.6, W * H / 900000))); };
    for (var i = 0; i < count(); i++) fishes.push(makeFish());

    var pads = [];
    for (i = 0; i < Math.round(5 + W * H / 260000); i++) {
      pads.push({ x: S.rand(0.04, 0.96) * W, y: S.rand(0.04, 0.96) * H, r: S.rand(26, 62) * unit, a: S.rand(0, 6.28), ph: S.rand(0, 6.28) });
    }

    function ring(x, y, pw) { rings.push({ x: x, y: y, r: 4, pw: pw }); if (rings.length > 6) rings.shift(); }

    function width(u, len) {   // 体の幅（u: 0=頭 … 1=尾の付け根）
      return len * 0.125 * (0.2 + 0.8 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.22 + u * 0.78)), 0.8));
    }
    /* 背骨の両側に幅をとって、なめらかな輪郭にする */
    function outline(f, ox, oy) {
      var n = SEG, k, nx, ny, w, px = [], py = [];
      var hx = f.sx[0] + Math.cos(f.a) * f.len * 0.09 + ox, hy = f.sy[0] + Math.sin(f.a) * f.len * 0.09 + oy;
      px.push(hx); py.push(hy);
      for (var side = 1; side >= -1; side -= 2) {
        for (var j = 0; j < n; j++) {
          k = side > 0 ? j : n - 1 - j;
          var x0 = f.sx[Math.max(0, k - 1)], y0 = f.sy[Math.max(0, k - 1)], x1 = f.sx[Math.min(n - 1, k + 1)], y1 = f.sy[Math.min(n - 1, k + 1)];
          var d = Math.hypot(x1 - x0, y1 - y0) || 1; nx = -(y1 - y0) / d; ny = (x1 - x0) / d;
          w = width(k / (n - 1), f.len) * side;
          px.push(f.sx[k] + nx * w + ox); py.push(f.sy[k] + ny * w + oy);
        }
      }
      var m = px.length;
      c.beginPath();
      c.moveTo((px[m - 1] + px[0]) / 2, (py[m - 1] + py[0]) / 2);
      for (k = 0; k < m; k++) { var q = (k + 1) % m; c.quadraticCurveTo(px[k], py[k], (px[k] + px[q]) / 2, (py[k] + py[q]) / 2); }
      c.closePath();
    }
    function fins(f, ox, oy, fill) {
      /* 尾びれと胸びれ */
      var n = SEG, tx = f.sx[n - 1] + ox, ty = f.sy[n - 1] + oy;
      var ta = Math.atan2(f.sy[n - 1] - f.sy[n - 2], f.sx[n - 1] - f.sx[n - 2]);
      c.fillStyle = fill;
      c.beginPath();
      c.moveTo(tx, ty);
      c.quadraticCurveTo(tx + Math.cos(ta + 0.5) * f.len * 0.2, ty + Math.sin(ta + 0.5) * f.len * 0.2, tx + Math.cos(ta + 0.75) * f.len * 0.3, ty + Math.sin(ta + 0.75) * f.len * 0.3);
      c.quadraticCurveTo(tx + Math.cos(ta) * f.len * 0.12, ty + Math.sin(ta) * f.len * 0.12, tx + Math.cos(ta - 0.75) * f.len * 0.3, ty + Math.sin(ta - 0.75) * f.len * 0.3);
      c.quadraticCurveTo(tx + Math.cos(ta - 0.5) * f.len * 0.2, ty + Math.sin(ta - 0.5) * f.len * 0.2, tx, ty);
      c.fill();
      for (var s = -1; s <= 1; s += 2) {
        var bx = f.sx[2] + ox, by = f.sy[2] + oy, fa = f.a + Math.PI + s * (0.9 + 0.25 * Math.sin(f.ph * 1.3));
        c.beginPath();
        c.ellipse(bx + Math.cos(fa) * f.len * 0.13, by + Math.sin(fa) * f.len * 0.13, f.len * 0.12, f.len * 0.05, fa, 0, 6.283);
        c.fill();
      }
    }

    return {
      frame: function (dt) {
        var n = count(), i, k, f;
        while (fishes.length < n) fishes.push(makeFish());
        if (fishes.length > n) fishes.length = n;
        var calm = 1.25 - S.k.calm * 0.8;

        for (i = 0; i < fishes.length; i++) {
          f = fishes[i];
          /* 近くの鯉と向きをそろえ、近すぎれば離れる */
          var ax = 0, ay = 0, sxp = 0, syp = 0, m = 0;
          for (k = 0; k < fishes.length; k++) {
            if (k === i) continue;
            var o = fishes[k], dx = o.x - f.x, dy = o.y - f.y, d2 = dx * dx + dy * dy;
            if (d2 < 240 * 240 * unit * unit) {
              ax += Math.cos(o.a); ay += Math.sin(o.a); m++;
              if (d2 < 95 * 95 * unit * unit) { var d = Math.sqrt(d2) || 1; sxp -= dx / d; syp -= dy / d; }
            }
          }
          var want = f.a + Math.sin(S.t * 0.4 + f.ph) * 0.4 * dt;
          var tx = Math.cos(f.a), ty = Math.sin(f.a);
          if (m) { tx += ax / m * 0.6 + sxp * 1.1; ty += ay / m * 0.6 + syp * 1.1; }
          var speed = f.v;
          if (feed) {
            var fx = feed.x - f.x, fy = feed.y - f.y, fd = Math.hypot(fx, fy) || 1;
            if (fd > 80 * unit) { tx += fx / fd * 2.6; ty += fy / fd * 2.6; speed = f.v * (1.6 + Math.min(1.4, fd / 300)); }
            else { tx += -fy / fd * 1.5; ty += fx / fd * 1.5; }
          }
          /* 岸（画面の端）から少し出たら戻る */
          var mg = 90;
          if (f.x < -mg) tx += 1.5; if (f.x > W + mg) tx -= 1.5; if (f.y < -mg) ty += 1.5; if (f.y > H + mg) ty -= 1.5;
          want = Math.atan2(ty, tx);
          var da = Math.atan2(Math.sin(want - f.a), Math.cos(want - f.a));
          f.turn += (da * 1.6 - f.turn) * Math.min(1, dt * 3);
          f.a += f.turn * dt + Math.sin(S.t * 0.5 + f.ph * 3) * 0.12 * dt;
          f.ph += dt * (2.2 + speed * 0.05) * calm;
          f.x += Math.cos(f.a) * speed * dt * calm * unit; f.y += Math.sin(f.a) * speed * dt * calm * unit;
          /* 背骨: 頭を追いかけながら、左右にくねる */
          f.sx[0] = f.x; f.sy[0] = f.y;
          var seg = f.len / SEG;
          for (k = 1; k < SEG; k++) {
            var wob = Math.sin(f.ph - k * 0.75) * seg * 0.16 * (k / SEG);
            var px = f.sx[k - 1], py = f.sy[k - 1], qx = f.sx[k] - px, qy = f.sy[k] - py, qd = Math.hypot(qx, qy) || 1;
            qx /= qd; qy /= qd;
            f.sx[k] = px + qx * seg - qy * wob; f.sy[k] = py + qy * seg + qx * wob;
          }
        }

        /* 影 → 体 → 模様 → 葉 の順に描く */
        for (i = 0; i < fishes.length; i++) { f = fishes[i]; outline(f, 9 * unit, 12 * unit); c.fillStyle = 'rgba(0,6,6,0.34)'; c.fill(); }
        for (i = 0; i < fishes.length; i++) {
          f = fishes[i];
          fins(f, 0, 0, S.col(4, 0.5));
          outline(f, 0, 0);
          c.save(); c.clip();
          c.fillStyle = S.mixc(4, 2, 0.1); c.fillRect(f.x - f.len * 1.3, f.y - f.len * 1.3, f.len * 2.6, f.len * 2.6);
          for (k = 0; k < SEG; k++) {
            if (f.pat[k] === 4) continue;
            c.fillStyle = S.col(f.pat[k], f.pat[k] === 5 ? 0.9 : 1);
            c.beginPath(); c.arc(f.sx[k], f.sy[k], f.len * (0.085 + 0.03 * Math.sin(k * 2.1 + f.len)), 0, 6.283); c.fill();
          }
          /* 背中の光: 上から当たる明るさ */
          var gr = c.createLinearGradient(f.sx[0], f.sy[0], f.sx[SEG - 1], f.sy[SEG - 1]);
          gr.addColorStop(0, 'rgba(255,255,255,0.12)'); gr.addColorStop(0.5, 'rgba(0,30,30,0.1)'); gr.addColorStop(1, 'rgba(0,30,30,0.42)');
          c.fillStyle = gr; c.fillRect(f.x - f.len * 1.3, f.y - f.len * 1.3, f.len * 2.6, f.len * 2.6);
          c.restore();
        }
        for (i = 0; i < pads.length; i++) {
          var p = pads[i], bob = Math.sin(S.t * 0.35 + p.ph) * 3;
          c.save(); c.translate(p.x + bob, p.y + bob * 0.6); c.rotate(p.a + Math.sin(S.t * 0.12 + p.ph) * 0.12);
          c.fillStyle = 'rgba(0,6,6,0.3)'; c.beginPath(); c.arc(10 * unit, 13 * unit, p.r, 0.25, 6.03); c.lineTo(10 * unit, 13 * unit); c.fill();
          var pg = c.createRadialGradient(-p.r * 0.3, -p.r * 0.3, p.r * 0.1, 0, 0, p.r);
          pg.addColorStop(0, S.mixc(2, 1, 0.35)); pg.addColorStop(1, S.mixc(1, 0, 0.25));
          c.fillStyle = pg; c.beginPath(); c.arc(0, 0, p.r, 0.25, 6.03); c.lineTo(0, 0); c.fill();
          c.strokeStyle = S.col(2, 0.28); c.lineWidth = 1;
          for (k = 0; k < 7; k++) { var ra = 0.6 + k * 0.84; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(ra) * p.r * 0.92, Math.sin(ra) * p.r * 0.92); c.stroke(); }
          c.restore();
        }

        /* 波紋 */
        ringU.fill(0);
        for (i = rings.length - 1; i >= 0; i--) {
          var r = rings[i]; r.r += dt * 110; r.pw *= Math.pow(0.35, dt);
          if (r.pw < 0.02) { rings.splice(i, 1); continue; }
          ringU.set([r.x, r.y, r.r, r.pw], i * 4);
        }
        if (feed) g.dot(feed.x, feed.y, 46 * unit, S.pal[4], 0.1);
        /* ときどき鯉が水面をつつく */
        if (Math.random() < dt * 0.5 && fishes.length) { f = fishes[Math.floor(Math.random() * fishes.length)]; ring(f.x, f.y, 0.35); S.ping(f.x, f.y, 0.25); }
      },
      uniforms: function () { return { uRing: ringU }; },
      down: function (p) { feed = { x: p.x, y: p.y, id: p.id }; ring(p.x, p.y, 1); },
      drag: function (p) { if (feed && feed.id === p.id) { feed.x = p.x; feed.y = p.y; if (Math.random() < 0.12) ring(p.x, p.y, 0.4); } },
      up: function (p) { if (feed && feed.id === p.id) feed = null; }
    };
  }
});
