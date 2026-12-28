/* BEACON — 霧の海を、真上から見た灯台。光の帯が回って、通ったところの霧と波を照らす。
   霧は GPU の上で流し（指で押し流せる）、灯台からそこまでの霧の濃さで光を弱めるので、濃い霧の向こうに影の筋が伸びる */
PULSE.piece('beacon', {
  pal: ['#03070b', '#0a1a25', '#4c6d80', '#ffbe5c', '#fff1cf', '#63e0b8', '#ff4f3a'],
  look: { bloom: 0.9, thr: 0.66, grain: 0.04, vig: 0.4, emit: 0.3 },
  music: { mood: 'deep', touch: 'soft' },
  bg: 'none',
  ink: true,
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.4 },
    { k: 'fog', label: 'FOG', v: 0.55 },
    { k: 'beams', opts: ['TWO', 'ONE', 'THREE'] }
  ],
  sims: [{
    /* r=照らされた明るさ（光が去ってもしばらく残る） g=霧の濃さ ba=指で押された霧の流れ */
    name: 'f', scale: 0.5, max: 640,
    frag: `
uniform float uInit, uTm;
uniform vec4 uLamp;      // 灯台 x, y, 帯の向き, 帯の本数
uniform vec4 uBeam;      // 押しているときの強さ, 回る速さ, 届く距離, 画面の倍率
uniform vec4 uDrag[5];   // 指: x, y, 速さ x, y
float fogT(vec2 q) {
  float f = fbm2(q / (230. * uBeam.w) + vec2(uTm * .05, uTm * .016)) * .7 + n2(q / (70. * uBeam.w) + vec2(-uTm * .085, uTm * .1) + 50.) * .3;
  return sat((f - (.6 - uK[1] * .24)) * 3.2);
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float dt = min(uDT, .05), U = uBeam.w;
  vec2 L = uLamp.xy, dl = xy - L; float r = length(dl) + 1.;
  float per = TAU / uLamp.w, th = atan(dl.y, dl.x) - uLamp.z, gap = mod(th + per * .5, per) - per * .5;
  float e = gap / ((.075 + .03 * (3. - uLamp.w)) * (1. + 14. / (r / U * .05 + 1.)));
  float fall = 1. / (1. + r / (uBeam.z * .8)), beam = exp(-e * e);
  if (uInit > .5) {
    /* 開いた瞬間から、帯が通ったあとの明るさが残っているようにする */
    float d0 = fogT(xy);
    return vec4(fall * (.16 + .95 * d0) * max(beam, .85 * exp(-mod(-th, per) / (uBeam.y * .75))), d0, 0., 0.);
  }
  vec2 vel = texture(uSelf, uv).ba;
  vec4 s = texture(uSelf, uv - vel * dt / uRes);
  float lit = s.r * exp(-dt / .75), den = s.g;
  vel = s.ba * exp(-dt * .8);
  den += (fogT(xy) - den) * min(1., dt * .3);
  for (int i = 0; i < 5; i++) {
    vec4 f = uPtrs[i];
    if (f.z < .5) continue;
    float w = sat(1. - length(xy - f.xy) / (95. * U)); w *= w;
    den = min(1.15, den + w * dt * (f.w < .3 ? 3. : .7));
    vec2 pv = clamp(uDrag[i].zw, -1400., 1400.);
    vel += (pv * .75 - vel) * w * min(1., dt * 14.);
  }
  /* 灯台からここまでの霧。濃い霧の向こうは暗くなる */
  float od = 0.;
  for (int k = 0; k < 9; k++) od += texture(uSelf, (L + dl * (float(k) + .5) / 9.) / uRes).g;
  float T = exp(-od / 9. * r / uBeam.z * 3.2);
  lit = max(lit, beam * fall * T * (.16 + .95 * den) * uBeam.x);
  return vec4(lit, den, vel);
}`
  }],
  frag: `
uniform float uTm;
uniform vec4 uLamp, uBeam;
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec4 s = texture(u_f, uv);
  float lit = s.r, den = s.g, U = uBeam.w;
  vec2 q = xy / U;
  /* 海: 大きなうねりと、細かいさざ波のきらめき */
  float sw = sn2(q / 95. + vec2(uTm * .045, uTm * .02)) * .55 + sn2(q / 33. - vec2(uTm * .06, -uTm * .05)) * .3;
  float rip = n2(q / vec2(7., 4.) + vec2(uTm * .7, uTm * .2)) * n2(q / vec2(9., 5.) - vec2(uTm * .3, uTm * .6) + 4.);
  rip = pow(rip * 2.1, 3.);
  vec3 c = mix(uPal[0], uPal[1], .5 + .45 * sw);
  c += uPal[2] * rip * .012;
  vec3 warm = mix(uPal[3], uPal[4], sat(lit * 1.3 - .1));
  c += warm * lit * (1. - .7 * sat(den)) * (.1 + 1.5 * rip);
  /* 霧: 照らされていないところは青い影、照らされたところは灯の色 */
  float fd = sat(den * (.7 + .6 * fbm2(q / 26. + vec2(uTm * .04, 0.))));
  c = mix(c, uPal[2] * .2 + uPal[1] * .55, fd * .7);
  c += warm * lit * (.2 + 1.7 * fd);
  float r = length(xy - uLamp.xy) / U;
  c += uPal[3] * .55 * exp(-r / 55.) + uPal[4] * .04 * exp(-r / 240.);
  vec2 fp = xy - uPtr.xy;
  c += uPal[5] * exp(-dot(fp, fp) / (7000. * U * U)) * uPtr.w * (.03 + .1 * fd);
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, c = S.c, g = S.g, land = W > H;
    var unit = Math.max(0.65, Math.min(1.5, Math.min(W, H) / 720));
    var LX = W * (land ? 0.44 : 0.5), LY = H * (land ? 0.55 : 0.58);
    var REACH = Math.hypot(Math.max(LX, W - LX), Math.max(LY, H - LY));
    var ang = S.rand(0, 6.28), time = S.rand(0, 100), aimId = null, aim = 0, held = 0;
    var lamp = [LX, LY, ang, 2], beam = [1, 0.4, REACH, unit], drag = new Float32Array(20);
    var NB = [2, 1, 3];

    /* 岩の島: 角ばった輪郭を 2 段 */
    var R = (Math.min(W, H) * 0.05 + 16), isl = [], top = [];
    for (var i = 0; i < 26; i++) {
      var a = i / 26 * 6.283, rr = R * (0.72 + 0.5 * Math.abs(Math.sin(a * 2.3 + 1) * Math.cos(a * 1.1 + 4)) + S.rand(0, 0.2));
      isl.push(Math.cos(a) * rr, Math.sin(a) * rr * 0.84);
      top.push(Math.cos(a) * rr * S.rand(0.5, 0.66) - R * 0.05, Math.sin(a) * rr * 0.84 * S.rand(0.5, 0.66) - R * 0.07);
    }
    function poly(pts, sc, ox, oy) {
      c.beginPath();
      for (var k = 0; k < pts.length; k += 2) { var x = LX + pts[k] * sc + ox, y = LY + pts[k + 1] * sc + oy; if (k) c.lineTo(x, y); else c.moveTo(x, y); }
      c.closePath();
    }

    var boats = [];
    function boat(any) {
      var dir = Math.random() < 0.5 ? 1 : -1, y = H * S.rand(0.07, 0.93);
      if (Math.abs(y - LY) < R * 2.6) y += (y < LY ? -1 : 1) * R * 2.6;
      return { x: any ? S.rand(0, W) : (dir > 0 ? -30 : W + 30), y: y, vx: dir * S.rand(7, 15) * unit, vy: S.rand(-1.5, 1.5), lit: 0, seen: 0, len: S.rand(11, 17) * unit, ph: S.rand(0, 6) };
    }
    for (i = 0; i < Math.max(4, Math.min(9, Math.round(W * H / 170000))); i++) boats.push(boat(true));

    function gapOf(a, n) {
      var per = 6.2832 / n, d = (a - ang) % per;
      if (d < 0) d += per;
      return d > per / 2 ? d - per : d;
    }

    return {
      frame: function (dt) {
        time += dt;
        var n = NB[S.k.beams] || 2, spin = 0.1 + S.k.speed * 0.75, i, k;
        var p0 = null;
        for (i = 0; i < S.ptr.length; i++) if (S.ptr[i].id === aimId) p0 = S.ptr[i];
        if (p0) { aim = Math.atan2(p0.y - LY, p0.x - LX); ang += gapOf(aim, n) * Math.min(1, dt * 8); held += (1 - held) * Math.min(1, dt * 6); }
        else { aimId = null; ang += spin * dt; held *= Math.exp(-dt * 3); }
        lamp[2] = ang; lamp[3] = n; beam[0] = 1 + 0.3 * held; beam[1] = spin;
        for (i = 0; i < 5; i++) {
          var p = S.ptr[i];
          if (p) { drag[i * 4] = p.x; drag[i * 4 + 1] = p.y; drag[i * 4 + 2] = p.vx; drag[i * 4 + 3] = p.vy; }
          else { drag[i * 4 + 2] = 0; drag[i * 4 + 3] = 0; }
        }
        var width = 0.075 + 0.03 * (3 - n);

        /* 小舟: 光の帯が通ると照らされる。左舷に赤、右舷に緑の灯 */
        for (i = 0; i < boats.length; i++) {
          var b = boats[i];
          b.x += b.vx * dt; b.y += (b.vy + Math.sin(time * 0.6 + b.ph) * 2) * dt;
          if (b.x < -50 || b.x > W + 50) { boats[i] = boat(false); continue; }
          var bx = b.x - LX, by = b.y - LY, br = Math.hypot(bx, by) + 1;
          var e = gapOf(Math.atan2(by, bx), n) / (width * (1 + 14 / (br / unit * 0.05 + 1)));
          var lt = Math.min(1, Math.exp(-e * e) / (1 + br / (REACH * 0.8)) * 2.2);
          if (lt > 0.55 && b.seen <= 0) { S.ping(b.x, b.y, 0.2); b.seen = 9; }
          b.seen -= dt;
          b.lit = Math.max(lt, b.lit * Math.exp(-dt * 1.6));
          var sgn = b.vx > 0 ? 1 : -1, l = b.len, hx = b.x, hy = b.y;
          c.strokeStyle = S.col(2, 0.2 + b.lit * 0.3); c.lineWidth = 1.2 * unit;
          c.beginPath();
          c.moveTo(hx - sgn * l * 0.4, hy - l * 0.16); c.lineTo(hx - sgn * l * 2.6, hy - l * 0.62);
          c.moveTo(hx - sgn * l * 0.4, hy + l * 0.16); c.lineTo(hx - sgn * l * 2.6, hy + l * 0.62);
          c.stroke();
          c.fillStyle = S.mixc(1, 4, 0.12 + b.lit * 0.75);
          c.beginPath();
          c.moveTo(hx + sgn * l * 0.62, hy);
          c.quadraticCurveTo(hx + sgn * l * 0.1, hy - l * 0.3, hx - sgn * l * 0.5, hy - l * 0.2);
          c.lineTo(hx - sgn * l * 0.5, hy + l * 0.2);
          c.quadraticCurveTo(hx + sgn * l * 0.1, hy + l * 0.3, hx + sgn * l * 0.62, hy);
          c.fill();
          g.dot(hx + sgn * l * 0.15, hy - sgn * l * 0.2, 3.2 * unit, S.pal[6], 0.85);
          g.dot(hx + sgn * l * 0.15, hy + sgn * l * 0.2, 3.2 * unit, S.pal[5], 0.75);
          g.dot(hx - sgn * l * 0.4, hy, 2.4 * unit, S.pal[4], 0.5);
        }

        /* 島: 波打ちぎわ → 岩 → 岩の上の面 → 灯台 */
        var fo = 1.3 + 0.05 * Math.sin(time * 0.8);
        poly(isl, fo, 0, 0); c.fillStyle = S.col(2, 0.16); c.fill();
        poly(isl, 1.13 + 0.03 * Math.sin(time * 0.8 + 1), 0, 0); c.fillStyle = S.col(4, 0.16); c.fill();
        poly(isl, 1, 0, 0); c.fillStyle = S.mixc(0, 2, 0.16); c.fill();
        poly(top, 1, 0, 0); c.fillStyle = S.mixc(1, 2, 0.5); c.fill();
        var tr = R * 0.27;
        c.fillStyle = 'rgba(0,4,8,0.5)'; c.beginPath(); c.arc(LX + tr * 0.3, LY + tr * 0.36, tr * 1.25, 0, 6.283); c.fill();
        c.fillStyle = S.mixc(2, 4, 0.6); c.beginPath(); c.arc(LX, LY, tr * 1.25, 0, 6.283); c.fill();
        c.fillStyle = S.col(6, 1); c.beginPath(); c.arc(LX, LY, tr * 0.95, 0, 6.283); c.fill();
        c.fillStyle = S.mixc(2, 4, 0.75); c.beginPath(); c.arc(LX, LY, tr * 0.62, 0, 6.283); c.fill();

        /* 灯と、帯の芯 */
        var core = S.pal[4], len = REACH * 0.34;
        for (k = 0; k < n; k++) {
          var a2 = ang + k * 6.2832 / n, cx = Math.cos(a2), sy = Math.sin(a2);
          g.line(LX + cx * tr, LY + sy * tr, LX + cx * len * 0.3, LY + sy * len * 0.3, 5 * unit, core, 0.34, 1);
          g.line(LX + cx * tr, LY + sy * tr, LX + cx * len, LY + sy * len, 9 * unit, S.pal[3], 0.1, 1);
        }
        g.dot(LX, LY, tr * 0.62, core, 1, 0);
        g.dot(LX, LY, tr * 2.6, S.pal[3], 0.55);
      },
      uniforms: function () { return { uTm: time, uLamp: lamp, uBeam: beam, uDrag: drag }; },
      down: function (p) { if (aimId === null) aimId = p.id; },
      up: function (p) { if (aimId === p.id) aimId = null; }
    };
  }
});
