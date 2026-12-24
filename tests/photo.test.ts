import { describe, expect, it } from 'vitest'
import { finalizeEvent, generateSecretKey } from 'nostr-tools/pure'
import { parseCalendarEvent, type Draft } from '../src/lib/nip52'
import { buildInvitation, imageOf } from '../src/lib/invite'
import { authorize, prepareFile, putFile, DEFAULT_SERVER, UploadError } from '../src/lib/upload'

const sk = generateSecretKey()
const sign = async (t: Parameters<typeof finalizeEvent>[0]) => finalizeEvent(t, sk)
const base: Draft = { title: 'お昼', location: '', content: '', allDay: false, start: 1766566800, end: 1766570400 }

describe('背景の写真', () => {
  it('image タグを書き、読む。undefined なら残し、null なら外す', () => {
    const t = buildInvitation(base, 'paper', undefined, undefined, 10, [], 'https://cdn.example/a.jpg')
    expect(t.tags.filter((x) => x[0] === 'image')).toEqual([['image', 'https://cdn.example/a.jpg']])
    const prev = parseCalendarEvent(finalizeEvent(t, sk))!
    expect(imageOf(prev)).toBe('https://cdn.example/a.jpg')
    expect(imageOf(parseCalendarEvent(finalizeEvent(buildInvitation(base, 'clay', prev, undefined, 11), sk))!)).toBe('https://cdn.example/a.jpg')
    expect(buildInvitation(base, 'clay', prev, undefined, 12, undefined, null).tags.some((x) => x[0] === 'image')).toBe(false)
  })

  it('https でない写真は使わない', () => {
    expect(buildInvitation(base, 'paper', undefined, undefined, 10, [], 'http://cdn.example/a.jpg').tags.some((x) => x[0] === 'image')).toBe(false)
    expect(imageOf({ tags: [['image', 'javascript:alert(1)']] })).toBeNull()
  })

  it('写真でないファイルは受け付けない。写真は描き直してから送る', async () => {
    await expect(prepareFile(new File(['x'], 'a.pdf', { type: 'application/pdf' }))).rejects.toBeInstanceOf(UploadError)
    const strip = async () => ({ blob: new Blob(['clean'], { type: 'image/jpeg' }), type: 'image/jpeg' })
    const f = await prepareFile(new File(['exif'], 'a.heic', { type: 'image/heic' }), strip)
    expect(f.type).toBe('image/jpeg')
    expect(await f.blob.text()).toBe('clean')
    expect(f.sha256).toMatch(/^[0-9a-f]{64}$/)

    const auth = await authorize(f, { sign, now: () => 100 })
    const calls: string[] = []
    const fetchFn = (async (url: string) => {
      calls.push(url)
      return new Response(JSON.stringify({ sha256: f.sha256, url: `https://cdn.example/${f.sha256}.jpg` }), { status: 200 })
    }) as unknown as typeof fetch
    const up = await putFile(f, auth, { sign, serverList: async () => null, fetchFn })
    expect(calls).toEqual([`${DEFAULT_SERVER}/upload`])
    expect(up.url).toBe(`https://cdn.example/${f.sha256}.jpg`)
  })

  it('返事のハッシュが違えば使わない', async () => {
    const strip = async () => ({ blob: new Blob(['clean'], { type: 'image/jpeg' }), type: 'image/jpeg' })
    const f = await prepareFile(new File(['x'], 'a.jpg', { type: 'image/jpeg' }), strip)
    const fetchFn = (async () => new Response(JSON.stringify({ sha256: 'b'.repeat(64), url: 'https://cdn.example/x.jpg' }), { status: 200 })) as unknown as typeof fetch
    await expect(putFile(f, 'Nostr x', { sign, serverList: async () => null, fetchFn })).rejects.toBeInstanceOf(UploadError)
  })
})
