import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../public/v51/taste-data.js';

const src = fs.readFileSync(new URL('../public/v51/taste.js', import.meta.url), 'utf8');
const ko = fs.readFileSync(new URL('../public/v5/limone/lang/ko.js', import.meta.url), 'utf8');
const keys = ['kpop','music','drama','fun','react','sport','beauty','food','nature','asmr','anime','game','travel','tech','hobby','study','money'];

test('11판 분야의 키와 화면 순서, 한국어 이름을 유지한다', () => {
  assert.deepEqual(TASTE_DATA.fields, keys);
  for (const key of keys) {
    assert.ok(src.includes("['" + key + "',{say:()=>T('taste_f_" + key + "'),find:"), key);
    assert.match(ko, new RegExp('"taste_f_' + key + '":"[^"\\n]+"'));
  }
});

test('사용자 직접 분야의 로컬 보존과 두 화면 입력이 유지된다', () => {
  assert.match(src, /f:x:/);
  assert.match(src, /tasteOwn/);
  const welcome = fs.readFileSync(new URL('../public/v51/welcome.js', import.meta.url), 'utf8');
  assert.match(welcome, /startsWith\('x:'\)/);
  assert.match(welcome, /'x:'\s*\+\s*v/);
});

