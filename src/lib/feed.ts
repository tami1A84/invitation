// プロフィールと関係リストを読む道具（カレンダーの src/lib/feed.ts から、このアプリが使う分だけ）。DOM に触れない。

import type { Event } from 'nostr-tools'
import { newer } from './nip52'
import { httpsOnly, relayUrl, type ProfileLike } from './format'

/** 名前と、プロフィールの写真（https: だけ）。 */
export interface Profile extends ProfileLike {
  picture?: string
}

/** プロフィールと関係リストを探すアグリゲーター（オーナーの指定、foundation.family）。 */
export const AGGREGATORS = [
  'wss://directory.yabu.me',
  'wss://yabu.me',
  'wss://purplepag.es',
  'wss://user.kindpag.es',
  'wss://indexer.coracle.social',
]
/** 取れないときの代わり。 */
export const FALLBACK = 'wss://yabu.me'

const uniq = <T,>(xs: T[]) => [...new Set(xs)]

export function newestOf(events: Event[], pubkey: string, kind: number): Event | null {
  let best: Event | null = null
  for (const e of events) if (e.pubkey === pubkey && e.kind === kind && (!best || newer(e, best))) best = e
  return best
}

/** kind:10002 の読み込み用・書き込み用。 */
export function relayList(e: Event | null): { read: string[]; write: string[] } {
  const read: string[] = []
  const write: string[] = []
  for (const t of e?.tags ?? []) {
    if (t[0] !== 'r') continue
    const url = relayUrl(t[1])
    if (!url) continue
    if (t[2] !== 'write') read.push(url)
    if (t[2] !== 'read') write.push(url)
  }
  return { read: uniq(read).slice(0, 10), write: uniq(write).slice(0, 10) }
}

export function profileOf(e: Event | null): Profile | null {
  if (!e) return null
  try {
    const v = JSON.parse(e.content)
    if (!v || typeof v !== 'object') return null
    const s = (x: unknown) => (typeof x === 'string' && x.length <= 1000 ? x : undefined)
    return { name: s(v.name), display_name: s(v.display_name), nip05: s(v.nip05), picture: httpsOnly(v.picture) ?? undefined }
  } catch {
    return null
  }
}

/** kind:3 のフォローしている人（招待する人の候補）。 */
export function followsOf(e: Event | null): string[] {
  return uniq((e?.tags ?? []).filter((t) => t[0] === 'p' && /^[0-9a-f]{64}$/.test(t[1] ?? '')).map((t) => t[1]!)).slice(0, 2000)
}
