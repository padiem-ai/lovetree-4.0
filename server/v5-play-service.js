// #2884 ①단계 — 러브트리 5(/v5/) 혼자 놀이 기록의 서버 규칙과 핸들러.
// · 1판 놀이 22판(방 전용 duo·duel·talk 제외)의 끝난 판 요약 하나를 표(lovetree_v5_plays)에 남긴다.
// · 주인(subject_id)만 읽고 쓴다 — 주인은 로그인 계정(principal)에서만 온다(본문의 사람 칸은 받지 않는다).
// · 같은 사람이 같은 clientKey 로 다시 보내면 새 줄을 만들지 않는다(멱등). 처음 안 심은 판(treeId 없음)에
//   나중에 treeId 가 오면 그것만 붙인다(결과를 트리로 심을 때).
// · 안 심은 판(트리 번호 없음)은 계정당 최근 100개만 남기고, 30일 지난 줄은 15분 정리가 지운다.
// · 트리가 최근 삭제에 있는 동안은 그 트리의 판을 남기되 공개 목록에는 내보내지 않는다. 완전히 삭제하거나 기한이 지나면
//   워크스페이스 저장 뒤처리가 없앤다(server/workspace-after-commit.js).
// · 표가 아직 없는 구간(마이그레이션 적용 전)에는 읽기는 빈 목록, 쓰기는 503으로 알린다.
import { randomBytes } from 'node:crypto';
import { ApiError } from './errors.js';
import { keptPlan } from './kept-values.js';
import { storedTreeIds } from './workspace-stored.js';
import { parsePrincipal } from './principal.js';
import { rateRequest, retryAfterHeaders, REQUEST_RATE_LIMITS } from './rate-limit.js';
import { publicSanctionHidden } from './member-sanctions.js';
import { packOf } from './v5-play-packs.js';
import { isAnyMemoHead } from './memo-heads.js';

// /v5/ 놀이 32판 가운데 혼자·내 순간·단계·멈춰 봐·퀴즈 등 29판(방 전용 duo·duel·talk 제외).
// #3000 묶음 E: 2판 새 놀이 7종(past·person·whothis·first·faces·cup·kin)을 더했다.
// 2판에서 놀이가 늘면 이 목록과 시험만 고친다 — 표에는 놀이 번호 CHECK 를 두지 않는다.
export const V5_SOLO_GAMES = Object.freeze([
  'laugh', 'woni', 'men', 'counter', 'meet', 'yeotalk', 'then', 'relay', 'jk', 'san', 'back',
  'gather', 'one', 'yeo', 'suga', 'v', 'jimin', 'six', 'stop', 'plant', 'deny', 'binge',
  'past', 'person', 'whothis', 'first', 'faces', 'cup', 'kin'
]);
export const V5_PLAY_LIMITS = Object.freeze({
  result: 60, mode: 8, turns: 60, turnsBytes: 8000, big: 99, choice: 60, note: 44, label: 20,
  genre: 24, who: 24, say: 120, versus: 60, dataBytes: 20000, bodyBytes: 64 * 1024,
  unplantedDays: 30, unplantedKeep: 100, listDefault: 20, listMax: 50
});
const PLAY_SOURCE_KINDS = Object.freeze(['', 'play', 'dare', 'made']);
// #3021: 놀이 작품 공개 범위 — 저장은 비공개(private) 기본. 공개(public)만 목록·순위·검색·매칭·지도에 나오고 link 는 링크로만.
export const V5_PLAY_VISIBILITIES = Object.freeze(['private', 'link', 'public']);
// 2판 새 놀이 7종이 data 에 담는 값: v(quiz)·first/faces(lands·n·top·most·mine·of)·cup(order·wins)·kin(met·with).
// #3180: 편(laugh-bts 등)은 rows 에 결과의 순간마다 편의 몇 번째 장면이었는지를 담는다.
const PLAY_DATA_KEYS = Object.freeze(['quiz', 'lands', 'n', 'top', 'most', 'mine', 'of', 'order', 'wins', 'met', 'with', 'rows']);
const SHARE_ID_SHAPE = /^[A-Za-z0-9_-]{20,64}$/;
const KEY_SHAPE = /^[\x21-\x7e]{1,64}$/;
const TREE_SHAPE = /^[A-Za-z0-9_-]{1,80}$/;
const NO_STORE = { 'cache-control': 'no-store, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff' };

// 샘플 층(sample-api.js tidy)과 같은 정리 규칙: 제어문자·보이지 않는 글자·줄바꿈 아닌 공백을 걷어내고 앞뒤를 다듬는다.
const UNPRINTABLE = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\p{Zl}\p{Zp}]|(?! )\p{Zs}/u;
function tidy(value, most) {
  if (typeof value !== 'string') return '';
  const kept = Array.from(value).filter(ch => ch === '\u200d' || !UNPRINTABLE.test(ch)).join('').trim();
  return Array.from(kept).slice(0, most).join('');
}

const invalidPlay = () => new ApiError(400, 'invalid_play', '놀이 기록을 확인해 주세요.');
const playTooLarge = () => new ApiError(413, 'play_too_large', '놀이 기록이 너무 커요.');
const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);

function checkPlayDataValue(value, depth = 0) {
  if (depth > 8) throw invalidPlay();
  if (Array.isArray(value)) {
    if (value.length > 1000) throw invalidPlay();
    for (const item of value) checkPlayDataValue(item, depth + 1);
    return;
  }
  if (isPlainObject(value)) {
    for (const [key, item] of Object.entries(value)) {
      if (key === '__proto__' || key === 'prototype' || key === 'constructor') throw invalidPlay();
      checkPlayDataValue(item, depth + 1);
    }
    return;
  }
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number' && Number.isFinite(value)) return;
  throw invalidPlay();
}

function cleanPlayData(value) {
  if (value === undefined || value === null) return {};
  if (!isPlainObject(value)) throw invalidPlay();
  for (const key of Object.keys(value)) if (!PLAY_DATA_KEYS.includes(key)) throw invalidPlay();
  checkPlayDataValue(value);
  if (Buffer.byteLength(JSON.stringify(value), 'utf8') > V5_PLAY_LIMITS.dataBytes) throw playTooLarge();
  return JSON.parse(JSON.stringify(value));
}

function cleanTurns(value) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > V5_PLAY_LIMITS.turns) throw invalidPlay();
  const turns = value.map((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw invalidPlay();
    if (!Number.isInteger(raw.at) || raw.at < 0 || raw.at > 99) throw invalidPlay();
    const turn = { at: raw.at };
    const choice = tidy(raw.choice, V5_PLAY_LIMITS.choice);
    if (choice) turn.choice = choice;
    if (raw.correct === true || raw.correct === false || raw.correct === null) turn.correct = raw.correct;
    const note = tidy(raw.note, V5_PLAY_LIMITS.note);
    if (note) turn.note = note;
    const label = tidy(raw.label, V5_PLAY_LIMITS.label);
    if (label) turn.label = label;
    return turn;
  });
  if (JSON.stringify(turns).length > V5_PLAY_LIMITS.turnsBytes) throw invalidPlay();
  return turns;
}

// 요청 본문을 저장할 판으로 다듬는다. 모양이 어긋나면 400 invalid_play.
export function cleanPlayInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalidPlay();
  const clientKey = typeof body.clientKey === 'string' ? body.clientKey : '';
  if (!KEY_SHAPE.test(clientKey)) throw invalidPlay();
  let treeId = null;
  if (body.treeId !== undefined && body.treeId !== null && body.treeId !== '') {
    if (typeof body.treeId !== 'string' || !TREE_SHAPE.test(body.treeId)) throw invalidPlay();
    treeId = body.treeId;
  }
  // 놀이 이름이거나, 서버 목록에 있는 편 번호(#3180)만 받는다.
  if (typeof body.game !== 'string' || !(V5_SOLO_GAMES.includes(body.game) || packOf(body.game))) throw invalidPlay();
  const version = body.version === undefined || body.version === null ? 1 : body.version;
  if (!Number.isInteger(version) || version < 1 || version > 999) throw invalidPlay();
  const mode = tidy(body.mode, V5_PLAY_LIMITS.mode);
  const result = tidy(body.result, V5_PLAY_LIMITS.result);
  if (!result) throw invalidPlay();
  let score = null;
  if (body.score !== undefined && body.score !== null) {
    if (!Number.isInteger(body.score) || Math.abs(body.score) > 1_000_000) throw invalidPlay();
    score = body.score;
  }
  let big = null;
  if (body.big !== undefined && body.big !== null) {
    if (!Number.isInteger(body.big) || body.big < 0 || body.big > V5_PLAY_LIMITS.big) throw invalidPlay();
    big = body.big;
  }
  // #3000 묶음 E: 2판 새 놀이 7종이 저장하는 값. 보내지 않으면 기존 줄과 같은 기본값이다.
  if (body.made !== undefined && typeof body.made !== 'boolean') throw invalidPlay();
  for (const key of ['genre', 'who', 'say', 'versus']) {
    if (body[key] !== undefined && typeof body[key] !== 'string') throw invalidPlay();
  }
  let sourceShareId = null;
  if (body.sourceShareId !== undefined && body.sourceShareId !== null && body.sourceShareId !== '') {
    if (typeof body.sourceShareId !== 'string' || !SHARE_ID_SHAPE.test(body.sourceShareId)) throw invalidPlay();
    sourceShareId = body.sourceShareId;
  }
  let sourceKind = '';
  if (body.sourceKind !== undefined) {
    if (typeof body.sourceKind !== 'string' || !PLAY_SOURCE_KINDS.includes(body.sourceKind)) throw invalidPlay();
    sourceKind = body.sourceKind;
  }
  let visibility = 'private';
  if (body.visibility !== undefined && body.visibility !== null) {
    if (typeof body.visibility !== 'string' || !V5_PLAY_VISIBILITIES.includes(body.visibility)) throw invalidPlay();
    visibility = body.visibility;
  }
  return {
    clientKey, treeId, game: body.game, version, mode, result, score, big, custom: body.custom === true, turns: cleanTurns(body.turns), visibility,
    made: body.made === true,
    genre: tidy(body.genre, V5_PLAY_LIMITS.genre),
    who: tidy(body.who, V5_PLAY_LIMITS.who),
    say: tidy(body.say, V5_PLAY_LIMITS.say),
    data: cleanPlayData(body.data),
    versus: tidy(body.versus, V5_PLAY_LIMITS.versus),
    sourceShareId,
    sourceKind
  };
}

// #3034 3): 공유 주소로 남이 여는 트리에 싣는 놀이 요약. 놀이 공개 범위가 public·link 일 때만 싣고 private 이면 null.
// 결과 문구·도전(versus)에 필요한 최소 칸만 내린다(순간·메모·차례 기록은 싣지 않는다).
export function projectSharePlay(row) {
  if (!row) return null;
  const visibility = row.visibility === 'link' || row.visibility === 'public' ? row.visibility : 'private';
  if (visibility === 'private') return null;
  const play = { game: row.game, version: row.version, mode: row.mode || '', result: row.result || '' };
  if (row.score !== null && row.score !== undefined) play.score = row.score;
  if (row.big !== null && row.big !== undefined) play.big = row.big;
  if (row.custom === true) play.custom = true;
  // #3180: 직접 만든 놀이는 받은 사람도 할 수 있게 문제와 보기(또는 해)를 함께 준다. 순간은 공유한 트리에 이미 있다.
  if (row.sourceKind === 'made') { play.byHand = true; if (Array.isArray(row.data?.quiz)) play.quiz = row.data.quiz; }
  return play;
}

function listLimit(value) {
  const bad = () => new ApiError(400, 'invalid_request', '요청을 확인해 주세요.');
  if (value === undefined || value === null || value === '') return V5_PLAY_LIMITS.listDefault;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw bad();
  return Math.min(n, V5_PLAY_LIMITS.listMax);
}
function treeFilter(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !TREE_SHAPE.test(value)) throw new ApiError(400, 'invalid_request', '요청을 확인해 주세요.');
  return value;
}

// #3180 친구 결과: 내가 공유한 놀이 트리를 받아서 한 사람들의 묶은 수. 누구인지는 읽지도 내보내지도 않는다(역할을 거르는 데만 쓴다).
export const V5_ECHO_LIMIT = 20;
function echoOf(rows) {
  const game = packOf(rows[0].game)?.game || rows[0].game, out = { people: rows.length, game };
  if (game === 'laugh') {
    out.held = rows.filter(row => row.big === null).length;
    const tally = new Map();
    for (const row of rows) if (row.big !== null) tally.set(row.big, (tally.get(row.big) || 0) + 1);
    const best = [...tally].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    if (best) out.top = { at: best[0] + 1, people: best[1] };
  }
  if (game === 'v') out.best = Math.max(...rows.map(row => Number(row.score) || 0));
  return out;
}

export function createV5PlayService({ repo, productId, workspaceRepo = null, shareRepo = null, communityRepo = null, handleRepo = null, admin = null, extrasRepo = null, now = () => Date.now(), makeId = () => randomBytes(12).toString('base64url') }) {
  // #3192: 내 순간으로 한 놀이의 한마디·결과에 나만 보는 메모가 옮겨 와 있으면 그 글을 빼고 저장한다. 놀이 기록은 공개할 수 있다.
  async function withoutMemos(subjectId, play) {
    if (typeof extrasRepo?.closedMemos !== 'function') return play;
    const trees = (await extrasRepo.closedMemos({ productId, subjectIds: [subjectId] })).get(subjectId);
    const memos = trees ? [...trees.values()].flatMap(tree => [...tree.values()].flat()) : [];
    if (!memos.length) return play;
    const clean = value => {
      if (typeof value === 'string') return isAnyMemoHead(value, memos) ? '' : value;
      if (Array.isArray(value)) return value.map(clean);
      return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clean(item)])) : value;
    };
    return { ...play, turns: play.turns.map(turn => {
      const { note, label, ...rest } = turn, said = clean(note), named = clean(label);
      return { ...rest, ...(said ? { note: said } : {}), ...(named ? { label: named } : {}) };
    }), result: clean(play.result) || play.game, say: clean(play.say), data: clean(play.data) };
  }
  // 살아 있는 트리에 붙은 판인가. 최근 삭제에 있거나 확인하지 못하면 공개하지 않는다.
  async function onLiveTree(row, seen) {
    if (!row.treeId || !workspaceRepo || typeof workspaceRepo.load !== 'function') return true;
    if (!seen.has(row.subjectId)) {
      const stored = await workspaceRepo.load({ productId, subjectId: row.subjectId }).catch(() => null);
      seen.set(row.subjectId, new Set(stored ? storedTreeIds(stored.doc) ?? [] : []));
    }
    return seen.get(row.subjectId).has(row.treeId);
  }
  // #3021: 공개 읽기 4.x 규칙 — 공개 아이디가 있고 차단(양쪽)·그만 보기·제재·시험 계정이 아닌 올린 사람만 보인다.
  async function publicOwner(subjectId, viewerSubjectId) {
    if (!handleRepo?.handlesFor) return '';
    let handle = '';
    try { handle = String((await handleRepo.handlesFor({ productId, subjectIds: [subjectId] }))?.get?.(subjectId)?.handle || ''); } catch { handle = ''; }
    if (!handle) return '';
    if (communityRepo?.isBlocked && viewerSubjectId && viewerSubjectId !== subjectId) {
      try {
        if (await communityRepo.isBlocked({ productId, blockerSubjectId: viewerSubjectId, blockedSubjectId: subjectId })) return '';
        if (await communityRepo.isBlocked({ productId, blockerSubjectId: subjectId, blockedSubjectId: viewerSubjectId })) return '';
      } catch {}
    }
    if (await publicSanctionHidden(communityRepo, { productId, subjectId })) return '';
    if (communityRepo?.listViewerHides && viewerSubjectId) {
      try {
        const rows = await communityRepo.listViewerHides({ productId, subjectId: viewerSubjectId });
        if ((Array.isArray(rows) ? rows : []).some(row => row && row.kind === 'owner' && String(row.itemId || '') === subjectId)) return '';
      } catch {}
    }
    if (admin?.roleFor) { try { const role = await admin.roleFor({ productId, subjectId }); if (role === 'tester' || role === 'ai_customer' || role === 'unknown') return ''; } catch {} }
    return handle;
  }
  return {
    async save({ subjectId, body }) {
      const input = await withoutMemos(subjectId, cleanPlayInput(body));
      const saved = await repo.save({ productId, subjectId, play: { playId: makeId(), ...input } });
      if (saved.missing) throw new ApiError(503, 'v5_plays_unavailable', '놀이 기록을 잠시 저장할 수 없어요.');
      // 새로 저장한 판만 안 심은 줄 상한을 맞춘다(계정당 최근 100개).
      if (saved.created) await repo.trimUnplanted({ productId, subjectId, keep: V5_PLAY_LIMITS.unplantedKeep });
      return { created: saved.created, play: saved.play };
    },
    async echo({ subjectId }) {
      if (!shareRepo?.list || !repo.echoResults) return { echo: [] };
      const mine = new Map((await shareRepo.list({ productId, subjectId, activeOnly: true })).map(share => [share.shareId, share.treeId]));
      if (!mine.size) return { echo: [] };
      const rows = (await repo.echoResults({ productId, shareIds: [...mine.keys()] })).filter(row => row.subjectId !== subjectId && mine.has(row.shareId));
      const ids = [...new Set(rows.map(row => row.subjectId))], hidden = new Set();
      if (admin) {
        let roles = new Map();
        if (typeof admin.rolesFor === 'function') roles = await admin.rolesFor({ productId, subjectIds: ids }, { unknownOnFailure: true });
        else for (const id of ids) { try { roles.set(id, await admin.roleFor({ productId, subjectId: id })); } catch { roles.set(id, 'unknown'); } }
        for (const id of ids) if (!roles.has(id) || ['tester', 'ai_customer', 'unknown'].includes(roles.get(id))) hidden.add(id);
      }
      const by = new Map();
      for (const row of rows) if (!hidden.has(row.subjectId)) by.set(row.shareId, [...(by.get(row.shareId) || []), row]);
      const newest = list => list.reduce((max, row) => row.createdAt > max ? row.createdAt : max, '');
      return { echo: [...by].sort((a, b) => newest(b[1]).localeCompare(newest(a[1]))).slice(0, V5_ECHO_LIMIT).map(([shareId, list]) => ({ shareId, treeId: mine.get(shareId), ...echoOf(list) })) };
    },
    async list({ subjectId, treeId, limit }) {
      const plays = await repo.list({ productId, subjectId, treeId: treeFilter(treeId), limit: listLimit(limit) });
      if (!plays.some(row => row.treeId) || !workspaceRepo || typeof workspaceRepo.load !== 'function') return { plays };
      // 최근 삭제에 있는 트리의 판은 지키고만 있고 목록에는 넣지 않는다. 되돌리면 다시 보인다.
      const stored = await workspaceRepo.load({ productId, subjectId });
      const plan = stored ? keptPlan(stored.doc, now()) : null;
      return { plays: plays.filter(row => !row.treeId || !plan || plan.live.has(row.treeId) || !plan.trashed.get(row.treeId)?.whole) };
    },
    // #3021: 공개 범위 바꾸기 — 올린 사람만(없으면 404, 남의 판이면 403).
    async setVisibility({ subjectId, playId, visibility }) {
      if (typeof playId !== 'string' || !playId) throw new ApiError(404, 'play_not_found', '놀이 기록을 찾을 수 없어요.');
      if (typeof visibility !== 'string' || !V5_PLAY_VISIBILITIES.includes(visibility)) throw new ApiError(400, 'invalid_request', '공개 범위를 확인해 주세요.');
      const mine = await repo.list({ productId, subjectId, treeId: null, limit: V5_PLAY_LIMITS.listMax });
      if (!mine.some(row => row.playId === playId)) throw new ApiError(403, 'play_forbidden', '내 놀이 기록만 바꿀 수 있어요.');
      const saved = await repo.setVisibility({ productId, subjectId, playId, visibility });
      if (saved.missing) throw new ApiError(503, 'v5_plays_unavailable', '놀이 기록을 잠시 저장할 수 없어요.');
      if (!saved.play) throw new ApiError(404, 'play_not_found', '놀이 기록을 찾을 수 없어요.');
      return { play: saved.play };
    },
    // #3021: 공개('public') 판만 최신순. 4.x 공개 규칙을 통과한 올린 사람 것만 — 공개 아이디만 싣는다.
    async listPublic({ viewerSubjectId = null, limit } = {}) {
      const take = listLimit(limit);
      const candidates = await repo.listPublic({ productId, limit: V5_PLAY_LIMITS.listMax });
      const out = [], seen = new Map();
      for (const row of candidates) {
        const handle = await publicOwner(row.subjectId, viewerSubjectId);
        if (!handle || !(await onLiveTree(row, seen))) continue;
        const { subjectId: _owner, ...play } = row;
        out.push({ ...play, owner: { handle }, mine: viewerSubjectId === row.subjectId });
        if (out.length >= take) break;
      }
      return { plays: out };
    },
    // 30일 지난 안 심은 판 정리(15분 타이머가 부른다).
    async prune() {
      return repo.pruneUnplanted({ days: V5_PLAY_LIMITS.unplantedDays });
    },
    // 워크스페이스 저장 뒤 훅: 문서에도 최근 삭제에도 없는 트리에 붙은 판을 없앤다. 읽지 못하면 아무것도 없애지 않는다.
    // 트리에 붙은 판이 있는 계정에 한해 워크스페이스를 읽는다(받은 문서에는 최근 삭제가 없다).
    async afterWorkspaceCommit({ subjectId, doc }) {
      if (!workspaceRepo || typeof workspaceRepo.load !== 'function') {
        if (!Array.isArray(doc?.trees) || doc.partial === true) return 0;
        const plan = keptPlan({ version: 1, ...doc }, now());
        return plan ? repo.deleteForMissingTrees({ productId, subjectId, treeIds: plan.playTrees }) : 0;
      }
      if (typeof repo.hasPlanted === 'function' && !(await repo.hasPlanted({ productId, subjectId }))) return 0;
      const stored = await workspaceRepo.load({ productId, subjectId });
      const plan = stored ? keptPlan(stored.doc, now()) : null;
      return plan ? repo.deleteForMissingTrees({ productId, subjectId, treeIds: plan.playTrees, revision: stored.revision }) : 0;
    }
  };
}

function jsonBody(request) {
  if (!String(request?.headers?.['content-type'] || '').toLowerCase().startsWith('application/json')) {
    throw new ApiError(415, 'unsupported_media_type', 'JSON 요청만 사용할 수 있어요.');
  }
  const raw = typeof request.body === 'string' ? request.body : String(request.body || '');
  if (Buffer.byteLength(raw, 'utf8') > V5_PLAY_LIMITS.bodyBytes) throw playTooLarge();
  try { return JSON.parse(raw); }
  catch { throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.'); }
}

// /api/v5/plays 만 맡는 핸들러. 다른 경로는 null 을 돌려 준다(my-news 핸들러와 같은 모양).
export function createV5PlayHandler({ authenticate, service, productId, rateLimiter = null }) {
  async function principal(request) {
    try {
      return parsePrincipal(await authenticate(request), productId);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, 'auth_unavailable', '로그인 연결에 문제가 생겼어요.');
    }
  }
  async function handle(request) {
    const path = String(request?.path || '');
    const method = request?.method || 'GET';
    if (path !== '/api/v5/plays') return null;
    // #3021: 공개 목록(scope=public)은 로그인 없이도 읽는다(4.x 공개 규칙). 나머지는 로그인한 본인 것만.
    const publicScope = String(request?.query?.get?.('scope') ?? '') === 'public';
    if (method === 'GET' && publicScope) {
      let viewer = null;
      try { viewer = await principal(request); } catch { viewer = null; }
      await rateRequest(rateLimiter, { productId, scope: 'v5PlayRead', subjectId: viewer?.subjectId ?? null, ...REQUEST_RATE_LIMITS.v5PlayRead });
      // #3060 A-1: 손님(로그인 안 한 사람)에게는 남의 공개 놀이 목록을 주지 않는다 — 빈 목록 200.
      if (!viewer) return { status: 200, body: { plays: [] }, headers: NO_STORE };
      const body = await service.listPublic({ viewerSubjectId: viewer.subjectId, limit: request?.query?.get?.('limit') ?? null });
      return { status: 200, body, headers: NO_STORE };
    }
    const who = await principal(request);
    if (method === 'POST') {
      await rateRequest(rateLimiter, { productId, scope: 'v5PlaySave', subjectId: who.subjectId, ...REQUEST_RATE_LIMITS.v5PlaySave });
      const { created, play } = await service.save({ subjectId: who.subjectId, body: jsonBody(request) });
      return { status: created ? 201 : 200, body: { play }, headers: NO_STORE };
    }
    if (method === 'GET') {
      await rateRequest(rateLimiter, { productId, scope: 'v5PlayRead', subjectId: who.subjectId, ...REQUEST_RATE_LIMITS.v5PlayRead });
      const query = request?.query;
      if (String(query?.get?.('scope') ?? '') === 'echo') return { status: 200, body: await service.echo({ subjectId: who.subjectId }), headers: NO_STORE };
      const { plays } = await service.list({
        subjectId: who.subjectId,
        treeId: query?.get?.('treeId') ?? null,
        limit: query?.get?.('limit') ?? null
      });
      return { status: 200, body: { plays }, headers: NO_STORE };
    }
    // #3021: 공개 범위 바꾸기 — 올린 사람만(로그인·JSON).
    if (method === 'PATCH' || method === 'PUT') {
      await rateRequest(rateLimiter, { productId, scope: 'v5PlaySave', subjectId: who.subjectId, ...REQUEST_RATE_LIMITS.v5PlaySave });
      const body = jsonBody(request);
      const out = await service.setVisibility({ subjectId: who.subjectId, playId: String(body?.playId ?? ''), visibility: body?.visibility });
      return { status: 200, body: out, headers: NO_STORE };
    }
    throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
  }
  return async (request) => {
    try {
      const mine = await handle(request);
      if (mine) return mine;
      return { status: 404, body: { error: { code: 'not_found', message: '요청을 찾을 수 없어요.' } }, headers: NO_STORE };
    } catch (error) {
      if (error instanceof ApiError) {
        return { status: error.status, body: { error: { code: error.code, message: error.message, ...(error.details || {}) } }, headers: retryAfterHeaders(NO_STORE, error) };
      }
      console.error('[lovetree-v5-play] request failed', { path: request?.path, method: request?.method });
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: NO_STORE };
    }
  };
}
