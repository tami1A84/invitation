import { describe, expect, it } from 'vitest'
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import { buildInvitation, countBy, guestList, isInvitation, LABEL_NS, stationeryOf, transitionName } from '../src/lib/invite'
import { buildRsvp, parseCalendarEvent } from '../src/lib/nip52'
import { eventIcs } from '../src/lib/ics'

const host = generateSecretKey()
const hostPk = getPublicKey(host)
const a = generateSecretKey()
const aPk = getPublicKey(a)
const bPk = getPublicKey(generateSecretKey())
const draft = { title: '忘年会', location: '駅前', content: '', allDay: false, start: 1_800_000_000, end: 1_800_007_200, tzid: 'Asia/Tokyo' }

describe('招待状を書く', () => {
  it('NIP-52 の予定に、便箋のラベルを付ける', () => {
    const t = buildInvitation(draft, 'clay', undefined, undefined, 100)
    expect(t.kind).toBe(31923)
    expect(t.tags).toContainEqual(['L', LABEL_NS])
    expect(t.tags).toContainEqual(['l', 'clay', LABEL_NS])
    const ev = parseCalendarEvent(finalizeEvent(t, host))!
    expect(isInvitation(ev)).toBe(true)
    expect(stationeryOf(ev)).toBe('clay')
  })

  it('編集：知らないタグは残し、便箋のラベルは1つに差し替える', () => {
    const first = parseCalendarEvent(finalizeEvent({ ...buildInvitation(draft, 'paper', undefined, [aPk], 100), tags: [...buildInvitation(draft, 'paper', undefined, [aPk], 100).tags, ['x-other', '1']] }, host))!
    const t = buildInvitation({ ...draft, title: '新年会' }, 'night', first, undefined, 200)
    expect(t.tags.filter((x) => x[0] === 'l')).toEqual([['l', 'night', LABEL_NS]])
    expect(t.tags).toContainEqual(['x-other', '1'])
    expect(t.tags).toContainEqual(['p', aPk])
    expect(t.created_at).toBe(200)
  })

  it('招待する人を差し替える：残る人のタグはそのまま', () => {
    const first = parseCalendarEvent(finalizeEvent({ ...buildInvitation(draft, 'paper', undefined, [], 100), tags: [...buildInvitation(draft, 'paper', undefined, [], 100).tags, ['p', aPk, 'wss://r.example', 'guest']] }, host))!
    const t = buildInvitation(draft, 'paper', first, [aPk, bPk], 200)
    expect(t.tags.filter((x) => x[0] === 'p')).toEqual([['p', aPk, 'wss://r.example', 'guest'], ['p', bPk]])
    const t2 = buildInvitation(draft, 'paper', first, [bPk], 300)
    expect(t2.tags.filter((x) => x[0] === 'p')).toEqual([['p', bPk]])
  })

  it('ラベルのない予定は生成り', () => {
    const ev = parseCalendarEvent(finalizeEvent({ kind: 31923, created_at: 1, content: '', tags: [['d', 'x'], ['title', 't'], ['start', '1800000000']] }, host))!
    expect(isInvitation(ev)).toBe(false)
    expect(stationeryOf(ev)).toBe('paper')
  })
})

describe('出欠', () => {
  it('人ごとの最新、招待して答えていない人は未回答、主催者は数えない', async () => {
    const ev = parseCalendarEvent(finalizeEvent(buildInvitation(draft, 'paper', undefined, [aPk, bPk], 100), host))!
    const r1 = finalizeEvent({ ...(await buildRsvp(ev, 'tentative', 10)) }, a)
    const r2 = finalizeEvent({ ...(await buildRsvp(ev, 'accepted', 20)) }, a)
    const mine = finalizeEvent({ ...(await buildRsvp(ev, 'accepted', 30)) }, host)
    const guests = guestList(ev, [r1, r2, mine])
    expect(guests).toEqual([
      { pubkey: aPk, status: 'accepted' },
      { pubkey: bPk, status: null },
    ])
    expect(countBy(guests)).toEqual({ accepted: 1, tentative: 0, declined: 0, none: 1 })
  })
})

describe('カレンダーに追加', () => {
  it('UID はカレンダーと同じ作り（座標から）', async () => {
    const ev = parseCalendarEvent(finalizeEvent(buildInvitation(draft, 'paper', undefined, undefined, 100), host))!
    const ics = await eventIcs(ev, 'https://invitation.atwig.xyz/#/i/x', 1_800_000_000)
    expect(ics).toMatch(/^BEGIN:VCALENDAR\r\n/)
    expect(ics).toContain('SUMMARY:忘年会')
    expect(ics).toMatch(/UID:nostr-[0-9a-f]{40}@atwig\.xyz/)
    expect(ics).toContain(`DTSTART:20270115T080000Z`)
  })

  it('View Transitions の名前は座標ごとに同じ', () => {
    expect(transitionName('31923:a:b')).toBe(transitionName('31923:a:b'))
    expect(transitionName('31923:a:b')).toMatch(/^inv-[0-9a-z]+$/)
  })
})

void hostPk
