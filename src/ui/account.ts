// 設定のシート：自分の Nostr ID、鍵の操作（foundation.family の「鍵の操作を置く画面」）。

import { button, h } from '../lib/dom'
import { npub, shortNpub } from '../lib/format'
import { icon } from '../lib/icons'
import { backupCurrent } from '../lib/keys'
import { state } from '../lib/store'
import { avatar, copyNear, errorSheet, nameOf, openSheet } from './common'

export function openAccount(onSignOut: () => void) {
  const me = state.me
  if (!me) return
  const s = openSheet({ title: '設定' })
  const id = npub(me)
  const idRow = button(
    { class: 'copy-row', 'aria-label': 'Nostr IDをコピー' },
    avatar(me),
    h('span', { class: 'me' }, h('span', { class: 'me-name' }, nameOf(me)), h('span', { class: 'mono' }, shortNpub(me))),
    icon('copy'),
  )
  idRow.addEventListener('click', () => void copyNear(idRow, id))

  const backup = button({ class: 'secondary' }, 'バックアップを保存')
  backup.addEventListener('click', async () => {
    const info = backupCurrent()
    if (!info) return errorSheet('保存できませんでした。もう一度お試しください。')
    const name = `invitation-backup-${shortNpub(info.pubkey).replace('…', '-')}.json`
    const blob = new Blob([JSON.stringify(info, null, 2)], { type: 'application/json' })
    const file = new File([blob], name, { type: 'application/json' })
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] })
      else {
        const url = URL.createObjectURL(blob)
        h('a', { href: url, download: name }).click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
    } catch (e) {
      if ((e as { name?: string })?.name !== 'AbortError') errorSheet('保存できませんでした。もう一度お試しください。')
    }
  })

  s.body.append(
    h('div', { class: 'group' }, idRow),
    backup,
    button({ class: 'secondary', onclick: () => (s.close(), onSignOut()) }, 'サインアウト'),
  )
}
