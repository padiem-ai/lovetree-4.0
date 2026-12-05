// #1918 14번(2026-12-05) — 트리가 없는 회원의 담기 안내가 계정 확인 전에 눌렸을 때 사라지던 것.
//
// 원인: 담기 창은 담을 트리 목록이 비어 있으면 isMember()(계정 확인 synced + 쓰기 가능)를 본다. 계정 확인이 끝나기 전에
// 누르면 isMember()가 false라 로그인 안내로 가는데, 로그인 안내는 이미 로그인한 사람(owned)에게는 아무것도 띄우지 않는다.
// 그래서 누른 사람에게 아무 반응이 없었고, 시험은 5초를 기다리다 시간 초과로 실패했다(가끔 — 계정 확인이 빠를 때만 통과).
//
// 고침: 계정 확인 중이면 lt41:member-synced를 기다렸다가 안내를 다시 띄운다. 셸은 확인이 끝났는지
// document.documentElement.dataset.ltMemberSynced로 남긴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const dialogs = read('public/v41/community-moment-dialogs.mjs');
const memberRuntime = read('public/v41/shell/member-runtime.mjs');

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

test('#1918 14번 셸은 계정 확인이 끝났는지 ltMemberSynced 표식으로 남긴다', () => {
  assert.match(memberRuntime, /if\(status\.phase==='synced'\)root\.dataset\.ltMemberSynced='1';else delete root\.dataset\.ltMemberSynced;/, '확인 중이면 표식을 지우고, 끝나면 남긴다');
});
