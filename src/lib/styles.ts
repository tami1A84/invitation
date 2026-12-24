// 見た目（app.css）が読めていないときに、取り直す（platform.safari）。
// デプロイの直後などに CSS の取得が一度失敗すると、その失敗が端末に残り、開き直しても素の画面のままになることがある。
// 手がかり：app.css が :root に置く --bg が空なら、CSS は当たっていない。

/** CSS が当たっているか。 */
export function stylesApplied(doc: Document = document): boolean {
  return getComputedStyle(doc.documentElement).getPropertyValue('--bg').trim() !== ''
}

/**
 * 当たっていなければ、同じ CSS をクエリ付きの URL で取り直す（端末に残った失敗を通らない）。
 * それでもだめなら、1回だけ、保存した骨組みを消して読み直す（同じタブで繰り返さない）。
 */
export function recoverStyles(doc: Document = document, win: Window = window): void {
  if (stylesApplied(doc)) return
  const link = doc.querySelector<HTMLLinkElement>('link[rel="stylesheet"]')
  if (!link) return
  const retry = doc.createElement('link')
  retry.rel = 'stylesheet'
  retry.href = `${link.href.split('?')[0]}?r=${Date.now()}`
  retry.addEventListener('load', () => stylesApplied(doc) || void hardReload(win))
  retry.addEventListener('error', () => void hardReload(win))
  doc.head.append(retry)
}

async function hardReload(win: Window) {
  const KEY = 'invitation:style-reload'
  try {
    if (win.sessionStorage.getItem(KEY)) return
    win.sessionStorage.setItem(KEY, '1')
  } catch {
    return
  }
  try {
    const regs = (await win.navigator.serviceWorker?.getRegistrations()) ?? []
    await Promise.all(regs.map((r) => r.unregister()))
    const keys = (await win.caches?.keys()) ?? []
    await Promise.all(keys.map((k) => win.caches.delete(k)))
  } catch {
    /* 消せなくても読み直す */
  }
  win.location.reload()
}
