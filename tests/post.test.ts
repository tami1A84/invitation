import { describe, expect, it } from 'vitest'
import { generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import { npubEncode } from 'nostr-tools/nip19'
import { buildPost } from '../src/lib/post'

const a = getPublicKey(generateSecretKey())
const b = getPublicKey(generateSecretKey())
const url = 'https://invitation.atwig.xyz/#/i/naddr1xyz'

describe('招待状を知らせるポスト', () => {
  it('文、メンション、リンクの順。招待した人の p タグとリンクの r タグ', () => {
    const t = buildPost(' お昼\n12月27日 ', [a, b, a, 'bad'], url, 10)
    expect(t.kind).toBe(1)
    expect(t.content).toBe(`お昼\n12月27日\n\nnostr:${npubEncode(a)} nostr:${npubEncode(b)}\n\n${url}`)
    expect(t.tags).toEqual([['p', a], ['p', b], ['r', url]])
  })

  it('文もメンションもなければ、リンクだけ', () => {
    expect(buildPost('  ', [], url, 10).content).toBe(url)
  })
})
