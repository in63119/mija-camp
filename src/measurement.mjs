const keyOf = ({ slug, week, model, questionId }) =>
  JSON.stringify([slug, week, model, questionId])

/**
 * 같은 slug/week/model/questionId 측정 중 하나라도 이전보다 과거 시각이면 true.
 * 두 배열은 호출자가 검증을 마친 것이어야 한다(유효한 at, 배열 내 키 유일).
 */
export function regressed(previous, next) {
  const previousAt = new Map(previous.map((row) => [keyOf(row), Date.parse(row.at)]))
  // 이전에 없던 측정은 undefined와의 비교라 항상 false다.
  return next.some((row) => Date.parse(row.at) < previousAt.get(keyOf(row)))
}
