/**
 * 流す（ambient.php）。作品を iframe で映し、時間がきたら次をゆっくり重ねて入れ替える。
 *
 * - 動いている作品は、入れ替わりの数秒を除いて常に 1 本だけ。終わった iframe は捨てる
 * - iframe は毎回新しく作る。src を書き換えるとブラウザの「戻る」に履歴がたまる
 * - 音は親ページの 1 つを使い回す（作品側の SFX を親のものに差し替える）ので、入れ替わっても途切れない
 * - 触っているあいだと、別のタブを見ているあいだは、時計を止める
 */
(function () {
  'use strict';
  var D = window.PULSE_DRIFT, works = D.works;
  var $ = function (id) { return document.getElementById(id); };
  var stage = $('driftStage'), start = $('driftStart'), root = document.documentElement;

  var FADE_MS = 2600;        // ambient.php の transition と揃える
  var GROW_MS = 2200;        // 読み込んでから見せるまで。育ち始めた絵にしておく
  var GROW_MS_BY_HAND = 500; // 自分で送ったときは待たせない
  var LOAD_LIMIT_MS = 20000;
  var REST_AFTER_TOUCH = 20; // 触ったあと、この秒数は入れ替えない
  var MINUTES = [1, 3, 10];

  if (D.fav) {
    var favs = window.PULSE && PULSE.fav ? PULSE.fav.list() : [];
    works = works.filter(function (w) { return favs.indexOf(w.p) !== -1; });
    if (!works.length) { $('driftEmpty').hidden = false; $('driftBar').hidden = true; $('driftBar').style.display = 'none'; return; }
  }

  /* ------------------------------------------------------------ 並び */
  /* まぜたうえで、同じコレクションが続かないように並べる */
  function deal(prevGroup) {
    var a = works.slice(), out = [], i, j, t;
    for (i = a.length - 1; i > 0; i--) { j = Math.floor(Math.random() * (i + 1)); t = a[i]; a[i] = a[j]; a[j] = t; }
    while (a.length) {
      i = 0;
      while (i < a.length && a[i].g === prevGroup) i++;
      if (i === a.length) i = 0;
      t = a.splice(i, 1)[0];
      out.push(t); prevGroup = t.g;
    }
    return out;
  }
  var order = deal(), at = 0;
  if (D.from) {
    var k = order.findIndex(function (w) { return w.p === D.from; });
    if (k > 0) order.unshift(order.splice(k, 1)[0]);
  }

  /* -------------------------------------------------------- 入れ替え */
  var shown = null, coming = null, left = 0, touchedAt = -1e9, paused = false, held = false;
  var minutes = 3;
  try { minutes = +localStorage.getItem('pulse_drift_min') || 3; } catch (e) {}
  if (MINUTES.indexOf(minutes) === -1) minutes = 3;

  function drop(c) {
    clearTimeout(c.limit); clearTimeout(c.grow);
    c.el.remove();
  }

  function go(step, byHand) {
    if (coming) { drop(coming); coming = null; }
    var i = at + step;
    if (i < 0) i = 0;
    if (i >= order.length) {
      // 1 本しかないときは、同じものを読み直さずに流し続ける
      if (works.length === 1) { left = minutes * 60; return; }
      var more = deal(order[order.length - 1].g);
      if (more[0].p === order[order.length - 1].p) more.push(more.shift());
      order = order.concat(more);
    }
    if (shown && i === at) return;
    var w = order[i], el = document.createElement('iframe');
    var c = { el: el, w: w, i: i, limit: 0, grow: 0 };
    coming = c;
    el.className = 'drift-frame';
    el.title = w.t;
    el.src = w.p + '.php?preview=1';
    el.addEventListener('load', function () {
      if (coming !== c) return;
      var win = null, ok = false;
      try { win = el.contentWindow; ok = !!win.document.getElementById('canvas'); } catch (e) {}
      if (!ok) { fail(c, step); return; }
      wire(win);
      c.grow = setTimeout(function () { reveal(c); }, byHand || !shown ? GROW_MS_BY_HAND : GROW_MS);
    });
    c.limit = setTimeout(function () { if (coming === c) fail(c, step); }, LOAD_LIMIT_MS);
    stage.appendChild(el);
  }

  /* 読めなかったら、いまの作品を映したまま少し待って、その次を試す */
  function fail(c, step) {
    drop(c); coming = null;
    at = Math.max(0, at + (step < 0 ? 0 : 1));
    left = 15;
    if (!shown) setTimeout(function () { if (!shown && !coming) go(0, false); }, 3000);
  }

  function reveal(c) {
    clearTimeout(c.limit);
    var old = shown;
    coming = null; shown = c; at = c.i; left = minutes * 60;
    void c.el.offsetWidth;
    c.el.classList.add('is-on');
    if (old) setTimeout(function () { drop(old); }, FADE_MS + 200);
    $('driftTitle').textContent = c.w.t;
    $('driftCol').textContent = c.w.c;
    $('driftNow').href = c.w.p + '.php';
    $('driftExit').href = 'index.php#' + c.w.g;
    held = false;
    if (!old) wake();
  }

  setInterval(function () {
    if (!shown || coming || paused || held || document.hidden) return;
    left -= 1;
    if (left <= 0 && performance.now() - touchedAt > REST_AFTER_TOUCH * 1000) go(1, false);
  }, 1000);

  /* ------------------------------------------------ 作品の側の出来事 */
  function wire(win) {
    var d = win.document, down = null;
    if (window.SFX && !window.SFX.stub) win.SFX = window.SFX;
    /* 触った場所を音に伝える（音の左右と高さに使う）。作品が音を鳴らすより先に受け取る */
    if (window.PulseAudio) ['pointerdown', 'pointermove'].forEach(function (k) { win.addEventListener(k, PulseAudio.touch, { passive: true, capture: true }); });
    d.addEventListener('pointerdown', function (e) {
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
      held = true; touchedAt = performance.now();
      wakeAudio();
      if (e.pointerType === 'mouse') sleep();   // 触っているあいだは操作を引っ込める
      hideStart();
    }, true);
    d.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'mouse' && !held) wake();
    }, true);
    function up(e) {
      if (!down || e.pointerId !== down.id) return;
      held = false; touchedAt = performance.now();
      // 指では、軽くたたいたときだけ操作を出す。なぞっているときは出さない
      if (e.type === 'pointerup' && e.pointerType !== 'mouse' && performance.now() - down.t < 300
        && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10) wake();
      down = null;
    }
    d.addEventListener('pointerup', up, true);
    d.addEventListener('pointercancel', up, true);
    d.addEventListener('keydown', onKey);
  }

  /* 音は最初の操作で起きる仕組み（includes/sfx.php）なので、作品への操作を親にも伝える。
     touchstart で伝えるのは、pointerdown だと汎用レイヤーが余計に 1 音鳴らすため */
  function wakeAudio() { document.dispatchEvent(new Event('touchstart')); }

  /* ---------------------------------------------- 操作を出す・引っ込める */
  var idleTimer = 0;
  function sleep() {
    clearTimeout(idleTimer);
    var bar = $('driftBar');
    if (bar.contains(document.activeElement) && document.activeElement.matches(':focus-visible')) { wake(); return; }
    document.body.classList.add('is-idle');
    // 作品のカーソル代わりの輪（includes/colors.php）も消す
    try {
      if (!held) shown.el.contentDocument.getElementById('canvas').dispatchEvent(new Event('pointerleave'));
    } catch (e) {}
  }
  function wake() {
    document.body.classList.remove('is-idle');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () {
      if ($('driftBar').matches(':hover')) wake(); else sleep();
    }, 3500);
  }
  document.addEventListener('pointermove', wake);
  document.addEventListener('pointerdown', wake);
  document.addEventListener('focusin', wake);

  /* ------------------------------------------------------------ 全画面 */
  var canFull = !!(root.requestFullscreen || root.webkitRequestFullscreen);
  function isFull() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
  function toggleFull() {
    var p;
    if (isFull()) p = (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else if (root.requestFullscreen) p = root.requestFullscreen({ navigationUI: 'hide' });
    else if (root.webkitRequestFullscreen) p = root.webkitRequestFullscreen();
    if (p && p.catch) p.catch(function () {});
  }
  function paintFull() {
    var on = isFull(), b = $('driftFull');
    b.querySelector('i').className = 'fa-solid ' + (on ? 'fa-compress' : 'fa-expand');
    b.title = on ? '全画面をやめる' : '全画面';
    b.setAttribute('aria-label', b.title);
    if (on) { hideStart(); document.body.classList.add('is-settled'); }
  }
  document.addEventListener('fullscreenchange', paintFull);
  document.addEventListener('webkitfullscreenchange', paintFull);
  function hideStart() { start.classList.add('is-off'); }
  setTimeout(function () { document.body.classList.add('is-settled'); }, 12000);
  if (canFull) {
    start.classList.remove('is-off');
    setTimeout(hideStart, 8000);
    $('driftGo').addEventListener('click', function () { toggleFull(); hideStart(); });
  } else {
    $('driftFull').hidden = true;   // iPhone の Safari は全画面にできない
  }

  /* ------------------------------------------------ 画面を眠らせない */
  var lock = null, asking = false;
  function keepAwake() {
    var want = !paused && !document.hidden;
    if (!want && lock) { lock.release().catch(function () {}); lock = null; }
    if (!want || lock || asking || !navigator.wakeLock) return;
    asking = true;
    navigator.wakeLock.request('screen').then(function (l) {
      asking = false; lock = l;
      l.addEventListener('release', function () { if (lock === l) lock = null; });
      if (paused || document.hidden) keepAwake();
    }, function () { asking = false; });   // 電池が少ないときなどは断られる
  }
  document.addEventListener('visibilitychange', keepAwake);

  /* ------------------------------------------------------------ ボタン */
  function setPaused(v) {
    paused = v;
    var b = $('driftPause');
    b.querySelector('i').className = 'fa-solid ' + (v ? 'fa-play' : 'fa-pause');
    b.title = v ? 'また流す' : 'この作品で止める';
    b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-pressed', v ? 'true' : 'false');
    keepAwake();
  }
  function paintMin() {
    $('driftMin').textContent = minutes + '分';
    $('driftMin').setAttribute('aria-label', '入れ替わるまで ' + minutes + ' 分');
  }
  $('driftPrev').addEventListener('click', function () { go(-1, true); });
  $('driftNext').addEventListener('click', function () { go(1, true); });
  $('driftPause').addEventListener('click', function () { setPaused(!paused); });
  $('driftFull').addEventListener('click', toggleFull);
  $('driftMin').addEventListener('click', function () {
    minutes = MINUTES[(MINUTES.indexOf(minutes) + 1) % MINUTES.length];
    try { localStorage.setItem('pulse_drift_min', minutes); } catch (e) {}
    left = minutes * 60;
    paintMin();
  });

  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var inside = e.target.ownerDocument !== document;
    if (e.key === 'ArrowRight') go(1, true);
    else if (e.key === 'ArrowLeft') go(-1, true);
    else if (e.key === 'f' || e.key === 'F') toggleFull();
    else if (e.key === ' ' && !/^(BUTTON|A)$/.test(e.target.tagName)) { e.preventDefault(); setPaused(!paused); wake(); }
    else if (inside && (e.key === 'm' || e.key === 'M') && window.PulseAudio) PulseAudio.toggle(); // 親での m は audio-consent.php が受ける
  }
  document.addEventListener('keydown', onKey);

  /* 音のボタンは audio-consent.php が作る。操作の列に入れ直す */
  function adoptSound() {
    var b = $('paSoundBtn');
    if (!b) return;
    b.classList.remove('pa-standalone');
    $('driftBar').insertBefore(b, $('driftFull'));
  }
  if (document.readyState === 'complete') adoptSound();
  else window.addEventListener('load', adoptSound);
  document.addEventListener('DOMContentLoaded', function () { setTimeout(adoptSound, 0); });

  paintMin();
  setPaused(false);
  wake();
  go(0, false);
})();
