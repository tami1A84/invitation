import { describe, expect, it, vi } from 'vitest'
import { goHome, homeScrollFor, noteRoute, type NavState } from '../src/lib/nav'

const fakeWin = (length: number) => {
  const back = vi.fn()
  const replace = vi.fn()
  return { win: { history: { length, back }, location: { replace } } as unknown as Window, back, replace }
}

describe('ホームと招待状の行き来', () => {
  it('ホームから開いた招待状の戻るは、履歴を1つ戻る（作成して開いたときも同じ）', () => {
    const s: NavState = { fromHome: false, homeScroll: null }
    noteRoute('home', 'invitation', 640, false, s)
    const { win, back, replace } = fakeWin(3)
    goHome(win, s)
    expect(back).toHaveBeenCalledOnce()
    expect(replace).not.toHaveBeenCalled()
  })

  it('リンクから直接開いた招待状の戻るは、ホームに置き換える（履歴を積まない）', () => {
    const s: NavState = { fromHome: false, homeScroll: null }
    noteRoute(null, 'invitation', 0, true, s)
    const { win, back, replace } = fakeWin(2)
    goHome(win, s)
    expect(back).not.toHaveBeenCalled()
    expect(replace).toHaveBeenCalledWith('#/')
  })

  it('ホームに戻ったら、離れたときのスクロール位置に戻す', () => {
    const s: NavState = { fromHome: false, homeScroll: null }
    noteRoute('home', 'invitation', 640, false, s)
    noteRoute('invitation', 'home', 0, false, s)
    expect(s.fromHome).toBe(false)
    expect(homeScrollFor('invitation', s)).toBe(640)
    expect(homeScrollFor('home', s)).toBe(0)
  })
})
