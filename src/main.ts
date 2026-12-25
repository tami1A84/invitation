// 起動と画面の切り替え。画面は hash で開ける（#/ ホーム、#/i/naddr… 招待状）。

import './app.css'
import { decode } from 'nostr-tools/nip19'
import { h, replaceChildren } from './lib/dom'
import { currentPubkey, signOut } from './lib/keys'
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

function render(opts: { fresh?: boolean } = {}) {
  // サインインの前に見せるのは、リンクで開いた招待状だけ（オーナーの決定、2026-12-22）
  if (!state.me && route().name !== 'invitation') {
    delete document.documentElement.dataset.stationery
    return void signinScreen(begin)
  }
  if (document.querySelector('dialog[open]')) return void (pendingRender = true)
  const r = route()
  const routeKey = location.hash || '#/'
  const fresh = opts.fresh || routeKey !== lastRouteKey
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
  } else {
    screen = homeScreen({
      add,
      account: () => openAccount(onSignOut),
      filter: (anchor) =>
        openMenu(
          anchor,
          (Object.keys(FILTER_TITLE) as Filter[]).map((f, i) => ({
            label: FILTER_TITLE[f],
            checked: f === currentFilter(),
            separated: i === 3,
            onSelect: () => transition(() => (setFilter(f), render({ fresh: true }))),
          })),
        ),
    })
  }

  replaceChildren(app, screen, r.name === 'home' ? homeScreenNotice() : null)
  // 引っぱって跳ねたときに見える地も、開いた招待状の便箋の色にする
  const st = screen.getAttribute('data-stationery')
  if (st) document.documentElement.dataset.stationery = st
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
  if (skip) render()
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

const me = currentPubkey()
if (me) begin(me)
else if (route().name === 'invitation') render({ fresh: true })
else {
  replaceChildren(app, h('div'))
  signinScreen(begin)
}
