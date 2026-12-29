const privateParameter =
  /token|signature|passw|session|secret|api[-_]?key|auth(?!ors?(?:$|[-_[]))|credential|saml|(?:^|[-_])(?:sig|jwt|key|email|pwd|code|state|sid|ticket|hmac|nonce|expires|policy|bearer)(?:$|[-_])/i

// For checks only, never for output. Bytes that are not UTF-8 (e.g. EUC-KR) stay escaped,
// but ASCII is still decoded so it cannot hide from the filters.
function decodeForCheck(value) {
  return value.replace(/(?:%[\da-f]{2})+/gi, (run) => {
    try {
      return decodeURIComponent(run)
    } catch {
      return run.replace(/%[0-7][\da-f]/gi, decodeURIComponent)
    }
  })
}

// A link may itself carry an encoded URL. Apply the same exclusions to its nested query.
function privateQuery(value) {
  for (let i = 0; i < 4; i++) {
    for (const match of value.matchAll(/(?:^|[?&;#])([^?&;#=]+)=/g))
      if (privateParameter.test(match[1].trim())) return true
    const decoded = decodeForCheck(value)
    if (decoded === value) return false
    value = decoded
  }
  return true
}

// Only keep usable public references from this response. Do not redistribute answer text,
// titles, credentials, tracking parameters, or treat a citation as a facility rule.
export function publicReferences(citations) {
  const urls = new Set()
  for (const ref of Array.isArray(citations) ? citations : []) {
    const value = typeof ref === 'string' ? ref : ref?.url
    if (typeof value !== 'string' || value.length > 2048 || !/^https:\/\//i.test(value)) continue
    try {
      const url = new URL(value)
      if (url.username || url.password || url.port ||
          !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname) ||
          /\.(?:local|localhost|internal|invalid|test|example|lan|home)$/i.test(url.hostname) ||
          /(?:^|\.)genrank\.com$/i.test(url.hostname)) continue
      url.hash = ''
      // Filter raw pairs: changing searchParams would re-encode the whole query as UTF-8.
      const pairs = url.search.slice(1).split('&')
      const naverCafe = /^(?:m\.)?cafe\.naver\.com$/.test(url.hostname)
      const kept = pairs.filter((pair) => {
        const [rawKey, ...rest] = pair.replace(/\+/g, ' ').split('=')
        const key = decodeForCheck(rawKey)
        if (/^(?:utm_|fbclid|gclid)/i.test(key)) return false
        // Naver Cafe puts a share signature in `art`; the post opens from the rest of the URL.
        if (naverCafe && /^art$/i.test(key)) return false
        if (privateParameter.test(key) ||
            privateQuery(rawKey + '=') ||
            privateQuery(decodeForCheck(rest.join('='))))
          throw new Error('Private link')
        return true
      })
      if (kept.length < pairs.length) url.search = kept.length ? `?${kept.join('&')}` : ''
      if (/grk_|[\r\n\x00]/i.test(decodeForCheck(url.href))) continue
      urls.add(url.href)
    } catch {
      // Malformed or private citations are not links for readers.
    }
    if (urls.size >= 20) break
  }
  return [...urls]
}
