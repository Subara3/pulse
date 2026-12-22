/**
 * トップの入口に、本物の作品を映す。
 *
 *   var live = PULSE.liveStage(stageEl);
 *   live.show('waves', function () { … 動き出した });
 *   live.clear();
 *
 * 作品ページを ?preview=1 で iframe に読む。iframe は指を直接受け取らず（pointer-events: none）、
 * 入口が受けたポインタ操作を作品の canvas に渡す。こうしておくと、入口の上でもホイールや
 * 縦のなぞりでページを送れる。
 * 入口が画面の外に出たら、作品の requestAnimationFrame を預かって止める。
 */
(function () {
  'use strict';
  var PULSE = window.PULSE = window.PULSE || {};
  var LOAD_LIMIT_MS = 15000;

  /* 作品の描画ループを止めたり進めたりできるようにする */
  function gate(win) {
    var raf = win.requestAnimationFrame.bind(win), caf = win.cancelAnimationFrame.bind(win);
    var stopped = false, waiting = [], seq = 0;
    win.requestAnimationFrame = function (fn) {
      if (!stopped) return raf(fn);
      waiting.push({ id: --seq, fn: fn });   // 預かり中の番号は負にして、本物と混ざらないようにする
      return seq;
    };
    win.cancelAnimationFrame = function (id) {
      if (id < 0) waiting = waiting.filter(function (w) { return w.id !== id; });
      else caf(id);
    };
    return function (stop) {
      stopped = stop;
      if (!stop) waiting.splice(0).forEach(function (w) { raf(w.fn); });
    };
  }

  PULSE.liveStage = function (stage) {
    var cur = null, visible = true, active = {}, touchedAt = -1e9;

    function kill(c) {
      clearTimeout(c.limit);
      if (c.stop) c.stop(true);
      c.el.remove();
    }
    function clear() {
      if (!cur) return;
      var c = cur; cur = null; active = {};
      c.el.classList.remove('is-on');
      stage.classList.remove('is-live');
      if (c.ready) setTimeout(function () { kill(c); }, 700); else kill(c);
    }
    function show(page, onReady) {
      clear();
      var el = document.createElement('iframe');
      var c = cur = { el: el, ready: false, stop: null, art: null, win: null, limit: 0 };
      el.className = 'stage-live';
      el.tabIndex = -1;
      el.setAttribute('aria-hidden', 'true');
      el.src = page + '.php?preview=1';
      el.addEventListener('load', function () {
        if (cur !== c) return;
        try { c.win = el.contentWindow; c.art = c.win.document.getElementById('canvas'); } catch (e) {}
        if (!c.art) { clear(); return; }   // 読めなければ、後ろの動画がそのまま流れている
        clearTimeout(c.limit);
        // 渡すのは作りもののイベントなので、ポインタの捕捉は使えない（呼ぶと例外で作品の処理が途切れる）
        c.art.setPointerCapture = c.art.releasePointerCapture = function () {};
        c.art.hasPointerCapture = function () { return false; };
        if (window.SFX && !window.SFX.stub) c.win.SFX = window.SFX;
        c.stop = gate(c.win);
        setTimeout(function () {
          if (cur !== c) return;
          c.ready = true;
          c.stop(!visible);
          el.classList.add('is-on');
          stage.classList.add('is-live');
          if (onReady) onReady();
        }, 900);
      });
      c.limit = setTimeout(function () { if (cur === c) clear(); }, LOAD_LIMIT_MS);
      stage.insertBefore(el, stage.querySelector('.stage-veil'));
    }

    /* ---------------------------------------------------- 操作を渡す */
    function send(type, e) {
      if (!cur || !cur.ready) return;
      var r = cur.el.getBoundingClientRect();
      cur.art.dispatchEvent(new cur.win.PointerEvent(type, {
        bubbles: type !== 'pointerleave', cancelable: true, composed: true,
        pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary,
        clientX: e.clientX - r.left, clientY: e.clientY - r.top,
        button: e.button, buttons: e.buttons, pressure: e.pressure
      }));
    }
    function onControl(e) { return e.target.closest && e.target.closest('a, button'); }
    stage.addEventListener('pointerdown', function (e) {
      if (onControl(e) || e.button > 0) return;
      active[e.pointerId] = true; touchedAt = performance.now();
      send('pointerdown', e);
    });
    // 押したまま入口の外へ出ても追えるように、動きと離しは window で受ける
    window.addEventListener('pointermove', function (e) {
      if (active[e.pointerId]) { touchedAt = performance.now(); send('pointermove', e); }
      else if (stage.contains(e.target)) { if (onControl(e)) send('pointerleave', e); else send('pointermove', e); }
    }, { passive: true });
    function end(e) {
      if (!active[e.pointerId]) return;
      delete active[e.pointerId]; touchedAt = performance.now();
      send(e.type, e);
    }
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    stage.addEventListener('pointerleave', function (e) { if (!active[e.pointerId]) send('pointerleave', e); });

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        visible = es[es.length - 1].intersectionRatio > 0.12;
        if (cur && cur.ready) cur.stop(!visible);
      }, { threshold: [0, 0.12, 0.5] }).observe(stage);
    }

    return {
      show: show, clear: clear,
      isVisible: function () { return visible; },
      isBusy: function () { return Object.keys(active).length > 0 || performance.now() - touchedAt < 20000; }
    };
  };
})();
