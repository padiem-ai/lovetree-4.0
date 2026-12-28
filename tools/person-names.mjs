#!/usr/bin/env node
// #3213: 서버가 공개 순간의 제목에서 사람을 알아보는 규칙(server/person-names.js)을 화면의 이름 책에서 그대로 만든다.
//   node tools/person-names.mjs          다시 만든다
// 원본은 public/v51/folks.js(이름 책)와 public/v51/people.js(처음부터 있던 사람), 한국어 이름은 public/v5/limone/lang/ko.js 다.
// 서버에 설치되는 것은 server 폴더뿐이라 옮겨 적되, 손으로 고치지 않게 만들고 tests/v5-person-fans-3213.test.mjs 가 원본과 같은지 본다.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const ROOT = new URL('../', import.meta.url), read = path => readFileSync(new URL(path, ROOT), 'utf8').replace(/\r\n/g, '\n');
const cut = (text, from, to, name) => {
  const a = text.indexOf(from), b = text.indexOf(to, a + from.length);
  if (a < 0 || b < 0 || text.indexOf(from, a + 1) >= 0) throw new Error(name + ' 의 모양이 바뀌었어요. tools/person-names.mjs 를 맞춰 주세요.');
  return text.slice(a, b + to.length);
};
export const OUT = 'server/person-names.js';
export function build() {
  const folks = cut(read('public/v51/folks.js'), 'const Folks=(()=>{', '\n})();', 'folks.js'), people = read('public/v51/people.js'), ko = read('public/v5/limone/lang/ko.js');
  const list = cut(people, ' const LIST=[', '\n ];', 'people.js'), kids = /const KIDS=new Set\((\[[^\]]*\])\)/.exec(people)?.[1];
  if (!kids || folks.split('return {match,').length !== 2) throw new Error('이름 책의 모양이 바뀌었어요. tools/person-names.mjs 를 맞춰 주세요.');
  const names = Object.fromEntries([...list.matchAll(/^ {2}\['[^']+','([^']+)'/gm)].map(([, key]) => { const got = new RegExp('"' + key + '":"([^"]*)"').exec(ko); if (!got) throw new Error('이름이 없어요: ' + key); return [key, got[1]]; }));
  return `// 만든 파일: 고치지 말고 node tools/person-names.mjs 로 다시 만든다(#3213).
// 공개 순간의 제목에서 한 사람을 알아보는 규칙. 화면의 이름 책(public/v51/folks.js)과 사람 이름표(public/v51/people.js)를 그대로 옮겼다.
/* eslint-disable */
const Store={nick:'',trees:[]},Taste={saved:()=>({on:[]})},readJson=(_,none)=>none,storeLocal=()=>{};
${folks.replace('return {match,', () => 'return {book,match,')}
${list.trim()}
const KIDS=new Set(${kids}),NAMES=${JSON.stringify(names)};
const FIRST=new Map(LIST.map(([id,key,find,plain])=>[id,s=>find.some(r=>r.test(s))||s.includes(plain||NAMES[key])]));

// 이름 책에 있는 사람과 그룹의 번호. 직접 적은 이름은 여기에 없다.
export const PERSON_BOOK = Object.freeze([...Folks.book.keys()]);
// 이 사람(그룹이면 그 멤버까지)이 제목에 나오는지 보는 함수. 이름 책에 없는 사람(직접 적은 이름)은 null 이다.
export function personTest(id) {
  if (typeof id !== 'string' || KIDS.has(id) || !(FIRST.has(id) || Folks.book.has(id))) return null;
  const tests = [id, ...Folks.kidsOf(id)].flatMap(k => [FIRST.get(k), Folks.book.get(k)?.test]).filter(Boolean);
  return text => { const s = String(text || ''); return !!s && tests.some(test => test(s)); };
}
`;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) { writeFileSync(new URL(OUT, ROOT), build()); console.log(OUT); }
