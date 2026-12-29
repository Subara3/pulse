/* FLUTTER — ひらひら落ちる紙片。表が白、裏が朱や桃色の紙を、上からの明かりの中に落とす。
   紙は横から見た細い板として解く。板に沿った抵抗は小さく、面に当たる抵抗は大きい（滑空する）。
   面を流れに向ける回転力と、回転が生む横向きの力で、揺れ落ちたり回り落ちたりする。
   紙そのものは 2D キャンバス、通った跡は光の層の残像で描く */
PULSE.piece('flutter', {
  pal: ['#04050c', '#0d1430', '#fff6e6', '#ff4527', '#ff9f9a', '#ffcb3a', '#8ea6ff'],
  look: { bloom: 0.75, thr: 0.74, grain: 0.035, vig: 0.36, trail: 0.94, emit: 0.3 },
  music: { mood: 'drift', touch: 'chime' },
  ink: true,
  order: 'frag glow ink',
  ctl: [
    { k: 'wind', label: 'WIND', v: 0.4 },
    { k: 'count', label: 'COUNT', v: 0.5 },
    { k: 'trail', label: 'TRAIL', v: 0.6 }
  ],
  frag: `
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 上から差す明かりの束と、その中に浮くほこり */
  float ax = uRes.x / min(uRes.x, uRes.y);
  float bx = (p.x + .25 * ax * sin(uT * .05)) / (ax * (.34 + .5 * uv.y));
  float beam = exp(-bx * bx) * (1. - .55 * uv.y);
  beam *= .75 + .25 * n2(vec2(p.x * 3. - p.y * .8, uT * .08));
  vec3 c = uPal[6] * .034 * beam + uPal[1] * .1 * beam;
  vec3 v = voro(xy / 46. + vec2(sin(uT * .07) * .5, -uT * .045));
  c += uPal[2] * .05 * smoothstep(.07, 0., v.x) * (.3 + beam) * (.5 + .5 * sin(uT * (.6 + v.z) + v.z * 40.));
  c += uPal[5] * .05 * uPtr.w * exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 9000.);
  return vec4(c, 0.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, c = S.c, g = S.g;
    var TS = 3.9, KN = 1.2, KT = 0.08, CR = 0.5, KW = 0.6, SUB = 0.02;
    var BASE = Math.max(16, Math.min(32, Math.min(W, H) * 0.038));
    var plates = [], gusts = [], t = 0, N = 0, chime = 4, air = [0, 0], tc = [0, 0, 0];
    var RGB = S.hex.map(function (h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; });
    function rnd(a, b) { return a + Math.random() * (b - a); }

    function makePlate(p, y0) {
      if (!p) {
        p = { z: rnd(0.42, 1) };
        var k = Math.random();
        p.back = k < 0.42 ? 3 : k < 0.72 ? 4 : 2;   /* 裏の色: 朱 / 桃 / 白 */
      }
      p.L = BASE * p.z * rnd(0.8, 1.2);
      p.az = rnd(0, 6.283); p.aw = rnd(-0.35, 0.35);
      p.I = rnd(0.25, 1.0); p.cp = rnd(0.6, 2.0);
      p.x = rnd(-0.1, 1.1) * W; p.y = y0 == null ? -3 * p.L : y0;
      p.vx = rnd(-0.2, 0.2); p.vy = rnd(0.3, 0.8);
      p.th = rnd(0, 6.283); p.w = rnd(-1, 1);
      p.g = 0; p.extra = false;
      return p;
    }
    function targetN() { return Math.round(Math.max(40, Math.min(140, W * H / 7000)) * (0.3 + S.k.count * 1.4)); }

    /* 画面上の空気の速さ（px/s）。ゆっくり向きの変わるそよ風と、触ったところの一吹き */
    function wind(x, y) {
      var k = S.k.wind;
      var ax = k * (34 * Math.sin(t * 0.13) + 22 * Math.sin(y * 0.004 + t * 0.31) + 12 * Math.sin(x * 0.006 - t * 0.21));
      var ay = k * (10 * Math.sin(x * 0.005 + t * 0.27) - 6);
      for (var i = 0; i < gusts.length; i++) {
        var q = gusts[i], dx = x - q.x, dy = y - q.y, d2 = dx * dx + dy * dy, r2 = q.r * q.r;
        if (d2 > r2 * 6) continue;
        var f = Math.exp(-d2 / r2) * q.life;
        if (q.radial) { var d = Math.sqrt(d2) + 12; ax += (dx / d) * q.s * f; ay += (dy / d - 0.6) * q.s * f; }
        else { ax += q.vx * f; ay += q.vy * f; }
      }
      air[0] = ax; air[1] = ay;
    }

    function advance(p, dt) {
      var px = p.L * TS;           /* 1 単位の速さが何 px/s か */
      wind(p.x, p.y);
      var ux = air[0] / px, uy = air[1] / px;
      var steps = Math.max(1, Math.ceil(dt * TS / SUB)), h = dt * TS / steps;
      for (var n = 0; n < steps; n++) {
        var cs = Math.cos(p.th), sn = Math.sin(p.th);
        var rx = p.vx - ux, ry = p.vy - uy;
        var vt = rx * cs + ry * sn, vn = -rx * sn + ry * cs, q = 0.3 + Math.sqrt(rx * rx + ry * ry);
        var fx = -(KN * vn * -sn + KT * vt * cs) * q, fy = -(KN * vn * cs + KT * vt * sn) * q + 1;
        var G = CR * p.w;
        fx -= G * ry; fy += G * rx;
        var tq = -p.cp * vt * vn - KW * p.w * (0.2 + Math.abs(p.w));
        p.vx += fx * h; p.vy += fy * h;
        p.w += tq / p.I * h;
        if (p.w > 9) p.w = 9; else if (p.w < -9) p.w = -9;
        p.th += p.w * h;
        p.x += p.vx * h * p.L; p.y += p.vy * h * p.L;
      }
      p.az += p.aw * dt;
      p.g = Math.max(0, p.g - dt * (p.extra ? 0.1 : 0.45));
    }

    /* 押したところから、同じ向き・同じ形の金色の紙を数枚まとめて放つ。最初はそろって落ち、すぐ別々の道に分かれる */
    function release(x, y) {
      var I = rnd(0.55, 0.75), cp = rnd(1.0, 1.4), th = rnd(0, 6.283), sg = Math.random() < 0.5 ? -1 : 1, L = BASE * rnd(1.0, 1.15);
      for (var i = 0; i < 5; i++) {
        var p = makePlate(null, y);
        p.x = x; p.y = y; p.z = 1; p.L = L; p.I = I; p.az = 0.7; p.aw = 0.2; p.cp = cp;
        p.th = th + (i - 2) * 0.1; p.w = (1.5 + (i - 2) * 0.12) * sg; p.vx = 0; p.vy = -0.5;
        p.g = 1; p.extra = true; p.back = 5;
        plates.push(p);
      }
      /* 増えすぎたら、ふつうの紙から間引く */
      var cap = Math.round(N * 1.5) + 10;
      for (var k = 0; k < plates.length && plates.length > cap; k++) if (!plates[k].extra) { plates.splice(k, 1); k--; }
    }
    function light(x, y, R, k) {
      for (var i = 0; i < plates.length; i++) {
        var p = plates[i], d = Math.hypot(p.x - x, p.y - y);
        if (d < R) p.g = Math.max(p.g, (1 - d / R) * k);
      }
    }

    N = targetN();
    for (var i = 0; i < N; i++) {
      var p0 = makePlate(null, rnd(-0.1, 1.0) * H);
      /* 少し先まで落としておき、開いた瞬間から揺れている */
      for (var k0 = 0; k0 < 30; k0++) advance(p0, 0.05);
      plates.push(p0);
    }
    /* 奥の紙から描く */
    plates.sort(function (a, b) { return a.z - b.z; });

    return {
      frame: function (dt) {
        var i, p;
        t += dt;
        N = targetN();
        S.look.trail = 0.8 + S.k.trail * 0.22;
        for (i = gusts.length - 1; i >= 0; i--) { gusts[i].life -= dt / gusts[i].tau; if (gusts[i].life <= 0) gusts.splice(i, 1); }
        for (i = plates.length - 1; i >= 0; i--) {
          p = plates[i];
          advance(p, dt);
          var m = 3 * p.L;
          if (p.y > H + m || p.y < -H * 0.6 || p.x < -0.3 * W || p.x > 1.3 * W) {
            if (plates.length > N || p.extra) plates.splice(i, 1); else makePlate(p);
          }
        }
        while (plates.length < N) { plates.push(makePlate()); plates.sort(function (a, b) { return a.z - b.z; }); }
        chime -= dt;
        if (chime < 0) { chime = rnd(4, 7); p = plates[plates.length - 1]; S.ping(p.x, p.y, 0.2); }

        var tk = 0.5 + S.k.trail;
        c.lineJoin = 'round';
        for (i = 0; i < plates.length; i++) {
          p = plates[i];
          var ex = Math.cos(p.th) * p.L, ey = Math.sin(p.th) * p.L;
          var dx = Math.cos(p.az) * p.L * 0.75, dy = (0.35 + 0.25 * Math.sin(p.az)) * p.L;
          var cr = ex * dy - ey * dx, face = Math.min(1, Math.abs(cr) / (p.L * p.L * 0.7));
          /* 表（白）と裏（色）。面がこちらを向くほど明るく、奥の紙ほど暗い */
          var A = RGB[cr > 0 ? 2 : p.back], B = RGB[5], D = RGB[1], gk = p.extra ? 1 : p.g * 0.8;
          var lit = (0.16 + 0.84 * face * face) * (0.45 + 0.55 * p.z);
          var r = (A[0] + (B[0] - A[0]) * gk), gg = (A[1] + (B[1] - A[1]) * gk), b = (A[2] + (B[2] - A[2]) * gk);
          var r1 = D[0] + (r - D[0]) * lit | 0, g1 = D[1] + (gg - D[1]) * lit | 0, b1 = D[2] + (b - D[2]) * lit | 0;
          var x0 = p.x - ex - dx, y0 = p.y - ey - dy, x1 = p.x + ex - dx, y1 = p.y + ey - dy;
          var x2 = p.x + ex + dx, y2 = p.y + ey + dy, x3 = p.x - ex + dx, y3 = p.y - ey + dy;
          /* 通った跡（残像）。面を向けて落ちるところは帯に、縁を向けて滑るところは細い筋になる */
          tc[0] = Math.pow(r / 255, 2.2); tc[1] = Math.pow(gg / 255, 2.2); tc[2] = Math.pow(b / 255, 2.2);
          g.line(p.x - ex, p.y - ey, p.x + ex, p.y + ey, 1.4, tc, (0.012 + 0.03 * face) * p.z * tk * (1 + gk));
          /* 面が明かりをまっすぐ返す一瞬のきらめき */
          if (face > 0.9) g.dot(p.x, p.y, p.L * (1.1 + gk), tc, (face - 0.9) * (0.5 + 1.6 * gk) * p.z);
          /* 紙: 折り目で 2 つに分けて、少し明るさを変える */
          c.fillStyle = 'rgb(' + r1 + ',' + g1 + ',' + b1 + ')';
          c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.lineTo(x2, y2); c.lineTo(x3, y3); c.closePath(); c.fill();
          c.fillStyle = 'rgba(' + D[0] + ',' + D[1] + ',' + D[2] + ',' + (0.1 + 0.16 * (1 - face)) + ')';
          c.beginPath(); c.moveTo(x0, y0); c.lineTo(x2, y2); c.lineTo(x3, y3); c.closePath(); c.fill();
          /* 縁。真横を向いても紙が消えないように */
          c.strokeStyle = 'rgba(' + (r | 0) + ',' + (gg | 0) + ',' + (b | 0) + ',' + (0.25 + 0.55 * p.z) * (0.5 + 0.5 * lit) + ')';
          c.lineWidth = 0.8 + 0.7 * p.z;
          c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.lineTo(x2, y2); c.lineTo(x3, y3); c.closePath(); c.stroke();
        }
      },
      down: function (p) {
        var R = Math.max(90, Math.min(W, H) * 0.22);
        gusts.push({ x: p.x, y: p.y, r: R, s: 420, life: 1, tau: 0.7, radial: true });
        light(p.x, p.y, R * 1.2, 0.9);
        release(p.x, p.y);
      },
      drag: function (p) {
        if (Math.hypot(p.dx, p.dy) < 3) return;
        var vx = p.vx, vy = p.vy, v = Math.hypot(vx, vy), R = Math.max(60, Math.min(W, H) * 0.12);
        if (v > 1100) { vx *= 1100 / v; vy *= 1100 / v; }
        gusts.push({ x: p.x, y: p.y, r: R, vx: vx * 1.1, vy: vy * 1.1, life: 1, tau: 0.45, radial: false });
        if (gusts.length > 48) gusts.shift();
        light(p.x, p.y, R, 0.7);
      }
    };
  }
});
