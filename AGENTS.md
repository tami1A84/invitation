# AGENTS.md

「招待状」は、集まりに招待状を出し、出欠を集める、iPhone の Safari（ホーム画面 Web アプリ）向けの Web アプリです。
中身は Nostr の予定と出欠（NIP-52）なので、招待状と答えは「カレンダー」にもそのまま並びます。
@twig の家族のアプリです（https://github.com/tami1A84/-twig）。

## デザインとブランド

UI、コピー、鍵・署名・公開する書き込みを作る前に、必ず ghost のガイドを読んでください。

```sh
npx @design-intelligence/ghost gather "<これからやること>"
npx @design-intelligence/ghost pull <当てはまるID…>
```

- トークンの出どころは `.ghost/materials/tokens.css` だけです。色・角丸・余白・時間を直接書かないでください。
- アプリアイコンの元の絵は `.ghost/materials/app-icon-source.jpg` です。描き直さないでください。ホーム画面のアイコンは白い地を残さず、`.ghost/materials/app-icon-square.jpg`・`app-icon-maskable.jpg` から `python3 scripts/build-icons.py` で書き出します。
- 変更したら `npx @design-intelligence/ghost validate` と
  `npx @design-intelligence/ghost review --base "$(git merge-base origin/main HEAD)"` を実行してください。
- 説明文は置きません。エラーと、書く画面の「招待状は公開されます。」、招待する画面の「招待した人は、招待状と一緒に公開されます。」、削除の依頼の確認のときだけ1文出します。
- 署名して公開するのは、招待状の「作成」「完了」、招待するの「完了」、出欠の3つ、「削除を依頼」の確認からだけです。自動で公開しません。
- `src/lib/nip52.ts` は「カレンダー」と同じ中身です。招待状らしさ（便箋のラベル、招待する人）は `src/lib/invite.ts` に書いてください。
- @twig の家族で共通にする部品と決まり（鍵とパスキー、人の表し方、時刻、言葉、コピー、リレー、シート、アイコン、トークン）は `.ghost/foundation.family.md`（家族のアプリと同じ文）にあります。
  共通部品のコピー（`src/lib/keys.ts`・`src/lib/signer.ts`・`src/lib/dom.ts`・`src/lib/keyboard.ts`・`src/ui/signin.ts`・`src/ui/other-signin.ts`・`src/ui/common.ts` など）を直すときは、同じ部品を持つアプリのコピーも同じに直してください。
- ガイドに書かれていない、鍵・署名・公開する書き込みの種類と公開先・新しい画面・ほかのアプリへのリンクに関わる判断は、実装する前に人間に確認してください。
- パソコン（マウスとキーボード）での画面は `.ghost/foundation.desktop.md`。9つのアプリで同じ決まり（前半）と、このアプリの分け方（最後の節）がある。左に招待状の一覧、右に開いた招待状を並べる（`src/main.ts` の `paintList`）、キーは `src/lib/shortcuts.ts`。スタイルは `src/desktop.css` だけに書き、ぜんぶを `(hover: hover) and (pointer: fine)` の中に入れる。iPhone の画面は変えない（オーナーの依頼、2026-12-26）。
