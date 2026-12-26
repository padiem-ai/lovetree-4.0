import { createHash, randomUUID } from 'node:crypto';
import { ApiError } from './errors.js';
import { parsePrincipal } from './principal.js';
import { ROLE_ADMIN } from './admin-roles.js';
import { rateRequest, REQUEST_RATE_LIMITS, retryAfterHeaders } from './rate-limit.js';

const NO_STORE = { 'cache-control': 'no-store, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff' };
const KINDS = new Set(['service','maintenance','terms','account','feature','guide']);
const PRIORITIES = new Set(['info','important','critical']);
const CHANNELS = new Set(['list','banner','inbox']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ROLE_RE = /^[a-z0-9_-]{1,40}$/;

export function parseAudience(raw) {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > 500) throw new ApiError(400, 'notice_audience_invalid', '대상 조건을 확인해 주세요.');
  const tokens = raw.trim().split(/[\s,]+/).filter(Boolean);
  if (!tokens.length || tokens.length > 20) throw new ApiError(400, 'notice_audience_invalid', '대상 조건을 확인해 주세요.');
  return tokens.map((token) => {
    if (token === 'all') return { type: 'all', raw: token };
    if (token === 'members') return { type: 'members', raw: token };
    if (token === 'handle_source:random') return { type: 'handle_source', value: 'random', raw: token };
    if (token.startsWith('role:')) {
      const value = token.slice(5);
      if (!ROLE_RE.test(value)) throw new ApiError(400, 'notice_audience_invalid', '역할 대상을 확인해 주세요.');
      return { type: 'role', value, raw: token };
    }
    if (token.startsWith('created_before:') || token.startsWith('created_after:')) {
      const type = token.startsWith('created_before:') ? 'created_before' : 'created_after';
      const value = token.slice(type.length + 1);
      if (!DATE_RE.test(value) || Number.isNaN(Date.parse(value + 'T00:00:00Z'))) throw new ApiError(400, 'notice_audience_invalid', '가입일 대상을 확인해 주세요.');
      return { type, value, raw: token };
    }
    throw new ApiError(400, 'notice_audience_invalid', '허용되지 않은 대상 조건입니다.');
  });
}

export function isRelativeSitePath(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 500) return false;
  if (!value.startsWith('/') || value.startsWith('//')) return false;
  if (/[\\\s<>\u0000-\u001f]/.test(value)) return false;
  if (value.startsWith('/.') || value.includes('/..')) return false;
  return true;
}

function cleanText(value, max, code = 'notice_text_invalid') {
  if (typeof value !== 'string') throw new ApiError(400, code, '글자를 확인해 주세요.');
  const result = value.trim();
  if (!result || result.length > max) throw new ApiError(400, code, '길이를 확인해 주세요.');
  return result;
}

function cleanBody(value) {
  const result = cleanText(value, 2000, 'notice_body_invalid');
  if (/[<>]/.test(result)) throw new ApiError(400, 'notice_body_invalid', '본문은 글자로만 적어 주세요.');
  return result;
}

function cleanDate(value, code) {
  if (value === undefined || value === null || value === '') return null;
  const time = Date.parse(value);
  if (Number.isNaN(time)) throw new ApiError(400, code, '날짜를 확인해 주세요.');
  return new Date(time).toISOString();
}

export function normalizeChannels(value) {
  if (value === undefined) return ['list'];
  if (!Array.isArray(value)) throw new ApiError(400, 'notice_channels_invalid', '채널은 목록으로 보내 주세요.');
  const result = ['list'];
  for (const entry of value) {
    if (typeof entry !== 'string' || !CHANNELS.has(entry)) throw new ApiError(400, 'notice_channels_invalid', '허용되지 않은 채널입니다.');
    if (!result.includes(entry)) result.push(entry);
  }
  return result;
}

// #1917 47번: 고치기에서 받는 칸 목록. 여기에 없는 칸이 오면 조용히 버리지 않고 400 으로 알린다.
export const NOTICE_FIELDS = Object.freeze([
  'kind', 'priority', 'title', 'body', 'linkLabel', 'linkPath',
  'audience', 'channels', 'pinned', 'dismissible', 'startsAt', 'endsAt'
]);
const NOTICE_FIELD_SET = new Set(NOTICE_FIELDS);

export function normalizeNotice(input, previous = null, partial = false) {
  if (!input || typeof input !== 'object') throw new ApiError(400, 'notice_invalid', '공지 내용을 확인해 주세요.');
  const merged = previous || {};
  const pick = (key, fallback) => Object.prototype.hasOwnProperty.call(input, key) ? input[key] : fallback;
  const kind = pick('kind', merged.kind);
  const priority = pick('priority', merged.priority);
  if (!partial || kind !== undefined) {
    if (!KINDS.has(kind)) throw new ApiError(400, 'notice_kind_invalid', '종류를 확인해 주세요.');
  }
  if (!partial || priority !== undefined) {
    if (!PRIORITIES.has(priority)) throw new ApiError(400, 'notice_priority_invalid', '중요도를 확인해 주세요.');
  }
  const title = Object.prototype.hasOwnProperty.call(input, 'title') ? cleanText(input.title, 40, 'notice_title_invalid') : merged.title;
  const body = Object.prototype.hasOwnProperty.call(input, 'body') ? cleanBody(input.body) : merged.body;
  if (!partial || Object.prototype.hasOwnProperty.call(input, 'title')) {
    if (!title) throw new ApiError(400, 'notice_title_invalid', '제목을 적어 주세요.');
  }
  if (!partial || Object.prototype.hasOwnProperty.call(input, 'body')) {
    if (!body) throw new ApiError(400, 'notice_body_invalid', '본문을 적어 주세요.');
  }
  const linkLabel = pick('linkLabel', merged.linkLabel || '');
  const linkPath = pick('linkPath', merged.linkPath || '');
  if (typeof linkLabel !== 'string' || typeof linkPath !== 'string') throw new ApiError(400, 'notice_link_invalid', '링크를 확인해 주세요.');
  if (Boolean(linkLabel) !== Boolean(linkPath)) throw new ApiError(400, 'notice_link_invalid', '링크 이름과 주소를 함께 적어 주세요.');
  if (linkPath && !isRelativeSitePath(linkPath)) throw new ApiError(400, 'notice_link_invalid', '사이트 안 주소만 적어 주세요.');
  const audience = Object.prototype.hasOwnProperty.call(input, 'audience') ? cleanText(input.audience, 500, 'notice_audience_invalid') : merged.audience;
  parseAudience(audience);
  const channels = Object.prototype.hasOwnProperty.call(input, 'channels') ? normalizeChannels(input.channels) : (merged.channels || ['list']);
  const pinned = Boolean(pick('pinned', merged.pinned || false));
  const dismissible = Object.prototype.hasOwnProperty.call(input, 'dismissible') ? Boolean(input.dismissible) : (merged.dismissible === undefined ? true : Boolean(merged.dismissible));
  if (!dismissible && priority !== 'critical') throw new ApiError(400, 'notice_dismissible_invalid', '중요 공지만 닫기를 막을 수 있어요.');
  const startsAt = Object.prototype.hasOwnProperty.call(input, 'startsAt') ? cleanDate(input.startsAt, 'notice_starts_invalid') : (merged.startsAt || null);
  const endsAt = Object.prototype.hasOwnProperty.call(input, 'endsAt') ? cleanDate(input.endsAt, 'notice_ends_invalid') : (merged.endsAt || null);
  if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) throw new ApiError(400, 'notice_period_invalid', '기간을 확인해 주세요.');
  if (channels.includes('banner') && !endsAt) throw new ApiError(400, 'notice_banner_ends_required', '띠 공지에는 종료 시각이 필요해요.');
  return { kind, priority, title, body, linkLabel: linkLabel || '', linkPath: linkPath || '', audience, channels, pinned, dismissible, startsAt, endsAt };
}

export function publicNotice(row, receipt = null) {
  return {
    id: row.id,
    kind: row.kind,
    priority: row.priority,
    title: row.title,
    body: row.body,
    link: { label: row.linkLabel || '', path: row.linkPath || '' },
    channels: row.channels,
    pinned: Boolean(row.pinned),
    dismissible: Boolean(row.dismissible),
    endsAt: row.endsAt || null,
    publishedAt: row.startsAt || row.createdAt || null,
    seen: Boolean(receipt?.seenAt)
  };
}

// #1917 34번: 가입일은 저장소에 따라 Date 객체(PostgreSQL)로도, 글자(메모리 대역·시험)로도 들어온다.
// 두 모양을 같은 'YYYY-MM-DD' 글자로 맞춰 비교해야 운영과 시험이 같은 대상에게 보낸다. Date 를
// 그냥 String() 하면 'Wed Dec 02 …'가 되어 글자 비교가 뒤집혔다.
// 경계 날짜는 '이후'에 들어간다 — '이전'은 그 날짜보다 먼저 가입한 사람만 받는다.
function joinDate(value) {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : '';
  if (typeof value === 'string' || typeof value === 'number') {
    const text = String(value).slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '';
  }
  return '';
}

export function matchesAudience(tokens, context) {
  const joined = joinDate(context?.createdAt);
  for (const token of tokens) {
    if (token.type === 'all') continue;
    if (!context.subjectId) return false;
    if (token.type === 'members') continue;
    if (token.type === 'role' && context.role !== token.value) return false;
    if (token.type === 'created_before' && !(joined && joined < token.value)) return false;
    if (token.type === 'created_after' && !(joined && joined >= token.value)) return false;
    if (token.type === 'handle_source' && context.handleSource !== token.value) return false;
  }
  return true;
}

export function createNoticeService({ repo, productId, admin = null, createdAtFor = null, handleSourceFor = null, now = () => Date.now(), makeId = () => randomUUID() }) {
  const at = () => new Date(now()).toISOString();
  const hash = (subjectId) => createHash('sha256').update(String(subjectId || '')).digest('hex');

  async function contextFor(who) {
    if (!who?.subjectId) return { subjectId: null, role: null, createdAt: null, handleSource: null };
    const createdAt = typeof createdAtFor === 'function' ? await createdAtFor({ productId, subjectId: who.subjectId }) : (who.createdAt || null);
    const role = admin?.roleFor ? await admin.roleFor({ productId, subjectId: who.subjectId }, { unknownOnFailure: true }) : null;
    const handleSource = typeof handleSourceFor === 'function' ? await handleSourceFor({ productId, subjectId: who.subjectId }) : null;
    return { subjectId: who.subjectId, role, createdAt, handleSource };
  }

  // 이 사람에게 지금 보이는 공지인지. 목록과 표시 남기기가 같은 판정을 쓴다.
  function isShown(row, context) {
    const current = Date.parse(at());
    if (row.status !== 'live') return false;
    if (row.startsAt && Date.parse(row.startsAt) > current) return false;
    if (row.endsAt && Date.parse(row.endsAt) < current) return false;
    return matchesAudience(parseAudience(row.audience), context);
  }

  async function visible(who, { channel = null } = {}) {
    const context = await contextFor(who);
    const rows = await repo.list({ productId });
    const candidates = [];
    for (const row of rows) {
      if (!isShown(row, context)) continue;
      if (channel && !row.channels.includes(channel)) continue;
      candidates.push(row);
    }
    candidates.sort((a, b) => Number(b.pinned) - Number(a.pinned) || String(b.startsAt || b.createdAt || '').localeCompare(String(a.startsAt || a.createdAt || '')) || String(b.id).localeCompare(String(a.id)));
    const selected = [];
    for (const row of candidates) {
      let receipt = null;
      if (context.subjectId) {
        await repo.createReceipt({ productId, noticeId: row.id, subjectId: context.subjectId });
        receipt = await repo.receiptFor({ productId, noticeId: row.id, subjectId: context.subjectId });
        if (channel && receipt.dismissedAt) continue;
      }
      selected.push(publicNotice(row, receipt));
    }
    return { context, items: selected };
  }

  return {
    async list(who) {
      const { items } = await visible(who);
      return { items, unreadCount: items.filter((item) => !item.seen).length };
    },
    async active(who, { channel = null } = {}) {
      const { items } = await visible(who, { channel });
      return { items };
    },
    async mark(who, id, field) {
      if (!who?.subjectId) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
      const row = await repo.get({ productId, id });
      // 보인 공지에는 목록을 줄 때 만든 표시 줄이 있다. 그 뒤에 끝났거나 받는 사람이 바뀌어도 열어 둔 화면에서 닫고 누를 수 있다.
      const shown = row && (isShown(row, await contextFor(who)) || await repo.receiptFor({ productId, noticeId: id, subjectId: who.subjectId }));
      if (!shown) throw new ApiError(404, 'notice_not_found', '공지를 찾을 수 없어요.');
      if (field === 'dismissed_at' && !row.dismissible) throw new ApiError(409, 'notice_not_dismissible', '닫을 수 없는 공지예요.');
      await repo.markReceipt({ productId, noticeId: id, subjectId: who.subjectId, field: 'seen_at', at: at() });
      const receipt = await repo.markReceipt({ productId, noticeId: id, subjectId: who.subjectId, field, at: at() });
      return { ok: true, noticeId: id, seen: Boolean(receipt.seenAt), dismissedAt: receipt.dismissedAt || null, clickedAt: receipt.clickedAt || null };
    },
    async adminList() {
      return { items: await repo.list({ productId }) };
    },
    async create(input, actor) {
      const normalized = normalizeNotice(input);
      const id = makeId();
      const row = await repo.create({ productId, notice: { ...normalized, id, createdBy: hash(actor) } });
      await repo.audit({ productId, noticeId: id, action: 'create', actor, detail: { kind: row.kind, priority: row.priority } });
      return row;
    },
    async patch(id, input, actor) {
      const previous = await repo.get({ productId, id });
      if (!previous) throw new ApiError(404, 'notice_not_found', '공지를 찾을 수 없어요.');
      if (previous.status !== 'draft') throw new ApiError(409, 'notice_not_editable', '게시된 공지는 고칠 수 없어요.');
      if (input && typeof input === 'object') {
        const unknown = Object.keys(input).filter((key) => !NOTICE_FIELD_SET.has(key));
        if (unknown.length) {
          throw new ApiError(400, 'notice_unknown_field', '모르는 항목이 있어요: ' + unknown.join(', '));
        }
      }
      const normalized = normalizeNotice(input, previous, true);
      const changed = Object.fromEntries(Object.entries(normalized).filter(([key, value]) => {
        const before = key === 'channels' ? previous.channels : key === 'linkLabel' ? previous.linkLabel : key === 'linkPath' ? previous.linkPath : previous[key];
        return JSON.stringify(before) !== JSON.stringify(value);
      }));
      const row = await repo.patch({ productId, id, patch: changed });
      await repo.audit({ productId, noticeId: id, action: 'patch', actor, detail: { fields: Object.keys(changed) } });
      return row;
    },
    async live(id, actor) {
      const previous = await repo.get({ productId, id });
      if (!previous) throw new ApiError(404, 'notice_not_found', '공지를 찾을 수 없어요.');
      if (previous.status !== 'draft') throw new ApiError(409, 'notice_status_invalid', '게시할 수 없는 상태예요.');
      if (previous.channels.includes('banner') && !previous.endsAt) throw new ApiError(400, 'notice_banner_ends_required', '띠 공지에는 종료 시각이 필요해요.');
      const row = await repo.setStatus({ productId, id, status: 'live', at: at() });
      await repo.audit({ productId, noticeId: id, action: 'live', actor, detail: {} });
      return row;
    },
    async end(id, actor) {
      const previous = await repo.get({ productId, id });
      if (!previous) throw new ApiError(404, 'notice_not_found', '공지를 찾을 수 없어요.');
      if (previous.status === 'ended') throw new ApiError(409, 'notice_status_invalid', '이미 끝난 공지예요.');
      const row = await repo.setStatus({ productId, id, status: 'ended', at: at() });
      await repo.audit({ productId, noticeId: id, action: 'end', actor, detail: {} });
      return row;
    },
    async preview(input, actor) {
      const normalized = normalizeNotice(input);
      const tokens = parseAudience(normalized.audience);
      const subjects = await repo.candidateSubjects({ productId });
      let count = 0;
      for (const subjectId of subjects) {
        const context = await contextFor({ subjectId });
        if (matchesAudience(tokens, context)) count += 1;
      }
      return { count };
    }
  };
}

export function createNoticeHandler({ authenticate, service, productId, admin = null, fallback = null, rateLimiter = null }) {
  async function principal(request) {
    try { return parsePrincipal(await authenticate(request), productId); }
    catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, 'auth_unavailable', '로그인 연결에 문제가 생겼어요.');
    }
  }
  async function optionalPrincipal(request) {
    try { return await principal(request); }
    catch (error) { if (error.status === 401) return null; throw error; }
  }
  async function requireAdmin(request) {
    const who = await principal(request);
    if (!admin) throw new ApiError(503, 'admin_roles_unavailable', '역할 확인을 켜지 않았어요.');
    const role = await admin.roleFor(who);
    if (role !== ROLE_ADMIN) throw new ApiError(403, 'admin_forbidden', '관리자만 쓸 수 있어요.');
    return who;
  }
  function json(request) {
    try { return JSON.parse(String(request?.body || '')); }
    catch { throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.'); }
  }
  async function handle(request) {
    const path = String(request?.path || '');
    const method = String(request?.method || 'GET');
    if (!path.startsWith('/api/notices') && !path.startsWith('/api/admin/notices')) return null;
    if (path === '/api/notices' && method === 'GET') {
      return { status: 200, body: await service.list(await optionalPrincipal(request)), headers: NO_STORE };
    }
    if (path === '/api/notices/active' && method === 'GET') {
      const channel = request?.query?.get('channel');
      if (channel && !['banner','inbox'].includes(String(channel))) throw new ApiError(400, 'notice_channel_invalid', '채널을 확인해 주세요.');
      return { status: 200, body: await service.active(await optionalPrincipal(request), { channel: channel || null }), headers: NO_STORE };
    }
    const receipt = /^\/api\/notices\/([^/]+)\/(seen|dismiss|click)$/.exec(path);
    if (receipt) {
      if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const field = { seen: 'seen_at', dismiss: 'dismissed_at', click: 'clicked_at' }[receipt[2]];
      const who = await principal(request);
      await rateRequest(rateLimiter, { productId, scope: 'self-write', subjectId: who.subjectId, ...REQUEST_RATE_LIMITS.selfWrite });
      return { status: 200, body: await service.mark(who, receipt[1], field), headers: NO_STORE };
    }
    if (path === '/api/admin/notices') {
      if (method === 'GET') return { status: 200, body: await service.adminList(await requireAdmin(request)), headers: NO_STORE };
      if (method === 'POST') {
        const who = await requireAdmin(request);
        return { status: 201, body: await service.create(json(request), who.subjectId), headers: NO_STORE };
      }
      throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    }
    const adminItem = /^\/api\/admin\/notices\/([^/]+)(?:\/(live|end|preview))?$/.exec(path);
    if (adminItem) {
      const who = await requireAdmin(request);
      const id = adminItem[1];
      const action = adminItem[2];
      if (action === 'preview') {
        if (method !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
        return { status: 200, body: await service.preview(json(request), who.subjectId), headers: NO_STORE };
      }
      if (action === 'live' || action === 'end') {
        if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
        return { status: 200, body: await service[action](id, who.subjectId), headers: NO_STORE };
      }
      if (method !== 'PATCH') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      return { status: 200, body: await service.patch(id, json(request), who.subjectId), headers: NO_STORE };
    }
    return null;
  }
  return async (request) => {
    try {
      const response = await handle(request);
      if (response) return response;
      return fallback ? await fallback(request) : { status: 404, body: { error: { code: 'not_found', message: '요청을 찾을 수 없어요.' } }, headers: NO_STORE };
    } catch (error) {
      if (error instanceof ApiError) return { status: error.status, body: { error: { code: error.code, message: error.message, ...(error.details || {}) } }, headers: error.code === 'rate_limited' ? retryAfterHeaders(NO_STORE, error) : NO_STORE };
      console.error('[lovetree-notices] request failed', { path: request?.path, method: request?.method });
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: NO_STORE };
    }
  };
}
