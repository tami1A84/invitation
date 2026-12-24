import { describe, expect, it } from 'vitest'
// app.css はテストでは読み込まれないので、ファイルのまま読む
const fsName = 'node:fs'
const { readFileSync } = (await import(/* @vite-ignore */ fsName)) as { readFileSync: (p: string, e: 'utf8') => string }
const css = readFileSync('src/app.css', 'utf8')
const ui = import.meta.glob<string>('../src/ui/*.ts', { query: '?raw', import: 'default', eager: true })

// 画面で使う class は、app.css に形がある（.visually-hidden がなく、写真を選ぶ欄がそのまま出て幅が崩れた。2026-12-24）
const HOOKS = new Set(['composer-head', 'album', 'poll', 'photo-sheet', 'people-sheet', 'post-sheet'])

describe('app.css', () => {
  it('画面の class にはすべて形がある（目印だけの class を除く）', () => {
    const missing: string[] = []
    for (const [f, src] of Object.entries(ui)) {
      for (const m of src.matchAll(/class: '([^'$`]+)'/g))
        for (const c of m[1]!.split(/\s+/))
          if (c && !HOOKS.has(c) && !new RegExp(`\\.${c.replace(/[-]/g, '\\-')}(?![\\w-])`).test(css)) missing.push(`${f}: ${c}`)
    }
    expect(missing).toEqual([])
  })

  it('シートとガラスの面は、中身が広くても画面より広がらない', () => {
    for (const sel of ['.sheet-body', '.glass-card', '.invitation-main']) {
      const block = css.slice(css.indexOf(`${sel} {`), css.indexOf('}', css.indexOf(`${sel} {`)))
      expect(block, sel).toContain('grid-template-columns: minmax(0, 1fr)')
    }
  })
})
