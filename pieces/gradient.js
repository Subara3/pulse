/* GRADIENT — ゆっくり形を変える丘を斜めから見おろす。金色の玉が、いちばん急な下り坂へ転がって谷にたまる。
   丘の高さは粗い面に焼き、frag が手前から奥へたどって見える斜面を探す。玉は JS で転がし、丘の陰に入ったら隠す */
PULSE.piece('gradient', {
  pal: ['#03060b', '#071c30', '#0f7479', '#5b3b80', '#f07c5a', '#ffcf73', '#fff8e4'],
  look: { bloom: 0.6, thr: 0.8, grain: 0.04, vig: 0.34, trail: 0.9 },
  music: { mood: 'drift', touch: 'drop' },
  ctl: [
    { k: 'beads', label: 'BEADS', v: 0.6 },
    { k: 'roll', label: 'ROLL', v: 0.5 },
    { k: 'shift', label: 'SHIFT', v: 0.45 },
    { k: 'lines', opts: ['RELIEF', 'LINES'] }
  ],
  sims: [{
    /* 地面の高さ（r）と傾き（gb） */
    name: 'h', scale: 0.4, max: 560,
    frag: `
uniform vec4 uB[20];    // 山と谷: x, y（CSS px）, 広がり, 高さ
uniform vec4 uG;        // 地面の奥の端, 手前の端, 盛り上がりの px, 奥行きの縮み
float land(vec2 xy, out vec2 gr) {
  float h = 0.; gr = vec2(0.);
  for (int i = 0; i < 20; i++) {
    vec4 b = uB[i];
    if (b.w == 0.) continue;
    vec2 d = xy - b.xy; float s2 = b.z * b.z;
    float e = b.w * exp(-dot(d, d) / (2. * s2));
    h += e; gr -= e * d / s2;
  }
  return h;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 gr; float h = land(vec2(xy.x, mix(uG.x, uG.y, uv.y)), gr);
  return vec4(h, gr * 100., 1.);
}`
  }],
  frag: `
uniform vec4 uG;
uniform float uU;       // 画面の短い辺
vec3 gnd(float x, float y) { vec3 t = texture(u_h, vec2(x / uRes.x, (y - uG.x) / (uG.y - uG.x))).rgb; return vec3(t.r, t.gb * .01); }
vec4 pix(vec2 sc, vec2 uv, vec2 p) {
  /* 手前から奥へたどり、最初に当たった斜面がその画素に見えるもの */
  float mid = uRes.y * .5, base = (sc.y - mid) / uG.w + mid, sp = 1.5 * uG.z / uG.w, y = base + sp, st = sp / 17., f0 = 1., f1 = 1.;
  for (int i = 0; i < 36; i++) {
    f1 = (y - mid) * uG.w + mid - gnd(sc.x, y).x * uG.z - sc.y;
    if (f1 < 0.) break;
    f0 = f1; y -= st;
  }
  y += st * sat(-f1 / max(f0 - f1, 1e-3));
  vec2 xy = vec2(sc.x, y);
  vec3 gd = gnd(xy.x, xy.y); vec2 gr = gd.yz; float h = gd.x;
  float t = sat(.5 + h * .4);
  /* 平らなところは暗い藍。谷は青緑に明るみ、山は紫から珊瑚色になる */
  vec3 c = mix(uPal[1], uPal[2] * .7, smoothstep(-.05, -1., h));
  c = mix(c, uPal[2] * 1.25 + uPal[6] * .05, smoothstep(-1., -2., h));
  c = mix(c, uPal[3], smoothstep(.05, .62, h));
  c = mix(c, uPal[4], smoothstep(.55, 1.35, h));
  float gm = length(gr);
  vec3 n = normalize(vec3(-gr * uG.z * 1.15, 1.));
  float sh = dot(n, normalize(vec3(-.72, -.25, .55)));
  float tex = .86 + .28 * fbm2(xy * .018 + h * 1.5);
  vec3 lineC = mix(uPal[2], uPal[4], smoothstep(.35, .8, t)) * 1.5 + uPal[6] * .12;
  float nL = 7.;
  float gq = max(gm, .0009);
  float lv = smoothstep(.0004, .0013, gm);
  float l1 = lv * smoothstep(1.7, .5, abs(fract(h * nL + .5) - .5) / (gq * nL));
  float l5 = lv * smoothstep(2.8, .9, abs(fract(h * nL * .25 + .5) - .5) / (gq * nL * .25));
  if (uK[3] > .5) {
    c = c * .16 + lineC * (l1 * .55 + l5 * .9);
  } else {
    c *= (.24 + .95 * sat(sh) + .3 * pow(sat(sh), 6.)) * tex;
    c += lineC * (l1 * .13 + l5 * .26);
    /* 丘が落とす影 */
    float sd = 0.;
    for (int i = 1; i < 7; i++) { vec2 q = xy - vec2(-.94, -.33) * -1. * float(i) * uU * .035; sd = max(sd, (gnd(q.x, q.y).x - h) * uG.z - float(i) * uU * .035 * .62); }
    c *= 1. - .5 * smoothstep(0., uU * .03, sd);
    /* 奥はかすむ */
    c = mix(c, uPal[1] * .8, .45 * smoothstep(.45, -.05, uv.y));
    /* 深い谷の底はうっすら光る */
    c += uPal[2] * .22 * smoothstep(-.5, -1.4, h);
  }
  float f = exp(-dot(sc - uPtr.xy, sc - uPtr.xy) / 9000.) * uPtr.w;
  c += uPal[5] * f * .12;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, U = Math.min(W, H), R = Math.sqrt(W * H);
    var CA = 0.66, AM = U * 0.15, GA = H / 2 - H / 2 / CA - AM * 1.2 / CA, GB = H / 2 + H / 2 / CA + AM * 1.2 / CA, GH = GB - GA;
    var NB = 12, bumps = [], dents = [], BU = new Float32Array(80);
    var cols = W >= H ? 4 : 3, rows = W >= H ? 3 : 4, cells = [], i;
    for (i = 0; i < cols * rows; i++) cells.push(i);
    cells.sort(function () { return Math.random() - 0.5; });
    for (i = 0; i < NB; i++) {
      var cx = cells[i] % cols, cy = Math.floor(cells[i] / cols);
      bumps.push({
        bx: (cx + 0.5 + S.rand(-0.25, 0.25)) / cols * W, by: GA + (cy + 0.5 + S.rand(-0.25, 0.25)) / rows * GH,
        s: S.rand(0.15, 0.22) * R * 0.78, a: S.rand(0.75, 1.15), w: S.rand(0.045, 0.1), ph: ((cx + cy) % 2 ? 1.57 : 4.71) + S.rand(-1.1, 1.1),
        wx: S.rand(0.02, 0.05), wy: S.rand(0.02, 0.05), px: S.rand(0, 6.28), py: S.rand(0, 6.28), r: S.rand(0.08, 0.2) * R
      });
    }
    var clock = S.rand(0, 100);
    function terrain() {
      BU.fill(0);
      for (var i = 0; i < NB; i++) {
        var b = bumps[i];
        BU[i * 4] = b.bx + Math.sin(clock * b.wx + b.px) * b.r;
        BU[i * 4 + 1] = b.by + Math.cos(clock * b.wy + b.py) * b.r;
        BU[i * 4 + 2] = b.s;
        var a = Math.sin(clock * b.w + b.ph) * 1.35;       // 山がゆっくり沈んで谷になり、また盛り上がる
        BU[i * 4 + 3] = Math.max(-1, Math.min(1, a)) * b.a || 1e-4;
      }
      for (i = 0; i < dents.length && i < 8; i++) {
        var d = dents[i], o = (NB + i) * 4;
        BU[o] = d.x; BU[o + 1] = d.y; BU[o + 2] = d.s; BU[o + 3] = d.a || -1e-4;
      }
    }
    var NBT = 0, GX = 0, GY = 0;
    /* その場所の傾き（シェーダーと同じ式） */
    function slope(x, y) {
      var gx = 0, gy = 0;
      for (var i = 0; i < NBT; i++) {
        var o = i * 4, a = BU[o + 3];
        var dx = x - BU[o], dy = y - BU[o + 1], s2 = BU[o + 2] * BU[o + 2], q = (dx * dx + dy * dy) / (2 * s2);
        if (q > 9) continue;
        var e = a * Math.exp(-q) / s2;
        gx -= e * dx; gy -= e * dy;
      }
      GX = gx; GY = gy;
    }
    function height(x, y) {
      var h = 0;
      for (var i = 0; i < NBT; i++) {
        var o = i * 4, dx = x - BU[o], dy = y - BU[o + 1];
        h += BU[o + 3] * Math.exp(-(dx * dx + dy * dy) / (2 * BU[o + 2] * BU[o + 2]));
      }
      return h;
    }

    /* 地面の点が画面のどの高さに見えるか、その逆 */
    function sy(x, y) { return (y - H / 2) * CA + H / 2 - height(x, y) * AM; }
    function ground(x, s) {
      var b = (s - H / 2) / CA + H / 2, sp = 1.5 * AM / CA;
      for (var y = b + sp; y > b - sp; y -= sp / 30) if (sy(x, y) < s) return y;
      return b;
    }
    var MAXN = Math.max(110, Math.min(230, Math.round(W * H / 4600))), ord = [];
    var X = new Float32Array(MAXN), Y = new Float32Array(MAXN), VX = new Float32Array(MAXN), VY = new Float32Array(MAXN);
    var PX = new Float32Array(MAXN), PY = new Float32Array(MAXN), still = new Float32Array(MAXN), nb = new Uint8Array(MAXN), life = new Float32Array(MAXN), wait = new Float32Array(MAXN);
    var lastPing = 0, SA = new Float32Array(MAXN), SY = new Float32Array(MAXN), top = S.top, DK = S.mix(4, 5, 0.35).map(function (v) { return v * 0.45; });
    /* 高いところを選んで落とす */
    function drop(k, anywhere) {
      var bx = 0, by = 0, bh = -9;
      for (var t = 0; t < (anywhere ? 1 : 4); t++) {
        var x = S.rand(0.03, 0.97) * W, y = GA + S.rand(0.03, 0.97) * GH, h = height(x, y);
        if (h > bh) { bh = h; bx = x; by = y; }
      }
      X[k] = PX[k] = bx; Y[k] = PY[k] = by; VX[k] = VY[k] = 0; still[k] = 0; life[k] = 0; wait[k] = S.rand(1.5, 5);
    }
    terrain(); NBT = NB;
    for (i = 0; i < MAXN; i++) { drop(i, i % 3 === 0); life[i] = 1; ord.push(i); }
    var D = Math.max(12, U / 40), col = [0, 0, 0];

    return {
      frame: function (dt) {
        var pal = S.pal, k, j, dx, dy, d;
        clock += dt * (0.15 + S.k.shift * 2.2);
        /* 指のくぼみ: 押しているあいだは深くなり、離すと浅くなって消える */
        for (k = dents.length - 1; k >= 0; k--) {
          var q = dents[k];
          if (q.held) q.a += (q.t - q.a) * Math.min(1, dt * 9);
          else { q.a *= Math.pow(q.fade, dt); if (q.a > -0.03) dents.splice(k, 1); }
        }
        terrain(); NBT = NB + Math.min(8, dents.length);

        var N = Math.round(MAXN * (0.25 + 0.75 * S.k.beads)), G = (16000 + S.k.roll * 52000) * (U / 720);
        var damp = Math.pow(0.36, dt);
        for (k = 0; k < N; k++) {
          PX[k] = X[k]; PY[k] = Y[k];
          slope(X[k], Y[k]);
          VX[k] = (VX[k] - GX * G * dt) * damp; VY[k] = (VY[k] - GY * G * dt) * damp;
          X[k] += VX[k] * dt; Y[k] += VY[k] * dt;
        }
        /* 粒どうしは重ならない。谷底では押し合って水たまりの形に広がる */
        nb.fill(0);
        for (var pass = 0; pass < 2; pass++) for (k = 0; k < N; k++) {
          var xk = X[k], yk = Y[k];
          for (j = k + 1; j < N; j++) {
            dx = X[j] - xk; if (dx > D || dx < -D) continue;
            dy = Y[j] - yk; if (dy > D || dy < -D) continue;
            d = dx * dx + dy * dy;
            if (d >= D * D || d < 1e-6) continue;
            d = Math.sqrt(d);
            if (!pass) { nb[k]++; nb[j]++; }
            var push = (D - d) * 0.5 / d;
            X[k] -= dx * push; Y[k] -= dy * push; X[j] += dx * push; Y[j] += dy * push;
            xk = X[k]; yk = Y[k];
          }
        }
        for (k = 0; k < N; k++) {
          var mx = X[k] - PX[k], my = Y[k] - PY[k], idt = 1 / Math.max(dt, 0.004), sp = Math.sqrt(mx * mx + my * my) * idt;
          VX[k] = mx * idt; VY[k] = my * idt;   // 押し合ったあとの実際の動きを速さにする
          life[k] = Math.min(1, life[k] + dt * 2.2);
          still[k] = sp < 9 || nb[k] > 3 ? still[k] + dt : Math.max(0, still[k] - dt * 2);   // たまりの中にいるあいだも数える
          /* 止まってしばらくすると消えて、別の高いところにまた落ちる */
          SA[k] = 0;
          if (still[k] > wait[k] || X[k] < -20 || X[k] > W + 20 || Y[k] < GA - 20 || Y[k] > GB + 20) {
            drop(k);
            if (S.t - lastPing > 3.5 && Math.random() < 0.3) { S.ping(X[k], H / 2, 0.22); lastPing = S.t; }
            continue;
          }
          var fade = life[k] * Math.min(1, (wait[k] - still[k]) * 1.5), f = Math.max(0, Math.min(1, (sp - 10) / 110));
          col[0] = pal[5][0] + (pal[6][0] - pal[5][0]) * f; col[1] = pal[5][1] + (pal[6][1] - pal[5][1]) * f; col[2] = pal[5][2] + (pal[6][2] - pal[5][2]) * f;
          /* 手前の丘に隠れているか */
          var s1 = sy(X[k], Y[k]), hid = 0;
          for (j = 1; j < 9; j++) hid = Math.max(hid, s1 - D * 0.3 - sy(X[k], Y[k] + j * D * 1.3));
          fade *= Math.max(0, 1 - hid / (D * 0.5));
          SA[k] = fade; SY[k] = s1;
          /* 転がった跡 */
          if (f > 0.05 && fade > 0.02) g.line(PX[k], sy(PX[k], PY[k]) - D * 0.4, X[k], s1 - D * 0.4, D * 0.5, col, 0.09 * f * fade);
        }
        /* 奥から順に、影・玉・照り */
        ord.sort(function (a, b) { return Y[a] - Y[b]; });
        for (k = 0; k < MAXN; k++) {
          j = ord[k]; if (j >= N || SA[j] < 0.02) continue;
          var a = SA[j], r = D * 0.52, x1 = X[j], y1 = SY[j] - r * 0.8;
          top.disc(x1 + r * 0.7, y1 + r * 0.75, r * 0.95, pal[0], 0.45 * a);
          top.disc(x1, y1, r, DK, a);
          top.disc(x1 - r * 0.14, y1 - r * 0.14, r * 0.8, pal[5], 0.75 * a);
          top.dot(x1 - r * 0.32, y1 - r * 0.36, r * 0.5, pal[6], 0.75 * a);
        }
        for (k = 0; k < dents.length; k++) if (dents[k].held) g.dot(dents[k].x, sy(dents[k].x, dents[k].y), 54, pal[5], 0.012);
      },
      uniforms: function () { return { uB: BU, uU: U, uG: [GA, GB, AM, CA] }; },
      down: function (p) {
        var y = ground(p.x, p.y);
        dents.push({ id: p.id, held: true, x: p.x, y: y, s: U * 0.115, a: -0.45, t: -1.7, fade: 0.72, lx: p.x, ly: y });
        while (dents.length > 8) dents.shift();
      },
      drag: function (p) {
        var gy = (p.y - H / 2) / CA + H / 2;
        for (var k = 0; k < dents.length; k++) {
          var q = dents[k];
          if (!q.held || q.id !== p.id) continue;
          /* 通った跡に浅いくぼみを残す */
          if (Math.hypot(p.x - q.lx, gy - q.ly) > U * 0.085) {
            dents.push({ held: false, x: q.lx, y: q.ly, s: U * 0.065, a: -0.7, fade: 0.82 });
            q.lx = p.x; q.ly = gy;
            if (dents.length > 8) for (var j = 0; j < dents.length; j++) if (!dents[j].held) { dents.splice(j, 1); break; }
          }
          q.x = p.x; q.y = gy;
          break;
        }
      },
      up: function (p) {
        for (var k = 0; k < dents.length; k++) if (dents[k].held && dents[k].id === p.id) dents[k].held = false;
      }
    };
  }
});
