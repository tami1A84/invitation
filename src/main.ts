// 起動と画面の切り替え。画面は hash で開ける（#/ ホーム、#/i/naddr… 招待状）。

import './app.css'
import './desktop.css'
import { decode } from 'nostr-tools/nip19'
import { h, replaceChildren } from './lib/dom'
import { currentPubkey, signOut } from './lib/keys'
import { watchOtherTabs } from './lib/other-tab'
import { deskMode, onDeskChange } from './lib/desk'
import { startShortcuts } from './lib/shortcuts'
import { followKeyboard } from './lib/keyboard'
import { recoverStyles } from './lib/styles'
import { goHome, homeScrollFor, noteRoute } from './lib/nav'
import { fetchOne, forget, load, loadExtras, loadGuests, refreshIfStale, start, state, subscribe, unanswered } from './lib/store'
import { openAccount } from './ui/account'
import { confirmSheet, homeScreenNotice, transition } from './ui/common'
import { openEditor } from './ui/editor'
import { currentFilter, FILTER_TITLE, homeScreen, invitationHref, setFilter, type Filter } from './ui/home'
import { openMenu } from './ui/menu'
import { invitationScreen } from './ui/invitation'
import { openPeople } from './ui/people'
import { followSigner } from './ui/other-signin'
import { signinScreen } from './ui/signin'

const app = document.getElementById('app')!

type Route = { name: 'home' } | { name: 'invitation'; coord: string; relays: string[] }

function route(): Route {
  const hash = location.hash.replace(/^#/, '') || '/'
  const m = /^\/i\/(naddr1[02-9ac-hj-np-z]+)$/.exec(hash)
  if (m) {
    try {
      const d = decode(m[1]!)
      if (d.type === 'naddr') return { name: 'invitation', coord: `${d.data.kind}:${d.data.pubkey}:${d.data.identifier}`, relays: d.data.relays ?? [] }
    } catch {
      /* 壊れたリンクはホームへ */
    }
  }
  return { name: 'home' }
}

let lastRouteKey = ''
let lastRouteName: string | null = null
const fetched = new Map<string, 'loading' | 'done'>()
const guestsLoaded = new Set<string>()

function add() {
  openEditor({ onSaved: (ev) => (location.hash = invitationHref(ev)) })
}

// パソコンでは、左に招待状の一覧、右に開いた招待状を並べる（foundation.desktop）。
// 左は .pane--list の中で、右は文書でスクロールする。サインインの前は、開いた招待状だけなので並べない
const listPane = h('div', { class: 'pane pane--list' })
const readPane = h('div', { class: 'pane pane--read' })
const desk = () => !!state.me && deskMode() !== 'one'

function home(): HTMLElement {
  // 並べているあいだは、一覧の中身だけが替わるので、画面を切り替える動きは付けない
  const change = (update: () => void) => (desk() ? update() : transition(update))
  return homeScreen({
    add,
    account: () => openAccount(onSignOut),
    filter: (anchor) =>
      openMenu(
        anchor,
        (Object.keys(FILTER_TITLE) as Filter[]).map((f, i) => ({
          label: FILTER_TITLE[f],
          checked: f === currentFilter(),
          separated: i === 3,
          onSelect: () => change(() => (setFilter(f), render({ fresh: true }))),
        })),
      ),
  })
}

/** 一枚を開いただけなら、一覧は作り直さない（スクロールの位置と、キーで選んでいる行を残す）。 */
function paintList(moved: boolean) {
  if (!moved || !listPane.firstElementChild) {
    const y = listPane.firstElementChild?.scrollTop ?? 0
    replaceChildren(listPane, home())
    listPane.firstElementChild!.scrollTop = y
  }
  const current = location.hash
  for (const a of listPane.querySelectorAll('.card-link')) {
    if (a.getAttribute('href') === current) a.setAttribute('aria-current', 'true')
    else a.removeAttribute('aria-current')
  }
}

function render(opts: { fresh?: boolean } = {}) {
  // サインインの前に見せるのは、リンクで開いた招待状だけ（オーナーの決定、2026-12-22）
  if (!state.me && route().name !== 'invitation') {
    delete document.documentElement.dataset.stationery
    return void signinScreen(begin)
  }
  if (document.querySelector('dialog[open]')) return void (pendingRender = true)
  const r = route()
  const routeKey = location.hash || '#/'
  const moved = routeKey !== lastRouteKey
  const fresh = opts.fresh || moved
  const y = window.scrollY
  const prevName = lastRouteName
  if (fresh) noteRoute(prevName, r.name, y, lastRouteKey === '')
  lastRouteKey = routeKey
  lastRouteName = r.name
  document.body.dataset.screen = r.name

  let screen: HTMLElement
  if (r.name === 'invitation') {
    const ev = state.events.get(r.coord) ?? null
    if (!fetched.has(r.coord)) {
      fetched.set(r.coord, 'loading')
      void fetchOne(r.coord, r.relays).finally(() => {
        fetched.set(r.coord, 'done')
        render()
      })
    }
    if (ev && !guestsLoaded.has(ev.coord)) {
      guestsLoaded.add(ev.coord)
      void loadGuests(ev)
      void loadExtras(ev)
    }
    screen = invitationScreen(ev, {
      backHref: '#/',
      onBack: goHome,
      missing: !ev && fetched.get(r.coord) === 'done',
      onEdit: (prev) => openEditor({ prev, onSaved: () => render() }),
      onInvite: (prev) => openPeople(prev, () => render()),
      // 答えるときにサインイン。終わったら同じ招待状に戻る（答えは、もう一度押したときに送る）
      onSignIn: state.me ? undefined : () => signinScreen(begin),
    })
  } else if (desk()) screen = h('p', { class: 'pane-empty' }, '招待状が選択されていません')
  else screen = home()

  if (desk()) {
    document.documentElement.dataset.desk = 'two'
    if (listPane.parentNode !== app) {
      replaceChildren(listPane)
      replaceChildren(app, listPane, readPane)
    }
    paintList(moved && !opts.fresh)
    replaceChildren(readPane, screen)
  } else {
    delete document.documentElement.dataset.desk
    replaceChildren(app, screen, r.name === 'home' ? homeScreenNotice() : null)
  }
  // 引っぱって跳ねたときに見える地も、開いた招待状の便箋の色にする
  const st = screen.getAttribute('data-stationery')
  // 並べているあいだは、左の一覧の色まで替わらないように、右だけ
  if (st && !desk()) document.documentElement.dataset.stationery = st
  else delete document.documentElement.dataset.stationery
  // ホームに戻ったときは、離れたときの位置に（一覧の上に跳ばない）
  if (fresh) window.scrollTo(0, r.name === 'home' ? homeScrollFor(prevName) : 0)
  else window.scrollTo(0, y)

  // 答えていない招待状の数をアプリのバッジに
  const n = unanswered().length
  const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> }
  void (n ? nav.setAppBadge?.(n) : nav.clearAppBadge?.())?.catch(() => {})
}

let pendingRender = false
document.addEventListener(
  'close',
  () => {
    if (!pendingRender) return
    pendingRender = false
    requestAnimationFrame(() => render())
  },
  true,
)

async function onSignOut() {
  if (!(await confirmSheet(null, 'サインアウト'))) return
  const me = state.me
  signOut()
  if (me) forget(me)
  fetched.clear()
  guestsLoaded.clear()
  location.hash = '#/'
  delete document.documentElement.dataset.stationery
  delete document.documentElement.dataset.desk
  signinScreen(begin)
}

function begin(pubkey: string) {
  fetched.clear()
  guestsLoaded.clear()
  start(pubkey)
  lastRouteKey = ''
  render({ fresh: true })
  void load()
}

// ホームと招待状のあいだは、View Transitions で招待状がそのまま広がるように見せる
// Safari のスワイプで戻ったときは、Safari が動きを付けるので、こちらの動きは重ねない
let uaTransition = false
window.addEventListener('popstate', (e) => {
  uaTransition = !!(e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition
})
window.addEventListener('hashchange', () => {
  const skip = uaTransition
  uaTransition = false
  if (skip || desk()) render()
  else transition(() => render())
})

subscribe(() => render())

const wake = () => {
  if (document.visibilityState === 'visible') refreshIfStale()
}
document.addEventListener('visibilitychange', wake)
window.addEventListener('pageshow', wake)

// CSS が当たっていなければ取り直す（デプロイの直後に取得が失敗し、素の画面のまま残ったことがある。2026-12-24）
if (import.meta.env.PROD) {
  if (document.readyState === 'complete') recoverStyles()
  else window.addEventListener('load', () => recoverStyles(), { once: true })
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  void navigator.serviceWorker.register('/sw.js')
}

followKeyboard()
followSigner()
watchOtherTabs(currentPubkey)

onDeskChange(() => state.me && render())
// 並べて見ているあいだに別の招待状を開いたら、置き換える（一枚ずつ履歴に残すと、戻るのに何度も押すことになるため）
listPane.addEventListener('click', (e) => {
  const href = (e.target as Element).closest('.card-link')?.getAttribute('href')
  if (!href || lastRouteName !== 'invitation' || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return
  e.preventDefault()
  location.replace(href)
})
startShortcuts({
  list: () => {
    const area = desk() ? listPane : app
    return area.querySelector('.card-link') ? { area, rows: '.card-link' } : null
  },
  opens: desk,
  back: () => app.querySelector<HTMLElement>('.invitation .topbar > a'),
  create: () => app.querySelector<HTMLElement>('.fab-add'),
})

const me = currentPubkey()
if (me) begin(me)
else if (route().name === 'invitation') render({ fresh: true })
else {
  replaceChildren(app, h('div'))
  signinScreen(begin)
}
