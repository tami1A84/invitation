// @vitest-environment happy-dom
// 写真は自分と、フォローしている人のものだけ（foundation.family）。
import { beforeAll, describe, expect, it } from 'vitest'
import { generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import { profileOf } from '../src/lib/feed'

const pk = getPublicKey(generateSecretKey())
const friend = getPublicKey(generateSecretKey())
const stranger = getPublicKey(generateSecretKey())

beforeAll(async () => {
  localStorage.setItem('nosskey_keyinfo', JSON.stringify({ credentialId: '00', pubkey: pk, salt: '6e6f7374722d70776b' }))
  localStorage.setItem(`invitation:profile:${pk}`, JSON.stringify({ name: 'n', picture: 'https://img.example/me.png' }))
  document.body.innerHTML = '<div id="app"></div>'
  await import('../src/main')
  await new Promise((r) => setTimeout(r, 30))
})

describe('アバター', () => {
  it('自分の写真は、端末に覚えたものをすぐ出す', () => {
    const img = document.querySelector<HTMLImageElement>('.home-head .avatar img')
    expect(img?.getAttribute('src')).toBe('https://img.example/me.png')
    expect(img?.getAttribute('referrerpolicy')).toBe('no-referrer')
  })

  it('フォローしている人の写真は読み、知らない人は頭文字', async () => {
    const { state } = await import('../src/lib/store')
    const { avatar } = await import('../src/ui/common')
    state.follows = [friend]
    state.names.set(friend, { name: 'ゆうき', picture: 'https://img.example/f.png' })
    state.names.set(stranger, { name: 'だれか', picture: 'https://img.example/s.png' })
    expect(avatar(friend).querySelector('img')?.getAttribute('src')).toBe('https://img.example/f.png')
    expect(avatar(stranger).querySelector('img')).toBeNull()
    expect(avatar(stranger).textContent).toBe('だ')
  })

  it('写真の URL は https: だけ', () => {
    const e = { kind: 0, pubkey: pk, content: JSON.stringify({ picture: 'javascript:alert(1)' }), tags: [], created_at: 1, id: '', sig: '' }
    expect(profileOf(e)?.picture).toBeUndefined()
  })
})
