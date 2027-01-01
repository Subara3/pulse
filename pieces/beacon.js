/* BEACON — 霧の海に立つ灯台。光の帯が水平に回り、霧の中を通るところが光って見える。
   帯は「視線と帯がいちばん近づく場所」を式で求めて描く（霧の濃さはその場所で読む）。指で足した霧は GPU の上で流す */
PULSE.piece('beacon', {
  pal: ['#02060a', '#0a1c28', '#54788c', '#ffb950', '#fff0cc', '#63e0b8', '#e8432e', '#a8527c'],
  look: { bloom: 1.0, thr: 0.62, grain: 0.04, vig: 0.36, emit: 0.3 },
  music: { mood: 'deep', touch: 'soft' },
  bg: 'none',
  ink: true,
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.4 },
    { k: 'fog', label: 'FOG', v: 0.5 },
    { k: 'beams', opts: ['TWO', 'ONE', 'THREE'] }
  ],
  sims: [{
    /* 指で足した霧: r=濃さ ba=押された流れ */
    name: 'f', scale: 0.25, max: 320,
    frag: `
uniform float uInit;
uniform vec4 uGeo;
uniform vec4 uDrag[5];   // 指: x, y, 速さ x, y
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  if (uInit > .5) return vec4(0.);
  float dt = min(uDT, .05);
  vec2 vel = texture(uSelf, uv).ba;
  vec4 s = texture(uSelf, uv - vel * dt / uRes);
  float pf = s.r * exp(-dt * .3);
  vel = s.ba * exp(-dt * .7);
  for (int i = 0; i < 5; i++) {
    vec4 f = uPtrs[i];
    if (f.z < .5) continue;
    float w = sat(1. - length(xy - f.xy) / (1.7 * uGeo.w)); w *= w;
    pf = min(1.2, pf + w * dt * (f.w < .3 ? 3.6 : .9));
    vec2 pv = clamp(uDrag[i].zw, -1400., 1400.);
    vel += (pv * .75 - vel) * w * min(1., dt * 14.);
  }
  return vec4(pf, 0., vel);
}`
  }],
  frag: `
uniform vec4 uGeo;   // 画面の中心 x, 水平線の y, 焦点距離, 1 単位の px
uniform vec4 uA;     // 灯の場所 x, 高さ, 奥行き / 視点の高さ
uniform vec4 uBm;    // 帯の向き, 本数, 明るさ, こちらを向いた瞬間の強さ
uniform float uTm;

float fogD(vec3 q) {
  vec3 a = q * .3 + vec3(uTm * .05, 0., uTm * .02);
  return (.28 + 1.5 * n3(a) * n3(a * 2.3 + 5.)) * exp(-max(q.y - 1.5, 0.) * .1);
}
/* 遠い岬の稜線（水平線からの高さ） */
float cape(float x, float s) { return .1 + .95 * pow(n2(vec2(x * .22 + s, s)), 1.6) + .07 * n2(vec2(x * 2.6, s)); }
float box(vec2 q, vec2 c, vec2 h) { vec2 e = abs(q - c) - h; return max(e.x, e.y); }

vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float CX = uGeo.x, Y0 = uGeo.y, F = uGeo.z, U = uGeo.w, hc = uA.w;
  vec3 A = uA.xyz, O = vec3(0., hc, 0.);
  vec3 dr = vec3((xy.x - CX) / F, (Y0 - xy.y) / F, 1.), d = normalize(dr);
  vec2 lp = vec2(CX + A.x * U, Y0 - (A.y - hc) * U);
  float n = uBm.y, per = TAU / n, fogK = .35 + uK[1] * 1.3, aa = 1. / U, dy = xy.y - Y0;
  float puff = texture(u_f, uv).r;
  vec3 warm = uPal[3], c;
  if (dy > 0.) {
    /* 海。うねりの縞と、波のきらめき */
    vec3 W3 = O + dr * (hc / -dr.y);
    vec2 gq = vec2(xy.x / (4. + dy * .035), pow(dy, .7) * 1.7);
    float sp = pow(n2(gq + vec2(uTm * .5, -uTm * 1.1)) * n2(gq * 1.8 + vec2(-uTm * .8, uTm * .7) + 7.) * 2.1, 3.);
    float swell = .5 + .5 * sn2(vec2(W3.x * .45 + uTm * .05, log(W3.z) * 5.5 - uTm * .14));
    c = mix(uPal[0] * 1.4, uPal[1] * 1.5, (.2 + .8 * swell) * sat(dy / 30.) + .5 * exp(-dy / 26.)) + uPal[2] * sp * .16;
    /* 残照が波の面に映る */
    c += uPal[7] * (.34 * exp(-dy / (U * .6)) + .012) * (.35 + .65 * swell) + uPal[7] * sp * .2 * exp(-dy / (U * 1.6));
    /* 帯が水面をなでていく */
    vec2 v = W3.xz - A.xz; float rr = length(v) + .01;
    float gap = mod(atan(v.y, v.x) - uBm.x + per * .5, per) - per * .5;
    float ft = exp(-pow(gap * rr / (.28 + rr * .1), 2.)) / (1. + rr * rr * .01);
    c += mix(warm, uPal[4], .3) * ft * (.12 + 1.7 * sp) * uBm.z;
    /* 灯が水に映る */
    float lw = U * (.1 + .5 * dy / (uRes.y - Y0));
    c += warm * exp(-pow((xy.x - lp.x) / lw, 2.)) * (.05 + 1.3 * sp) * (.7 + uBm.w) * smoothstep(0., U * .8, dy);
  } else {
    float h0 = -dy / U;
    c = mix(uPal[7] * .5 + warm * .12, uPal[1] * 2.1 + uPal[7] * .03, smoothstep(0., 2.3, h0));
    c = mix(c, uPal[0] * 1.3 + uPal[1] * .75, smoothstep(1.8, 7., h0));
    /* 雲。下の腹だけ残照に染まる */
    vec2 cq = vec2(xy.x / U * .16 + uTm * .012, h0 * .5);
    float cl = fbm2(cq + 3.), cl2 = fbm2(cq + vec2(.05, 3.22));
    float cm = smoothstep(.46, .7, cl) * smoothstep(.2, 1.2, h0);
    c = mix(c, uPal[1] * .75 + (uPal[7] * .75 + warm * .12) * sat((cl - cl2) * 3. + .25) * exp(-h0 * .24), cm * .8);
    vec2 cell = floor(xy / 30.); float h = h21(cell);
    if (h > .62) c += uPal[4] * smoothstep(1.4, 0., length(xy - (cell + .2 + .6 * h22(cell + 3.)) * 30.)) * (h - .62) * 2.4 * smoothstep(1.5, 5., h0) * (1. - cm);
    float cx = (xy.x - CX) / U;
    c = mix(c, uPal[7] * .16 + uPal[1] * .6, smoothstep(aa, -aa, h0 - cape(cx, 3.)));
    float k2 = cape(cx, 11.) * .62;
    c = mix(c, uPal[1] * .5 + uPal[0], smoothstep(aa, -aa, h0 - k2));
    /* 岬の町の灯 */
    vec2 tq = vec2(xy.x / U * 7., h0 * 9.), ti = floor(tq);
    if (h21(ti + 5.) > .86 && h0 < k2 * .8) c += warm * 1.1 * smoothstep(.22, .05, length(fract(tq) - .5));
  }
  /* 岩と灯台。q は灯台の足もとを原点にした座標（上が正） */
  vec2 q = vec2(xy.x - lp.x, Y0 + hc * U - xy.y) / U;
  float lamp = exp(-length(q - vec2(0., A.y)) * .55);
  float rock = q.y - (.66 + .22 * n2(vec2(q.x * 2.1 + 9., 0.)) + .08 * n2(vec2(q.x * 8., 3.))) * (1. - pow(abs(q.x + .55) / 3.2, 2.));
  float m = smoothstep(aa, -aa, rock) * step(0., q.y);
  float fac = n2(q * vec2(3.2, 5.) + 2.) * .6 + n2(q * vec2(9., 12.)) * .4;
  c = mix(c, uPal[0] + (uPal[1] * 1.2 + uPal[2] * .55) * pow(fac, 3.) + (uPal[7] * .2 + warm * .5 * lamp) * smoothstep(.35, .75, fac) * sat(1. + rock * 1.6), m);
  /* 岩に寄せる波しぶき */
  float sw = .5 + .5 * sin(uTm * .8 + q.x * .9), fh = (.05 + .24 * sw * n2(vec2(q.x * 5., uTm * .7))) * sat(3.4 - abs(q.x + .55));
  c += (uPal[2] * .6 + uPal[4] * .22) * smoothstep(fh, 0., abs(q.y - .05)) * n2(vec2(q.x * 16., q.y * 16. - uTm * 1.1)) * smoothstep(3.3, 2.3, abs(q.x + .55));
  float hs = min(box(q, vec2(-1.3, .78), vec2(.42, .26)), max(abs(q.x + 1.3) * .6 + q.y - 1.36, 1.03 - q.y));
  c = mix(c, mix(uPal[2] * .17 + uPal[7] * .06, uPal[6] * .14, step(1.03, q.y)) + warm * .06, smoothstep(aa, -aa, hs));
  c = mix(c, warm * 1.5, smoothstep(aa, -aa, box(q, vec2(-1.2, .8), vec2(.07, .09))));
  float tw = mix(.43, .27, sat((q.y - .5) / 3.1)), body = max(abs(q.x) - tw, max(.45 - q.y, q.y - 3.62));
  vec3 tc = mix(mix(uPal[2], uPal[4], .55), uPal[6], step(.5, fract(q.y / 1.04 + .1)) * .8);
  tc *= (.2 + .62 * lamp) * (.62 + .38 * q.x / tw) * (1. - .35 * pow(abs(q.x) / tw, 3.));
  c = mix(c, tc, smoothstep(aa, -aa, body));
  c = mix(c, uPal[0] * .4 + warm * .05, smoothstep(aa, -aa, min(box(q, vec2(0., 3.67), vec2(.43, .06)), max(abs(q.x) * 1.35 + q.y - 4.52, 4.13 - q.y))));
  float room = box(q, vec2(0., 3.93), vec2(.2, .2));
  c = mix(c, mix(warm, uPal[4], .5) * (1.3 + 1.2 * uBm.w) * (.55 + .45 * step(.12, abs(fract(q.x / .135 + .5) - .5))), smoothstep(aa, -aa, room));
  /* 照らされていない霧は、水平線のあたりにたまる青い影 */
  float veil = sat((fbm2(vec2(xy.x / U * .28 + uTm * .03, xy.y / U * 1.1)) * 1.5 - .3) * (.22 + exp(-pow(dy / (U * 1.8), 2.))) * fogK + puff * .45);
  c = mix(c, uPal[2] * .16 + uPal[1] * .5 + uPal[7] * .1 + uPal[5] * .3 * puff, veil * (.5 + .25 * sat(puff)));
  /* 光の帯。視線と帯がいちばん近づく場所で、霧の濃さぶん光る */
  vec3 w = O - A; float dw = dot(d, w), sc = 0.;
  for (int i = 0; i < 3; i++) {
    if (float(i) >= n) break;
    float th = uBm.x + float(i) * per; vec3 u = vec3(cos(th), 0., sin(th));
    float b = dot(d, u), e = dot(u, w), den = max(1. - b * b, .002);
    float t = (b * e - dw) / den, s = e + t * b;
    if (t < .15 || s < 0.) continue;
    vec3 pc = O + d * t, df = pc - A - u * s;
    float rho = .085 + s * .05, g2 = dot(df, df) / (rho * rho);
    float g = exp(-g2) + .09 * exp(-g2 / 14.);
    sc += g / (rho * max(sqrt(den), .17)) * (fogD(pc) * fogK + puff * 2.2) * exp(-s * .06 * fogK) / (1. + s * s * .003) * smoothstep(0., .35, s);
  }
  sc = sc / (1. + sc * .045);   // こちらを向いても白く飛ばさない
  c += mix(warm, uPal[4], sat(sc * .12)) * sc * .1 * uBm.z;
  /* 灯のまわりのにじみ */
  float ld = length(xy - lp) / U;
  c += warm * (.5 + .5 * uBm.w) * exp(-ld / .42) + mix(warm, uPal[2], .5) * .05 * exp(-ld / 2.6) * fogK;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, c = S.c, g = S.g, land = W > H;
    var U = land ? H * 0.122 : Math.min(W * 0.23, H * 0.11), AZ = 10, F = U * AZ, CX = W / 2, Y0 = Math.round(H * (land ? 0.73 : 0.68));
    var HC = 0.5, AH = 3.93, AX = (W * (land ? 0.63 : 0.56) - CX) / U;
    var LX = CX + AX * U, LY = Y0 - (AH - HC) * U;
    var ang = S.rand(0, 6.28), time = S.rand(0, 100), aimId = null, held = 0, flash = 0;
    var geo = [CX, Y0, F, U], lampU = [AX, AH, AZ, HC], bm = [ang, 2, 1, 0], drag = new Float32Array(20);
    var NB = [2, 1, 3];
    /* 視点へ向かう向き（水平の成分） */
    var camA = Math.atan2(-AZ, -AX);

    var boats = [];
    function boat(z, any) {
      var dir = Math.random() < 0.5 ? 1 : -1, half = (CX / F) * z + 1.5;
      return { z: z, x: any ? S.rand(-half, half) : -dir * half, v: dir * S.rand(0.12, 0.3), lit: 0, seen: 0, ph: S.rand(0, 6) };
    }
    [4.6, 7.5, 13, 22, 36].forEach(function (z) { boats.push(boat(z, true)); });

    function gapOf(a, n) {
      var per = 6.2832 / n, d = (a - ang) % per;
      if (d < 0) d += per;
      return d > per / 2 ? d - per : d;
    }
    /* 画面の 1 点が指している場所（海の上か、灯の高さの面の上）へ帯を向ける */
    function aimAt(p) {
      var vy = (Y0 - p.y) / F, k = vy < 0 ? HC / -Math.min(vy, -0.004) : (AH - HC) / Math.max(vy, 0.004);
      return Math.atan2(k - AZ, (p.x - CX) / F * k - AX);
    }

    return {
      frame: function (dt) {
        time += dt;
        var n = NB[S.k.beams] || 2, spin = 0.1 + S.k.speed * 0.75, i, p0 = null;
        for (i = 0; i < S.ptr.length; i++) if (S.ptr[i].id === aimId) p0 = S.ptr[i];
        if (p0) { ang += gapOf(aimAt(p0), n) * Math.min(1, dt * 7); held += (1 - held) * Math.min(1, dt * 6); }
        else { aimId = null; ang += spin * dt; held *= Math.exp(-dt * 3); }
        var fg = gapOf(camA, n);
        flash = Math.exp(-fg * fg / 0.05);
        bm[0] = ang; bm[1] = n; bm[2] = 1 + 0.35 * held; bm[3] = flash;
        for (i = 0; i < 5; i++) {
          var p = S.ptr[i];
          if (p) { drag[i * 4] = p.x; drag[i * 4 + 1] = p.y; drag[i * 4 + 2] = p.vx; drag[i * 4 + 3] = p.vy; }
          else { drag[i * 4 + 2] = 0; drag[i * 4 + 3] = 0; }
        }

        /* 小舟: 帯が通ると照らされる。左舷に赤、右舷に緑の灯 */
        for (i = 0; i < boats.length; i++) {
          var b = boats[i];
          b.x += b.v * dt;
          var half = (CX / F) * b.z + 2;
          if (Math.abs(b.x) > half) { boats[i] = boat(b.z, false); continue; }
          var vx = b.x - AX, vz = b.z - AZ, rr = Math.hypot(vx, vz) + 0.01;
          var e = gapOf(Math.atan2(vz, vx), n) * rr / (0.28 + rr * 0.1);
          var lt = Math.min(1, Math.exp(-e * e) / (1 + rr * rr * 0.01) * 1.6);
          if (lt > 0.5 && b.seen <= 0) { S.ping(CX + b.x / b.z * F, Y0, 0.2); b.seen = 9; }
          b.seen -= dt;
          b.lit = Math.max(lt, b.lit * Math.exp(-dt * 1.5));
          var sc = F / b.z * 0.8, bx = CX + b.x / b.z * F, by = Y0 + HC / b.z * F + Math.sin(time * 0.9 + b.ph) * sc * 0.04, sg = b.v > 0 ? 1 : -1;
          var far = Math.min(1, 6 / b.z + 0.25);
          /* 島の向こうを通る舟は隠れる */
          var vis = b.z < AZ ? 1 : Math.max(0, Math.min(1, (Math.abs(bx - LX + 0.55 * U) - 2.5 * U) / (0.6 * U)));
          if (!vis) continue;
          far *= vis; c.globalAlpha = vis;
          c.fillStyle = S.mixc(0, 4, 0.1 + b.lit * 0.7 * far);
          c.beginPath();
          c.moveTo(bx - sg * sc * 0.5, by - sc * 0.13); c.lineTo(bx + sg * sc * 0.62, by - sc * 0.15);
          c.lineTo(bx + sg * sc * 0.42, by); c.lineTo(bx - sg * sc * 0.42, by); c.closePath(); c.fill();
          c.fillRect(bx - sg * sc * 0.3 - sc * 0.13, by - sc * 0.3, sc * 0.26, sc * 0.17);
          c.fillRect(bx - sg * sc * 0.05 - sc * 0.012, by - sc * 0.62, sc * 0.024, sc * 0.5);
          c.globalAlpha = 1;
          var lr = Math.max(1.6, sc * 0.045);
          g.dot(bx + sg * sc * 0.3, by - sc * 0.2, lr * 1.5, S.pal[sg > 0 ? 5 : 6], 0.9 * far);
          g.dot(bx - sg * sc * 0.05, by - sc * 0.64, lr * 1.2, S.pal[4], 0.8 * far);
          g.line(bx + sg * sc * 0.3, by + sc * 0.05, bx + sg * sc * 0.3, by + sc * 0.4, lr, S.pal[sg > 0 ? 5 : 6], 0.25 * far, 1);
        }

        /* 灯: こちらを向いた瞬間に大きくにじむ */
        g.dot(LX, LY, U * 0.16, S.pal[4], 0.9);
        g.dot(LX, LY, U * (0.7 + 0.8 * flash), S.pal[3], 0.2 + 0.1 * flash);
      },
      uniforms: function () { return { uTm: time, uGeo: geo, uA: lampU, uBm: bm, uDrag: drag }; },
      down: function (p) { if (aimId === null) aimId = p.id; },
      up: function (p) { if (aimId === p.id) aimId = null; }
    };
  }
});
