// Original postcard backgrounds. Motifs evoke a region and season, not a site plan.
const cards = [
  ['들판의 산들바람', 'mint', 510, 69, 37],
  ['북항의 저녁놀', 'apricot', 351, 129, 64],
  ['영도 푸른 물길', 'blue', 597, 61, 36],
  ['기장의 하얀 돛', 'lagoon', 285, 70, 39],
  ['일광의 달맞이', 'night', 591, 62, 34],
  ['대저 유채꽃밭', 'mint', 208, 66, 34],
  ['삼락 벚꽃 소풍', 'pink', 493, 58, 36],
  ['화명의 강변열차', 'blue', 611, 73, 38],
  ['도덕산 단풍길', 'rust', 282, 52, 33],
  ['의성 황금 들녘', 'honey', 572, 81, 49],
  ['김천의 눈꽃 숲', 'snow', 362, 57, 41],
  ['감악산 구름다리', 'mint', 534, 63, 39],
  ['목장의 바람결', 'lagoon', 146, 56, 35],
  ['괴산의 물안개', 'mist', 420, 87, 47],
  ['삼나무 사이로', 'mint', 312, 56, 42],
  ['유명산의 단풍 물결', 'rust', 481, 57, 39],
  ['꽃 언덕의 오후', 'pink', 328, 67, 37],
  ['황방산의 새벽빛', 'mist', 223, 73, 46],
  ['작천정 별빛 계곡', 'night', 229, 49, 28],
  ['강동의 해돋이', 'pink', 466, 126, 55],
  ['당사의 바닷바람', 'lagoon', 172, 75, 36],
  ['대왕암 푸른 파도', 'blue', 383, 58, 38],
  ['청라의 푸른 저녁', 'twilight', 284, 92, 47],
  ['아라뱃길 노을', 'apricot', 514, 119, 67],
  ['강동 눈 내린 산책길', 'snow', 174, 61, 35],
  ['토평 코스모스', 'pink', 548, 72, 42],
  ['한강의 철새 떼', 'honey', 293, 99, 48],
  ['가덕도 바다와 다리', 'lagoon', 446, 64, 40],
  ['구덕산 겨울 솔숲', 'snow', 538, 71, 38],
  ['일광 바닷가의 아침', 'honey', 402, 108, 58],
  ['정관 초원의 숲길', 'mint', 634, 60, 35],
  ['문동리 저녁 등대', 'twilight', 497, 96, 52],
  ['월내 포구의 노을', 'rust', 338, 112, 61],
]
// Sky, horizon, light, distant ridge, near ridge, water, grass, shade, leaf, flower, sand, ink.
const tones = {
  apricot: 'f38673 ffd681 fff3bc d68175 95657a 427f90 b6be6c 799459 265956 ff9e47 f7ce88 314458',
  blue: '60bdd8 ffedbd fff9ce 85b4bc 518e9b 2984a5 bccd68 78a161 245e57 f88347 ffdea1 254b59',
  lagoon: '4cbed1 fff1c9 fff1a1 80c2ba 529699 19979f aed473 7ca764 17665f f98c61 ffe2a6 17495c',
  night: '202856 826396 fff0bd 655887 39486d 183b60 738974 557761 234f54 ffbf66 d5ad8c 202e50',
  mint: '85d4cd fff2c3 fff3a5 8dc3b3 589e8d 67b7b5 b6d767 7caf58 235f50 ffd65a f3d79b 214d49',
  pink: 'f7aeac ffe4bf fff7cf c699a7 897e98 65a7ae c9cf73 88ad6d 366959 ff8990 ffd8ac 464160',
  rust: '83bac0 ffdda6 fff1b1 d6a478 b96751 468c90 efb458 d48044 704849 cd413a fbd395 503c42',
  honey: 'f4ba6c ffedb6 ffface d5a068 9f7955 709e9c edc455 b58f44 4a6a52 dc5f32 f7daa3 4e4945',
  snow: '96bcd1 f4f3ed fff7c9 a7bcc6 7895ac 839db4 eff6f3 bbd4dc 345974 e66950 e3d6bd 324768',
  mist: '8db5c2 ffd3ae fff6cd a89cac 758595 61929a 9fb281 698f73 285959 f69c71 efd2a3 294c5d',
  twilight: '514986 f59e99 ffe3b7 a26686 64557a 424f80 949866 667d64 344c58 fca057 ebbb8e 292d52',
}
const cardIndex = (key) => (cards[Number(key)] ? Number(key) : 0)
function colors(theme) {
  const [sky, horizon, light, far, near, water, grass, shade, leaf, flower, sand, ink] = tones[theme]
    .split(' ')
    .map((v) => '#' + v)
  return { sky, horizon, light, far, near, water, grass, shade, leaf, flower, sand, ink }
}
export function palette(key) {
  const [label, theme] = cards[cardIndex(key)]
  const { grass, shade, leaf, flower, sand, sky, ink } = colors(theme)
  return { grass, shade, leaf, flower, sand, sky, ink, label }
}
const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('')
const path = (d, c) => `<path fill="${c}" d="${d}"/>`
const line = (d, c, w) => `<path fill="none" stroke="${c}" stroke-width="${w}" d="${d}"/>`
const rect = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`
const dot = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`
const at = (x, y, s, body) => `<g transform="translate(${x} ${y}) scale(${s})">${body}</g>`
const fade = (a, body) => `<g opacity="${a}">${body}</g>`
const cream = '#fff4d8'
const coral = '#eb6349'
const gold = '#ffca62'
const spark = 'M0 -6Q0 0 5 0Q0 0 0 6Q0 0 -5 0Q0 0 0 -6'
const cloud =
  'M-76 4q6-7 20-6q4-13 24-10q10-26 36-17q12 4 16 19q16-7 22 5q14-4 21 5l25 4ZM-33 10h67l-4 2h-58Z'
const sail = (x, y, s, c) =>
  at(
    x,
    y,
    s,
    line('M0 0V-58', c, 1.7) +
      path('M-3-54Q-10-28-27-10H-3M3-44Q22-27 24-10H3', cream) +
      path('M-3-37L-8-30H-3M4-41L4-33L16-25Z', coral) +
      path('M-29-6H30L18 2H-20Z', c) +
      line('M-20 5H27M-13 9H12', cream, 2),
  )
const lighthouse = (x, y, s, c) =>
  at(
    x,
    y,
    s,
    path('M-15 0L-8-75H8L15 0Z', cream) +
      path('M-9-60H9L11-39H-11M-13-22H13L15 0H-15M-14-92L0-104L14-92Z', coral) +
      path('M0-75H8L15 0H6Z', '#48385233') +
      rect(-9, -92, 18, 16, c) +
      rect(-6, -90, 12, 11, gold) +
      rect(-15, -79, 30, 5, c) +
      line('M0-110V-103M-15-78V-85H15V-78M-10-78V-84M10-78V-84', c, 2) +
      rect(-3, -54, 6, 9, c) +
      rect(-4, -14, 8, 14, c),
  )
function wind(x, y, s, c) {
  return at(
    x,
    y,
    s,
    path('M-5 0L-2-74H2L5 0Z', cream) +
      repeat(
        3,
        (i) =>
          `<g transform="translate(0 -74) rotate(${i * 120 + 35})">${path('M-2 0L-4-15L1-58L3-15L2 0Z', cream)}${path('M0-50L1-58L2-50Z', coral)}</g>`,
      ) +
      dot(0, -74, 5, c),
  )
}
function cottage(x, y, s, c) {
  return at(
    x,
    y,
    s,
    rect(-32, -24, 64, 24, cream) +
      rect(-6, -24, 38, 24, '#e8aa69') +
      rect(16, -44, 6, 22, c) +
      path('M-33-24L-20-42H-16L-3-24Z', cream) +
      path('M-18-43H19L38-22H-2Z', coral) +
      line('M-38-22L-19-43H20L38-22M-19-43L-1-22', c, 3) +
      rect(-23, -15, 10, 15, c) +
      rect(3, -18, 9, 9, c) +
      rect(18, -18, 9, 9, c) +
      dot(-19, -28, 3, c),
  )
}
function skyline(x, y, s, c, lit) {
  const heights = [23, 45, 34, 67, 51, 80, 88, 39, 58, 29, 32, 20]
  return at(
    x,
    y,
    s,
    heights
      .map((h, i) =>
        at(
          i * 20,
          0,
          1,
          rect(0, -h, 19, h, c) +
            rect(3, -h - 4, 9, 5, c) +
            rect(1, -h, 5, h, '#ffffff2b') +
            path(`M4-8h3v3H4ZM12-${h - 9}h3v3h-3ZM12-20h3v3h-3Z`, lit),
        ),
      )
      .join(''),
  )
}
function crane(x, y, s, c) {
  return at(
    x,
    y,
    s,
    line('M-20 0L-12-34H12L20 0M-25-34H52M0-34V-64', c, 5) +
      line('M-24-36L0-63L45-36M29-34V-20M31-34V-20', c, 1.7) +
      rect(24, -21, 12, 5, c) +
      rect(-15, -43, 12, 9, c) +
      dot(0, -65, 2, coral),
  )
}
function bridge(x, y, s, c, light) {
  return at(
    x,
    y,
    s,
    repeat(2, (i) =>
      at(
        i * 264,
        0,
        1,
        line('M-13 22L-3-97H3L13 22M-9-38H9', c, 5) +
          line('M-4-98L-10-8M3-98L9-8', light, 1.5) +
          line(
            repeat(
              10,
              (j) => `M0 -${95 - j * 4}L${-130 + j * 11} -3M0 -${95 - j * 4}L${130 - j * 11} -3`,
            ),
            c,
            1.35,
          ) +
          rect(-20, 17, 40, 6, c) +
          dot(0, -101, 2.5, coral),
      ),
    ) +
      line(
        'M-465 0H695M-414 0V23M-330 0V23M-248 0V23M-145 0V23M412 0V23M484 0V23M573 0V23M662 0V23',
        c,
        6,
      ) +
      line('M-465-4H695', light, 2) +
      repeat(34, (i) => dot(i * 23 - 248, -6, 1.6, light)),
  )
}

export function landscape(key, prefix = 'land') {
  const n = cardIndex(key)
  const [, theme, sx, sy, r] = cards[n]
  const { grass, shade, leaf, flower, sky, ink, horizon, light, far, near, water } = colors(theme)
  const night = theme === 'night',
    winter = theme === 'snow'
  const id = String(prefix).replace(/[^a-z0-9_-]/gi, '_')
  const gradient = (name, a, b) =>
    `<linearGradient id="${id}-${name}" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`
  let art =
    `<defs>${gradient('sky', sky, horizon)}${gradient('wave', theme === 'apricot' ? '#ffac72' : near, water)}</defs>` +
    rect(0, 0, 800, 165, `url(#${id}-sky)`) +
    rect(0, 165, 800, 165, grass)
  art +=
    fade(0.13, dot(sx, sy, r * 1.58, light)) +
    fade(0.26, dot(sx, sy, r * 1.23, light)) +
    dot(sx, sy, r, light)
  if (night || winter || n === 22) {
    art +=
      repeat(65, (i) => dot((i * 2677) % 797, (i * i * 13 + 37) % 130, 0.7 + (i % 3) * 0.45, cream)) +
      repeat(8, (i) => at((i * 277) % 801, (i * 37 + 12) % 86, 1, path(spark, cream)))
    if (night) art += line('M356 52l74-31M591 69l41-17', light, 1.3) + dot(356, 52, 2, cream)
  }
  art +=
    '<g class="drift-cloud">' +
    fade(
      night ? 0.16 : 0.7,
      repeat(6, (i) =>
        at(
          (i * 293 + 37 * n) % 817,
          23 + ((i * 23 + n * 7) % 85),
          [0.8, 0.57, 0.97, 0.39, 0.81, 0.5][i],
          path(cloud, cream),
        ),
      ),
    ) +
    '</g>'

  function ridge(base, height, c, offset = 0) {
    // Interlock broad shoulders and foothills, leaving gaps for the sky.
    const peaks = Array.from(
      { length: 13 },
      (_, i) =>
        base -
        Math.round(
          height *
            (1 + Math.sin(i * 1.3 + n * 0.9 + offset) * 0.38 + Math.cos(i * 2.6 + offset) * 0.33) *
            0.63,
        ),
    )
    return path(
      `M-75 ${peaks[0]}` +
        repeat(11, (i) => {
          const mid = Math.round((peaks[i + 1] + peaks[i + 2]) / 2)
          return `Q${i * 89 - 54} ${peaks[i + 1]} ${i * 89 - 10} ${mid}`
        }) +
        'V228H-75Z',
      c,
    )
  }
  const hills = ridge(135, 79, far) + ridge(153, 61, near, 4)
  const pines = (x, y, s, c, count) =>
    repeat(count, (i) =>
      at(
        x + i * 24 * s,
        y + ((i * 5) % 9),
        ((s * (7 + ((i * 11) % 5))) / 10).toFixed(2),
        path('M0-95L-16-59L-9-62L-24-34L-15-37L-30-9L-3-12V0H3V-12L29-9L15-38L24-34L10-62L16-59Z', c) +
          path('M0-95L-16-59L-9-62L-24-34L-15-37L-30-9L0-22Z', winter ? cream : '#ffed992f'),
      ),
    )
  const grove = (x, y, s, c, count) =>
    repeat(count, (i) =>
      at(
        x + i * 38 * s,
        y,
        ((s * (9 + ((i * 11) % 5))) / 10).toFixed(2),
        line('M0 0V-48M0-12L-12-25', ink, 4) +
          dot(0, -52, 24, c) +
          dot(-13, -38, 17, c) +
          dot(11, -39, 20, c) +
          dot(-10, -60, 11, '#fff8cc3d') +
          path('M-29-35Q-2-28 14-60Q40-31 15-22Q-17-12-29-35', '#58284725'),
      ),
    )
  const fields =
    path('M0 133Q119 101 243 144T540 136T800 115V250H0Z', shade) +
    path('M0 158Q171 188 395 141T800 178V250H0Z', grass) +
    path('M0 164Q119 194 320 166T800 205V236H0Z', shade)
  const petals = (c) =>
    repeat(46, (i) =>
      at(
        (i * 277) % 798,
        147 + ((i * 13) % 56),
        0.58 + (i % 3) * 0.36,
        path('M-1 0Q-9-4-4-6Q1-6 1-2Q5-9 6-3Q5 1 2 0Q3 6-2 4Q-4 3-1 0', c) + dot(0, -1, 1.6, cream),
      ),
    )
  function sea(y) {
    return (
      rect(0, y, 800, 220 - y, `url(#${id}-wave)`) +
      fade(0.22, path(`M${sx - r} ${y}h${r * 2}l${-r * 0.66} 90h${-r * 0.68}Z`, light)) +
      '<g class="drift-wave">' +
      fade(
        0.55,
        line(
          repeat(
            72,
            (i) => `M${((i * 217 + n * 19) % 816) - 13} ${y + ((i * 13) % 81)}h${5 + ((i * 13) % 41)}`,
          ),
          cream,
          1.8,
        ),
      ) +
      line(
        repeat(
          36,
          (i) =>
            `M${sx - r + ((i * 121) % Math.round(1.28 * r))} ${y + 3 + ((i * 17) % 77)}h${r * 0.16 + ((i * 7) % 31)}`,
        ),
        light,
        2.6,
      ) +
      '</g>'
    )
  }
  function cliffs(x, y, s, c) {
    return at(
      x,
      y,
      s,
      path('M-74 0L-48-23L-25-31L-11-62L8-65L23-33L46-32L67-9L88 0Z', c) +
        path(
          'M-74 0L-48-23L-25-31L-11-62L8-65L-6-39L1-28L-21-18L-27-7L-36-16Z M12-10L23-33L46-32L35-26L27-12Z',
          '#ffd68680',
        ) +
        line('M-86 1H81M-57 5H-12M14 6H57', cream, 2),
    )
  }
  const birds = (x, y, s, c) =>
    '<g class="drift-bird">' +
    at(
      x,
      y,
      s,
      line('M-16-6Q-6-8 0 1Q4-9 16-10M26-19Q36-19 39-13Q42-20 51-22M45 8Q51 6 56 12Q58 5 66 5', c, 3),
    ) +
    '</g>'
  const bank = (x, y, s, c) =>
    at(
      x,
      y,
      s,
      path('M-217 0Q-189-15-111-14Q-53-41 16-22Q91-32 161-11L217 0Z', c) +
        line('M-207 4H105M43 10H185', cream, 2),
    )
  const arch = (x, y, s) =>
    at(
      x,
      y,
      s,
      line('M-220 0Q0-138 220 0M-712 0H811M-258 0V25M-352 0V25M256 0V25M332 0V25', ink, 7) +
        line(
          repeat(19, (i) => `M${(i - 9) * 22} 0V${-69 + 0.69 * (i - 9) ** 2}`),
          ink,
          2,
        ) +
        line('M-712-4H811', light, 2),
    )
  const mist = fade(
    0.58,
    path(
      'M0 109Q80 100 251 108T580 107Q690 95 800 111V121Q691 115 478 121T0 115M90 133Q310 121 421 134Z',
      cream,
    ),
  )
  switch (n) {
    case 1:
      art +=
        path(
          'M0 83L52 71L87 82L123 78L236 120L305 146L410 146L483 108L533 115L643 84L690 90L800 58V161H0Z',
          far,
        ) +
        skyline(-43, 143, 1.1, near, light) +
        skyline(119, 142, 0.65, near, light) +
        skyline(614, 145, 0.93, near, light) +
        skyline(728, 145, 1.32, ink, light) +
        skyline(-90, 149, 0.84, ink, gold) +
        sea(144) +
        crane(173, 144, 1.1, ink) +
        crane(238, 144, 0.8, ink) +
        bridge(432, 122, 0.98, ink, cream) +
        at(
          330,
          149,
          0.55,
          path('M-57 0L-45 14H40L58 0Z', ink) +
            rect(-45, -15, 19, 15, cream) +
            rect(-41, -22, 6, 7, ink) +
            rect(-22, -9, 19, 8, coral) +
            rect(1, -16, 17, 15, gold) +
            rect(21, -10, 16, 9, near),
        ) +
        sail(601, 170, 0.66, ink) +
        birds(261, 54, 1.05, ink) +
        birds(528, 41, 0.68, ink)
      break
    case 2:
      art +=
        ridge(132, 52, far) +
        skyline(523, 143, 0.77, near, cream) +
        sea(141) +
        cliffs(113, 160, 1.08, leaf) +
        lighthouse(122, 99, 0.81, ink) +
        sail(341, 153, 1.34, ink) +
        sail(424, 151, 0.76, ink) +
        birds(240, 52, 1.1, ink)
      break
    case 3:
      art +=
        ridge(151, 40, far) +
        sea(136) +
        sail(507, 154, 1.97, ink) +
        sail(578, 154, 1.28, ink) +
        sail(198, 146, 0.7, ink) +
        cliffs(765, 167, 1.4, leaf) +
        pines(757, 104, 0.62, leaf, 4) +
        birds(343, 43, 0.92, ink)
      break
    case 4:
      art +=
        hills +
        sea(146) +
        cliffs(167, 151, 1.08, ink) +
        fade(0.24, path('M179 39L551 4V90L179 44', light)) +
        lighthouse(177, 90, 0.55, ink) +
        sail(480, 162, 0.81, ink)
      break
    case 5:
      art +=
        ridge(140, 49, far) +
        sea(123) +
        arch(421, 117, 0.93) +
        fields +
        grove(600, 171, 1, leaf, 6) +
        petals('#ffe14a') +
        birds(250, 48, 0.74, ink)
      break
    case 6:
      art +=
        hills +
        skyline(364, 141, 0.56, near, cream) +
        sea(138) +
        bank(62, 171, 1, leaf) +
        bank(717, 182, 0.94, leaf) +
        grove(-5, 161, 1.53, '#fa8d97', 6) +
        grove(599, 170, 1.63, '#ffb8ae', 6) +
        repeat(36, (i) =>
          at((i * 277) % 800, (37 + i * 29) % 185, 1, path('M-3 1Q-3-4 3-2Q2 3-3 1', cream)),
        )
      break
    case 7:
      art +=
        hills +
        sea(136) +
        line('M0 112H800M93 112V150M324 112V150M556 112V150M754 112V150', ink, 7) +
        repeat(5, (i) =>
          at(
            115 + i * 88,
            80,
            1,
            rect(0, 0, 85, 27, cream) +
              rect(0, 18, 85, 6, coral) +
              repeat(5, (j) => rect(5 + 16 * j, 5, 11, 10, ink)),
          ),
        ) +
        path('M552 80Q582 80 598 107H551Z', cream) +
        path('M560 84H575L586 94H560Z', ink) +
        birds(362, 39, 0.74, ink)
      break
    case 8:
      art +=
        hills +
        grove(-9, 133, 1.26, shade, 7) +
        grove(450, 158, 1.52, flower, 7) +
        fields +
        grove(643, 185, 1.82, leaf, 4) +
        petals(gold)
      break
    case 9:
      art +=
        hills +
        fields +
        wind(215, 134, 0.88, ink) +
        wind(305, 148, 0.63, ink) +
        cottage(524, 141, 1.1, ink) +
        grove(594, 155, 0.76, leaf, 4) +
        birds(399, 49, 0.88, ink) +
        petals(cream)
      break
    case 10:
      art +=
        hills +
        pines(0, 167, 1.34, near, 10) +
        pines(470, 169, 1.54, leaf, 11) +
        fields +
        cottage(373, 149, 1.47, ink) +
        pines(22, 204, 1.89, leaf, 4) +
        petals(cream)
      break
    case 11:
      art +=
        hills +
        line('M83 63Q397 202 711 60M83 39Q397 179 711 36', ink, 4) +
        line(
          repeat(21, (i) => `M${83 + 31.4 * i} ${39 + i * (20 - i) * 0.7 - i * 0.15}v24`),
          ink,
          2,
        ) +
        cliffs(61, 168, 1.76, leaf) +
        cliffs(734, 163, 1.76, leaf) +
        pines(-6, 106, 0.9, leaf, 4) +
        birds(276, 43, 0.72, ink)
      break
    case 12:
      art +=
        hills +
        fields +
        wind(456, 146, 1.04, ink) +
        wind(346, 142, 0.71, ink) +
        wind(252, 151, 0.43, ink) +
        grove(657, 161, 1.4, leaf, 6) +
        petals(cream)
      break
    case 13:
      art +=
        hills +
        sea(145) +
        bank(41, 183, 1.2, leaf) +
        bank(741, 178, 1.1, leaf) +
        pines(-4, 174, 1.46, leaf, 9) +
        pines(592, 168, 1.25, leaf, 9) +
        mist +
        sail(394, 171, 0.77, ink)
      break
    case 14:
      art +=
        hills +
        pines(-9, 164, 1.17, near, 31) +
        fields +
        pines(474, 169, 1.77, leaf, 8) +
        pines(21, 181, 1.9, leaf, 4) +
        birds(328, 58, 0.91, ink)
      break
    case 15:
      art +=
        hills +
        grove(99, 146, 1.35, flower, 7) +
        sea(139) +
        bank(612, 163, 1.3, leaf) +
        cottage(418, 142, 1.21, ink) +
        pines(544, 161, 1.11, ink, 3) +
        grove(620, 173, 1.49, shade, 6) +
        birds(288, 44, 0.72, ink)
      break
    case 16:
      art +=
        hills +
        fields +
        grove(40, 171, 1.57, flower, 5) +
        wind(621, 141, 0.82, ink) +
        cottage(521, 138, 1.35, ink) +
        petals('#ff7d78')
      break
    case 17:
      art +=
        hills +
        skyline(317, 151, 0.89, near, cream) +
        mist +
        pines(568, 184, 1.84, leaf, 8) +
        fields +
        birds(317, 64, 0.86, ink)
      break
    case 18:
      art +=
        hills +
        sea(159) +
        bank(12, 184, 1, ink) +
        bank(538, 178, 1.36, ink) +
        bank(734, 188, 1.14, ink) +
        pines(16, 178, 1.24, ink, 6) +
        pines(548, 179, 1.46, ink, 9) +
        cottage(442, 165, 1.24, ink)
      break
    case 19:
      art +=
        ridge(153, 29, far) +
        sea(137) +
        cliffs(192, 158, 0.79, near) +
        lighthouse(192, 110, 0.88, ink) +
        cliffs(684, 169, 0.74, ink) +
        birds(345, 55, 1.22, ink) +
        birds(581, 93, 0.65, ink)
      break
    case 20:
      art +=
        ridge(156, 31, far) +
        sea(141) +
        wind(451, 146, 0.69, ink) +
        wind(567, 144, 1.02, ink) +
        wind(683, 141, 0.64, ink) +
        sail(242, 159, 1.21, ink) +
        birds(319, 71, 0.9, ink)
      break
    case 21:
      art +=
        sea(136) +
        cliffs(93, 161, 1.43, near) +
        cliffs(205, 153, 0.68, ink) +
        cliffs(550, 151, 1.32, ink) +
        cliffs(739, 174, 1.69, leaf) +
        pines(727, 96, 0.83, leaf, 6) +
        birds(351, 50, 1.04, ink)
      break
    case 22:
      art +=
        skyline(-91, 144, 1.36, near, gold) +
        skyline(414, 142, 1.35, near, light) +
        skyline(602, 144, 0.92, ink, gold) +
        sea(140) +
        arch(306, 131, 0.64) +
        sail(366, 164, 0.66, ink)
      break
    case 23:
      art +=
        hills +
        sea(141) +
        bridge(131, 119, 1.02, ink, light) +
        sail(601, 147, 0.78, ink) +
        birds(425, 43, 0.91, ink)
      break
    case 24:
      art +=
        hills +
        skyline(227, 136, 0.74, near, cream) +
        fields +
        grove(485, 169, 1.52, grass, 5) +
        pines(17, 172, 1.44, leaf, 6) +
        pines(688, 176, 1.32, ink, 6) +
        cottage(311, 151, 1.28, ink)
      break
    case 25:
      art +=
        hills +
        skyline(104, 133, 0.99, near, light) +
        sea(129) +
        arch(504, 114, 0.8) +
        fields +
        petals('#ef6392') +
        birds(342, 38, 0.84, ink)
      break
    case 26:
      art +=
        ridge(143, 38, far) +
        skyline(537, 144, 0.9, near, light) +
        sea(138) +
        bank(44, 182, 0.81, leaf) +
        birds(273, 58, 1.45, ink) +
        birds(427, 78, 1.06, ink) +
        birds(517, 45, 0.7, ink) +
        grove(10, 180, 0.92, leaf, 5)
      break
    case 27:
      art +=
        ridge(142, 46, far) +
        sea(140) +
        bridge(338, 121, 0.86, ink, cream) +
        cliffs(96, 164, 1.36, leaf) +
        cliffs(719, 160, 0.92, near) +
        pines(62, 108, 0.62, leaf, 4) +
        birds(231, 47, 0.83, ink)
      break
    case 28:
      art +=
        hills +
        pines(-12, 158, 1.12, near, 14) +
        mist +
        fields +
        cottage(331, 153, 1.18, ink) +
        pines(421, 177, 1.63, leaf, 5) +
        pines(684, 181, 1.38, leaf, 4)
      break
    case 29:
      art +=
        ridge(147, 34, far) +
        sea(138) +
        bank(121, 178, 1.08, leaf) +
        cottage(73, 162, 0.92, ink) +
        cottage(168, 164, 0.92, ink) +
        sail(547, 157, 1.42, ink) +
        sail(651, 149, 0.64, ink) +
        birds(276, 41, 0.97, ink)
      break
    case 30:
      art +=
        hills +
        grove(-7, 141, 1.18, near, 9) +
        fields +
        cottage(248, 157, 1.06, ink) +
        cottage(352, 162, 0.84, ink) +
        grove(476, 176, 1.74, leaf, 5) +
        petals('#fffbe0')
      break
    case 31:
      art +=
        ridge(149, 37, far) +
        sea(139) +
        cliffs(647, 162, 1.22, ink) +
        lighthouse(658, 95, 0.76, ink) +
        cottage(146, 171, 0.98, ink) +
        sail(338, 154, 0.88, ink) +
        birds(219, 58, 0.79, ink)
      break
    case 32:
      art +=
        hills +
        sea(143) +
        sail(188, 158, 1.12, ink) +
        sail(268, 153, 0.72, ink) +
        sail(446, 165, 0.94, ink) +
        bank(684, 180, 1.16, ink) +
        grove(607, 171, 1.08, flower, 5) +
        birds(519, 52, 0.88, ink)
      break
    default:
      art +=
        hills +
        fields +
        pines(126, 154, 0.98, leaf, 7) +
        cottage(564, 150, 1.14, ink) +
        birds(367, 56, 0.76, ink) +
        petals(cream)
  }
  return art
}
