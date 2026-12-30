// リレーとの通信（flow.publish）。共通部品：nostr-tools の SimplePool（メッセージ・リレーと同じ）。
// 読むときは REQ と CLOSE だけ。署名して送るのは、人が押したときだけ。

import { SimplePool } from 'nostr-tools/pool'
import { matchFilter, type Event, type Filter } from 'nostr-tools'
import { AGGREGATORS, FALLBACK } from './feed'

export { AGGREGATORS, FALLBACK }

export const pool = new SimplePool({ enablePing: true, enableReconnect: true })

const uniq = (xs: string[]) => [...new Set(xs)]

export async function query(relays: string[], filter: Filter, maxWait = 5000): Promise<Event[]> {
  const targets = uniq(relays)
  if (!targets.length) return []
  try {
    return await pool.querySync(targets, filter, { maxWait })
  } catch {
    return []
  }
}

/** 送る。OK true を返したリレーの一覧。timeoutMs のあいだ返らなければ、そこまでの分。 */
export async function publish(relays: string[], event: Event, timeoutMs = 12000): Promise<string[]> {
  const targets = uniq(relays)
  if (!targets.length) return []
  const ok: string[] = []
  const ps = pool.publish(targets, event, { maxWait: timeoutMs })
  await Promise.race([
    Promise.allSettled(ps.map((p, i) => p.then(() => void ok.push(targets[i]!)))),
    new Promise((r) => setTimeout(r, timeoutMs)),
  ])
  return ok
}

export interface Answer {
  events: Event[]
  /** 届いた件数（署名の合わないものも数える。続きがあるかを見るため） */
  count: number
  /** 最後まで返事（EOSE）をしたか。つながらない・断られた・時間切れなら false */
  done: boolean
}

/**
 * 1つのリレーから読む。最後まで返事をしたかが分かる（query は、時間切れも返事のうちに数える）。
 * held は、端末にある確かめ済みのイベント：同じ id が届いたら手元のものを使い、署名を確かめ直さない。keep には、確かめたものを渡す。
 */
export async function readOne(
  url: string,
  filter: Filter,
  { maxWait = 5000, held, keep }: { maxWait?: number; held?: (id: string) => Event | undefined; keep?: (e: Event) => void } = {},
): Promise<Answer> {
  const events: Event[] = []
  let count = 0
  let relay
  try {
    relay = await pool.ensureRelay(url, { connectionTimeout: maxWait * 0.8 })
  } catch {
    return { events, count, done: false }
  }
  return new Promise((resolve) => {
    let over = false
    const end = (done: boolean, closed = false) => {
      if (over) return
      over = true
      clearTimeout(timer)
      if (!closed) sub.close()
      resolve({ events, count, done })
    }
    const timer = setTimeout(() => end(false), maxWait)
    const sub = relay.subscribe([filter], {
      alreadyHaveEvent: (id) => {
        count++
        const e = held?.(id)
        if (!e || !matchFilter(filter, e)) return false
        events.push(e)
        return true
      },
      onevent: (e) => {
        events.push(e)
        keep?.(e)
      },
      oneose: () => end(true),
      onclose: () => end(false, true),
      // 部品の時間切れは EOSE と見分けがつかないので、上の時間切れが先に来るようにする
      eoseTimeout: maxWait + 5000,
    })
  })
}
