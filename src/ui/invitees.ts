// 招待する人を選ぶ部品（pattern.editor、pattern.people）。選んだ人の行と、名前・Nostr ID・アドレスで探す欄。
// 書く画面と、招待するシートの両方で使う。動きは「カレンダー」の参加依頼受信者と同じ。

import { button, h, replaceChildren } from '../lib/dom'
import { shortNpub } from '../lib/format'
import { icon } from '../lib/icons'
import { parseAddress, pubkeyFromText, resolveAddress, searchPeople } from '../lib/people'
import { candidates, loadNames, state } from '../lib/store'
import { avatar, nameOf } from './common'

export interface Picker {
  el: HTMLElement
  /** 選んだ人（並びは選んだ順） */
  people: string[]
}

export function inviteePicker(initial: string[], onChange: () => void = () => {}): Picker {
  const people = [...initial]
  const chosen = h('ul', { class: 'chosen', 'aria-label': '招待する人' })
  const who = h('input', {
    class: 'composer-field who',
    type: 'search',
    placeholder: '名前・Nostr ID・アドレス',
    'aria-label': '招待する人を追加',
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    enterkeyhint: 'done',
  }) as HTMLInputElement
  const suggestions = h('ul', { class: 'suggestions', role: 'listbox', 'aria-label': '候補' })
  const error = h('p', { class: 'field-error', role: 'alert' })
  let lookup = 0

  const add = (pk: string) => {
    error.textContent = ''
    if (pk === state.me) return void (error.textContent = 'ご自身は入れられません。')
    if (!people.includes(pk)) people.push(pk)
    void loadNames([pk])
    who.value = ''
    paint()
    onChange()
  }
  const row = (label: (Element | string)[], onPick: () => void) => {
    const b = button({ class: 'suggestion', role: 'option' }, ...label)
    // フォーカスを入力欄に残したまま選ぶ（キーボードが閉じて開くのを防ぐ）
    b.addEventListener('pointerdown', (e) => e.preventDefault())
    b.addEventListener('click', onPick)
    return h('li', {}, b)
  }
  const paintSuggestions = () => {
    const q = who.value.trim()
    const rows: HTMLElement[] = []
    const direct = pubkeyFromText(q)
    if (direct) rows.push(row([avatar(direct), h('span', { class: 'person-name' }, nameOf(direct))], () => add(direct)))
    else if (parseAddress(q))
      rows.push(
        row([icon('search'), h('span', { class: 'person-name' }, `${q} を探す`)], async () => {
          const n = ++lookup
          error.textContent = ''
          const pk = await resolveAddress(q)
          if (n !== lookup) return
          if (pk) add(pk)
          else error.textContent = 'このアドレスの人は見つかりませんでした。'
        }),
      )
    else
      for (const pk of searchPeople(q, candidates(), state.names, new Set(people))) {
        const addr = state.names.get(pk)?.nip05
        rows.push(
          row(
            [avatar(pk), h('span', { class: 'person-name' }, nameOf(pk)), h('span', { class: 'person-role' }, addr ? addr.replace(/^_@/, '') : shortNpub(pk))],
            () => add(pk),
          ),
        )
      }
    replaceChildren(suggestions, rows)
    suggestions.hidden = !rows.length
  }
  const paint = () => {
    replaceChildren(
      chosen,
      people.map((pk) => {
        const remove = button({ class: 'round quiet', 'aria-label': `${nameOf(pk)}を外す` }, icon('close'))
        remove.addEventListener('click', () => {
          people.splice(people.indexOf(pk), 1)
          paint()
          onChange()
        })
        return h('li', { class: 'person-row' }, avatar(pk), h('span', { class: 'person-name' }, nameOf(pk)), remove)
      }),
    )
    chosen.hidden = !people.length
    paintSuggestions()
  }
  who.addEventListener('focus', () => void loadNames(candidates().slice(0, 400)).then(paintSuggestions))
  who.addEventListener('input', () => {
    error.textContent = ''
    paintSuggestions()
  })
  who.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return
    e.preventDefault()
    suggestions.querySelector<HTMLButtonElement>('.suggestion')?.click()
  })
  paint()
  void loadNames(people)
  return { el: h('div', { class: 'picker' }, chosen, h('div', { class: 'who-row' }, icon('person'), who), suggestions, error), people }
}
