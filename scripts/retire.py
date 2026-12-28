#!/usr/bin/env python3
"""作品を廃止する。後始末（転送・記録・ファイルの削除）をまとめてやる。

    python3 scripts/retire.py {やめる作品} {引き継ぐ作品} "{理由}"

やること: data/merged.json に記録 / .htaccess に 301 / pieces/{old}.js・.json と絵を削除 /
          やめる作品へ向いていた古い転送を、引き継ぐ作品へ付け替える
"""
import io
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    if len(sys.argv) != 4: print(__doc__); sys.exit(2)
    old, new, why = sys.argv[1:]
    pj = ROOT / 'pieces' / f'{old}.json'
    if not pj.exists(): sys.exit(f'pieces/{old}.json がない')
    if not (ROOT / 'pieces' / f'{new}.json').exists(): sys.exit(f'引き継ぐ作品 pieces/{new}.json がない')
    d = json.loads(io.open(pj, encoding='utf-8').read())
    lead = d['desc'].split('。')[0]
    mp = ROOT / 'data' / 'merged.json'
    merged = json.loads(io.open(mp, encoding='utf-8').read())
    for k, v in merged.items():
        if v.get('to') == old: v['to'] = new
    merged[old] = {'to': new, 'why': why, 'concept': f'{d["title"]} — {lead}'}
    io.open(mp, 'w', encoding='utf-8', newline='\n').write(json.dumps(dict(sorted(merged.items())), ensure_ascii=False, indent=2) + '\n')
    hp = ROOT / '.htaccess'
    ht = io.open(hp, encoding='utf-8').read()
    ht = re.sub(rf'^(Redirect 301 /[a-z0-9_-]+\.php) /{re.escape(old)}\.php\s*$', rf'\1 /{new}.php', ht, flags=re.M)
    mark = '# ---- 廃止した作品（scripts/retire.py が足す） ----\n'
    if mark not in ht:
        ht = ht.replace('# Default charset', mark + '# ---- ここまで ----\n\n# Default charset', 1)
    ht = ht.replace(mark, mark + f'# {why}\nRedirect 301 /{old}.php /{new}.php\n', 1)
    io.open(hp, 'w', encoding='utf-8', newline='\n').write(ht)
    for p in [ROOT / 'pieces' / f'{old}.js', pj, ROOT / 'img' / 'thumb' / f'{old}.jpg', ROOT / 'img' / 'ogp' / f'{old}.jpg']:
        if p.exists(): p.unlink()
    sp = ROOT / 'img' / 'stills.json'
    if sp.exists():
        st = json.loads(io.open(sp, encoding='utf-8').read()); st.pop(old, None)
        io.open(sp, 'w', encoding='utf-8', newline='\n').write(json.dumps(st, indent=0, sort_keys=True) + '\n')
    print(f'{old} を廃止して {new} へ送るようにした。python3 scripts/check.py を通すこと')


if __name__ == '__main__':
    main()
