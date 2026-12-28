#!/usr/bin/env node
/**
 * 作品を実際に開いて撮り、1 枚の一覧画像にする。出す前の目視確認用。
 *
 *   node scripts/shoot.js waves koi            → shots/waves.jpg, shots/koi.jpg
 *   node scripts/shoot.js --quick waves        → 待ち時間を短くする（2 秒 / 6 秒）
 *   node scripts/shoot.js --at=60 collatz      → 1 枚目を 60 秒後に撮る（育ちきった後を見たいとき。2 枚目はその 10 秒後）
 *   node scripts/shoot.js --k=look.1,rain.800 waves → 設定を変えて撮る（選択肢は番号、スライダーは千分率）
 *
 * 1 枚の中身: 左上=5 秒後 / 右上=15 秒後 / 左下=なぞっている最中 / 右下=離して 1.5 秒後 / 右端=スマホ縦（390×844）
 * 標準出力に、JS の例外・シェーダーのエラー・fps・「5 秒後と 15 秒後の差」「触る前後の差」を出す。
 *
 * Playwright は `npm i playwright` か、環境変数 PLAYWRIGHT_PATH で場所を渡す。
 * サーバーは自分で立てる（php -S 127.0.0.1:8931 router.php）。
 */
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const http = require('http');

let chromium;
try { ({ chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright')); }
catch (e) { console.error('playwright が見つからない。npm i playwright か PLAYWRIGHT_PATH を設定する'); process.exit(2); }

const ROOT = path.resolve(__dirname, '..');
const PORT = +(process.env.PULSE_PORT || 8931);
const BASE = `http://127.0.0.1:${PORT}`;
const KSET = (process.argv.slice(2).find(a => a.startsWith('--k=')) || '').slice(4);
const URL_OF = (n, extra) => (process.env.PULSE_URL || `${BASE}/{name}.php?shot=1`).replace('{name}', n) + (extra || '') + (KSET ? '#k=' + KSET : '');
const args = process.argv.slice(2);
const quick = args.includes('--quick');
const soft = args.includes('--soft');        // CI と同じソフト描画で撮る
const names = args.filter(a => !a.startsWith('--'));
const at = +((args.find(a => a.startsWith('--at=')) || '').slice(5)) || 0;
const OUT = path.join(ROOT, 'shots');
const T1 = at ? at * 1000 : quick ? 2000 : 5000, T2 = quick ? 4000 : 10000;

function ping() {
  return new Promise(res => {
    const r = http.get(BASE + '/robots.txt', x => { x.resume(); res(true); });
    r.on('error', () => res(false));
    r.setTimeout(800, () => { r.destroy(); res(false); });
  });
}
async function ensureServer() {
  if (await ping()) return null;
  const php = spawn('php', ['-S', `127.0.0.1:${PORT}`, 'router.php'], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { if (await ping()) return php; await new Promise(r => setTimeout(r, 150)); }
  throw new Error('php サーバーが立たない');
}

/* 2 枚の画像の違い（0..1）。小さく縮めた明るさの差の平均 */
async function diff(page, a, b) {
  return page.evaluate(async ([a, b]) => {
    async function px(src) {
      const im = new Image(); im.src = 'data:image/png;base64,' + src; await im.decode();
      const c = document.createElement('canvas'); c.width = 96; c.height = 54;
      const x = c.getContext('2d'); x.drawImage(im, 0, 0, 96, 54);
      return x.getImageData(0, 0, 96, 54).data;
    }
    const A = await px(a), B = await px(b); let s = 0, lum = 0, ch = 0, wh = 0;
    for (let i = 0; i < A.length; i += 4) {
      const d = Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]);
      s += d; if (d > 36) ch++;
      lum += A[i] + A[i + 1] + A[i + 2];
      if (A[i] > 238 && A[i + 1] > 238 && A[i + 2] > 238) wh++;
    }
    const n = A.length / 4;
    return { diff: s / n / 765, changed: ch / n, lum: lum / n / 765, white: wh / n };
  }, [a, b]);
}

async function shootOne(browser, name) {
  const errs = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push('例外: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 900)); });
  await page.goto(URL_OF(name), { waitUntil: 'load' });
  const grab = async () => (await page.screenshot({ type: 'png' })).toString('base64');
  await page.waitForTimeout(T1); const s5 = await grab();
  await page.waitForTimeout(T2); const s15 = await grab();
  const fps = await page.evaluate(() => window.__stage ? Math.round(window.__stage.fps || 0) : -1);
  /* 押して、なぞる */
  const W = 1280, H = 720;
  await page.mouse.move(W * 0.32, H * 0.45); await page.mouse.down();
  await page.waitForTimeout(250);
  for (let i = 0; i <= 24; i++) {
    await page.mouse.move(W * (0.32 + 0.36 * i / 24), H * (0.45 + 0.18 * Math.sin(i / 4)));
    await page.waitForTimeout(28);
  }
  await page.waitForTimeout(120);
  const sDrag = await grab();
  await page.mouse.up();
  await page.waitForTimeout(1500);
  const sAfter = await grab();
  const dTime = await diff(page, s5, s15), dTouch = await diff(page, s15, sDrag);
  const stageErrs = await page.evaluate(() => (window.__stage && window.__stage.errors || []).slice(0, 5));
  await ctx.close();

  /* スマホ縦 */
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const mp = await mctx.newPage();
  mp.on('pageerror', e => errs.push('例外(スマホ): ' + e.message));
  await mp.goto(URL_OF(name), { waitUntil: 'load' });
  await mp.waitForTimeout(quick ? 3000 : 7000);
  const sM = (await mp.screenshot({ type: 'png' })).toString('base64');
  await mctx.close();

  /* 並べて 1 枚に */
  const sctx = await browser.newContext({ viewport: { width: 1280 + 333 + 6, height: 720 + 3 }, deviceScaleFactor: 1 });
  const sp = await sctx.newPage();
  const img = (b, w, h) => `<img src="data:image/png;base64,${b}" style="width:${w}px;height:${h}px;display:block">`;
  await sp.setContent(`<body style="margin:0;background:#444;display:flex;gap:3px">
    <div style="display:grid;grid-template-columns:640px 640px;gap:3px">${img(s5, 640, 360)}${img(s15, 640, 360)}${img(sDrag, 640, 360)}${img(sAfter, 640, 360)}</div>
    ${img(sM, 333, 720)}</body>`);
  await sp.waitForTimeout(150);
  fs.mkdirSync(OUT, { recursive: true });
  await sp.screenshot({ path: path.join(OUT, name + '.jpg'), type: 'jpeg', quality: 82 });
  await sctx.close();

  const all = errs.concat(stageErrs.filter(e => !errs.some(x => x.includes(e.slice(0, 60)))));
  const warn = [];
  if (dTime.changed < 0.02) warn.push('5秒後と15秒後がほとんど同じ（止まって見える）');
  if (dTouch.changed < 0.004) warn.push('なぞっても絵がほとんど変わらない');
  if (dTime.lum < 0.035) warn.push('画面が暗すぎる');
  if (dTime.lum > 0.62) warn.push('画面が明るすぎる（白で埋まっている）');
  if (dTime.white > 0.08 || dTouch.white > 0.2) warn.push('白く飛んでいる面が広い（' + Math.round(Math.max(dTime.white, dTouch.white) * 100) + '%）。光を弱めるか重なりを減らす');
  if (fps >= 0 && fps < 40 && !soft) warn.push('重い（' + fps + 'fps）');
  console.log(`${name}: fps=${fps} 時間で変わった=${(dTime.changed * 100).toFixed(1)}% なぞって変わった=${(dTouch.changed * 100).toFixed(1)}% 明るさ=${dTime.lum.toFixed(3)}`
    + (warn.length ? '\n  注意: ' + warn.join(' / ') : '') + (all.length ? '\n  エラー:\n   ' + all.slice(0, 6).join('\n   ') : ''));
  return { name, errs: all, warn };
}

(async () => {
  if (!names.length) { console.error('使い方: node scripts/shoot.js [--quick] 名前 ...'); process.exit(2); }
  const php = await ensureServer();
  const launch = soft
    ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
    : ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'];
  const browser = await chromium.launch({ args: launch });
  let bad = 0;
  const PAR = Math.max(1, +(process.env.PULSE_PAR || 3));
  const queue = names.slice();
  await Promise.all(Array.from({ length: Math.min(PAR, queue.length) }, async () => {
    while (queue.length) {
      const n = queue.shift();
      try { const r = await shootOne(browser, n); if (r.errs.length) bad++; }
      catch (e) { bad++; console.log(`${n}: 撮れなかった ${e.message.split('\n')[0]}`); }
    }
  }));
  await browser.close();
  if (php) php.kill();
  process.exit(bad ? 1 : 0);
})();
