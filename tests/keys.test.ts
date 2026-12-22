// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { passkeyHostAllowed, rpIdFor } from '../src/lib/keys'

describe('パスキーの場所', () => {
  it('*.atwig.xyz では家族で共通の atwig.xyz', () => {
    expect(rpIdFor('invitation.atwig.xyz')).toBe('atwig.xyz')
    expect(rpIdFor('contact.atwig.xyz')).toBe('atwig.xyz')
    expect(rpIdFor('evilatwig.xyz')).toBe('evilatwig.xyz')
    expect(rpIdFor('localhost')).toBe('localhost')
  })
  it('パスキーを作れるのは invitation.atwig.xyz と localhost', () => {
    expect(passkeyHostAllowed('invitation.atwig.xyz')).toBe(true)
    expect(passkeyHostAllowed('localhost')).toBe(true)
    expect(passkeyHostAllowed('www.atwig.xyz')).toBe(false)
    expect(passkeyHostAllowed('invitation-xyz.vercel.app')).toBe(false)
  })
})
