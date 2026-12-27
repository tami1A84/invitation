// 背景の写真（Blossom）。共通部品：カレンダーの src/lib/upload.ts の写し（ポストの app/upload.js と同じ送り方、BUD-02・BUD-03）。
// カレンダーとの違いは、写真だけを受け付けることと、返すのが添付ファイルでなく写真の URL と中身の情報であることだけ。
// 送り先は、ご自身の kind:10063（server タグの並び）。なければ家族の規定のサーバー。
// 認証は kind:24242（t は upload、x はファイルの SHA-256、expiration）。PUT /upload。
// 返事（blob descriptor）の sha256 が送ったものと合い、url が https なら、その url を使う。
// 写真は送る前に描き直し、位置情報などの EXIF を消す。
// DOM は stripImage だけが使う（テストでは差し替える）。

import type { Event, EventTemplate } from 'nostr-tools'

/** 送れた写真 */
export interface Uploaded {
  url: string
  mime: string
  size: number
  sha256: string
}

export const SERVER_LIST_KIND = 10063
export const UPLOAD_AUTH_KIND = 24242
/** 一覧がないときの規定のサーバー。先頭から試し、2つめは予備（オーナーの指定、2026-12-27。ポストと同じ） */
export const DEFAULT_SERVERS = ['https://blossom.band', 'https://blossom.primal.net']
export const MAX_SERVERS = 5
/** 描き直す写真の、長い辺の上限 */
export const MAX_SIDE = 2048
/** 送れる大きさの上限（端末のメモリを守るため。サーバーの上限はサーバーが返す） */
export const MAX_BYTES = 50 * 1024 * 1024
const AUTH_SECONDS = 600
const STRIP = /^image\/(jpeg|png|webp|heic|heif)$/

export type UploadErrorCode = 'auth' | 'payment' | 'refused' | 'size' | 'busy' | 'network' | 'read' | 'failed'

export class UploadError extends Error {
  constructor(readonly code: UploadErrorCode) {
    super(code)
    this.name = 'UploadError'
  }
}

const STATUS: Record<number, UploadErrorCode> = { 401: 'auth', 402: 'payment', 403: 'refused', 413: 'size', 429: 'busy' }

const TEXT: Record<UploadErrorCode, string> = {
  auth: '署名を確かめてもらえませんでした。もう一度お試しください。',
  payment: 'このサーバーでは、ファイルを送るのに支払いが必要です。',
  refused: 'サーバーが、この鍵からのファイルを受け付けませんでした。',
  size: '写真が大きすぎます。',
  busy: '送りすぎです。少し待ってから、もう一度お試しください。',
  network: '写真を送れませんでした。電波を確かめて、もう一度お試しください。',
  read: 'この写真は読めませんでした。ほかの写真を選んでください。',
  failed: '写真を送れませんでした。もう一度お試しください。',
}

export function uploadErrorText(e: unknown): string {
  return TEXT[(e as UploadError)?.code] ?? TEXT.failed
}

/** サーバーの URL（https だけ、末尾の / を外す）。だめなら null */
export function serverOf(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 256) return null
  try {
    const u = new URL(v)
    if (u.protocol !== 'https:' || !u.host || u.username || u.password) return null
    return u.href.replace(/\/+$/, '')
  } catch {
    return null
  }
}

/** kind:10063 の server タグを並びのとおりに（https だけ、重ねない）。 */
export function serversOf(e: Pick<Event, 'tags'> | null): string[] {
  const out: string[] = []
  for (const t of e?.tags ?? []) {
    if (t[0] !== 'server') continue
    const s = serverOf(t[1])
    if (s && !out.includes(s)) out.push(s)
  }
  return out
}

export function authTemplate(sha256: string, now: number): EventTemplate {
  return {
    kind: UPLOAD_AUTH_KIND,
    created_at: now,
    tags: [['t', 'upload'], ['x', sha256], ['expiration', String(now + AUTH_SECONDS)]],
    content: 'Upload file',
  }
}

/**
 * Authorization の値。base64 で読むサーバーにも、base64url（BUD-11、埋めなし）で読むサーバーにも通るように、
 * 2つの書き方で同じ文字になる JSON にする（ASCII だけ、`>` `?` `~` は \u で書く、長さは空白で3の倍数に）。
 */
export function authorizationOf(signed: Event): string {
  const json = JSON.stringify(signed).replace(/[^\x20-\x7d]|[>?]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)
  return `Nostr ${btoa(json.padEnd(Math.ceil(json.length / 3) * 3))}`
}

export function urlOfDescriptor(body: unknown, sha256: string): string | null {
  const b = body as { sha256?: unknown; url?: unknown } | null
  if (b?.sha256 !== sha256 || typeof b.url !== 'string') return null
  try {
    return new URL(b.url).protocol === 'https:' ? new URL(b.url).href : null
  } catch {
    return null
  }
}

export async function sha256Hex(blob: Blob): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('')
}

/** 写真を描き直す（向きは絵に焼き込み、EXIF は残さない）。PNG は PNG、ほかは JPEG。 */
export async function stripImage(file: Blob, maxSide = MAX_SIDE): Promise<{ blob: Blob; type: string }> {
  const src = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = src
    await img.decode()
    if (!img.naturalWidth || !img.naturalHeight) throw new UploadError('read')
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
    const ctx = canvas.getContext('2d')!
    const png = file.type === 'image/png'
    if (!png) {
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const type = png ? 'image/png' : 'image/jpeg'
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.92))
    if (!blob) throw new UploadError('read')
    return { blob, type: blob.type || type }
  } catch {
    throw new UploadError('read')
  } finally {
    URL.revokeObjectURL(src)
  }
}

/** 選んだ写真。送る前の形（描き直してハッシュまで済ませる。署名と送信は、押したときに）。 */
export interface PreparedFile {
  blob: Blob
  type: string
  size: number
  sha256: string
}

export async function prepareFile(
  file: File,
  strip: (f: Blob) => Promise<{ blob: Blob; type: string }> = stripImage,
): Promise<PreparedFile> {
  if (file.size > MAX_BYTES) throw new UploadError('size')
  if (!STRIP.test(file.type)) throw new UploadError('read')
  const { blob, type } = await strip(file)
  if (blob.size > MAX_BYTES) throw new UploadError('size')
  return { blob, type, size: blob.size, sha256: await sha256Hex(blob) }
}

export interface UploadDeps {
  sign: (t: EventTemplate) => Promise<Event>
  /** ご自身の kind:10063（なければ null） */
  serverList: () => Promise<Event | null>
  fetchFn?: typeof fetch
  now?: () => number
}

/** 署名だけ先に（押した処理の中で呼ぶ。Face ID の確認がここで出る）。 */
export async function authorize(file: PreparedFile, deps: Pick<UploadDeps, 'sign' | 'now'>): Promise<string> {
  const now = deps.now?.() ?? Math.floor(Date.now() / 1000)
  let signed: Event
  try {
    signed = await deps.sign(authTemplate(file.sha256, now))
  } catch (e) {
    if ((e as { name?: string })?.name === 'NotAllowedError' || (e as { name?: string })?.name === 'AbortError') throw e
    throw new UploadError('auth')
  }
  return authorizationOf(signed)
}

/** 一覧の先頭から PUT する。受け付けられたら、その写真。 */
export async function putFile(file: PreparedFile, authorization: string, deps: UploadDeps): Promise<Uploaded> {
  const fetchFn = deps.fetchFn ?? globalThis.fetch.bind(globalThis)
  const listed = serversOf(await deps.serverList().catch(() => null))
  const servers = (listed.length ? listed : DEFAULT_SERVERS).slice(0, MAX_SERVERS)
  let last = new UploadError('failed')
  for (const server of servers) {
    try {
      let res: Response
      try {
        res = await fetchFn(`${server}/upload`, {
          method: 'PUT',
          headers: { Authorization: authorization, 'Content-Type': file.type },
          body: file.blob,
          referrerPolicy: 'no-referrer',
          credentials: 'omit',
        })
      } catch {
        throw new UploadError('network')
      }
      if (!res.ok) throw new UploadError(STATUS[res.status] ?? 'failed')
      const url = urlOfDescriptor(await res.json().catch(() => null), file.sha256)
      if (!url) throw new UploadError('failed')
      return { url, mime: file.type, size: file.size, sha256: file.sha256 }
    } catch (e) {
      last = e instanceof UploadError ? e : new UploadError('failed')
    }
  }
  throw last
}

