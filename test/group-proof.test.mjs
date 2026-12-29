import assert from 'node:assert/strict'
import test from 'node:test'
import saved from '../data/answers.json' with { type: 'json' }
import camps from '../data/camps.json' with { type: 'json' }
import { alternatives, othersCard } from '../src/arrival.mjs'
import { soldoutBody } from '../src/availability.mjs'
import { busan } from '../src/evidence.mjs'
import { personal } from '../src/personal.mjs'
import { exampleProfile } from '../src/personal-view.mjs'
import { kst } from '../src/provenance.mjs'
import { esc, modelName, shortWeek } from '../src/view.mjs'

const { weeks, answers, captured } = saved
const data = { weeks, answers, captured, camps }
const profile = exampleProfile({}, '8')
const { rows } = personal(data, profile)
const others = othersCard(data, profile, rows, { example: null })
const soldout = soldoutBody(data, profile).html
const dates = [...weeks].sort().map((week) => week.replaceAll('-', '.'))
const period = `${dates[0]}~${dates.at(-1)} · ${weeks.length}주`

for (const [key, count] of [
  ['06', 17],
  ['07', 14],
]) {
  const camp = camps.find((c) => c.slug === busan && c.key === key)
  const { row, place } = alternatives(rows).find((spot) => spot.camp.id === camp.id)

  test(`${camp.name}: 누적 ${count}건과 대표 1건을 구별한다`, () => {
    const seen = answers.filter(
      (r) => r.slug === busan && weeks.includes(r.week) && r.places?.some(({ id }) => id === camp.id),
    )
    assert.equal(seen.length, count)
    const time = kst(row.at)
    assert.ok(time, '대표 답변의 측정 시각')
    for (const [html, recent, original] of [
      [others, `최근 ${weeks.length}주 `, ''],
      [soldout, '', '원래 '],
    ]) {
      const item = html
        .split('<li>')
        .slice(1)
        .map((part) => part.split('</li>')[0])
        .find((part) => part.includes(`<b>${esc(camp.name)}</b>`))
      assert.ok(item, '시설 항목')
      assert.ok(item.includes(`<small>누적 ${period} · ${recent}답변 ${count}건에 등장</small>`))
      assert.ok(
        item.includes(
          `<small>대표 답변 1건의 당시 순번 · ${esc(modelName(row.model))} · ${shortWeek(row.week)} 주 ${original}${place.rank}번째 · 측정 ${time}</small>`,
        ),
      )
      assert.doesNotMatch(item, /record-source|<details|genrank\.com/i)
    }
  })
}

test('다른 곳 카드의 summary는 하나다', () => {
  assert.equal(others.match(/<summary\b/g).length, 1)
})
