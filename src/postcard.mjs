import { art } from './scenery.mjs'
import { palette } from './landscape.mjs'
import { ico, esc, link, button, stateName } from './view.mjs'
const pine = '#143e32',
  paper = '#fffaeb',
  rust = '#b34824'
const gearName = { tent: '텐트', camper: '캠핑카', caravan: '개인 카라반' }
function typography(ctx) {
  const font = (size, weight) => {
    ctx.font = `${weight} ${size}px -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`
  }
  function label(value, x, y, size, color = pine, weight = 750, max = 932) {
    ctx.fillStyle = color
    font(size, weight)
    while (ctx.measureText(value).width > max && size > 20) font(--size, weight)
    ctx.fillText(value, x, y, max)
  }
  function paragraph(value, top, room) {
    const words = value.split(' ')
    for (let size = 38; size >= 24; size--) {
      font(size, 560)
      const lines = ['']
      for (const word of words) {
        const next = (lines.at(-1) + ' ' + word).trim()
        if (ctx.measureText(next).width > 934) lines.push(word)
        else lines[lines.length - 1] = next
      }
      const gap = Math.round(size * 1.39)
      if (lines.length * gap <= room) {
        lines.forEach((l, i) => label(l, 74, top + i * gap, size, '#405447', 560))
        return
      }
    }
    throw Error('Long description')
  }
  return { label, paragraph }
}

function drawStamp(ctx, label, key, total) {
  ctx.save()
  ctx.translate(923, 141)
  ctx.rotate(0.15)
  ctx.strokeStyle = rust
  for (const r of [91, 80]) {
    ctx.lineWidth = r === 91 ? 5 : 2
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.textAlign = 'center'
  label('MIJA', 0, -38, 22, rust, 800)
  ctx.fillStyle = rust
  for (const [x, y, a, b, t] of [
    [-32, -12, 8, 12, -0.45],
    [-12, -21, 9, 12, -0.15],
    [10, -21, 9, 12, 0.21],
    [30, -12, 8, 12, 0.45],
    [0, 9, 24, 16, 0],
    [0, 0, 14, 10, 0],
  ]) {
    ctx.beginPath()
    ctx.ellipse(x, y, a, b, t, 0, Math.PI * 2)
    ctx.fill()
  }
  label(`${key} / ${total}`, 0, 57, 24, rust, 800)
  ctx.restore()
}

// 세로 배치. 밤바다 띠가 있으면 여백을 줄여 1041~1193을 비운다.
// room은 24px 네 줄(132px)보다 커야 설명 수용량이 줄지 않는다.
const usual = { lift: 0, art: 259, status: 752, title: 908, text: 978, room: 163, rule: 1154, tags: 1125 }
const compact = { lift: 22, art: 222, status: 670, title: 813, text: 879, room: 140, rule: 1020, tags: 1020 }

// 7번 후보 엽서에만 그리는 밤바다 띠. 글자는 x 74~1006 안에 둔다.
function drawNight(ctx, label, { key, notes }) {
  const top = 1045,
    navy = '#10264a',
    yellow = '#ffd75e'
  const dot = (x, y, r, color) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = navy
  ctx.beginPath()
  ctx.moveTo(0, 1193)
  ctx.lineTo(0, top)
  for (let x = 0; x < 1080; x += 60) ctx.quadraticCurveTo(x + 30, top + (x % 120 ? 8 : -8), x + 60, top)
  ctx.lineTo(1080, 1193)
  ctx.closePath()
  ctx.fill()
  for (const [x, y] of [
    [132, 1057],
    [348, 1055],
    [571, 1058],
    [806, 1055],
    [968, 1058],
  ])
    dot(x, y, 2, '#ffe9a3')
  dot(1040, 1082, 13, yellow)
  dot(1046, 1077, 12, navy)
  const shift = notes.length > 1 ? 0 : 14
  label(key, 74, 1099 + shift, 40, yellow, 850)
  notes.forEach((v, i) => label(v, 74, 1139 + shift + i * 34, 26, '#e6edf8', 650))
}

// tags: 표시하기로 한 반려견별 이름과 체중. 모두 숨기면 빈 배열이다.
async function postcard(
  { c, gear, pitch, state, detail, week, model, count, total, night },
  tags,
  heading,
  active,
) {
  const at = night ? compact : usual
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1350
  const ctx = canvas.getContext('2d')
  const { label, paragraph } = typography(ctx)
  const tone = { block: '#a83e20', pass: '#176145', check: '#875312' }[state]
  const rect = (x, y, w, h, r, color) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.fill()
  }
  rect(0, 0, 1080, 1350, 0, paper)
  rect(0, 0, 1080, 18, 0, tone)
  ctx.save()
  ctx.translate(0, -at.lift)
  label('미자는 7번까지', 68, 105, 37, rust, 850)
  label('·   ' + palette(c.key).label, 316, 104, 32, '#776b57', 650, 468)
  label(c.name, 64, 207, 78, pine, 900, 732)
  drawStamp(ctx, label, c.key, total)
  ctx.restore()
  const svg = art(gear, pitch, state, c.key, 'print').replace('<svg ', '<svg width="2400" height="990" ')
  const img = new Image()
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  await img.decode()
  if (!active()) return
  if (night) {
    // 비율은 그대로 두고 위쪽 18px만 가린다.
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, at.art, 1080, 428)
    ctx.clip()
    ctx.drawImage(img, 0, at.art - 18, 1080, 446)
    ctx.restore()
  } else ctx.drawImage(img, 0, at.art, 1080, 446)
  const status = (pitch ? pitch + '번  ·  ' : '') + stateName[state]
  ctx.font = '800 34px -apple-system, sans-serif'
  const labelWidth = Math.ceil(ctx.measureText(status).width) + 62
  rect(68, at.status, labelWidth, 68, 34, tone)
  label(status, 99, at.status + 46, 34, paper, 800, labelWidth - 62)
  label(
    `${gearName[gear]}  ·  반려견 ${count}마리`,
    labelWidth + 156,
    at.status + 46,
    35,
    pine,
    750,
    842 - labelWidth,
  )
  label(detail[0], 69, at.title, 64, pine, 850)
  paragraph(detail[1], at.text, at.room)
  if (c.key === '01' && !tags.length)
    label('동반 수칙   중소형견 15kg 미만 · 한 자리 최대 2마리', 74, at.rule, 30, tone, 700)
  if (tags.length) {
    ctx.font = '650 30px -apple-system, sans-serif'
    if (ctx.measureText(tags.join('  ·  ')).width < 830)
      label(heading + '   ' + tags.join('  ·  '), 74, at.rule, 30, tone, 650)
    else {
      // 7번 후보는 최대 2마리라 띠가 있을 때는 한 줄로 끝난다.
      tags.forEach((v, i) =>
        label(v, 74 + (i % 2) * 474, at.tags + Math.floor(i / 2) * 36, 27, tone, 650, 452),
      )
    }
  }
  if (night) drawNight(ctx, label, night)
  ctx.setLineDash([12, 11])
  ctx.strokeStyle = '#baa98a'
  ctx.lineWidth = 3
  ctx.stroke(new Path2D('M0 1193H1080'))
  for (const x of [0, 1080]) {
    ctx.beginPath()
    ctx.arc(x, 1193, 24, 0, Math.PI * 2)
    ctx.fillStyle = tone
    ctx.fill()
  }
  label(`규정 확인 ${c.checked}   ·   실시간 잔여석은 예약처에서 확인하세요.`, 70, 1255, 31, pine, 700)
  label(`출처 GenRank.com   /   ${week} 주   /   ${model}`, 70, 1306, 29, '#686b54', 600)
  // Encode once for the preview and download. Creating the share file is optional.
  const png = canvas.toDataURL('image/png')
  if (!png.startsWith('data:image/png;base64,')) throw Error('No image')
  return png
}
function asFile(url, name) {
  const raw = atob(url.slice(url.indexOf(',') + 1))
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return new File([bytes], name, { type: 'image/png' })
}
const describe = ({ c, gear, pitch, count, state, detail, night }) =>
  [
    c.name,
    pitch ? pitch + '번' : '',
    stateName[state],
    gearName[gear],
    `반려견 ${count}마리`,
    ...detail,
    ...(night ? [night.key, ...night.notes] : []),
  ].join(' ')
function layout(info, lines, hasName = false) {
  const { c, pitch } = info
  return `<div class="mail">
  <div class="frame"><div class="print">
  <span id="preparing">엽서를 그리고 있어요…</span>
  <img hidden id="card-preview" width="1080" height="1350" alt="${esc(describe(info))}">
  </div></div>
  <div class="station">
  <h3>${esc(c.name)}${pitch ? ' ' + pitch + '번' : ''}</h3>
  ${hasName ? '<label class="opt"><input type="checkbox" id="show-name" autocomplete="off"> 엽서와 문구에 이름 표시</label>' : ''}
  <label class="opt"><input type="checkbox" id="show-weight" autocomplete="off"> 엽서와 문구에 체중 표시</label>
  <div class="delivery">
  <button id="save-card" type="button" class="primary" disabled>${ico('download')} PNG 저장</button>
  <button id="send-card" type="button" class="light" hidden>${ico('share')} 공유하기</button>
  <button id="retry-card" type="button" class="light" hidden>${ico('reset')} 다시 만들기</button>
  </div>
  <p role="status" id="card-status">1080 × 1350 이미지 준비 중</p>
  <div class="line excerpt"><b>동행자에게 보낼 문구</b>${link('공식 수칙', c.links[0][1])}</div>
  <textarea aria-label="복사할 문구" readonly rows="5">${esc(lines.join('\n'))}</textarea>
  ${button('copy', ico('copy') + ' 문구 복사', 'light')}
  <p role="status" id="copy-status"></p></div></div>`
}

// One owner per dialog. Only a matching revision can publish an encoded image.
// Sharing is a separate, explicit gesture and never triggers a fallback download.
let sharing
// make(showName) builds the card facts and message with or without the dog's name.
function mountCard(dialog, make, { names, weights }, sync, onEdit) {
  const $ = (id) => dialog.querySelector('#' + id)
  const { info: base } = make(false)
  const preview = $('card-preview'),
    option = $('show-weight'),
    nameOption = $('show-name'), // 이름을 적은 프로필에만 있다
    options = [option, nameOption].filter(Boolean),
    save = $('save-card'),
    send = $('send-card'),
    retry = $('retry-card'),
    status = $('card-status'),
    message = dialog.querySelector('textarea')
  const alt = preview.alt
  const filename = `mija-${base.c.key}${base.pitch ? '-' + base.pitch : ''}.png`
  let revision = 0,
    url = '',
    file = null,
    timeout
  // storage 알림이 늦거나 누락돼도 미리보기 게시와 파일 전달 직전에 저장값을 대조한다.
  const owns = (token) => revision === token && dialog.open && preview.isConnected && !sync()
  function reset() {
    clearTimeout(timeout)
    revision++
    save.disabled = true
    send.hidden = true
    retry.hidden = true
    preview.hidden = true
    preview.removeAttribute('src')
    preview.alt = alt
    url = ''
    file = null
  }
  function failed(token) {
    if (!owns(token)) return
    reset()
    $('preparing').textContent = '그림을 만들지 못했어요.'
    status.textContent = '다시 만들거나 아래 문구를 복사해 주세요.'
    retry.hidden = false
  }
  async function prepare() {
    if (!owns(revision)) return
    reset()
    const token = revision,
      included = option.checked,
      showName = Boolean(nameOption?.checked)
    const { info, lines } = make(showName)
    const tags = weights
      .map((v, i) => [showName && names[i], included && v + 'kg'].filter(Boolean).join(' '))
      .filter(Boolean)
    const prefix = tags.length ? `반려견 ${showName ? '' : '체중 '}${tags.join(' · ')}\n` : ''
    message.value = prefix + lines.join('\n')
    preview.alt = prefix + describe(info)
    $('preparing').textContent = '엽서를 그리고 있어요…'
    status.textContent = '1080 × 1350 이미지 준비 중'
    try {
      timeout = setTimeout(() => failed(token), 8000)
      const src = await postcard(info, tags, showName ? '반려견' : '체중', () => owns(token))
      if (!owns(token)) return
      url = src
      preview.src = url
      await preview.decode()
      if (!owns(token)) return
      clearTimeout(timeout)
      $('preparing').textContent = ''
      preview.hidden = false
      save.disabled = false
      status.textContent =
        '1080 × 1350 PNG · ' +
        (included ? '체중 포함' : '입력 체중 미표시') +
        (nameOption ? (showName ? ' · 이름 포함' : ' · 이름 미표시') : '')
      if (navigator.share && navigator.canShare) {
        try {
          file = asFile(url, filename)
          send.hidden = !navigator.canShare({ files: [file] })
          send.disabled = false
        } catch {
          send.hidden = true
        }
      }
    } catch {
      failed(token)
    }
  }
  save.onkeydown = (e) => {
    if (e.key === 'Enter' && e.repeat) e.preventDefault()
  }
  save.onclick = (e) => {
    if (e.detail > 1) return
    if (!owns(revision) || !url || save.disabled) return
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    status.textContent = '저장을 요청했어요. 다운로드 목록을 확인하세요.'
  }
  send.onclick = async () => {
    if (!owns(revision) || !file || send.hidden || send.disabled) return
    const token = revision
    if (sharing) {
      const waiting = '앞선 공유가 끝난 뒤 다시 눌러 주세요.'
      status.textContent = waiting
      await sharing.catch(() => {})
      if (owns(token) && status.textContent === waiting) status.textContent = '이제 다시 공유할 수 있어요.'
      return
    }
    send.disabled = true
    status.textContent = '공유 창을 열고 있어요.'
    try {
      sharing = navigator.share({ files: [file] })
      await sharing
      if (owns(token)) status.textContent = '기기의 공유 창에 엽서를 전달했어요.'
    } catch (e) {
      if (owns(token))
        status.textContent =
          e?.name === 'AbortError' ? '공유를 취소했어요.' : '공유할 수 없어요. PNG로 저장해 주세요.'
    } finally {
      sharing = null
      if (owns(token)) send.disabled = false
    }
  }
  for (const el of options) {
    el.checked = false
    el.onchange = () => {
      onEdit()
      prepare()
    }
  }
  retry.onclick = prepare
  prepare()
  return () => {
    reset()
    for (const el of options) el.checked = false
    message.value = ''
  }
}
export { layout, mountCard, gearName }
