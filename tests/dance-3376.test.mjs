// 따라 하기(#3376)의 글 · 담은 파일 · 이 기기에 적는 이름
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { parse } from 'acorn';
import KO from '../public/v51/dance/words-ko.js';

const root = new URL('../public/v51/dance/', import.meta.url), text = (name) => readFile(new URL(name, root), 'utf8');
const names = await readdir(root), CODE = names.filter((n) => n.endsWith('.js') && !['words-ko.js', 'three-min.js', 'gltf.js'].includes(n));

test('코드에 박힌 한국어 글이 없고, 쓰는 열쇠는 모두 표에 있으며, 표에 안 쓰는 열쇠가 없다', async () => {
  const used = new Set(), stray = [];
  for (const name of CODE) {
    const code = await text(name), ast = parse(code, { ecmaVersion: 'latest', sourceType: /^(im|ex)port |\nimport /m.test(code) ? 'module' : 'script', locations: true });
    const walk = (n) => {
      if (!n || typeof n.type !== 'string') return;
      const said = n.type === 'Literal' && typeof n.value === 'string' ? n.value : n.type === 'TemplateElement' ? n.value.raw : '';
      if (/[가-힣]/.test(said) && !(name === 'words.js' && said === '로')) stray.push(name + ':' + n.loc.start.line + ' ' + said);
      if (n.type === 'Literal' && typeof n.value === 'string' && n.value in KO) used.add(n.value);
      for (const v of Object.values(n)) { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object' && v.type) walk(v); }
    };
    walk(ast);
    for (const [, key] of code.matchAll(/\bVW\('([^']+)'[,)]/g)) assert.ok(key in KO, name + ': 표에 없는 열쇠 ' + key);
  }
  assert.deepEqual(stray, []);
  for (const [, key] of (await text('index.html')).matchAll(/data-wl?="([^"]+)"/g)) { assert.ok(key in KO, 'index.html: ' + key); used.add(key); }
  assert.deepEqual(Object.keys(KO).filter((k) => !used.has(k) && !/^(g|stop)_/.test(k)), [], '안 쓰는 열쇠');
});

test('index.html 에 적힌 글은 표와 같다', async () => {
  const html = await text('index.html');
  for (const [, key, said] of html.matchAll(/ data-w="([^"]+)">([^<]*)</g)) assert.equal(said, KO[key], key);
  for (const [, said, key] of html.matchAll(/aria-label="([^"]*)" data-wl="([^"]+)"/g)) assert.equal(said, KO[key], key);
});

test('받침에 맞는 조사와 자리 값을 넣는다', async () => {
  globalThis.location ??= { search: '' }; const { VW } = await import('../public/v51/dance/words.js');
  assert.equal(VW('dances', { who: '달빛' }), '달빛이 춰요'); assert.equal(VW('dances', { who: '레미' }), '레미가 춰요'); assert.equal(VW('crewN', { n: 3 }), '3명'); assert.equal(VW('없는 열쇠'), '없는 열쇠');
});

test('바깥에서 가져온 코드는 공식 배포본 그대로이고, 담은 파일은 모두 출처와 사용 조건이 함께 있다', async () => {
  const sha = createHash('sha256').update(await readFile(new URL('three-min.js', root))).digest('hex'), note = await text('README.md');
  assert.equal(sha, '9274bbcec8d96168626c732b5d31c775aa8cfb7eaa0599bec0c175908a2c1ce2'); assert.ok(note.includes(sha)); assert.match(await text('LICENSE-three.txt'), /The MIT License[\s\S]*three\.js authors/);
  const gltf = createHash('sha256').update((await text('gltf.js')).replaceAll('\r', '')).digest('hex'); assert.equal(gltf, '5c15967ba830918a9caea6338712c994c354bccd4edc4569bde411c3ec06a3e6'); assert.ok(note.includes(gltf));
  const PEOPLE = ['cardi', 'cherry', 'cloud', 'coco', 'hood', 'neon', 'ruby', 'sky', 'street', 'varsity'].map((k) => 'a-' + k + '.data');
  const SOUNDS = ['crowd-bed', 'crowd-clap', 'crowd-shout', 'song2-a', 'song2-b', 'song2-c', 'song2-n'].map((k) => k + '.data'); for (const n of SOUNDS) assert.ok(note.includes(n.slice(0, -5)), 'README 에 출처가 없다: ' + n); assert.match(await text('LICENSE-fluid.txt'), /Permission is hereby granted/);
  assert.deepEqual(names.filter((n) => !/\.(js|css|html|md|txt)$/.test(n)).sort(), [...PEOPLE, ...SOUNDS, '_pose1', 'body', 'crowd', 'face', 'room', 'sample.json'].sort(), '적어 두지 않은 파일이 있다');
  for (const n of PEOPLE) {
    const b = await readFile(new URL(n, root)), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))); assert.ok(note.includes(n), 'README 에 출처가 없다: ' + n);
    assert.equal(b.toString('latin1', 0, 4), 'glTF'); assert.equal(b.readUInt32LE(8), b.length); assert.ok(j.extras.hum.hips != null && j.materials.some((m) => /SKIN/.test(m.name)));
    assert.deepEqual([...j.images, ...j.buffers].filter((x) => x.uri), [], '바깥 주소를 부르지 않는다');
  }
  globalThis.window ??= globalThis; (0, eval)(await text('pics.js'));
  for (const p of [...[FACES, BODIES, ROOMPIC].flatMap(Object.values), CROWDPIC, CROWDPIC2, CROWDPIC3]) assert.ok((await readFile(new URL('../public' + p, import.meta.url))).length > 200, p);
  const sample = JSON.parse(await text('sample.json')); assert.equal(sample.q.length, sample.T * sample.J.length * 3); assert.ok(sample.q.every(Number.isInteger));
});

test('이 기기에 적는 이름은 모두 개인정보 목록에 있고, 나가면 남지 않는다', async () => {
  const doc = await readFile(new URL('../docs/PRIVACY_DATA_LIST.md', import.meta.url), 'utf8'), app = await text('app.js') + await text('learn.js');
  const keys = [...new Set([...app.matchAll(/\bput\('(\w+)'/g)].map((m) => m[1]).concat([...app.matchAll(/(?:night|arena|club|cabaret): \['(\w+)'/g)].map((m) => m[1]), 'cast.', 'owner'))];
  assert.ok(keys.length >= 10, keys.join()); for (const k of keys) assert.ok(doc.includes('lt72.dance.' + k), '개인정보 목록에 없다: lt72.dance.' + k);
  const box = (o) => Object.assign(Object.create({ getItem(k) { return k in this ? this[k] : null; }, setItem(k, v) { this[k] = String(v); }, removeItem(k) { delete this[k]; } }), o);
  globalThis.localStorage = box({ ...Object.fromEntries(keys.map((k) => ['lt72.dance.' + k, '1'])), 'lt72.dance.chars': '[]', 'lt72.lang': 'ko' }); globalThis.sessionStorage = box({}); globalThis.dispatchEvent ??= () => true;
  globalThis.readJson = () => null; globalThis.storeLocal = () => {};
  const { forget } = await import('../public/v51/keep.js'); forget({ mark: () => 'me', held: () => [], setHeld() {} });
  assert.deepEqual(Object.keys(localStorage), ['lt72.lang']);
});
