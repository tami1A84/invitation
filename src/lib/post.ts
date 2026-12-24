// 招待状を知らせるポスト（flow.publish）。kind:1。招待した人を NIP-27 の nostr:npub と p タグでメンションし、招待状のリンクを添える。
// 送るのは、ポストのシートで「ポストする」を押したときだけ。DOM に触れない。

import type { EventTemplate } from 'nostr-tools'
import { npubEncode } from 'nostr-tools/nip19'

const HEX64 = /^[0-9a-f]{64}$/

/** 本文：書いた文、空行、メンション（1行に並べる）、空行、招待状のリンク。 */
export function buildPost(message: string, mentions: string[], url: string, now = Math.floor(Date.now() / 1000)): EventTemplate {
  const people = [...new Set(mentions.filter((p) => HEX64.test(p)))]
  const parts = [message.trim(), people.map((p) => `nostr:${npubEncode(p)}`).join(' '), url].filter(Boolean)
  return {
    kind: 1,
    created_at: now,
    content: parts.join('\n\n'),
    tags: [...people.map((p) => ['p', p]), ['r', url]],
  }
}
