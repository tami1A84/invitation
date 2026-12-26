// ホーム（pattern.home）。これからの招待状を近い順に、過去の招待状をそのあとに。

import { naddrEncode } from 'nostr-tools/nip19'
import { button, h } from '../lib/dom'
import { tip } from '../lib/desk'
import { icon } from '../lib/icons'
import { compareEvents, type CalEvent, type RsvpStatus } from '../lib/nip52'
import { stationeryOf, transitionName } from '../lib/invite'
import { invitationsList, isPast, state, statusOf } from '../lib/store'
import { avatar, nameOf } from './common'
import { card, whenLines } from './card'

export const ANSWER_LABEL: Record<RsvpStatus, string> = { accepted: '参加', tentative: '未定', declined: '不参加' }

export function invitationHref(ev: Pick<CalEvent, 'kind' | 'pubkey' | 'd'>): string {
  return `#/i/${naddrEncode({ kind: ev.kind, pubkey: ev.pubkey, identifier: ev.d })}`
}

export function cardFor(ev: CalEvent, opts: { poster?: boolean } = {}): HTMLElement {
  const mine = ev.pubkey === state.me
  const status = statusOf(ev.coord)
  const invited = ev.participants.some((p) => p.pubkey === state.me)
  return card(
    {
      title: ev.title,
      when: whenLines(ev),
      location: ev.location,
      stationery: stationeryOf(ev),
      host: mine ? undefined : nameOf(ev.pubkey),
      badge: opts.poster ? undefined : mine ? '主催' : status ? ANSWER_LABEL[status] : invited ? '未回答' : undefined,
    },
    { poster: opts.poster, name: transitionName(ev.coord) },
  )
}

export type Filter = 'upcoming' | 'hosting' | 'invited' | 'past'
export const FILTER_TITLE: Record<Filter, string> = { upcoming: 'これから', hosting: '主催', invited: '招待', past: '過去' }
const FILTER_KEY = 'invitation:filter'

export function currentFilter(): Filter {
  try {
    const v = localStorage.getItem(FILTER_KEY)
    if (v && v in FILTER_TITLE) return v as Filter
  } catch {
    /* 読めなければ、これから */
  }
  return 'upcoming'
}

export function setFilter(f: Filter) {
  try {
    localStorage.setItem(FILTER_KEY, f)
  } catch {
    /* 保存できなくても、今の画面は切り替わる */
  }
}

/** 絞り込み：これから（主催と招待）、主催（これから）、招待（これから）、過去。 */
export function filtered(f: Filter, now = Date.now() / 1000): CalEvent[] {
  const me = state.me
  const all = invitationsList()
  if (f === 'past') return all.filter((e) => isPast(e, now)).sort((a, b) => compareEvents(b, a))
  return all
    .filter((e) => !isPast(e, now))
    .filter((e) => (f === 'hosting' ? e.pubkey === me : f === 'invited' ? e.pubkey !== me : true))
    .sort(compareEvents)
}

export function homeScreen(handlers: { add: () => void; account: () => void; filter: (anchor: HTMLElement) => void }): HTMLElement {
  const f = currentFilter()
  const evs = filtered(f)
  const me = state.me!
  const filterButton = button({ class: 'glass-button', 'aria-label': '絞り込み', title: '絞り込み' }, icon('filter'))
  filterButton.addEventListener('click', () => handlers.filter(filterButton))

  return h(
    'div',
    { class: 'screen home' },
    h(
      'header',
      { class: 'home-head' },
      h('hgroup', { class: 'home-title' }, h('h1', {}, FILTER_TITLE[f]), h('p', {}, state.loaded || evs.length ? (evs.length ? `${evs.length}件` : 'なし') : '')),
      h('div', { class: 'actions-top' }, filterButton, button({ class: 'glass-button', 'aria-label': '設定', title: '設定', onclick: handlers.account }, avatar(me))),
    ),
    h(
      'main',
      { class: 'home-main' },
      evs.length
        ? h('ul', { class: 'cards' }, evs.map((ev) => h('li', {}, h('a', { class: 'card-link', href: invitationHref(ev) }, cardFor(ev)))))
        : state.loaded && f === 'upcoming'
          ? h('div', { class: 'empty' }, h('img', { src: `${import.meta.env.BASE_URL}icons/art-192.png`, alt: '', width: 72, height: 72 }), button({ class: 'primary', onclick: handlers.add }, '招待状をつくる'))
          : null,
    ),
    h('nav', { class: 'fab' }, button({ class: 'glass-button fab-add', 'aria-label': '新しい招待状', title: tip('新しい招待状', 'N'), onclick: handlers.add }, icon('plus'))),
  )
}
