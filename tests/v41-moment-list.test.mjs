// #394 2·4번: 첫 화면 순간 목록 — 모든 트리의 순간을 최근 순으로, 트리별로 걸러 보기, 들어가는 길.
// 계산은 v41/moment-list.js 한 벌이 맡고, 셸·첫 화면 연결은 소스 계약으로 고정한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { momentListTrees, momentListEntries, filterMomentEntries, momentHeadTitle, orderedTrees } from '../v41/moment-list.js';
import { momentExternalView, momentConnections, treeChipView } from '../public/v41/moment-detail.mjs';

const read = file => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

const tree = (id, moments, extra = {}) => ({ id, title: extra.title ?? `${id} 트리`, moments, ...extra });
const moment = (id, extra = {}) => ({ id, title: extra.title ?? `순간 ${id}`, note: '', emotion: '설렘', date: '2026. 11. 11.', createdAt: extra.createdAt ?? '2026-11-11T00:00:00Z', ...extra });

test('트리 고르기 칸: 모아둔 순간이 먼저고 이름은 정리 화면과 같은 한 벌(pickerLabel)을 쓴다', () => {
  const trees = [
    tree('t1', [moment('m1')], { title: '첫사랑, 나의 순간들' }),
    tree('inbox', [moment('m2')], { inbox: true, title: '모아둔 순간' })
  ];
  const list = momentListTrees(trees);
  assert.deepEqual(list.map(t => t.id), ['inbox', 't1']);
  assert.equal(list[0].label, '모아둔 순간');
  assert.equal(list[1].label, '첫사랑');
  assert.equal(list[0].inbox, true);
  // #2879: 이름을 바꾼 inbox 트리는 바꾼 이름(BTS)을 그대로 보여 준다.
  const renamed = momentListTrees([tree('t-bts', [moment('m3')], { inbox: true, title: 'BTS', subject: 'BTS' })]);
  assert.equal(renamed[0].label, 'BTS');
  assert.equal(renamed[0].inbox, true);
  assert.equal(renamed[0].label.includes('모아둔 순간'), false);
  // 트리마다 고정 색(2026-11-16 대표 지적) — shelfOrder 자리가 색을 정하고 다시 불러도 같다.
  assert.equal(list[0].color, 'var(--lt-tree-1)', '모아둔 순간(첫 자리)의 고정 색');
  assert.equal(list[1].color, 'var(--lt-tree-2)', '두 번째 자리의 고정 색');
  assert.equal(momentListTrees(trees)[1].color, list[1].color, '같은 트리는 다시 불러도 같은 색이다');
});

test('트리 고르기 칸: id가 없는 트리는 뺀다', () => {
  assert.deepEqual(momentListTrees([tree('t1', []), { id: '', moments: [] }, null]), [momentListTrees([tree('t1', [])])[0]]);
});

test('순간 목록: 모든 트리의 순간을 최근 순으로 모은다', () => {
  const entries = momentListEntries({
    trees: [
      tree('t1', [moment('a1', { createdAt: '2026-11-01T00:00:00Z' }), moment('a2', { createdAt: '2026-11-03T00:00:00Z' })]),
      tree('t2', [moment('b1', { createdAt: '2026-11-02T00:00:00Z' })])
    ]
  });
  assert.deepEqual(entries.map(e => e.key), ['t1/a2', 't2/b1', 't1/a1']);
  assert.equal(entries[0].treeId, 't1');
  assert.equal(entries[1].treeLabel, 't2 트리');
});

test('순간 목록: 마음 한마디는 제목으로 대체하지 않는다(자동 문구가 목록에 스며들지 않는다)', () => {
  const entries = momentListEntries({
    trees: [tree('t1', [moment('a1', { title: 'youtube.com에서 간직한 순간', note: '' })])]
  });
  assert.equal(entries[0].note, '');
  assert.equal(entries[0].title, 'youtube.com에서 간직한 순간', '저장 값은 그대로 둔다(표시 단계에서만 거른다)');
});

test('순간 목록: 다음으로 간 이유는 실제 자식 연결의 이유에서 모은다', () => {
  const entries=momentListEntries({trees:[tree('t1',[
    moment('root',{parentId:null}),
    moment('next',{parentId:'root',relation:'첫 번째 이유'}),
    moment('branch',{parentId:'root',relation:'다른 길 이유'})
  ])]});
  assert.equal(entries.find(entry=>entry.id==='root').whyNext,'첫 번째 이유 / 다른 길 이유');
  assert.equal(entries.find(entry=>entry.id==='next').whyNext,'');
});

test('트리별로 걸기: 전체(all)와 트리 하나, 모르는 id는 빈 목록', () => {
  const entries = momentListEntries({
    trees: [tree('t1', [moment('a1')]), tree('t2', [moment('b1')])]
  });
  assert.equal(filterMomentEntries(entries, 'all').length, 2);
  assert.deepEqual(filterMomentEntries(entries, 't2').map(e => e.id), ['b1']);
  assert.deepEqual(filterMomentEntries(entries, 'ghost'), []);
  assert.equal(filterMomentEntries(null, 'all').length, 0);
});

test('상세 창·목록 제목 규칙(#394 3번): 자동 기본 문구는 표시하지 않고 마음 한마디를 큰 글씨로 쓴다', () => {
  const auto = 'youtube.com에서 간직한 순간';
  // 직접 쓴 제목이 있으면 그것.
  assert.equal(momentHeadTitle({ title: '우리의 첸 날', note: '' }).main, '우리의 첸 날');
  // 자동 문구 + 마음 한마디 → 마음 한마디가 큰 글씨(자동 문구는 걸러짐).
  const withMemo = momentHeadTitle({ title: auto, note: '이 장면이 좋았다' });
  assert.equal(withMemo.main, '이 장면이 좋았다');
  assert.equal(withMemo.memoAsMain, true);
  // 자동 문구 + 마음 한마디 없음 → 빈 값(표시하지 않음).
  assert.equal(momentHeadTitle({ title: auto, note: '' }).main, '이름 없는 순간');
  // 영상 제목(#344)이 있으면 큰 제목이 된다(정리 화면과 같은 규칙).
  assert.equal(momentHeadTitle({ title: auto, note: '', mediaMetadata: { title: '영상 제목' } }).main, '영상 제목');
  // 자동 문구가 아닌 값은 걸러지지 않는다.
  assert.equal(momentHeadTitle({ title: '직접 쓴 제목', note: '메모' }).memoAsMain, false);
  // #2256 CI 추격: 정상 제목은 마음 한마디가 있어도 그대로 큰 제목이다(오판 0).
  for (const normal of ['첫 담은 순간', '처음 저장한 순간']) {
    const head = momentHeadTitle({ title: normal, note: '마음 한마디' });
    assert.equal(head.main, normal, normal);
    assert.equal(head.memoAsMain, false, normal);
  }
});

test('상세 창 공용 모델: 출처별 이름·앞뒤 연결·트리 표지를 정한다', () => {
  assert.equal(momentExternalView({url:'https://youtu.be/a1111111111'}).label,'YouTube에서 보기');
  assert.equal(momentExternalView({url:'https://www.instagram.com/p/test/'}).label,'Instagram에서 보기');
  assert.equal(momentExternalView({url:'https://www.tiktok.com/@test/video/1'}).label,'TikTok에서 보기');
  assert.equal(momentExternalView({url:'https://example.com/moment'}).label,'사이트에서 보기');
  assert.equal(momentExternalView({url:''}),null);
  const list=[{id:'root',parentId:null},{id:'next',parentId:'root'},{id:'branch',parentId:'root'}];
  const connections=momentConnections(list[1],list);
  assert.equal(connections.parent.id,'root');
  assert.equal(connections.next,null);
  assert.equal(momentConnections(list[0],list).branchCount,2);
  const cover=treeChipView({title:'시험 트리',coverMode:'design',coverDesign:'texture-6',moments:[]});
  assert.deepEqual({title:cover.title,initial:cover.initial,design:cover.design,image:cover.image},{title:'시험 트리',initial:'시',design:'texture-6',image:''});
});

test('세로 영상 판정은 #393 한 버(LTMedia.verticalVideo)을 쓴다 — 이 레인에서 새로 만들지 않는다', () => {
  assert.doesNotMatch(read('v41/moment-list.js'), /verticalMoment/);
  assert.match(read('public/v41/media-preview.js'), /function verticalVideo/);
});

test('orderedTrees: 저장한 순서를 앞에 두고 없는 트리는 기존 순서 뒤에 붙인다', () => {
  const trees = [{ id: 'a', label: '가' }, { id: 'b', label: '나' }, { id: 'c', label: '다' }];
  assert.deepEqual(orderedTrees(trees, ['c', 'a']).map(t => t.id), ['c', 'a', 'b']);
  assert.deepEqual(orderedTrees(trees, []).map(t => t.id), ['a', 'b', 'c'], '저장한 순서가 없으면 기존 순서다');
  assert.deepEqual(orderedTrees(trees, ['x', 'b']).map(t => t.id), ['b', 'a', 'c'], '모르는 id는 건너뛴다');
  assert.deepEqual(orderedTrees(trees, ['b', 'b', 'b']).map(t => t.id), ['b', 'a', 'c'], '같은 id가 여러 번 저장돼도 한 번만 쓴다');
  assert.deepEqual(orderedTrees(null, ['a']), [], '목록이 없으면 빈 값을 돌려준다');
});

// ---------------------------------------------------------------------------------------------
// #1871 첫 화면 후보 판정: 순간이 많아도 같은 카드가 같은 순서로 나오고, 같은 계산을 순간 수만큼만(또는 필요한 만큼만) 한다.
// 시간을 재지 않고 계산 횟수를 센다(시간 시험은 흔들린다). 예전 방식은 아래 old* 함수에 그대로 옮겨 두고 새 결과와 글자까지 견준다.
import { cardOf, homeMomentCards, HOME_ORBIT_LIMIT, HOME_TEXT_LIMIT, HOME_PHOTO_MIN } from '../v41/home-moments.js';
import { homeCardsPlan } from '../v41/home-cards.js';
import { pickerLabel, isInboxTree } from '../public/v41/inbox-model.mjs';

const ORIGIN = 'https://lovetree.test';
const textOf = value => (typeof value === 'string' ? value.trim() : '');

function oldHomeMomentCards(context, limit, youtube) {
  const trees = Array.isArray(context?.trees) ? context.trees : (context?.tree ? [context.tree] : []);
  const photos = [], memos = [], seen = new Set();
  for (const treeItem of trees) {
    const treeId = textOf(treeItem?.id);
    if (!treeId || !Array.isArray(treeItem.moments)) continue;
    for (const item of treeItem.moments) {
      const id = textOf(item?.id);
      if (!id || !textOf(item?.title)) continue;
      const key = treeId + '/' + id;
      if (seen.has(key)) continue;
      seen.add(key);
      const card = cardOf(treeId, item, ORIGIN, youtube);
      (card.image ? photos : memos).push(card);
    }
  }
  const recent = (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt);
  photos.sort(recent);
  memos.sort(recent);
  return { photos: photos.slice(0, limit), memos: memos.slice(0, limit) };
}

function oldMomentListEntries({ trees, youtube }) {
  const entries = [];
  for (const treeItem of trees) {
    const treeId = textOf(treeItem?.id);
    if (!treeId || !Array.isArray(treeItem.moments)) continue;
    const label = pickerLabel(treeItem);
    for (const item of treeItem.moments) {
      const id = textOf(item?.id);
      if (!id) continue;
      const nextReasons = treeItem.moments.filter(next => next.parentId === id).map(next => textOf(next?.relation)).filter(Boolean);
      entries.push({
        ...cardOf(treeId, item, ORIGIN, youtube),
        note: textOf(item?.note), relation: textOf(item?.relation),
        whyNext: nextReasons.join(' / ') || textOf(item?.whyNext),
        treeLabel: label, inbox: isInboxTree(treeItem), subject: label
      });
    }
  }
  return entries.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

function oldPlan(mode, context, youtube, limit) {
  const { photos, memos } = oldHomeMomentCards(context, limit, youtube);
  if (mode === 'mine') {
    const cards = [...photos, ...memos.slice(0, HOME_TEXT_LIMIT)].slice(0, limit);
    return { kind: cards.length ? 'mine' : 'mine-empty', cards, examples: 0 };
  }
  if (photos.length < HOME_PHOTO_MIN) return { kind: 'mix-empty', cards: [], examples: limit };
  const cards = [...photos, ...memos.slice(0, HOME_TEXT_LIMIT)].slice(0, limit);
  return { kind: 'mix', cards, examples: Math.max(0, limit - cards.length) };
}

function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// 같은 시각이 많이 겹치고(안정 정렬 확인), 같은 id·빈 제목·빈 시각·읽을 수 없는 시각·사진·영상 링크·글만 있는 순간이 섞인 계정.
function mixedAccount(seed, { trees = 4, perTree = 30 } = {}) {
  const random = seeded(seed), pick = list => list[Math.floor(random() * list.length)];
  const stamps = ['2026-11-01T00:00:00Z', '2026-11-02T00:00:00Z', '2026-11-03T00:00:00Z', '2026-11-04T10:00:00Z', '', 'not a date'];
  const list = [];
  for (let t = 0; t < trees; t += 1) {
    const moments = [];
    for (let i = 0; i < perTree; i += 1) {
      const kind = pick(['photo', 'photo', 'youtube', 'youtube', 'memo', 'memo', 'bare']);
      const id = random() < 0.08 && moments.length ? moments[0].id : 'm' + t + '_' + i;
      const item = {
        id: random() < 0.05 ? ' ' + id + ' ' : id,
        title: random() < 0.06 ? '' : '순간 ' + t + '_' + i,
        note: random() < 0.5 ? '메모 ' + i : '',
        createdAt: pick(stamps), parentId: i && random() < 0.7 ? 'm' + t + '_' + Math.floor(random() * i) : null,
        relation: random() < 0.6 ? '이유 ' + Math.floor(random() * 5) : ''
      };
      if (random() < 0.3) item.updatedAt = pick(stamps);
      if (kind === 'photo') item.mediaMetadata = { thumbnail: '/media/' + t + '_' + i + '.jpg' };
      if (kind === 'youtube') item.url = 'https://www.youtube.com/watch?v=' + ('v' + t + 'x' + i + 'abcdefghijk').slice(0, 11);
      moments.push(item);
    }
    list.push({ id: 't' + t, title: 't' + t + ' 트리', inbox: t === 1, moments });
  }
  return { trees: list };
}

const youtubeKinds = {
  자동: { auto: true, describe: url => { const found = /v=([\w-]{11})/.exec(url || ''); return found ? { kind: 'youtube', loadUrl: 'https://i.ytimg.com/vi/' + found[1] + '/hqdefault.jpg' } : null; } },
  끔: { auto: false, describe: () => null },
  없음: null
};

test('#1871 첫 화면 카드 후보: 필요한 만큼만 판정해도 예전 방식과 같은 카드가 같은 순서로 나온다', () => {
  let seen = 0;
  for (let seed = 1; seed <= 24; seed += 1) {
    const context = mixedAccount(seed, { trees: 1 + (seed % 4), perTree: 12 + seed * 3 });
    for (const [name, youtube] of Object.entries(youtubeKinds)) {
      for (const limit of [3, 5, HOME_ORBIT_LIMIT]) {
        const label = '계정 ' + seed + ' · 영상 ' + name + ' · ' + limit + '장';
        const before = oldHomeMomentCards(context, limit, youtube);
        assert.deepEqual(homeMomentCards(context, limit, ORIGIN, youtube), before, label + ': 후보 목록');
        for (const mode of ['mine', 'mix']) {
          const plan = homeCardsPlan({ mode, loggedIn: true, context, youtube, limit, origin: ORIGIN });
          const old = oldPlan(mode, context, youtube, limit);
          assert.deepEqual({ kind: plan.kind, cards: plan.cards, examples: plan.examples }, old, label + ' · ' + mode + ': 궤도 구성');
        }
        seen += before.photos.length + before.memos.length;
      }
    }
  }
  assert.ok(seen > 1000, '시험 자료가 비어 있지 않다(' + seen + ')');
});

test('#1871 첫 화면 카드 후보: 사진·영상 카드가 한도만큼 차면 나머지 순간은 판정하지 않는다(판정 횟수를 센다)', () => {
  const moments = Array.from({ length: 2000 }, (_, i) => ({
    id: 'p' + i, title: '순간 ' + i, createdAt: new Date(Date.UTC(2026, 0, 1) + i * 60000).toISOString(),
    url: 'https://www.youtube.com/watch?v=' + String(i).padStart(11, 'a')
  }));
  const context = { trees: [{ id: 't1', title: '큰 트리', moments }] };
  let calls = 0;
  const youtube = { auto: true, describe: url => { calls += 1; const found = /v=([\w-]{11})/.exec(url || ''); return found ? { kind: 'youtube', loadUrl: 'https://i.ytimg.com/vi/' + found[1] + '/hqdefault.jpg' } : null; } };
  const plan = homeCardsPlan({ mode: 'mix', loggedIn: true, context, youtube, origin: ORIGIN });
  assert.equal(plan.cards.length, HOME_ORBIT_LIMIT);
  assert.deepEqual(plan.cards.map(card => card.id), moments.slice(-HOME_ORBIT_LIMIT).reverse().map(item => item.id), '가장 최근 40장이 최근 순으로 나온다');
  assert.ok(calls <= HOME_ORBIT_LIMIT, '영상 풀이는 카드 한 장에 한 번이고 한도에서 멈춘다 — ' + calls + '번');
  calls = 0;
  oldHomeMomentCards(context, HOME_ORBIT_LIMIT, youtube);
  assert.equal(calls, 2000, '예전 방식은 순간마다 풀었다(센 값이 맞는지 확인)');
});

test('#1871 첫 화면 카드 후보: 사진·영상이 한도에 못 미치면 최근 글 카드로 빈자리를 채운다(글 카드는 최대 HOME_TEXT_LIMIT장)', () => {
  const moments = [
    ...Array.from({ length: 4 }, (_, i) => ({ id: 'p' + i, title: '사진 ' + i, createdAt: '2026-11-0' + (i + 1) + 'T00:00:00Z', mediaMetadata: { thumbnail: '/media/p' + i + '.jpg' } })),
    ...Array.from({ length: 6 }, (_, i) => ({ id: 'n' + i, title: '글 ' + i, createdAt: '2026-11-1' + i + 'T00:00:00Z' }))
  ];
  const plan = homeCardsPlan({ mode: 'mine', loggedIn: true, context: { trees: [{ id: 't1', moments }] }, origin: ORIGIN });
  assert.deepEqual(plan.cards.map(card => card.id), ['p3', 'p2', 'p1', 'p0', 'n5', 'n4']);
});

test('#1871 순간 목록: 순간 수가 많아도 이어진 이유를 모으려고 트리를 순간마다 다시 훑지 않는다(읽는 횟수를 센다)', () => {
  const count = 2000;
  let reads = 0;
  const moments = Array.from({ length: count }, (_, i) => {
    const item = { id: 'm' + i, title: '순간 ' + i, relation: i ? '이유 ' + (i % 7) : '', createdAt: new Date(Date.UTC(2026, 0, 1) + (i % 300) * 60000).toISOString() };
    const parent = i ? 'm' + (i >> 1) : null;
    Object.defineProperty(item, 'parentId', { enumerable: true, get() { reads += 1; return parent; } });
    return item;
  });
  const trees = [{ id: 't1', title: '큰 트리', moments }];
  const entries = momentListEntries({ trees, origin: ORIGIN });
  assert.equal(entries.length, count);
  assert.ok(reads <= 3 * count, '부모 id 읽기는 순간당 몇 번뿐이다 — ' + reads + '번(예전 방식은 ' + count * count + '번 이상)');
  const before = oldMomentListEntries({ trees, youtube: null });
  assert.equal(JSON.stringify(entries), JSON.stringify(before), '예전 방식과 글자까지 같은 목록(키 순서 포함)');
});

test('#1871 순간 목록: 여러 트리·같은 시각·같은 id·빈 시각이 섞여도 예전 방식과 같은 항목이 같은 순서로 나온다', () => {
  for (let seed = 1; seed <= 24; seed += 1) {
    const context = mixedAccount(seed, { trees: 1 + (seed % 4), perTree: 12 + seed * 3 });
    for (const [name, youtube] of Object.entries(youtubeKinds)) {
      const entries = momentListEntries({ trees: context.trees, origin: ORIGIN, youtube });
      const before = oldMomentListEntries({ trees: context.trees, youtube });
      assert.equal(JSON.stringify(entries), JSON.stringify(before), '계정 ' + seed + ' · 영상 ' + name);
    }
  }
});
