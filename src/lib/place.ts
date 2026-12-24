// 開催場所（pattern.editor・pattern.invitation）。場所の名前は NIP-52 の location、地図の位置は g タグ（geohash）。
// Apple マップは、開発者登録なしで使える maps.apple.com のリンクだけ（MapKit JS は使わない）。DOM に触れない。

const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz'

export interface Geo {
  lat: number
  lng: number
}

export function geohashEncode({ lat, lng }: Geo, precision = 9): string {
  let out = ''
  let bits = 0
  let ch = 0
  let even = true
  const la = [-90, 90]
  const lo = [-180, 180]
  while (out.length < precision) {
    const r = even ? lo : la
    const v = even ? lng : lat
    const mid = (r[0]! + r[1]!) / 2
    if (v >= mid) {
      ch = (ch << 1) | 1
      r[0] = mid
    } else {
      ch <<= 1
      r[1] = mid
    }
    even = !even
    if (++bits === 5) {
      out += BASE32[ch]
      bits = 0
      ch = 0
    }
  }
  return out
}

export function geohashDecode(hash: string): Geo | null {
  if (!/^[0-9b-hjkmnp-z]{4,12}$/.test(hash)) return null
  let even = true
  const la = [-90, 90]
  const lo = [-180, 180]
  for (const c of hash) {
    const n = BASE32.indexOf(c)
    for (let i = 4; i >= 0; i--) {
      const r = even ? lo : la
      const mid = (r[0]! + r[1]!) / 2
      if ((n >> i) & 1) r[0] = mid
      else r[1] = mid
      even = !even
    }
  }
  return { lat: (la[0]! + la[1]!) / 2, lng: (lo[0]! + lo[1]!) / 2 }
}

/** g タグのうち、いちばん細かいもの。 */
export function geoOf(ev: { tags: string[][] }): Geo | null {
  const g = ev.tags
    .filter((t) => t[0] === 'g' && typeof t[1] === 'string')
    .map((t) => t[1]!)
    .sort((a, b) => b.length - a.length)[0]
  return g ? geohashDecode(g) : null
}

const num = (v: string | null, max: number) => {
  const n = Number(v)
  return v !== null && v.trim() !== '' && Number.isFinite(n) && Math.abs(n) <= max ? n : null
}

/**
 * Apple マップで「共有」→「コピー」したリンクを読む（maps.apple.com の ll・q・address・name）。
 * 名前と位置が分かれば返す。Apple マップのリンクでなければ null。
 */
export function parseAppleMapsLink(text: string): { name: string; geo: Geo | null } | null {
  let u: URL
  try {
    u = new URL(text.trim())
  } catch {
    return null
  }
  if (u.protocol !== 'https:' || !/^(maps\.apple\.com|maps\.apple)$/.test(u.hostname)) return null
  const p = u.searchParams
  const ll = (p.get('ll') ?? p.get('coordinate') ?? '').split(',')
  const lat = num(ll[0] ?? null, 90)
  const lng = num(ll[1] ?? null, 180)
  const name = (p.get('q') ?? p.get('name') ?? p.get('address') ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)
  if (!name && lat === null) return null
  return { name, geo: lat !== null && lng !== null ? { lat, lng } : null }
}

/** 招待状の場所を Apple マップで開くリンク。iPhone の Safari では「マップ」が開く。 */
export function appleMapsUrl(name: string, geo: Geo | null): string {
  const p = new URLSearchParams()
  if (name) p.set('q', name)
  if (geo) p.set('ll', `${geo.lat.toFixed(6)},${geo.lng.toFixed(6)}`)
  return `https://maps.apple.com/?${p.toString()}`
}
