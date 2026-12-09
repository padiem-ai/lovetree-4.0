// #790 틀 시험: ko·en 키 일치, 기준선(옮긴 파일은 한국어 0개), t() 동작·대체·복수형.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HANGUL = /[\uAC00-\uD7A3]/;

import ko from '../public/v41/i18n/ko.mjs';
import en from '../public/v41/i18n/en.mjs';
import '../public/v41/i18n/core.js';
import {accountPresentation, treePickerText} from '../public/v41/header-state.mjs';
import {loginPromptText, loginPromptButton} from '../public/v41/shell/login-prompt.mjs';
import {loginNoticeText, loginNoticeButton} from '../public/v41/shell/login-notice.mjs';
import {shareCopyFailure} from '../public/v41/share-link.mjs';
import {maskAccountEmail} from '../public/v41/account-email-format.mjs';
import {momentLimitMessage} from '../public/v41/tree-open-view.mjs';
import {workspaceModel} from '../public/v41/workspace-model.mjs';

const core = globalThis.LT41_I18N;

function countKoreanLiterals(source) {
  // 주석 속 인용('트리:' 같은 말)은 세지 않는다. 문자열 리터럴만 센다.
  const text = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
  let n = 0;
  const re = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
  let m;
  while ((m = re.exec(text)) !== null) { if (HANGUL.test(m[0])) n++; }
  return n;
}

test('ko·en 키 집합: en에만 있는 키는 실패, en에 없는 키는 목록으로 보고', () => {
  const koKeys = Object.keys(ko);
  const enKeys = Object.keys(en);
  const extra = enKeys.filter(k => !Object.prototype.hasOwnProperty.call(ko, k));
  assert.deepEqual(extra, [], `en에만 있는 키: ${extra.join(', ')}`);
  const missing = koKeys.filter(k => !Object.prototype.hasOwnProperty.call(en, k));
  if (missing.length) console.log(`[i18n] en에 번역이 없는 ko 키 ${missing.length}개: ${missing.join(', ')}`);
});

test('기준선: 이미 옮긴 파일은 한국어 리터럴 0개여야 한다', () => {
  const baseline = JSON.parse(readFileSync(join(ROOT, 'tests/i18n-baseline.json'), 'utf8'));
  const migrated = Array.isArray(baseline.migrated) ? baseline.migrated : [];
  for (const file of migrated) {
    const full = join(ROOT, file);
    assert.ok(existsSync(full), `기준선 파일이 없다: ${file}`);
    const text = readFileSync(full, 'utf8');
    const n = countKoreanLiterals(text);
    assert.equal(n, 0, `${file}에 한국어 문장이 ${n}개 남았다. 옮긴 화면은 t()로만 쓴다.`);
  }
});

test('t() 기본·변수 치환·없는 키 대체·복수형', () => {
  core.register('ko', {
    'test.plain': '안녕',
    'test.hello': '{name} 님, 안녕하세요',
    'test.count.other': '{count}개 순간',
    'test.onlyKo': '한국어만 있어요',
  });
  core.register('en', {
    'test.plain': 'Hello',
    'test.hello': 'Hello, {name}',
    'test.count.one': '{count} moment',
    'test.count.other': '{count} moments',
  });
  core.setLang('ko');
  assert.equal(core.t('test.plain'), '안녕');
  assert.equal(core.t('test.hello', { name: '민수' }), '민수 님, 안녕하세요');
  assert.equal(core.t('test.count', { count: 1 }), '1개 순간', 'ko는 Intl이 항상 other만 고른다');
  assert.equal(core.t('test.count', { count: 3 }), '3개 순간', 'ko는 count=3이면 .other');
  assert.equal(core.t('test.missing.key'), 'test.missing.key', '없는 키는 키 자체를 돌려준다');

  core.setLang('en');
  assert.equal(core.t('test.plain'), 'Hello');
  assert.equal(core.t('test.hello', { name: 'Min' }), 'Hello, Min');
  assert.equal(core.t('test.count', { count: 1 }), '1 moment', 'en은 Intl.PluralRules one');
  assert.equal(core.t('test.count', { count: 3 }), '3 moments', 'en은 Intl.PluralRules other');
  assert.equal(core.t('test.onlyKo'), '한국어만 있어요', 'en에 없으면 ko로 대체한다');
  core.setLang('ko');
});

test('공통 머리글·로그인 안내 en 문구(ko 기본은 기존 글자 그대로)', () => {
  // 앞 시험이 시험용 사전으로 갈아끼웠으므로 실제 사전을 되돌린다.
  core.register('ko', ko);
  core.register('en', en);
  core.setLang('ko');
  assert.equal(accountPresentation({owned: false}).label, '로그인');
  assert.equal(treePickerText({owned: false}), '트리 고르기');
  assert.equal(loginPromptText(), '로그인하면 이 기능을 사용할 수 있어요.');
  assert.equal(loginPromptButton(), '로그인');
  assert.equal(loginNoticeText(), '로그인이 끊겼어요. 다시 로그인해 주세요.');
  assert.equal(loginNoticeButton(), '다시 로그인');
  assert.equal(shareCopyFailure(), '복사하지 못했어요. 열어 보기로 주소를 확인해 주세요.');
  assert.equal(maskAccountEmail('not-an-email'), '가림');
  assert.equal(maskAccountEmail('bob@example.com'), 'b…@example.com');
  assert.equal(maskAccountEmail(''), '');
  assert.equal(momentLimitMessage(100000), '한 트리에는 100000개의 순간까지 담을 수 있어요.');
  assert.throws(() => workspaceModel(null), {message: '저장 번호를 확인할 수 없어요.'});
  assert.equal(core.t('settings.themeSessionOnly'), '저장할 수 없어 이번 접속에서만 적용해요.');
  assert.equal(core.t('board.moreHintScroll'), '아래에도 순간이 있어요. 스크롤해 보세요.');
  assert.equal(core.t('board.moreHintDrag'), '아래에도 순간이 있어요. 빈 판을 끌어 보세요.');
  assert.equal(core.t('board.exitFullscreenText'), '창으로');
  assert.equal(core.t('board.enterFullscreenText'), '전체 화면');
  assert.equal(core.t('board.exitFullscreenAria'), '창으로 — 머리줄을 다시 보입니다');
  assert.equal(core.t('board.enterFullscreenAria'), '전체 화면 — 머리줄을 숨기고 보드를 크게 봅니다');
  assert.equal(core.t('board.readOnlyConnection'), '읽기 전용에서는 연결을 변경할 수 없어요.');
  assert.equal(core.t('board.noNextConnected'), '다음으로 연결된 순간이 없어요');
  assert.equal(core.t('board.firstMoment'), '첫 순간');
  assert.equal(core.t('board.selectedMoment'), 'SELECTED 순간');
  assert.equal(core.t('board.nextMoment'), 'NEXT 순간');
  assert.equal(core.t('board.connectionReason'), '연결 이유');
  assert.equal(core.t('board.branchOpened'), '여기서 다른 경로도 열렸어요.');
  assert.equal(core.t('board.pause'), '일시정지');
  assert.equal(core.t('board.resume'), '계속 보기');
  assert.equal(core.t('board.enteredFromCinema'), 'Cinema의 이 장면에서 기억 보드로 들어왔어요.');
  assert.equal(core.t('tree.firstMoment'), '첫 순간');
  assert.equal(core.t('tree.untitled'), '제목 없음');
  assert.equal(core.t('tree.selectedPrefix'), '선택한 순간 · ');
  assert.equal(core.t('tree.firstPrefix'), '첫 순간 · ');
  assert.equal(core.t('tree.momentCount', { done: 3, total: 3 }), '순간 3/3개');
  core.setLang('en');
  assert.equal(accountPresentation({owned: false}).label, 'Log in');
  assert.equal(treePickerText({owned: false}), 'Choose a tree');
  assert.equal(loginPromptText(), 'Log in to use this feature.');
  assert.equal(loginPromptButton(), 'Log in');
  assert.equal(loginNoticeText(), "You've been logged out. Please log in again.");
  assert.equal(loginNoticeButton(), 'Log in again');
  assert.equal(shareCopyFailure(), "Couldn't copy. Please check the address with Open preview.");
  assert.equal(maskAccountEmail('not-an-email'), 'Hidden');
  assert.equal(maskAccountEmail('bob@example.com'), 'b…@example.com');
  assert.equal(maskAccountEmail(''), '');
  assert.equal(momentLimitMessage(100000), 'A tree can hold up to 100000 moments.');
  assert.throws(() => workspaceModel(null), {message: "Couldn't check the save number."});
  assert.equal(core.t('settings.themeSessionOnly'), "Couldn't save, so this will only apply for this session.");
  assert.equal(core.t('board.moreHintScroll'), 'There are moments below too. Scroll to see them.');
  assert.equal(core.t('board.moreHintDrag'), 'There are moments below too. Drag the empty board to see them.');
  assert.equal(core.t('board.exitFullscreenText'), 'Window');
  assert.equal(core.t('board.enterFullscreenText'), 'Full screen');
  assert.equal(core.t('board.exitFullscreenAria'), 'Window — show the header again');
  assert.equal(core.t('board.enterFullscreenAria'), 'Full screen — hide the header and enlarge the board');
  assert.equal(core.t('board.readOnlyConnection'), "Read-only: connections can't be changed.");
  assert.equal(core.t('board.noNextConnected'), 'No moment is connected next');
  assert.equal(core.t('board.firstMoment'), 'First moment');
  assert.equal(core.t('board.selectedMoment'), 'SELECTED moment');
  assert.equal(core.t('board.nextMoment'), 'NEXT moment');
  assert.equal(core.t('board.connectionReason'), 'Connection reason');
  assert.equal(core.t('board.branchOpened'), 'Another path opened here too.');
  assert.equal(core.t('board.pause'), 'Pause');
  assert.equal(core.t('board.resume'), 'Continue');
  assert.equal(core.t('board.enteredFromCinema'), 'Entered the memory board from this Cinema scene.');
  assert.equal(core.t('tree.firstMoment'), 'First moment');
  assert.equal(core.t('tree.untitled'), 'Untitled');
  assert.equal(core.t('tree.selectedPrefix'), 'Selected moment · ');
  assert.equal(core.t('tree.firstPrefix'), 'First moment · ');
  assert.equal(core.t('tree.momentCount', { done: 3, total: 3 }), 'Moment 3/3');
  core.setLang('ko');
});

test('언어 저장·읽기(기기 storage 가역, 접근 막힘 폴백)', () => {
  const store = new Map();
  const storage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v),
  };
  assert.equal(core.readStored(storage), 'ko', '저장 없음: 기본 ko');
  assert.equal(core.writeStored(storage, 'en'), true);
  assert.equal(core.readStored(storage), 'en');
  assert.equal(core.normalize('EN-us'), 'en');
  assert.equal(core.normalize('fr'), 'ko', '지원하지 않는 언어는 ko로');
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(core.readStored(blocked), 'ko', '막힌 저장소는 ko로 본다');
  assert.equal(core.writeStored(blocked, 'en'), false);
});
