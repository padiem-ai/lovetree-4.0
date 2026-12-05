// #1918 14번(2026-12-05) — 트리가 없는 회원의 담기 안내가 계정 확인 전에 눌렸을 때 사라지던 것.
//
// 원인: 담기 창은 담을 트리 목록이 비어 있으면 isMember()(계정 확인 synced + 쓰기 가능)를 본다. 계정 확인이 끝나기 전에
// 누르면 isMember()가 false라 로그인 안내로 가는데, 로그인 안내는 이미 로그인한 사람(owned)에게는 아무것도 띄우지 않는다.
// 그래서 누른 사람에게 아무 반응이 없었고, 시험은 5초를 기다리다 시간 초과로 실패했다(가끔 — 계정 확인이 빠를 때만 통과).
//
// 이 시험은 브라우저 없이 대기 한 벌(public/v41/moment-add-wait.mjs)과 셸의 표식·신호
// (public/v41/shell/member-status-marks.mjs)를 가짜 document·이벤트로 돌려 동작을 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createAddWait, ADD_WAITING_TEXT, ADD_FAILED_TEXT} from '../public/v41/moment-add-wait.mjs';
import {paintMemberStatusMarks, memberFailedPhase, MEMBER_FAILED_PHASES} from '../public/v41/shell/member-status-marks.mjs';

class FakeEvent {
  constructor(type, init) { this.type = type; this.detail = init?.detail || {}; }
}

function fakeScope({member = 'in', synced = false, failed = ''} = {}) {
  const table = new Map();
  const document = {
    body: { dataset: { member } },
    documentElement: { dataset: { ...(synced ? { ltMemberSynced: '1' } : {}), ...(failed ? { ltMemberFailed: failed } : {}) } }
  };
  const scope = {
    document,
    CustomEvent: FakeEvent,
    addEventListener(type, fn, options) {
      const list = table.get(type) || [];
      list.push({ fn, once: options?.once === true });
      table.set(type, list);
    },
    removeEventListener(type, fn) {
      const list = (table.get(type) || []).filter(row => row.fn !== fn);
      if (list.length) table.set(type, list); else table.delete(type);
    },
    dispatchEvent(event) {
      for (const row of [...(table.get(event.type) || [])]) {
        row.fn(event);
        if (row.once) scope.removeEventListener(event.type, row.fn);
      }
      return true;
    },
    listeners: type => (table.get(type) || []).length
  };
  return { scope, document, emit: (type, detail) => scope.dispatchEvent(new FakeEvent(type, { detail })) };
}

function waiter(options = {}) {
  const seen = { notify: [], open: [], login: 0, memberLogin: 0 };
  const wait = createAddWait({
    scope: options.scope,
    notify: text => seen.notify.push(text),
    requireLogin: () => { seen.login += 1; },
    memberLogin: () => { seen.memberLogin += 1; },
    openAdd: item => seen.open.push(item)
  });
  return { wait, seen };
}

test('#1918 14번 (가) 확인 중에 누르면 안내 한 번, 확인이 끝나면 담기 창을 다시 연다', () => {
  const { scope, emit } = fakeScope();
  const { wait, seen } = waiter({ scope });
  assert.equal(wait.request('moment-a'), true, '확인 중이면 기다린다');
  assert.deepEqual(seen.notify, [ADD_WAITING_TEXT], '기다리는 동안 안내를 한 번 띄운다');
  assert.deepEqual(seen.open, [], '확인이 끝나기 전에는 담기 창을 열지 않는다');
  assert.equal(wait.waiting(), 'moment-a', '기다리는 순간을 기억한다');
  emit('lt41:member-synced');
  assert.deepEqual(seen.open, ['moment-a'], '확인이 끝나면 같은 순간으로 담기 창을 다시 연다');
  assert.deepEqual(seen.notify, [ADD_WAITING_TEXT], '다시 열 때 안내를 또 띄우지 않는다');
  assert.equal(wait.waiting(), null, '기다림이 끝났다');
  assert.equal(scope.listeners('lt41:member-synced'), 0, '끝난 뒤에는 신호를 더 기다리지 않는다');
});

test('#1918 14번 (나) 확인이 실패하면 기다림을 풀고 실패를 알리며, 다시 열지 않는다', () => {
  const { scope, emit } = fakeScope();
  const { wait, seen } = waiter({ scope });
  wait.request('moment-b');
  emit('lt41:member-failed', { phase: 'offline' });
  assert.deepEqual(seen.notify, [ADD_WAITING_TEXT, ADD_FAILED_TEXT], '실패를 알린다');
  assert.deepEqual(seen.open, [], '실패하면 담기 창을 열지 않는다');
  assert.equal(wait.waiting(), null, '기다림을 풀었다');
  assert.equal(scope.listeners('lt41:member-failed'), 0, '실패 신호를 더 기다리지 않는다');
  emit('lt41:member-synced');
  assert.deepEqual(seen.open, [], '풀린 뒤 늦게 온 끝남 신호로 창을 열지 않는다');
});

test('#1918 14번 (다) 이미 확인이 실패한 뒤에 누르면 기다리지 않고 바로 실패를 알린다', () => {
  const { scope } = fakeScope({ failed: 'offline' });
  const { wait, seen } = waiter({ scope });
  assert.equal(wait.request('moment-c'), true, '누른 순간에 처리한다');
  assert.deepEqual(seen.notify, [ADD_FAILED_TEXT], '기다리지 않고 바로 실패를 알린다');
  assert.deepEqual(seen.open, [], '담기 창을 열지 않는다');
  assert.equal(wait.waiting(), null, '기다리지 않는다');
  assert.equal(scope.listeners('lt41:member-synced'), 0, '지나간 신호를 기다리며 매달리지 않는다');
});

test('#1918 14번 (다-2) 이미 로그인이 풀린 뒤에 누르면 로그인 안내로 간다', () => {
  const { scope } = fakeScope({ failed: 'login' });
  const { wait, seen } = waiter({ scope });
  assert.equal(wait.request('moment-d'), true);
  assert.equal(seen.login, 1, '로그인 안내를 부른다');
  assert.deepEqual(seen.notify, [], '실패 문구를 겹쳐 띄우지 않는다');
  assert.equal(wait.waiting(), null, '기다리지 않는다');
});

test('#1918 14번 (라) 같은 순간을 두 번 눌러도 기다림은 하나다', () => {
  const { scope, emit } = fakeScope();
  const { wait, seen } = waiter({ scope });
  wait.request('moment-e');
  wait.request('moment-e');
  assert.deepEqual(seen.notify, [ADD_WAITING_TEXT], '안내는 한 번만');
  assert.equal(scope.listeners('lt41:member-synced'), 1, '끝남 신호는 하나만 기다린다');
  assert.equal(scope.listeners('lt41:member-failed'), 1, '실패 신호도 하나만 기다린다');
  emit('lt41:member-synced');
  assert.deepEqual(seen.open, ['moment-e'], '창은 한 번만 연다');
});

test('#1918 14번 확인이 끝난 사람과 손님은 기다리지 않고 평소 길로 간다', () => {
  const done = waiter({ scope: fakeScope({ synced: true }).scope });
  assert.equal(done.wait.request('moment-f'), false, '확인이 끝났으면 기다리지 않는다');
  assert.deepEqual(done.seen.notify, [], '안내를 띄우지 않는다');
  const guest = waiter({ scope: fakeScope({ member: 'out' }).scope });
  assert.equal(guest.wait.request('moment-g'), false, '손님은 로그인 안내 길로 간다');
});

// 셸 쪽: 표식과 신호 (member-runtime이 상태를 그릴 때마다 부른다).
test('#1918 14번 셸은 확인 중·끝남·실패를 표식으로 남기고 실패 신호는 한 번만 낸다', () => {
  const root = { dataset: {} };
  const events = [];
  const scope = { CustomEvent: FakeEvent, dispatchEvent: event => { events.push(event); return true; } };
  paintMemberStatusMarks(root, { phase: 'checking' }, scope);
  assert.equal(root.dataset.ltMemberSynced, undefined, '확인 중에는 끝남 표식이 없다');
  assert.equal(root.dataset.ltMemberFailed, undefined, '확인 중에는 실패 표식이 없다');
  paintMemberStatusMarks(root, { phase: 'offline' }, scope);
  assert.equal(root.dataset.ltMemberFailed, 'offline', '실패 상태를 남긴다');
  paintMemberStatusMarks(root, { phase: 'offline' }, scope);
  paintMemberStatusMarks(root, { phase: 'offline' }, scope);
  assert.deepEqual(events.map(event => event.detail.phase), ['offline'], '같은 실패 신호는 한 번만 낸다');
  paintMemberStatusMarks(root, { phase: 'synced' }, scope);
  assert.equal(root.dataset.ltMemberSynced, '1', '끝나면 끝남 표식을 남긴다');
  assert.equal(root.dataset.ltMemberFailed, undefined, '끝나면 실패 표식을 지운다');
  paintMemberStatusMarks(root, { phase: 'offline', dirty: true }, scope);
  assert.equal(root.dataset.ltMemberFailed, undefined, '저장하지 않은 변경이 있으면 실패로 보지 않는다');
  assert.equal(memberFailedPhase({ phase: 'checking' }), '', '확인 중은 실패가 아니다');
  for (const phase of MEMBER_FAILED_PHASES) assert.equal(memberFailedPhase({ phase }), phase, phase + '는 실패다');
});
