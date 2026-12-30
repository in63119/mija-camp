import { dog, puppy } from './scenery.mjs'

// 같은 캠프 그림을 초대장과 체험이 공유한다. SVG의 ID는 두 그림이 한 화면에 있어도 겹치지 않는다.
export function nightScene(svg) {
  return svg
    .replaceAll('duo-', 'trail-')
    .replace(
      /<!--strand-->[\s\S]*?<!--\/strand-->/,
      `
      <path d="M0 3q144 70 288 0M432 3q144 70 288 0" stroke="#142339" stroke-width="3" fill="none"/>
      <g id="trail-bulbs"><!--lights--></g>`,
    )
    .replace(
      '<!--mija-->',
      `<g class="friend-happy">${dog}</g>
      <g class="friend-sad" transform="scale(.54)">${puppy('block')}</g>`,
    )
    .replace(
      '<!--puzzled-->',
      `<g class="friend-sad">
      <path d="M15 43l12-5m29 0 12 5M30 68q8-8 17 0" fill="none"/>
      <g fill="#362920" stroke="none"><ellipse cx="23" cy="51" rx="5" ry="6"/><ellipse cx="61" cy="51" rx="5" ry="6"/></g>
      <g fill="white" stroke="none"><circle cx="24" cy="49" r="2"/><circle cx="62" cy="49" r="2"/></g>
      </g>`,
    )
    .replace(
      '<!--pause-->',
      `<g class="friend-sad" fill="#fff4d4"><circle cx="345" cy="89" r="4"/><circle cx="358" cy="89" r="4"/><circle cx="371" cy="89" r="4"/></g>`,
    )
}
