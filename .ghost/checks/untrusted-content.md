---
name: untrusted-content
description: 招待状の名前・場所・説明・リンク・プロフィールを、HTMLとしてではなくテキストとして描画している。
severity: high
references:
  - foundation.family
  - pattern.invitation
---

招待状のタグ、本文、kind:0 の名前を画面に出す箇所をすべて確認する。
`innerHTML`、`insertAdjacentHTML`、`outerHTML`、テンプレート文字列でHTMLを組み立てて差し込んでいれば指摘する。
リンクが `https:` 以外のスキームを通していれば指摘する。知らない人の写真を自動で読み込んでいれば指摘する。
