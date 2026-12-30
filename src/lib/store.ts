// 状態：自分、関係リスト、フォロー、招待状、出欠、名前。端末の保存は表示を速くするためだけ（platform.safari）。

import type { Event, Filter } from 'nostr-tools'
import { naddrEncode } from 'nostr-tools/nip19'
import { BLOCKS_KIND, BlockBook } from './blocks'
import { openOwn, sign } from './keys'
import { httpsOnly } from './format'
import { publish, query, AGGREGATORS, FALLBACK } from './relays'
import { OTHERS_FULL, OWN_FULL, packPlaces, readNew, unpackPlaces, type Places } from './since'
import { followsOf, newestOf, profileOf, relayList, type Profile } from './feed'
import {
  addDeletion,
  buildDeletion,
  buildRsvp,
  collect,
  DELETION,
  emptyDeletions,
  endsAt,
  EVENT_KINDS,
  isValidEvent,
  latestRsvps,
  newer,
  parseCoord,
  RSVP,
  type CalEvent,
  type Draft,
  type Rsvp,
  type RsvpStatus,
} from './nip52'
import { SERVER_LIST_KIND } from './upload'
import { forgetPictures } from './pictures'
import { forgetSnapshot, loadSnapshot, saveSnapshot } from './snapshot'
import { buildPost } from './post'
import type { Geo } from './place'
import { buildPhoto, buildPoll, buildVote, FILE_META, parsePhoto, parsePoll, POLL, VOTE, type AlbumPhoto, type Poll } from './extras'
import type { Uploaded } from './upload'
import { buildInvitation, draftOf, guestList, isInvitation, stationeryOf, type Guest, type Stationery } from './invite'

export interface State {
  me: string | null
  profile: Profile | null
  read: string[]
  write: string[]
  follows: string[]
  /** 自分の招待状、自分が招かれた・答えた招待状、リンクで開いた招待状 */
  events: Map<string, CalEvent>
  /** 自分の出欠（座標ごとの最新） */
  rsvps: Map<string, Rsvp>
  /** 招待状ごとの出欠（読んだときだけ） */
  guests: Map<string, Guest[]>
  names: Map<string, Profile>
  /** 招待状ごとの投票と、アルバムの写真（開いたときだけ読む） */
  polls: Map<string, Poll[]>
  votes: Map<string, Event[]>
  photos: Map<string, AlbumPhoto[]>
  loaded: boolean
}

export const state: State = {
  me: null,
  profile: null,
  read: [],
  write: [],
  follows: [],
  events: new Map(),
  rsvps: new Map(),
  guests: new Map(),
  names: new Map(),
  polls: new Map(),
  votes: new Map(),
  photos: new Map(),
  loaded: false,
}

const listeners = new Set<() => void>()
export function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
let queued = false
function emit() {
  if (queued) return
  queued = true
  queueMicrotask(() => {
    queued = false
    for (const fn of listeners) fn()
  })
}

const uniq = (xs: string[]) => [...new Set(xs)]
export const readRelays = () => uniq([...state.read, ...state.write, FALLBACK]).slice(0, 12)
export const writeRelays = () => uniq([...state.write, FALLBACK]).slice(0, 10)

// ── ブロックした人（@twig のアプリで共通の一覧。読むだけ） ──────────
const blocks = new BlockBook('invitation', (payload) => openOwn(payload), emit)
export const isBlocked = (pubkey: string) => blocks.has(pubkey)

// ── 端末の保存（鍵ごと） ─────────────────────
const CACHE = (pk: string) => `invitation:cache:${pk}`
let raw: Event[] = []
/** どこまで読んだか（since）。raw と一緒に保存し、一緒に忘れる */
let places: Places = new Map()
const CACHE_MAX = 1500
/** リンクで開いた招待状の座標（ホームには、自分が招かれていなくても並べる） */
const opened = new Set<string>()
/** リンクに添えられたリレー（その招待状と出欠を読むとき） */
const hintsFor = new Map<string, string[]>()

// 保存しきれずに古い分を落とすときは、どこまで読んだかを残さない（次は、まるごと読む）
const cachedPlaces = () => (raw.length > CACHE_MAX ? [] : packPlaces(places))

function saveCache() {
  if (!state.me) return
  try {
    localStorage.setItem(CACHE(state.me), JSON.stringify({ events: raw.slice(-CACHE_MAX), places: cachedPlaces(), opened: [...opened].slice(-200) }))
  } catch {
    /* いっぱいなら保存しない（表示は読み直せる） */
  }
}

function loadCache(pk: string): Event[] {
  places = new Map()
  try {
    const v = JSON.parse(localStorage.getItem(CACHE(pk)) ?? '{}')
    for (const c of Array.isArray(v?.opened) ? v.opened : []) if (typeof c === 'string' && parseCoord(c)) opened.add(c)
    const saved: unknown[] = Array.isArray(v?.events) ? v.events : []
    const events = saved.filter((e): e is Event => isValidEvent(e as Event))
    if (events.length === saved.length) places = unpackPlaces(v?.places)
    return events
  } catch {
    return []
  }
}

// 名前・フォロー・リレーは、前回の内容をすぐ出して、裏で読み直す（共通部品 snapshot）。表示を速くするためだけ。
const SNAPSHOT = (pk: string) => `invitation:people:${pk}`
let followsAt = 0
/** この起動でリレーから読んだ名前（保存から出しただけの人は、もう一度読む） */
const freshNames = new Set<string>()

function saveMine() {
  if (!state.me) return
  const { follows, read, write } = state
  saveSnapshot(SNAPSHOT(state.me), { profile: null, follows, followsAt, read, write, names: [...state.names] })
}

function restoreMine(pk: string) {
  const s = loadSnapshot(SNAPSHOT(pk))
  state.follows = s.follows
  followsAt = s.followsAt
  state.read = s.read
  state.write = s.write
  state.names.clear()
  freshNames.clear()
  for (const [k, p] of s.names) state.names.set(k, p)
}

export function forget(pk: string) {
  forgetSnapshot(SNAPSHOT(pk))
  blocks.forget(pk)
  void forgetPictures()
  followsAt = 0
  freshNames.clear()
  try {
    localStorage.removeItem(CACHE(pk))
    localStorage.removeItem(PROFILE(pk))
  } catch {
    /* 消せなくても次のサインインで上書きする */
  }
  Object.assign(state, { me: null, profile: null, read: [], write: [], follows: [], loaded: false })
  state.events.clear()
  state.rsvps.clear()
  state.guests.clear()
  state.names.clear()
  state.polls.clear()
  state.votes.clear()
  state.photos.clear()
  opened.clear()
  raw = []
  places = new Map()
}

function absorb(events: Event[]) {
  const seen = new Set(raw.map((e) => e.id))
  for (const e of events) if (!seen.has(e.id) && isValidEvent(e)) (raw.push(e), seen.add(e.id))
  rebuild()
}

function rebuild() {
  const me = state.me
  const dels = emptyDeletions()
  for (const e of raw) addDeletion(dels, e)
  state.events = collect(raw, dels)
  // サインインの前（リンクで開いた招待状を見るだけ）は、自分の答えはない
  state.rsvps = me ? latestRsvps(raw, me) : new Map()
  emit()
}

// ── 読む ─────────────────────────────
/** 予定の削除かもしれないもの。種類（k）が書いてあって、予定ではない削除（投稿など）は、端末に残さない。 */
const mayDelete = (e: Event) => {
  const kinds = e.tags.filter((t) => t[0] === 'k').map((t) => Number(t[1]))
  return !kinds.length || kinds.some((k) => EVENT_KINDS.includes(k)) || e.tags.some((t) => t[0] === 'a' && EVENT_KINDS.includes(parseCoord(t[1] ?? '')?.kind ?? 0))
}

let lastLoad = 0

const PROFILE = (pk: string) => `invitation:profile:${pk}`
function saveProfile() {
  if (!state.me || !state.profile) return
  try {
    localStorage.setItem(PROFILE(state.me), JSON.stringify(state.profile))
  } catch {
    /* 保存できなくても、次に読み直す */
  }
}
function loadProfile(pk: string): Profile | null {
  try {
    const v = JSON.parse(localStorage.getItem(PROFILE(pk)) ?? 'null')
    if (!v || typeof v !== 'object') return null
    const str = (x: unknown) => (typeof x === 'string' ? x : undefined)
    return { name: str(v.name), display_name: str(v.display_name), nip05: str(v.nip05), picture: str(v.picture) && httpsOnly(v.picture) ? v.picture : undefined }
  } catch {
    return null
  }
}

export function start(pk: string) {
  state.me = pk
  blocks.start(pk)
  state.profile = loadProfile(pk)
  restoreMine(pk)
  opened.clear()
  state.guests.clear()
  raw = loadCache(pk)
  rebuild()
}

export async function load() {
  const me = state.me
  if (!me) return
  lastLoad = Date.now()
  const meta = (await query(AGGREGATORS, { kinds: [0, 3, 10002], authors: [me] }, 4000)).filter(isValidEvent)
  if (state.me !== me) return
  state.profile = profileOf(newestOf(meta, me, 0)) ?? state.profile
  saveProfile()
  // 読めなかったものや、保存より古い版しか返らなかったものは、前回の内容を残す
  const list = newestOf(meta, me, 10002)
  if (list) {
    const rl = relayList(list)
    state.read = rl.read
    state.write = rl.write
  }
  const follows = newestOf(meta, me, 3)
  if (follows && follows.created_at >= followsAt) {
    state.follows = followsOf(follows)
    followsAt = follows.created_at
  }
  saveMine()
  emit()

  const relays = readRelays()
  // 前に読んだところより新しい分だけを読む（since）
  const have = new Map(raw.map((e) => [e.id, e]))
  const read = (name: string, filter: Filter, every: number, maxWait: number) =>
    readNew(relays, { name, filter, every, maxWait }, places, (id) => have.get(id))
  const [mine, invited, blocked] = await Promise.all([
    read('mine', { kinds: [...EVENT_KINDS, RSVP, DELETION], authors: [me], limit: 1000 }, OWN_FULL, 6000),
    read('invited', { kinds: EVENT_KINDS, '#p': [me], limit: 500 }, OTHERS_FULL, 6000),
    query(relays, { kinds: [BLOCKS_KIND], authors: [me] }, 5000),
  ])
  if (state.me !== me) return
  blocks.take(blocked.filter(isValidEvent))
  absorb([...mine.events.filter((e) => e.pubkey === me), ...invited.events])

  // 答えた招待状と、リンクで開いた招待状で、まだ手元にないもの
  const missing = uniq([...state.rsvps.keys(), ...opened]).filter((c) => !state.events.has(c))
  const byAuthor = new Map<string, string[]>()
  for (const c of missing) {
    const p = parseCoord(c)
    if (p && EVENT_KINDS.includes(p.kind)) byAuthor.set(p.pubkey, [...(byAuthor.get(p.pubkey) ?? []), p.d])
  }
  const more = await Promise.all(
    [...byAuthor].map(([author, ds]) => query(relays, { kinds: EVENT_KINDS, authors: [author], '#d': ds }, 5000)),
  )
  // 他人の招待状の削除（作者自身の kind:5）
  const authors = uniq([...state.events.values()].map((e) => e.pubkey).filter((p) => p !== me))
  // 相手が増えたら、名前が変わるので、まるごと読む
  const whose = authors.map((p) => p.slice(0, 16)).sort().join()
  const dels = authors.length ? await read(`dels:${whose}`, { kinds: [DELETION], authors, limit: 500 }, OTHERS_FULL, 5000) : null
  if (state.me !== me) return
  absorb([...more.flat(), ...(dels?.events.filter(mayDelete) ?? [])])
  // 取り込んでから進める
  for (const [key, p] of [mine, invited, dels].flatMap((x) => [...(x?.places ?? [])])) places.set(key, p)
  for (const key of places.keys()) if (key.startsWith('dels:') && !key.startsWith(`dels:${whose} `)) places.delete(key)
  state.loaded = true
  saveCache()
  emit()
  void loadNames()
}

/** 数分たって戻ってきたら読み直す。 */
export function refreshIfStale() {
  if (state.me && Date.now() - lastLoad > 60_000) void load()
}

/** 主催者・招待した人・答えた人の名前（写真は読み込まない）。 */
export async function loadNames(extra: string[] = []) {
  const pks = uniq([
    ...extra,
    ...[...state.events.values()].flatMap((e) => [e.pubkey, ...e.participants.map((p) => p.pubkey)]),
    ...[...state.guests.values()].flat().map((g) => g.pubkey),
  ])
    .filter((p) => !freshNames.has(p))
    .slice(0, 400)
  if (!pks.length) return
  const got: Event[] = []
  for (let i = 0; i < pks.length; i += 200) {
    got.push(...(await query(AGGREGATORS, { kinds: [0], authors: pks.slice(i, i + 200) }, 4000)).filter(isValidEvent))
  }
  for (const pk of pks) {
    const p = profileOf(newestOf(got, pk, 0))
    if (p) (state.names.set(pk, p), freshNames.add(pk))
  }
  saveMine()
  emit()
}

// ── 並べる ─────────────────────────────

/** ホームに並べる招待状：自分の招待状、招かれた・答えた・リンクで開いた招待状。ブロックした人からのものは、参加・未定と答えたものだけ。 */
export function invitationsList(): CalEvent[] {
  const me = state.me
  return [...state.events.values()].filter((e) => {
    if (e.pubkey === me) return isInvitation(e)
    if (isBlocked(e.pubkey)) return ['accepted', 'tentative'].includes(state.rsvps.get(e.coord)?.status ?? '')
    return e.participants.some((p) => p.pubkey === me) || state.rsvps.has(e.coord) || opened.has(e.coord)
  })
}

export function isPast(ev: CalEvent, now = Date.now() / 1000): boolean {
  return endsAt(ev) <= now
}

/** 答えていない、これからの招待状（アプリのバッジ）。 */
export function unanswered(now = Date.now() / 1000): CalEvent[] {
  const me = state.me
  return [...state.events.values()].filter(
    (e) => e.pubkey !== me && !isBlocked(e.pubkey) && e.participants.some((p) => p.pubkey === me) && !state.rsvps.has(e.coord) && !isPast(e, now),
  )
}

/** 写真を読み込んでよい人：自分と、自分がフォローしている人だけ（foundation.family）。 */
export function mayLoadPicture(pubkey: string): boolean {
  return !!state.me && (pubkey === state.me || followSet().has(pubkey))
}
let followCache: { list: string[]; set: Set<string> } | null = null
function followSet(): Set<string> {
  if (followCache?.list !== state.follows) followCache = { list: state.follows, set: new Set(state.follows) }
  return followCache.set
}

/** 写真の送り先の一覧（kind:10063、ご自身のリレーから）。カレンダーと同じ。 */
export async function serverList(): Promise<Event | null> {
  const me = state.me
  if (!me) return null
  const got = (await query(uniq([...readRelays(), ...writeRelays()]), { kinds: [SERVER_LIST_KIND], authors: [me] }, 4000)).filter(
    (e) => e.pubkey === me && isValidEvent(e),
  )
  return newestOf(got, me, SERVER_LIST_KIND)
}

/** 招待する人の候補：これまで招いた人（新しい招待状から）、フォローしている人。自分は除く。 */
export function candidates(): string[] {
  const me = state.me
  const past = [...state.events.values()]
    .filter((e) => e.pubkey === me)
    .sort((a, b) => b.created_at - a.created_at)
    .flatMap((e) => e.participants.map((p) => p.pubkey))
  return uniq([...past, ...state.follows]).filter((p) => p !== me && !isBlocked(p))
}

export function statusOf(coord: string): RsvpStatus | null {
  return state.rsvps.get(coord)?.status ?? null
}

export function shareUrl(ev: CalEvent): string {
  const relays = (ev.pubkey === state.me ? writeRelays() : readRelays()).slice(0, 2)
  return `${location.origin}/#/i/${naddrEncode({ kind: ev.kind, pubkey: ev.pubkey, identifier: ev.d, relays })}`
}

// ── 書く（人が押したときだけ） ──────────────────

async function signAndSend(template: Parameters<typeof sign>[0]): Promise<Event> {
  const ev = await sign(template)
  const ok = await publish(writeRelays(), ev)
  if (!ok.length) throw new Error('not delivered')
  absorb([ev])
  saveCache()
  return ev
}

/** 書き直す前に、リレーの最新を読み直す。ほかの場所で新しい版が出ていたら上書きしない。 */
export class StaleError extends Error {}
async function ensureLatest(prev: CalEvent) {
  const c = parseCoord(prev.coord)!
  const got = (await query(readRelays(), { kinds: [c.kind], authors: [c.pubkey], '#d': [c.d] }, 4000)).filter(
    (e) => e.pubkey === c.pubkey && isValidEvent(e),
  )
  absorb(got)
  if (got.some((e) => e.id !== prev.id && newer(e, prev))) throw new StaleError('stale')
}

function savedFor(id: string): CalEvent {
  const saved = [...state.events.values()].find((e) => e.id === id)
  if (!saved) throw new Error('not parsed')
  return saved
}

/** 招待状を作る・編集する。 */
export async function saveInvitation(
  draft: Draft,
  stationery: Stationery,
  links: string[],
  prev?: CalEvent,
  invitees?: string[],
  image?: string | null,
  album?: boolean,
  geo?: Geo | null,
): Promise<CalEvent> {
  if (prev) await ensureLatest(prev)
  const ev = await signAndSend(buildInvitation(draft, stationery, prev, invitees, undefined, links, image, album, geo))
  return savedFor(ev.id)
}

/** 招待する人を差し替える。 */
export async function setInvitees(prev: CalEvent, invitees: string[]): Promise<CalEvent> {
  await ensureLatest(prev)
  const ev = await signAndSend(buildInvitation(draftOf(prev), stationeryOf(prev), prev, invitees))
  return savedFor(ev.id)
}

export async function deleteInvitation(ev: CalEvent) {
  await signAndSend(buildDeletion(ev))
}

export async function answer(ev: CalEvent, status: RsvpStatus) {
  await signAndSend(await buildRsvp(ev, status))
  void loadGuests(ev)
}

/** リンクで開いた招待状（手元にないとき）を読む。 */
export async function fetchOne(coord: string, hints: string[] = []): Promise<CalEvent | null> {
  const c = parseCoord(coord)
  if (!c || !EVENT_KINDS.includes(c.kind)) return null
  opened.add(coord)
  if (hints.length) hintsFor.set(coord, hints.slice(0, 4))
  const relays = uniq([...hints, ...readRelays()]).slice(0, 14)
  const [got, dels] = await Promise.all([
    query(relays, { kinds: [c.kind], authors: [c.pubkey], '#d': [c.d] }, 5000),
    query(relays, { kinds: [DELETION], authors: [c.pubkey], '#a': [coord] }, 4000),
  ])
  absorb([...got, ...dels].filter((e) => e.pubkey === c.pubkey))
  saveCache()
  void loadNames()
  return state.events.get(coord) ?? null
}

/** 招待状の出欠を読む。 */
export async function loadGuests(ev: CalEvent) {
  const relays = uniq([...(hintsFor.get(ev.coord) ?? []), ...readRelays()]).slice(0, 14)
  const got = (await query(relays, { kinds: [RSVP], '#a': [ev.coord], limit: 500 }, 5000)).filter(isValidEvent)
  const mine = got.filter((e) => e.pubkey === state.me)
  if (mine.length) absorb(mine)
  // 自分の答えは手元の最新も入れる（送った直後に、リレーがまだ返さないことがある）
  const myLatest = raw.filter((e) => e.kind === RSVP && e.pubkey === state.me)
  state.guests.set(ev.coord, guestList(ev, [...got, ...myLatest]))
  emit()
  void loadNames()
}


// ── 共有アルバムと投票（flow.publish）。招待状と同じく公開 ──

function extrasRelays(ev: CalEvent): string[] {
  return uniq([...(hintsFor.get(ev.coord) ?? []), ...readRelays()]).slice(0, 14)
}

/** 投票と答え、アルバムの写真を読む。作者自身の kind:5 で消されたものは出さない。 */
export async function loadExtras(ev: CalEvent) {
  const relays = extrasRelays(ev)
  const [polls, photos] = await Promise.all([
    query(relays, { kinds: [POLL], authors: [ev.pubkey], '#a': [ev.coord], limit: 20 }, 5000),
    query(relays, { kinds: [FILE_META], '#a': [ev.coord], limit: 300 }, 5000),
  ])
  const p = polls.filter(isValidEvent).map((e) => parsePoll(e, ev.coord)).filter((x): x is Poll => !!x && x.pubkey === ev.pubkey)
  const ph = photos.filter(isValidEvent).map((e) => parsePhoto(e, ev.coord)).filter((x): x is AlbumPhoto => !!x)
  const ids = [...p.map((x) => x.id), ...ph.map((x) => x.id)]
  const [votes, dels] = ids.length
    ? await Promise.all([
        p.length ? query(uniq([...relays, ...p.flatMap((x) => x.relays)]).slice(0, 16), { kinds: [VOTE], '#e': p.map((x) => x.id), limit: 1000 }, 5000) : [],
        query(relays, { kinds: [DELETION], '#e': ids, limit: 500 }, 4000),
      ])
    : [[], []]
  const gone = new Set<string>()
  const author = new Map([...p, ...ph].map((x) => [x.id, x.pubkey]))
  for (const d of dels.filter(isValidEvent)) for (const t of d.tags) if (t[0] === 'e' && author.get(t[1] ?? '') === d.pubkey) gone.add(t[1]!)
  const keep = <T extends { id: string }>(xs: T[], local: T[] = []) => uniqById([...xs, ...local]).filter((x) => !gone.has(x.id) && !removed.has(x.id))
  state.polls.set(ev.coord, keep(p, state.polls.get(ev.coord)).sort((a, b) => a.created_at - b.created_at))
  state.photos.set(ev.coord, keep(ph, state.photos.get(ev.coord)))
  for (const poll of state.polls.get(ev.coord)!) {
    const mine = (state.votes.get(poll.id) ?? []).filter((v) => v.pubkey === state.me)
    state.votes.set(poll.id, uniqById([...votes.filter((v) => isValidEvent(v) && v.tags.some((t) => t[0] === 'e' && t[1] === poll.id)), ...mine]))
  }
  emit()
}
/** この端末で消したもの（リレーがまだ消していなくても出さない） */
const removed = new Set<string>()
function uniqById<T extends { id: string }>(xs: T[]): T[] {
  const seen = new Set<string>()
  return xs.filter((x) => !seen.has(x.id) && (seen.add(x.id), true))
}

async function signAndSendOnly(template: Parameters<typeof sign>[0], relays: string[]): Promise<Event> {
  const ev = await sign(template)
  const ok = await publish(relays, ev)
  if (!ok.length) throw new Error('not delivered')
  return ev
}

function deletionOf(e: { id: string }, kind: number) {
  return { kind: DELETION, created_at: Math.floor(Date.now() / 1000), content: '', tags: [['e', e.id], ['k', String(kind)]] }
}

/** 投票を作る（主催者だけ。招待状を保存したあとに）。 */
export async function createPoll(ev: CalEvent, question: string, labels: string[], multiple: boolean): Promise<Poll> {
  const sent = await signAndSendOnly(buildPoll(question, labels, multiple, ev.coord, writeRelays()), writeRelays())
  const poll = parsePoll(sent, ev.coord)!
  state.polls.set(ev.coord, [...(state.polls.get(ev.coord) ?? []), poll])
  emit()
  return poll
}

export async function deletePoll(ev: CalEvent, poll: Poll) {
  await signAndSendOnly(deletionOf(poll, POLL), uniq([...writeRelays(), ...poll.relays]))
  removed.add(poll.id)
  state.polls.set(ev.coord, (state.polls.get(ev.coord) ?? []).filter((p) => p.id !== poll.id))
  emit()
}

export async function vote(poll: Poll, optionIds: string[]) {
  const sent = await signAndSendOnly(buildVote(poll, optionIds), uniq([...poll.relays, ...writeRelays()]).slice(0, 12))
  state.votes.set(poll.id, [...(state.votes.get(poll.id) ?? []), sent])
  emit()
}

export async function addPhoto(ev: CalEvent, up: Uploaded): Promise<AlbumPhoto> {
  const sent = await signAndSendOnly(buildPhoto(up, ev.coord), uniq([...writeRelays(), ...extrasRelays(ev).slice(0, 4)]))
  const photo = parsePhoto(sent, ev.coord)!
  state.photos.set(ev.coord, [photo, ...(state.photos.get(ev.coord) ?? [])])
  emit()
  return photo
}

export async function removePhoto(ev: CalEvent, photo: AlbumPhoto) {
  await signAndSendOnly(deletionOf(photo, FILE_META), uniq([...writeRelays(), ...extrasRelays(ev).slice(0, 4)]))
  removed.add(photo.id)
  state.photos.set(ev.coord, (state.photos.get(ev.coord) ?? []).filter((p) => p.id !== photo.id))
  emit()
}

/** 招待状を知らせるポスト（kind:1）。メンションした人の p タグ付き。 */
export async function postInvitation(message: string, mentions: string[], url: string): Promise<void> {
  await signAndSendOnly(buildPost(message, mentions, url), writeRelays())
}
