// 招待状に付けるもの（flow.publish）：共有アルバムと投票。どちらも招待状と同じく公開。DOM に触れない。
// 投票は NIP-88（kind:1068 の投票、kind:1018 の答え）。招待状の座標を a タグに入れ、招待状から引けるようにする。
// アルバムの写真は NIP-94（kind:1063 のファイルの情報）。招待状の座標を a タグに入れる。写真そのものは Blossom。
// 「写真」も同じ形で読み書きするので（tami1A84/photo の src/lib/albums.ts）、変えるときは一緒に変える。

import type { Event, EventTemplate } from 'nostr-tools'
import { httpsOnly } from './format'
import type { Uploaded } from './upload'

export const POLL = 1068
export const VOTE = 1018
export const FILE_META = 1063
export const MAX_OPTIONS = 6
const HEX64 = /^[0-9a-f]{64}$/
const OPTION_ID = /^[0-9a-zA-Z]{1,32}$/

const oneLine = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max)

export interface PollOption {
  id: string
  label: string
}

export interface Poll {
  id: string
  pubkey: string
  created_at: number
  question: string
  options: PollOption[]
  multiple: boolean
  endsAt?: number
  relays: string[]
}

export function parsePoll(e: Event, coord: string): Poll | null {
  if (e.kind !== POLL || !e.tags.some((t) => t[0] === 'a' && t[1] === coord)) return null
  const options: PollOption[] = []
  for (const t of e.tags) {
    if (t[0] !== 'option' || !OPTION_ID.test(t[1] ?? '') || options.some((o) => o.id === t[1])) continue
    const label = oneLine(t[2] ?? '', 80)
    if (label) options.push({ id: t[1]!, label })
  }
  const question = oneLine(e.content, 120)
  if (!question || options.length < 2) return null
  const ends = Number(e.tags.find((t) => t[0] === 'endsAt')?.[1])
  const relays = e.tags
    .filter((t) => t[0] === 'relay' && /^wss:\/\//.test(t[1] ?? ''))
    .map((t) => t[1]!)
    .slice(0, 6)
  return {
    id: e.id,
    pubkey: e.pubkey,
    created_at: e.created_at,
    question,
    options: options.slice(0, MAX_OPTIONS),
    multiple: e.tags.find((t) => t[0] === 'polltype')?.[1] === 'multiplechoice',
    endsAt: Number.isSafeInteger(ends) && ends > 0 ? ends : undefined,
    relays,
  }
}

function optionId(): string {
  const b = new Uint8Array(6)
  crypto.getRandomValues(b)
  return [...b].map((x) => x.toString(36).padStart(2, '0')).join('').slice(0, 9)
}

export function buildPoll(
  question: string,
  labels: string[],
  multiple: boolean,
  coord: string,
  relays: string[],
  now = Math.floor(Date.now() / 1000),
): EventTemplate {
  const opts = labels.map((l) => oneLine(l, 80)).filter(Boolean).slice(0, MAX_OPTIONS)
  return {
    kind: POLL,
    created_at: now,
    content: oneLine(question, 120),
    tags: [
      ...opts.map((l) => ['option', optionId(), l]),
      ...relays.slice(0, 4).map((r) => ['relay', r]),
      ['polltype', multiple ? 'multiplechoice' : 'singlechoice'],
      ['a', coord],
    ],
  }
}

export function buildVote(poll: Poll, optionIds: string[], now = Math.floor(Date.now() / 1000)): EventTemplate {
  const ids = optionIds.filter((id, i, all) => poll.options.some((o) => o.id === id) && all.indexOf(id) === i)
  return {
    kind: VOTE,
    created_at: now,
    content: '',
    tags: [['e', poll.id], ...(poll.multiple ? ids : ids.slice(0, 1)).map((id) => ['response', id])],
  }
}

export interface Tally {
  counts: Map<string, number>
  voters: number
  mine: string[]
}

/** 1人1票（締め切りまでのいちばん新しい答え）。一つだけ選ぶ投票は、最初の答えだけ。 */
export function tally(poll: Poll, votes: Event[], me: string | null): Tally {
  const latest = new Map<string, Event>()
  for (const v of votes) {
    if (v.kind !== VOTE || !v.tags.some((t) => t[0] === 'e' && t[1] === poll.id)) continue
    if (poll.endsAt && v.created_at > poll.endsAt) continue
    const cur = latest.get(v.pubkey)
    if (!cur || v.created_at > cur.created_at || (v.created_at === cur.created_at && v.id < cur.id)) latest.set(v.pubkey, v)
  }
  const counts = new Map(poll.options.map((o) => [o.id, 0]))
  let mine: string[] = []
  for (const v of latest.values()) {
    const picked = v.tags.filter((t) => t[0] === 'response' && counts.has(t[1] ?? '')).map((t) => t[1]!)
    const ids = [...new Set(poll.multiple ? picked : picked.slice(0, 1))]
    for (const id of ids) counts.set(id, counts.get(id)! + 1)
    if (v.pubkey === me) mine = ids
  }
  return { counts, voters: latest.size, mine }
}

export interface AlbumPhoto {
  id: string
  pubkey: string
  created_at: number
  url: string
  /** 並べるための小さな写真（「写真」で足したものにある） */
  thumb?: string
  sha256: string
}

export function parsePhoto(e: Event, coord: string): AlbumPhoto | null {
  if (e.kind !== FILE_META || !e.tags.some((t) => t[0] === 'a' && t[1] === coord)) return null
  const tag = (k: string) => e.tags.find((t) => t[0] === k)?.[1]
  const url = httpsOnly(tag('url'))
  const x = tag('x') ?? ''
  if (!url || !/^image\//.test(tag('m') ?? '') || !HEX64.test(x)) return null
  return { id: e.id, pubkey: e.pubkey, created_at: e.created_at, url, thumb: httpsOnly(tag('thumb')) ?? undefined, sha256: x }
}

export function buildPhoto(up: Uploaded, coord: string, now = Math.floor(Date.now() / 1000)): EventTemplate {
  return {
    kind: FILE_META,
    created_at: now,
    content: '',
    tags: [['url', up.url], ['m', up.mime], ['x', up.sha256], ['size', String(up.size)], ['a', coord], ['alt', '招待状のアルバムの写真']],
  }
}

/** アルバムに出す写真：主催者、招待した人、出欠を答えた人のものだけ（知らない人の写真は出さない）。新しい順、同じ写真は1枚。 */
export function albumPhotos(photos: AlbumPhoto[], allowed: Set<string>): AlbumPhoto[] {
  const out: AlbumPhoto[] = []
  for (const p of [...photos].sort((a, b) => b.created_at - a.created_at)) {
    if (!allowed.has(p.pubkey) || out.some((q) => q.id === p.id || q.sha256 === p.sha256)) continue
    out.push(p)
  }
  return out
}
