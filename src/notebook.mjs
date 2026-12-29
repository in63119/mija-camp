import { busan, position } from './evidence.mjs'
import { provenance, recordSource, sourceNote } from './provenance.mjs'
import { button, esc, ico, link, modelName, shortWeek, source, titleOf } from './view.mjs'

const service = (entry) => esc(modelName(entry.row.model))
const label = (entry) => shortWeek(entry.row.week) + ' 주 ' + service(entry)
const proof = (entry, caption) =>
  provenance(entry.row, `${caption} · ${shortWeek(entry.row.week)} 주 ${modelName(entry.row.model)}`)

function firstRule(entry) {
  if (entry.state === 'empty') return '이 주에는 기록된 답변이 없어요.'
  if (entry.state === 'unextracted') return '답변에서 장소를 추출하지 못했어요.'
  if (!entry.first) return '첫 번째 장소는 추출 기록에 없어요.'
  const status =
    entry.facility?.kind === '금지'
      ? '일반 반려견 동반 금지'
      : entry.rank === 1
        ? '7번은 반려견 동반 가능'
        : '동반 수칙 확인 필요'
  return '첫 장소 · ' + esc(entry.first.name) + ' · ' + status
}

export function compareReadout(current, selected) {
  const line = (entry, caption) => `<div>
    <small>${caption} · ${label(entry)}</small><b>${position(entry)}</b>
  </div>`
  return `<div class="pairing">
    ${line(current, '기준')}${ico('arrow')}${line(selected, '비교')}
  </div>
  <p class="first-rule"><span class="sr">${label(selected)} </span>${firstRule(selected)}</p>`
}

// 고정된 비교 결과 안에 두면 좁은 화면에서 순위표를 가린다.
export const compareProofs = (current, selected) => proof(current, '기준') + proof(selected, '비교')

function shortcut({ peer }) {
  return peer
    ? button(
        'compare:' + peer.index,
        '같은 주 ' + service(peer) + ' 비교' + ico('arrow'),
        'compare-next',
        '',
        'aria-pressed="false"',
      )
    : ''
}

function matrix(data, rows, selected) {
  const models = [...new Set(rows.map((r) => r.row.model))]
  const dates = [...data.weeks].reverse()
  const cell = (model, week) => {
    const entry = rows.find((e) => e.row.week === week && e.row.model === model)
    if (!entry) return '<td><span aria-label="측정 기록 없음">·</span></td>'
    const text =
      entry.state === 'absent' ? '–' : (entry.rank ?? (entry.state === 'empty' ? '무응답' : '미추출'))
    const action = selected ? 'compare:' : 'row:'
    return `<td>${button(
      action + entry.index,
      text,
      entry.state,
      `${week} 주 ${modelName(model)} · 부산항 ${position(entry)} · ${selected ? '비교' : '답변 열기'}`,
      selected ? 'aria-pressed="' + (entry === selected) + '"' : '',
    )}</td>`
  }
  return `<table class="rank-table${selected ? '' : ' weekgrid'}">
    <caption>부산항이 나온 순서 <span>– 목록에 없음</span></caption>
    <thead><tr><th scope="col">서비스</th>${dates.map((w) => `<th scope="col">${shortWeek(w)}</th>`).join('')}</tr></thead>
    <tbody>${models.map((m) => `<tr><th scope="row">${esc(modelName(m))}</th>${dates.map((w) => cell(m, w)).join('')}</tr>`).join('')}</tbody>
  </table>`
}

function takeaway({ rows, bus, firstBlocked, next }, weeks) {
  const message = firstBlocked.length
    ? `첫 장소가 동반 금지인 <b>${firstBlocked.length}건 중 ${next.length}건</b>에는 부산항이 뒤에 나왔어요.`
    : '첫 장소가 일반 반려견 동반 금지로 확인된 답변은 없어요.'
  return `<div class="discover">
    <small>${ico('paw')} GenRank.com · ${weeks.length}주간 부산 답변 ${bus.length}건</small>
    <h3>${message}</h3>
    <p>반려견 조건 없이 물은 결과예요. 첫 장소의 일반 반려견 금지 여부는 현재 수칙으로 확인했어요. AI 오답률을 뜻하지 않아요.</p>
    ${recordSource('부산', rows.map(({ row }) => row))}
  </div>`
}

export function notebook(data, story, pair) {
  const { rows, port } = story
  const rules = [...new Set(story.firstBlocked.map((r) => r.facility))]
  const selected = pair?.other
  const versions = new Set(rows.map((entry) => entry.row.method))
  const years = [...new Set(data.weeks.map((w) => w.slice(0, 4)))].reverse().join('–')
  const compare = pair
    ? `<div class="evidence-block">
    <div class="measure">7번 자리는 그대로, 답변 속 부산항은?</div>
    <div id="readout" role="status" aria-atomic="true">${compareReadout(pair.current, selected)}</div>
  </div>`
    : ''
  const intro = pair?.peer
    ? ''
    : `<p class="tap-hint">${pair ? '칸을 눌러 같은 질문의 다른 답변과 비교해 보세요.' : '칸을 누르면 해당 답변의 장소 목록이 열려요.'}</p>`
  return `<div class="booklet">
    <div class="question-line"><b>“${titleOf(busan)}”</b>${link('GenRank.com', source(busan))}</div>
    ${!pair ? takeaway(story, data.weeks) : ''}
    <div class="records">
      ${compare}
      <div class="choices">
        ${pair ? shortcut(pair) : ''}${intro}
        ${matrix(data, rows, selected)}
      </div>
    </div>
    ${pair ? `<div id="compare-proofs">${compareProofs(pair.current, selected)}</div>` : ''}
    ${sourceNote}
    ${pair ? takeaway(story, data.weeks) : ''}
    <div class="audit">
      <p>${years}년 · GenRank.com에서 같은 질문의 답변을 주별로 모았어요. 숫자는 각 답변에서 부산항이 처음 나온 순서예요. 평점이나 예약 가능 여부와는 달라요.</p>
      <details><summary>어떤 수칙을 대조했나요?</summary>
      ${versions.size > 1 ? '<p>측정 기간 중 GenRank의 수집 방법 버전이 바뀌었어요. 이 기록만으로는 순서가 바뀐 이유까지 알 수 없어요.</p>' : ''}
      <p>첫 장소가 일반 반려견을 받지 않는지 확인하고, 부산항에서는 캠핑카와 반려견이 함께 들어갈 수 있는 번호를 찾았어요.</p>
      ${port ? link('부산항 변경 공지', port.links[0][1]) + link('예약 수칙', port.links[2][1]) : ''}
      ${rules.map((c) => link(c.name, c.links[0][1])).join('')}
      </details>
    </div>
    ${pair ? button('dismiss', ico('paw') + ' 7번 자리로 돌아가기', 'primary back-to-seven') : ''}
  </div>`
}
