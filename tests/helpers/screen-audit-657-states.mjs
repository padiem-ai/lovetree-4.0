import assert from 'node:assert/strict';
import { COMMUNITY_CARDS, MINE_POSTS, THUMB, clickToolbarTreeChoice, firstTree, fiveMomentTree, graphTree, join, lowerToast, raiseToast, readyFrame, screenAuditCapture, test, thumbTree, tree } from './screen-audit-fixtures.mjs';
// #657 17 상태 화면 검사 — 화면별 도우미를 원래 순서대로 부른다(단계·단정 불변).
import { audit657Home, audit657HomeCards } from './screen-audit-657-home.mjs';
import { audit657Book } from './screen-audit-657-book.mjs';
import { audit657Shell } from './screen-audit-657-shell.mjs';
import { audit657Shelf } from './screen-audit-657-shelf.mjs';
import { audit657Ops } from './screen-audit-657-ops.mjs';
import { audit657Account } from './screen-audit-657-account.mjs';
import { audit657Graph } from './screen-audit-657-graph.mjs';
export async function auditSeventeenStates(args) {
  await audit657Home(args);
  await audit657Book(args);
  await audit657Shell(args);
  await audit657Shelf(args);
  await audit657Ops(args);
  await audit657Account(args);
  await audit657Graph(args);
  await audit657HomeCards(args);
}
