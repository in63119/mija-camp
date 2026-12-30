import { readDuo } from './duo.mjs'

// 캠핑 전날 두 팀 결과를 다시 여는 일정 파일(RFC 5545). DOM을 쓰지 않는다.
const MINUTE = 6e4
const HOUR = 60 * MINUTE
const encoder = new TextEncoder()

// 시작일의 UTC 자정. 한국 시각으로는 그날 오전 9시다. 없는 날짜는 null이다.
function dayOf(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const day = Date.parse(date + 'T00:00:00Z')
  return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === date ? day : null
}

// 사이트 첫 화면과 두 팀 결과로만 된 링크의 fragment. 계정·경로·검색어가 붙으면 null이다.
function resultOf(url) {
  if (typeof url !== 'string') return null
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  const { protocol, origin, hash } = parsed
  // 파서가 줄바꿈 등을 지우고 받아 주므로 원문과 똑같은지 확인한다.
  if (!['http:', 'https:'].includes(protocol) || `${origin}/${hash}` !== url) return null
  return readDuo(hash)?.b ? hash : null
}

const stamp = (time) => new Date(time).toISOString().replace(/[-:]|\.\d{3}/g, '')
const text = (value) => value.replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n')

// 한 줄은 UTF-8 75바이트까지다. 글자 중간에서는 자르지 않는다.
function fold(line) {
  let folded = ''
  let size = 0
  for (const char of line) {
    const bytes = encoder.encode(char).length
    if (size + bytes > 75) {
      folded += '\r\n '
      size = 1
    }
    folded += char
    size += bytes
  }
  return folded
}

// 전날 오전 9시(KST)에 알린다. 이미 지났으면 파일을 추가할 시간을 두고 10분 뒤 이후의
// 첫 5분 단위 시각으로 잡는다. 그 시각이 전날을 넘기거나 시작일이 오늘 이전이면 null이다.
export function reminder(date, url, now = new Date()) {
  const day = dayOf(date)
  const hash = resultOf(url)
  const time = now instanceof Date ? now.getTime() : NaN
  if (day === null || !hash || !Number.isFinite(time)) return null
  const nine = day - 24 * HOUR
  const soon = Math.ceil((time + 10 * MINUTE) / (5 * MINUTE)) * 5 * MINUTE
  const at = time < nine ? nine : soon
  // 시작일 0시(KST)
  if (at >= day - 9 * HOUR) return null
  const title = '내일 캠핑, 두 팀 자리 다시 확인하기'
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//mija-camping//duo reminder//KO',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    // 날짜와 두 팀 조건만으로 정해져, 다시 받아도 같은 일정이다.
    `UID:${date}-${hash.slice(1)}@mija-camping`,
    `DTSTAMP:${stamp(time)}`,
    `DTSTART:${stamp(at)}`,
    'DURATION:PT15M',
    `SUMMARY:${text(title)}`,
    `DESCRIPTION:${text(`출발 전에 운영 수칙과 예약 내역을 다시 확인하세요.\n${url}`)}`,
    `URL:${url}`,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${text(title)}`,
    'TRIGGER:PT0S',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.map((line) => fold(line) + '\r\n').join('')
}
