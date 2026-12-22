// @vitest-environment happy-dom
// サインインの前に、リンクで開いた招待状を見せる（オーナーの決定、2026-12-22）。
import { beforeAll, describe, expect, it } from 'vitest'
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import { naddrEncode } from 'nostr-tools/nip19'
import { LABEL_NS } from '../src/lib/invite'

const host = generateSecretKey()
const guest = generateSecretKey()
const hostPk = getPublicKey(host)
const start = String(Math.floor(Date.now() / 1000) + 86400 * 3)
const inv = finalizeEvent({ kind: 31923, created_at: 1, content: '', tags: [['d', 'g'], ['title', '花見'], ['start', start], ['L', LABEL_NS], ['l', 'wax', LABEL_NS]] }, host)
const rsvp = finalizeEvent({ kind: 31925, created_at: 2, content: '', tags: [['d', 'x'], ['a', `31923:${hostPk}:g`], ['p', hostPk], ['status', 'accepted']] }, guest)

beforeAll(async () => {
  document.body.innerHTML = '<div id="app"></div>'
  location.hash = `#/i/${naddrEncode({ kind: 31923, pubkey: hostPk, identifier: 'g', relays: ['wss://hint.example'] })}`
  const relays = await import('../src/lib/relays')
  ;(relays.pool as unknown as { querySync: (r: string[], f: { kinds?: number[] }) => Promise<unknown[]> }).querySync = async (_r, f) =>
    f.kinds?.includes(31925) ? [rsvp] : f.kinds?.includes(31923) ? [inv] : []
  await import('../src/main')
  await new Promise((r) => setTimeout(r, 80))
})

const app = () => document.getElementById('app')!

describe('サインインの前', () => {
  it('リンクの招待状は、そのまま見られる', () => {
    expect(app().querySelector('.hero-title')?.textContent).toBe('花見')
    expect(app().querySelector('.screen.invitation')?.getAttribute('data-stationery')).toBe('wax')
    expect(app().querySelector('.counts')?.textContent).toContain('参加 1人')
    expect(app().querySelector('.destructive')).toBeNull()
  })

  it('出欠を押すと、サインインの画面へ', async () => {
    app().querySelector<HTMLButtonElement>('.rsvp-option')!.click()
    await new Promise((r) => setTimeout(r, 10))
    expect(app().querySelector('.signin h1')?.textContent).toBe('招待状')
    expect(location.hash).toContain('#/i/')
  })
})
