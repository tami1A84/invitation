// 新しい招待状・招待状を編集（pattern.editor）。画面いっぱいの便箋の上に、招待状そのものを書く。
// 上に背景の写真と便箋、ガラスの面にタイトル・日時・場所、主催と説明、リンク。日付と時刻は Safari の入力欄（OSのホイール）。

import { button, h, replaceChildren } from '../lib/dom'
import { addDaysUTC, dayStart, fromLocalInput, keyOf, localTimeZone, parseKey, toLocalInput } from '../lib/dates'
import { httpsOnly } from '../lib/format'
import { icon } from '../lib/icons'
import type { CalEvent, Draft } from '../lib/nip52'
import { imageOf, STATIONERY, STATIONERY_LABEL, stationeryOf, type Stationery } from '../lib/invite'
import { authorize, prepareFile, putFile, uploadErrorText, type PreparedFile } from '../lib/upload'
import { sign } from '../lib/keys'
import { saveInvitation, serverList, StaleError, state } from '../lib/store'
import { avatar, isUserCancel, nameOf, openSheet } from './common'
import { inviteePicker } from './invitees'

export function openEditor(opts: { prev?: CalEvent; onSaved: (ev: CalEvent) => void }) {
  const prev = opts.prev
  const allDay = prev?.allDay ?? false
  // 開始の初期値：次の土曜の18時。終了は2時間後
  const now = new Date()
  const sat = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((6 - now.getDay() + 7) % 7 || 7), 18)
  let start = prev && !prev.allDay ? prev.start! : Math.floor(sat.getTime() / 1000)
  let end = prev && !prev.allDay ? (prev.end ?? prev.start! + 7200) : start + 7200
  let startDate = prev?.allDay ? prev.startDate! : keyOf(start)
  let endDate = prev?.allDay ? addDaysUTC(prev.endDate!, -1) : keyOf(end - 1)
  let stationery: Stationery = prev ? stationeryOf(prev) : 'paper'
  const label = prev ? '招待状を編集' : '新しい招待状'

  const cancel = button({ class: 'glass-button', 'aria-label': 'キャンセル' }, icon('close'))
  const save = button({ class: 'glass-button', 'aria-label': prev ? '完了' : '作成', disabled: !prev }, icon('check'))
  const head = h('div', { class: 'sheet-head composer-head' }, cancel, h('span', { class: 'title' }, ''), save)
  const s = openSheet({ head, label, class: 'composer' })
  // 画面の外の地（ホーム画面アプリで下に出る隙間）も便箋の色にする。閉じたら元に戻す
  const root = document.documentElement
  const paintStationery = () => {
    s.dialog.dataset.stationery = stationery
    root.dataset.stationery = stationery
  }
  paintStationery()
  void s.closed.then(() => {
    // 閉じたあとに開いた画面（保存して開いた招待状など）の便箋に合わせる
    const st = document.querySelector('#app > .screen')?.getAttribute('data-stationery')
    if (st) root.dataset.stationery = st
    else delete root.dataset.stationery
  })
  cancel.addEventListener('click', () => s.close())

  const title = h('textarea', {
    class: 'composer-title',
    placeholder: 'タイトル',
    'aria-label': 'タイトル',
    rows: '1',
    enterkeyhint: 'next',
    autocomplete: 'off',
  }) as HTMLTextAreaElement
  title.value = prev?.title ?? ''
  const place = h('input', { class: 'composer-field', placeholder: '場所', 'aria-label': '場所', autocomplete: 'off', enterkeyhint: 'done' }) as HTMLInputElement
  place.value = prev?.location ?? ''
  const startIn = h('input', { class: 'when', 'aria-label': '開始', type: allDay ? 'date' : 'datetime-local' }) as HTMLInputElement
  const endIn = h('input', { class: 'when', 'aria-label': '終了', type: allDay ? 'date' : 'datetime-local' }) as HTMLInputElement
  const endError = h('p', { class: 'field-error', role: 'alert' })
  const error = h('p', { class: 'sheet-error', role: 'alert' })

  // 便箋：画面いっぱいの地がその色になる
  const swatches = h(
    'div',
    { class: 'glass-capsule swatches', role: 'radiogroup', 'aria-label': '便箋' },
    STATIONERY.map((k) => {
      const input = h('input', { type: 'radio', name: 'stationery', value: k, class: 'swatch', 'data-stationery': k, 'aria-label': STATIONERY_LABEL[k] }) as HTMLInputElement
      input.checked = k === stationery
      input.addEventListener('change', () => {
        stationery = k
        paintStationery()
      })
      return input
    }),
  )

  // 背景の写真：選んだら描き直して位置情報を消し、作成・完了を押したときに Blossom へ送る（公開）
  const prevImage = prev ? imageOf(prev) : null
  let image: string | null = prevImage
  let chosen: PreparedFile | null = null
  let preview: string | null = null
  const photoInput = h('input', { type: 'file', accept: 'image/*', class: 'visually-hidden', tabindex: '-1', 'aria-hidden': 'true' }) as HTMLInputElement
  const photoError = h('p', { class: 'field-error', role: 'alert' })
  const photoSlot = h('div', { class: 'photo-slot' })
  const paintPhoto = () => {
    const src = preview ?? image
    if (!src) {
      replaceChildren(photoSlot, button({ class: 'pill glass-pill', onclick: () => photoInput.click() }, icon('photo'), '写真を追加'))
      return
    }
    const change = button({ class: 'pill glass-pill', onclick: () => photoInput.click() }, '写真を変更')
    const remove = button({ class: 'glass-button', 'aria-label': '写真を外す' }, icon('close'))
    remove.addEventListener('click', () => {
      chosen = null
      if (preview) URL.revokeObjectURL(preview)
      preview = null
      image = null
      paintPhoto()
    })
    replaceChildren(
      photoSlot,
      h('figure', { class: 'photo' }, h('img', { src, alt: '', referrerpolicy: 'no-referrer', decoding: 'async' }), h('div', { class: 'photo-tools' }, change, remove)),
    )
  }
  photoInput.addEventListener('change', async () => {
    photoError.textContent = ''
    const f = photoInput.files?.[0]
    photoInput.value = ''
    if (!f) return
    try {
      chosen = await prepareFile(f)
      if (preview) URL.revokeObjectURL(preview)
      preview = URL.createObjectURL(chosen.blob)
    } catch (e) {
      photoError.textContent = uploadErrorText(e)
    }
    paintPhoto()
  })
  void s.closed.then(() => preview && URL.revokeObjectURL(preview))
  paintPhoto()

  // 説明：押したら入力欄が開く（すでにあれば開いたまま）
  const notes = h('textarea', { class: 'composer-notes', placeholder: '説明', 'aria-label': '説明', rows: '3' }) as HTMLTextAreaElement
  notes.value = prev?.content ?? ''
  const notesSlot = h('div', { class: 'notes-slot' })
  const openNotes = () => {
    replaceChildren(notesSlot, notes)
    notes.focus()
  }
  if (notes.value) replaceChildren(notesSlot, notes)
  else replaceChildren(notesSlot, button({ class: 'pill', onclick: openNotes }, '説明を追加'))

  // リンク：https だけ（foundation.family）
  const links = prev?.links.slice() ?? []
  const linkList = h('ul', { class: 'link-fields' })
  const linkError = h('p', { class: 'field-error', role: 'alert' })
  const paintLinks = () => {
    replaceChildren(
      linkList,
      links.map((u, i) => {
        const input = h('input', { class: 'composer-field', type: 'url', inputmode: 'url', value: u, placeholder: 'https://', 'aria-label': 'リンク', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' }) as HTMLInputElement
        input.addEventListener('input', () => {
          links[i] = input.value
          check()
        })
        return h('li', {}, input, button({ class: 'round quiet', 'aria-label': 'リンクを削除', onclick: () => (links.splice(i, 1), paintLinks(), check()) }, icon('close')))
      }),
    )
  }
  const addLink = button({ class: 'pill' }, 'リンクを追加')
  addLink.addEventListener('click', () => {
    if (links.length >= 10) return
    links.push('')
    paintLinks()
    linkList.querySelector<HTMLInputElement>('li:last-child input')?.focus()
  })

  // 招待する人：選んだ人は p タグになり、その人の「カレンダー」に出席依頼として届く
  const picker = inviteePicker((prev?.participants ?? []).map((p) => p.pubkey).filter((p) => p !== prev?.pubkey))

  const valid = () => (allDay ? endDate >= startDate : end >= start)
  const cleanLinks = () => links.map((u) => u.trim()).filter(Boolean)
  const linksOk = () => cleanLinks().every((u) => httpsOnly(u))
  const check = () => {
    endError.textContent = valid() ? '' : '終了は開始のあとにしてください。'
    linkError.textContent = linksOk() ? '' : 'リンクは https で始まるものだけ使えます。'
    save.disabled = !title.value.trim() || !valid() || !linksOk()
  }
  const paint = () => {
    startIn.value = allDay ? startDate : toLocalInput(start)
    endIn.value = allDay ? endDate : toLocalInput(end)
    check()
  }
  startIn.addEventListener('change', () => {
    if (allDay) {
      if (!parseKey(startIn.value)) return paint()
      const span = Math.round((dayStart(endDate) - dayStart(startDate)) / 86400)
      startDate = startIn.value
      endDate = addDaysUTC(startDate, Math.max(0, span))
    } else {
      const v = fromLocalInput(startIn.value)
      if (v === null) return paint()
      const len = end - start
      start = v
      end = v + Math.max(0, len) // 長さを保って終了も動かす
    }
    paint()
  })
  endIn.addEventListener('change', () => {
    if (allDay) {
      if (parseKey(endIn.value)) endDate = endIn.value
    } else {
      const v = fromLocalInput(endIn.value)
      if (v !== null) end = v
    }
    paint()
  })
  // 1行で始まり、長い名前は折り返して伸びる（field-sizing がない Safari の代わり）
  const grow = () => {
    if (CSS.supports?.('field-sizing', 'content')) return
    title.style.height = 'auto'
    title.style.height = `${title.scrollHeight}px`
  }
  title.addEventListener('input', () => (grow(), check()))
  requestAnimationFrame(grow)
  title.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') (e.preventDefault(), place.focus())
  })

  save.addEventListener('click', async () => {
    error.textContent = ''
    if (save.disabled) return
    const draft: Draft = {
      title: title.value,
      location: place.value,
      content: notes.value,
      allDay,
      ...(allDay ? { startDate, endDate: addDaysUTC(endDate, 1) } : { start, end: end > start ? end : undefined, tzid: localTimeZone() }),
    }
    save.disabled = true
    try {
      // 写真：署名を先に（押した処理の中で Face ID が出る）、それから送る。送れたら覚え、やり直しで送り直さない
      if (chosen) {
        const auth = await authorize(chosen, { sign })
        try {
          image = (await putFile(chosen, auth, { sign, serverList })).url
          chosen = null
        } catch (e) {
          throw Object.assign(new Error('upload'), { upload: e })
        }
      }
      const imageChange = image === prevImage && prev ? undefined : image
      const ev = await saveInvitation(draft, stationery, cleanLinks().map((u) => httpsOnly(u)!), prev, picker.people, imageChange)
      s.close()
      opts.onSaved(ev)
    } catch (e) {
      const up = (e as { upload?: unknown }).upload
      if (up) error.textContent = uploadErrorText(up)
      else if (e instanceof StaleError) error.textContent = 'ほかの場所で変更されています。開き直してください。'
      else if (!isUserCancel(e)) error.textContent = '保存できませんでした。もう一度お試しください。'
      check()
    }
  })

  const me = state.me!
  s.body.append(
    h('div', { class: 'composer-hero' }, photoSlot, photoError, swatches, photoInput),
    error,
    h(
      'section',
      { class: 'glass-card' },
      title,
      h('div', { class: 'composer-when' }, h('label', { class: 'row' }, h('span', {}, '開始'), startIn), h('label', { class: 'row' }, h('span', {}, '終了'), endIn), endError),
      place,
    ),
    h('section', { class: 'glass-card centered' }, avatar(me), h('p', { class: 'host-line' }, `主催：${nameOf(me)}`), notesSlot),
    h('section', { class: 'glass-card' }, h('h2', { class: 'block-title' }, icon('person'), '招待する人'), picker.el),
    h('section', { class: 'glass-card centered' }, h('h2', { class: 'block-title' }, icon('link'), 'リンク'), linkList, linkError, addLink),
    h('p', { class: 'footnote' }, '招待状と、招待した人は公開されます。'),
  )
  paintLinks()
  paint()
}
