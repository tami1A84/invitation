---
for: 文字の大きさ、太さ、書体、数字の見せ方。
materials:
  - .ghost/materials/tokens.css
---

## Usage

基準は Dynamic Type（`font: -apple-system-body`）。招待状の名前だけ明朝（`--font-letter`：Safari では New York とヒラギノ明朝）にして、手紙らしさを名前に置く。

## Rules

- 文字はすべて `--text-*` のトークンで指定する。`px` で文字の大きさを書かない。
- 招待状の名前は、ホームで `--text-card-title`、開いた招待状と書く画面で `--text-poster-title`。`text-wrap: balance`。
- 日時は `--text-card-when`、`font-variant-numeric: tabular-nums`。
- ホームの見出し（「これから」）は `--text-large`。
- 入力欄の文字は16px以上（Safari に拡大させない）。

## Never

- 明朝を名前のほかに使わない。代わりに `--font-ui`。
- 名前を大文字にしたり字間を広げたりしない。
