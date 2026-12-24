import { describe, expect, it } from 'vitest'
import { finalizeEvent, generateSecretKey } from 'nostr-tools/pure'
import { parseCalendarEvent, type Draft } from '../src/lib/nip52'
import { buildInvitation } from '../src/lib/invite'
import { appleMapsUrl, geoOf, geohashDecode, geohashEncode, parseAppleMapsLink } from '../src/lib/place'

const sk = generateSecretKey()
const base: Draft = { title: 'お昼', location: '旦過市場', content: '', allDay: false, start: 1766566800, end: 1766570400 }
const tanga = { lat: 33.8835, lng: 130.8814 }

describe('開催場所と Apple マップ', () => {
  it('geohash は行って戻ってほぼ同じ位置', () => {
    const g = geohashEncode(tanga)
    expect(g).toHaveLength(9)
    const back = geohashDecode(g)!
    expect(Math.abs(back.lat - tanga.lat)).toBeLessThan(0.0001)
    expect(Math.abs(back.lng - tanga.lng)).toBeLessThan(0.0001)
    expect(geohashDecode('abc!')).toBeNull()
  })

  it('Apple マップの共有リンクから名前と位置を読む。ほかのリンクは読まない', () => {
    expect(parseAppleMapsLink('https://maps.apple.com/?q=%E6%97%A6%E9%81%8E%E5%B8%82%E5%A0%B4&ll=33.8835,130.8814')).toEqual({ name: '旦過市場', geo: tanga })
    expect(parseAppleMapsLink('https://maps.apple.com/?address=Kokura,Kitakyushu')).toEqual({ name: 'Kokura,Kitakyushu', geo: null })
    expect(parseAppleMapsLink('https://example.com/?ll=1,2&q=x')).toBeNull()
    expect(parseAppleMapsLink('旦過市場')).toBeNull()
    expect(parseAppleMapsLink('https://maps.apple.com/?ll=999,0')).toBeNull()
  })

  it('g タグを書き、読む。場所の名前を消したら位置も外す', () => {
    const t = buildInvitation(base, 'paper', undefined, undefined, 10, [], undefined, undefined, tanga)
    expect(t.tags.filter((x) => x[0] === 'g').map((x) => x[1]!.length)).toEqual([9, 7, 5])
    const prev = parseCalendarEvent(finalizeEvent(t, sk))!
    expect(Math.abs(geoOf(prev)!.lat - tanga.lat)).toBeLessThan(0.0001)
    expect(buildInvitation(base, 'paper', prev, undefined, 11).tags.some((x) => x[0] === 'g')).toBe(true)
    expect(buildInvitation({ ...base, location: '' }, 'paper', prev, undefined, 12).tags.some((x) => x[0] === 'g')).toBe(false)
    expect(buildInvitation(base, 'paper', prev, undefined, 13, undefined, undefined, undefined, null).tags.some((x) => x[0] === 'g')).toBe(false)
  })

  it('招待状の場所は maps.apple.com の検索リンク（位置があれば ll も）', () => {
    expect(appleMapsUrl('旦過市場', null)).toBe('https://maps.apple.com/?q=%E6%97%A6%E9%81%8E%E5%B8%82%E5%A0%B4')
    expect(appleMapsUrl('旦過市場', tanga)).toBe('https://maps.apple.com/?q=%E6%97%A6%E9%81%8E%E5%B8%82%E5%A0%B4&ll=33.883500%2C130.881400')
  })
})
