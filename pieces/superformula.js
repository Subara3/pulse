/* SUPERFORMULA — 1 つの式から出る形を 16 枚重ねたガラスの花。外の層から順に次の形へ変わっていく。全部シェーダーで描く */
PULSE.piece('superformula', {
  pal: ['#05030d', '#120a2c', '#2a2fa6', '#7c45f0', '#ff9a3d', '#ffe9b4'],
  look: { bloom: 0.85, thr: 0.7, grain: 0.035, vig: 0.3 },
  music: { mood: 'glass', touch: 'bell' },
  ctl: [
    { k: 'twist', label: 'TWIST', v: 0.35 },
    { k: 'pace', label: 'PACE', v: 0.45 },
    { k: 'next', label: 'NEXT', act: true }
  ],
  frag: `
uniform vec4 uA[16];    // いまの形 (m, n1, n2, n3)
uniform vec4 uB[16];    // 次の形
uniform vec4 uL[16];    // 混ぜ具合, 大きさ, 回り角, 明るさ
uniform vec2 uN[16];    // 大きさをそろえる係数（いま, 次）
uniform vec3 uC[16];    // 層の色
uniform vec4 uRip[4];   // 押したところから広がる輪: x, y（p 座標）, 経った秒, 強さ
float sf(vec4 s, float th) {
  float t = s.x * th * .25;
  return pow(pow(abs(cos(t)), s.z) + pow(abs(sin(t)), s.w), -1. / s.y);
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float r = length(p), th = atan(p.y, p.x);
  /* 輪の波が通るところは、線が外へ押されて揺れる */
  float wv = 0.;
  for (int i = 0; i < 4; i++) {
    vec4 rp = uRip[i];
    float d = length(p - rp.xy) - rp.z * .75;
    wv += sin(d * 17.) * exp(-d * d * 9.) * rp.w;
  }
  r *= 1. - wv * .05;
  /* 指の方角の線は、指の位置まで伸びる（内側を押せばへこむ） */
  vec2 fp = P(uPtr.xy);
  float fr = length(fp), fd = mod(th - atan(fp.y, fp.x) + PI, TAU) - PI;
  float aim = exp(-fd * fd / .11) * uPtr.w * smoothstep(.04, .22, fr);
  float gain = pow(clamp(fr / .86, .42, 2.3), aim);

  vec3 c = mix(uPal[0], uPal[1], sat(r * .4));
  /* 斜めから当たる光。ゆっくり回る */
  float lit = .5 + .5 * cos(th - uT * .07 + 2.2);
  for (int i = 0; i < 16; i++) {
    vec4 l = uL[i];
    float a = th + l.z;
    float R = mix(sf(uA[i], a) * uN[i].x, sf(uB[i], a) * uN[i].y, l.x);
    /* とがった形でも、まんなかは丸くふくらませておく */
    R = pow(pow(R, 4.) + .0081, .25) * l.y * gain;
    float f = r / R, w = fwidth(f) + 1e-5;
    float inside = smoothstep(1. + w, 1. - w, f);
    float rim = smoothstep(2.4 * w, .4 * w, abs(f - 1.));
    float edge = exp(-max(1. - f, 0.) * 4.5) * inside;           // 縁のすぐ内側は明るい
    float shade = exp(-max(f - 1., 0.) * 13.) * (1. - inside);   // この層が外の層に落とす影
    /* 層の中の細い筋 */
    float vein = .8 + .2 * sin(a * 72. + 2.5 * sin(a * 9. + float(i)));
    vec3 col = uC[i] * l.w;
    c *= 1. - shade * (.85 - .3 * lit);
    c = mix(c, col * (.13 + .62 * edge * vein * (.6 + .5 * lit)), inside);
    c += (col * 1.5 + uPal[5] * (.2 + aim * 1.4)) * rim * (.3 + .7 * lit) * (.55 + .45 * l.w) * smoothstep(.1, .5, l.y);
  }
  /* 芯の灯り */
  c += uPal[5] * exp(-r * r / .01) * .55 + uPal[4] * exp(-r * r / .08) * .16;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var g = S.g, N = 16, TAU = Math.PI * 2;
    /* 奇数の m は n2 = n3 のときだけ線が閉じる */
    var SH = [
      [6, 1, 7, 8], [5, 2, 7, 7], [4, 12, 15, 15], [8, 0.9, 1.6, 1.6], [3, 4.5, 10, 10], [12, 1.6, 3.2, 3.2],
      [7, 1.1, 1.7, 1.7], [10, 3, 8, 8], [6, 60, 55, 30], [5, 1, 1.4, 1.4], [16, 2.2, 5, 9], [4, 1, 1.2, 1.2], [9, 2.4, 6, 6]
    ];
    var norm = SH.map(function (s) {
      var mx = 0;
      for (var i = 0; i < 720; i++) {
        var t = s[0] * (i / 720 * TAU) / 4, r = Math.pow(Math.pow(Math.abs(Math.cos(t)), s[2]) + Math.pow(Math.abs(Math.sin(t)), s[3]), -1 / s[1]);
        if (isFinite(r) && r > mx) mx = r;
      }
      return 1 / (mx || 1);
    });
    var uA = new Float32Array(N * 4), uB = new Float32Array(N * 4), uL = new Float32Array(N * 4), uN = new Float32Array(N * 2), uC = new Float32Array(N * 3);
    var rip = [], uRip = new Float32Array(16);
    var HOLD = 4.2, MORPH = 2.6, TC = HOLD + MORPH, LAG = 0.3;
    var clock = 400 + Math.floor(S.rand(0, SH.length)) * TC + HOLD - 1.2, spin = S.rand(0, TAU), lastRip = null;
    var mn = Math.min(S.W, S.H);

    /* 層の色: 外は藍、まんなかは紫、芯に近づくと橙から淡い金 */
    for (var i = 0; i < N; i++) {
      var t = i / (N - 1), col = t < 0.38 ? S.mix(2, 3, t / 0.38) : t < 0.74 ? S.mix(3, 4, (t - 0.38) / 0.36) : S.mix(4, 5, (t - 0.74) / 0.26);
      uC.set(col, i * 3);
    }
    function ripple(x, y, amp) {
      rip.push({ x: (x - S.W / 2) / mn * 2, y: (y - S.H / 2) / mn * 2, t: 0, a: amp });
      if (rip.length > 4) rip.shift();
    }

    return {
      frame: function (dt) {
        clock += dt * (0.35 + S.k.pace * 1.45);
        spin += dt * 0.025;
        var tw = (S.k.twist - 0.15) * 0.16;
        for (var i = 0; i < N; i++) {
          /* 内側の層ほど、少し前の形で描く */
          var u = clock - i * LAG, k = Math.floor(u / TC), f = Math.max(0, Math.min(1, (u - k * TC - HOLD) / MORPH));
          f = f * f * (3 - 2 * f);
          var ia = k % SH.length, ib = (k + 1) % SH.length;
          uA.set(SH[ia], i * 4); uB.set(SH[ib], i * 4);
          uN[i * 2] = norm[ia]; uN[i * 2 + 1] = norm[ib];
          uL[i * 4] = f;
          uL[i * 4 + 1] = 2.3 * Math.pow(0.84, i) * (1 + 0.035 * Math.sin(S.t * 0.55 - i * 0.55));
          uL[i * 4 + 2] = spin + i * tw + 0.12 * Math.sin(S.t * 0.17 - i * 0.33);
          uL[i * 4 + 3] = i < 5 ? 0.42 + i * 0.116 : 1;
        }
        uRip.fill(0);
        for (i = rip.length - 1; i >= 0; i--) {
          var q = rip[i]; q.t += dt;
          if (q.t > 4.5) { rip.splice(i, 1); continue; }
          uRip.set([q.x, q.y, q.t, q.a * Math.exp(-q.t * 0.8)], i * 4);
        }
        for (i = 0; i < S.ptr.length; i++) g.dot(S.ptr[i].x, S.ptr[i].y, 22, S.pal[5], 0.12);
      },
      uniforms: function () { return { uA: uA, uB: uB, uL: uL, uN: uN, uC: uC, uRip: uRip }; },
      down: function (p) { ripple(p.x, p.y, 1); lastRip = { id: p.id, x: p.x, y: p.y }; },
      drag: function (p) {
        if (lastRip && lastRip.id === p.id && Math.hypot(p.x - lastRip.x, p.y - lastRip.y) > 110) { ripple(p.x, p.y, 0.55); lastRip.x = p.x; lastRip.y = p.y; }
      },
      up: function (p) { if (lastRip && lastRip.id === p.id) { ripple(p.x, p.y, 0.7); lastRip = null; } },
      set: function (k) {
        /* いちばん外の層から、すぐ次の形へ変わり始める */
        if (k === 'next') { var m = clock - Math.floor(clock / TC) * TC; clock += m < HOLD ? HOLD - m : TC - m + HOLD; }
      }
    };
  }
});
