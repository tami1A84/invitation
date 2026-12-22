// 上部のバー（foundation.layout）。ガラスは浮いて押せるものだけ（丸いボタンとカプセル）。

import { h } from '../lib/dom'
import { icon } from '../lib/icons'

/** 左は丸い戻る、中央にタイトル（スクロールで現れる）、右に操作。 */
export function topbar(opts: {
  back?: { href: string; label?: string }
  left?: HTMLElement | null
  title?: string
  right?: (HTMLElement | null)[]
}) {
  return h(
    'header',
    { class: 'topbar' },
    opts.back
      ? h('a', { class: 'glass-button', href: opts.back.href, 'aria-label': opts.back.label ?? '戻る' }, icon('back'))
      : (opts.left ?? h('span')),
    opts.title ? h('p', { class: 'title', 'aria-hidden': 'true' }, opts.title) : h('span'),
    h('div', { class: 'topbar-right' }, ...(opts.right ?? [])),
  )
}
