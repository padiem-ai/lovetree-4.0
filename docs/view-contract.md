# 보기 약속 — 새 시안을 끼울 때 보는 안내

#1375 1단계. 화면마다 **그리는 부분(보기)** 만 갈아 끼울 수 있게 깐 틀이다. 지금 화면은 각 화면의 **기본 보기**이고, 이 틀을 깔면서 겉모습은 바뀌지 않았다.

## 한눈에

- 보기를 등록하고 고르는 곳은 하나다: `public/v41/views/view-registry.js` (모듈에서는 `view-registry.mjs`).
- 화면 공용 코드가 **순간·트리 데이터**와 **공용 동작**을 `ctx`로 넘긴다. 보기는 받은 것으로 그리기만 한다.
- 보기는 저장·방문 기록·주소·셸 메시지를 직접 건드리지 않는다. 필요한 일은 `ctx.actions`를 부른다.
- 보기마다 따로 저장하는 값은 만들지 않는다. 고른 보기는 화면이 이미 가진 설정값(예: 서재의 보기 설정)이나 문서 안 선택으로만 정한다.

## 보기가 지키는 것

보기는 "만드는 함수"로 등록한다. 만드는 함수는 아래 네 가지를 가진 물건을 돌려준다.

| 이름 | 언제 불리나 | 할 일 |
| --- | --- | --- |
| `mount(ctx, scope)` | 화면에 붙을 때 한 번 | `ctx.host` 안에 그린다. 리스너·타이머·관찰자는 `scope`에 맡긴다. |
| `layout(ctx)` | 데이터나 크기가 바뀔 때 | 새로 받은 `ctx.data`로 다시 그리거나 배치한다. 스스로 따라가는 보기는 비워 둔다. |
| `move(ctx, direction)` | 이전·다음 같은 이동 요청 | 그 방향으로 옮긴다(`'prev'`·`'next'` 등 화면이 정한 말). |
| `destroy()` | 화면을 떠나거나 다른 보기로 바꿀 때 | 남은 것을 치운다. `scope`에 맡긴 것은 자동으로 풀린다. |

첫 그림을 마치면 `globalThis.LT41_viewPainted?.(ctx.screen, visible => visible('<그린 것의 선택자>'))`로 셸에 알린다(셸이 화면 준비를 이 신호로 안다).

선택: `requests` — 공용 코드가 보기에 부탁하는 일(예: 첫 화면의 `motion(paused)`). 없는 부탁은 아무 일도 일어나지 않는다.

### ctx (입력과 동작)

```js
{
  screen,            // 'home' | 'shelf' | ...
  host,              // 그릴 자리
  data: { moments, trees, ... },   // 순간·트리 데이터(화면마다 덧붙는 값은 아래 표)
  display: { theme, ... },         // 표기 설정(읽기만)
  actions: {
    open(item),      // 열기: 순간을 연다
    collect(),       // 담기: 새 순간 쓰기
    add(item),       // 순간 추가: 그 순간 다음에 잇기(item 없이 부르면 지금 트리에)
    back()           // 뒤로 가기
  }
}
```

`item`은 `ctx.data.moments`에서 받은 순간을 그대로 넘긴다(`id`·`treeId`).

트리·보드·책처럼 셸 안 프레임으로 뜨는 화면은 `frameContext({ screen, host, source: window.LTDEMO, types: MSG })`로 같은 모양의 ctx를 만든다(`view-registry`). 열기는 책으로 열기, 담기·순간 추가는 셸의 쓰기 창, 뒤로 가기는 방문 기록 한 칸이다. 이때 `data`에는 `tree`·`selected`·`readOnly`·`source`가 덧붙는다.

### scope (정리 묶음)

`scope.on(target, type, handler, options)`, `scope.timeout(fn, ms)`, `scope.interval(fn, ms)`, `scope.frame(fn)`, `scope.observe(observer, ...args)`, `scope.track(cleanup)`, `scope.signal`.
보기가 떠날 때 건 역순으로 모두 풀린다. `addEventListener`에 `{ signal: scope.signal }`을 줘도 된다.

## 새 보기를 끼우는 순서

1. 보기 파일을 만든다: `public/v41/views/<화면>/<보기-이름>.mjs` (이름은 영문 소문자 kebab-case).
2. 그 화면의 등록 파일에 한 줄을 더한다: `registerView('<화면>', '<보기-이름>', 만드는함수)`.
3. 그 화면의 공용 기능 시험이 새 보기에도 그대로 도는지 본다(아래 "시험").
4. 스타일은 기존 역할 변수(`public/v41/identity.css`의 `--lt-*`)를 쓴다. `!important`·인라인 style은 늘리지 않는다(`tools/v41-style-ratchet.mjs`).

기본 보기를 바꾸는 일(등록할 때 `{ default: true }`)은 겉모습이 바뀌므로 따로 결정받는다.

## 화면별 지금 상태

| 화면 | 화면 이름 | 기본 보기 | 등록하는 곳 | data에 덧붙는 값 |
| --- | --- | --- | --- | --- |
| 서재 | `shelf` | `shelf` (그 밖: `carousel`) | `public/v41/views/shelf/shelf-views.mjs` | 서재 책 목록(#1376 약속 그대로) |
| 첫 화면 | `home` | `orbit` | `v41/home-views.mjs` | `examples`·`momentList`·`recent`·`cardsKind`·`signedIn`·`readOnly` |

### 첫 화면: 어떤 순간을 받나

- `moments`·`trees`: 궤도 둘레에 서는 카드(사진·영상 순간). 사진·영상이 3장에 못 미치면 비어 있고 `examples`(예시)가 대신 온다.
- `recent`: 가운데에 보이는 순간 하나. `momentList.entries`: 로그인한 회원의 순간 전체(최근 순).

### 첫 화면: 데이터가 늦게 올 때

첫 화면은 셸의 기록보다 먼저 뜰 수 있다. 그때는 빈 데이터로 `mount`되고, 기록이 오거나 담기·저장·꼬리표·이름이 바뀌면 공용 코드(`v41/home.js` 끝)가 새 데이터로 `layout(ctx)`을 부른다. 새 보기는 `layout`에서 `ctx.data`를 다시 읽어 그린다. 기본 보기(궤도)는 예전부터 안에서 스스로 고치므로 `layout`이 비어 있다.

### 첫 화면에서 아직 기본 보기 안에 남은 것

기본 보기(궤도)는 `v41/home.js`의 `mountHomeOrbit` 한 덩어리다. 궤도 위에 얹는 순간 창·안내·차림·새 소식 줄까지 들어 있다.
새 시안이 이 가운데 일부(예: 순간 창)를 그대로 쓰려면, 그 부분을 `mountHomeOrbit` 밖 공용 코드로 먼저 꺼내야 한다.

## 시험

- 약속 자체: `tests/view-contract.test.mjs` (등록·선택·정리 묶음, 기본 보기와 가짜 보기에 같은 시험).
- 첫 화면: `tests/v41-home-open-mine.test.mjs`(공용 동작), `tests/v41-home-back-1289.test.mjs`(화면에 가짜 보기를 끼워 열기·담기·순간 추가·뒤로 가기, 390·1440 × 밤·정원, 겹침 0).
- 가짜 보기 도우미: `tests/helpers/view-probe.mjs`. 화면 코드를 고치지 않고 등록·선택만으로 끼운다. 새 화면에 틀을 깔면 같은 도우미로 같은 시험을 돌린다.
