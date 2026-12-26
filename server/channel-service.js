// #3213 내 채널. 따라가기·그만·다 봤음·알림은 한 길에서 받고, 늘 지금 목록을 돌려준다.
// 유튜브는 channel-feed 한 곳에서만 읽는다. 읽는 동안 저장소 연결을 붙잡지 않는다.
import { ApiError } from './errors.js';
import { parsePrincipal } from './principal.js';
import { rateRequest, retryAfterHeaders, REQUEST_RATE_LIMITS, trustedClientIp } from './rate-limit.js';
import { applyKeep } from './channel-keep.js';
import { CHAN_ID } from './channel-feed.js';

const NO_STORE = { 'cache-control': 'no-store, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff' };
const EVERY = 1800;
const DAY = 86400;
const CAP = 100;
const ASK_LIMIT = 20;
const BODY_BYTES = 4000;

const empty = () => ({ reading: 0, chans: [], videos: [], alert: false, fresh: 0, added: '' });
const missingTable = (error) => error?.code === '42P01';

export function createChannelService({ repo, reader, productId, now = () => Date.now(), every = EVERY } = {}) {
  if (!repo || !reader || !productId) throw new Error('channel service needs repo, reader, productId');
  const flights = new Map();
  const asks = new Map();
  const nowSec = () => Math.floor(now() / 1000);
  function once(id, fn) {
    const hit = flights.get(id);
    if (hit) return hit;
    const job = Promise.resolve().then(fn).finally(() => { if (flights.get(id) === job) flights.delete(id); });
    flights.set(id, job);
    return job;
  }
  function gate(subjectId) {
    const at = nowSec();
    const prev = (asks.get(subjectId) || []).filter((t) => t > at - 60);
    if (prev.length >= ASK_LIMIT) throw new ApiError(429, 'channel_busy', '잠시 뒤에 다시 해 주세요.');
    prev.push(at);
    asks.set(subjectId, prev);
  }
  async function readChannel(channelId) {
    return once(channelId, async () => {
      const peek = await repo.getChannel(productId, channelId);
      const at = nowSec();
      if (peek && peek.ok && peek.read > at - every) return { bad: false, skipped: true };
      let title = '', rows = null, failed = false;
      try {
        const got = await reader.feed(channelId);
        title = got.title || '';
        rows = got.rows;
      } catch { failed = true; }
      const existing = peek ? await repo.videosOf(productId, channelId) : [];
      const emptyKept = !failed && Array.isArray(rows) && rows.length === 0 && existing.some((row) => !row.gone);
      if (failed || emptyKept) {
        const fails = peek?.fails || 0;
        if (fails % 12 === 11 && await reader.gone(channelId)) rows = null;
        else {
          if (peek) await repo.touchFail(productId, channelId, { read: at - every + Math.min(300, Math.floor(every / 2)), fails: fails + 1 });
          return { bad: true };
        }
      }
      const kept = applyKeep(existing, rows, at);
      await repo.writeState(productId, channelId, {
        title, read: at, ok: kept.ok !== false, fails: 0, videos: kept.videos
      });
      return { bad: false };
    });
  }
  async function look(subjectId, text) {
    gate(subjectId);
    let channelId = null;
    try { channelId = await reader.idOf(text); } catch { channelId = null; }
    if (!channelId || !CHAN_ID.test(channelId)) return null;
    const peek = await repo.getChannel(productId, channelId);
    if (peek && peek.ok && peek.read > nowSec() - every) return { id: channelId, title: peek.title };
    const result = await readChannel(channelId);
    if (!result.bad) {
      const again = await repo.getChannel(productId, channelId);
      return { id: channelId, title: again?.title || peek?.title || '' };
    }
    if (peek?.ok) return { id: channelId, title: peek.title };
    if (await reader.gone(channelId)) return null;
    throw new ApiError(503, 'channel_unread', '지금 유튜브가 새 영상 목록을 안 주고 있어요. 조금 뒤에 다시 해 주세요.');
  }
  async function snapshot(subjectId, added = '') {
    const at = nowSec();
    const follows = await repo.followsOf(productId, subjectId);
    const chans = [];
    const videos = [];
    for (const follow of follows) {
      const rows = (await repo.videosOf(productId, follow.id)).filter((row) => !row.gone && row.up);
      rows.sort((a, b) => b.up - a.up);
      const fresh = rows.map((row) => row.first > follow.at + 2 && row.first > follow.seen && row.up > follow.at - 3600);
      chans.push({
        id: follow.id, at: follow.at * 1000, title: follow.title || follow.id, n: fresh.filter(Boolean).length,
        top: rows[0]?.id || '', up: rows[0] ? rows[0].up * 1000 : 0, ok: !!follow.ok
      });
      rows.forEach((row, i) => videos.push({
        id: row.id, title: row.title, up: row.up * 1000, found: row.first * 1000,
        vertical: !!row.tall, chan: follow.id, fresh: fresh[i]
      }));
    }
    videos.sort((a, b) => b.up - a.up);
    const alert = await repo.getAlert(productId, subjectId);
    return {
      reading: follows.filter((row) => row.read <= at - every).length,
      chans, videos, alert: !!(alert && alert.on), fresh: chans.reduce((sum, row) => sum + row.n, 0), added
    };
  }
  function kick(list) {
    const at = nowSec();
    for (const row of list) {
      if (row.read <= at - every) void readChannel(row.id).catch(() => {});
    }
  }
  return {
    readChannel,
    async settle() { await Promise.all([...flights.values()]); },
    async view({ subjectId, body = {}, added = '' }) {
      if (!subjectId) return empty();
      try {
        const list = await snapshot(subjectId, added);
        if (body.seen === true) await repo.markSeen(productId, subjectId, nowSec());
        kick(await repo.followsOf(productId, subjectId));
        return list;
      } catch (error) {
        if (missingTable(error)) {
          if (body.seen === true || body.url || body.off != null || Object.hasOwn(body, 'alert')) {
            throw new ApiError(503, 'channel_unavailable', '잠시 저장할 수 없어요.');
          }
          return empty();
        }
        throw error;
      }
    },
    async act({ subjectId, body }) {
      if (!subjectId) throw new ApiError(401, 'auth_required', '로그인이 필요해요.');
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'invalid_channel', '채널 요청을 확인해 주세요.');
      let added = '';
      try {
        if (body.url != null && body.url !== '') {
          if (typeof body.url !== 'string') throw new ApiError(400, 'invalid_channel', '채널 주소를 확인해 주세요.');
          const got = await look(subjectId, body.url);
          if (!got) throw new ApiError(404, 'channel_not_found', '유튜브 채널 주소인지 확인해 주세요.');
          added = got.id;
          if (!await repo.following(productId, subjectId, got.id)) {
            if (await repo.followCount(productId, subjectId) >= CAP) {
              if (await repo.followerCount(productId, got.id) === 0) await repo.deleteChannel(productId, got.id);
              throw new ApiError(413, 'channel_cap', '채널은 100개까지 따라갈 수 있어요.');
            }
            await repo.addFollow(productId, subjectId, got.id, got.title, nowSec());
          }
        }
        if (body.off != null) {
          if (typeof body.off !== 'string' || !CHAN_ID.test(body.off)) throw new ApiError(400, 'invalid_channel', '채널을 확인해 주세요.');
          await repo.removeFollow(productId, subjectId, body.off);
          if (await repo.followerCount(productId, body.off) === 0) await repo.deleteChannel(productId, body.off);
        }
        if ('alert' in body) {
          if (typeof body.alert !== 'boolean') throw new ApiError(400, 'invalid_channel', '알림을 확인해 주세요.');
          await repo.setAlert(productId, subjectId, body.alert, nowSec());
        }
        return await this.view({ subjectId, body, added });
      } catch (error) {
        if (error instanceof ApiError) throw error;
        if (missingTable(error)) throw new ApiError(503, 'channel_unavailable', '잠시 저장할 수 없어요.');
        throw error;
      }
    },
    async digest({ subjectId, after = null }) {
      try {
        const alert = await repo.getAlert(productId, subjectId);
        if (!alert?.on || !alert.last) return null;
        if (after && Date.parse(after) >= alert.last * 1000) return null;
        const fresh = await repo.freshBetween(productId, subjectId, alert.last - DAY, alert.last);
        if (!fresh.count) return null;
        return {
          id: 'channel|' + alert.last, kind: 'channel', lastAt: new Date(alert.last * 1000).toISOString(),
          count: fresh.count, momentId: fresh.videoId, targetKind: '', shareId: '', treeId: '', aiCount: 0
        };
      } catch (error) {
        if (missingTable(error)) return null;
        throw error;
      }
    },
    async daily() {
      const at = nowSec();
      const members = await repo.alertDue(productId, at - DAY);
      let noted = 0;
      for (const member of members) {
        for (const channelId of await repo.channelIds(productId, member.subjectId)) {
          const peek = await repo.getChannel(productId, channelId);
          if (!peek || peek.read <= at - DAY) await readChannel(channelId);
        }
        const fresh = await repo.freshBetween(productId, member.subjectId, member.last || 0, at + 1);
        if (fresh.count > 0) {
          await repo.setAlert(productId, member.subjectId, true, at);
          noted += 1;
        }
      }
      const orphans = await repo.dropOrphans(productId);
      return { members: members.length, noted, orphans };
    }
  };
}

function jsonBody(request) {
  if (!String(request?.headers?.['content-type'] || '').toLowerCase().startsWith('application/json')) {
    throw new ApiError(415, 'unsupported_media_type', 'JSON 요청만 사용할 수 있어요.');
  }
  const raw = typeof request.body === 'string' ? request.body : String(request.body || '');
  if (Buffer.byteLength(raw, 'utf8') > BODY_BYTES) throw new ApiError(413, 'channel_too_large', '보내는 값이 너무 커요.');
  try { return JSON.parse(raw); }
  catch { throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.'); }
}

export function createChannelHandler({ authenticate, service, productId, rateLimiter = null, allowedOrigins = [], clientIpTrusted = false }) {
  async function principal(request) {
    try { return parsePrincipal(await authenticate(request), productId); }
    catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, 'auth_unavailable', '로그인 연결에 문제가 생겼어요.');
    }
  }
  function requireOrigin(request) {
    const origin = String(request?.headers?.origin || '');
    const allowed = typeof allowedOrigins === 'function' ? allowedOrigins(origin) === true : Array.isArray(allowedOrigins) && allowedOrigins.includes(origin);
    if (!origin || !allowed) throw new ApiError(403, 'origin_forbidden', '허용되지 않은 요청 출처예요.');
  }
  async function handle(request) {
    if (String(request?.path || '') !== '/api/v5/channels') throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
    const method = String(request?.method || 'GET').toUpperCase();
    const limit = (name) => ({ productId, scope: name, clientIp: trustedClientIp(request, clientIpTrusted), ...REQUEST_RATE_LIMITS[name] });
    if (method === 'GET') {
      let who = null;
      try { who = await principal(request); } catch (error) {
        if (error instanceof ApiError && (error.status === 401 || error.code === 'auth_required' || error.code === 'unauthenticated')) return { status: 200, body: empty(), headers: NO_STORE };
        throw error;
      }
      await rateRequest(rateLimiter, { ...limit('v5ChannelRead'), subjectId: who.subjectId });
      return { status: 200, body: await service.view({ subjectId: who.subjectId }), headers: NO_STORE };
    }
    if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    const who = await principal(request);
    requireOrigin(request);
    await rateRequest(rateLimiter, { ...limit('v5ChannelWrite'), subjectId: who.subjectId });
    const body = jsonBody(request);
    const readOnly = !['url', 'off', 'seen', 'alert'].some((key) => key in body && body[key] !== '' && body[key] != null);
    return { status: 200, body: await (readOnly ? service.view({ subjectId: who.subjectId, body }) : service.act({ subjectId: who.subjectId, body })), headers: NO_STORE };
  }
  return async (request) => {
    try { return await handle(request); }
    catch (error) {
      if (error instanceof ApiError) {
        return { status: error.status, body: { error: { code: error.code, message: error.message, ...(error.details || {}) } }, headers: retryAfterHeaders(NO_STORE, error) };
      }
      console.error('[lovetree-channel] request failed', { path: request?.path, method: request?.method });
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: NO_STORE };
    }
  };
}
