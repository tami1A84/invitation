// 招待するシート（pattern.people）。リンクを共有するか、これまで招いた人・フォローしている人から選ぶ（Nostr ID・アドレスでも）。
// 選んだ人は招待状の参加者（p タグ）になり、その人のカレンダーにも出席依頼として届く。

import { button, h } from '../lib/dom'
import type { CalEvent } from '../lib/nip52'
import { setInvitees, shareUrl, StaleError } from '../lib/store'
import { copyNear, isUserCancel, openSheet } from './common'
import { inviteePicker } from './invitees'

export async function shareInvitation(ev: CalEvent, anchor?: HTMLElement) {
  const url = shareUrl(ev)
  try {
    if (navigator.share) await navigator.share({ title: ev.title, url })
    else if (anchor) await copyNear(anchor, url)
  } catch {
    /* 共有シートを閉じたときは何もしない */
  }
}

export function openPeople(ev: CalEvent, onSaved: (ev: CalEvent) => void) {
  const initial = ev.participants.map((p) => p.pubkey).filter((p) => p !== ev.pubkey)
  const cancel = button({ class: 'text-button' }, 'キャンセル')
  const save = button({ class: 'text-button strong', disabled: true }, '完了')
  const head = h('div', { class: 'sheet-head editor-head' }, cancel, h('span', { class: 'title' }, '招待する'), save)
  const s = openSheet({ head, label: '招待する', class: 'people-sheet' })
  cancel.addEventListener('click', () => s.close())

  const changed = () => picker.people.length !== initial.length || picker.people.some((p) => !initial.includes(p))
  const picker = inviteePicker(initial, () => (save.disabled = !changed()))
  const share = button({ class: 'primary' }, 'リンクを共有')
  share.addEventListener('click', () => void shareInvitation(ev, share))
  const error = h('p', { class: 'sheet-error', role: 'alert' })

  save.addEventListener('click', async () => {
    error.textContent = ''
    save.disabled = true
    try {
      const saved = await setInvitees(ev, [...picker.people])
      s.close()
      onSaved(saved)
    } catch (e) {
      if (e instanceof StaleError) error.textContent = 'ほかの場所で変更されています。開き直してください。'
      else if (!isUserCancel(e)) error.textContent = '送れませんでした。もう一度お試しください。'
      save.disabled = !changed()
    }
  })

  s.body.append(share, error, h('div', { class: 'group picker-group' }, picker.el), h('p', { class: 'footnote' }, '招待した人は、招待状と一緒に公開されます。'))
}
