---
name: honest-publish
description: 署名して公開するのは人が押したときだけで、届いたかどうかを正直に伝えている。
severity: high
references:
  - flow.publish
  - foundation.voice
---

`sign(` と `publish(` を呼ぶ箇所が、作成・完了・招待する・出欠・削除のボタンの処理の中だけにあるかを確かめる。
どこにも届かなかったのに成功として画面に反映していれば指摘する。書く画面に「招待状は公開されます。」、招待する画面に「招待した人は、招待状と一緒に公開されます。」がなければ指摘する。
