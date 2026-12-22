#!/usr/bin/env node
/**
 * Generate motion previews for all PULSE content pages.
 *
 * Fixes / prevention:
 * - Uses ffmpeg scale with force_original_aspect_ratio=increase (not "cover", which errors).
 * - Captures from ?preview=1 mode to avoid ads/UI noise.
 * - Continues on per-page failure and prints a summary.
 * - 撮ったときの {page}.php のハッシュを reports/preview-sources.json に残す。
 *   対象の指定がなければ、動画がないページと、撮ったあとに中身が変わったページだけを撮り直す。
 * - SNS で共有したときの画像 img/ogp/{page}.jpg も一緒に撮る。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { chromium } = require('playwright');

const ROOT = process.cwd();
const CONTENTS_PATH = path.join(ROOT, 'data', 'contents.json');
const TMP_DIR = path.join(ROOT, '.tmp', 'previews');
const OUT_DIR = path.join(ROOT, 'img', 'previews');
const OGP_DIR = path.join(ROOT, 'img', 'ogp');
const SOURCES_PATH = path.join(ROOT, 'reports', 'preview-sources.json');
const BASE_URL = process.env.PULSE_PREVIEW_BASE_URL || 'http://127.0.0.1:8787';

// 録画の頭 WARMUP_SEC 秒（種まき + 成長）は捨て、そのあと CLIP_SEC 秒を使う。
const WARMUP_SEC = 5.6;
const CLIP_SEC = 5.4;
// 録画の終わりに残す余白。ここから逆算して切り出す。
const TAIL_SEC = 0.5;

// エンコード設定。scripts/preview_codec.py と同じ値にしておくこと。
// 2026-10: webm をやめて mp4(H.264) 1 本にし、ビットレートに上限をつけた。
// ノイズの多いページが 1 本 3MB に膨らみ、repo の履歴が 4GB を超えたため。
const X264_ARGS = [
  '-c:v', 'libx264', '-preset', 'slow',
  '-crf', '28', '-maxrate', '900k', '-bufsize', '1800k',
  '-profile:v', 'main', '-level', '3.1', '-pix_fmt', 'yuv420p',
  '-g', '40', '-keyint_min', '40', '-sc_threshold', '0',
  '-movflags', '+faststart',
];

// 時間が経つほど画面が塗りつぶされるページは、早い時点を切り出す。
// 放置すると一覧に「単色のタイル」が並ぶ。
// 2026-10 の作り直しで全ページが新しくなったので、旧ページ向けの個別調整は捨てた。
// 画面が埋まって単色になるページが出たら、ここに頭出し秒数を足す。
const WARMUP_OVERRIDES = {};

// Per-page tone fixes to reduce highlight clipping (白飛び) on specific renders.
const TONE_FILTERS = {};

// 作品はどこを触っても応える作りなので、既定（中央クリック + 横ドラッグ）で撮る。
const INTERACTION_PRESETS = {};

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: 'pipe', encoding: 'utf8', ...opts });
  if (r.error) {
    throw new Error(`${cmd} spawn error (${r.error.code || 'unknown'}): ${r.error.message}`);
  }
  if (r.status !== 0) {
    const err = (r.stderr || r.stdout || '').trim();
    throw new Error(`${cmd} failed (${r.status}): ${err}`);
  }
  return r;
}

function ensureDeps() {
  run('ffmpeg', ['-version']);
}

async function runInteractions(page, pageName) {
  const preset = INTERACTION_PRESETS[pageName] || [
    { kind: 'click', x: 480, y: 270 },
    { kind: 'drag', from: [420, 240], to: [560, 300], steps: 12 },
  ];

  for (const act of preset) {
    if (act.kind === 'click') {
      await page.mouse.click(act.x, act.y, { delay: 20 });
      await page.waitForTimeout(120);
    } else if (act.kind === 'drag') {
      const [sx, sy] = act.from;
      const [ex, ey] = act.to;
      await page.mouse.move(sx, sy);
      await page.mouse.down();
      await page.mouse.move(ex, ey, { steps: act.steps || 12 });
      await page.mouse.up();
      await page.waitForTimeout(120);
    }
  }
}

// 改行コードの違い（Windows と CI）でハッシュが変わらないよう、CR は捨てる
function sourceHash(pageName) {
  const src = fs.readFileSync(path.join(ROOT, `${pageName}.php`), 'utf8').replace(/\r/g, '');
  return crypto.createHash('sha1').update(src).digest('hex').slice(0, 12);
}

function readSources() {
  try { return JSON.parse(fs.readFileSync(SOURCES_PATH, 'utf8')); } catch (e) { return {}; }
}

// 撮り終えたものだけを記録する。失敗したページは記録が古いままなので、次の回でまた対象になる。
function recordSource(pageName, kind, hash, livePages) {
  const all = readSources();
  all[pageName] = { ...all[pageName], [kind]: hash };
  const sorted = {};
  for (const k of Object.keys(all).sort()) if (livePages.has(k)) sorted[k] = all[k];
  fs.mkdirSync(path.dirname(SOURCES_PATH), { recursive: true });
  // 並行に撮っているとき、書きかけを別のプロセスに読ませない
  const tmp = `${SOURCES_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(sorted, null, 1) + '\n');
  fs.renameSync(tmp, SOURCES_PATH);
}

function allPages() {
  return JSON.parse(fs.readFileSync(CONTENTS_PATH, 'utf8'))
    .filter((c) => !['about', 'contents', 'log'].includes(c.page));
}

// 撮るものの一覧 [{ page, title, video, ogp }] を返す
function resolveJobs() {
  const base = allPages();

  // Explicit targets win (CLI args > env PULSE_PREVIEW_PAGES)
  const cliPages = process.argv.slice(2).map((s) => s.trim()).filter(Boolean);
  const envPages = (process.env.PULSE_PREVIEW_PAGES || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const targets = cliPages.length ? cliPages : envPages;
  const force = targets.length > 0 || process.env.PULSE_PREVIEW_ALL === '1';

  const known = new Set(base.map((c) => c.page));
  const invalid = targets.filter((p) => !known.has(p));
  if (invalid.length) console.warn(`warn unknown pages ignored: ${invalid.join(', ')}`);

  // PULSE_PREVIEW_SHARD=0/5 のように分けて、手元で並行に撮れる
  const [shardIndex, shardCount] = (process.env.PULSE_PREVIEW_SHARD || '0/1').split('/').map(Number);

  const sources = readSources();
  const jobs = base
    .filter((c) => !targets.length || targets.includes(c.page))
    .map((c) => {
      const p = c.page;
      const hash = sourceHash(p);
      const done = sources[p] || {};
      const has = (dir, ext) => fs.existsSync(path.join(dir, `${p}.${ext}`));
      return {
        page: p,
        title: c.title,
        hash,
        video: force || !has(OUT_DIR, 'mp4') || !has(OUT_DIR, 'jpg') || done.video !== hash,
        ogp: force || !has(OGP_DIR, 'jpg') || done.ogp !== hash,
      };
    })
    .filter((j) => j.video || j.ogp)
    .filter((j, i) => i % shardCount === shardIndex);
  console.log(`mode=${force ? 'forced' : 'stale-only'}. ${jobs.length}/${base.length} pages need rendering.`);
  return jobs;
}

// 廃止したページの共有画像を片付ける
function pruneOgp(livePages) {
  for (const f of fs.readdirSync(OGP_DIR)) {
    if (f.endsWith('.jpg') && !livePages.has(path.basename(f, '.jpg'))) {
      fs.rmSync(path.join(OGP_DIR, f));
      console.log(`removed img/ogp/${f}`);
    }
  }
}

// 共有画像。プレビューと同じように育てて触ってから、左下に題名を重ねて 1200x630 で撮る。
async function shootOgp(browser, job) {
  const context = await browser.newContext({ viewport: { width: 1200, height: 630 } });
  try {
    const page = await context.newPage();
    await page.goto(`${BASE_URL}/${job.page}.php?preview=1`, {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    await page.waitForTimeout(600);
    await runInteractions(page, job.page);
    await page.waitForTimeout(5000);
    await runInteractions(page, job.page);
    await page.waitForTimeout(1200);
    await page.evaluate(async (title) => {
      const el = document.createElement('div');
      el.style.cssText = 'position:fixed;inset:0;z-index:99999;pointer-events:none;'
        + 'display:flex;align-items:flex-end;justify-content:space-between;padding:0 56px 46px;'
        + 'background:linear-gradient(to top,rgba(8,22,38,.9) 0%,rgba(8,22,38,.5) 20%,rgba(8,22,38,0) 42%);'
        + 'font-family:"Space Grotesk",sans-serif;font-weight:700;color:#e8f0f7;line-height:1';
      const name = document.createElement('span');
      name.textContent = title;
      name.style.cssText = 'font-size:68px;letter-spacing:.04em';
      const site = document.createElement('span');
      site.textContent = 'PULSE';
      site.style.cssText = 'font-size:26px;letter-spacing:.24em;color:#5fd0ff';
      el.append(name, site);
      document.body.appendChild(el);
      await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 3000))]);
    }, job.title);
    await page.screenshot({
      path: path.join(OGP_DIR, `${job.page}.jpg`), type: 'jpeg', quality: 80,
    });
  } finally {
    await context.close();
  }
}

(async () => {
  ensureDeps();
  fs.mkdirSync(TMP_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  fs.mkdirSync(OGP_DIR, { recursive: true });

  const livePages = new Set(allPages().map((c) => c.page));
  pruneOgp(livePages);

  const jobs = resolveJobs();
  if (!jobs.length) {
    console.log('No target pages to render.');
    return;
  }

  const browser = await chromium.launch({ headless: true });

  const ok = [];
  const ng = [];
  const jsErrors = {};

  for (const job of jobs) {
    const pageName = job.page;
    if (job.ogp) {
      try {
        await shootOgp(browser, job);
        recordSource(pageName, 'ogp', job.hash, livePages);
        console.log(`ogp ${pageName}`);
        if (!job.video) ok.push(pageName);
      } catch (e) {
        ng.push({ page: pageName, error: `ogp: ${e.message}` });
        console.log(`fail ogp ${pageName}: ${e.message}`);
      }
    }
    if (!job.video) continue;

    const pageTmp = path.join(TMP_DIR, pageName);
    fs.mkdirSync(pageTmp, { recursive: true });
    const outMp4 = path.join(OUT_DIR, `${pageName}.mp4`);

    try {
      const context = await browser.newContext({
        viewport: { width: 960, height: 540 },
        recordVideo: { dir: pageTmp, size: { width: 960, height: 540 } },
      });

      const page = await context.newPage();

      // 描画ループが例外で止まると、プレビューは「ただの黒い動画」になる。
      // 黒さから推測するのではなく、原因そのものを記録する。
      const pageErrors = [];
      page.on('pageerror', (e) => pageErrors.push(String((e && e.message) || e)));
      page.on('console', (m) => { if (m.type() === 'error') pageErrors.push(m.text()); });

      await page.goto(`${BASE_URL}/${pageName}.php?preview=1`, {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });
      // シミュレーションが育つ前を録っても「何も起きていない映像」になる。
      // 一度操作して 5 秒育て、もう一度操作してから残りを録る。
      // 出力側で頭（およそ WARMUP_SEC）を捨てるので、映るのは「育ったあとに触っている」ところ。
      await page.waitForTimeout(600);
      await runInteractions(page, pageName);
      await page.waitForTimeout(5000);
      await runInteractions(page, pageName);
      await page.waitForTimeout(4400);

      const v = page.video();
      await context.close();
      const webm = await v.path();

      // 読み込みにかかる時間は毎回違い、録画の頭の長さもそれに合わせて変わる。
      // 頭から数えると読み込み中の白い画面が入ることがあるので、終わりから数えて切り出す。
      const warmupShift = WARMUP_OVERRIDES[pageName] !== undefined
        ? WARMUP_SEC - WARMUP_OVERRIDES[pageName] : 0;
      const vfParts = [
        'fps=20,scale=640:360:force_original_aspect_ratio=increase,crop=640:360',
        TONE_FILTERS[pageName] || '',
        // ループのつなぎ目は地の藍へ溶かす（黒にすると一覧で縁が浮く）
        'fade=t=in:st=0:d=0.3:c=0x0d2238,fade=t=out:st=4.8:d=0.4:c=0x0d2238',
      ];
      const vf = vfParts.filter(Boolean).join(',');

      run('ffmpeg', [
        '-y',
        '-sseof',
        (-(CLIP_SEC + TAIL_SEC + warmupShift)).toFixed(2),
        '-t',
        String(CLIP_SEC),
        '-i',
        webm,
        '-an',
        '-vf',
        vf,
        ...X264_ARGS,
        outMp4,
      ]);

      const outJpg = path.join(OUT_DIR, `${pageName}.jpg`);
      // 旧形式の webm が残っていれば消す（2026-10 から mp4 のみ）
      fs.rmSync(path.join(OUT_DIR, `${pageName}.webm`), { force: true });

      // Pick a mid-preview frame for thumbnails; early frames are often still fading in.
      run('ffmpeg', [
        '-y',
        '-ss',
        '2.40',
        '-i',
        outMp4,
        '-vframes',
        '1',
        '-q:v',
        '5',
        outJpg,
      ]);

      if (pageErrors.length) {
        jsErrors[pageName] = Array.from(new Set(pageErrors)).slice(0, 5);
        console.log(`JSERROR ${pageName}: ${jsErrors[pageName][0]}`);
      }
      recordSource(pageName, 'video', job.hash, livePages);
      ok.push(pageName);
      console.log(`ok ${pageName}`);
    } catch (e) {
      ng.push({ page: pageName, error: e.message });
      console.log(`fail ${pageName}: ${e.message}`);
    }
  }

  await browser.close();

  const errPages = Object.keys(jsErrors);
  if (errPages.length) {
    fs.mkdirSync(path.join(ROOT, 'reports'), { recursive: true });
    fs.writeFileSync(
      path.join(ROOT, 'reports', 'page-errors.json'),
      JSON.stringify(jsErrors, null, 1) + '\n'
    );
    console.log(`\nJavaScript errors on ${errPages.length} page(s):`);
    for (const p of errPages) console.log(`- ${p}: ${jsErrors[p][0]}`);
  }

  console.log(`\nDone. success=${ok.length}, failed=${ng.length}, jsErrors=${errPages.length}`);
  if (ng.length) {
    console.log('Failed pages:');
    for (const x of ng) console.log(`- ${x.page}`);
    process.exitCode = 1;
  }
})();
