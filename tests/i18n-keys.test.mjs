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
import '../public/v41/i18n/index.mjs';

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
  const missing = koKeys.filter(k => !k.startsWith('grammar.') && !Object.prototype.hasOwnProperty.call(en, k));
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

test('머리글 문구: ko는 기존 문장 그대로, en은 번역·변수', () => {
  core.register('ko', ko);
  core.register('en', en);
  core.setLang('ko');
  assert.equal(core.t('common.login'), '로그인');
  assert.equal(core.t('header.treePrefix', { title: '그날의 공기' }), '트리: 그날의 공기');
  assert.equal(core.t('header.accountMenuAria', { who: 'kate@example.test', particle: '으로' }), '내 계정 메뉴, kate@example.test으로 로그인됨');
  core.setLang('en');
  assert.equal(core.t('header.treePicker'), 'Choose a tree');
  assert.equal(core.t('header.accountMenuAria', { who: 'kate@example.test', particle: '' }), 'My account menu, signed in as kate@example.test');
  core.setLang('ko');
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
