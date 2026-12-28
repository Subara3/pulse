/* BILLIARD — 角の丸い台の上を、玉が壁で跳ね返りながら走り続ける。
   台（羅紗・クッション・木の枠）と玉はシェーダー、通った跡の線は 2D キャンバス（シェーダーが羅紗の上に重ねる）、尾と火花は光の層 */
PULSE.piece('billiard', {
  pal: ['#040705', '#0b1712', '#0a3626', '#1d8a5c', '#7c3f1b', '#f6ecd4', '#ffc531', '#f24a3a'],
  look: { bloom: 0.7, thr: 0.74, grain: 0.04, vig: 0.38, trail: 0.9 },
  music: { mood: 'wood', touch: 'mallet' },
  ink: true,
  order: 'ink frag glow',
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.32 },
    { k: 'balls', label: 'BALLS', v: 0.8 },
    { k: 'shape', opts: ['STADIUM', 'ELLIPSE', 'CIRCLE'] }
  ],
  frag: `
uniform vec2 uC;        // 台の中心（CSS px）
uniform float uS;       // 台の 1 単位が何 px か
uniform float uTall;    // 縦長の画面では台を縦に置く
uniform float uShape;
uniform vec4 uBall[8];  // x, y, 半径（px）, 色の番号
const float CW = .07, RW = .2;
vec2 world(vec2 xy) { vec2 d = (xy - uC) / uS; return uTall > .5 ? vec2(d.y, -d.x) : d; }
/* 羅紗の縁までの距離（内側が負） */
float sdT(vec2 q) {
  if (uShape < .5) return length(vec2(max(abs(q.x) - 1., 0.), q.y)) - 1.;
  if (uShape < 1.5) { vec2 ab = vec2(2., 1.); float k1 = length(q / ab), k2 = length(q / (ab * ab)); return k1 * (k1 - 1.) / max(k2, 1e-4); }
  return length(q) - 1.;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 q = world(xy);
  float sd = sdT(q);
  /* 縁の向き（画面の上で）。枠の面取りの明暗に使う */
  vec2 gr = normalize(vec2(sdT(world(xy + vec2(1.5, 0.))) - sd, sdT(world(xy + vec2(0., 1.5))) - sd) + 1e-6);
  vec2 L2 = normalize(vec2(-.55, -.8));
  vec3 col;
  if (sd < 0.) {
    /* 羅紗: 真上の灯りが中央にたまる */
    float lamp = exp(-dot(q * vec2(.55, .9), q * vec2(.55, .9)) * 1.3);
    col = mix(uPal[2] * .8, uPal[3] * 1.1, .06 + .94 * lamp);
    col *= .9 + .2 * n2(xy * .9) * n2(xy * 2.3 + 7.) + .06 * (h21(floor(xy * 1.5)) - .5);
    /* 通った跡の線 */
    vec4 t = texture(uInk, uv);
    if (t.a > 0.) { vec3 lc = pow(t.rgb / t.a, vec3(2.2)); col = col * (1. - .35 * t.a) + lc * t.a * (.75 + .5 * lamp); }
    /* クッションが落とす影と、玉の影 */
    col *= 1. - .55 * smoothstep(-.1, 0., sd + .5 * dot(gr, L2) * .06);
    for (int i = 0; i < 8; i++) {
      vec4 b = uBall[i];
      if (b.z <= 0.) continue;
      col *= 1. - .6 * smoothstep(b.z * 1.35, b.z * .45, length(xy - b.xy - vec2(.32, .46) * b.z));
    }
  } else if (sd < CW) {
    /* クッション: 羅紗を巻いた斜めの面 */
    float u = sd / CW;
    col = mix(uPal[3], uPal[2], .35 + .5 * u) * (.75 + .7 * max(dot(gr, -L2), 0.) + .15 * u);
    col += uPal[3] * smoothstep(.2, 0., u) * .35;
  } else if (sd < CW + RW) {
    /* 木の枠: 縁に沿った木目と、両端の面取り */
    float u = (sd - CW) / RW;
    float grain = sin(sd * 120. + fbm2(q * vec2(5., 5.) + 2.) * 14.) * .5 + .5;
    col = uPal[4] * (.4 + .55 * grain * fbm2(q * 9.) + .3 * fbm2(q * 2.));
    float bev = smoothstep(.16, 0., u) * dot(gr, L2) + smoothstep(.84, 1., u) * dot(gr, -L2);
    col *= 1. + .8 * bev;
    col *= .75 + .5 * exp(-dot(q * vec2(.4, .7), q * vec2(.4, .7)));
    /* 真鍮の目印 */
    float a = uShape < .5 ? (abs(q.x) < 1. ? q.x * 2. : atan(q.y, abs(q.x) - 1.) / (PI / 4.)) : atan(q.y, q.x) / (PI / 8.);
    float sp = uShape < .5 ? (abs(q.x) < 1. ? .5 : .9) : .55;
    float dd = length(vec2((fract(a + .5) - .5) * sp, (u - .5) * RW));
    col = mix(col, mix(uPal[6], uPal[5], .35) * (.8 + .5 * max(dot(gr, L2), 0.)), smoothstep(.024, .016, dd));
  } else {
    /* 台の外: 暗い床に、台の影と灯りのこぼれ */
    float o = sd - CW - RW;
    col = mix(uPal[0], uPal[1], .5 + .5 * fbm2(p * 1.2)) * (.35 + .65 * smoothstep(0., .35, o + .12 * dot(gr, L2)));
    col += uPal[3] * .05 * exp(-o * 3.);
  }
  /* 玉 */
  for (int i = 0; i < 8; i++) {
    vec4 b = uBall[i];
    if (b.z <= 0.) continue;
    vec2 o = xy - b.xy;
    float d = length(o);
    if (d > b.z + 1.) continue;
    vec3 n = vec3(o / b.z, sqrt(max(0., 1. - d * d / (b.z * b.z))));
    vec3 Ld = normalize(vec3(-.45, -.65, .75));
    vec3 base = uPal[int(b.w + .5)];
    vec3 bc = base * (.22 + .95 * max(dot(n, Ld), 0.)) + uPal[3] * .12 * max(-n.y * .5 + .2, 0.);
    bc += vec3(1.) * pow(max(dot(reflect(-Ld, n), vec3(0., 0., 1.)), 0.), 38.) * 1.1;
    col = mix(col, bc, smoothstep(b.z + .8, b.z - .8, d));
  }
  vec2 f = xy - uPtr.xy;
  col += uPal[5] * exp(-dot(f, f) / 6000.) * uPtr.w * .1;
  return vec4(col, 1.);
}`,
  make: function (S) {
    var c = S.c, g = S.g, W = S.W, H = S.H, tall = H > W;
    var CW = 0.07, RW = 0.2, RB = 0.075, EPS = 1e-7;
    var U = tall ? Math.min(W * 0.96 / (2 * (1 + CW + RW)), H * 0.9 / (2 * (2 + CW + RW)))
                 : Math.min(W * 0.96 / (2 * (2 + CW + RW)), H * 0.9 / (2 * (1 + CW + RW)));
    var CX = W / 2, CY = H / 2, shape = Math.round(S.k.shape), live = false;
    function X(x, y) { return tall ? CX - y * U : CX + x * U; }
    function Y(x, y) { return tall ? CY + x * U : CY + y * U; }

    /* 点 (x,y) から向き (dx,dy) に進んで最初に当たる壁。HIT = [距離, 法線x, 法線y]。玉の半径ぶん内側で跳ね返す */
    var HIT = [0, 0, 0];
    function hit(x, y, dx, dy) {
      var t, hx, best = 1e9, nx = 0, ny = 0;
      if (shape) {
        var a = (shape === 1 ? 2 : 1) - RB, b = 1 - RB;
        var A = dx * dx / (a * a) + dy * dy / (b * b), B = 2 * (x * dx / (a * a) + y * dy / (b * b)), C = x * x / (a * a) + y * y / (b * b) - 1;
        var D = B * B - 4 * A * C;
        t = D < 0 ? -1 : (-B + Math.sqrt(D)) / (2 * A);
        nx = (x + dx * t) / (a * a); ny = (y + dy * t) / (b * b);
        var l = Math.hypot(nx, ny) || 1;
        HIT[0] = t; HIT[1] = nx / l; HIT[2] = ny / l;
        return;
      }
      var SR = 1 - RB;
      if (dy > EPS) { t = (SR - y) / dy; hx = x + dx * t; if (t > EPS && hx >= -1 && hx <= 1 && t < best) { best = t; nx = 0; ny = 1; } }
      if (dy < -EPS) { t = (-SR - y) / dy; hx = x + dx * t; if (t > EPS && hx >= -1 && hx <= 1 && t < best) { best = t; nx = 0; ny = -1; } }
      for (var side = -1; side <= 1; side += 2) {
        var Xc = x - side, B2 = Xc * dx + y * dy, D2 = B2 * B2 - (Xc * Xc + y * y - SR * SR);
        if (D2 < 0) continue;
        var s2 = Math.sqrt(D2);
        for (var k = 0; k < 2; k++) {
          t = k ? -B2 - s2 : -B2 + s2;
          if (t <= EPS || t >= best) continue;
          hx = x + dx * t;
          if (side > 0 ? hx < 1 - 1e-9 : hx > -1 + 1e-9) continue;
          best = t; nx = (hx - side) / SR; ny = (y + dy * t) / SR;
        }
      }
      HIT[0] = best; HIT[1] = nx; HIT[2] = ny;
    }
    function inside(x, y) {
      var b = 1 - RB;
      if (shape === 1) { var a = 2 - RB; return x * x / (a * a) + y * y / (b * b) < 1; }
      if (shape === 2) return x * x + y * y < b * b;
      if (Math.abs(x) <= 1) return Math.abs(y) < b;
      var cx = x > 0 ? 1 : -1;
      return (x - cx) * (x - cx) + y * y < b * b;
    }

    /* 玉。跳ね返った点を輪の形の配列に覚えておく */
    function aim(b) {
      hit(b.x, b.y, b.dx, b.dy);
      if (!(HIT[0] > 0 && HIT[0] < 10)) { b.x *= 0.5; b.y *= 0.5; hit(b.x, b.y, b.dx, b.dy); }   /* 数値の誤差で外へ抜けたら戻す */
      b.left = HIT[0]; b.nx = HIT[1]; b.ny = HIT[2];
    }
    function mark(b, x, y) { b.bx[b.head] = x; b.by[b.head] = y; b.head = (b.head + 1) % b.cap; if (b.n < b.cap) b.n++; }
    function ball(x, y, ang, ci, cap) {
      var b = { x: x, y: y, dx: Math.cos(ang), dy: Math.sin(ang), left: 0, nx: 0, ny: 0, ci: ci, cap: cap,
        bx: new Float32Array(cap), by: new Float32Array(cap), n: 0, head: 0, fade: 1, grow: 0, life: 0, lx: x, ly: y };
      mark(b, x, y); aim(b);
      return b;
    }
    /* 距離 s だけ進める。跳ね返った回数を返す */
    function go(b, s) {
      var n = 0, guard = 0;
      while (s > 0 && guard++ < 50) {
        if (s < b.left) { b.x += b.dx * s; b.y += b.dy * s; b.left -= s; s = 0; }
        else {
          b.x += b.dx * b.left; b.y += b.dy * b.left; s -= b.left;
          var d = b.dx * b.nx + b.dy * b.ny;
          b.dx -= 2 * d * b.nx; b.dy -= 2 * d * b.ny;
          var l = Math.hypot(b.dx, b.dy); b.dx /= l; b.dy /= l;
          mark(b, b.x, b.y); aim(b); n++;
        }
      }
      return n;
    }
    var MAXB = 30, COLS = [5, 6, 7, 5, 6, 7], balls = [], dying = [], sparks = [], made = 0;
    function randomBall(warm) {
      var x, y;
      do { x = S.rand(-2, 2); y = S.rand(-1, 1); } while (!inside(x * 0.9, y * 0.9));
      var b = ball(x * 0.9, y * 0.9, S.rand(0, 6.283), COLS[made++ % 6], MAXB);
      if (warm) { go(b, MAXB * 2.4); b.grow = 1; }   /* すでに長く走ったところから見せる */
      return b;
    }
    function count() { return 1 + Math.round(S.k.balls * 5); }
    function refill(warm) {
      while (balls.length < count()) balls.push(randomBall(warm));
      while (balls.length > count()) dying.push(balls.shift());
    }
    refill(true);

    /* 跡の線を、古いものほど薄く引く */
    function web(b, alpha, wd) {
      var n = b.n, G = b.cap > 16 ? 6 : 2, per = Math.ceil(n / G), i, s;
      c.lineWidth = wd;
      for (var k = 0; k < G; k++) {
        var s0 = k * per, s1 = Math.min(n - 1, s0 + per);
        if (s0 > n - 1) break;
        var age = (k + 1) / G;
        c.strokeStyle = S.col(b.ci, (0.05 + age * age * age * 0.7) * alpha);
        c.beginPath();
        for (s = s0; s <= s1; s++) {
          i = (b.head - n + s + b.cap) % b.cap;
          if (s === s0) c.moveTo(X(b.bx[i], b.by[i]), Y(b.bx[i], b.by[i])); else c.lineTo(X(b.bx[i], b.by[i]), Y(b.bx[i], b.by[i]));
        }
        if (s1 === n - 1) c.lineTo(X(b.x, b.y), Y(b.x, b.y));
        c.stroke();
      }
    }
    /* 進めて、尾と跳ね返りの光を足す */
    function run(b, s, r, a) {
      var x0 = X(b.x, b.y), y0 = Y(b.x, b.y), nb = go(b, s), x1 = X(b.x, b.y), y1 = Y(b.x, b.y), col = S.pal[b.ci];
      if (nb) {
        var i = (b.head - 1 + b.cap) % b.cap, hx = X(b.bx[i], b.by[i]), hy = Y(b.bx[i], b.by[i]);
        if (nb === 1) g.line(x0, y0, hx, hy, r, col, a, 1);
        g.line(hx, hy, x1, y1, r, col, a, 1);
        g.dot(hx, hy, r * 2.2, col, a * 2.2);
      } else g.line(x0, y0, x1, y1, r, col, a, 1);
      return nb;
    }

    var ballU = new Float32Array(32), swapT = 26, pingT = 0, lastP = null, flash = null;
    function toWorld(p) {
      var dx = (p.x - CX) / U, dy = (p.y - CY) / U, x = tall ? dy : dx, y = tall ? -dx : dy, k = 1, n = 0;
      while (!inside(x * k, y * k) && n++ < 80) k *= 0.96;
      return [x * k * 0.995, y * k * 0.995];
    }
    function spark(q, ang) {
      var b = ball(q[0], q[1], ang, Math.random() < 0.5 ? 5 : 6, 10);
      b.life = 5;
      sparks.push(b);
      if (sparks.length > 80) sparks.shift();
    }

    return {
      frame: function (dt) {
        live = true;
        var i, b, step = (0.35 + S.k.speed * 2.6) * dt, rb = RB * U;
        /* しばらくごとに、いちばん古い玉が新しい玉に入れ替わる */
        swapT -= dt;
        if (swapT <= 0) { balls.push(randomBall(false)); dying.push(balls.shift()); swapT = S.rand(24, 32); }
        refill(false);
        pingT -= dt;
        ballU.fill(0);
        var slot = 0;
        c.lineCap = 'round'; c.lineJoin = 'round';
        for (i = 0; i < balls.length; i++) {
          b = balls[i];
          b.grow = Math.min(1, b.grow + dt * 1.5);
          if (run(b, step, rb * 1.5, 0.05) && pingT <= 0) { S.ping(X(b.x, b.y), Y(b.x, b.y), 0.25); pingT = S.rand(2.5, 5); }
          web(b, b.grow, 1.25);
          if (slot < 8) { ballU.set([X(b.x, b.y), Y(b.x, b.y), rb * b.grow, b.ci], slot * 4); slot++; }
        }
        for (i = dying.length - 1; i >= 0; i--) {
          b = dying[i];
          b.fade -= dt * 0.35;
          if (b.fade <= 0) { dying.splice(i, 1); continue; }
          go(b, step);
          web(b, b.fade, 1.25);
          if (slot < 8) { ballU.set([X(b.x, b.y), Y(b.x, b.y), rb * Math.min(1, b.fade * 2), b.ci], slot * 4); slot++; }
        }
        /* 触って出した小さな玉は、光の粒として走る */
        for (i = sparks.length - 1; i >= 0; i--) {
          b = sparks[i];
          b.life -= dt;
          if (b.life <= 0) { sparks.splice(i, 1); continue; }
          var a = Math.min(1, b.life / 2);
          run(b, step * 1.15, rb * 0.24, 0.08 * a);
          g.dot(X(b.x, b.y), Y(b.x, b.y), rb * 0.26, S.pal[b.ci], 0.3 * a, 0);
          web(b, 0.55 * a, 1);
        }
        /* 押した所がぱっと灯る */
        if (flash) {
          flash.t += dt;
          if (flash.t > 0.5) flash = null;
          else g.dot(flash.x, flash.y, rb * (2 + flash.t * 9), S.pal[5], 0.1 * (1 - flash.t * 2));
        }
      },
      uniforms: function () { return { uC: [CX, CY], uS: U, uTall: tall ? 1 : 0, uShape: shape, uBall: ballU }; },
      /* 押すと、その点から小さな玉が全方向へ一斉に走り出す */
      down: function (p) {
        var q = toWorld(p), a0 = S.rand(0, 6.283);
        for (var i = 0; i < 18; i++) spark(q, a0 + i / 18 * 6.2832);
        lastP = { id: p.id, x: p.x, y: p.y };
        flash = { x: X(q[0], q[1]), y: Y(q[0], q[1]), t: 0 };
      },
      /* なぞると、なぞった向きへ玉が少し広がりながら流れ出す */
      drag: function (p) {
        if (!lastP || lastP.id !== p.id) return;
        var dx = p.x - lastP.x, dy = p.y - lastP.y;
        if (Math.hypot(dx, dy) < 16) return;
        var q = toWorld(p), ang = tall ? Math.atan2(-dx, dy) : Math.atan2(dy, dx);
        spark(q, ang - 0.3); spark(q, ang); spark(q, ang + 0.3);
        lastP.x = p.x; lastP.y = p.y;
      },
      up: function (p) { if (lastP && lastP.id === p.id) lastP = null; },
      set: function (k, v) {
        if (k === 'shape') { shape = Math.round(v); balls.length = 0; dying.length = 0; sparks.length = 0; refill(true); }
      }
    };
  }
});
