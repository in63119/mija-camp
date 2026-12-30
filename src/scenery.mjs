import { landscape, palette } from './landscape.mjs'
import { evening, headlight } from './port-art.mjs'

const line = '#34352c',
  white = '#fff9e9',
  red = '#ef502d'
const stroke = `stroke="${line}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"`
// Mija, the brindle pug: warm brown coat, charcoal stripes, caramel light.
const coat = {
  base: '#935c35',
  far: '#6d432b',
  caramel: '#c98443',
  gold: '#e6ab5c',
  stripe: '#3a2a25',
  ear: '#403029',
  mask: '#4d2c1f',
  lip: '#80523d',
  blush: '#f2a58c',
  ink: '#191516',
}
function face(state) {
  const happy = state === 'pass',
    wait = state === 'block'
  const skull =
    'M112 62C112 36 132 23 158 23C188 22 208 38 209 62C214 72 215 90 205 102C196 115 180 120 164 120C143 121 122 115 113 100C106 88 107 73 112 62Z'
  const eyes = happy
    ? `<path fill="none" stroke="${coat.ink}" stroke-width="6.5" d="M130.5 78Q144 57 157.5 78M184 76Q194.5 56 204.5 75"/>`
    : `<g class="blink">${[
        [144, 74, 1],
        [194, 72, 0.84],
      ]
        .map(
          ([x, y, s]) =>
            `<g transform="translate(${x} ${y}) scale(${s} 1)"><circle r="14.5" fill="${coat.ink}"/><circle r="11.8" fill="${white}"/><circle cx="1.5" r="10.6" fill="#a9551f"/><path d="M-5 5Q2 11 9 4Q7 9 2 9Q-3 9-5 5Z" fill="${coat.gold}"/><circle cx="2" cy="-.5" r="6.8" fill="${coat.ink}"/><circle cx="-2" cy="-5" r="3.9" fill="white"/><circle cx="6" cy="4" r="1.9" fill="white"/></g>`,
        )
        .join('')}</g>`
  const lips = wait
    ? 'M171 93v7M155 109Q160 101 171 100Q182 101 187 108'
    : 'M171 93v8M152 102Q161 111 171 101Q181 111 190 101'
  const mouth = happy
    ? `<path d="M154 102Q163 107 171 101Q180 107 189 101C188 113 181 118 172 118C162 118 155 113 154 102Z" fill="#7b2b29" stroke="${coat.ink}" stroke-width="3.2"/>
  <g class="pant"><path d="M163 109Q172 105 181 108C183 118 180 123 173 123C165 123 162 118 163 109Z" fill="#ff8b86" stroke-width="2.8"/><path d="m172 110 .5 6" stroke="#c9545a" stroke-width="2.2"/></g>`
    : `<path d="${lips}" fill="none" stroke="${coat.lip}" stroke-width="7"/><path d="${lips}" fill="none" stroke="${coat.ink}" stroke-width="3.6"/>`
  const brows = happy
    ? 'M134 53Q142 47 151 51M182 50Q189 46 196 51'
    : wait
      ? 'M132 57Q143 56 152 48M180 47Q187 54 197 55'
      : 'M133 56Q141 50 151 54M181 49Q188 43 196 48'
  return `<g transform="rotate(${happy ? -3 : wait ? 4 : -11} 150 100)"><g class="head">
   <path fill="${coat.base}" d="${skull}"/>
   <g stroke="none"><g fill="${coat.caramel}">
   <path d="M126 73C122 55 139 44 154 53C163 59 163 70 161 78Q144 57 126 73ZM180 74C178 58 187 46 199 53C207 58 210 67 208 76Q195 57 180 74Z"/>
   <path d="M111 82C117 74 127 82 137 90C147 98 146 110 135 114C119 111 109 97 111 82ZM210 80C202 80 198 91 199 101C200 106 204 104 207 98Q212 90 210 80Z"/>
   <path d="M154 27C151 35 154 42 159 48C161 41 160 33 164 26ZM171 26C174 33 173 40 171 47C176 43 178 35 177 26Z"/></g>
   <path fill="${coat.stripe}" d="M148 25C143 32 144 39 149 46C150 39 151 32 156 24ZM163 24C161 32 165 40 167 49C171 41 172 32 170 24ZM178 24C181 32 180 38 177 45C184 40 187 33 186 26Z"/>
   <path fill="${coat.stripe}" d="M109 79C115 77 120 80 125 85C119 84 114 86 109 89ZM113 100C120 95 127 97 133 103C126 102 121 105 119 108ZM212 83C207 82 204 85 202 89C206 88 209 90 211 92Z"/>
   <g fill="${coat.blush}"><ellipse cx="129" cy="93.5" rx="9.5" ry="5.5"/><ellipse cx="203.5" cy="91.5" rx="5.5" ry="4.8"/></g></g>
   <path fill="none" d="${skull}"/>
   <path fill="${coat.ear}" d="M184 26C195 14 214 20 219 34C223 47 222 61 215 70C203 59 189 44 184 26Z"/>
   <path fill="none" d="M197 28Q210 31 212 47" stroke="#765645" stroke-width="4"/>
   <g class="ear"><path fill="${coat.ear}" d="M145 27C131 14 109 18 103 33C97 47 101 66 110 77C121 72 136 49 145 27Z"/>
   <path fill="none" d="M111 49Q110 32 126 26" stroke="#765645" stroke-width="5"/></g>
   <path fill="${coat.mask}" stroke-width="3.6" d="M170 82C156 79 143 89 143 101C143 113 156 117 170 113C182 117 197 112 198 100C198 88 184 79 170 82Z"/>
   <path fill="none" d="M150 98Q151 92 156 90M186 90Q191 92 192 97" stroke="#8b7568" stroke-width="3.4"/>
   <path fill="none" d="M159 61Q169 54 179 60M164 71Q170.5 65 177 70" stroke="${coat.stripe}" stroke-width="5"/>
   <g stroke="none">${eyes}</g>
   <path d="${brows}" fill="none" stroke="${coat.stripe}" stroke-width="4.4"/>${mouth}
   <path d="M160 85C160 77 182 76 183 84C183 90 176 95 171 95C166 95 160 91 160 85Z" fill="${coat.ink}" stroke="none"/>
   <path d="M165.5 82.5Q169 80.5 174 81" fill="none" stroke="${white}" stroke-width="2.8"/>
  </g></g>`
}
function puppy(state) {
  const wait = state === 'block',
    happy = state === 'pass'
  const paw = (x, far, front) => {
    const lifted = !far && front && wait
    const angle = lifted ? -58 : far ? 0 : front ? -3 : 3
    return `<g transform="translate(${x},131) rotate(${angle})"><g class="leg ${far === front ? 'pair-a' : 'pair-b'}">
    <path d="M-14 0C-15 13-12 23-12 32Q-13 42-3 42H14Q24 42 22 34Q20 27 14 26L15 0" fill="${far ? coat.far : coat.base}"/>
    ${far ? '' : `<path d="M-12 9C-5 7 2 10 7 16C-1 15-6 17-11 20Z" fill="${coat.stripe}" stroke="none"/><path d="M2 30Q11 27 17 32" fill="none" stroke="${coat.caramel}" stroke-width="4"/>`}
    ${lifted ? `<path d="M-6 36.5h8M9 36.5h.2M16 35.5h.2" stroke="#efa58f" stroke-width="5.5"/>` : `<path d="M6 41v-5M14 41v-5" stroke-width="2.8"/>`}</g></g>`
  }
  const trunk =
    'M48 148C34 130 42 103 68 97C90 92 108 94 128 84L166 104C176 124 171 150 148 157C122 164 92 162 72 159C60 158 53 155 48 148Z'
  const curl =
    'M72 118C50 108 33 94 33 74C33 62 43 55 54 55C64 55 71 63 71 73C71 82 64 88 55 88C48 88 44 83 45 77C46 72 50 70 54 71'
  return `<g data-breed="brindle-pug" ${stroke}>
    <g transform="rotate(${wait ? -14 : happy ? 8 : 0} 66 122)"><g class="tail"><g transform="translate(0 13)"><circle cx="53" cy="73" r="17" fill="${line}" stroke="none"/><path d="${curl}" fill="none" stroke-width="15"/><path d="${curl}" fill="none" stroke="${coat.caramel}" stroke-width="9.6"/>
    <path d="M28.5 77Q33 74 37.5 77L39 83Q34 80 30 83ZM45 52Q47 56 48 60L54 59.5Q51 55 51 50.5ZM66 72Q71 70 75.5 72L74 78Q70 76 66 77Z" fill="${coat.stripe}" stroke="none"/></g></g></g>
    ${paw(84, true, false)}${paw(143, true, true)}
    <g class="torso">
    <path fill="${coat.base}" d="${trunk}"/>
    <g stroke="none"><path fill="${coat.caramel}" d="M47 111C43 119 48 127 54 130C56 121 51 114 53 105ZM65 99C62 110 65 121 72 130C76 119 72 109 77 96ZM87 96C84 109 87 124 95 137C98 126 93 112 96 95ZM146 147C158 140 164 130 167 116C172 134 166 149 150 155Z"/>
    <path fill="${coat.gold}" d="M68 101C66 108 67 114 71 119C72 112 71 107 74 100ZM89 98C88 106 89 112 92 118C93 111 92 105 94 97Z"/>
    <path fill="${coat.stripe}" d="M55 103C50 112 53 122 59 130C60 119 61 110 67 98ZM76 96C71 108 75 123 83 137C85 123 82 109 88 95ZM97 103C92 115 96 130 106 144C109 132 103 118 106 104ZM42 124C47 129 48 139 53 149C45 144 41 135 42 124ZM86 160C83 153 86 147 92 143C92 150 95 155 97 160Z"/></g>
    <path fill="none" d="${trunk}"/>
    <path class="knot" fill="${red}" d="M117 101Q98 78 80 86l12 7-7 9q13 0 30 8Z"/>
    <path d="M109 90Q121 107 164 116L142 149Q112 135 103 98Z" fill="${red}"/>
    <path d="M113 107Q120 125 140 136L150 122" fill="none" stroke="#ffc65c" stroke-width="3.4"/>
    <circle cx="140" cy="127" r="3.4" fill="#ffc65c" stroke="none"/>
    </g>${paw(61, false, false)}${paw(121, false, true)}
    ${face(state)}
    </g>`
}
const dog = `<g transform="scale(.54)">${puppy('pass')}</g>`
function reaction(state) {
  if (state === 'neutral') return ''
  return `<g class="reaction" transform="translate(580 95)"><g class="pop">${
    state === 'pass'
      ? `<path d="M0 17C-49-2-13-37 1-15C18-40 46-1 0 17Z" fill="#fa5346" stroke="#fff8de" stroke-width="5" transform="rotate(12)"/><path d="M34-21v16m-8-8h16M-29-34v14m-7-7h14" stroke="#fffbea" stroke-width="5" stroke-linecap="round"/>`
      : `<g transform="rotate(11)"><path d="M-29 1a30 30 0 1 1 23 28l-20 7 5-15Q-29 12-29 1Z" fill="#fffae9" stroke="${line}" stroke-width="3.5"/><path d="${state === 'block' ? 'M0-15V3' : 'M-10-8C-10-20 12-20 9-8Q9-4 4-2L0 2V4'} M0 15v.2" fill="none" stroke="${state === 'block' ? '#d84323' : '#865008'}" stroke-width="8" stroke-linecap="round"/></g>`
  }</g></g>`
}
function tent() {
  return `<g ${stroke.replace('4.5', '3.6')}>
  <path d="M49 254 161 118 324 251M197 124 304 250" stroke="#fff3cb" fill="none"/>
  <path d="M52 259l-6-14m280 11 5-14" fill="none"/>
  <path fill="#d7782e" d="M65 246Q125 178 159 123L226 132L297 246Z"/>
  <path fill="#ffc75d" d="M159 123Q174 177 213 247H65Q120 184 159 123Z"/>
  <path fill="#ef9840" stroke="none" d="M159 127Q166 184 182 245H99Z"/>
  <path fill="#294a3e" d="M97 246Q143 188 155 148Q164 212 189 246Z"/>
  <path fill="#4e7060" stroke="none" d="M156 161L168 245H104Q142 192 156 161"/>
  <path fill="#dd5f32" d="M155 146 146 246H99Q133 198 155 146"/>
  <path fill="#fff1c1" d="M155 146 139 219l-36 18Q137 192 155 146Z"/>
  <path fill="#fbb84c" d="M158 117 227 125 244 145 165 138 151 132 133 137Z"/>
  <path fill="#467374" stroke="#f9be67" d="M204 164 239 166 259 202 222 201Z"/>
  <path d="m222 167 18 34m-25-18 32 1M66 241h227" stroke="#ffdc91" stroke-width="3"/>
  <path fill="#744e31" d="M42 248H312V258H42Z"/>
  <path d="M47 256V145Q47 127 63 127H78V139M61 157H95" fill="none"/>
  <path fill="#f9cc69" d="M67 158H89V191H67Z"/>
  <path fill="#44705c" d="M65 157L74 140H82L92 157ZM63 191H93V197H63Z"/>
  <circle class="lamp" cx="78" cy="173" r="24" fill="#ffed8b" stroke="none" opacity=".42"/>
  <path d="M44 139Q104 147 157 113" stroke-width="2.5" fill="none"/>
  <path d="M93 138l12 17 6-20M124 130l14 12 2-20" fill="${red}" stroke-width="2"/>
  </g>`
}
function van(trailer) {
  const wheel = (x) => `<g transform="translate(${x} 237)">
 <circle r="23" fill="#39433b"/><circle r="12" fill="#ffedc8"/><circle r="4" fill="#94846a" stroke="none"/></g>`
  return `<g ${stroke}>
 <path d="M104 158V128H231V157" fill="none"/>
 <rect x="116" y="112" width="70" height="27" rx="6" fill="#c16a32"/>
 <path d="M129 114v22m42-22v22m-32-26v-5h19v5" stroke-width="3.5" fill="none"/>
 <rect x="190" y="117" width="33" height="21" rx="6" fill="#86ae7e"/>
 <path d="M76 160Q76 137 101 137H${trailer ? 237 : 246}Q272 137 272 158V164H${trailer ? 272 : 244}L${trailer ? '272 219Q272 240 252 240' : '265 165L289 196Q313 196 313 214V240'}H96Q76 240 76 220Z" fill="#ffefcd"/>
 <path fill="#df6731" stroke-width="3.5" d="M77 202H${trailer ? '271V221Q271 240 251 240' : '301Q312 202 312 216V240'}H96Q77 240 77 220Z"/>
 <path fill="none" stroke="#ffbc5c" stroke-width="5" d="M80 211H${trailer ? 268 : 307}"/>
 <path d="M84 151H236" stroke="#e0b880" stroke-width="6"/>
 <rect class="cabin-window" x="94" y="165" width="67" height="28" rx="5" fill="#457272" stroke-width="3.5"/>
 <path stroke="none" class="cabin-glint" fill="#84bcb6" d="M99 167H144L127 190H99Z"/>
 <path d="M125 166V192" stroke-width="3"/>
 <path d="M174 238V170Q174 164 181 164H206Q212 164 212 170V238Z" fill="#f9e4c1" stroke-width="3.5"/>
 <rect x="182" y="173" width="22" height="21" rx="3" fill="#558988" stroke-width="3"/>
 <path d="M182 204h6M228 210h10" stroke-width="3"/>
 ${
   trailer
     ? `<rect x="226" y="165" width="31" height="28" rx="5" fill="#53827f"/>
 <path d="M267 232H318M300 232V251"/><circle cx="300" cy="253" r="5"/>${wheel(139)}`
     : `<path d="M224 196V166H263L284 196Z" fill="#4c7c7d"/>
 <path d="M227 169H256L242 194H227Z" fill="#8ec7c2" stroke="none"/>
 <path d="M242 166V196" stroke-width="3"/>
 <rect x="298" y="213" width="15" height="11" rx="4" fill="#ffea96" stroke-width="3"/>
 <path d="M294 234H317" stroke-width="9"/>${wheel(262)}${wheel(121)}`
 }
 <path d="M76 209H83V223H76Z" fill="${red}" stroke-width="2"/>
 <path d="M65 159V228M77 163H65M77 187H65M77 213H65" stroke-width="3"/>
 </g>`
}
// Stars fly away from the landing spot. Static cards keep the original illustration.
function sparks() {
  const points = [
    [349, 125, -34, -48],
    [418, 77, -18, -46],
    [511, 65, 12, -46],
    [589, 160, 48, -49],
    [352, 198, -35, -10],
    [600, 235, 51, 8],
  ]
  return `<g class="sparks" opacity="0">${points.map(([x, y, dx, dy], i) => `<g transform="translate(${x} ${y})"><path style="--x:${dx}px;--y:${dy}px" fill="${i % 2 ? '#ffbe37' : '#fff2ad'}" stroke="#fffef9" stroke-width="2" d="M0-14Q2-2 11 0Q2 2 0 14Q-2 2-11 0Q-2-2 0-14Z"/></g>`).join('')}</g>`
}
function sign(number, state) {
  const board = { pass: '#196049', block: '#ae401e', check: '#86571d', neutral: '#475c4d' }[state]
  return `<g transform="translate(680 206)">
 <g ${stroke.replace('4.5', '3')}><path fill="#b07139" d="M-11 65V-7H11V65Z"/>
 <path d="M-5 62V28" stroke="#ebae61"/>
 <rect x="-57" y="-47" width="114" height="88" rx="11" fill="#96502b"/>
 <rect x="-57" y="-50" width="114" height="84" rx="11" fill="#f3bb70"/>
 <rect x="-50" y="-43" width="100" height="70" rx="7" fill="${board}" stroke-width="2.5"/></g>
 <path d="M-43-36h1M42 20h1" stroke="#ffe2a7" stroke-width="5" stroke-linecap="round"/>
 ${
   number
     ? `<text x="0" y="10" text-anchor="middle" font-family="Georgia,serif" font-weight="bold" font-size="${number >= 100 ? 43 : 54}" fill="#fff9df">${number}</text>`
     : `<path d="${state === 'pass' ? 'M-21-6-6 7 21-22' : state === 'block' ? 'M-16-24 16 8M-16 8 16-24' : state === 'check' ? 'M-14-18C-13-38 20-34 14-20Q13-15 2-10V-6M2 8v1' : 'M-26 12 6-30M-6-30 26 12H-26M-10 12 0-5 10 12'}" stroke="#fff9df" fill="none" stroke-width="9" stroke-linejoin="round" stroke-linecap="round"/>`
 }</g>`
}
function spray(x, y, s, p) {
  return `<g transform="translate(${x} ${y}) scale(${s})"><path fill="${p.leaf}" d="M-27 6Q-40-21-17-12Q-10-43 3-16Q32-30 21-8Q40-10 31 6Z"/><path fill="${p.shade}" d="M-23 7Q-34-16-9-4Q-12-23 7-6Q17-17 27 6Z"/>
 <g fill="${p.flower}"><circle cx="-16" cy="-12" r="5"/><circle cx="12" cy="-16" r="4"/><circle cx="3" cy="-4" r="3.5"/></g></g>`
}
function art(gear, number, state, key, prefix = 'stage') {
  const p = palette(key || '00')
  const portEvening = prefix === 'stage' && key === '01' && number === 8 && gear === 'camper'
  return `<svg class="land ${state}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 330" aria-hidden="true">
  ${portEvening ? evening(landscape(key, prefix)) : landscape(key || '00', prefix)}
  <path d="M0 209Q168 218 323 209T800 212V330H0Z" fill="${p.grass}"/>
  <path d="M-10 261Q172 235 329 249T801 230V269Q665 254 635 286T365 299Q170 270 42 299L0 303Z" fill="${p.sand}"/>
  <path fill="none" d="M5 250l16-3m24 41 22-3m147-14h18m13 7h9m55-4h23m255 0h15m-34 18h31m123-38h24m-9 7h7M99 267h57" stroke="${p.shade}" opacity=".52" stroke-width="5" stroke-linecap="round"/>
  ${[
    [26, 232, 1.4],
    [749, 229, 1],
    [790, 235, 1.65],
    [309, 231, 0.75],
    [652, 235, 0.8],
    [63, 225, 0.8],
  ]
    .map((args) => spray(...args, p))
    .join('')}
  <g fill="${p.ink}" opacity=".24"><ellipse cx="186" cy="253" rx="145" ry="11"/><ellipse cx="681" cy="271" rx="39" ry="6"/><ellipse class="shadow" cx="460" cy="280" rx="98" ry="10"/></g>
  ${portEvening ? headlight : ''}
  ${gear === 'tent' ? tent() : van(gear === 'caravan')}<g class="sign">${sign(number, state)}</g>
  <g transform="translate(346 105)"><g class="dubu">${puppy(state)}</g></g>${reaction(state)}${prefix === 'stage' && key === '01' && number === 7 && state === 'pass' ? sparks() : ''}
  <g class="flowers">${[
    [21, 325, 2.6],
    [97, 329, 1.4],
    [146, 319, 0.75],
    [257, 314, 0.35],
    [760, 326, 2.6],
    [689, 333, 1.1],
    [657, 273, 0.45],
    [608, 315, 0.55],
  ]
    .map((args) => spray(...args, p))
    .join('')}
  <path fill="none" d="M321 320l-5-9m7 9 6-9M43 277l-4-8m6 9 6-11m486 49-4-9m6 9 7-12M695 286l7-8m-12 8-5-6" stroke="${p.leaf}" stroke-width="4" stroke-linecap="round"/>
  </g></svg>`
}
export { dog, art, puppy }
