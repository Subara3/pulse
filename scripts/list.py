#!/usr/bin/env python3
"""いまある作品と、廃止した作品を 1 行ずつ出す。被りを確かめるときに使う。

    python3 scripts/list.py              全部（コレクションごと）
    python3 scripts/list.py flow light   そのコレクションだけ
    python3 scripts/list.py --full flow  説明文を全部出す
    python3 scripts/list.py --count      コレクションごとの本数と、直近 7 本
    python3 scripts/list.py --retired    廃止した作品（同じ題材で作り直さない）
    python3 scripts/list.py --retired 波  廃止した作品を言葉でさがす
"""
import io
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GROUPS = {'chaos': '予測できないもの', 'grow': '育つもの', 'flow': '流れるもの', 'swarm': '群れるもの', 'lattice': '格子のもの',
          'number': '数えるもの', 'curve': '描くもの', 'fractal': '繰り返すもの', 'light': '光るもの', 'force': '引き合うもの',
          'tile': '敷き詰めるもの', 'mind': '探すもの'}


def load():
    out = {}
    for p in sorted((ROOT / 'pieces').glob('*.json')):
        d = json.loads(io.open(p, encoding='utf-8').read()); d['name'] = p.stem; out[p.stem] = d
    return out


def lead(s):
    i = s.find('。')
    return s if i < 0 else s[:i + 1]


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    args = sys.argv[1:]
    flags = {a for a in args if a.startswith('--')}
    words = [a for a in args if not a.startswith('--')]
    if '--retired' in flags:
        m = json.loads(io.open(ROOT / 'data' / 'merged.json', encoding='utf-8').read())
        rows = [f'{k} → {v["to"]} | {v.get("concept", "")} | {v.get("why", "")}' for k, v in sorted(m.items())]
        rows = [r for r in rows if all(w in r for w in words)]
        print('\n'.join(rows)); print(f'（{len(rows)} 件）'); return
    works = load()
    if '--count' in flags:
        for g, ja in GROUPS.items():
            print(f'{g:8} {ja}: {sum(1 for d in works.values() if d["group"] == g)} 本')
        print('直近 7 本: ' + ', '.join(f'{d["name"]}({d["group"]} {d["added"]})' for d in sorted(works.values(), key=lambda d: d['added'], reverse=True)[:7]))
        return
    for g, ja in GROUPS.items():
        if words and g not in words: continue
        rows = sorted((d for d in works.values() if d['group'] == g), key=lambda d: d['added'])
        print(f'## {g} {ja}（{len(rows)} 本）')
        for d in rows:
            print(f'{d["name"]} | {d["title"]} | {d["ja"]} | {d["desc"] if "--full" in flags else lead(d["desc"])}')


if __name__ == '__main__':
    main()
