// 조사 원장 2026-12-28~29의 시설 ID. 번호를 확인한 범위만 열거한다.
const range = (first, last) => Array.from({ length: last - first + 1 }, (_, i) => first + i)
const numbers = new Map([
  ['01', range(1, 40)],
  ['09', range(1, 16)],
  ['10', range(101, 106)],
  ['17', [...range(101, 118), ...range(201, 204)]],
])

const prohibited = new Map([
  ['02', '캠핑장 전 구역에서 일반 반려견 동반을 금지해요. 등록된 시각장애인 안내견은 예외예요.'],
  ['03', '2026년 7월부터 스테이를 포함한 모든 객실에 반려동물을 데려갈 수 없어요.'],
  ['04', '펜션과 글램핑 객실 모두 반려동물 동반 입실을 금지해요.'],
  ['05', '예약 안내에 반려동물 출입 금지가 명시돼 있어요. 캠핑카 요금과 별개예요.'],
  ['08', '광명도시공사 예약 약관은 동물 동반 출입을 금지해요.'],
  ['18', '일반 반려견 동반을 금지해요. 등록된 시각장애인 안내견은 예외예요.'],
  ['19', '울산 북구 강동오토캠핑장은 반려동물 동반을 금지해요.'],
  ['20', '일반 데크와 복층 데크 모두 반려동물 동반을 금지해요.'],
  ['21', '오토캠핑장과 대여 카라반에 반려동물과 함께 입실할 수 없어요.'],
  ['23', '시설 전체에서 반려동물 출입을 금지해요.'],
  ['24', '서울 강동구 가족캠핑장은 일반 반려견 동반을 금지해요. 등록된 시각장애인 안내견은 예외예요.'],
  ['25', '구리 토평의 예약 약관은 반려동물 동반 출입을 금지해요.'],
  ['26', '운영 수칙에 따라 반려동물을 데려갈 수 없어요.'],
  ['27', '운영사 이용안내에 반려동물 동반 불가가 명시돼 있어요.'],
  ['29', '기장 일광의 지정 카라반 시설이에요. 반려동물은 동반할 수 없어요.'],
  ['30', '정관의 초원숲속야영장과 같은 곳이에요. 반려동물은 출입할 수 없어요.'],
  ['31', '기장 해변의 고정 카라반과 펜션이에요. 반려동물은 출입할 수 없어요.'],
  ['32', '기장 장안읍의 만석꾼 캠핑장은 반려동물 출입을 금지해요.'],
])

const pass = (reason, title = '규정상 후보예요') => ({ state: 'pass', title, reason })
const check = (reason, title = '확인이 필요해요') => ({ state: 'check', title, reason })
const block = (reason, title = '이 조건으로는 어려워요') => ({ state: 'block', title, reason })

// 십진수 문자열을 그대로 비교한다. 입력값이 기준 바로 아래나 위일 때도 반올림하지 않는다.
function measurement(raw) {
  if (!['string', 'number'].includes(typeof raw)) return null
  const value = String(raw).trim()
  if (!/^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)$/.test(value)) return null
  const [whole, digits = ''] = value.split('.')
  const fraction = digits.replace(/0+$/, '')
  const units = Number(whole)
  if (!units && !fraction) return null
  // 모든 상한은 작은 상수다. 매우 큰 정수부는 어느 상한보다도 크다.
  return (limit) => {
    const [integer, part = ''] = String(limit).split('.')
    if (units !== Number(integer)) return Math.sign(units - Number(integer))
    return fraction === part ? 0 : fraction < part ? -1 : 1
  }
}

function conditions(profile) {
  const weights = Array.isArray(profile.weights) ? Array.from(profile.weights, measurement) : []
  const count = weights.length
  const camper = profile.gear === 'camper'
  const caravan = camper && profile.vehicle === 'caravan'
  const gear = caravan ? '개인 카라반' : camper ? '개인 캠핑카' : '텐트'
  let missing = null
  if (count < 1 || count > 4) missing = check('동반할 반려견을 1~4마리로 설정해 주세요.')
  else if (weights.includes(null)) missing = check('모든 반려견의 체중을 0보다 큰 숫자로 입력해 주세요.')
  else if (!camper && profile.gear !== 'tent') missing = check('캠핑카 또는 텐트를 선택해 주세요.')
  return {
    count,
    camper,
    caravan,
    gear,
    missing,
    tent: profile.gear === 'tent',
    vehicle: profile.vehicle,
    height: count === 1 ? measurement(profile.height) : null,
    length: camper ? measurement(profile.length) : null,
    above: (limit) => weights.some((compare) => compare?.(limit) > 0),
    at: (limit) => weights.some((compare) => compare?.(limit) === 0),
  }
}

function busan({ count, camper, above, at }, n) {
  if (count > 2) return block('한 자리에 최대 두 마리까지 동반할 수 있어요.', '두 마리까지예요')
  if (above(15) || at(15))
    return block('모든 반려견이 15kg 미만이어야 해요. 정확히 15kg도 제외돼요.', '15kg 미만만 가능해요')
  if (n > 7 && n !== 17 && n !== 18) {
    if (n <= 16 && camper)
      return block(
        '오토 구역은 1~16번까지 차가 들어가지만, 반려견은 1~7번까지만 함께할 수 있어요.',
        n + '번은 차만 들어가요',
      )
    return block(
      '반려견을 데려갈 수 있는 자리는 오토 1~7번과 데크 17·18번이에요.',
      n + '번은 반려견 출입 제한이에요',
    )
  }
  if (n >= 17 && camper)
    return block(
      '반려견 동반 데크예요. 캠핑카와 카라반은 오토 1~16번에만 들어가요. 텐트로 바꾸면 이 자리를 다시 확인할 수 있어요.',
      n + '번은 차가 못 들어가요',
    )
  if (camper)
    return pass(
      '개인 캠핑카와 카라반은 1~16번, 반려견은 1~7번과 17·18번이에요. 두 조건이 겹치는 자리는 1~7번이에요.',
      n + '번은 둘 다 맞아요',
    )
  return pass(
    '텐트라면 오토 1~7번에 데크 17·18번도 더해져요. 텐트 크기는 예약처에서 확인하세요.',
    n + '번도 텐트 후보예요',
  )
}

function uiseong({ camper, height, count }, n) {
  if (camper && [9, 10, 14, 15, 16].includes(n)) {
    return block(
      '9·10·14·15·16번은 개인 캠핑카와 카라반이 들어갈 수 없어요. 예약 버튼이 보여도 입차 제한이 적용돼요.',
      n + '번은 차량 제한이에요',
    )
  }
  if (height?.(40) === 0)
    return check(
      '일반 입장 안내와 예약 안내의 체고 40cm 분류가 달라요. 예약할 체급 주간과 등록 요건을 확인하세요.',
      '40cm는 안내가 달라요',
    )
  if (count > 1)
    return check(
      '각 반려견의 체급과 함께 입실할 수 있는 주간을 확인하세요. 기본 두 마리 외에 더 데려갈 수 있는지도 문의하세요.',
    )
  if (!height)
    return check(
      '발끝에서 어깨까지의 체고를 입력하세요. 등록견만 입장할 수 있고 체급별 운영 주간이 달라요.',
    )
  return check(
    '체고 40cm ' +
      (height(40) < 0 ? '미만' : '초과') +
      '에 해당해요. 등록 여부와 방문일의 체급별 운영 주간을 확인하세요.',
  )
}

function gimcheon({ above, at, camper, gear }, n) {
  if (n === 104)
    return block('공지가 지정한 반려견 지구는 101·102·103·105·106번이에요.', '104번은 목록에 없어요')
  if (above(15)) return block('15kg을 넘는 반려견은 동반할 수 없어요.')
  if (at(15))
    return check(
      '같은 안내에 15kg 이하 허용과 15kg 이상 금지가 함께 적혀 있어요.',
      '15kg은 안내가 달라요',
    )
  return check(
    '반려견 지구예요. 등록과 광견병 예방 증빙을 확인하세요.' +
      (camper ? ' ' + gear + ' 입차 여부도 문의하세요.' : ''),
  )
}

function hwangbang({ camper, tent, vehicle, length, caravan, count }, n) {
  if (n >= 201) return block('201~204번은 대여 카라반이에요. 실내에 반려견이 들어갈 수 없어요.')
  const mobile = n === 104 || n === 111
  const multiple = count > 1 ? check('차량 구역과 별도로 여러 마리의 동반 규정을 확인하세요.') : null
  if (!camper && !tent) return check('이용할 장비를 선택하세요.')
  if (tent) {
    if (mobile) return block('104·111번은 이동식 캠핑카와 개인 카라반용이에요.')
    return multiple || pass('일반 야영 구역이에요. 반려견은 목줄을 하고 대형견은 입마개도 착용하세요.')
  }
  if (caravan)
    return mobile
      ? check('개인 카라반 자리예요. 카라반 안에 반려견이 들어가도 되는지 문의하세요.')
      : block('개인 카라반은 이동식 구역 104·111번을 확인하세요.')
  if (!mobile && length?.(5.5) >= 0)
    return block('일반 구역은 전장 5.5m 미만의 승용·승합·포터 개조형만 해당해요.')
  if (!length || !['small', 'large'].includes(vehicle))
    return check('차종과 차량 전장을 함께 확인해야 일반 구역과 이동식 구역을 구분할 수 있어요.')
  if (vehicle === 'small' && length(5.5) < 0) {
    return mobile
      ? block('승용·승합·포터 개조형 5.5m 미만은 일반 구역에 해당해요.')
      : multiple ||
          pass(
            '승용·승합·포터 개조형 5.5m 미만에 맞는 일반 구역이에요. 목줄과 대형견 입마개 수칙을 확인하세요.',
          )
  }
  if (vehicle === 'large' && length(5.5) >= 0) {
    // 공식 시설표의 104번은 7×10m, 111번은 9×10m다.
    if (length(10) >= 0)
      return check('이동식 구역 부지의 긴 변은 최대 10m예요. 전장 10m 이상은 주차 여유를 운영사에 문의하세요.')
    return (
      multiple ||
      pass(
        '버스·트럭 개조형 5.5m 이상은 이동식 구역 104·111번이 후보예요. 목줄과 대형견 입마개 수칙을 확인하세요.',
      )
    )
  }
  return check('차종과 전장이 공지의 분류에 함께 맞지 않아요. 운영사에 구역을 문의하세요.')
}

const boards = new Map([
  ['01', busan],
  ['09', uiseong],
  ['10', gimcheon],
  ['17', hwangbang],
])

function facility(id, { count, camper, gear, caravan, length, height, above, at }) {
  if (prohibited.has(id)) {
    const vehicleBan =
      camper && (['02', '08', '19', '20', '23'].includes(id) || (id === '25' && caravan))
    return block(
      prohibited.get(id) + (vehicleBan ? ' ' + gear + ' 반입도 금지돼요.' : ''),
      '일반 반려견 동반 금지예요',
    )
  }
  const multiple = count > 1 ? check('여러 마리를 함께 데려갈 때는 마릿수 제한을 문의하세요.') : null
  const vehicleCheck = camper ? check(gear + ' 반입 여부를 운영사에 확인하세요.') : null
  switch (id) {
    case '06':
      if (above(10) || at(10))
        return block('A·B 구역도 10kg 미만 소형견만 동반할 수 있어요. C 구역은 동반 금지예요.')
      if (camper)
        return check(
          'A·B 구역만 10kg 미만 소형견을 받아요. ' + gear + ' 이용은 사전에 문자로 문의하세요.',
        )
      return (
        multiple || pass('A·B 구역만 해당해요. 안고 이동해야 하며 캠핑장 안에서는 산책할 수 없어요.')
      )
    case '07':
      if (above(8)) return block('8kg 이하 소형견만 동반할 수 있어요.')
      return (
        multiple ||
        vehicleCheck ||
        pass('8kg 이하 소형견 기준에 맞아요. 캠핑장 안에서는 산책할 수 없어요.')
      )
    case '11': {
      const zone = above(15)
        ? 'A 구역만 체중 조건에 맞아요. B는 15kg까지예요.'
        : 'A·B 모두 체중 조건에 맞아요.'
      if (camper || multiple)
        return check(zone + ' ' + [vehicleCheck?.reason, multiple?.reason].filter(Boolean).join(' '))
      return pass(zone + ' 동반 이용자는 8세 이상 최대 3명이에요. 울타리 여부도 확인하세요.')
    }
    case '12':
      if (above(15) || at(15)) return block('15kg 미만 소형견만 동반할 수 있어요.')
      if (count > 2) return check('기본 두 마리를 넘으면 추가 동반 여부를 문의하세요.')
      return vehicleCheck || pass('15kg 미만 소형견과 기본 두 마리 조건에 맞아요. 방문객은 제한돼요.')
    case '13':
      if (above(10) || height?.(40) > 0 || count > 4)
        return block(
          '한 마리마다 체중 10kg 이하와 체고 40cm 이하를 모두 충족해야 해요. 최대 네 마리까지예요.',
        )
      if (count > 1) return check('각 반려견이 모두 체고 40cm 이하인지 확인하세요.')
      if (!height) return check('체중 외에 발끝에서 어깨까지의 체고도 입력하세요. 40cm 이하여야 해요.')
      return (
        vehicleCheck || pass('체중과 체고 기준에 맞아요. 이용자 나이와 견종·입질 제한도 확인하세요.')
      )
    case '14':
      if (caravan || above(10))
        return block(
          '콩자갈 7×12m 상품은 10kg 이하만 동반할 수 있고 카라반은 금지돼요. 다른 상품은 별도 확인이 필요해요.',
        )
      if (camper) return check('콩자갈 7×12m 상품은 차박을 허용하지만 개인 캠핑카 반입은 문의하세요.')
      return multiple || pass('콩자갈 7×12m 상품의 체중 기준에 맞아요. 중학생 이상만 이용할 수 있어요.')
    case '15':
      if (above(7) || count > 2)
        return block('전 객실에 7kg 제한이 있고 최대 두 마리까지 동반할 수 있어요.')
      if (at(7)) return check('정확히 7kg도 동반할 수 있는지 객실 예약처에 문의하세요.')
      return check('객실 안내만 확인했어요. ' + gear + ' 반입 여부는 문의하세요.')
    case '16':
      return check(
        '반려견 체중 기준과 장비 반입을 문의하세요. 아랫동네는 옆에 주차하고 윗동네는 계단을 이용해요.',
      )
    case '22':
      if (above(15) || count > 2 || length?.(6) > 0)
        return block(
          '예약처 기준도 15kg 이하 최대 두 마리, 개인 캠핑카와 카라반은 전장 6m 이내로 제한돼요.',
        )
      return check(
        '예약처는 조건부 동반을 허용하고 인천투어는 금지로 안내해요. 방문일에 적용되는 규정을 운영사에 문의하세요.',
        '두 안내가 달라요',
      )
    case '28':
      return check(
        '2026.12.01~2027.02.28은 겨울철 휴장이에요. 3월 1일 재개장 뒤에도 반려견과 캠핑카 규정은 운영사에 먼저 확인하세요.',
        '휴장과 동반 규정을 확인하세요',
      )
    default:
      return check('확인한 운영 규정이 없어요. 예약 전에 직접 문의하세요.')
  }
}

function inquiry(id, { gear, height, camper }, n) {
  const where = n ? n + '번 자리' : '반려견 동반 구역'
  switch (id) {
    case '01':
      return where + '에서 ' + gear + ' 이용 시 크기 제한과 반려견 동반 수칙을 알려 주실 수 있나요?'
    case '06':
      return 'A·B 구역에서 반려견과 ' + gear + ' 이용 시 미리 신청해야 할 사항이 있나요?'
    case '07':
      return '소형견을 데려갈 때 ' + gear + ' 이용이 가능한 자리와 이동 경로를 알려 주실 수 있나요?'
    case '09':
      return (
        (height?.(40) === 0
          ? '체고 40cm 기준은 어느 체급 주간에 적용되나요? '
          : '체급별 입실 주간과 등록 확인 방법을 알려 주실 수 있나요? ') +
        where +
        '에서 ' +
        gear +
        ' 이용이 가능한가요?'
      )
    case '10':
      return (
        '공지에서 15kg 이하와 15kg 이상이 겹쳐요. 어떤 기준을 적용하나요? ' +
        where +
        '의 등록·접종 증빙과 ' +
        gear +
        ' 이용 조건도 알려 주세요.'
      )
    case '11':
      return 'A·B 구역 중 울타리가 있고 ' + gear + ' 이용이 가능한 자리는 어디인가요?'
    case '12':
      return '기본 두 마리 외에 추가 동반이 가능한가요? ' + gear + ' 이용 조건도 궁금합니다.'
    case '13':
      return '체고 측정 방법과 제한 견종, ' + gear + ' 이용 조건을 알려 주실 수 있나요?'
    case '14':
      return (
        '콩자갈 7×12m 외에 반려견 동반과 ' +
        gear +
        ' 이용이 가능한 상품은 무엇인가요? 체중 기준도 알려 주세요.'
      )
    case '15':
      return '객실 동반 기준이 7kg 미만인가요, 7kg 이하인가요? ' + gear + ' 이용 구역도 있나요?'
    case '16':
      return '아랫동네와 윗동네의 반려견 체중 기준과 ' + gear + ' 이용 조건이 어떻게 되나요?'
    case '17':
      return (
        where +
        '에서 ' +
        gear +
        ' 이용 시 ' +
        (camper ? '차종·전장별 배정과 차량 안의 ' : '') +
        '반려견 동반 수칙을 알려 주실 수 있나요?'
      )
    case '22':
      return (
        '예약처와 인천투어의 동반 안내가 다른데 현재 적용되는 규정과 시행일은 무엇인가요? ' +
        gear +
        ' 이용 조건도 알려 주세요.'
      )
    case '28':
      return (
        '2027년 3월 1일에 예정대로 재개장하나요? 일반 반려견 동반이 가능한지, 가능하다면 체중·마릿수 기준과 ' +
        gear +
        ' 이용 조건도 알려 주세요.'
      )
    default:
      return '일반 반려견 동반에 관한 최신 운영 규정과 적용 구역을 확인할 수 있을까요?'
  }
}

export function evaluate(id, profile, pitch = null) {
  const input = conditions(profile ?? {})
  const judge = boards.get(id)
  const evaluated = (numbers.get(id) ?? []).map((n) => {
    const result = judge(input, n)
    return { n, ...(result.state === 'block' ? result : input.missing || result) }
  })
  const sites = evaluated.map(({ n, state, reason }) => ({ n, state, reason }))
  const selected = evaluated.find((site) => site.n === pitch)
  const candidates = evaluated.filter((site) => site.state === 'pass')
  const pending = evaluated.find((site) => site.state === 'check')
  let result
  if (!judge) {
    result = facility(id, input)
    if (result.state !== 'block') result = input.missing || result
  } else if (pitch !== null) {
    result = selected || check('확인한 번호 목록에 없는 자리예요. 번호를 다시 선택하세요.')
  } else if (candidates.length) {
    result = pass(candidates[0].reason, '규정상 후보는 ' + candidates.length + '면이에요')
  } else {
    result = pending || evaluated[0]
  }
  // 가장 가까운 번호를 고르되 실제 위치나 잔여석을 추정하지 않는다.
  // 부산항 반려견 동반 데크에서는 번호 대신 텐트 전환을 먼저 안내한다.
  const switchToTent = id === '01' && input.camper && [17, 18].includes(pitch)
  const suggest =
    selected?.state === 'block' && candidates.length && !switchToTent
      ? candidates.reduce((a, b) => (Math.abs(a.n - pitch) <= Math.abs(b.n - pitch) ? a : b)).n
      : null
  const { state, title, reason } = result
  return { state, title, reason, ask: inquiry(id, input, selected?.n), sites, suggest }
}
