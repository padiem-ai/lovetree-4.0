// #1922: 순간 수정 구간 지우기(6), 올린 파일 이름 머리말(11), 꼬리표 제안 깨진 글자(20),
// 종류가 다른 같은 값 꼬리표(38). 화면 없이 계산·요청만으로 판정한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {editMoment as editMoment41} from '../public/v41/domain.mjs';
import {editMoment as editMoment40} from '../src/domain.js';
import {createProxy} from '../functions/_lib/proxy.js';
import {createPrivateMediaStore} from '../server/private-media.js';
import {suggestTagsFromTitle} from '../public/v41/tags.mjs';
import {toggledKeywords, tagInventory} from '../public/v41/tag-model.mjs';

const moment = (extra = {}) => ({id: 'm1', title: '무대', note: '', emotion: '', date: '2026-12-01', relation: '', url: 'https://www.youtube.com/watch?v=abc', links: [], createdAt: '2026-12-01T00:00:00.000Z', ...extra});
const treeWith = (m) => ({id: 't1', subject: '제니', title: '제니, 나의 순간들', openView: 'orbit', coverMomentId: '', coverDesign: '', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', moments: [m]});

// 6번: 구간이 있는 순간에서 시작·끝을 비우고 저장하면 옛 값이 남지 않는다(4.1과 사본이 같다).
test('#1922 6 구간을 비우면 순간에서 시작·끝이 사라진다(4.1·사본 같은 동작)', () => {
  const input = {title: '무대', date: '2026-12-01', url: 'https://www.youtube.com/watch?v=abc', startSeconds: '', endSeconds: ''};
  for (const [name, editMoment] of [['4.1', editMoment41], ['사본', editMoment40]]) {
    const saved = editMoment(treeWith(moment({startSeconds: 42, endSeconds: 68})), 'm1', input, '2026-12-02T00:00:00.000Z').moments[0];
    assert.equal(Object.hasOwn(saved, 'startSeconds'), false, `${name}: 시작이 남았다(${saved.startSeconds})`);
    assert.equal(Object.hasOwn(saved, 'endSeconds'), false, `${name}: 끝이 남았다(${saved.endSeconds})`);
  }
  // 시작만 비우고 끝을 새로 적으면 시작 0부터로 남는다(구간 자체는 살아 있다).
  const kept = editMoment41(treeWith(moment({startSeconds: 42, endSeconds: 68})), 'm1', {title: '무대', date: '2026-12-01', url: 'https://www.youtube.com/watch?v=abc', startSeconds: '', endSeconds: '02:08'}, '2026-12-02T00:00:00.000Z').moments[0];
  assert.equal(kept.startSeconds, 0);
  assert.equal(kept.endSeconds, 128);
  // 구간을 건드리지 않은 수정은 저장된 구간을 그대로 둔다.
  const untouched = editMoment41(treeWith(moment({startSeconds: 42, endSeconds: 68})), 'm1', {title: '무대 둘', date: '2026-12-01', url: 'https://www.youtube.com/watch?v=abc'}, '2026-12-02T00:00:00.000Z').moments[0];
  assert.equal(untouched.startSeconds, 42);
  assert.equal(untouched.endSeconds, 68);
});

// 11번: 화면이 보내는 파일 이름 머리말(x-lovetree-file-name)이 프록시를 지나 서버에 닿는다.
test('#1922 11 프록시가 올린 파일 이름 머리말을 서버로 넘긴다', async () => {
  const seen = [];
  const proxy = createProxy({fetcher: async (url, init) => {
    seen.push(init.headers);
    return new Response(JSON.stringify({ok: true}), {status: 200, headers: {'content-type': 'application/json'}});
  }});
  const request = new Request('https://lovetree.example/api/media', {
    method: 'POST',
    headers: {'content-type': 'image/png', 'x-lovetree-subject': 's1', 'x-lovetree-upload-id': randomUUID(), 'x-lovetree-file-name': encodeURIComponent('제니 무대.png')},
    body: 'x'
  });
  const response = await proxy({request, env: {LOVETREE_API_ORIGIN: 'https://api.example.com'}});
  assert.equal(response.status, 200);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].get('x-lovetree-file-name'), encodeURIComponent('제니 무대.png'), '파일 이름 머리말이 사라졌다');
});

// 11번: 위험한 글자가 섞인 파일 이름은 서버가 경로를 걷어 내고 이름만 남긴다.
test('#1922 11 서버는 파일 이름에서 경로를 걷어 낸다', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lt1922-media-'));
  try {
    const store = createPrivateMediaStore({directory: dir});
    const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(16)]);
    const item = await store.put({productId: 'p1', subjectId: 's1'}, {id: randomUUID(), mime: 'image/png', bytes: png, label: '..%2F..%2Fsecret.png'});
    assert.equal(item.label, 'secret.png');
    assert.match(item.name, /^[0-9a-f-]{36}\.png$/);
  } finally {
    await rm(dir, {recursive: true, force: true});
  }
});

// 20번: 꼬리표 제안 정규식의 깨진 글자 자리에서도 낭말을 제대로 고른다.
test('#1922 20 꼬리표 제안이 대문자 낭말과 무대 곡명을 제대로 가른다', () => {
  const lone = suggestTagsFromTitle('DON’T').proposals.filter((p) => p.kindId === 'artist');
  assert.deepEqual(lone, [], '홀로 선 대문자 낭말을 가수로 권한다');
  const stage = suggestTagsFromTitle('BTS (방탄소년단) DON’T @ M COUNTDOWN').proposals;
  assert.deepEqual(stage.filter((p) => p.kindId === 'artist').map((p) => p.value), ['BTS'], '무대 곡명을 가수로 권한다');
  assert.deepEqual(stage.filter((p) => p.kindId === 'song').map((p) => p.value), ['DON’T'], '무대 곡명을 노래로 고르지 못했다');
});

// 38번: 값이 같아도 종류가 다르면 다른 꼬리표다 — 붙이면 둘 다 남는다.
test('#1922 38 종류가 다른 같은 값 꼬리표를 따로 다룬다', () => {
  const both = toggledKeywords(['가수:제니'], '멤버:제니');
  assert.deepEqual(both, ['가수:제니', '멤버:제니'], '붙이자 기존 꼬리표가 사라졌다');
  // 같은 종류의 같은 값은 예전처럼 눌러서 뺀다.
  assert.deepEqual(toggledKeywords(['가수:제니', '멤버:제니'], '가수:제니'), ['멤버:제니']);
  // 정리 창도 종류별로 다른 줄로 묶는다.
  const groups = tagInventory({moments: [{id: 'a', keywords: ['가수:제니', '멤버:제니']}]});
  assert.equal(groups.length, 2, '서로 다른 꼬리표가 한 줄로 묶였다');
  assert.deepEqual(groups.map((g) => g.kindId).sort(), ['artist', 'member']);
});
