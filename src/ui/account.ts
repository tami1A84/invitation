// 設定のシート：自分の Nostr ID、鍵の操作（foundation.family の「鍵の操作を置く画面」）。

import { button, h, saveFile } from '../lib/dom'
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
  backup.addEventListener('click', () => {
    const info = backupCurrent()
    if (!info) return errorSheet('保存できませんでした。もう一度お試しください。')
    const name = `invitation-backup-${shortNpub(info.pubkey).replace('…', '-')}.json`
    const blob = new Blob([JSON.stringify(info, null, 2)], { type: 'application/json' })
    const file = new File([blob], name, { type: 'application/json' })
    try {
      saveFile(file)
    } catch {
      errorSheet('保存できませんでした。もう一度お試しください。')
    }
  })

  s.body.append(
    h('div', { class: 'group' }, idRow),
    // 隠した入り口から入っているときは、この端末に鍵がない
    ...(backupCurrent() ? [backup] : []),
    button({ class: 'secondary', onclick: () => (s.close(), onSignOut()) }, 'サインアウト'),
  )
}
