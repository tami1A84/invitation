// 開いた招待状の共有アルバムと投票（pattern.invitation）。どちらも招待状と同じく公開。
// アルバム：主催者・招待した人・出欠を答えた人が写真を足せる。出すのも、その人たちの写真だけ。
// 投票：NIP-88。押すと、その答えを署名して送る。1人1票（あとから変えられる）。

import { button, h } from '../lib/dom'
import { icon } from '../lib/icons'
import type { CalEvent } from '../lib/nip52'
import { albumPhotos, tally, type AlbumPhoto, type Poll } from '../lib/extras'
import { sign } from '../lib/keys'
import { addPhoto, isBlocked, removePhoto, serverList, state, vote } from '../lib/store'
import { authorize, prepareFile, putFile, uploadErrorText } from '../lib/upload'
import { isUserCancel, nameOf, openSheet } from './common'

/** 写真を送っている招待状（画面を描き直しても、送っている間は押せないままにする） */
const sending = new Set<string>()
const lastError = new Map<string, string>()

function contributors(ev: CalEvent): Set<string> {
  const s = new Set([ev.pubkey, ...ev.participants.map((p) => p.pubkey)])
  for (const g of state.guests.get(ev.coord) ?? []) if (g.status) s.add(g.pubkey)
  return s
}

export function canAddPhotos(ev: CalEvent): boolean {
  return !!state.me && contributors(ev).has(state.me)
}

export function albumCard(ev: CalEvent, onSignIn?: () => void): HTMLElement {
  const photos = albumPhotos(state.photos.get(ev.coord) ?? [], new Set([...contributors(ev)].filter((p) => !isBlocked(p))))
  const input = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'visually-hidden', tabindex: '-1', 'aria-hidden': 'true' }) as HTMLInputElement
  const error = h('p', { class: 'field-error', role: 'alert' }, lastError.get(ev.coord) ?? '')
  const busy = sending.has(ev.coord)
  const add = button({ class: 'pill', disabled: busy }, busy ? '写真を送っています…' : '写真を追加')
  add.addEventListener('click', () => (onSignIn ? onSignIn() : input.click()))
  input.addEventListener('change', async () => {
    const files = [...(input.files ?? [])].slice(0, 20)
    input.value = ''
    if (!files.length) return
    lastError.delete(ev.coord)
    sending.add(ev.coord)
    add.disabled = true
    add.textContent = '写真を送っています…'
    try {
      for (const f of files) {
        const prepared = await prepareFile(f)
        const auth = await authorize(prepared, { sign })
        await addPhoto(ev, await putFile(prepared, auth, { sign, serverList }))
      }
    } catch (e) {
      if (!isUserCancel(e)) lastError.set(ev.coord, (e as { code?: string })?.code ? uploadErrorText(e) : '写真を足せませんでした。もう一度お試しください。')
    } finally {
      sending.delete(ev.coord)
      // 描き直しで、送れた写真と、送れなかった理由を出す
      state.photos.set(ev.coord, [...(state.photos.get(ev.coord) ?? [])])
      add.disabled = false
      add.textContent = '写真を追加'
      error.textContent = lastError.get(ev.coord) ?? ''
    }
  })
  const mayAdd = onSignIn || canAddPhotos(ev)
  return h(
    'section',
    { class: 'glass-card centered album' },
    h('h2', { class: 'block-title' }, icon('album'), '共有アルバム'),
    photos.length
      ? h(
          'ul',
          { class: 'album-grid' },
          photos.map((p) =>
            h(
              'li',
              {},
              button(
                { class: 'album-thumb', 'aria-label': `${nameOf(p.pubkey)}の写真`, onclick: () => openPhoto(ev, p) },
                h('img', { src: p.thumb ?? p.url, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' }),
              ),
            ),
          ),
        )
      : null,
    error,
    mayAdd ? add : null,
    mayAdd ? h('p', { class: 'footnote' }, '写真は公開されます。') : null,
    input,
  )
}

function openPhoto(ev: CalEvent, p: AlbumPhoto) {
  const s = openSheet({ title: nameOf(p.pubkey), class: 'photo-sheet' })
  const error = h('p', { class: 'sheet-error', role: 'alert' })
  s.body.append(h('img', { class: 'photo-full', src: p.url, alt: '', decoding: 'async', referrerpolicy: 'no-referrer' }), error)
  if (p.pubkey === state.me) {
    const remove = button({ class: 'secondary destructive' }, '写真を外す')
    remove.addEventListener('click', async () => {
      remove.disabled = true
      try {
        await removePhoto(ev, p)
        s.close()
      } catch (e) {
        if (!isUserCancel(e)) error.textContent = '外せませんでした。もう一度お試しください。'
        remove.disabled = false
      }
    })
    s.body.append(remove)
  }
}

export function pollCard(poll: Poll, onSignIn?: () => void): HTMLElement {
  const t = tally(poll, state.votes.get(poll.id) ?? [], state.me)
  const max = Math.max(1, ...t.counts.values())
  const closed = !!poll.endsAt && poll.endsAt < Date.now() / 1000
  const error = h('p', { class: 'field-error', role: 'alert' })
  const list = h(
    'ul',
    { class: 'poll-options', role: 'group', 'aria-label': poll.question },
    poll.options.map((o) => {
      const on = t.mine.includes(o.id)
      const n = t.counts.get(o.id) ?? 0
      const b = button(
        { class: `poll-option${on ? ' on' : ''}`, 'aria-pressed': String(on), disabled: closed },
        h('span', { class: 'poll-bar', style: `--share: ${n / max}` }),
        h('span', { class: 'poll-label' }, on ? icon('check') : null, o.label),
        h('span', { class: 'poll-count' }, `${n}票`),
      )
      b.addEventListener('click', async () => {
        if (onSignIn) return onSignIn()
        error.textContent = ''
        const next = poll.multiple ? (on ? t.mine.filter((x) => x !== o.id) : [...t.mine, o.id]) : on ? [] : [o.id]
        for (const x of list.querySelectorAll('button')) x.disabled = true
        try {
          await vote(poll, next)
        } catch (e) {
          if (!isUserCancel(e)) error.textContent = '送れませんでした。もう一度お試しください。'
          for (const x of list.querySelectorAll('button')) x.disabled = false
        }
      })
      return h('li', {}, b)
    }),
  )
  return h(
    'section',
    { class: 'glass-card poll' },
    h('h2', { class: 'block-title' }, icon('poll'), '投票'),
    h('p', { class: 'poll-question' }, poll.question),
    list,
    error,
    h('p', { class: 'poll-meta' }, `${t.voters}人が答えました${poll.multiple ? '・複数選べます' : ''}`),
  )
}
