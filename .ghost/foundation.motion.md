---
for: 画面の切り替え、シート、書く画面、スクロール、押したときの動き。
materials:
  - .ghost/materials/tokens.css
---

## Usage

動きは場所を伝えるためだけ。ホームの招待状を押すと、その招待状が開いた招待状の名前へ広がる（View Transitions、Safari 18）。

## Rules

- 時間は `--dur-fast`・`--dur-normal`、イージングは `--ease` だけ。
- View Transitions は `document.startViewTransition` があるときだけ。名前は座標から作る（`transitionName()`）。
- 書く画面は動きを付けずに開き、便箋を選ぶと地がすぐその色になる（Safari で地のグラデーションと出てくる動きが重なって崩れたため、2026-12-22）。
- 開いた招待状を上へ送ると、名前が静かに薄れる（スクロール連動アニメーション、Safari 26、`@supports` で囲む）。
- 押したときだけ少し縮む（`--press-scale`）。
- 動きを減らす設定では、View Transitions もスクロール連動も使わない。

## Never

- 招待状や封蝋の印を揺らす・弾ませる・回す・紙吹雪を飛ばすアニメーションをしない。
- 読み込み中にスケルトンのきらめきを出さない。
