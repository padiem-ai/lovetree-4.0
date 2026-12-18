// #2351 3단계: 운영센터 '제재' 탭의 순수 조각(src/admin-sanctions.js) — admin-view.test.mjs가 1,000줄을 넘어 주제별로 나눈다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHash, viewHash, viewToTab, MENU_TABS } from '../src/admin-view.js';

// 목록 모양·카드 글자·걸기 칸(사전 문구, 이스케이프).
import { sanctionsPageModel, sanctionsPageHtml, sanctionHistoryLine, memberSanctionBarHtml } from '../src/admin-sanctions.js';
import { setLang as setAdminLang } from '../public/v41/i18n/index.mjs';

test('#2351 제재 탭: 지금 걸린 제재·이의 신청(기다림 먼저)·걸기 칸을 그린다', () => {
  setAdminLang('ko');
  assert.deepEqual(parseHash('#sanctions'), {view: 'sanctions', id: null, status: '', kind: ''});
  assert.equal(viewHash('sanctions'), '#sanctions');
  assert.equal(viewToTab('sanctions'), 'sanctions');
  const model = sanctionsPageModel({ok: true, payload: {sanctions: {
    current: [
      {id: 4, subjectId: 'sub_a1', handle: 'yunseul', kind: 'restrict_write', reason: '스팸 댓글 <b>', endsAt: '2026-12-17T09:00:00.000Z', createdAt: '2026-12-10T09:00:00.000Z', createdBy: 'sub_admin', openAppealId: 7},
      {id: 5, subjectId: 'sub_b2', handle: '', kind: 'suspend_permanent', reason: null, endsAt: null, createdAt: '2026-12-09T09:00:00.000Z', createdBy: 'sub_admin', openAppealId: null}
    ],
    appeals: [
      {id: 7, subjectId: 'sub_a1', handle: 'yunseul', sanctionId: 4, sanctionKind: 'restrict_write', body: '오해예요\n다시 봐 주세요', status: 'open', createdAt: '2026-12-10T10:00:00.000Z'},
      {id: 6, subjectId: 'sub_c3', handle: '', sanctionId: 2, sanctionKind: 'suspend', body: '억울해요', status: 'rejected', decisionReason: '신고 여러 건', decidedBy: 'sub_admin', decidedAt: '2026-12-09T10:00:00.000Z', createdAt: '2026-12-08T10:00:00.000Z'}
    ]
  }}});
  assert.equal(model.error, false);
  assert.equal(model.openCount, 1);
  assert.equal(model.current[0].until, '2026-12-17까지');
  assert.equal(model.current[1].until, '끝나는 날 없음');
  const html = sanctionsPageHtml(model);
  assert.match(html, /지금 걸린 제재 2/);
  assert.match(html, /이의 신청 1/);
  assert.match(html, /@yunseul · 2026-12-17까지/);
  assert.match(html, /스팸 댓글 &lt;b&gt;/, '사유는 이스케이프한다');
  assert.match(html, /data-appeal-waiting/, '이의 신청이 기다리는 제재에 표시가 붙는다');
  assert.match(html, /오해예요<br>다시 봐 주세요/);
  assert.equal((html.match(/data-appeal-act="accept"/g) || []).length, 1, '기다리는 이의에만 처리 단추가 있다');
  assert.match(html, /신고 여러 건/);
  assert.match(html, /data-sanction-act="force_withdraw"/);
  assert.match(html, /data-sanction-act="restrict_write">쓰기 제한</);
  assert.ok(!/undefined|null|NaN/.test(html.replace(/data-[a-z-]+="[^"]*"/g, '')), '화면 글자에 undefined·null·NaN이 없다');
  assert.equal(sanctionsPageModel({ok: false, status: 403, payload: null}).error, true);
  assert.match(sanctionsPageHtml(sanctionsPageModel({ok: false})), /제재 목록을 불러오지 못했어요/);
  assert.equal(sanctionHistoryLine({kind: 'lift', reason: null, endsAt: null, createdAt: '', createdBy: 'sub_admin'}), '제재 해제 · — · 처리 sub_admin');
  assert.match(memberSanctionBarHtml({subjectId: 'sub_"x'}), /value="sub_&quot;x"/);
  setAdminLang('en');
  try {
    assert.match(sanctionsPageHtml(model), /Active sanctions 2/);
    assert.equal(MENU_TABS.find(tab => tab.view === 'sanctions').label, 'Sanctions');
  } finally { setAdminLang('ko'); }
});

// #2351 3단계(대표 결정 12-10): 이의 신청은 운영센터 '처리할 일' 숫자에 더한다(외부 알림 없음).
import { overviewModel } from '../src/admin-view.js';

test('#2351 처리할 일: 기다리는 이의 신청만 세고, 못 읽으면 그 카드만 실패로 둔다', () => {
  const ok = payload => ({ ok: true, payload });
  const base = { feedback: ok({ feedback: [] }), journals: ok({ journals: [] }), reports: ok({ reports: [] }), issues: { ok: true, states: new Map() } };
  const appeals = [{ status: 'open' }, { status: 'open' }, { status: 'accepted' }, { status: 'rejected' }];
  assert.deepEqual(overviewModel({ ...base, sanctions: ok({ sanctions: { current: [], appeals } }) }).appealCard, { pending: 2 });
  assert.deepEqual(overviewModel({ ...base, sanctions: ok({ sanctions: { current: [], appeals: [] } }) }).appealCard, { pending: 0 });
  assert.deepEqual(overviewModel({ ...base, sanctions: { ok: false, status: 403, payload: null } }).appealCard, { error: true });
  assert.deepEqual(overviewModel(base).appealCard, { error: true }, '제재 응답이 없으면 실패 카드');
  assert.deepEqual(overviewModel({ ...base, sanctions: ok({ sanctions: { current: [], appeals } }) }).reportCard, { pending: 0, total: 0 }, '다른 카드는 그대로');
});

// #2824 D: '신고' 탭의 한마디 숨김 칸(src/admin-profile-text.js) — 칸 HTML, 지금 한마디 줄, 결과 줄, 단추 누름이 부르는 길.
import { profileTextBarHtml, profileTextCurrentLine, profileTextResultLine, profileTextPath, runProfileTextAct } from '../src/admin-profile-text.js';

test('#2824 D 한마디 숨김 칸: 이스케이프·사전 문구·보기→숨기기 순서로 서버를 부른다', async () => {
  setAdminLang('ko');
  const html = profileTextBarHtml({ subjectId: 'sub_<x>' });
  assert.match(html, /data-profile-text-bar/);
  assert.match(html, /value="sub_&lt;x&gt;"/, '회원 id는 이스케이프한다');
  assert.deepEqual([...html.matchAll(/data-profile-text-act="(\w+)"/g)].map(m => m[1]), ['view', 'hide', 'show']);
  assert.equal(profileTextPath('sub a/1'), '/api/community/admin/people/sub%20a%2F1/profile-visibility');
  assert.equal(profileTextCurrentLine({ bio: '봄 노래 <b>', hidden: true }).includes('봄 노래 <b>'), true, '글자 줄은 textContent로 넣으므로 원문 그대로');
  assert.notEqual(profileTextCurrentLine({ bio: '봄', hidden: true }), profileTextCurrentLine({ bio: '봄', hidden: false }));
  assert.equal(profileTextCurrentLine({ bio: null, hidden: false }), profileTextCurrentLine({ bio: '', hidden: true }), '쓴 한마디가 없으면 같은 안내');
  const lines = [
    profileTextResultLine({ ok: true, payload: { moderation: { changed: true } } }, true),
    profileTextResultLine({ ok: true, payload: { moderation: { changed: true } } }, false),
    profileTextResultLine({ ok: true, payload: { moderation: { changed: false } } }, true),
    profileTextResultLine({ ok: false, status: 404 }, true),
    profileTextResultLine({ ok: false, status: 503 }, true),
    profileTextResultLine({ ok: false, status: 500 }, true)
  ];
  assert.equal(new Set(lines).size, 6, '결과마다 다른 문구');
  assert.ok(lines.every(line => line && !/admin\.profileText|undefined|null/.test(line)), lines.join(' / '));
  setAdminLang('en');
  assert.ok(lines.every((line, index) => line !== [
    profileTextResultLine({ ok: true, payload: { moderation: { changed: true } } }, true),
    profileTextResultLine({ ok: true, payload: { moderation: { changed: true } } }, false),
    profileTextResultLine({ ok: true, payload: { moderation: { changed: false } } }, true),
    profileTextResultLine({ ok: false, status: 404 }, true),
    profileTextResultLine({ ok: false, status: 503 }, true),
    profileTextResultLine({ ok: false, status: 500 }, true)
  ][index]), '영어 문구가 따로 있다');
  setAdminLang('ko');
  // 단추 누름: 가짜 칸으로 숨기기를 누르면 PUT {hidden,reason} 뒤 다시 GET 한다.
  const field = value => ({ value });
  const current = { textContent: '' };
  const status = { textContent: '' };
  const bar = { querySelector: selector => ({ '[data-profile-text-subject]': field(' sub_a1 '), '[data-profile-text-reason]': field(' 연락처 홍보 '), '[data-profile-text-status]': status, '[data-profile-text-current]': current })[selector] };
  const button = { dataset: { profileTextAct: 'hide' }, disabled: false, closest: () => bar };
  const calls = [];
  const read = async (path, init) => { calls.push([path, init?.method || 'GET', init?.body || '']); return init ? { ok: true, payload: { moderation: { changed: true } } } : { ok: true, payload: { profile: { bio: '봄', hidden: true } } }; };
  await runProfileTextAct(button, read);
  assert.deepEqual(calls, [
    ['/api/community/admin/people/sub_a1/profile-visibility', 'PUT', JSON.stringify({ hidden: true, reason: '연락처 홍보' })],
    ['/api/community/admin/people/sub_a1/profile-visibility', 'GET', '']
  ]);
  assert.equal(status.textContent, profileTextResultLine({ ok: true, payload: { moderation: { changed: true } } }, true));
  assert.equal(current.textContent, profileTextCurrentLine({ bio: '봄', hidden: true }));
  assert.equal(button.disabled, false);
});
