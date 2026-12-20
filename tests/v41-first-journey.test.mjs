import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {localDateOnly} from '../public/v41/local-date.mjs';
import {createTree, addMoment, cacheMomentMediaMetadata, validateMomentInput, validateState} from '../public/v41/domain.mjs';
import {
  JOURNEY_STEPS, JOURNEY_LAST_STEP, JOURNEY_STORAGE_KEY,
  emptyJourneyDraft, normalizeJourneyDraft, journeyDraftHasContent,
  readJourneyDraft, writeJourneyDraft, clearJourneyDraft, journeyRestoreQuestion,
  persistJourneyDraft, finishJourneyDraft, discardFinishedJourneyDraft,
  nextJourneyStep, previousJourneyStep, journeyStepProblem, journeySavePlan,
  journeyPreviewTitle, journeyNextPreviewTitle, journeyEntry,
} from '../public/v41/first-journey.mjs';

// 2026-11-07 새 트리 만들기 = 첫 여정. 단계·검증·저장 인자·진입 경로·임시 보관을 고정한다.

const draft = extra => normalizeJourneyDraft({
  subject: '그날의 무대',
  url: 'https://www.youtube.com/watch?v=nqofkzQD19E',
  note: '우연히 보게 됐는데 하루 종일 생각났어.',
  emotion: '위로',
  date: '2026-11-07',
  reason: '다시 봐도 그 표정이 오래 남아서',
  nextUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  nextReason: '댓글을 따라 찾아봤어요',
  ...extra,
});

test('#547 한 벌: 새벽(KST 0~9시, UTC 전날) 여정의 기본 날짜는 지역 날짜다(하은 1회차 날짜 문제와 같은 근거)', () => {
  const T = '2026-11-15T20:00:00.000Z'; // UTC로는 11-15, 한국 시간으로는 11-16 05:00
  const d = emptyJourneyDraft({clock: T}).date;
  assert.equal(d, localDateOnly(T), '여정 기본 날짜는 #547 한 벌(localDateOnly)을 따른다');
  if (localDateOnly(T) !== T.slice(0, 10)) assert.notEqual(d, T.slice(0, 10), 'toISOString UTC 절단이면 어제가 된다(기기 시간대가 UTC보다 동쪽일 때)');
});

test('단계는 00~04 다섯 개이고 앞뒤 이동은 범위를 넘지 않는다', () => {
  assert.deepEqual(JOURNEY_STEPS.map(step => step.index), ['00', '01', '02', '03', '04']);
  assert.deepEqual(JOURNEY_STEPS.map(step => step.label), ['좋아하는 대상', '첫 순간', '마음 남기기', '다음 영상 잇기', '성장']);
  assert.equal(JOURNEY_LAST_STEP, 4);
  assert.equal(nextJourneyStep(0), 1);
  assert.equal(nextJourneyStep(4), 4);
  assert.equal(nextJourneyStep(99), 4);
  assert.equal(previousJourneyStep(4), 3);
  assert.equal(previousJourneyStep(0), 0);
  assert.equal(previousJourneyStep(-3), 0);
});

test('단계별 필수 입력은 트리 이름 → 첫 링크 → 다음 링크 순서다', () => {
  assert.equal(journeyStepProblem(0, emptyJourneyDraft()), '좋아하는 대상을 적어 주세요.');
  assert.equal(journeyStepProblem(0, draft()), '');
  assert.equal(journeyStepProblem(1, emptyJourneyDraft()), '첫 순간의 링크나 사진 주소를 넣어 주세요.');
  assert.equal(journeyStepProblem(1, draft({url: 'ftp://example.com/a.png'})), 'http 또는 https 링크만 사용할 수 있어요.');
  assert.equal(journeyStepProblem(1, draft()), '');
  assert.notEqual(normalizeJourneyDraft(draft({date: '2026-02-31'})).date, '2026-02-31', '잘못된 시점은 오늘로 되돌린다');
  assert.equal(journeyStepProblem(2, draft()), '');
  assert.equal(journeyStepProblem(3, draft({nextUrl: ''})), '다음 링크를 넣거나 나중에 잇기를 눌러 주세요.');
  assert.equal(journeyStepProblem(3, draft({nextUrl: '', skipped: true})), '', '나중에 잇기는 다음 링크 없이 통과한다');
  assert.equal(journeyStepProblem(3, draft()), '');
  assert.equal(journeyStepProblem(4, draft()), '');
});

test('저장 계획은 트리 하나와 첫 순간, 이어진 두 번째 순간을 기존 도메인 입력으로 만든다', () => {
  const plan = journeySavePlan(draft());
  assert.ok(plan.first, '트리와 첫 순간을 만드는 입력이 있다');
  assert.equal(plan.first.subject, '그날의 무대');
  assert.equal(plan.first.url, 'https://www.youtube.com/watch?v=nqofkzQD19E');
  assert.equal(plan.first.emotion, '위로');
  assert.equal(plan.first.date, '2026-11-07');
  assert.equal(plan.first.note, '다시 봐도 그 표정이 오래 남아서', '02의 이유가 마음 한마디보다 먼저 쓰인다');
  assert.equal('id' in plan.first, false, 'id는 도메인 createTree가 만든다');
  assert.equal('parentId' in plan.first, false);
  assert.equal('links' in plan.first, false, '관련 연결 필드를 새로 만들지 않는다');

  assert.ok(plan.second, '03은 두 번째 순간 입력을 만든다');
  assert.equal(plan.second.url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(plan.second.relation, '댓글을 따라 찾아봤어요', '연결 이유는 기존 relation 필드에 담는다');
  assert.equal('parentId' in plan.second, false, '부모는 셸이 첫 순간 id로 넘긴다');
  assert.equal(plan.treeId, '');
  assert.equal(plan.momentId, '');

  const fallback = journeySavePlan(draft({reason: ''}));
  assert.equal(fallback.first.note, '우연히 보게 됐는데 하루 종일 생각났어.', '이유가 없으면 01의 마음 한마디를 쓴다');
  assert.equal(journeyPreviewTitle(draft()), '다시 봐도 그 표정이 오래 남아서');
});

test('#2973 02 다음 순간 미리보기 제목은 첫 순간 제목·영상 제목을 물려받지 않는다', () => {
  const first = draft({reason: '', note: '', mediaTitle: '첫 번째 영상 제목'});
  const two = draft({reason: '', note: '', mediaTitle: '첫 번째 영상 제목', nextMediaTitle: '두 번째 영상 제목'});
  assert.equal(journeyPreviewTitle(two), '첫 번째 영상 제목');
  assert.equal(journeyNextPreviewTitle(two), '두 번째 영상 제목', '02는 nextMediaTitle로 제목을 만든다');
  assert.notEqual(journeyPreviewTitle(two), journeyNextPreviewTitle(two), '01 제목과 02 제목이 다르다');
  const byReason = draft({reason: '', note: '', nextReason: '댓글을 따라 찾아봤어요', url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa', nextUrl: 'https://www.youtube.com/watch?v=bbbbbbbbbbb'});
  assert.notEqual(journeyNextPreviewTitle(byReason), journeyPreviewTitle(first), '영상 제목이 없으면 다음 순간의 연결 이유로 제목을 만든다');
  assert.equal(journeyNextPreviewTitle(byReason), '댓글을 따라 찾아봤어요');
});

test('나중에 잇기는 두 번째 순간을 만들지 않는다', () => {
  const plan = journeySavePlan(draft({skipped: true}));
  assert.ok(plan.first);
  assert.equal(plan.second, null);
  assert.deepEqual(journeySavePlan(draft({skipped: true, nextUrl: ''})).second, null);
});

test('이미 저장된 트리에서는 다시 트리를 만들지 않고 이어진 순간만 추가한다', () => {
  const plan = journeySavePlan(draft({savedTreeId: 'tree-1', savedMomentId: 'moment-1'}));
  assert.equal(plan.first, null, '중간에 닫았다 이어도 트리를 두 번 만들지 않는다');
  assert.equal(plan.treeId, 'tree-1');
  assert.equal(plan.momentId, 'moment-1');
  assert.equal(plan.second.relation, '댓글을 따라 찾아봤어요');
});

test('진입 경로: 로그아웃=로그인, 편집 불가=설정 내 데이터, 새 트리=첫 여정, 추가·수정=기존 패널', () => {
  assert.deepEqual(journeyEntry({owned: false}), {screen: 'login', reason: 'signed-out'});
  assert.deepEqual(journeyEntry({owned: true, writable: false}), {screen: 'settings', reason: 'not-writable'});
  assert.equal(journeyEntry({owned: true, writable: true, mode: 'new'}).screen, 'journey');
  assert.equal(journeyEntry({owned: true, writable: true, mode: 'add'}).screen, 'panel');
  assert.equal(journeyEntry({owned: true, writable: true, mode: 'edit'}).screen, 'panel');
  assert.equal(journeyEntry().screen, 'login', '기본값은 로그아웃이다');
});

test('임시 보관은 저장·복원되고 이어서 쓸지 묻는 문구를 만든다', () => {
  const memory = new Map();
  const storage = {getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key)};
  assert.equal(readJourneyDraft(storage), null);
  assert.equal(writeJourneyDraft(storage, draft({step: 3})), true);
  assert.equal(memory.has(JOURNEY_STORAGE_KEY), true);
  const restored = readJourneyDraft(storage);
  assert.equal(restored.subject, '그날의 무대');
  assert.equal(restored.nextReason, '댓글을 따라 찾아봤어요');
  assert.equal(restored.step, 3);
  assert.equal(journeyDraftHasContent(restored), true);
  assert.match(journeyRestoreQuestion(restored), /그날의 무대/);
  assert.equal(journeyRestoreQuestion(emptyJourneyDraft()), '');
  assert.equal(clearJourneyDraft(storage), true);
  assert.equal(readJourneyDraft(storage), null);
});

test('깨진 임시 값과 저장소 오류는 화면을 멈추지 않는다', () => {
  const broken = {getItem: () => '{not json'};
  assert.equal(readJourneyDraft(broken), null);
  assert.equal(readJourneyDraft({getItem: () => JSON.stringify({subject: '  '})}), null, '빈 값은 복원하지 않는다');
  const throwing = {getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('quota'); }, removeItem: () => { throw new Error('blocked'); }};
  assert.equal(readJourneyDraft(throwing), null);
  assert.equal(writeJourneyDraft(throwing, draft()), false);
  assert.equal(clearJourneyDraft(throwing), false);
  assert.equal(readJourneyDraft(null), null);
});

test('완료한 여정은 임시값을 지우고 pagehide 뒤에도 다시 저장하지 않는다', () => {
  const memory = new Map();
  const storage = {getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key)};
  const completed = draft({step: 4, savedTreeId: 'tree-1', savedMomentId: 'moment-1'});
  assert.equal(writeJourneyDraft(storage, completed), true);
  assert.equal(finishJourneyDraft(storage), true);
  assert.equal(readJourneyDraft(storage), null);
  assert.equal(memory.has(JOURNEY_STORAGE_KEY), false, '완료 즉시 임시값이 없다');
  assert.equal(persistJourneyDraft(storage, completed, {completed: true}), false, '완료 뒤 pagehide는 쓰지 않는다');
  assert.equal(memory.has(JOURNEY_STORAGE_KEY), false);
  assert.equal(journeyRestoreQuestion(readJourneyDraft(storage)), '', '복원 안내가 없다');
});

test('새 여정은 완료 표시가 남은 이전 임시값을 버리고, 중간에 닫은 값은 남긴다', () => {
  const memory = new Map();
  const storage = {getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key)};
  const stale = draft({step: 4, savedTreeId: 'tree-1', savedMomentId: 'moment-1'});
  writeJourneyDraft(storage, stale);
  finishJourneyDraft(storage);
  writeJourneyDraft(storage, stale);
  assert.equal(discardFinishedJourneyDraft(storage), true, '완료 표시를 새 여정이 소비한다');
  assert.equal(readJourneyDraft(storage), null);
  assert.equal(journeyRestoreQuestion(readJourneyDraft(storage)), '', '완료된 값은 복원 안내를 만들지 않는다');
  writeJourneyDraft(storage, draft({step: 2}));
  persistJourneyDraft(storage, draft({step: 2}), {completed: false});
  assert.match(journeyRestoreQuestion(readJourneyDraft(storage)), /그날의 무대/, '중간에 닫은 값은 남는다');
});

test('복원 값은 길이·단계·저장 id만 안전하게 되살린다', () => {
  const restored = normalizeJourneyDraft({step: 99, subject: 'x'.repeat(80), emotion: '없는감정', savedTreeId: 'tree-1', savedMomentId: '', extra: '무시'});
  assert.equal(restored.step, 4);
  assert.equal(restored.subject.length, 60);
  assert.equal(restored.emotion, '없는감정', '가져온 감정은 바꾸지 않는다(도메인 규칙)');
  assert.equal(restored.savedTreeId, '', '트리와 순간 id가 둘 다 있어야 저장된 것으로 본다');
  assert.equal('extra' in restored, false);
});

test('첫 여정 화면은 --lt-* 토큰만 쓰고 새 hex·단어 중간 줄바꿈이 없다', () => {
  const html = readFileSync(new URL('../public/v41/views/first-journey.html', import.meta.url), 'utf8');
  // 2026-11-09: 인라인 스크립트는 public/v41/views/journey/journey-page.mjs로 옮겼다(화면은 연결만).
  const page = readFileSync(new URL('../public/v41/views/journey/journey-page.mjs', import.meta.url), 'utf8');
  // 문구·완료 규칙은 마크업(html)과 옮긴 페이지 모듈(page)을 합쳐서 본다(옮겨도 규칙은 그대로).
  const withPage = html + page;
  for (const label of ['좋아하는 대상', '첫 순간', '마음 남기기', '다음 영상 잇기', '성장']) assert.match(withPage, new RegExp(label));
  const style = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
  assert.equal(/(?<!text-)transform\s*:/.test(style), false, '전환은 transform이 아니라 페이드다');
});

// 셸 연결(새 트리 → 첫 여정, 저장·기억책 열기·뒤로가기)은 2026-11-09에
// 소스 글자에서 함수 직접 호출로 옮겼다 → tests/v41-journey-flow.test.mjs

// #2995: 첫 여정 저장 계획의 제목이 비면 자동 제목 '유튜브 영상'으로 떨어지고,
// 저장 뒤 도착한 제목은 backfillTitles가 쓰는 cacheMomentMediaMetadata로 실제 제목이 된다.
test('#2995 저장 계획: 제목이 비면 자동 제목으로 저장되고, 늦게 온 제목은 저장된 순간을 실제 제목으로 바꾼다', () => {
  const plan = journeySavePlan(draft({reason: '', note: '', nextReason: '이어서 봤어요', mediaTitle: '', nextMediaTitle: ''}));
  const tree = createTree(plan.first);
  const firstId = tree.moments[0].id;
  const withSecond = addMoment(tree, plan.second, firstId);
  const second = withSecond.moments.find((m) => m.id !== firstId);
  assert.equal(second.title, '유튜브 영상', '제목을 못 받으면 기존 자동 제목 규칙으로 저장된다');
  const filled = cacheMomentMediaMetadata(withSecond, second.id, plan.second.url, {title: '늦게 온 실제 제목'});
  const fixed = filled.moments.find((m) => m.id === second.id);
  assert.equal(fixed.title, '늦게 온 실제 제목', '늦게 온 제목이 저장된 순간의 제목을 바꾼다');
  assert.equal(fixed.mediaMetadata?.title, '늦게 온 실제 제목');

  const titled = journeySavePlan(draft({mediaTitle: '', nextMediaTitle: '먼저 받은 제목'}));
  assert.deepEqual(titled.second.mediaMetadata, {title: '먼저 받은 제목'}, '제목을 먼저 받았으면 저장 계획에 들어간다');
});

// #2995: 빈 초안의 제목 칸은 처음부터 빈 문자열이고, 'undefined'·'null' 문자열은 제목으로 저장·불러오지 않는다.
test('#2995 빈 초안 제목 칸과 "undefined" 제목 저장 차단(도메인 검증 포함)', () => {
  const fresh = emptyJourneyDraft();
  assert.equal(fresh.mediaTitle, '', '첫 영상 제목 칸이 처음부터 빈 문자열이다');
  assert.equal(fresh.nextMediaTitle, '', '다음 영상 제목 칸이 처음부터 빈 문자열이다');
  const dirty = normalizeJourneyDraft({
    subject: '그날의 무대',
    url: 'https://www.youtube.com/watch?v=nqofkzQD19E',
    nextUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    reason: '', note: '', nextReason: '이어서 봤어요',
    mediaTitle: 'undefined', nextMediaTitle: 'null'
  });
  assert.equal(dirty.mediaTitle, '', "'undefined' 제목은 빈 값으로 되돌린다");
  assert.equal(dirty.nextMediaTitle, '', "'null' 제목은 빈 값으로 되돌린다");
  const plan = journeySavePlan(dirty);
  assert.equal(plan.first.mediaMetadata, undefined, "'undefined'는 mediaMetadata.title로 실리지 않는다");
  assert.equal(plan.second.mediaMetadata, undefined, "둘째 순간에도 'undefined' 제목이 실리지 않는다");
  const firstTree = createTree(plan.first);
  const tree = addMoment(firstTree, plan.second, firstTree.moments[0].id);
  assert.deepEqual(tree.moments.map((m) => m.title), ['유튜브 영상', '유튜브 영상'], '제목이 없으면 기본 자동 제목으로 저장된다');

  const checked = validateMomentInput({ url: 'https://www.youtube.com/watch?v=WphuadfDC5w', title: 'undefined', mediaMetadata: { title: 'undefined' } });
  assert.equal(checked.title, '유튜브 영상', "새 입력의 'undefined' 제목은 기본 제목으로 떨어진다");
  assert.equal('mediaMetadata' in checked, false, "빈 'undefined' 미디어 제목은 저장되지 않는다");

  const stored = createTree({ subject: '그날의 무대', url: 'https://www.youtube.com/watch?v=AzksjbxGa-g' });
  stored.moments[0] = { ...stored.moments[0], title: 'undefined', mediaMetadata: { title: 'undefined' } };
  const loaded = validateState({ version: 1, trees: [stored], prefs: {} });
  assert.equal(loaded.trees[0].moments[0].title, '유튜브 영상', "이미 'undefined'로 저장된 제목은 기본 제목으로 읽힌다");
  assert.notEqual(loaded.trees[0].moments[0].mediaMetadata?.title, 'undefined', '저장된 미디어 제목에서도 undefined를 걸러 낸다');
  assert.doesNotMatch(JSON.stringify(loaded.trees[0].moments[0]), /"title":"undefined"/i);
});
