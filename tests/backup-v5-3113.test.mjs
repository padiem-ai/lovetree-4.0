// #3113: 백업 파일의 v5 묶음. 4.1 과 5.1 이 같은 함수로 만들고, 가져오기는 있는 값을 덮지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryV5TreeExtrasRepo } from '../server/testing/memory-v5-tree-extras-repo.js';
import { createV5TreeExtrasService, V5_TREE_EXTRAS_LIMITS } from '../server/v5-tree-extras-service.js';
import { validateState } from '../public/v41/domain.mjs';
import {
  BACKUP_LIMITS, adoptBackupTrees, backupFileFromRead, backupHasV5, buildBackupFile, chunkExtrasPayloads,
  fileContainsPrivateMemo, importExtrasChunks, loadOwnExtras, prepareExtrasImport,
  readBackupDocument, readV5Bundle, remapV5Bundle
} from '../public/v41/backup-file.mjs';

const PRODUCT = 'lovetree';
const TREE = 'treeRecord1';
const OTHER = 'treeOther11';
const ROOT_ID = 'mRoot111111';
const A = 'mChildA1111';
const B = 'mChildB1111';
const QUIET = 'mQuiet11111';
const OTHER_M = 'mOther11111';
const VIDEO = 'dQw4w9WgXcQ';
const YT = `https://www.youtube.com/watch?v=${VIDEO}`;
const CLOCK = '2026-12-01T00:00:00.000Z';
const DAY = '2026-12-01';

const media = (vertical) => ({
  title: '영'.repeat(100), channel: '예시 채널', source: 'www.youtube.com',
  thumbnail: 'https://example.com/thumb.jpg', thumbnailUrl: 'https://example.com/thumb-url.jpg',
  poster: 'https://example.com/poster.jpg', image: 'https://example.com/image.jpg', authorName: '예시 이름',
  vertical, width: 1920, height: 1080
});

function looksOf() {
  return {
    shown: [ROOT_ID, A, B], shownFrom: [ROOT_ID, A, B],
    fold: { [A]: 'o' }, pins: { [ROOT_ID]: 1 }, whys: ['까닭'],
    board: {
      spots: { [ROOT_ID]: [10, 20, 1], [A]: [30, 40, 2] },
      words: [{ text: '보드 글', x: 12, y: 14, z: 3, k: 1 }],
      pins: { [ROOT_ID]: 1, [A]: 2 }, kinds: { [ROOT_ID]: 0, [A]: 1 },
      ties: [{ a: ROOT_ID, b: A, why: '실 까닭' }], cut: [`${B}>${ROOT_ID}`],
      paper: 2, tone: 6, yarn: { c: 1, w: 1, dash: false }, lines: 1
    }
  };
}

function momentBase(id, parentId, extra) {
  return {
    id, parentId, links: [], createdAt: CLOCK, title: '순간', note: '한마디', emotion: '설렘', date: DAY,
    relation: parentId ? '이어진 이유' : '', url: YT, ...extra
  };
}

function buildState(prefs = {}) {
  const root = momentBase(ROOT_ID, null, {
    title: '뿌리 순간', note: '가'.repeat(180), links: [A],
    startSeconds: 12, endSeconds: 34, mediaMetadata: media(false)
  });
  const childA = momentBase(A, ROOT_ID, {
    title: '가지 순간', note: '가지 한마디', links: [ROOT_ID], emotion: '그리움',
    startSeconds: 5, endSeconds: 9, mediaMetadata: media(false),
    x: 120, y: 80, rot: 12, pinStyle: 'round', cardStyle: 'note', color: 'rose',
    keywords: ['봄날'], dismissedTagSuggestions: ['지난제안'],
    scoutDraft: { editedFields: ['title'], draftStatus: 'ok' },
    memoryNotes: [{ date: DAY, text: '다시 본 마음' }],
    visitSource: { shareId: 'a'.repeat(24), momentId: ROOT_ID, label: '다녀온 순간' }
  });
  const childB = momentBase(B, ROOT_ID, {
    title: '끝 순간', note: '끝 한마디', emotion: '고마움', startSeconds: 20, endSeconds: 40, copiedFrom: ROOT_ID
  });
  const quiet = momentBase(QUIET, ROOT_ID, {
    title: '조용한 순간', note: '조용한 한마디', emotion: '즐거움',
    url: 'https://vimeo.com/123456789', platform: 'vimeo', videoId: '123456789',
    importedFrom: 'backup', visibility: 'private', public: false, private: true
  });
  delete quiet.startSeconds;
  delete quiet.endSeconds;
  const other = momentBase(OTHER_M, null, { title: '다른 순간', note: '다른 한마디', relation: '' });
  return {
    version: 1, prefs,
    trees: [
      {
        id: TREE, subject: '기록나무', title: '가'.repeat(80), openView: 'book',
        coverMomentId: ROOT_ID, coverDesign: 'texture-1', coverMode: 'moment', coverScene: 1,
        inbox: false, createdAt: CLOCK, updatedAt: CLOCK,
        intro: '이 나무를 소개합니다', bookOpening: '책의 첫 장', shareLine: '함께 보는 한 줄',
        flyStyle: 'timeline',
        visitSource: { shareId: 'b'.repeat(24), handle: 'guest', title: '다녀간 나무' },
        paths: [{ id: 'pathRecord1', title: '봄길', reflection: '다시 본 길', emotion: '설렘', momentIds: [ROOT_ID, A], createdAt: CLOCK, updatedAt: CLOCK, public: false }],
        mapLayout: { views: { network: { points: { [ROOT_ID]: [0.2, 0.4] }, hubs: { h1: [0.5, 0.5] } }, tag: { points: { [A]: [0.3, 0.6] }, hubs: { h2: [0.4, 0.4] } } } },
        moments: [root, childA, childB, quiet]
      },
      {
        id: OTHER, subject: '다른나무', title: '다른 나무', openView: 'tree', coverMomentId: '', coverDesign: '',
        inbox: false, createdAt: CLOCK, updatedAt: CLOCK, moments: [other]
      }
    ]
  };
}

function buildExtras() {
  const tick = { line: 0, t: 1.5, who: '나' };
  const memo = '메모 첫째 줄\n' + '가'.repeat(170);
  return {
    skin: 'book', genre: 'music', memoOpen: true, memoTake: true, anniversaryDate: '2020-05-05', stayMomentKey: ROOT_ID,
    kind: 'basic', play: { name: '퀴즈', genre: 'music' }, looks: looksOf(),
    loose: [{ memoKey: 'looseMemo01', text: '떼어 둔 속마음', from: A }],
    moments: {
      [ROOT_ID]: { start: 12.25, hit: 12.5, end: 33.75, whole: false, out: false, memo, ticks: [tick], shape: '하트', vertical: false, people: ['친구'], year: 2024, at: 1700000000000 },
      [A]: { start: 5.2, hit: 6, end: 8.4, whole: false, out: false, memo, ticks: [{ ...tick }], shape: '별', vertical: true, people: ['친구'], year: 2024, at: 1700000000000 },
      [B]: { start: 20.5, hit: 21, end: 39.2, whole: false, out: true, memo: '끝 메모', shape: '물방울', vertical: false }
    }
  };
}

function diffValues(path, left, right, out) {
  if (Object.is(left, right)) return;
  const leftObj = left && typeof left === 'object';
  const rightObj = right && typeof right === 'object';
  if (!leftObj || !rightObj || Array.isArray(left) !== Array.isArray(right)) {
    out.push({ path, before: left, after: right });
    return;
  }
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of [...keys].sort()) diffValues(`${path}.${key}`, left[key], right[key], out);
}

function withoutBackupMark(state) {
  return {
    ...state,
    trees: state.trees.map((tree) => ({
      ...tree,
      moments: tree.moments.map((moment) => {
        if (moment.importedFrom !== 'backup') return moment;
        const next = { ...moment };
        delete next.importedFrom;
        return next;
      })
    }))
  };
}

function rowsOf(md) {
  const rows = [];
  for (const line of md.split(/\n/)) {
    if (!line.startsWith('| `')) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    rows.push({ name: (cells[0] || '').replace(/`/g, ''), places: cells[2] || '' });
  }
  return rows;
}

test('한도는 서버 규칙과 같다', () => {
  for (const key of ['extraBytes', 'looksChars', 'playChars', 'looseItems', 'memoChars', 'momentEntries', 'importTrees', 'importBytes']) {
    assert.equal(BACKUP_LIMITS[key], V5_TREE_EXTRAS_LIMITS[key], key);
  }
});

test('4.1 과 5.1 이 같은 함수로 같은 파일을 만든다', async () => {
  const boot = await readFile(new URL('../public/v41/shell/boot-runtime.mjs', import.meta.url), 'utf8');
  const mydata = await readFile(new URL('../public/v51/mydata.js', import.meta.url), 'utf8');
  assert.match(boot, /backupFileFromRead/);
  assert.match(mydata, /backupFileFromRead/);
  const shared = await readFile(new URL('../public/v41/backup-file.mjs', import.meta.url), 'utf8');
  assert.match(shared, /function backupFileFromRead/);
  assert.match(shared, /return buildBackupFile\(state, loaded\.byTree\)/);
  const state = validateState(buildState());
  const extras = { [TREE]: buildExtras() };
  const from41 = buildBackupFile(state, extras);
  const from51 = buildBackupFile(state, extras);
  assert.equal(JSON.stringify(from41), JSON.stringify(from51));
  assert.equal(from41.v5[TREE].memoOpen, undefined);
  assert.equal(from41.v5[TREE].moments[ROOT_ID].memo.includes('메모'), true);
  assert.equal(JSON.stringify(from41).includes('liked'), false);
  assert.equal(fileContainsPrivateMemo(from41), true);
  const old = buildBackupFile(state, {});
  assert.equal(Object.hasOwn(old, 'v5'), false);
  assert.equal(backupHasV5(old), false);
  assert.equal(fileContainsPrivateMemo(old), false);
});

test('빈 회원 한 바퀴: 145칸 자료의 달라지는 칸만 표로 남긴다', async () => {
  const source = validateState(buildState({ theme: 'garden' }));
  const extras = buildExtras();
  const file = buildBackupFile(source, { [TREE]: extras });
  const adopted = adoptBackupTrees({ version: 1, trees: [], prefs: {} }, file);
  assert.equal(adopted.state.trees[0].id, TREE);
  assert.equal(adopted.state.trees[0].moments[0].id, ROOT_ID);
  assert.equal(adopted.state.trees[0].createdAt, CLOCK);
  assert.equal(adopted.maps.find((item) => item.from === TREE).skipped, false);

  const repo = createMemoryWorkspaceRepo();
  const extrasRepo = createMemoryV5TreeExtrasRepo();
  const who = { productId: PRODUCT, subjectId: 'owner' };
  const service = createWorkspaceService({ repo, productId: PRODUCT });
  const extrasService = createV5TreeExtrasService({ repo: extrasRepo, workspaceRepo: repo, productId: PRODUCT });
  await service.write(who, { state: adopted.state, expectedRevision: 0, clientKey: 'round' });
  const ready = prepareExtrasImport(remapV5Bundle(readV5Bundle(file), adopted.maps), adopted.state);
  assert.equal(ready.trees[TREE].memoOpen, undefined);
  const imported = await extrasService.import({ subjectId: who.subjectId, body: { trees: ready.trees } });
  assert.deepEqual(imported.imported, [TREE]);
  assert.deepEqual(imported.invalid, []);

  const stored = await repo.load(who);
  const saved = stored.doc.trees ? stored.doc : stored.doc.state;
  assert.ok(file.trees[0].visitSource, '파일에는 트리 방문 기록이 있다');
  assert.equal(saved.trees[0].visitSource, undefined, '처음 저장은 확인되지 않은 트리 방문 기록을 받지 않는다');
  const comparable = structuredClone(source);
  delete comparable.trees[0].visitSource;
  const stateDiffs = [];
  diffValues('state', withoutBackupMark(saved), withoutBackupMark(comparable), stateDiffs);
  const quiet = source.trees[0].moments.find((moment) => moment.id === QUIET);
  const savedQuiet = saved.trees[0].moments.find((moment) => moment.id === QUIET);
  assert.equal(savedQuiet.importedFrom, 'backup');
  assert.equal(quiet.importedFrom, 'backup');
  const addedMark = saved.trees[0].moments.filter((moment) => moment.id !== QUIET && moment.importedFrom === 'backup').map((moment) => moment.id);

  const row = await extrasRepo.get({ ...who, treeId: TREE });
  assert.equal(row.memoOpen, false);
  assert.equal(row.memoTake, false);
  const extrasDiffs = [];
  const sent = { ...extras };
  delete sent.memoOpen;
  delete sent.memoTake;
  const storedMoments = structuredClone(row.moments);
  assert.deepEqual(storedMoments[B].ticks, []);
  delete storedMoments[B].ticks;
  const born = Date.parse(CLOCK);
  for (const moment of Object.values(storedMoments)) {
    assert.equal(moment.put, born);
    delete moment.put;
  }
  diffValues('extras', {
    skin: row.skin, genre: row.genre, anniversaryDate: row.anniversaryDate, stayMomentKey: row.stayMomentKey,
    kind: row.kind, play: row.play, looks: row.looks, loose: row.loose, moments: storedMoments
  }, sent, extrasDiffs);

  const md = await readFile(new URL('../docs/record-spec-3113.md', import.meta.url), 'utf8');
  const rows = rowsOf(md);
  const fileText = JSON.stringify(file);
  const table = rows.map((item) => {
    const inRecord = item.places.includes('작업 기록') || item.places.includes('tree-extras');
    return {
      name: item.name,
      places: item.places,
      inFile: inRecord && item.name !== 'extras.memoOpen' && item.name !== 'extras.memoTake' ? fileText.includes(item.name.split('.').pop()) : false
    };
  });
  console.log('ROUND_TRIP_ROWS', rows.length);
  console.log('ROUND_TRIP_STATE_DIFFS', JSON.stringify(stateDiffs));
  console.log('ROUND_TRIP_EXTRAS_DIFFS', JSON.stringify(extrasDiffs));
  console.log('ROUND_TRIP_DIFFERENT', JSON.stringify({
    ids: '빈 회원이면 트리 번호와 순간 번호는 그대로',
    createdAt: '만든 시각은 그대로',
    importedFrom: addedMark,
    memoOpen: '파일에 넣지 않고 가져온 트리는 꺼짐',
    memoTake: '메모를 열지 않으므로 꺼짐',
    treeVisitSource: '파일에는 남고, 빈 회원의 첫 저장은 확인되지 않은 트리 방문 기록을 받지 않는다',
    emptyTicks: '메모만 있는 순간은 서버가 빈 ticks 를 붙인다',
    momentPut: '작업 기록의 createdAt',
    extrasUpdatedAt: row.updatedAt
  }));
  console.log('ROUND_TRIP_TABLE', JSON.stringify(table.filter((item) => !item.inFile).map((item) => item.name)));
  assert.deepEqual(stateDiffs, []);
  assert.deepEqual(extrasDiffs, []);
  assert.equal(saved.trees[0].createdAt, source.trees[0].createdAt);
  assert.ok(addedMark.includes(ROOT_ID));

  const secondAdopt = adoptBackupTrees(saved, file);
  assert.equal(secondAdopt.state.trees.length, saved.trees.length);
  assert.equal(secondAdopt.maps.every((item) => item.skipped), true);
  const second = await extrasService.import({ subjectId: who.subjectId, body: { trees: prepareExtrasImport(remapV5Bundle(readV5Bundle(file), secondAdopt.maps), saved).trees } });
  assert.deepEqual(second.imported, []);
  assert.deepEqual(second.skipped, [TREE]);
});

test('번호가 부딪히면 순간 번호와 looks, loose.from 을 같이 바꾼다', () => {
  const clock = CLOCK;
  const tree = (title) => validateState({
    version: 1,
    trees: [{
      id: 'treeSame01', subject: '나무', title, openView: 'tree', coverMomentId: '',
      createdAt: clock, updatedAt: clock,
      moments: [{ id: 'momentSame', parentId: null, links: [], title: '순간', note: title, emotion: '설렘', date: DAY, relation: '', url: '', createdAt: clock }]
    }]
  });
  const current = tree('있는 나무');
  const incoming = tree('다른 나무');
  const adopted = adoptBackupTrees(current, incoming);
  assert.equal(adopted.state.trees.length, 2);
  const map = adopted.maps[0];
  assert.notEqual(map.to, 'treeSame01');
  assert.notEqual(map.moments.momentSame, 'momentSame');
  const bundle = {
    treeSame01: {
      stayMomentKey: 'momentSame',
      looks: {
        shown: ['momentSame'], shownFrom: ['momentSame'], fold: { momentSame: 'o' },
        board: { spots: { momentSame: [1, 2, 3] }, pins: { momentSame: 1 }, kinds: { momentSame: 0 }, ties: [{ a: 'momentSame', b: 'momentSame', why: '까닭' }], cut: ['momentSame>momentSame'] }
      },
      loose: [{ memoKey: 'keepKey01', text: '메모', from: 'momentSame' }],
      moments: { momentSame: { memo: '비밀' } },
      memoOpen: true
    }
  };
  const remapped = remapV5Bundle(bundle, adopted.maps);
  const next = remapped[map.to];
  const id = map.moments.momentSame;
  assert.equal(next.stayMomentKey, id);
  assert.deepEqual(next.looks.shown, [id]);
  assert.deepEqual(next.looks.board.spots[id], [1, 2, 3]);
  assert.equal(next.looks.board.cut[0], `${id}>${id}`);
  assert.equal(next.looks.board.ties[0].a, id);
  assert.equal(next.loose[0].from, id);
  assert.equal(next.loose[0].memoKey, 'keepKey01');
  assert.equal(next.moments[id].memo, '비밀');
  assert.equal(next.memoOpen, undefined);
});

test('못 믿을 파일은 화면 상태와 서버를 깨지 않고, 같은 파일은 두 번 들어가지 않는다', async () => {
  const nasty = JSON.parse('{"version":1,"email":"a@b.c","token":"sek","subjectId":"mem","__proto__":{"polluted":true},"trees":[],"v5":{"__proto__":{"polluted":true}}}');
  assert.equal(Object.prototype.polluted, undefined);
  const doc = readBackupDocument(nasty);
  assert.equal(doc.email, undefined);
  assert.equal(doc.token, undefined);
  assert.equal(backupHasV5(nasty), true);
  assert.deepEqual(readV5Bundle(nasty), {});

  const html = '<img src=x onerror=alert(1)>';
  const state = validateState(buildState());
  const hostile = {
    [TREE]: {
      memoOpen: true,
      moments: { [ROOT_ID]: { memo: html }, notAMoment: { memo: 'x' }, __proto__: { memo: 'no' } },
      looks: { blob: 'x'.repeat(BACKUP_LIMITS.looksChars + 1) },
      email: 'hidden@example.com'
    },
    [OTHER]: { moments: [], skin: 'book' },
    missingTree: { skin: 'book' }
  };
  const ready = prepareExtrasImport(hostile, state);
  assert.equal(ready.trees[TREE], undefined);
  assert.ok(ready.invalid.includes(TREE));
  assert.ok(ready.invalid.includes(OTHER));
  assert.ok(ready.invalid.includes('missingTree'));
  assert.equal(Object.prototype.polluted, undefined);

  const kept = prepareExtrasImport({ [TREE]: { skin: 'book', moments: { [ROOT_ID]: { memo: html } }, loose: [{ memoKey: 'htmlMemo01', text: html, from: A }] } }, state);
  assert.equal(kept.trees[TREE].moments[ROOT_ID].memo, html);
  assert.equal(kept.trees[TREE].memoOpen, undefined);
  assert.equal(kept.trees[TREE].email, undefined);

  const repo = createMemoryWorkspaceRepo();
  const extrasRepo = createMemoryV5TreeExtrasRepo();
  const who = { productId: PRODUCT, subjectId: 'owner' };
  let sanctionReads = 0;
  const service = createWorkspaceService({ repo, productId: PRODUCT });
  const extrasService = createV5TreeExtrasService({
    repo: extrasRepo,
    workspaceRepo: repo,
    productId: PRODUCT,
    visibilityRepo: { async get() { return { visibility: 'public' }; } },
    communityRepo: { async currentSanction() { sanctionReads += 1; return { kind: 'restrict_write' }; } }
  });
  const adopted = adoptBackupTrees({ version: 1, trees: [], prefs: {} }, state);
  await service.write(who, { state: adopted.state, expectedRevision: 0, clientKey: 'hostile' });
  await assert.rejects(
    extrasService.import({ subjectId: who.subjectId, body: { trees: { [TREE]: { ...kept.trees[TREE], memoOpen: true } } } }),
    (error) => error.status === 403 && error.code === 'member_write_restricted'
  );
  assert.equal(sanctionReads, 1);
  const safe = await extrasService.import({ subjectId: who.subjectId, body: { trees: kept.trees } });
  assert.deepEqual(safe.imported, [TREE]);
  assert.equal(sanctionReads, 1);
  const row = await extrasRepo.get({ ...who, treeId: TREE });
  assert.equal(row.memoOpen, false);
  assert.equal(row.moments[ROOT_ID].memo, html);
  assert.equal(row.loose[0].text, html);
  const again = await extrasService.import({ subjectId: who.subjectId, body: { trees: kept.trees } });
  assert.deepEqual(again.imported, []);
  assert.deepEqual(again.skipped, [TREE]);
});

test('가져오기가 중간에 끊기면 들어간 개수를 알리고 나머지는 멈춘다', async () => {
  let calls = 0;
  const result = await importExtrasChunks([{ a: { skin: 'book' } }, { b: { skin: 'mind' } }], async () => {
    calls += 1;
    if (calls === 2) return { ok: false, status: 500, json: async () => ({}) };
    return { ok: true, json: async () => ({ imported: ['a'], skipped: [], ignored: [], invalid: [] }) };
  });
  assert.equal(result.stopped, true);
  assert.equal(result.imported, 1);
  assert.equal(result.done, 1);
  assert.equal(calls, 2);

  const loaded = await loadOwnExtras(['ok', 'miss', 'down'], async (id) => {
    if (id === 'ok') return { ok: true, json: async () => ({ owner: true, extras: { skin: 'book', moments: { m: { memo: '비밀' } } } }) };
    if (id === 'miss') return { ok: true, json: async () => ({ owner: true, extras: null }) };
    return { ok: false, status: 429, json: async () => ({}) };
  });
  assert.equal(loaded.failed, 1);
  assert.equal(loaded.byTree.ok.skin, 'book');
  assert.equal(loaded.byTree.miss, null);
  const file = buildBackupFile({ version: 1, trees: [{ id: 'ok' }, { id: 'miss' }] }, loaded.byTree);
  assert.equal(Object.keys(file.v5).join(','), 'ok');
});

test('트리 200개, 순간 5000개의 시간과 파일 크기', () => {
  const trees = [];
  const extras = {};
  for (let i = 0; i < 200; i += 1) {
    const id = `tree${String(i).padStart(3, '0')}`;
    const moments = [];
    for (let j = 0; j < 25; j += 1) {
      const mid = `m${String(i).padStart(3, '0')}${String(j).padStart(2, '0')}`;
      moments.push({
        id: mid, parentId: j === 0 ? null : moments[0].id, links: [],
        title: `순간${j}`, note: '한마디', emotion: '설렘', date: DAY,
        relation: j === 0 ? '' : '이어', url: '', createdAt: CLOCK
      });
    }
    trees.push({
      id, subject: '나무', title: `나무${i}`, openView: 'tree', coverMomentId: '',
      createdAt: CLOCK, updatedAt: CLOCK, moments
    });
    extras[id] = {
      skin: 'book', stayMomentKey: moments[0].id, kind: 'basic',
      looks: { shown: [moments[0].id], board: { spots: { [moments[0].id]: [1, 2, 3] } } },
      loose: [{ memoKey: `loose${String(i).padStart(3, '0')}`, text: '떼어 둔 속마음', from: moments[0].id }],
      moments: { [moments[0].id]: { memo: '비공개 메모', shape: '하트', start: 1, hit: 2, end: 3 } }
    };
  }
  const state = { version: 1, trees, prefs: {} };
  const started = performance.now();
  const file = buildBackupFile(state, extras);
  const json = JSON.stringify(file);
  const buildMs = performance.now() - started;
  const bytes = new TextEncoder().encode(json).length;
  const adoptStarted = performance.now();
  const adopted = adoptBackupTrees({ version: 1, trees: [], prefs: {} }, file);
  const adoptMs = performance.now() - adoptStarted;
  console.log('BACKUP_V5_BENCH', JSON.stringify({
    trees: 200, moments: 5000, buildMs: Number(buildMs.toFixed(1)), adoptMs: Number(adoptMs.toFixed(1)), bytes
  }));
  assert.equal(adopted.state.trees.length, 200);
  assert.equal(adopted.state.trees.reduce((sum, tree) => sum + tree.moments.length, 0), 5000);
  assert.equal(Object.keys(file.v5).length, 200);
  assert.ok(bytes > 100000);
  assert.ok(buildMs < 10000);
  assert.ok(adoptMs < 10000);
  const packed = chunkExtrasPayloads(file.v5);
  assert.ok(packed.chunks.length >= 1);
  assert.ok(packed.chunks.every((chunk) => Object.keys(chunk).length <= BACKUP_LIMITS.importTrees));
  assert.ok(packed.chunks.every((chunk) => new TextEncoder().encode(JSON.stringify({ trees: chunk })).length <= BACKUP_LIMITS.importBytes));
});

function rateLimitedReader({ limit = 120, retryAfter = '2' } = {}) {
  let used = 0;
  const calls = [];
  return {
    calls,
    reset() { used = 0; },
    async request(id) {
      calls.push(id);
      if (used >= limit) {
        return {
          ok: false,
          status: 429,
          headers: { get: (name) => (String(name).toLowerCase() === 'retry-after' ? retryAfter : null) },
          json: async () => ({ error: { code: 'rate_limited', retryAfterSeconds: Number(retryAfter) } })
        };
      }
      used += 1;
      return { ok: true, status: 200, json: async () => ({ owner: true, extras: { skin: 'book' } }) };
    }
  };
}

test('트리 250개는 429 가 말한 시간만큼 기다린 뒤 모두 담고, 그만두면 파일을 만들지 않는다', async () => {
  const ids = Array.from({ length: 250 }, (_, i) => `t${String(i).padStart(3, '0')}`);
  const state = { version: 1, trees: ids.map((id) => ({ id })) };
  const reader = rateLimitedReader();
  const waits = [];
  const progress = [];
  const loaded = await loadOwnExtras(ids, (id) => reader.request(id), {
    wait: async (ms) => { waits.push(ms); reader.reset(); return true; },
    onProgress: (item) => progress.push(item)
  });
  assert.deepEqual(waits, [2000, 2000]);
  assert.equal(loaded.failed, 0);
  assert.equal(loaded.stopped, false);
  assert.equal(Object.keys(loaded.byTree).length, 250);
  assert.ok(progress.some((item) => item.done === 120 && item.total === 250 && item.waiting === true));
  assert.equal(progress.at(-1).done, 250);
  assert.equal(progress.at(-1).total, 250);
  const file = backupFileFromRead(state, loaded);
  assert.equal(Object.keys(file.v5).length, 250);

  const stoppedReader = rateLimitedReader();
  let stop = false;
  const stopped = await loadOwnExtras(ids, (id) => stoppedReader.request(id), {
    signal: { get aborted() { return stop; } },
    wait: async () => { stop = true; return false; }
  });
  assert.equal(stopped.stopped, true);
  assert.equal(Object.keys(stopped.byTree).length, 120);
  assert.equal(stoppedReader.calls.length, 121);
  assert.equal(backupFileFromRead(state, stopped), null);

  const bodyOnly = {
    async request() {
      return { ok: false, status: 429, json: async () => ({ error: { retryAfterSeconds: 3 } }) };
    }
  };
  const bodyWaits = [];
  const one = await loadOwnExtras(['onlyTree1'], () => bodyOnly.request(), {
    wait: async (ms) => { bodyWaits.push(ms); return false; }
  });
  assert.deepEqual(bodyWaits, [3000]);
  assert.equal(one.stopped, true);

  const huge = rateLimitedReader({ retryAfter: '9999', limit: 0 });
  const hugeWaits = [];
  await loadOwnExtras(['onlyTree1'], (id) => huge.request(id), {
    wait: async (ms) => { hugeWaits.push(ms); return false; }
  });
  assert.deepEqual(hugeWaits, [120000]);
});

// #3063 달력의 날짜 메모지(looks.dayNotes): 내 기록 파일에는 담고, 비공개 메모 안내 대상이며, 가져오기 때 되살아난다.
test('#3063 날짜 메모지는 내보내기 파일에 담고 비공개 메모 경고 대상이며 가져오기 때 되살아난다', async () => {
  const state = validateState(buildState());
  const dayNotes = { '2026-12-05': [{ t: '날짜 메모지 비밀', c: 1 }] };
  const extras = { [TREE]: { ...buildExtras(), looks: { ...looksOf(), dayNotes } } };
  const file = buildBackupFile(state, extras);
  assert.deepEqual(file.v5[TREE].looks.dayNotes, dayNotes);
  assert.equal(fileContainsPrivateMemo(file), true);
  const onlyDay = buildBackupFile(state, { [TREE]: { looks: { dayNotes } } });
  assert.equal(fileContainsPrivateMemo(onlyDay), true, '날짜 메모지만 있어도 비공개 메모 안내 대상이다');
  const emptyDay = buildBackupFile(state, { [TREE]: { looks: { dayNotes: {} } } });
  assert.equal(fileContainsPrivateMemo(emptyDay), false, '빈 날짜 메모지는 비공개 메모가 아니다');

  const repo = createMemoryWorkspaceRepo();
  const extrasRepo = createMemoryV5TreeExtrasRepo();
  const who = { productId: PRODUCT, subjectId: 'owner' };
  const service = createWorkspaceService({ repo, productId: PRODUCT });
  const extrasService = createV5TreeExtrasService({ repo: extrasRepo, workspaceRepo: repo, productId: PRODUCT });
  const adopted = adoptBackupTrees({ version: 1, trees: [], prefs: {} }, file);
  await service.write(who, { state: adopted.state, expectedRevision: 0, clientKey: 'daynotes-roundtrip' });
  const ready = prepareExtrasImport(remapV5Bundle(readV5Bundle(file), adopted.maps), adopted.state);
  assert.deepEqual(ready.trees[TREE].looks.dayNotes, dayNotes, '가져올 묶음에 날짜 메모지가 남는다');
  const imported = await extrasService.import({ subjectId: who.subjectId, body: { trees: ready.trees } });
  assert.deepEqual(imported.imported, [TREE]);
  const row = await extrasRepo.get({ ...who, treeId: TREE });
  assert.deepEqual(row.looks.dayNotes, dayNotes, '가져오기 뒤 서버에 날짜 메모지가 되살아난다');
});
