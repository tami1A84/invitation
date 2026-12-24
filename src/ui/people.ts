// 招待するシート（pattern.people）。リンクを共有するか、これまで招いた人・フォローしている人から選ぶ（Nostr ID・アドレスでも）。
// 選んだ人は招待状の参加者（p タグ）になり、その人のカレンダーにも出席依頼として届く。

import { button, h, replaceChildren } from '../lib/dom'
import { icon } from '../lib/icons'
import type { CalEvent } from '../lib/nip52'
import { postInvitation, setInvitees, shareUrl, StaleError, state } from '../lib/store'
import { avatar, copyNear, isUserCancel, nameOf, openSheet } from './common'
import { whenLines } from './card'
import { inviteePicker } from './invitees'
import { openMenu } from './menu'

export async function shareInvitation(ev: CalEvent, anchor?: HTMLElement) {
  const url = shareUrl(ev)
  try {
    if (navigator.share) await navigator.share({ title: ev.title, url })
    else if (anchor) await copyNear(anchor, url)
  } catch {
    /* 共有シートを閉じたときは何もしない */
  }
}

/** 共有：自分の招待状なら「リンクを共有」と「ポストする」を選ぶメニュー、ほかの人の招待状ならリンクを共有。 */
export function shareMenu(ev: CalEvent, anchor: HTMLElement) {
  if (ev.pubkey !== state.me) return void shareInvitation(ev, anchor)
  openMenu(anchor, [
    { label: 'リンクを共有', icon: 'share', onSelect: () => void shareInvitation(ev, anchor) },
    { label: 'ポストする', icon: 'post', onSelect: () => openPost(ev) },
  ])
}

/**
 * ポストのシート（pattern.people）。文は書き直せ、招待した人のメンションは外せる。招待状のリンクは必ず付く。
 * 「ポストする」を押したときだけ、署名して送る（kind:1、メンションした人に通知が届く）。
 */
export function openPost(ev: CalEvent) {
  const cancel = button({ class: 'text-button' }, 'キャンセル')
  const send = button({ class: 'text-button strong' }, 'ポストする')
  const head = h('div', { class: 'sheet-head editor-head' }, cancel, h('span', { class: 'title' }, 'ポスト'), send)
  const s = openSheet({ head, label: 'ポスト', class: 'post-sheet' })
  cancel.addEventListener('click', () => s.close())

  const url = shareUrl(ev)
  const [w1, w2] = whenLines(ev)
  const message = h('textarea', { class: 'field post-text', rows: '4', 'aria-label': 'ポストの文' }) as HTMLTextAreaElement
  message.value = `${ev.title}\n${w1} ${w2}${ev.location ? `\n${ev.location}` : ''}`
  const mentions = [...new Set(ev.participants.map((p) => p.pubkey))].filter((p) => p !== ev.pubkey && p !== state.me)
  const list = h('ul', { class: 'chosen' })
  const paint = () => {
    replaceChildren(
      list,
      mentions.map((pk) =>
        h(
          'li',
          { class: 'person-row' },
          avatar(pk),
          h('span', { class: 'person-name' }, `@${nameOf(pk)}`),
          button({ class: 'round quiet', 'aria-label': `${nameOf(pk)}のメンションを外す`, onclick: () => (mentions.splice(mentions.indexOf(pk), 1), paint()) }, icon('close')),
        ),
      ),
    )
    list.hidden = !mentions.length
  }
  paint()
  const error = h('p', { class: 'sheet-error', role: 'alert' })

  send.addEventListener('click', async () => {
    error.textContent = ''
    send.disabled = true
    try {
      await postInvitation(message.value, mentions, url)
      s.close()
    } catch (e) {
      if (!isUserCancel(e)) error.textContent = '送れませんでした。もう一度お試しください。'
      send.disabled = false
    }
  })

  s.body.append(
    error,
    message,
    list,
    h('p', { class: 'post-link' }, icon('link'), new URL(url).host + '・招待状のリンク'),
    h('p', { class: 'footnote' }, 'ポストは公開され、メンションした人に通知が届きます。'),
  )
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
  const post = button({ class: 'secondary' }, 'ポストする')
  post.addEventListener('click', () => openPost(ev))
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

  s.body.append(share, post, error, picker.el, h('p', { class: 'footnote' }, '招待した人は、招待状と一緒に公開されます。'))
}
