// @vitest-environment happy-dom
// 画面の組み立てが壊れていないかを、見本の招待状で確かめる（見た目は実機で確かめる）。
import { beforeAll, describe, expect, it } from 'vitest'
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import { naddrEncode } from 'nostr-tools/nip19'
import { LABEL_NS } from '../src/lib/invite'

const me = generateSecretKey()
const pk = getPublicKey(me)
const friend = generateSecretKey()
const friendPk = getPublicKey(friend)
const day = (d: number, h: number) => String(Math.floor(new Date(Date.now() + d * 86400_000).setHours(h, 0, 0, 0) / 1000))
const label = (s: string) => [['L', LABEL_NS], ['l', s, LABEL_NS]]

beforeAll(async () => {
  const evs = [
    finalizeEvent({ kind: 31923, created_at: 1, content: '<img src=x onerror=alert(1)>', tags: [['d', 'a'], ['title', '誕生日<b>'], ['start', day(3, 19)], ['end', day(3, 21)], ['location', '家'], ['p', friendPk], ...label('clay')] }, me),
    finalizeEvent({ kind: 31923, created_at: 1, content: '', tags: [['d', 'b'], ['title', 'ただの予定'], ['start', day(2, 10)]] }, me),
    finalizeEvent({ kind: 31923, created_at: 1, content: '', tags: [['d', 'c'], ['title', '新年会'], ['start', day(5, 18)], ['p', pk], ...label('night')] }, friend),
    finalizeEvent({ kind: 31923, created_at: 1, content: '', tags: [['d', 'z'], ['title', '去年の会'], ['start', day(-30, 18)], ...label('wax')] }, me),
  ]
  localStorage.setItem('nosskey_keyinfo', JSON.stringify({ credentialId: '00', pubkey: pk, salt: '6e6f7374722d70776b' }))
  localStorage.setItem(`invitation:cache:${pk}`, JSON.stringify({ events: evs, opened: [] }))
  document.body.innerHTML = '<div id="app"></div>'
  ;(HTMLDialogElement.prototype as { showModal?: () => void }).showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  await import('../src/main')
  await new Promise((r) => setTimeout(r, 50))
})

const app = () => document.getElementById('app')!
const go = async (hash: string) => {
  location.hash = hash
  window.dispatchEvent(new HashChangeEvent('hashchange'))
  await new Promise((r) => setTimeout(r, 30))
}

describe('画面', () => {
  it('ホーム：これからの招待状だけを近い順に。ただの予定と過去は並べない', () => {
    expect(app().querySelector('.home-title h1')?.textContent).toBe('これから')
    const titles = [...app().querySelectorAll('.cards .card-title')].map((c) => c.textContent)
    expect(titles).toEqual(['誕生日<b>', '新年会'])
    expect(app().querySelector('b')).toBeNull()
    const badges = [...app().querySelectorAll('.cards .card-badge')].map((c) => c.textContent)
    expect(badges).toEqual(['主催', '未回答'])
    expect(app().querySelector('.card[data-stationery="night"]')).not.toBeNull()
    expect(app().querySelector('.fab button')?.getAttribute('aria-label')).toBe('新しい招待状')
  })

  it('絞り込み：過去', async () => {
    const { filtered } = await import('../src/ui/home')
    expect(filtered('past').map((e) => e.title)).toEqual(['去年の会'])
    expect(filtered('invited').map((e) => e.title)).toEqual(['新年会'])
    expect(filtered('hosting').map((e) => e.title)).toEqual(['誕生日<b>'])
  })

  it('自分の招待状：メモはテキストのまま、招待する・削除、下の出欠はない', async () => {
    await go(`#/i/${naddrEncode({ kind: 31923, pubkey: pk, identifier: 'a' })}`)
    expect(app().querySelector('.hero-title')?.textContent).toBe('誕生日<b>')
    expect(app().querySelector('.notes')?.textContent).toContain('<img')
    expect(app().querySelector('img')).toBeNull()
    expect([...app().querySelectorAll('.row-button')].map((b) => b.textContent)).toEqual(['招待する', 'カレンダーに追加'])
    expect(app().querySelector('.destructive')?.textContent).toBe('招待状を削除')
    expect(app().querySelector('.dock')).toBeNull()
    expect(app().querySelector('.screen.invitation')?.getAttribute('data-stationery')).toBe('clay')
  })

  it('招かれた招待状：下に参加・未定・不参加', async () => {
    await go(`#/i/${naddrEncode({ kind: 31923, pubkey: friendPk, identifier: 'c' })}`)
    expect([...app().querySelectorAll('.rsvp-option')].map((b) => b.textContent)).toEqual(['参加', '未定', '不参加'])
    expect(app().querySelector('.destructive')).toBeNull()
  })
})
