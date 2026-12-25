// @vitest-environment happy-dom
// ブロックした人（@twig のアプリで共通の一覧）からの招待状は出さない（pattern.home）。
import { beforeEach, describe, expect, it } from 'vitest'
import { candidates, invitationsList, start, state, unanswered } from '../src/lib/store'
import type { CalEvent, Rsvp, RsvpStatus } from '../src/lib/nip52'

const me = '1'.repeat(64)
const blocked = '2'.repeat(64)
const friend = '3'.repeat(64)
const hidden = '4'.repeat(64)

const event = (pubkey: string, d: string): CalEvent => ({
  coord: `31923:${pubkey}:${d}`, id: d, pubkey, kind: 31923, d, title: d, content: '', allDay: false,
  start: Date.now() / 1000 + 3600, participants: [{ pubkey: me }], links: [], created_at: 1, tags: [],
})
const answer = (e: CalEvent, status: RsvpStatus) => state.rsvps.set(e.coord, { status } as Rsvp)

beforeEach(() => {
  // 前に開いた一覧。公開の人（open）も、自分だけに見える部分の人（hidden）も、同じように隠す
  localStorage.setItem(`invitation:blocks:${me}`, JSON.stringify({ id: 'x', at: 1, open: [blocked], sealed: 's', read: 's', hidden: [hidden] }))
  start(me)
  state.events.clear()
  state.rsvps.clear()
  for (const e of [event(blocked, 'a'), event(hidden, 'b'), event(friend, 'c')]) state.events.set(e.coord, e)
})

describe('ブロックした人', () => {
  it('ホームにも、答えていない数にも出さない', () => {
    expect(invitationsList().map((e) => e.title)).toEqual(['c'])
    expect(unanswered().map((e) => e.title)).toEqual(['c'])
  })
  it('参加・未定と答えたものは残し、不参加のものは出さない', () => {
    answer(event(blocked, 'a'), 'accepted')
    answer(event(hidden, 'b'), 'declined')
    expect(invitationsList().map((e) => e.title)).toEqual(['a', 'c'])
  })
  it('招待する人の候補に出さない', () => {
    state.follows = [blocked, friend, hidden]
    expect(candidates()).toEqual([friend])
  })
})
