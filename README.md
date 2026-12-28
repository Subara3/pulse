# PULSE

数式と規則で動く絵を、眺めて触る作品集。毎日、新作を 1 本足し、今ある作品を 1 本磨いている。

- 本番: https://pulse.subara3.com/
- 作品: `pieces/{name}.js`（絵と動き）と `pieces/{name}.json`（題名と説明）。12 コレクション
- 技術: PHP + 素の JavaScript + WebGL2。外部ライブラリなし

## 基準は CLAUDE.md

運用の手順・作品の決めごと・分類は [CLAUDE.md](CLAUDE.md) に、作品のコードの書き方は [docs/piece-api.md](docs/piece-api.md) にある。
このファイルには手順を書かない（基準は 1 か所だけにしている）。

## 手元で動かす

```bash
php -S 127.0.0.1:8931 router.php      # http://127.0.0.1:8931/
npm ci && npx playwright install chromium   # 撮影に使う（初回だけ）
node scripts/shoot.js waves           # 作品を開いて撮る → shots/waves.jpg
```

## push する前に

```bash
python3 scripts/check.py
```
