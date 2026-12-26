// 開いた招待状（pattern.invitation）。画面いっぱいの便箋に、背景の写真（あれば上いっぱいに）、日時・名前・場所。
// その下のガラスの面に主催・説明、共有アルバム、投票、リンク、出欠。
// 招かれた人には、下に浮かぶ出欠（参加・未定・不参加）。主催者には、招待する・編集・削除。

import { button, h } from '../lib/dom'
import { icon } from '../lib/icons'
import { localTimeZone } from '../lib/dates'
import { eventIcs } from '../lib/ics'
import { albumOn, countBy, imageOf, stationeryOf, transitionName } from '../lib/invite'
import { albumCard, pollCard } from './extras'
import { appleMapsUrl, geoOf } from '../lib/place'
import type { CalEvent, RsvpStatus } from '../lib/nip52'
import { answer, deleteInvitation, isBlocked, isPast, shareUrl, state, statusOf } from '../lib/store'
import { topbar } from './bars'
import { whenLines } from './card'
import { avatar, confirmSheet, errorSheet, isUserCancel, nameOf } from './common'
import { ANSWER_LABEL } from './home'
import { shareMenu } from './people'

const ANSWERS: RsvpStatus[] = ['accepted', 'tentative', 'declined']

/** 下に浮かぶ出欠。押すと、その答えを署名して送る。今の答えに印。 */
function rsvpDock(ev: CalEvent, onSignIn?: () => void): HTMLElement {
  const current = statusOf(ev.coord)
  const error = h('p', { class: 'dock-error', role: 'alert' })
  const group = h(
    'div',
    { class: 'glass-capsule rsvp', role: 'group', 'aria-label': '出欠' },
    ANSWERS.map((st) => {
      const on = current === st
      const b = button({ class: `rsvp-option${on ? ' on' : ''}`, 'aria-pressed': String(on) }, on ? icon('check') : null, ANSWER_LABEL[st])
      b.addEventListener('click', async () => {
        if (onSignIn) return onSignIn()
        error.textContent = ''
        for (const x of group.querySelectorAll('button')) x.disabled = true
        try {
          await answer(ev, st)
        } catch (e) {
          if (!isUserCancel(e)) error.textContent = '送れませんでした。もう一度お試しください。'
          for (const x of group.querySelectorAll('button')) x.disabled = false
        }
      })
      return b
    }),
  )
  return h('nav', { class: 'dock' }, error, group)
}

function guestsCard(ev: CalEvent): HTMLElement | null {
  // 自分の招待状なら、返事の数が分かるように全員を出す
  const guests = state.guests.get(ev.coord)?.filter((g) => ev.pubkey === state.me || !isBlocked(g.pubkey))
  if (!guests) return null
  const c = countBy(guests)
  const groups: [RsvpStatus | 'none', string][] = [
    ['accepted', '参加'],
    ['tentative', '未定'],
    ['declined', '不参加'],
    ['none', '未回答'],
  ]
  const shown = groups.filter(([k]) => c[k] > 0)
  if (!shown.length) return null
  return h(
    'section',
    { class: 'glass-card' },
    h('p', { class: 'counts' }, shown.map(([k, l]) => h('span', {}, `${l} ${c[k]}人`))),
    h(
      'ul',
      { class: 'people' },
      shown.flatMap(([k, l]) =>
        guests
          .filter((g) => (g.status ?? 'none') === k)
          .map((g) => h('li', { class: 'person-row' }, avatar(g.pubkey), h('span', { class: 'person-name' }, nameOf(g.pubkey)), h('span', { class: 'person-state' }, l))),
      ),
    ),
  )
}

async function addToCalendar(ev: CalEvent) {
  const blob = new Blob([await eventIcs(ev, shareUrl(ev))], { type: 'text/calendar' })
  const url = URL.createObjectURL(blob)
  // download を付けない：iPhone の Safari は .ics を開くと「カレンダーに追加」を出す
  h('a', { href: url }).click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export function invitationScreen(
  ev: CalEvent | null,
  opts: {
    backHref: string
    /** 戻る（ホームから開いたときは履歴を1つ戻る） */
    onBack?: () => void
    missing: boolean
    onEdit: (ev: CalEvent) => void
    onInvite: (ev: CalEvent) => void
    /** サインインの前：出欠を押したらサインインへ */
    onSignIn?: () => void
  },
): HTMLElement {
  if (!ev) {
    return h(
      'div',
      { class: 'screen invitation', 'data-stationery': 'night' },
      topbar({ back: { href: opts.backHref } }),
      h('main', { class: 'invitation-main' }, opts.missing ? h('p', { class: 'missing' }, '招待状が見つかりませんでした。') : null),
    )
  }
  const mine = !!state.me && ev.pubkey === state.me
  const past = isPast(ev)
  const tz = !ev.allDay && ev.tzid && ev.tzid !== localTimeZone() ? ev.tzid : null
  const [line1, line2] = whenLines(ev)

  const shareButton = button({ class: 'glass-button', 'aria-label': '共有', title: '共有' }, icon('share'))
  shareButton.addEventListener('click', () => shareMenu(ev, shareButton))
  const notes = [ev.summary, ev.content].filter(Boolean).join('\n\n')

  const hero = h(
    'header',
    { class: 'hero' },
    h('p', { class: 'hero-when' }, h('span', {}, line1), h('span', {}, line2)),
    h('h1', { class: 'hero-title' }, ev.title),
    // 場所を押すと Apple マップ（iPhone では「マップ」）
    ev.location
      ? h('p', { class: 'hero-place' }, h('a', { href: appleMapsUrl(ev.location, geoOf(ev)), target: '_blank', rel: 'noopener noreferrer' }, icon('pin'), ev.location))
      : null,
    tz ? h('p', { class: 'hero-place' }, tz) : null,
  )
  hero.style.setProperty('view-transition-name', transitionName(ev.coord))

  const main = h(
    'main',
    { class: 'invitation-main' },
    hero,
    h(
      'section',
      { class: 'glass-card centered' },
      avatar(ev.pubkey),
      h('p', { class: 'host-line' }, `主催：${nameOf(ev.pubkey)}`),
      notes ? h('p', { class: 'notes' }, notes) : null,
    ),
    albumOn(ev) ? albumCard(ev, opts.onSignIn) : null,
    ...(state.polls.get(ev.coord) ?? []).map((p) => pollCard(p, opts.onSignIn)),
    ev.links.length
      ? h(
          'section',
          { class: 'glass-card' },
          h('ul', { class: 'links' }, ev.links.map((u) => h('li', {}, h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, icon('link'), new URL(u).host + new URL(u).pathname.replace(/\/$/, ''))))),
        )
      : null,
    guestsCard(ev),
    h(
      'section',
      { class: 'glass-card actions' },
      mine ? button({ class: 'row-button', onclick: () => opts.onInvite(ev) }, icon('person'), '招待する') : null,
      button({ class: 'row-button', onclick: () => void addToCalendar(ev) }, icon('calendar'), 'カレンダーに追加'),
    ),
    mine ? deleteButton(ev, opts.backHref, opts.onBack) : null,
  )
  // 背景の写真：上いっぱいに置き、下は便箋の地へ溶かす。読めなければ、写真なしの形に戻す
  const image = imageOf(ev)
  let photo: HTMLElement | null = null
  if (image) {
    const img = h('img', { src: image, alt: '', referrerpolicy: 'no-referrer', decoding: 'async', fetchpriority: 'high' }) as HTMLImageElement
    photo = h('figure', { class: 'hero-photo', 'aria-hidden': 'true' }, img)
    img.addEventListener('error', () => {
      photo!.remove()
      screen.classList.remove('has-photo')
    }, { once: true })
  }
  const screen = h(
    'div',
    { class: `screen invitation${!mine && !past ? ' with-dock' : ''}${image ? ' has-photo' : ''}`, 'data-stationery': stationeryOf(ev) },
    photo,
    topbar({
      back: { href: opts.backHref, onClick: opts.onBack },
      right: [shareButton, mine ? button({ class: 'glass-button capsule', onclick: () => opts.onEdit(ev) }, h('span', {}, '編集')) : null],
    }),
    main,
    !mine && !past ? rsvpDock(ev, opts.onSignIn) : null,
  )
  return screen
}

function deleteButton(ev: CalEvent, backHref: string, onBack?: () => void) {
  const b = button({ class: 'secondary destructive' }, '招待状を削除')
  b.addEventListener('click', async () => {
    const ok = await confirmSheet('リレーに削除を依頼します。すでに読んだ人の手元からは消えないことがあります。', '削除を依頼', true)
    if (!ok) return
    b.disabled = true
    try {
      await deleteInvitation(ev)
      if (onBack) onBack()
      else location.hash = backHref
    } catch (e) {
      if (!isUserCancel(e)) errorSheet('削除を依頼できませんでした。もう一度お試しください。')
    } finally {
      b.disabled = false
    }
  })
  return b
}
