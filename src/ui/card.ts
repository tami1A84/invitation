// 招待状の面（pattern.card）。ホームの一覧と、開いた招待状の上で同じ形。便箋の色はアイコンから（foundation.color）。

import { h } from '../lib/dom'
import { addDaysUTC, dateWithWeekday, hm, keyOf, shortDate } from '../lib/dates'
import { initial } from '../lib/format'
import type { CalEvent } from '../lib/nip52'
import type { Stationery } from '../lib/invite'

export function timeRange(ev: Pick<CalEvent, 'allDay' | 'start' | 'end'>): string {
  if (ev.allDay) return '終日'
  return ev.end ? `${hm(ev.start!)}〜${hm(ev.end)}` : hm(ev.start!)
}

/** 1行目と2行目（foundation.time）。 */
export function whenLines(ev: Pick<CalEvent, 'allDay' | 'start' | 'end' | 'startDate' | 'endDate'>): [string, string] {
  if (ev.allDay) {
    const last = addDaysUTC(ev.endDate!, -1)
    return last === ev.startDate
      ? [dateWithWeekday(ev.startDate!), '終日']
      : [`${dateWithWeekday(ev.startDate!)}〜${shortDate(last)}`, '終日']
  }
  const sk = keyOf(ev.start!)
  const ek = ev.end ? keyOf(ev.end - 1) : sk
  if (sk !== ek) return [`${dateWithWeekday(sk)}〜${shortDate(ek)}`, timeRange(ev)]
  return [dateWithWeekday(sk), timeRange(ev)]
}

export interface CardData {
  title: string
  when: [string, string]
  location?: string
  stationery: Stationery
  /** 主催の名前（他人の招待状だけ） */
  host?: string
  /** 右下の小さな印（自分の答え、または「主催」） */
  badge?: string
}

/** 封蝋の印に押す1文字は、名前の最初の文字。飾りなので読み上げない。 */
export function card(data: CardData, opts: { poster?: boolean; name?: string } = {}): HTMLElement {
  const el = h(
    'article',
    { class: `card${opts.poster ? ' poster' : ''}`, 'data-stationery': data.stationery },
    h('span', { class: 'seal', 'aria-hidden': 'true' }, initial(data.title || '招')),
    h('p', { class: 'card-when' }, h('span', {}, data.when[0]), h('span', {}, data.when[1])),
    h(opts.poster ? 'h1' : 'h2', { class: 'card-title' }, data.title || '新しい招待状'),
    data.location ? h('p', { class: 'card-sub' }, data.location) : null,
    data.host || data.badge
      ? h(
          'p',
          { class: 'card-foot' },
          data.host ? h('span', { class: 'card-sub card-host' }, data.host) : h('span'),
          data.badge ? h('span', { class: 'card-badge' }, data.badge) : null,
        )
      : null,
  )
  if (opts.name) el.style.setProperty('view-transition-name', opts.name)
  return el
}
