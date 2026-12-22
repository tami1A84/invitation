---
name: interop
description: 招待状は「カレンダー」と同じ NIP-52 の形のままで、便箋のラベルのほかに独自の形を足していない。
severity: medium
references:
  - flow.publish
---

`src/lib/nip52.ts` を「カレンダー」のものから変えていないか、招待状に `L`・`l`（`xyz.atwig.invitation`）・`p`・`r` のほかの独自のタグや kind を足していないかを確かめる。
足していれば、「カレンダー」で同じ予定として読めるかを人間に確認するよう指摘する。
