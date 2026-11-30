// #1365: 배포 후 검사(tools/postdeploy)의 '바깥 판 모양 없음' 판정을 고정한다.
// 안쪽 화면(서재·책·보드·지도)은 판 모양 없이 머리줄 아래 끝까지 붙는다. 예전 '금테 프레임 있음' 판정은
// 이 결정 뒤 판 모양이 없는 화면을 모두 결함으로 적었다(미리보기 배포가 멈춰 있어 그동안 돌지 못했다).
// 브라우저를 띄우지 않는다 — 측정값(숫자)에서 판정하는 함수와, 측정 함수의 읽는 값만 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { judgeFlatFrame, measureFlatFrameInPage } from '../tools/postdeploy/flat-frame.mjs';

const FOUR = (v) => [v, v, v, v];
// 판 모양이 없는 화면의 측정값: 1280×860 화면, 머리줄 아래 65px부터 끝까지.
const flat = () => ({
  border: FOUR('0px'),
  radius: FOUR('0px'),
  shadow: 'none',
  stagePadding: FOUR('0px'),
  rect: { left: 0, top: 65, right: 1280, bottom: 860 },
  headerBottom: 65,
  viewport: { width: 1280, height: 860 }
});

test('판 모양이 없고 머리줄 아래 끝까지 붙으면 통과', () => {
  assert.deepEqual(judgeFlatFrame(flat()), []);
});

test('예전 금테 판(테두리 1px·모서리 16px·그림자·바깥 여백)은 항목마다 문제로 적는다', () => {
  const old = {
    border: FOUR('1px'),
    radius: FOUR('16px'),
    shadow: 'rgba(255, 230, 166, 0.1) 0px 0px 0px 1px, rgba(238, 190, 104, 0.16) 0px 0px 32px 0px',
    stagePadding: FOUR('6px'),
    rect: { left: 6, top: 71, right: 1274, bottom: 852 },
    headerBottom: 65,
    viewport: { width: 1280, height: 860 }
  };
  const problems = judgeFlatFrame(old);
  assert.equal(problems.length, 5);
  for (const word of ['테두리', '모서리', '그림자', '바깥 여백', '끝까지 붙지 않음']) {
    assert.ok(problems.some((p) => p.includes(word)), word + ' 문제가 있다: ' + problems.join(' | '));
  }
  assert.match(problems.at(-1), /왼쪽 6px.*오른쪽 6px.*위쪽 6px.*아래쪽 8px/);
});

test('한 가지만 어긋나도 그 항목만 실패한다', () => {
  const rounded = { ...flat(), radius: ['0px', '12px', '0px', '0px'] };
  assert.deepEqual(judgeFlatFrame(rounded).map((p) => p.split(':')[0]), ['판 모서리가 둥글음']);
  const shadowed = { ...flat(), shadow: 'rgba(0, 0, 0, 0.5) 0px 24px 60px 0px' };
  assert.deepEqual(judgeFlatFrame(shadowed).map((p) => p.split(':')[0]), ['판 그림자가 남음']);
  const bordered = { ...flat(), border: ['0px', '1px', '0px', '0px'] };
  assert.deepEqual(judgeFlatFrame(bordered).map((p) => p.split(':')[0]), ['판 테두리가 남음']);
});

test('반올림 오차 1px 안은 받고, 그 밖의 틈은 어느 쪽인지 적는다', () => {
  const near = { ...flat(), rect: { left: 0.4, top: 65.6, right: 1279.5, bottom: 859.2 } };
  assert.deepEqual(judgeFlatFrame(near), []);
  const gap = { ...flat(), rect: { left: 0, top: 68, right: 1280, bottom: 860 } };
  const problems = judgeFlatFrame(gap);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /위쪽 3px/);
  assert.doesNotMatch(problems[0], /왼쪽|오른쪽|아래쪽/);
});

test('0 표기는 px가 있든 없든, 소수점 0이어도 0으로 본다', () => {
  const m = { ...flat(), border: ['0', '0px', '0.0px', '0'], stagePadding: FOUR('0.0px') };
  assert.deepEqual(judgeFlatFrame(m), []);
});

test('못 쟀으면 통과로 두지 않는다', () => {
  assert.equal(judgeFlatFrame(null).length, 1);
  assert.match(judgeFlatFrame({ missing: ['#stage'] })[0], /#stage 없음/);
});

// 측정 함수가 읽는 값: 가짜 문서로 보이는 쪽 프레임·무대·머리줄에서 읽는지 본다.
function withFakeDocument(build, run) {
  const saved = { document: globalThis.document, getComputedStyle: globalThis.getComputedStyle, window: globalThis.window };
  const { elements, styles } = build();
  globalThis.document = {
    getElementById: (id) => elements[id] || null,
    querySelector: (selector) => (selector === '.app-header' ? elements.header : null),
    documentElement: { clientWidth: 1280 }
  };
  globalThis.window = { innerHeight: 860 };
  globalThis.getComputedStyle = (el) => styles.get(el);
  try { return run(); } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
    }
  }
}

const style = (over = {}) => ({
  display: 'block',
  borderTopWidth: '0px', borderRightWidth: '0px', borderBottomWidth: '0px', borderLeftWidth: '0px',
  borderTopLeftRadius: '0px', borderTopRightRadius: '0px', borderBottomRightRadius: '0px', borderBottomLeftRadius: '0px',
  boxShadow: 'none',
  paddingTop: '0px', paddingRight: '0px', paddingBottom: '0px', paddingLeft: '0px',
  ...over
});
const box = (rect, { hidden = false, rects = 1 } = {}) => ({ hidden, getClientRects: () => new Array(rects).fill(0), getBoundingClientRect: () => rect });

test('측정 함수: 보이는 프레임(#view-next)과 무대·머리줄 값을 읽어 판정 함수가 그대로 받는다', () => {
  const measured = withFakeDocument(() => {
    const view = box({ left: 0, top: 0, right: 0, bottom: 0 }, { hidden: true, rects: 0 });
    const next = box({ left: 0, top: 65, right: 1280, bottom: 860 });
    const stage = box({ left: 0, top: 65, right: 1280, bottom: 860 });
    const header = box({ left: 0, top: 0, right: 1280, bottom: 65 });
    const styles = new Map([[view, style({ borderTopWidth: '9px' })], [next, style()], [stage, style()], [header, style()]]);
    return { elements: { view, 'view-next': next, stage, header }, styles };
  }, () => measureFlatFrameInPage());
  assert.equal(measured.border[0], '0px', '숨은 #view가 아니라 보이는 #view-next를 쟀다');
  assert.deepEqual(measured.rect, { left: 0, top: 65, right: 1280, bottom: 860 });
  assert.equal(measured.headerBottom, 65);
  assert.deepEqual(measured.viewport, { width: 1280, height: 860 });
  assert.deepEqual(judgeFlatFrame(measured), []);
});

test('측정 함수: 요소가 없으면 빠진 이름을 돌려주고 판정은 실패한다', () => {
  const measured = withFakeDocument(() => ({ elements: {}, styles: new Map() }), () => measureFlatFrameInPage());
  assert.deepEqual(measured.missing, ['#view', '#stage', '.app-header']);
  assert.ok(judgeFlatFrame(measured).length > 0);
});
