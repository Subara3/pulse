#!/usr/bin/env node
/**
 * 一覧の絵と、共有したときの絵を撮る。
 *
 *   node scripts/stills.js                 → 絵がまだ無い作品と、絵を撮ったあとでコードが変わった作品だけ
 *   node scripts/stills.js --list          → 撮る必要のある作品の名前を出すだけ（何も撮らない）
 *   node scripts/stills.js waves koi       → 名前を指定
 *   node scripts/stills.js --all           → 全部撮り直す
 *   node scripts/stills.js --soft          → GPU のない環境（CI）で撮る。遅いので待ち時間を延ばす
 *
 * 出すもの: img/ogp/{name}.jpg（1200×630） img/thumb/{name}.jpg（640×336）
 * 撮ったときのコードのハッシュを img/stills.json に残し、次からは変わった作品だけ撮る。
 * 開いて 9 秒待ち、軽くなぞってから撮る（触ったあとの姿のほうが、その作品らしいことが多い）。
 */
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const http = require('http');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const PORT = +(process.env.PULSE_PORT || 8931);
const BASE = `http://127.0.0.1:${PORT}`;
const args = process.argv.slice(2);
const all = args.includes('--all'), soft = args.includes('--soft');
const PAR = +(process.env.PULSE_PAR || (soft ? 2 : 4));
const WAIT = soft ? 24000 : 9000;
const OG = path.join(ROOT, 'img', 'ogp'), TH = path.join(ROOT, 'img', 'thumb'), MAN = path.join(ROOT, 'img', 'stills.json');
const hashOf = n => crypto.createHash('sha1').update(fs.readFileSync(path.join(ROOT, 'pieces', n + '.js'), 'utf8').replace(/\r\n/g, '\n')).digest('hex').slice(0, 12);
let man = {};
try { man = JSON.parse(fs.readFileSync(MAN, 'utf8')); } catch (e) {}
const saveMan = () => fs.writeFileSync(MAN, JSON.stringify(Object.fromEntries(Object.entries(man).sort()), null, 0).replace(/","/g, '",\n"') + '\n');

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

async function one(browser, name) {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  try {
    await page.goto(`${BASE}/${name}.php?shot=1`, { waitUntil: 'load' });
    await page.waitForTimeout(WAIT);
    /* ゆるい S 字に 1 回なぞる */
    await page.mouse.move(380, 380); await page.mouse.down();
    for (let i = 1; i <= 24; i++) { const u = i / 24; await page.mouse.move(380 + 440 * u, 330 + Math.sin(u * 5) * 90 - 60 * u); await page.waitForTimeout(soft ? 60 : 28); }
    await page.mouse.up();
    await page.mouse.move(1190, 620);
    await page.waitForTimeout(soft ? 2600 : 1300);
    const png = await page.screenshot({ type: 'png' });
    /* 縮めた絵は、同じページの中で canvas に描いて作る（画像の道具を増やさない） */
    const out = await page.evaluate(async (b64) => {
      const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
      function jpg(w, h, q) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, w, h); return c.toDataURL('image/jpeg', q).split(',')[1]; }
      const d = (() => { const c = document.createElement('canvas'); c.width = 60; c.height = 32; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 60, 32); const p = x.getImageData(0, 0, 60, 32).data; let s = 0; for (let i = 0; i < p.length; i += 4) s += p[i] + p[i + 1] + p[i + 2]; return s / (p.length / 4) / 765; })();
      return { og: jpg(1200, 630, 0.84), th: jpg(640, 336, 0.8), lum: d };
    }, png.toString('base64'));
    if (out.lum < 0.012) errs.push('ほぼ真っ黒（明るさ ' + out.lum.toFixed(3) + '）。保存しない');
    else {
      fs.writeFileSync(path.join(OG, name + '.jpg'), Buffer.from(out.og, 'base64'));
      fs.writeFileSync(path.join(TH, name + '.jpg'), Buffer.from(out.th, 'base64'));
      man[name] = hashOf(name);
    }
  } catch (e) { errs.push(String(e.message || e).split('\n')[0]); }
  await ctx.close();
  console.log(name + (errs.length ? '  ! ' + errs.join(' / ') : '  ok'));
  return errs.length === 0;
}

(async () => {
  fs.mkdirSync(OG, { recursive: true }); fs.mkdirSync(TH, { recursive: true });
  let names = args.filter(a => !a.startsWith('--'));
  const have = fs.readdirSync(path.join(ROOT, 'pieces')).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3))
    .filter(n => fs.existsSync(path.join(ROOT, 'pieces', n + '.json')));
  if (!names.length) {
    names = have.filter(n => all || man[n] !== hashOf(n) || !fs.existsSync(path.join(OG, n + '.jpg')) || !fs.existsSync(path.join(TH, n + '.jpg')));
  }
  if (args.includes('--list')) { console.log(names.join(' ')); return; }
  /* もう無い作品の絵を片づける */
  for (const dir of [OG, TH]) for (const f of fs.readdirSync(dir)) if (f.endsWith('.jpg') && !have.includes(f.slice(0, -4))) fs.unlinkSync(path.join(dir, f));
  for (const n of Object.keys(man)) if (!have.includes(n)) delete man[n];
  if (!names.length) { saveMan(); console.log('撮るものはない'); return; }
  let chromium;
  try { ({ chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright')); }
  catch (e) { console.error('playwright が見つからない。npm i playwright か PLAYWRIGHT_PATH を設定する'); process.exit(2); }
  const server = await ensureServer();
  const browser = await chromium.launch({ args: soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
  let bad = 0; const q = names.slice();
  await Promise.all(Array.from({ length: PAR }, async () => { while (q.length) { if (!await one(browser, q.shift())) bad++; } }));
  await browser.close();
  if (server) server.kill();
  saveMan();
  console.log(`${names.length - bad} / ${names.length} 本`);
  process.exit(bad ? 1 : 0);
})();
