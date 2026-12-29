// 낮의 깃발과 밤의 대교는 같은 부산항 장면의 일부다. 불빛 개수는 집계 행이 결정한다.
const fabric = ['#f35b36', '#ffce54', '#0b8276', '#fff5cc']
export const flags = `<svg class="garland" viewBox="0 0 800 125" aria-hidden="true" focusable="false">
 <path d="M-6 3Q143 135 402 -15" fill="none" stroke="#483f37" stroke-width="3"/>
 ${[18, 63, 112, 163, 217, 270, 320, 367]
   .map(
     (x, i) =>
       `<g transform="translate(${x} ${[21, 43, 57, 64, 62, 51, 31, 9][i]}) rotate(${[31, 20, 10, 1, -7, -16, -22, -28][i]})">
    <path fill="${fabric[i % 4]}" stroke="#5f4134" stroke-width="2" stroke-linejoin="round" d="M-17 0H17L1 42Z"/>
    <path d="M-15 4H15" stroke="#fff6cb" opacity=".65" stroke-width="2"/></g>`,
   )
   .join('')}
 <path d="M483 46q9 -5 18 5 4 -10 15 -11M536 21q7 -3 13 4 3 -8 11 -9" stroke="#602f28" fill="none" stroke-linecap="round" stroke-width="3"/>
 <g fill="#fff2c8"><path d="M419 12l2 8 8 2-8 2-2 8-2-8-8-2 8-2zM286 69l2 7 6 2-6 2-2 7-2-7-6-2 6-2z"/></g>
</svg>`

// 부산항대교 너머 하늘과 물에 비친 달. 꺼져야 하는 텐트는 이 그림에 넣지 않는다.
export const nightBridge = `<svg class="night-bridge" aria-hidden="true" focusable="false" viewBox="0 0 640 140" preserveAspectRatio="xMidYMax slice">
 <defs>
  <linearGradient id="night-sea" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#498598"/><stop offset="1" stop-color="#0a343c"/></linearGradient>
  <linearGradient id="night-haze" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#87547a" stop-opacity="0"/><stop offset="1" stop-color="#d67b69"/></linearGradient>
 </defs>
 <path fill="url(#night-haze)" d="M0 0H640V89H0z"/>
 <circle cx="475" cy="42" r="25" fill="#ffdc92" opacity=".09"/><circle cx="475" cy="42" r="18" fill="#ffe6a3"/>
 <path fill="#152e4a" d="M0 28L50 43 103 41 149 66 242 60 323 83 400 76 474 84 580 54 640 40V100H0Z"/>
 <path fill="#0b2436" d="M0 36H21V24H44V47H51V31H69V48H85V25H90V8H93V25H101V56H110V41H124V53H137V43H146V74H158V61H171V68H182V93H0ZM640 22H625V40H607V36H587V13H581V9H574V13H569V58H560V36H551V39H542V60H530V48H522V74H509V67H490V92H640Z"/>
 <path stroke="#ffcf8a" stroke-width="3" stroke-dasharray="4 6" d="M0 52h93m-78 9h120M89 32h10M105 67h42M548 48h13m10 -11h12m-12 -9h12m13 25h44m-75 9h75"/>
 <path fill="url(#night-sea)" d="M0 89H640V140H0Z"/>
 <g fill="none" stroke="#092338">
 <path d="M220 98V15M395 98V15M83 87Q305 59 548 87" stroke-width="6"/>
 ${[220, 395].map((x) => `<path d="${Array.from({ length: 7 }, (_, i) => `M${x} ${19 + i * 6}l-${80 - i * 11} ${58 - i * 6}m${80 - i * 11} -${58 - i * 6}l${80 - i * 11} ${58 - i * 6}`).join('')}" stroke-width="1.8"/>`).join('')}
 <path d="M83 84Q305 56 548 84" stroke="#ffcca1" stroke-width="2" stroke-dasharray="4 4"/>
 <path stroke="#fe9277" stroke-width="3" d="M220 12v3M395 12v3"/>
 <path d="M453 94h46m-38 5h29m-35 5h22m-6 6h23m-26 5h14M36 95h54m-42 5h34m516 6h27M218 99h23m123 -1h28" stroke="#ffdaa1" stroke-width="3" opacity=".85"/>
 <path stroke="#81b5c0" stroke-width="2" d="M252 108h64m74 4h18m-228 -7h17m326 -6h65M99 97h29"/>
 </g>
 <path fill="#0a343c" d="M0 95Q76 137 204 124T466 126Q570 134 640 93V142H0Z"/>
</svg>`

// 항구를 뺄 때 같은 자리에서 해가 지고, 이전 상태로 돌아가면 노을이 복원된다.
export function evening(scene) {
  const stars = Array.from(
    { length: 26 },
    (_, i) => `<circle cx="${(i * 229 + 17) % 790}" cy="${(i * 53 + 11) % 86}" r="${1 + (i % 3) * 0.45}"/>`,
  ).join('')
  return `<g class="skyline">${scene}</g><g class="moonrise" opacity="0" fill="#fff1bd">
    <defs><linearGradient id="blue-hour" x2="0" y2="1">
      <stop stop-color="#142b4a"/><stop offset=".75" stop-color="#1d3154" stop-opacity=".5"/>
      <stop offset="1" stop-color="#f89978" stop-opacity="0"/>
    </linearGradient></defs>
    <path fill="url(#blue-hour)" d="M0 0H800V127H0Z"/>
    ${stars}
    <circle cx="351" cy="36" r="26" opacity=".1"/>
    <path d="M357 16a20 20 0 1 0 13 28 19 19 0 0 1-13-28" />
    <path stroke="#ffd780" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="1 10"
      d="M2 144h306m21 0h300m18 -3h126M9 124h36m685 -18h47M74 95h35M23 117h25"/>
    <path stroke="#ffc57b" stroke-width="3" opacity=".76" d="M344 156h27m-33 8h19m-13 11h33m-39 13h20m-11 9h14"/>
  </g>`
}

// 캠핑카의 전조등을 따라 미자의 발치까지만 밝힌다.
export const headlight = `<g class="moonrise" opacity="0">
  <defs>
    <radialGradient id="night-field" cx=".56" cy=".62" r=".55">
      <stop stop-color="#ffcb68" stop-opacity=".15"/>
      <stop offset=".55" stop-color="#122e4b" stop-opacity=".6"/>
      <stop offset="1" stop-color="#0b243e" stop-opacity=".8"/>
    </radialGradient>
    <linearGradient id="beam" x2="1" y2="0"><stop stop-color="#fff9cf" stop-opacity=".86"/><stop offset="1" stop-color="#ffcf62" stop-opacity="0"/></linearGradient>
  </defs>
  <path fill="url(#night-field)" d="M0 209Q168 218 323 209T800 212V330H0Z"/>
  <path fill="url(#beam)" d="M305 215L538 183V307L305 224Z"/>
</g>`
