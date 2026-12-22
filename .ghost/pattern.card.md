---
for: ホームに並ぶ招待状の面。便箋の色、日時、名前、場所、主催、封蝋の印、答えの印。
materials:
  - src/ui/card.ts
  - .ghost/materials/app-icon-source.jpg
---

## Rules

- 面は便箋の `--st-grad`、角丸は `--radius-card`、影は `--card-shadow`。紺の便箋だけ細い縁（`--card-edge`）。
- 上から：日時（「2026年12月24日(木)」と「19:00〜21:00」、`foundation.time`）、名前（`--text-card-title`）、場所、いちばん下に主催の名前（他人の招待状だけ）と印。
- 右上に封蝋の印（名前の最初の1文字、`aria-hidden`）。
- 面ぜんたいがリンク。押したときだけ少し縮み、開くときは View Transitions で開いた招待状の名前へ広がる。
- 名前・場所・主催の名前はテキストとして描く（`innerHTML` を使わない）。

## Never

- 便箋の面に写真やプロフィールの画像を敷かない。代わりに、便箋の色だけ。
