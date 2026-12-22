// 招待するシート（pattern.people）。リンクを共有するか、フォローしている人から選ぶ。
// 選んだ人は招待状の参加者（p タグ）になり、その人のカレンダーにも出席依頼として届く。

import { decode } from 'nostr-tools/nip19'
import { button, h, replaceChildren } from '../lib/dom'
import { npub } from '../lib/format'
import type { CalEvent } from '../lib/nip52'
import { loadNames, setInvitees, shareUrl, StaleError, state, subscribe } from '../lib/store'
import { avatar, copyNear, isUserCancel, nameOf, openSheet } from './common'

export async function shareInvitation(ev: CalEvent, anchor?: HTMLElement) {
  const url = shareUrl(ev)
  try {
    if (navigator.share) await navigator.share({ title: ev.title, url })
    else if (anchor) await copyNear(anchor, url)
  } catch {
    /* 共有シートを閉じたときは何もしない */
  }
}

function pubkeyFrom(v: string): string | null {
  const s = v.trim().replace(/^nostr:/, '')
  if (!s.startsWith('npub1') && !s.startsWith('nprofile1')) return null
  try {
    const d = decode(s)
    if (d.type === 'npub') return d.data
    if (d.type === 'nprofile') return d.data.pubkey
  } catch {
    /* 形が違う */
  }
  return null
}

export function openPeople(ev: CalEvent, onSaved: (ev: CalEvent) => void) {
  const me = state.me
  const chosen = new Set(ev.participants.map((p) => p.pubkey).filter((p) => p !== ev.pubkey))
  const initial = new Set(chosen)
  const candidates = [...new Set([...chosen, ...state.follows])].filter((p) => p !== me)
  void loadNames(candidates.slice(0, 400))

  const cancel = button({ class: 'text-button' }, 'キャンセル')
  const save = button({ class: 'text-button strong', disabled: true }, '完了')
  const head = h('div', { class: 'sheet-head editor-head' }, cancel, h('span', { class: 'title' }, '招待する'), save)
  const s = openSheet({ head, label: '招待する', class: 'people-sheet' })
  cancel.addEventListener('click', () => s.close())

  const share = button({ class: 'primary' }, 'リンクを共有')
  share.addEventListener('click', () => void shareInvitation(ev, share))
  const search = h('input', {
    class: 'field',
    type: 'search',
    placeholder: '名前かNostr IDで探す',
    'aria-label': '探す',
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    enterkeyhint: 'search',
  }) as HTMLInputElement
  const list = h('ul', { class: 'group people-list' })
  const error = h('p', { class: 'sheet-error', role: 'alert' })

  const changed = () => chosen.size !== initial.size || [...chosen].some((p) => !initial.has(p))
  const row = (pk: string) => {
    const box = h('input', { type: 'checkbox', class: 'pick', 'aria-label': nameOf(pk) }) as HTMLInputElement
    box.checked = chosen.has(pk)
    box.addEventListener('change', () => {
      if (box.checked) chosen.add(pk)
      else chosen.delete(pk)
      save.disabled = !changed()
    })
    return h('li', {}, h('label', { class: 'person-row' }, avatar(pk), h('span', { class: 'person-name' }, nameOf(pk)), box))
  }
  const paint = () => {
    const q = search.value.trim().toLowerCase()
    const typed = pubkeyFrom(search.value)
    let shown = typed ? [typed] : candidates.filter((pk) => !q || nameOf(pk).toLowerCase().includes(q) || npub(pk).startsWith(q))
    // 選んだ人を先に
    shown = [...shown.filter((p) => chosen.has(p)), ...shown.filter((p) => !chosen.has(p))].slice(0, 200)
    replaceChildren(list, shown.filter((p) => p !== me).map(row))
    list.hidden = !shown.length
  }
  search.addEventListener('input', paint)
  const off = subscribe(() => {
    if (document.activeElement !== search) paint()
  })
  void s.closed.then(() => off())

  save.addEventListener('click', async () => {
    error.textContent = ''
    save.disabled = true
    try {
      const saved = await setInvitees(ev, [...chosen])
      s.close()
      onSaved(saved)
    } catch (e) {
      if (e instanceof StaleError) error.textContent = 'ほかの場所で変更されています。開き直してください。'
      else if (!isUserCancel(e)) error.textContent = '送れませんでした。もう一度お試しください。'
      save.disabled = !changed()
    }
  })

  s.body.append(share, error, search, list, h('p', { class: 'footnote' }, '招待した人は、招待状と一緒に公開されます。'))
  paint()
}
