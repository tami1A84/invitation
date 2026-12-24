// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { recoverStyles, stylesApplied } from '../src/lib/styles'

describe('CSS が当たっていないときの取り直し', () => {
  it('--bg が空なら、同じ CSS をクエリ付きで取り直す', () => {
    document.head.innerHTML = '<link rel="stylesheet" href="https://invitation.atwig.xyz/assets/index-abc.css">'
    expect(stylesApplied()).toBe(false)
    recoverStyles()
    const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')]
    expect(links).toHaveLength(2)
    expect(links[1]!.href).toMatch(/^https:\/\/invitation\.atwig\.xyz\/assets\/index-abc\.css\?r=\d+$/)
  })

  it('当たっていれば何もしない', () => {
    document.head.innerHTML = '<link rel="stylesheet" href="https://invitation.atwig.xyz/assets/index-abc.css"><style>:root { --bg: #2B3F57; }</style>'
    expect(stylesApplied()).toBe(true)
    recoverStyles()
    expect(document.querySelectorAll('link[rel="stylesheet"]')).toHaveLength(1)
  })
})
