// 1つの招待状の .ics（カレンダーに追加）。RFC 5545。逃がし・折り返し・UID はカレンダーの src/lib/ics.ts と同じ：
// 同じ予定はカレンダーの照会カレンダーと同じ UID になり、iPhone のカレンダーで二重にならない。DOM に触れない。

import type { CalEvent } from './nip52'

export function escapeText(s: string): string {
  return s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n')
}

/** 75オクテットで折り返す（UTF-8 の文字の途中では切らない）。 */
export function fold(line: string): string {
  const enc = new TextEncoder()
  const out: string[] = []
  let cur = ''
  let bytes = 0
  let limit = 75
  for (const ch of line) {
    const n = enc.encode(ch).length
    if (bytes + n > limit) {
      out.push(cur)
      cur = ''
      bytes = 0
      limit = 74
    }
    cur += ch
    bytes += n
  }
  out.push(cur)
  return out.join('\r\n ')
}

const pad = (n: number) => String(n).padStart(2, '0')

export function utcStamp(sec: number): string {
  const d = new Date(sec * 1000)
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(
    d.getUTCMinutes(),
  )}${pad(d.getUTCSeconds())}Z`
}

export async function uidFor(coord: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(coord))
  const hex = [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `nostr-${hex.slice(0, 40)}@atwig.xyz`
}

export async function eventIcs(ev: CalEvent, url: string, now = Math.floor(Date.now() / 1000)): Promise<string> {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//@twig//Invitation//JA', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH']
  lines.push('BEGIN:VEVENT', `UID:${await uidFor(ev.coord)}`, `DTSTAMP:${utcStamp(now)}`)
  lines.push(`LAST-MODIFIED:${utcStamp(ev.created_at)}`, `SEQUENCE:${Math.max(0, ev.created_at)}`)
  if (ev.allDay) {
    lines.push(`DTSTART;VALUE=DATE:${ev.startDate!.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${ev.endDate!.replace(/-/g, '')}`)
  } else {
    lines.push(`DTSTART:${utcStamp(ev.start!)}`, ev.end ? `DTEND:${utcStamp(ev.end)}` : 'DURATION:PT0S')
  }
  lines.push(`SUMMARY:${escapeText(ev.title)}`)
  if (ev.location) lines.push(`LOCATION:${escapeText(ev.location)}`)
  const desc = [ev.summary, ev.content].filter(Boolean).join('\n\n')
  if (desc) lines.push(`DESCRIPTION:${escapeText(desc)}`)
  lines.push(`URL:${url}`, 'END:VEVENT', 'END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}
