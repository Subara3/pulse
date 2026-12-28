#!/usr/bin/env python3
"""push の前に必ず通す検査（CI でも走る）。落ちたら直してから push する。

    python3 scripts/check.py            全部
    python3 scripts/check.py waves koi  その作品だけ（共通の検査は走る）

見るもの: 作品の 2 ファイルがそろっているか / 情報ファイルの中身 / 説明文の言い回し /
作品のコードの決まり / 1 コレクション 10 本まで / 新作は 1 日 1 本まで / 廃止した作品の後始末 / PHP と JS の構文
"""
import datetime
import io
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PIECES = ROOT / 'pieces'
GROUPS = ['chaos', 'grow', 'flow', 'swarm', 'lattice', 'number', 'curve', 'fractal', 'light', 'force', 'tile', 'mind']
MOODS = ['night', 'rain', 'dawn', 'deep', 'glass', 'wood', 'warm', 'drift']
TOUCHES = ['drop', 'bell', 'glass', 'pluck', 'mallet', 'keys', 'chime', 'soft']
BANNED_DESC = ('創発', '可視化', '体験', '深淵', '紡ぐ', '織りなす', '——', '神秘', '魔法', 'の世界')
MAX_PER_GROUP = 10
MAX_BYTES = 26000           # 作品 1 本のコードの上限
RULES_SINCE = '2026-12-30'  # これより後に足した作品にだけかける決まり（1 日 1 本、1 文目 60 字）
# 作品のコードに書かないもの。枠（js/shell.js）とエンジン（js/stage.js）の仕事か、外への通信
BANNED_CODE = [
    (r'\bAudioContext\b|\bOscillatorNode\b', '音は music で指定する。作品の中で音を作らない'),
    (r'\bfetch\s*\(|XMLHttpRequest|\bimport\s*\(|\bWebSocket\b|sendBeacon', '外と通信しない'),
    (r'\blocalStorage\b|\bsessionStorage\b|document\.cookie', '保存はしない'),
    (r'document\.(getElementById|querySelector|body|createElement\(\s*[\'"](?!canvas))', 'ページの要素に触らない（文字や部品を足さない）'),
    (r'\beval\s*\(|new\s+Function\s*\(', 'eval は使わない'),
    (r'https?://', 'URL を書かない（外部の画像・音・スクリプトは使わない）'),
    (r'requestAnimationFrame|setInterval\s*\(', '描画の周期はエンジンが回す（frame(S) を使う）'),
    (r'addEventListener\s*\(', '指の動きは down / drag / up で受ける'),
    (r'fillText\s*\(|strokeText\s*\(', '画面に文字を出さない'),
]

errors, warns = [], []


def err(m): errors.append(m)
def warn(m): warns.append(m)
def read(p): return io.open(p, encoding='utf-8').read()


def lead(s):
    i = s.find('。')
    return s if i < 0 else s[:i + 1]


def check_pieces(only):
    js = {p.stem for p in PIECES.glob('*.js')}
    js_on = {p.stem for p in PIECES.glob('*.json')}
    for n in sorted(js - js_on): err(f'pieces/{n}.json がない（題名と説明のファイル）')
    for n in sorted(js_on - js): err(f'pieces/{n}.js がない')
    info = {}
    for n in sorted(js & js_on):
        if not re.fullmatch(r'[a-z0-9]+', n): err(f'pieces/{n}: 名前は英小文字と数字だけ')
        try:
            d = json.loads(read(PIECES / f'{n}.json'))
        except Exception as e:
            err(f'pieces/{n}.json: JSON として読めない（{e}）'); continue
        info[n] = d
        if only and n not in only: continue
        for k in ('title', 'ja', 'group', 'desc', 'desc_en', 'added'):
            if not isinstance(d.get(k), str) or not d[k].strip(): err(f'pieces/{n}.json: {k} がない')
        extra = set(d) - {'title', 'ja', 'group', 'desc', 'desc_en', 'added', 'updated'}
        if extra: err(f'pieces/{n}.json: 知らない項目 {sorted(extra)}')
        if d.get('group') not in GROUPS: err(f'pieces/{n}.json: group "{d.get("group")}" は 12 コレクションにない')
        for k in ('added', 'updated'):
            if k in d and not re.fullmatch(r'\d{4}-\d{2}-\d{2}', str(d[k])): err(f'pieces/{n}.json: {k} は YYYY-MM-DD')
        desc = d.get('desc', '')
        for w in BANNED_DESC:
            if w in desc: err(f'pieces/{n}.json: desc に「{w}」を使わない')
        if d.get('added', '') >= RULES_SINCE and len(lead(desc)) > 60:
            err(f'pieces/{n}.json: desc の 1 文目は 60 字以内（いま {len(lead(desc))} 字）。一覧に出るのは 1 文目だけ')
        check_code(n)
    by = {}
    for n, d in info.items(): by.setdefault(d.get('group'), []).append(n)
    for g, ns in by.items():
        if g in GROUPS and len(ns) > MAX_PER_GROUP:
            err(f'{g} が {len(ns)} 本ある（上限 {MAX_PER_GROUP}）。いちばん弱い 1 本を scripts/retire.py で廃止してから足す')
    days = {}
    for n, d in info.items():
        if d.get('added', '') >= RULES_SINCE: days.setdefault(d['added'], []).append(n)
    for day, ns in days.items():
        if len(ns) > 1: err(f'{day} の新作が {len(ns)} 本ある（{", ".join(ns)}）。新作は 1 日 1 本まで')
    today = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=33)).strftime('%Y-%m-%d')
    for n, d in info.items():
        if d.get('added', '') > today: err(f'pieces/{n}.json: added が先の日付（{d["added"]}）')
    return info


def check_code(n):
    p = PIECES / f'{n}.js'
    src = read(p)
    if len(src.encode('utf-8')) > MAX_BYTES: err(f'pieces/{n}.js: {len(src.encode("utf-8"))} バイト（上限 {MAX_BYTES}）。機能を足すより 1 つの見え方を磨く')
    m = re.search(r"PULSE\.piece\(\s*['\"]([a-z0-9]+)['\"]", src)
    if not m: err(f'pieces/{n}.js: PULSE.piece(\'{n}\', {{...}}) で始める'); return
    if m.group(1) != n: err(f'pieces/{n}.js: PULSE.piece の名前が "{m.group(1)}"（ファイル名と同じにする）')
    code = re.sub(r'/\*.*?\*/', '', src, flags=re.S)
    code = re.sub(r'(^|[^:])//[^\n]*', r'\1', code)
    for rx, why in BANNED_CODE:
        if re.search(rx, code): err(f'pieces/{n}.js: {why}（/{rx}/）')
    pal = re.search(r'\bpal\s*:\s*\[([^\]]*)\]', code)
    if not pal: err(f'pieces/{n}.js: pal（作品の色）がない')
    else:
        cols = re.findall(r'#[0-9a-fA-F]{6}\b', pal.group(1))
        if not 3 <= len(cols) <= 8: err(f'pieces/{n}.js: pal は 3〜8 色（いま {len(cols)}）')
    mu = re.search(r'\bmusic\s*:\s*\{([^}]*)\}', code)
    if not mu: err(f'pieces/{n}.js: music がない（mood と touch）')
    else:
        mood = re.search(r"mood\s*:\s*['\"](\w+)['\"]", mu.group(1)); touch = re.search(r"touch\s*:\s*['\"](\w+)['\"]", mu.group(1))
        if not mood or mood.group(1) not in MOODS: err(f'pieces/{n}.js: music.mood は {MOODS} のどれか')
        if not touch or touch.group(1) not in TOUCHES: err(f'pieces/{n}.js: music.touch は {TOUCHES} のどれか')
    ctl = re.search(r'\bctl\s*:\s*\[(.*?)\]\s*,\s*\n', code, flags=re.S)
    if ctl and len(re.findall(r'\bk\s*:', ctl.group(1))) > 4: err(f'pieces/{n}.js: 設定は 4 項目まで')
    if not re.search(r'\b(down|drag)\s*[:(]|\b(down|drag)\s*:\s*function|uPtr|S\.ptr|S\.p\b', code):
        err(f'pieces/{n}.js: 触ったときの応えがない（down / drag か uPtr）')


def check_retired(info):
    mp = ROOT / 'data' / 'merged.json'
    merged = json.loads(read(mp)) if mp.exists() else {}
    ht = read(ROOT / '.htaccess')
    for old, m in merged.items():
        if old in info: err(f'{old} は廃止済み（data/merged.json）。同じ名前で作り直さない')
        if m.get('to') not in info: err(f'data/merged.json: {old} の行き先 {m.get("to")} がない')
        if not re.search(rf'^Redirect(Match)? 301 \^?/{re.escape(old)}\\?\.php', ht, flags=re.M):
            err(f'.htaccess: {old}.php の Redirect 301 がない')
    for m in re.finditer(r'^Redirect 301 /([a-z0-9_-]+)\.php /([a-z0-9_-]+)\.php', ht, flags=re.M):
        if m.group(1) in info: err(f'.htaccess: いまある作品 {m.group(1)} を転送している')
        if m.group(2) not in info and m.group(2) not in ('index', 'contents', 'about'):
            err(f'.htaccess: {m.group(1)}.php の行き先 {m.group(2)}.php がない')


def check_syntax(only):
    php = shutil.which('php')
    if php:
        for p in sorted(list(ROOT.glob('*.php')) + list((ROOT / 'includes').glob('*.php')) + list((ROOT / 'api').glob('*.php'))):
            r = subprocess.run([php, '-l', str(p)], capture_output=True, text=True, encoding='utf-8', errors='replace')
            if r.returncode: err(f'{p.relative_to(ROOT)}: PHP の構文エラー\n{(r.stdout + r.stderr).strip()}')
    else: warn('php がないので PHP の構文は見ていない')
    node = shutil.which('node')
    if node:
        files = sorted((ROOT / 'js').glob('*.js')) + [p for p in sorted(PIECES.glob('*.js')) if not only or p.stem in only]
        for p in files:
            r = subprocess.run([node, '--check', str(p)], capture_output=True, text=True, encoding='utf-8', errors='replace')
            if r.returncode: err(f'{p.relative_to(ROOT)}: JS の構文エラー\n{r.stderr.strip()[:600]}')
    else: warn('node がないので JS の構文は見ていない')
    for p in sorted((ROOT / 'data').glob('*.json')):
        try: json.loads(read(p))
        except Exception as e: err(f'{p.relative_to(ROOT)}: JSON として読めない（{e}）')


def main():
    only = set(a for a in sys.argv[1:] if not a.startswith('-'))
    info = check_pieces(only)
    check_retired(info)
    check_syntax(only)
    for n in sorted(info):
        if not (ROOT / 'img' / 'thumb' / f'{n}.jpg').exists() and '--strict' in sys.argv: warn(f'img/thumb/{n}.jpg がまだない（CI が撮る）')
    for w in warns: print('注意:', w)
    shown = errors
    if only:
        # 名前を渡したときは、その作品の指摘だけを出す（ほかは件数だけ）
        pat = re.compile(r'(?<![a-z0-9_-])(' + '|'.join(re.escape(n) for n in only) + r')(?![a-z0-9_-])')
        shown = [e for e in errors if pat.search(e)]
        if len(shown) < len(errors): print(f'（ほかの作品の指摘 {len(errors) - len(shown)} 件は出していない。全部見るには名前なしで実行）')
    if shown:
        print(f'\n{len(shown)} 件の問題:')
        for e in shown: print(' -', e)
        sys.exit(1)
    if only:
        print('OK: ' + ' '.join(sorted(only))); return
    print(f'OK: 作品 {len(info)} 本')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
