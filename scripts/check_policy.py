#!/usr/bin/env python3
"""PULSE ポリシー検査

CLAUDE.md に書いてあるだけの決めごとは守られない。ここで機械的に落とす。

  python3 scripts/check_policy.py           # 全部検査（エラーがあれば exit 1）
  python3 scripts/check_policy.py --warn    # 警告も表示
  python3 scripts/check_policy.py page1 ... # 指定ページだけ

検査項目
  1. contents.json のスキーマ / group の妥当性 / 実ファイルとプレビューの存在
  2. 全画面Canvasページの必須 include と禁止 include、画面に文字を出す部品の再侵入
  3. 配色（青焼き: 色相 190-222 の外にある彩度のある色、hsl() による色相回しを検出）
  4. 削除済みページへのリンクが残っていないか
  5. 廃止フォント（Orbitron / Noto Sans JP）の残骸
"""
from __future__ import annotations

import argparse
import colorsys
import datetime
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONTENTS = os.path.join(ROOT, 'data', 'contents.json')

GROUPS = {
    'chaos', 'grow', 'flow', 'swarm', 'lattice', 'number',
    'curve', 'fractal', 'light', 'force', 'tile', 'mind',
}
SPECIAL_GROUPS = {'guide'}

REQUIRED_KEYS = {'page', 'title', 'desc', 'icon', 'category', 'added', 'group'}

# 全画面Canvasページに必須 / 禁止の include
MUST_INCLUDE = ['includes/config.php', 'includes/header.php', 'includes/floating-nav.php',
                'includes/colors.php', 'includes/page-end.php']
MUST_NOT_INCLUDE = ['includes/footer.php', 'includes/related.php', 'includes/share-buttons.php',
                    'includes/interaction-hints.php']   # 2026-10: 画面に操作説明を出さない

# 画面に文字や点数を出す部品・挑戦の仕組み（2026-10 に廃止）
BANNED_MARKUP = [
    (re.compile(r'class="[^"]*\bhud\b'), 'HUD（画面の数値表示）'),
    (re.compile(r'PULSE\.clear\('), '挑戦の達成（PULSE.clear）'),
    (re.compile(r"SFX\.play\(\s*'(success|fail|correct|complete)'"), '勝ち負けの音（success / fail / correct / complete）'),
]

DOC_PAGES = {'index', 'contents', 'about', 'sitemap', 'random', 'ambient'}

# 許容色相（度）。青焼き: 藍 #0d2238 (210) と シアン #5fd0ff (199) と 鋼色 #6f8aa3 (209)
HUE_MIN, HUE_MAX = 190.0, 222.0
SAT_FLOOR = 0.16      # これ未満はグレー寄りなので無視
LIGHT_LO, LIGHT_HI = 0.06, 0.96   # ほぼ黒/ほぼ白は無視

# 色相を変数で回す hsl() は値を読めないので、それ自体を違反にする（色は colors.php の P から作る）
HSL_DYNAMIC_RE = re.compile(r"[\"'`]hsla?\(\s*[\"'`]?\s*\+")

HEX_RE = re.compile(r'(?<![&\w])#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})(?![0-9a-fA-F])')
RGB_RE = re.compile(r'rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})')
HSL_RE = re.compile(r'hsla?\(\s*(\d{1,3}(?:\.\d+)?)\s*[, ]')

ALLOW_COLOR_FILE = os.path.join(ROOT, 'scripts', 'palette_allowlist.json')


# CLAUDE.md「題材の決め方」を機械的に守らせる。直近 7 件の重なりは、この日以降に added したエントリが対象
RULES_SINCE = '2026-10-11'
# 新作は週（月〜日）に 2 本まで。残りの日は今ある作品を磨く（CLAUDE.md「毎日の更新手順」0）
MAX_NEW_PER_WEEK, WEEKLY_SINCE = 2, '2026-12-22'
DESC_LEN_SINCE = '2026-11-14'  # 説明文の文の数を数え始める日
POINTER_ID_SINCE = '2026-11-14'  # pointerId の検査を始める日（CodeRabbit が #15〜#19 で5日続けて指摘。未対応だった14ページは #44 で直した）
# pointerId を「比べている」か。setPointerCapture(e.pointerId) だけでは、別の指の move / up を見分けていない
POINTER_CMP = re.compile(r'pointerId\s*(?:!==|===|!=|==)|(?:!==|===|!=|==)\s*[\w.]*pointerId|\.(?:has|get|delete|set)\(\s*\w+\.pointerId|\[\s*\w+\.pointerId\s*\]')
BANNED_DESC = ('創発', '可視化', '体験', '深淵', '紡ぐ', '織りなす', '——', '神秘', '魔法', 'の世界')
MAX_PER_GROUP = 10


def load_allowlist() -> dict:
    if os.path.exists(ALLOW_COLOR_FILE):
        with open(ALLOW_COLOR_FILE, encoding='utf-8') as f:
            return json.load(f)
    return {}


def hex_to_hsl(h: str):
    if len(h) == 3:
        h = ''.join(c * 2 for c in h)
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
    hh, ll, ss = colorsys.rgb_to_hls(r, g, b)
    return hh * 360, ss, ll


def rgb_to_hsl(r, g, b):
    hh, ll, ss = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
    return hh * 360, ss, ll


def bad_hue(hue, sat, light) -> bool:
    if sat < SAT_FLOOR:
        return False
    if not (LIGHT_LO < light < LIGHT_HI):
        return False
    return not (HUE_MIN <= hue <= HUE_MAX)


def scan_colors(text: str):
    """(色表記, 色相) の一覧を返す"""
    out = []
    for m in HEX_RE.finditer(text):
        hue, sat, light = hex_to_hsl(m.group(1))
        if bad_hue(hue, sat, light):
            out.append((m.group(0), round(hue)))
    for m in RGB_RE.finditer(text):
        vals = [int(x) for x in m.groups()]
        if max(vals) > 255:
            continue
        hue, sat, light = rgb_to_hsl(*vals)
        if bad_hue(hue, sat, light):
            out.append((m.group(0) + ')', round(hue)))
    for m in HSL_RE.finditer(text):
        hue = float(m.group(1)) % 360
        if not (HUE_MIN <= hue <= HUE_MAX):
            out.append((m.group(0).rstrip(', '), round(hue)))
    for m in HSL_DYNAMIC_RE.finditer(text):
        out.append((m.group(0), -1))
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('pages', nargs='*')
    ap.add_argument('--warn', action='store_true', help='警告も出す')
    args = ap.parse_args()

    errors: list[str] = []
    warns: list[str] = []
    allow = load_allowlist()

    # ---------------------------------------------------------------- 1
    items = json.load(open(CONTENTS, encoding='utf-8'))
    seen = set()
    pages = []
    for c in items:
        p = c.get('page', '?')
        missing = REQUIRED_KEYS - set(c)
        if missing:
            errors.append(f'contents.json: {p} にキーがない: {sorted(missing)}')
        if p in seen:
            errors.append(f'contents.json: {p} が重複している')
        seen.add(p)
        g = c.get('group')
        if g not in GROUPS and g not in SPECIAL_GROUPS:
            errors.append(f'contents.json: {p} の group が不正: {g!r}')
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', str(c.get('added', ''))):
            errors.append(f'contents.json: {p} の added が YYYY-MM-DD でない')
        if not os.path.exists(os.path.join(ROOT, f'{p}.php')):
            errors.append(f'contents.json: {p}.php が存在しない')
        if p not in DOC_PAGES:
            pages.append(p)
            for ext in ('mp4', 'jpg'):
                if not os.path.exists(os.path.join(ROOT, 'img', 'previews', f'{p}.{ext}')):
                    warns.append(f'preview欠落: {p}.{ext}')

    # 題材の決め方（CLAUDE.md 2026-09 改訂）: 改訂後に足したエントリだけを検査する
    dated = sorted((c for c in items if c.get('group') in GROUPS and c.get('added')),
                   key=lambda c: c['added'])
    for i, c in enumerate(dated):
        p = c['page']
        for w in BANNED_DESC:
            if w in c.get('desc', ''):
                errors.append(f'contents.json: {p} の desc に定型句「{w}」がある（CLAUDE.md「説明文の書き方」）')
        # 説明文は 1〜3 文（CLAUDE.md「説明文の書き方」）。CodeRabbit が同じ指摘を4回出したので、機械で数える。
        # それより前のエントリは長いものが多いので、DESC_LEN_SINCE 以降に足したものだけを落とす
        if c['added'] >= DESC_LEN_SINCE:
            for key, pat in (('desc', r'(?<=[。！？])'), ('desc_en', r'(?<=[.!?])\s+')):
                n = len([x for x in re.split(pat, (c.get(key) or '').strip()) if x.strip()])
                if n > 3:
                    errors.append(f'contents.json: {p} の {key} が {n} 文ある（CLAUDE.md「説明文の書き方」は 1〜3 文）')
        # 複数の指（CLAUDE.md「触ると応える」）。pointerdown を使うのに pointerId を見ていないページを落とす
        # 文字列で見るだけなので、比べ方が正しいかまでは確かめない。ページを指定したときは、そのページだけ
        if c['added'] >= POINTER_ID_SINCE and (not args.pages or p in args.pages):
            src = os.path.join(ROOT, f'{p}.php')
            if os.path.exists(src):
                body = open(src, encoding='utf-8').read()
                if 'pointerdown' in body and not POINTER_CMP.search(body):
                    errors.append(f'{p}.php: pointerdown があるのに pointerId を比べていない（CLAUDE.md「触ると応える」）')
        # 見るのは、いちばん新しい日付の作品だけ。古い作品を廃止すると並びが詰まり、過去の作品まで被り扱いになるため
        if c['added'] < RULES_SINCE or c['added'] < dated[-1]['added']:
            continue
        recent = [d['group'] for d in dated[max(0, i - 7):i]]
        if c['group'] in recent:
            errors.append(f'contents.json: {p} の group {c["group"]} は直近7件と被っている（CLAUDE.md「題材の決め方」2）')

    # 新作は週に 2 本まで
    weeks = {}
    for c in dated:
        weeks.setdefault(datetime.date.fromisoformat(c['added']).isocalendar()[:2], []).append(c)
    for cs in weeks.values():
        if len(cs) > MAX_NEW_PER_WEEK and cs[-1]['added'] >= WEEKLY_SINCE:
            errors.append(f'contents.json: {cs[-1]["added"]} の週の新作が {len(cs)} 本ある（上限 {MAX_NEW_PER_WEEK}）。'
                          '今日は新作をやめて、今ある作品を磨く（CLAUDE.md「毎日の更新手順」0）')

    # 1 コレクション 10 本まで（CLAUDE.md「題材の決め方」5）
    per_group = {}
    for c in items:
        if c.get('group') in GROUPS:
            per_group.setdefault(c['group'], []).append(c['page'])
    for g, ps in sorted(per_group.items()):
        if len(ps) > MAX_PER_GROUP:
            errors.append(f'contents.json: {g} が {len(ps)} 本ある（上限 {MAX_PER_GROUP}）。'
                          'いちばん弱い 1 本を廃止してから足す（CLAUDE.md「題材の決め方」5）')

    # contents.json に無いのに残っている .php
    on_disk = {os.path.basename(f)[:-4] for f in glob.glob(os.path.join(ROOT, '*.php'))}
    orphan = on_disk - seen - DOC_PAGES
    for o in sorted(orphan):
        errors.append(f'孤児ページ: {o}.php が contents.json に載っていない')

    targets = args.pages or pages

    # ---------------------------------------------------------------- 2,3,5
    for p in targets:
        path = os.path.join(ROOT, f'{p}.php')
        if not os.path.exists(path):
            errors.append(f'{p}.php が無い')
            continue
        src = open(path, encoding='utf-8').read()

        for inc in MUST_INCLUDE:
            if inc not in src:
                errors.append(f'{p}.php: {inc} が include されていない')
        for inc in MUST_NOT_INCLUDE:
            if inc in src:
                errors.append(f'{p}.php: {inc} は全画面Canvasページに入れない')
        if 'includes/sfx.php' not in src:
            warns.append(f'{p}.php: 効果音(sfx.php)が無い')
        for rx, what in BANNED_MARKUP:
            if rx.search(src):
                errors.append(f'{p}.php: {what} は 2026-10 に廃止した（CLAUDE.md「作品の決めごと」）')

        if 'Orbitron' in src:
            errors.append(f'{p}.php: 廃止フォント Orbitron が残っている')
        if 'Noto Sans JP' in src:
            errors.append(f'{p}.php: 廃止フォント Noto Sans JP が残っている')

        bad = scan_colors(src)
        allowed = set(allow.get(p, []))
        bad = [(t, h) for t, h in bad if t not in allowed]
        if bad:
            uniq = sorted({f'{t}(h{h})' for t, h in bad})
            msg = f'{p}.php: 配色ルール外の色 {len(bad)}箇所 — ' + ', '.join(uniq[:6])
            if len(uniq) > 6:
                msg += f' …ほか{len(uniq) - 6}種'
            errors.append(msg)

    # ------------------------------------------------- 統合済みページの整合性
    merged_path = os.path.join(ROOT, 'data', 'merged.json')
    merged = {}
    if os.path.exists(merged_path):
        merged = json.load(open(merged_path, encoding='utf-8'))
        ht = open(os.path.join(ROOT, '.htaccess'), encoding='utf-8').read()
        for old, info in merged.items():
            if os.path.exists(os.path.join(ROOT, f'{old}.php')):
                errors.append(f'統合済みの {old}.php が復活している')
            if old in seen:
                errors.append(f'統合済みの {old} が contents.json に戻っている')
            if f'Redirect 301 /{old}.php' not in ht:
                errors.append(f'{old} の 301 リダイレクトが .htaccess に無い')
            if info.get('to') not in seen:
                errors.append(f"{old} のリダイレクト先 {info.get('to')} が存在しない")

    # ---------------------------------------------------------------- 4

    link_re = re.compile(r'href="([a-z0-9_-]+)\.php"')
    for f in glob.glob(os.path.join(ROOT, '*.php')) + glob.glob(os.path.join(ROOT, 'includes', '*.php')):
        src = open(f, encoding='utf-8').read()
        for m in link_re.finditer(src):
            t = m.group(1)
            if t not in seen and t not in DOC_PAGES:
                errors.append(f'{os.path.basename(f)}: 存在しないページへのリンク {t}.php')

    # ---------------------------------------------------------------- 出力
    if warns and args.warn:
        print(f'--- 警告 {len(warns)} 件 ---')
        for w in warns:
            print('  ?', w)
    if errors:
        print(f'--- エラー {len(errors)} 件 ---')
        for e in errors:
            print('  x', e)
        return 1
    print(f'OK: {len(targets)} ページ / {len(items)} エントリ、ポリシー違反なし'
          + (f'（警告 {len(warns)} 件）' if warns and not args.warn else ''))
    return 0


if __name__ == '__main__':
    sys.exit(main())
