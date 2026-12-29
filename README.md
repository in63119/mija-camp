# 미자는 7번까지

**반려견과 캠핑을 예약하기 직전, AI가 추천한 곳에서 우리 개와 장비가 함께 들어갈 자리 번호를 찾습니다.** [8번에서 시작하기](https://dubu-camp-play.vercel.app/) · [18초 세로 시연](demo/harbor.mp4) · [기존 30초 영상](https://www.youtube.com/watch?v=0W9gfoJiYU8)

## GenRank.com API를 어디서 쓰나요?

**[genrank-api.js](genrank-api.js)** 는 Node.js 수집기입니다. [GitHub Actions](.github/workflows/refresh.yml)에서 [발행기](src/publish-live.mjs)와 [collect()](src/sync.mjs)를 거쳐 아래 두 요청을 실제로 보냅니다. 인증은 서버의 `GENRANK_API_KEY`로만 합니다.

| 인증 GET | 화면에서 쓰는 값 |
| --- | --- |
| [GET /api/v2/runs](genrank-api.js#L17-L20) | 지역·전국에 모두 완료된 연속 4주를 골라 같은 질문의 지난주와 비교합니다. |
| [GET /api/v2/questions/{slug}/results](genrank-api.js#L22-L30) | AI별 측정 시각, 장소 ID·순번과 인용 링크를 가져옵니다. 부산의 경우 `places-campsites--busan`, `region_id=busan`입니다. |

[12월 29일 실제 인증 조회 기록](demo/genrank-run.json) · 한국 시각 19시 55분에 로컬에서 전체 조회했습니다. **목록 2회와 결과 28회**로 받은 정제 데이터 168건이 저장본과 모두 일치했습니다. 이 파일은 실행자가 남긴 비교 기록입니다. API 키와 답변 전문은 포함하지 않습니다.

## 실행과 재현

Node.js 24.22.1에서 아래 순서로 실행하고 [로컬 앱](http://127.0.0.1:4177/)을 엽니다. 저장소의 [정제 자료](data/answers.json)를 쓰므로 키가 필요 없습니다.

```sh
npm ci
npm run trace
npm run build
npm start
```

- **저장 자료 대조**　[npm run trace](src/trace.mjs)는 외부 요청 없이 실제 화면과 같은 함수로 GPT의 장소 순서, 시설별 근거, 8번과 7번의 차이, 만석 가정과 100g 차이를 출력합니다.
- **직접 호출**　환경에 본인의 `GENRANK_API_KEY`를 설정한 뒤 `npm run refresh`를 실행하면 인증 조회와 검증, 로컬 정적 빌드가 진행됩니다. 전체 수집 30회, 같은 주 정상 캐시 2회, 한 주 교체 9회입니다. 키를 파일에 적거나 브라우저에 보내지 마세요.
- **공개 서비스**　[실행 기록과 GET 횟수](https://github.com/in63119/mija-camp/actions/workflows/refresh.yml) · [검증한 최신 자료](https://github.com/in63119/mija-camp/blob/live/latest.json). 6시간마다 완료 주를 확인합니다. 수동 실행에서만 `full`을 선택해 28개 질문·주 조합을 다시 가져올 수 있습니다. 웹은 즉시 열리는 정적 페이지에서 검증한 공개 JSON으로 갱신합니다.

**같은 주에 두 경로를 모두 호출하려면** 키를 설정한 환경에서 아래 명령을 실행합니다. 임시 폴더에만 기록하며 사이트에 발행하지 않습니다. 결과에 `failed`가 표시되면 마지막 정상본을 유지한 것입니다. 성공한 경우 로그에 목록 2회와 결과 28회가 따로 표시됩니다.

```sh
out=$(mktemp -d) && MIJA_FULL_REFRESH=1 node src/publish-live.mjs "$out/latest.json"
```

## 캠핑카가 들어가는 8번에서 미자는 왜 멈출까요?

[부산 질문의 GPT 답변](https://www.genrank.com/ko-kr/q/places-campsites--busan#model-answers)에서 추출한 첫 장소는 영도마리노, 둘째는 부산항입니다. 2026년 12월 27일 주 기준입니다. [부산항 공지](https://www.busanpa.com/board/view.bpa?boardId=BBS_0000092&dataSid=33881&menuCd=DOM_000000506001002000)에 따르면 캠핑카는 오토 1~16번, 반려견은 1~7번과 17·18번에 갈 수 있습니다. **둘이 함께 갈 마지막 자리는 7번입니다.**

### 불이 켜진 텐트 20개는 몇 곳일까요?

첫 화면의 **부산항 빼보기**를 누르면 8번을 지키던 미자 뒤로 해가 집니다. 불빛 하나는 우리 개와 장비로 갈 후보가 있는 답변 한 건입니다. 기본 조건에서 불이 꺼지는 20건을 [답변별 판정](src/port-rows.mjs)으로 따라가면 부산항 한 곳만 남습니다. **다시 켜기**를 눌러 같은 답변을 복원할 수 있습니다.

<img src="demo/first.png" width="263" alt="미자 11kg과 캠핑카로 후보가 있는 답변 20건"> <img src="demo/night.png" width="263" alt="부산항을 빼자 텐트 20개가 꺼지고 다른 후보가 있는 답변은 0건"> <img src="demo/seat.png" width="263" alt="7번만 마감됐을 때는 1번부터 6번까지 다른 자리가 있어 20건 유지">

[모바일 시연](demo/harbor.mp4) · [PC 첫 화면](demo/desktop.png) · [7번 도착](demo/arrive.png) · [부산항 전체 제외](demo/decision.png) · [100g 차이](demo/shift.png)

7번의 [공유 엽서](demo/postcard.png)에는 부산항 전체를 뺀 답변 수와 A7만 마감됐을 때의 대안이 함께 찍힙니다. 이름과 체중은 각각 직접 선택한 경우에만 표시합니다.

세로 시연과 위 화면은 이 버전을 Chrome에서 구동해 기록했습니다. 휴대폰 화면 크기는 390×844입니다. 상단의 유튜브 영상은 이전 공개판으로 촬영했습니다.

### 추천이 늘어도 갈 곳이 늘지 않았습니다

부산 일반 캠핑 질문에 반려견 조건은 없습니다. 2026년 12월 6·13·20·27일에 시작한 4주간 6개 AI의 [부산 답변 24건](https://dubu-camp-play.vercel.app/q/places-campsites--busan/)에 [시설 수칙](data/camps.json)과 [자리별 판정](src/rules.mjs)을 결합했습니다. 전체 7개 질문에서 168건을 수집하고 [시설 32곳](https://dubu-camp-play.vercel.app/camping/)의 규정을 따로 확인했습니다.

- **미자 한 마리 · 11kg · 캠핑카**　[첫 장소만 보면 7건, 끝까지 읽으면 20건](src/personal.mjs)에 후보가 있습니다. 12월 20일 주 4건에서 27일 주 6건으로 늘어도 두 주 모두 부산항 한 곳입니다.
- **A7만 마감**　남은 1~6번 중 한 자리를 누르면 해당 번호의 수칙과 NOL 날짜 확인으로 이어집니다. [부산항 전체를 제외](src/availability.mjs)하면 20건 중 다른 후보가 남는 답변은 0건입니다. 전체 24건 중 13건에는 미확인 항목이 남습니다. 실제 빈자리는 예약처에서 확인하세요.
- **100g 차이 보기**　부산항을 뺀 같은 구글 AI 개요 답변에서 강아지 한 마리와 텐트로 갈 첫 후보가 8kg일 때 3번째 화명에서 8.1kg일 때 5번째 삼락으로 바뀝니다. 예시는 내 조건을 바꾸지 않습니다.
- **울산까지 갈 수 있다면**　[울산 답변](https://www.genrank.com/ko-kr/q/places-campsites--ulsan#model-answers)에서 황방산을 찾아 별도로 판정합니다. 승용·승합·포터 개조형 5.49m는 101번, 버스·트럭 개조형 5.5m는 111번부터 확인합니다. 차량 내 동반 숙박은 운영사에 확인하세요.

### 다음 예약 전에

‘우리 개로 바꾸기’에서 체중·마릿수·장비를 입력하세요. 기억하기를 선택한 브라우저에서 다음 방문에 [같은 조건으로 지난주와 비교](src/weekly.mjs)합니다. 이 정보는 수집기로 보내지 않습니다. 질문 링크는 최신 원문으로 연결되며 이전 주 순서는 앱의 ‘수집 당시 기록’에서 확인합니다.

수집이 늦거나 실패하면 [마지막 정상 자료와 시점](src/live-client.mjs)을 표시하고 ‘다시 확인’을 제공합니다. 응답 없음·장소 미추출·시설 미확인·규정 제한을 구분합니다. `npm test`와 `npm run build && npm run qa`로 로컬에서 확인할 수 있습니다.

출처 GenRank.com · [시설별 출처와 확인일](BUSAN-SOURCES.md) · [다른 지역](NEAR-SOURCES.md) · [운영·검증 방법과 제작 도구](GUIDE.md) · [API 문서](https://www.genrank.com/data/api)


### 조회가 늦거나 끊기면

공개 자료를 확인하는 동안에도 저장해 둔 답변으로 8번에서 7번을 비교할 수 있습니다. [응답 지연](demo/slow.png)과 [조회 실패 후 다시 확인](demo/retry.png)은 Chrome에서 응답을 보류한 뒤 HTTP 503을 돌려준 모의 화면입니다. [브라우저 검사](test/live-browser.mjs)에서는 새 측정 주, 빈 답변, 잘못된 자료와 재시도를 따로 확인합니다.
