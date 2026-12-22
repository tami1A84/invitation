// popover のメニュー（共通部品の openMenu と同じ形）。anchor の近くに開く。

import { button, h } from '../lib/dom'
import { icon } from '../lib/icons'

export type MenuEntry = { label: string; icon?: string; onSelect: () => void; checked?: boolean; separated?: boolean }

export function openMenu(anchor: HTMLElement, entries: MenuEntry[]) {
  const menu = h('div', { popover: 'auto', class: 'menu', role: 'menu' })
  for (const e of entries) {
    if (e.separated) menu.append(h('hr', { class: 'menu-sep' }))
    menu.append(
      button(
        {
          class: 'menu-item',
          role: 'menuitemradio',
          'aria-checked': String(!!e.checked),
          onclick: () => {
            menu.hidePopover()
            e.onSelect()
          },
        },
        h('span', { class: 'check' }, e.checked ? icon('check') : null),
        e.icon ? icon(e.icon) : null,
        e.label,
      ),
    )
  }
  menu.addEventListener('toggle', (ev) => {
    if ((ev as ToggleEvent).newState === 'closed') menu.remove()
  })
  document.body.append(menu)
  const r = anchor.getBoundingClientRect()
  const gap = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--gap-sm')) || 8
  menu.style.top = `${r.bottom + gap}px`
  menu.style.right = `${document.documentElement.clientWidth - r.right}px`
  menu.showPopover()
}
