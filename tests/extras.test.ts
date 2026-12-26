import { describe, expect, it } from 'vitest'
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import { parseCalendarEvent, type Draft } from '../src/lib/nip52'
import { albumOn, buildInvitation, stationeryOf } from '../src/lib/invite'
import { albumPhotos, buildPhoto, buildPoll, buildVote, parsePhoto, parsePoll, tally, POLL, VOTE } from '../src/lib/extras'

const host = generateSecretKey()
const hostPk = getPublicKey(host)
const guest = generateSecretKey()
const guestPk = getPublicKey(guest)
const stranger = generateSecretKey()
const coord = `31923:${hostPk}:abc`
const x = 'c'.repeat(64)
const base: Draft = { title: 'お昼', location: '', content: '', allDay: false, start: 1766566800, end: 1766570400 }

describe('共有アルバムのラベル', () => {
  it('作ると album のラベル。便箋はそのまま読め、編集で渡さなければ残る', () => {
    const first = parseCalendarEvent(finalizeEvent(buildInvitation(base, 'wax', undefined, undefined, 10, [], undefined, true), host))!
    expect(albumOn(first)).toBe(true)
    expect(stationeryOf(first)).toBe('wax')
    const kept = parseCalendarEvent(finalizeEvent(buildInvitation(base, 'night', first, undefined, 11), host))!
    expect(albumOn(kept)).toBe(true)
    expect(albumOn(buildInvitation(base, 'night', kept, undefined, 12, undefined, undefined, false))).toBe(false)
  })
})

describe('投票（NIP-88）', () => {
  const poll = parsePoll(finalizeEvent(buildPoll(' お店は？ ', ['寿司', '', '天ぷら', 'そば'], false, coord, ['wss://yabu.me'], 100), host), coord)!

  it('kind:1068 に選択肢と a タグ。空の選択肢は入れない', () => {
    expect(poll.question).toBe('お店は？')
    expect(poll.options.map((o) => o.label)).toEqual(['寿司', '天ぷら', 'そば'])
    expect(poll.relays).toEqual(['wss://yabu.me'])
    expect(poll.multiple).toBe(false)
    expect(parsePoll(finalizeEvent(buildPoll('お店は？', ['寿司', 'そば'], false, 'x', [], 100), host), coord)).toBeNull()
    expect(parsePoll(finalizeEvent({ kind: POLL, created_at: 1, content: '1つだけ', tags: [['option', 'a1', 'だけ'], ['a', coord]] }, host), coord)).toBeNull()
  })

  it('1人1票。いちばん新しい答えだけ数え、一つだけ選ぶ投票は最初の答えだけ', () => {
    const [a, b] = poll.options
    const v1 = finalizeEvent(buildVote(poll, [a!.id], 200), guest)
    const v2 = finalizeEvent(buildVote(poll, [b!.id], 300), guest)
    const v3 = finalizeEvent({ kind: VOTE, created_at: 250, content: '', tags: [['e', poll.id], ['response', b!.id], ['response', a!.id]] }, stranger)
    const t = tally(poll, [v1, v2, v3], guestPk)
    expect(t.voters).toBe(2)
    expect(t.counts.get(a!.id)).toBe(0)
    expect(t.counts.get(b!.id)).toBe(2)
    expect(t.mine).toEqual([b!.id])
    expect(buildVote(poll, [a!.id, b!.id]).tags.filter((t) => t[0] === 'response').length).toBe(1)
  })

  it('締め切りのあとの答えは数えない', () => {
    const ending = { ...poll, endsAt: 250 }
    const late = finalizeEvent(buildVote(poll, [poll.options[0]!.id], 300), guest)
    expect(tally(ending, [late], null).voters).toBe(0)
  })
})

describe('アルバムの写真（NIP-94）', () => {
  const up = { url: `https://cdn.example/${x}.jpg`, mime: 'image/jpeg', size: 10, sha256: x }
  it('kind:1063 に url・m・x・a。写真でないものと https でないものは読まない', () => {
    const p = parsePhoto(finalizeEvent(buildPhoto(up, coord, 100), guest), coord)!
    expect(p.url).toBe(up.url)
    expect(parsePhoto(finalizeEvent(buildPhoto({ ...up, mime: 'application/pdf' }, coord, 100), guest), coord)).toBeNull()
    expect(parsePhoto(finalizeEvent(buildPhoto({ ...up, url: 'http://cdn.example/a.jpg' }, coord, 100), guest), coord)).toBeNull()
  })

  it('「写真」で足した写真も読める。小さな写真があれば、それも', () => {
    const tags = [['url', up.url], ['m', 'image/jpeg'], ['x', x], ['size', '10'], ['dim', '4032x3024'], ['thumb', 'https://cdn.example/t.jpg'], ['a', coord], ['alt', '共有アルバムの写真']]
    const read = (t: string[][]) => parsePhoto(finalizeEvent({ kind: 1063, created_at: 100, content: '', tags: t }, guest), coord)
    expect(read(tags)).toMatchObject({ url: up.url, thumb: 'https://cdn.example/t.jpg', sha256: x })
    expect(read(tags.map((t) => (t[0] === 'thumb' ? ['thumb', 'http://cdn.example/t.jpg'] : t)))!.thumb).toBeUndefined()
  })

  it('出すのは、主催者・招待した人・答えた人の写真だけ。同じ写真は1枚', () => {
    const mine = parsePhoto(finalizeEvent(buildPhoto(up, coord, 100), guest), coord)!
    const again = parsePhoto(finalizeEvent(buildPhoto(up, coord, 101), host), coord)!
    const theirs = parsePhoto(finalizeEvent(buildPhoto({ ...up, sha256: 'd'.repeat(64) }, coord, 102), stranger), coord)!
    const shown = albumPhotos([mine, again, theirs], new Set([hostPk, guestPk]))
    expect(shown.map((p) => p.pubkey)).toEqual([hostPk])
  })
})
