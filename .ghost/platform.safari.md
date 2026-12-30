---
for: HTMLのhead、マニフェスト、アプリアイコン、ビューポート、スクロール、入力欄、ストレージ、オフライン、バッジ、共有、.ics、View Transitions、配信の設定。
materials:
  - .ghost/materials/app-icon-source.jpg
  - .ghost/materials/app-icon-square.jpg
  - .ghost/materials/app-icon-maskable.jpg
  - index.html
  - public/manifest.webmanifest
  - public/sw.js
  - vercel.json
  - scripts/build-icons.py
---

## Usage

前提は **iOS 18以降の Safari で、ホーム画面に追加した Web アプリ**。タブで開いても動くが、基準はホーム画面から起動した状態。
ネイティブらしさは、OS の仕組みにそのまま乗ることで作る：文書のスクロール、システムの書体と `ui-serif`、日付と時刻の入力欄の OS のホイール、
`<dialog>` と popover、View Transitions、スクロール連動アニメーション（Safari 26）、すりガラス、共有シート、アプリのバッジ、.ics の「カレンダーに追加」。

## Rules

### head とマニフェスト

- ビューポートは `width=device-width, initial-scale=1, viewport-fit=cover`。拡大を禁止しない（Obligation）。
- `theme-color` はライトとダークで2つ（値は `--bg`）。`color-scheme` は `light dark`。`format-detection` で電話番号の自動リンクを止める。
- ステータスバーは `black-translucent`（紺の地と便箋の上に重ねる）。上部のバーはセーフエリアを足す。
- `manifest.webmanifest`：`"display": "standalone"`、`"lang": "ja"`、`"name"`・`"short_name"` は「招待状」、`id` と `start_url` は `/#/`。

### アプリアイコン

- 元の絵は `.ghost/materials/app-icon-source.jpg`（1024×1024、粘土の封筒と封蝋。オーナーから受け取った絵、2026-12-22）。描き直さず、色も変えない。アプリの中の画面で見せる絵（`art-*`）は、元の絵を縮めるだけ。
- ホーム画面とタブのアイコンは、白い地を残さず、粘土の色を端まで（オーナーの依頼、2026-12-23）。元の絵の粘土の地を端まで延ばした
  `.ghost/materials/app-icon-square.jpg` と、引きにして被写体を安全な円に収めた `app-icon-maskable.jpg` から書き出す。被写体は描き直さない。
- `scripts/build-icons.py` で書き出す：`apple-touch-icon` 180px、32px、192px・512px（`any`）、512px の maskable。
- 角丸は付けない（OSが付ける）。地は透過にしない。

### 画面とスクロール

- 高さは `100dvh` と `env(safe-area-inset-*)`。`100vh` は使わない。
- スクロールするのは文書（`body`）。書く画面は全画面の `<dialog>` で、その中がスクロールする。
- 書く画面の高さは `100lvh`。ホーム画面アプリでは `100%` が画面の下まで届かず、紺の帯が残った（2026-12-24）。
  開いている間は `html` の地も便箋の終わりの色（`--st-end`）にして、跳ねたときに下から紺がのぞかないようにする。
- シートとガラスの面の列は `minmax(0, 1fr)`。iPhone の日時の欄は中身の幅より縮まないので `min-width: 0`。どれかが広くても、画面より広げない（横にずれた、2026-12-24）。
- 写真を選ぶ `input[type=file]` は `.visually-hidden` で隠し、ボタンから開く。Safari の「ファイルを選択」を見せない。
- シートは開いたとき、シートそのものにフォーカスを置く。最初のボタンにフォーカスの輪を付けない（キーボードの Tab では付く）。
- 押せる要素は `-webkit-tap-highlight-color: transparent` と `touch-action: manipulation`。
- 日付と時刻は `<input type="datetime-local">`（終日の招待状を直すときだけ `date`）。自前のピッカーを作らない。
- 書く画面の名前は `field-sizing: content` で伸ばす。使えない Safari では入力ごとに高さを合わせる。
- 書く画面（全画面の `<dialog>`）は高さを `visualViewport` に合わせない。キーボードが出ても便箋の地が下まで続き、下の余白に `--kb` を足す（高さを合わせると、iPhone でキーボードの上に紺の帯が出たため、2026-12-24）。
- 押せるもの（ボタン、招待状の面）は、長押しで文字を選ばせず、リンクのプレビューも出さない（`user-select: none`、`-webkit-touch-callout: none`）。
- 引っぱって跳ねたときに見える地は、開いた招待状なら便箋の色（`html[data-stationery]`）。
- 画面の外の招待状に `content-visibility` を付けない（影が四角く切れたため）。
- シートとキーボードは共通部品 `src/lib/keyboard.ts`（`foundation.family`）。
- 新しい CSS の機能（スクロール連動、`backdrop-filter`）は `@supports` で囲み、使えない Safari でも中身は同じに見せる。
- ぼかし（`backdrop-filter`）は、地の色が変わらない画面の、浮いて押せるものだけ。書く画面とガラスの面には使わない（便箋を変えたときに古い色が残るため）。

### 共有とカレンダー

- 「共有」は `navigator.share()`（招待状のリンク、`#/i/naddr…`、主催者の書き込み用リレーを2つまで添える）。使えないときは、その場でコピー。
- 「カレンダーに追加」は、その招待状だけの .ics を端末の中で作って開く（`download` を付けない）。UID は「カレンダー」と同じ作り（座標から）なので、二重にならない。
- 答えていない、これからの招待状の数を `navigator.setAppBadge()` で出す（使えるときだけ）。

### データ

- 端末の保存は、表示を速くするためだけ（`localStorage`、鍵ごと。自分のプロフィールも覚えて、アイコンをすぐ出す）。書き込みの元にしない。サインアウトで消す。
- リレーから読むのは、前に読んだところより新しい分だけ（共通部品 `src/lib/since.ts`。写真・カレンダーと同じ）。リレーと読むものの組ごとに「どこまで読んだか」を、招待状と一緒に端末に残し、2日分は重ねる。
  初めて読むリレーと、自分のものは1週間に一度、ほかの人のもの（招待とその削除）は1日に一度、まるごと読む。リレーが最後まで返事をしたときだけ進める（オーナーの依頼、2026-12-30）。
- Service Worker がキャッシュするのは骨組みと、自分と連絡先の人のアイコンだけ（共通部品 `pictures`）。リレーとの通信は入れない。
  HTML はネットワークを先に、取れた HTML（200）だけを残す。JS・CSS は取れたものだけを残し、取れなければ HTTP キャッシュを通らずに1回だけ取り直す。
  `/assets/` に `immutable` を付けない（デプロイの直後の失敗が端末に1年残りうる）。`/` と `/sw.js` は `no-cache`。骨組みを変えたら `CACHE` の番号を上げる。
- 起動したときに CSS が当たっていなければ（`:root` の `--bg` が空）、同じ CSS をクエリ付きで取り直し、だめなら1回だけ Service Worker と保存を消して読み直す（2026-12-24）。

### 配信

- 置き場所は `invitation.atwig.xyz`（Vercel、@twig の `foundation.newapps`）。サーバーの関数は置かない。
- CSP は `script-src 'self'`、`connect-src 'self' wss: https:`（確認済みアドレスの `/.well-known/nostr.json` を読むため）、`img-src 'self' data: blob: https:`（`blob:` は選んだ写真を描き直して見せるため）。外から読む画像は、自分とフォローしている人のプロフィールの写真と、開いた招待状の背景の写真だけ（`foundation.family`、`no-referrer`）。フォントと計測のスクリプトは読み込まない。

## Never

- `user-scalable=no` や `maximum-scale` を使わない。
- `alert`・`confirm`・`prompt` を使わない。代わりにシート。
- 外のサイトのフォント、計測のスクリプトを読み込まない。画像はプロフィールの写真だけ（自分とフォローしている人）。
