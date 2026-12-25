// ホームと招待状のあいだの行き来（foundation.motion）。DOM の履歴だけを使う。
// ホームから開いた招待状の「戻る」は、履歴を1つ戻る（新しい履歴を積まない）。
// リンクから直接開いたときは、ホームに置き換える（Safari の戻るでアプリの外に出ないように）。

export interface NavState {
  /** ホームからこのアプリの中で開いた招待状か */
  fromHome: boolean
  /** ホームを離れたときのスクロール位置（戻ったときに戻す） */
  homeScroll: number | null
}

export const nav: NavState = { fromHome: false, homeScroll: null }

/** 画面が変わったときに呼ぶ。first は起動して最初の描画。 */
export function noteRoute(prev: string | null, next: string, scrollY: number, first: boolean, state: NavState = nav) {
  if (next === 'home') {
    state.fromHome = false
    return
  }
  if (prev === 'home' && !first) {
    state.fromHome = true
    state.homeScroll = scrollY
  }
}

/** ホームに戻ったときのスクロール位置。招待状から戻ったときだけ、離れたときの位置。 */
export function homeScrollFor(prev: string | null, state: NavState = nav): number {
  const y = prev === 'invitation' ? (state.homeScroll ?? 0) : 0
  state.homeScroll = null
  return y
}

/** 招待状の「戻る」と、削除のあと。 */
export function goHome(win: Window = window, state: NavState = nav) {
  if (state.fromHome && win.history.length > 1) win.history.back()
  else win.location.replace('#/')
}
