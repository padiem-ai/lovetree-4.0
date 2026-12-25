// #1073 B-21 → #1924(2): 검증 규칙은 이제 한 벌(public/v41/domain.mjs)이고 src/domain.js는 그 이름을 잇는 다리다.
// 예전에는 서버 사본(src/domain.js)과 화면 사본(public/v41/domain.mjs)이
// 따로 고쳐진다(한 벌로 합치는 일은 별도 이슈). 기능별 대조 시험은 각자 있지만, 전체 출력이
// 같은 답을 내는지 보는 대조는 없었다. 필드가 다 들어간 고정 문서 하나를 두 validateState에
// 넣어 결과가 정확히 같은지 본다. 한쪽 허용 목록에만 필드를 더해 출력에 한 필드라도 차이가
// 나면 이 시험이 실패한다 — 아직 어느 쪽 허용 목록에도 없는 이름의 필드도 문서에 심어 두어,
// 한쪽만 허용 목록에 넣는 순간 걸리게 한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as server from '../src/domain.js';
import * as screen from '../public/v41/domain.mjs';

// #1924(2): 두 이름은 같은 파일 한 벌을 가리킨다. 어느 쪽이든 같은 함수 객체여야 한다.
test('src/domain.js는 정본 public/v41/domain.mjs를 그대로 이어 준다', () => {
  assert.equal(server.validateState, screen.validateState);
  assert.equal(server.createTree, screen.createTree);
  assert.equal(server.normalizePrefs, screen.normalizePrefs);
  assert.equal(server.moveMoment, screen.moveMoment);
  assert.equal(server.suggestMomentTitle, screen.suggestMomentTitle);
});

// 어느 허용 목록에도 없는 순간 필드 — 지금은 두 벌 모두 지운다. prefs의 junkPref는 보존한다.
const UNKNOWN_FIELDS = {z: 1.5, w: '남는가', legacyNote: '옛 문서 흔적'};

const FIXED_STATE = {
  version: 1,
  prefs: {
    titleDisplay: 'mine',
    displayName: '  유리   바다  ',
    accentColor: 'teal',
    dateStyle: 'long',
    startPlace: 'home',
    shareView: 'network',
    shareDiscover: true,
    treeChipOrder: ['t1', 't1', 'all', '', 't2', 'x'.repeat(100)],
    homeMoment: {mode: 'pin', treeId: 't1', momentId: 'm1'},
    junkPref: '어느 허용 목록에도 없는 값',
  },
  trees: [
    {
      id: 't1',
      subject: '유리 바다',
      title: '유리 바다, 나의 순간들',
      coverMomentId: 'm1',
      coverDesign: 'texture-3',
      coverMode: 'photo',
      inbox: true,
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-02T00:00:00.000Z',
      moments: [
        {
          id: 'm1', parentId: null, links: ['m2', 'm3'], createdAt: '2026-11-01T00:00:00.000Z',
          title: '첫 순간', note: '  마음   한마디  ', emotion: '설렘', date: '2026-11-01',
          relation: '시작',
          url: 'https://www.youtube.com/watch?v=abc123',
          startSeconds: 5, endSeconds: 30,
          mediaMetadata: {title: '영상 제목', channel: '채널', thumbnail: 'https://i.ytimg.com/vi/abc123/mqdefault.jpg', vertical: true, width: 1080, height: 1920, junkMeta: 1},
          x: 120.4, y: -80.6, rot: 45,
          pinStyle: 'pin-a', cardStyle: 'card-b', color: 'blue',
          keywords: ['가수:이름', '무대:쇼', 'k'.repeat(24), 'k'.repeat(25)],
          ...UNKNOWN_FIELDS,
        },
        {
          id: 'm2', parentId: 'm1', links: [], createdAt: '2026-11-01T01:00:00.000Z',
          title: '이어진 순간', note: '', emotion: '노래하는 기쁨', date: '2026-11-02',
          relation: '이어서',
          url: 'https://example.com/photo.jpg',
        },
        {
          id: 'm3', parentId: 'm1', links: ['m1'], createdAt: '2026-11-01T02:00:00.000Z',
          title: '최소 순간', date: '2026-11-03',
        },
      ],
    },
    {
      id: 't2',
      subject: '두 번째 책',
      title: '두 번째 책, 나의 순간들',
      coverMomentId: '',
      coverDesign: 'texture-거짓',
      coverMode: '아무값',
      inbox: true,
      createdAt: '2026-11-03T00:00:00.000Z',
      updatedAt: '2026-11-03T00:00:00.000Z',
      moments: [
        {id: 'n1', parentId: null, links: [], createdAt: '2026-11-03T00:00:00.000Z', title: '혼자 남는 순간', date: '2026-11-04'},
      ],
    },
  ],
};

test('두 벌의 validateState가 필드가 다 들어간 고정 문서에서 같은 출력을 내려준다', () => {
  const fromServerCopy = server.validateState(structuredClone(FIXED_STATE));
  const fromScreenCopy = screen.validateState(structuredClone(FIXED_STATE));
  assert.deepEqual(fromScreenCopy, fromServerCopy);
});

test('모르는 순간 필드는 지우고 모르는 설정은 보존한다', () => {
  const cleaned = screen.validateState(structuredClone(FIXED_STATE));
  const moment = cleaned.trees[0].moments.find(m => m.id === 'm1');
  assert.equal(Object.keys(moment).some(key => Object.prototype.hasOwnProperty.call(UNKNOWN_FIELDS, key)), false, '모르는 순간 필드는 출력에 남지 않는다');
  assert.equal(cleaned.prefs.junkPref, FIXED_STATE.prefs.junkPref, '모르는 설정 값은 다른 버전이 쓸 수 있게 보존한다');
  assert.equal(moment.keywords.includes('k'.repeat(25)), false, '길이 한도를 넘은 태그는 지운다');
  assert.deepEqual(moment.keywords, ['가수:이름', '무대:쇼', 'k'.repeat(24)]);
});

for (const [name, domain] of [['서버', server], ['브라우저', screen]]) {
  test('#1718 ' + name + ': 첫 화면 카드·보드 판은 미지원 설정 상한에 걸리지 않는다', () => {
    const unknown = Object.fromEntries(Array.from({length: domain.MAX_UNKNOWN_PREFS + 5}, (_, index) => [`future-${index}`, index]));
    const prefs = domain.normalizePrefs({ ...unknown, homeCards: 'mine', boardTheme: 'night' });
    assert.equal(prefs.homeCards, 'mine');
    assert.equal(prefs.boardTheme, 'night');
    assert.equal(Object.keys(prefs).filter(key => key.startsWith('future-')).length, domain.MAX_UNKNOWN_PREFS);
  });

  test('#2440 ' + name + ': 나라는 ISO 두 자리 소문자만 받고 미설정이면 기본값을 만들지 않는다', () => {
    assert.equal(domain.normalizeCountry('kr'), 'kr');
    assert.equal(domain.normalizeCountry('us'), 'us');
    for (const invalid of ['', 'KR', 'k', 'kor', 'k1', '1k', null, undefined, 7, {}, []]) {
      assert.equal(domain.normalizeCountry(invalid), '', String(invalid));
    }
    // 설정에 고르기 전에는 country 키 자체가 없다(기본값 없음).
    assert.equal(Object.hasOwn(domain.normalizePrefs({}), 'country'), false);
    assert.equal(domain.normalizePrefs({ country: 'jp' }).country, 'jp');
    assert.equal(domain.normalizePrefs({ country: '일본' }).country, '');
    assert.equal(domain.normalizePrefs({ country: 'JP' }).country, '');
    // 되돌림 검사: 검증이 새 값으로 바뀌면 위 단정이 실패해야 한다.
    assert.equal(domain.normalizePrefs({ country: 'th' }).country, 'th');
  });

  test('#1718 ' + name + ': 첫 화면 카드·보드 판의 허용 값과 기본값을 같은 규칙으로 검사한다', () => {
    assert.deepEqual(domain.HOME_CARD_MODES, ['example', 'popular', 'mine', 'mix']);
    assert.deepEqual(domain.BOARD_THEMES, ['auto', 'night', 'paper']);
    for (const homeCards of domain.HOME_CARD_MODES) {
      for (const boardTheme of domain.BOARD_THEMES) {
        const prefs = domain.normalizePrefs({ homeCards, boardTheme });
        assert.equal(prefs.homeCards, homeCards);
        assert.equal(prefs.boardTheme, boardTheme);
      }
    }
    for (const invalid of ['invalid', '', null, false, 7, {}, []]) {
      const prefs = domain.normalizePrefs({ homeCards: invalid, boardTheme: invalid });
      assert.equal(prefs.homeCards, 'mix');
      assert.equal(prefs.boardTheme, 'auto');
    }
  });

  test('#1718 ' + name + ': 모르는 설정으로 저장된 계정 값은 읽을 때 정식 키로 이전되고 중복되지 않는다', () => {
    const unknown = Object.fromEntries(Array.from({length: domain.MAX_UNKNOWN_PREFS + 5}, (_, index) => [`future-${index}`, index]));
    const legacy = { version: 1, trees: [], prefs: { ...unknown, homeCards: 'popular', boardTheme: 'paper' } };
    const read = domain.validateState(legacy);
    assert.equal(read.prefs.homeCards, 'popular');
    assert.equal(read.prefs.boardTheme, 'paper');
    assert.equal(Object.keys(read.prefs).filter(key => key.startsWith('future-')).length, domain.MAX_UNKNOWN_PREFS);
    assert.equal(Object.keys(read.prefs).filter(key => key === 'homeCards').length, 1);
    assert.equal(Object.keys(read.prefs).filter(key => key === 'boardTheme').length, 1);
    assert.deepEqual(domain.normalizePrefs(read.prefs), read.prefs);
    assert.equal(legacy.prefs.homeCards, 'popular');
    assert.equal(legacy.prefs.boardTheme, 'paper');
  });

  test('#1718 ' + name + ': 아직 저장하지 않은 두 설정은 #1696 기기값 이전을 위해 없어진 채로 읽는다', () => {
    const prefs = domain.normalizePrefs({ dateStyle: 'long' });
    assert.equal(Object.hasOwn(prefs, 'homeCards'), false);
    assert.equal(Object.hasOwn(prefs, 'boardTheme'), false);
  });

  test(name + '에서 모르는 설정은 개수·바이트·키 길이 상한 안에서만 보존한다', () => {
    const many = Object.fromEntries(Array.from({length: domain.MAX_UNKNOWN_PREFS + 5}, (_, index) => [`future-${index}`, index]));
    const longKey = 'x'.repeat(81);
    const prefs = domain.normalizePrefs({ small: '남김', huge: '가'.repeat(6000), [longKey]: '버림', ...many });
    const kept = Object.keys(prefs).filter(key => key === 'small' || key.startsWith('future-'));
    assert.equal(prefs.small, '남김');
    assert.equal(prefs.huge, undefined);
    assert.equal(prefs[longKey], undefined);
    assert.equal(kept.length, domain.MAX_UNKNOWN_PREFS);
    const unknown = Object.fromEntries(kept.map(key => [key, prefs[key]]));
    assert.ok(new TextEncoder().encode(JSON.stringify(unknown)).byteLength <= domain.MAX_UNKNOWN_PREF_BYTES);
  });
}

for (const [name, domain] of [['서버', server], ['브라우저', screen]]) {
  test(name + '에서 옛 트리와 잘못된 열 화면은 트리 보기로 읽는다', () => {
    const state = structuredClone(FIXED_STATE);
    assert.equal(domain.validateState(state).trees[0].openView, 'tree');
    for (const invalid of [null, 'shelf', 'map', ['book'], 3]) {
      state.trees[0].openView = invalid;
      assert.equal(domain.validateState(state).trees[0].openView, 'tree');
    }
  });

  test(name + '에서 열 화면만 바꾸거나 이름만 고쳐도 트리 설정이 유지된다', () => {
    const fields = { subject: '봄날', title: '첫 순간', note: '첫 마음' };
    const tree = domain.createTree(fields);
    assert.equal(tree.openView, 'tree');
    const edit = { title: tree.title, subject: tree.subject };
    for (const openView of ['tree', 'board', 'book', 'network']) {
      assert.equal(domain.createTree({ ...fields, openView }).openView, openView);
      const changed = domain.editTree(tree, { ...edit, openView });
      assert.equal(changed.openView, openView);
      assert.equal(domain.editTree(changed, edit), changed);
      assert.equal(domain.editTree(changed, { ...edit, title: '새 이름' }).openView, openView);
      assert.equal(domain.editTree(changed, { ...edit, openView: '알 수 없음' }).openView, 'tree');
    }
  });

  test(name + '에서 순간 0개 트리에 첫 순간을 추가하면 시작 순간으로 저장된다', () => {
    const tree = domain.createTree({ subject: '봄날', title: '빈 트리', note: '첫 마음', emotion: '설렘', date: '2026-11-01', url: '' }, '2026-11-01T00:00:00.000Z');
    const empty = { ...tree, moments: [] };
    const grown = domain.addMoment(empty, { title: '첫 순간', note: '첫 마음', emotion: '설렘', date: '2026-11-01', url: '' }, '');
    assert.equal(grown.moments.length, 1);
    assert.equal(grown.moments[0].parentId, null);
    assert.equal(domain.validateState({ version: 1, trees: [grown], prefs: {} }).trees[0].moments[0].parentId, null);
    const quick = domain.quickAdd({ version: 1, trees: [empty], prefs: {} }, { treeId: empty.id, url: 'https://example.com/first' }, '2026-11-01T00:00:00.000Z');
    assert.equal(quick.state.trees[0].moments.length, 1);
    assert.equal(quick.state.trees[0].moments[0].parentId, null);
  });

  test(name + '에서 백업을 기존 목록에 합치면 새 식별자에도 열 화면이 보존된다', () => {
    const currentTree = { ...FIXED_STATE.trees[0], openView: 'network' };
    const current = { version: 1, trees: [currentTree] };
    const imported = domain.importTrees(current, {
      version: 1, trees: [{ ...currentTree, openView: 'board' }, FIXED_STATE.trees[1]]
    });
    assert.deepEqual(imported.trees.map(tree => tree.openView), ['network', 'board', 'tree']);
    assert.notEqual(imported.trees[1].id, currentTree.id);
    assert.deepEqual(current.trees, [currentTree]);
  });
}


for (const [name,domain] of [['서버',server],['화면',screen]]) {
  test('#1649 보강 보안 '+name+': 예약된 키와 중첩 오염 키를 지우고 실제 JSON 크기를 지킨다', () => {
    const raw=JSON.parse('{"__proto__":{"polluted":"yes"},"constructor":{"prototype":{"polluted":"yes"}},"prototype":"danger","nested":{"__proto__":{"polluted":"yes"},"good":1}}');
    const clean=domain.normalizePrefs(raw);
    for(const key of ['__proto__','constructor','prototype']) assert.equal(Object.hasOwn(clean,key),false,key+' 제외');
    assert.equal(Object.hasOwn(clean.nested,'__proto__'),false,'중첩 위험 키 제외');
    assert.equal(clean.nested.good,1);
    assert.equal(({}).polluted,undefined,'원형 무오염');
    const many=Object.fromEntries(Array.from({length:32},(_,i)=>['z'+String(i).padStart(2,'0'),'a'.repeat(505)]));
    const saved=domain.normalizePrefs(many);
    const unknown=Object.fromEntries(Object.entries(saved).filter(([key])=>/^z\d\d$/.test(key)));
    assert.ok(new TextEncoder().encode(JSON.stringify(unknown)).byteLength<=16*1024);
    assert.ok(Object.keys(unknown).length<32);
  });
}


test('#1428: 길 생성·정렬·삭제·저장 검증은 두 도메인 사본이 같은 결과다', () => {
  const raw = structuredClone(FIXED_STATE);
  const baseA = server.validateState(raw).trees[0];
  const baseB = screen.validateState(structuredClone(FIXED_STATE)).trees[0];
  const input = {title:'기억 길', reflection:'여러 갈래의 마음', momentIds:['m3','m1','m2'], public:true};
  const clock = '2026-12-01T00:00:00.000Z';
  const a = server.createPath(baseA,input,clock,()=> 'path-one');
  const b = screen.createPath(baseB,input,clock,()=> 'path-one');
  assert.deepEqual(b,a);
  const a2=server.reorderPath(a,'path-one',['m2','m3','m1'],clock);
  const b2=screen.reorderPath(b,'path-one',['m2','m3','m1'],clock);
  assert.deepEqual(b2,a2);
  const a3=server.removeMoment(a2,'m2',clock);
  const b3=screen.removeMoment(b2,'m2',clock);
  assert.deepEqual(b3,a3);
  const a4=server.removePathMoment(a3,'path-one','m3',clock);
  const b4=screen.removePathMoment(b3,'path-one','m3',clock);
  assert.deepEqual(b4,a4);
  assert.deepEqual(screen.validateState({version:1,trees:[b4]}),server.validateState({version:1,trees:[a4]}));
  assert.deepEqual(server.normalizePaths([{...a4.paths[0],momentIds:[]}],a4.moments),
                   screen.normalizePaths([{...b4.paths[0],momentIds:[]}],b4.moments));
});

// ---- #1871: 부모를 따라 올라가는 고리 검사를 순간마다 한 번만 지나게 바꿨다. 판정·문구는 예전과 같아야 한다.
const CYCLE_CLOCK = '2026-11-01T00:00:00.000Z';
const cycleTree = moments => ({ version: 1, trees: [{ id: 't', subject: '별', title: '별, 나의 순간들', createdAt: CYCLE_CLOCK, updatedAt: CYCLE_CLOCK, moments }] });
const plainMoment = (id, parentId) => ({ id, parentId, links: [], createdAt: CYCLE_CLOCK, title: '순간', date: '2026-11-01' });

test('#1871 고리 검사: 고리·없는 부모·정상 모양에서 예전 검사와 같은 판정·같은 문구를 낸다(두 벌 모두)', () => {
  // 예전 검사: 순간마다 뿌리까지 다시 오른다.
  const legacy = moments => {
    const byId = new Map(moments.map(moment => [moment.id, moment]));
    for (const moment of moments) {
      let current = moment;
      const seen = new Set();
      while (current.parentId !== null) {
        if (seen.has(current.id)) return '순간 연결이 원을 이루고 있어요.';
        seen.add(current.id);
        current = byId.get(current.parentId);
        if (!current) return '연결된 순간이 파일에 없어요.';
      }
    }
    return null;
  };
  let seedValue = 20261202;
  const random = () => (seedValue = (seedValue * 1103515245 + 12345) % 2147483648) / 2147483648;
  const seenOutcomes = new Set();
  for (let round = 0; round < 600; round += 1) {
    const count = 2 + Math.floor(random() * 9);
    const ids = Array.from({ length: count }, (_, i) => 'm' + i);
    // 시작 순간은 하나. 나머지의 부모는 아무 순간(자기 자신·뒤 순간 포함)이거나 없는 id다.
    const moments = ids.map((id, i) => plainMoment(id, i === 0 ? null : random() < 0.08 ? 'ghost' : ids[Math.floor(random() * count)]));
    const expected = legacy(moments);
    seenOutcomes.add(expected);
    for (const [name, domain] of [['서버', server], ['화면', screen]]) {
      let message = null;
      try { domain.validateState(cycleTree(moments)); } catch (error) { message = error.message; }
      assert.equal(message, expected, name + ' ' + JSON.stringify(moments.map(moment => moment.parentId)));
    }
  }
  assert.equal(seenOutcomes.size, 3, '정상·고리·없는 부모가 모두 나왔다');
});

test('#1871 고리 검사: 한 줄로 길게 이어진 트리도 순간 수에 비례하는 시간에 검증한다(두 벌 모두)', t => {
  const chain = count => cycleTree(Array.from({ length: count }, (_, i) => plainMoment('m' + i, i ? 'm' + (i - 1) : null)));
  const smallTree = chain(750);
  const largeTree = chain(3000);
  // 리눅스에서는 실행기에서 차례를 기다린 시간을 빼고 검증에 쓴 CPU 시간을 잰다.
  // 윈도우의 짧은 검증에서는 CPU 시간이 0으로 나올 수 있어 경과 시간을 쓴다.
  const nowUs = process.platform === 'linux'
    ? () => {
        const { user, system } = process.cpuUsage();
        return user + system;
      }
    : () => performance.now() * 1000;

  for (const [name, domain] of [['서버', server], ['화면', screen]]) {
    const measure = tree => {
      const started = nowUs();
      domain.validateState(tree);
      return nowUs() - started;
    };
    // 충분히 예열한 뒤 잰다. 한 번씩만 돌리고 재면 처음 몇 번의 측정에 실행기의 준비(코드 최적화) 비용이 섞인다 —
    // 같은 함수를 두 번 재는데 CI 에서 먼저 잰 쪽만 비율이 5.6배(가끔 8~10배)로 흔들렸고 나중 쪽은 늘 4.2배 안팎이었다.
    for (let warm = 0; warm < 12; warm += 1) {
      domain.validateState(smallTree);
      domain.validateState(largeTree);
    }

    // 같은 차례에 잰 두 크기의 비율을 구하고, 먼저 재는 크기를 번갈아 바꾼다.
    const pairs = [];
    for (let round = 0; round < 7; round += 1) {
      let small, large;
      if (round % 2 === 0) {
        small = measure(smallTree);
        large = measure(largeTree);
      } else {
        large = measure(largeTree);
        small = measure(smallTree);
      }
      pairs.push({ small, large, ratio: large / small });
    }
    pairs.sort((a, b) => a.ratio - b.ratio);
    const { small, large, ratio } = pairs[Math.floor(pairs.length / 2)];
    const result = name + ': 순간 750개 ' + Math.round(small) + 'us, 3000개 ' + Math.round(large) + 'us, 비율 ' + ratio.toFixed(2) + '배';
    t.diagnostic('#1871 시간 ' + result);
    // 순간 4배 → 비례하면 4배 안팎, 순간마다 뿌리까지 다시 오르면 16배 안팎이다.
    assert.ok(ratio < 10, result);
  }
});
