// #1918 14번(2026-12-05) — 트리가 없는 회원의 담기 안내가 계정 확인 전에 눌렸을 때 사라지던 것.
//
// 원인: 담기 창은 담을 트리 목록이 비어 있으면 isMember()(계정 확인 synced + 쓰기 가능)를 본다. 계정 확인이 끝나기 전에
// 누르면 isMember()가 false라 로그인 안내로 가는데, 로그인 안내는 이미 로그인한 사람(owned)에게는 아무것도 띄우지 않는다.
// 그래서 누른 사람에게 아무 반응이 없었고, 시험은 5초를 기다리다 시간 초과로 실패했다(가끔 — 계정 확인이 빠를 때만 통과).
//
// 고침: 계정 확인 중이면 lt41:member-synced를 기다렸다가 안내를 다시 띄운다. 기다리는 동안에는 한 번 알리고,
// 확인이 실패하면(lt41:member-failed) 기다림을 풀고 실패를 알린다. 셸은 확인 여부를
// document.documentElement.dataset.ltMemberSynced·ltMemberFailed로 남긴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const dialogs = read('public/v41/community-moment-dialogs.mjs');
const memberRuntime = read('public/v41/shell/member-runtime.mjs');

function waitBody() {
  const match = dialogs.match(/function waitForMemberThenAdd\(item\)\{([\s\S]*?)\n \}/);
  assert.ok(match, '계정 확인을 기다리는 함수가 있어야 한다');
  return match[1];
}

test('#1918 14번 담기 창은 계정 확인이 끝나기 전에 눌리면 확인 뒤에 안내를 다시 띄운다', () => {
  // 빈 목록 가지 안에서, 로그인 안내보다 먼저 확인을 기다리는 길이 있어야 한다.
  const emptyBranch = dialogs.match(/if\(!trees\.length\)\{([\s\S]*?)\n   \}/);
  assert.ok(emptyBranch, '담기 창의 빈 트리 가지가 있어야 한다');
  const body = emptyBranch[1];
  const waitAt = body.indexOf('waitForMemberThenAdd(item)');
  const loginAt = body.indexOf("requireLogin('new-tree')");
  assert.ok(waitAt >= 0, '계정 확인을 기다리는 길이 있어야 한다');
  assert.ok(loginAt < 0 || waitAt < loginAt, '확인을 기다리는 길이 로그인 안내보다 먼저다');
  // 확인이 끝나면 같은 순간으로 안내를 다시 부른다.
  assert.match(dialogs, /addEventListener\('lt41:member-synced',again,\{once:true\}\)/, '확인 완료 신호를 한 번 기다린다');
  assert.match(dialogs, /addWaitingForMember=null;\s*\n\s*openAddDialog\(item\);/, '확인이 끝나면 안내를 다시 띄운다');
  // 로그인하지 않은 사람과 이미 확인이 끝난 사람은 지금처럼 바로 안내한다.
  assert.match(dialogs, /dataset\?\.member==='in'/, '로그인한 사람인지 화면 표식으로 본다');
  assert.match(dialogs, /dataset\?\.ltMemberSynced==='1'/, '이미 확인이 끝났는지 표식으로 본다');
});

test('#1918 14번 확인을 기다리는 동안에는 짧은 안내를 한 번 띄운다', () => {
  const body = waitBody();
  assert.match(body, /notify\?\.\('계정을 확인하는 중이에요[^']*'\)/, '기다리기 시작할 때 안내를 띄운다');
  assert.equal((body.match(/계정을 확인하는 중이에요/g) || []).length, 1, '한 번만 띄운다');
  // 안내는 대기(신호 등록)보다 먼저 나가야 한다 — 나중에 붙으면 그사이 아무것도 안 보인다.
  const noticeAt = body.indexOf('계정을 확인하는 중이에요');
  const listenAt = body.indexOf("addEventListener('lt41:member-synced',again");
  assert.ok(listenAt > 0 && noticeAt < listenAt, '안내가 신호를 기다리기보다 먼저다');
});

test('#1918 14번 확인이 실패하면 기다림을 풀고 실패를 알린다', () => {
  // 셸은 확인이 끝나지 못했을 때(읽기 실패·저장 거절·충돌·로그인 풀림) 한 번만 알린다.
  assert.match(memberRuntime, /if\(memberFailed\)\{if\(root\.dataset\.ltMemberFailed!=='1'\)/, '실패를 한 번만 알린다');
  assert.match(memberRuntime, /new CustomEvent\('lt41:member-failed',\{detail:\{phase:status\.phase\}\}\)/, '확인 실패를 신호로 낸다');
  assert.match(memberRuntime, /\['offline','rejected','conflict','login'\]/, '실패로 보는 상태를 정해 둔다');
  // 담기 창은 그 신호를 받으면 기다림을 풀고 실패를 알린다.
  const body = waitBody();
  assert.match(body, /addEventListener\('lt41:member-failed',failed,\{once:true\}\)/, '담기 창이 실패 신호를 기다린다');
  assert.match(body, /addWaitingForMember=null;/, '기다림을 푼다');
  assert.match(body, /notify\?\.\('내 기록을 불러오지 못했어요\.'\)/, '실패 안내를 띄운다');
  // 로그인이 풀린 경우는 기존 로그인 안내로 간다.
  assert.match(body, /phase==='login'[\s\S]*requireLogin\('new-tree'\)/, '로그인 풀림은 로그인 안내로');
});
