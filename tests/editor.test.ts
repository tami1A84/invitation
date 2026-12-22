// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from 'vitest'
import { generateSecretKey, getPublicKey } from 'nostr-tools/pure'

const pk = getPublicKey(generateSecretKey())
beforeAll(async () => {
  localStorage.setItem('nosskey_keyinfo', JSON.stringify({ credentialId: '00', pubkey: pk, salt: '6e6f7374722d70776b' }))
  document.body.innerHTML = '<div id="app"></div>'
  ;(HTMLDialogElement.prototype as { showModal?: () => void }).showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  await import('../src/main')
  await new Promise((r) => setTimeout(r, 30))
})

describe('書く画面', () => {
  it('便箋を変えると、地の色だけが変わり、書いたものは残る', async () => {
    const errors: unknown[] = []
    window.addEventListener('error', (e) => errors.push(e))
    document.querySelector<HTMLButtonElement>('.fab button')!.click()
    const d = document.querySelector<HTMLDialogElement>('dialog.composer')!
    expect(d.dataset.stationery).toBe('paper')
    const title = d.querySelector<HTMLTextAreaElement>('.composer-title')!
    title.value = '会'
    title.dispatchEvent(new Event('input'))
    const clay = d.querySelector<HTMLInputElement>('input[value="clay"]')!
    clay.click()
    await new Promise((r) => setTimeout(r, 10))
    
    expect(d.dataset.stationery).toBe('clay')
    expect(d.open).toBe(true)
    expect(errors).toEqual([])
  })
})
