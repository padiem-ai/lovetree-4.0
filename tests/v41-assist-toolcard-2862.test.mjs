// #2862: 실행 요청에 확인 카드가 뜨지 않던 문제.
// 1) 글 없이 tool_call만 온 완료는 '답을 받을 수 없어요'가 아니라 확인 카드로 이어 간다.
// 2) 답이 단추·도구를 말했는데 tool_call이 없으면 질문이 가리키는 쓰기 도구 하나를 확인 카드로 띄우고,
//    고를 수 없으면 단추가 없다고 알린다. 어느 길도 카드의 확인 단계를 건너뛰어 저장하지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = globalThis;

const { createAssistEngine } = await import('../public/v41/assist/assist-engine.mjs');
const { createAssistStore } = await import('../public/v41/assist/assist-store.mjs');
const { intentCall, claimsTool } = await import('../public/v41/assist/tool-policy.mjs');

const addCall = { name: 'add_moment', arguments: { target: 'current_tree' } };
const complete = extra => 'event: complete\ndata: ' + JSON.stringify({ status: 'ok', rank: 1, tools_supported: true,
  profile_version: 'lovetree.assist.v1', tool_call: null, ...extra }) + '\n\n';
const delta = text => 'event: delta\ndata: ' + JSON.stringify({ delta: text }) + '\n\n';

function setup(body, { selected = false, tools = true, ctxPatch = {} } = {}) {
  const ctx = { screenContextEnabled: true, toolExecutionEnabled: true, toolHost: { member: {} },
    subject: 'fixture', revision: 2, treeId: 'tree-A', treeTitle: '내 트리', owned: true, writable: true,
    readScreen: () => ({ screen: 'tree', cards: [{ type: 'moment', treeId: 'tree-A', momentId: 'one', title: '달빛', selected }] }),
    publicShares: async () => new Map(), confirmTools: async () => true, ...ctxPatch };
  const store = createAssistStore({ subject: ctx.subject });
  const sent = [];
  const fetchImpl = async (_, init) => {
    sent.push(JSON.parse(init.body));
    return new Response(body, { headers: tools ? { 'x-lt-assist-tools': '1' } : {} });
  };
  const engine = createAssistEngine({ getContext: () => ctx, store, t: id => id, fetchImpl });
  const texts = () => store.list().map(m => m.text);
  return { ctx, store, engine, sent, texts };
}

test('#2862 글 없이 tool_call만 온 완료: 오류 대신 질문·안내를 남기고 확인 카드 제안을 만든다', async () => {
  const f = setup(complete({ tool_call: addCall }));
  const result = await f.engine.ask('순간을 링크로 담아 주게 도와줘.');
  assert.equal(result.status, 'ok');
  assert.ok(f.sent[0].tool_names.includes('add_moment'));
  assert.deepEqual(f.texts(), ['순간을 링크로 담아 주게 도와줘.', 'assist.tool.offer']);
  const offer = f.engine.proposal();
  assert.equal(offer.tool.name, 'add_moment');
  assert.equal(offer.target.treeId, 'tree-A');
  assert.equal(offer.grade, 2, '미리보기·확인 두 단계를 거친다');
  assert.equal(offer.valid(), true);
  assert.doesNotMatch(JSON.stringify(f.store.list()), /add_moment|tree-A/, '도구 이름·내부 ID는 대화 기록에 남지 않는다');
});

test('#2862 tool_call만 왔는데 지금 화면에서 대상을 풀 수 없으면 카드 없이 다시 고르라는 안내 한 줄', async () => {
  const f = setup(complete({ tool_call: { name: 'edit_moment', arguments: { target: 'selected' } } }));
  assert.equal((await f.engine.ask('제목 바꿔 줘')).status, 'ok');
  assert.equal(f.engine.proposal(), null);
  assert.deepEqual(f.texts(), ['제목 바꿔 줘', 'assist.tool.stale']);
});

test('#2862 글도 tool_call도 없는 완료와 도구를 선언하지 않은 질문은 예전처럼 답을 받을 수 없음', async () => {
  for (const [body, opts] of [[complete({}), {}], [complete({ tool_call: addCall }), { tools: false }],
    [complete({ tool_call: addCall }), { ctxPatch: { toolExecutionEnabled: false } }]]) {
    const f = setup(body, opts);
    assert.equal((await f.engine.ask('순간을 링크로 담아 주게 도와줘.')).status, 'unavailable');
    assert.equal(f.engine.proposal(), null);
    assert.deepEqual(f.store.list(), []);
  }
});

test('#2862 답이 단추를 말했는데 tool_call이 없으면 질문이 가리키는 쓰기 도구로 확인 카드를 띄운다', async () => {
  for (const answer of ['…아래 버튼을 누르시면 링크로 순간을 담을 수 있는 판이 열립니다. 직접 확인 단추를 눌러 추가해 주세요.',
    '링크로 순간을 바로 담으실 수 있도록 순간 추가 도구를 열어드리겠습니다.']) {
    const f = setup(delta(answer) + complete({ rank: 3 }));
    assert.equal((await f.engine.ask('이 트리에 링크로 순간 하나 추가해 줘.')).status, 'ok');
    assert.deepEqual(f.texts(), ['이 트리에 링크로 순간 하나 추가해 줘.', answer], '답 아래에 바로 카드가 온다');
    const offer = f.engine.proposal();
    assert.equal(offer?.tool.name, 'add_moment');
    assert.equal(offer.grade, 2);
  }
});

test('#2862 선택한 순간이 하나면 그 순간 도구도 카드로, 고를 수 없으면 단추가 없다는 안내를 붙인다', async () => {
  const claim = delta('아래 버튼을 눌러 제목을 바꿔 보세요.') + complete({});
  const picked = setup(claim, { selected: true });
  await picked.engine.ask('이 순간 제목 바꿔 줘');
  assert.equal(picked.engine.proposal()?.target.momentId, 'one');

  for (const [question, opts] of [['이 순간 제목 바꿔 줘', {}], ['이걸 좀 정리해 줘', { selected: true }],
    ['제목 바꾸고 삭제는 하지 마', { selected: true }]]) {
    const f = setup(claim, opts);
    await f.engine.ask(question);
    assert.equal(f.engine.proposal(), null, question);
    assert.deepEqual(f.texts(), [question, '아래 버튼을 눌러 제목을 바꿔 보세요.', 'assist.tool.missing']);
  }
});

test('#2862 단추를 말하지 않는 보통 답에는 카드도 안내도 덧붙이지 않는다', async () => {
  const f = setup(delta('이 트리에는 순간이 9개 있어요.') + complete({}));
  await f.engine.ask('이 트리에 링크로 순간 하나 추가해 줘.');
  assert.equal(f.engine.proposal(), null);
  assert.deepEqual(f.texts(), ['이 트리에 링크로 순간 하나 추가해 줘.', '이 트리에는 순간이 9개 있어요.']);
});

test('#2871 영어 일반 답의 단추 설명은 단추 고지로 보지 않는다', async () => {
  const answer = 'This is the book view. Nothing gets saved unless you press a confirm button yourself.';
  const f = setup(delta(answer) + complete({}));
  assert.equal((await f.engine.ask('What can I do here?')).status, 'ok');
  assert.equal(f.engine.proposal(), null);
  assert.deepEqual(f.texts(), ['What can I do here?', answer], '일반 문장 뒤에 없는 단추 안내가 붙지 않는다');
});

test('#2872 실행 요청에 모델이 물음말로 답해도 질문 낱말의 도구로 확인 카드를 띄운다', async () => {
  for (const [question, answer] of [
    ['순간을 링크로 담아 주게 도와줘.', '링크로 순간을 담으시려면 링크로 순간 담기 기능을 사용하시면 됩니다. 주소를 입력하여 간편하게 순간을 추가할 수 있습니다. 아래에서 바로 해당 기능을 열어 드릴까요?'],
    ['순간을 링크로 담아 주게 도와줘.', '링크로 순간을 담으시려면 주소를 알려 주실래요?'],
    ['Add this link as a moment', 'Would you like me to open the link-to-moment feature?']
  ]) {
    const f = setup(delta(answer) + complete({ rank: 3 }));
    assert.equal((await f.engine.ask(question)).status, 'ok');
    const offer = f.engine.proposal();
    assert.equal(offer?.tool.name, 'add_moment', question + ' / ' + answer);
    assert.equal(offer?.grade, 2);
    assert.deepEqual(f.texts(), [question, answer], '없는 단추 안내 없이 답 아래에 카드가 붙는다');
  }
});

test('#2862 질문 낱말로 고르기: 선언한 쓰기 도구 하나에만 맞을 때만, 거절 말이 있으면 고르지 않는다', () => {
  const all = ['add_moment', 'edit_moment', 'trash_moment', 'create_path', 'move_moment', 'link_moments'].map(name => ({ name }));
  const pick = text => intentCall(all, text)?.name ?? null;
  assert.equal(pick('순간을 링크로 담아 주게 도와줘.'), 'add_moment');
  assert.equal(pick('Add this link as a moment'), 'add_moment');
  assert.equal(pick('이 순간 제목 바꿔 줘'), 'edit_moment');
  assert.equal(pick('이 순간 지워 줘'), 'trash_moment');
  assert.equal(pick('길 하나 만들어 줘'), 'create_path');
  assert.equal(pick('다른 트리로 옮겨 줘'), 'move_moment');
  assert.equal(pick('관련 순간 이어 줘'), 'link_moments');
  assert.equal(pick('제목 바꾸고 삭제해 줘'), null, '두 도구에 맞으면 고르지 않는다');
  assert.equal(pick('삭제하지 마'), null);
  assert.equal(pick("don't delete it"), null);
  assert.equal(pick('안녕'), null);
  assert.equal(intentCall([{ name: 'edit_moment' }], '순간을 링크로 담아 줘'), null, '선언하지 않은 도구는 고르지 않는다');
  assert.deepEqual(intentCall(all, '이 순간 지워 줘').arguments, { target: 'selected' });
});

test('#2932 첫 화면 추천 질문: 모델이 도구만 고르고 글을 비우면 근거로 추천 글을 채우고 옛 확인 카드 대신 단추를 남긴다', async () => {
  const signals = { artists: ['아일릿'], tags: ['가수:아일릿', '노래:Magnetic'], recent: [{ emotion: '설렘', tags: ['가수:아일릿'], date: '2026-01-01' }] };
  const homeShot = { screen: 'home', cards: [
    { type: 'entry', code: 'trees', title: '서재' },
    { type: 'tree', treeId: 't1', title: '아일릿', count: 13, signals }
  ] };
  const home = {
    current: 'home.html', treeId: '', treeTitle: '', owned: true, writable: true,
    myTrees: [{ id: 't1', title: '아일릿', count: 13, signals }],
    readScreen: () => homeShot,
    publicShares: async () => new Map([['t1', 'public-test-000000000001']])
  };
  const f = setup(complete({ tool_call: { name: 'open_write', arguments: {} } }), { ctxPatch: home });
  assert.equal((await f.engine.ask('오늘 뭐 담으면 좋을까?')).status, 'ok');
  assert.ok(f.sent[0].tool_names.includes('open_write'));
  const replies = f.store.list().filter((message) => message.role === 'assistant' && message.kind === 'text');
  assert.equal(replies.length, 1);
  assert.equal(replies[0].recommendation, true, '화면이 순간 추가 단추를 붙일 수 있게 표시한다');
  assert.match(replies[0].text, /아일릿/, '내 가수 근거를 글로 채운다: ' + replies[0].text);
  assert.match(replies[0].text, /Magnetic/, '내 태그 근거를 글로 채운다: ' + replies[0].text);
  assert.equal(f.engine.proposal(), null, '옛 열기 확인 카드 대신 직접 단추');
  assert.ok(!f.texts().includes('assist.tool.offer'), '빈 카드 안내만 남기지 않는다');

  const mixed = setup(delta('아일릿의 다른 무대를 담아 보세요.') + complete({ tool_call: { name: 'open_write', arguments: {} } }), { ctxPatch: home });
  assert.equal((await mixed.engine.ask('오늘 뭐 담으면 좋을까?')).status, 'ok');
  assert.ok(mixed.texts().includes('아일릿의 다른 무대를 담아 보세요.'), '모델 추천 글이 있으면 그 글을 먼저 쓴다');
  assert.equal(mixed.store.list().find((message) => message.role === 'assistant' && message.kind === 'text').recommendation, true);
  assert.equal(mixed.engine.proposal(), null, '추천 질문에는 열기 확인 카드를 겹치지 않는다');

  const en = setup(complete({ tool_call: { name: 'open_write', arguments: {} } }), { ctxPatch: { ...home, locale: 'en' } });
  assert.equal((await en.engine.ask('What should I add today?')).status, 'ok');
  const enReply = en.store.list().find((message) => message.role === 'assistant' && message.kind === 'text');
  assert.match(enReply.text, /Try adding another stage by 아일릿/, '영어 추천 글: ' + enReply.text);
  assert.match(enReply.text, /Magnetic/);
});

test('#2961 새 트리 의도: create_tree 도구가 있으면 모델이 화면에 없다고 답해도 이름·공개 여부 확인 카드를 제안한다', async () => {
  const f = setup(delta('지금 화면에 트리 만들기 관련 내용은 보이지 않아서 안내해 드릴 수 없어요.') + complete({}));
  assert.equal((await f.engine.ask('트리 만들고 싶어')).status, 'ok');
  assert.ok(f.sent[0].tool_names.includes('create_tree'), 'create_tree 도구가 선언된다');
  const offer = f.engine.proposal();
  assert.equal(offer?.tool.name, 'create_tree');
  assert.deepEqual(offer.target, {}, '대상이 없는 새 트리 도구');
  assert.equal(offer.grade, 2, '미리보기·확인 두 단계');
  assert.equal(offer.valid(), true);
  assert.ok(!f.texts().includes('assist.tool.missing'), '단추가 없다는 안내로 끝나지 않는다');
  for (const text of ['트리 만들고 싶어', '새 트리', 'new tree', 'I want to create a tree']) {
    assert.deepEqual(intentCall(f.sent[0].tool_names.map(name => ({ name })), text), { name: 'create_tree', arguments: {} }, text);
  }
  assert.equal(intentCall([{ name: 'create_tree' }], '트리 정리해 줘'), null, '만들기와 무관한 말은 새 트리로 고르지 않는다');
});

test('#2961 빈 새 트리: 기존 도메인 검증(순간 0개 트리)을 통과해 기존 workspace 저장 API로 저장할 수 있다', async () => {
  const { createTree, validateState } = await import('../public/v41/domain.mjs');
  const tree = createTree({ subject: '겨울 트리', empty: true }, '2026-12-19T00:00:00.000Z');
  assert.equal(tree.title, '겨울 트리');
  assert.deepEqual(tree.moments, [], '이름·공개 여부만으로 만든 빈 트리');
  const state = validateState({ version: 1, trees: [tree], prefs: {} });
  assert.equal(state.trees[0].title, '겨울 트리');
  assert.deepEqual(state.trees[0].moments, []);
  assert.throws(() => createTree({ subject: '', empty: true }), '이름은 필수');
});

test('#2961 새 트리 의도: 트리가 하나도 없는 첫 화면(공유 목록 없음)에서도 create_tree 확인 카드를 제안한다', async () => {
  const home = {
    current: 'home.html', screenContextEnabled: true, toolExecutionEnabled: true, toolHost: { member: {} },
    subject: 'fixture', revision: 2, treeId: '', treeTitle: '', owned: true, writable: true,
    myTrees: [], readScreen: () => ({ screen: 'home', cards: [{ type: 'entry', code: 'new', title: '첫 트리 만들기' }] })
  };
  const store = createAssistStore({ subject: home.subject });
  const sent = [];
  const fetchImpl = async (_, init) => {
    sent.push(JSON.parse(init.body));
    return new Response(delta('새 트리를 만들어 드릴게요.') + complete({}), { headers: { 'x-lt-assist-tools': '1' } });
  };
  const engine = createAssistEngine({ getContext: () => home, store, t: id => id, fetchImpl });
  assert.equal((await engine.ask('트리 만들고 싶어')).status, 'ok');
  assert.ok(sent[0].tool_names.includes('create_tree'));
  const offer = engine.proposal();
  assert.equal(offer?.tool.name, 'create_tree');
  assert.equal(offer.valid(), true);
});

test('#2862·#2871 단추 말하기 판정: 화면에 단추·열린 도구가 있다고 말할 때만 참', () => {
  for (const text of ['아래 버튼을 누르시면 열립니다.', '순간 추가 도구를 열어드리겠습니다.', '버튼을 눌러 주세요', '직접 확인 단추를 눌러 추가해 주세요.', '아래에서 바로 해당 기능을 열어 드릴까요?', 'Tap the button below to add it.', 'I opened the tool for you.']) {
    assert.equal(claimsTool(text), true, text);
  }
  for (const text of ['이 트리는 순간 9개가 있어요.', '링크를 붙여 넣으면 순간이 됩니다.', '사람이 확인 단추를 누를 때만 반영돼요.', '확인 버튼을 누르면 저장됩니다.', 'Nothing gets saved unless you press a confirm button yourself.', 'This tree has nine moments.', '', null]) {
    assert.equal(claimsTool(text), false, String(text));
  }
});
