// @vitest-environment happy-dom
// 開き直したとき・戻ってきたときの読み方：前に読んだところから続きだけを読んでも、招待状は変わらない
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import { matchFilter } from 'nostr-tools'
import type { Event, Filter } from 'nostr-tools'

const sk = generateSecretKey()
const ME = getPublicKey(sk)
const friend = generateSecretKey()
const FRIEND = getPublicKey(friend)
const NOW = Math.floor(Date.now() / 1000)
const DAY = 86400
const R1 = 'wss://r1.example'
const R2 = 'wss://r2.example'
const YABU = 'wss://yabu.me'
const CACHE = `invitation:cache:${ME}`

const world = vi.hoisted(() => ({ relays: new Map<string, unknown>(), asked: [] as unknown[], down: new Set<string>() }))
const relays = world.relays as Map<string, Event[]>
const asked = world.asked as { url: string; filter: Filter }[]

vi.mock('../src/lib/relays', async (orig) => {
  const at = (url: string, f: Filter) => ((world.relays.get(url) ?? []) as Event[]).filter((e) => matchFilter(f, e))
  return {
    ...(await orig<typeof import('../src/lib/relays')>()),
    query: async (urls: string[], f: Filter) => [...new Map(urls.flatMap((u) => (world.down.has(u) ? [] : at(u, f))).map((e) => [e.id, e])).values()],
    readOne: async (url: string, f: Filter) => {
      world.asked.push({ url, filter: f })
      const events = world.down.has(url) ? [] : at(url, f)
      return { events, count: events.length, done: !world.down.has(url) }
    },
  }
})

const store = await import('../src/lib/store')
const { state } = store
const sign = (kind: number, created_at: number, tags: string[][], key = sk) => finalizeEvent({ kind, created_at, tags, content: '' }, key)
const plan = (d: string, at: number, title = d, key = sk, ...more: string[][]) =>
  sign(31923, at, [['d', d], ['title', title], ['start', String(NOW + DAY)], ['end', String(NOW + DAY + 3600)], ...more], key)
const remove = (d: string, at: number, key = sk) => sign(5, at, [['a', `31923:${getPublicKey(key)}:${d}`]], key)
const put = (e: Event, ...urls: string[]) => {
  for (const u of urls.length ? urls : [R1, YABU]) relays.set(u, [...(relays.get(u) ?? []).filter((x) => x.kind < 30000 || x.kind !== e.kind || x.pubkey !== e.pubkey || x.tags[0]![1] !== e.tags[0]![1]), e])
}
const list = (...rs: string[]) => relays.set(YABU, [...(relays.get(YABU) ?? []).filter((e) => e.kind !== 10002), sign(10002, NOW - 300 * DAY, rs.map((r) => ['r', r]))])
const titles = () => [...state.events.values()].map((e) => e.title).sort()
const mineOf = (url = R1) => asked.find((a) => a.url === url && a.filter.authors?.[0] === ME)!.filter
const saved = () => JSON.parse(localStorage.getItem(CACHE)!) as { events: Event[]; places: unknown[] }
/** アプリを閉じて開き直す（端末の保存は残る） */
async function reopen() {
  asked.length = 0
  store.start(ME)
  await store.load()
}

beforeEach(async () => {
  store.forget(ME)
  localStorage.clear()
  relays.clear()
  world.down.clear()
  list(R1)
})

describe('続きだけを読む', () => {
  it('開き直しても前の招待状は残る。直したもの・消したもの・招かれたものは、届いたとおりになる', async () => {
    put(plan('a', NOW - 90 * DAY))
    put(plan('b', NOW - 80 * DAY))
    put(plan('c', NOW - 70 * DAY))
    await reopen()
    expect(mineOf().since).toBe(undefined)
    put(plan('b', NOW - 50, 'bを直した'))
    put(remove('c', NOW - 40))
    put(plan('招待', NOW - 30, '招待', friend, ['p', ME]))
    await reopen()
    expect(mineOf().since).toBe(NOW - 72 * DAY)
    expect(titles()).toEqual(['a', 'bを直した', '招待'])
    put(remove('招待', NOW - 10, friend))
    await reopen()
    expect(titles()).toEqual(['a', 'bを直した'])
  })

  it('返事のなかったリレーは進めない。次に、続きから読む', async () => {
    put(plan('a', NOW - 90 * DAY), R1)
    put(plan('b', NOW - 80 * DAY), YABU)
    await reopen()
    world.down.add(R1)
    put(plan('c', NOW - 10), R1)
    await reopen()
    expect(titles()).toEqual(['a', 'b'])
    world.down.clear()
    await reopen()
    expect(mineOf().since).toBe(NOW - 92 * DAY)
    expect(titles()).toEqual(['a', 'b', 'c'])
  })

  it('足したリレーはまるごと読む。前に消した招待状は、そこにあっても出ない', async () => {
    put(plan('a', NOW - 90 * DAY))
    put(remove('a', NOW - 80 * DAY))
    await reopen()
    put(plan('a', NOW - 90 * DAY), R2)
    put(plan('b', NOW - 200 * DAY), R2)
    list(R1, R2)
    await reopen()
    expect(mineOf(R2).since).toBe(undefined)
    expect(titles()).toEqual(['b'])
  })
})

describe('まるごと読む', () => {
  it('端末の保存がない・壊れている・前の版の形のとき、サインアウトのあと', async () => {
    put(plan('a', NOW - 90 * DAY))
    await reopen()
    const { events } = saved()
    for (const v of [null, 'x', JSON.stringify({ events, opened: [] }), JSON.stringify({ ...saved(), events: [...events, { id: 'x' }] })]) {
      if (v === null) localStorage.removeItem(CACHE)
      else localStorage.setItem(CACHE, v)
      await reopen()
      expect([mineOf().since, titles()]).toEqual([undefined, ['a']])
    }
    store.forget(ME)
    expect(localStorage.getItem(CACHE)).toBe(null)
    await reopen()
    expect(mineOf().since).toBe(undefined)
  })

  it('多すぎて端末に残しきれないとき', async () => {
    relays.set(R1, Array.from({ length: 1501 }, (_, i) => sign(5, NOW - 90 * DAY - i, [['e', i.toString(16).padStart(64, '0')]])))
    await reopen()
    expect([saved().events.length, saved().places]).toEqual([1500, []])
  }, 60_000)
})

it('ほかの人の、招待状ではない削除は、端末に残さない', async () => {
  put(plan('招待', NOW - 90 * DAY, '招待', friend, ['p', ME]))
  put(sign(5, NOW - 50 * DAY, [['e', 'a'.repeat(64)], ['k', '1']], friend))
  put(sign(5, NOW - 40 * DAY, [['e', 'b'.repeat(64)]], friend))
  await reopen()
  expect(saved().events.filter((e) => e.kind === 5).map((e) => e.tags[0]![1]![0])).toEqual(['b'])
  expect(FRIEND).toBe([...state.events.values()][0]!.pubkey)
})
