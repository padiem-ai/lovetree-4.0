// #3376 춤 묶음 읽기(디자인 11판 dance/send.js 와 같은 모양): 앞머리 길이(4바이트) · 앞머리(JSON) · 관절의 자리(Int16) · 손(Int8). 통째로 gzip 이다.
// 움직임 숫자 · 캐릭터 · 영상 번호만 받는다. 숫자의 길이가 앞머리와 꼭 맞아야 하고, 앞머리는 아는 칸만 골라 다시 묶는다.
// 그래서 영상 · 소리 · 그림 · 긴 글이 함께 들어오지 못한다.
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import { ApiError } from './errors.js';
import { isPlainObject } from './v5-member-post.js';

export const V5_DANCE_LIMITS = Object.freeze({ packed: 2_500_000, open: 16 * 1024 * 1024, head: 32 * 1024, people: 8, fps: 60, seconds: 600, joints: 40, hand: 42, name: 40, perMember: 20, bytesPerMember: 20_000_000 });
const inflate = promisify(gunzip), deflate = promisify(gzip);
const bad = () => new ApiError(400, 'invalid_dance', '춤을 읽을 수 없어요.');
const tooBig = () => new ApiError(413, 'dance_too_large', '춤이 너무 커요. 사람 수를 줄이거나 짧게 배워 주세요.');
const VIDEO = /^[A-Za-z0-9_-]{11}$/, WORD = /^[A-Za-z0-9_.#-]{0,40}$/, KEY = /^[A-Za-z0-9_]{1,24}$/;
const META = ['fps', 'T', 'J', 'hand', 't0', 'dur', 'box', 'at', 'who', 'off', 'h'];

/** 숫자 · 참거짓 · 짧은 이름표만 남긴다. 문장과 그림은 이름표가 될 수 없다. */
function plain(value, depth = 0) {
  if (value === undefined || value === null || typeof value === 'boolean') return value ?? null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') { if (!WORD.test(value)) throw bad(); return value; }
  if (depth > 3) throw bad();
  if (Array.isArray(value)) return value.map(item => plain(item, depth + 1));
  const entries = Object.entries(value);
  if (entries.length > 60 || entries.some(([key]) => !KEY.test(key))) throw bad();
  return Object.fromEntries(entries.map(([key, item]) => [key, plain(item, depth + 1)]));
}
const whole = (value, from, to) => { if (!Number.isInteger(value) || value < from || value > to) throw bad(); return value; };
function metaOf(raw) {
  if (!isPlainObject(raw) || !Array.isArray(raw.J) || !raw.J.length || raw.J.length > V5_DANCE_LIMITS.joints) throw bad();
  if (!(raw.fps >= 1 && raw.fps <= V5_DANCE_LIMITS.fps)) throw bad();
  whole(raw.T, 1, Math.ceil(raw.fps * V5_DANCE_LIMITS.seconds));
  return Object.fromEntries(META.filter(key => raw[key] !== undefined).map(key => [key, key === 'h' ? raw.h === true : plain(raw[key])]));
}

/** z(base64) 와 이름 · 영상 → { packed, people, digest }. 받은 것이 아니라 다시 묶은 것을 저장한다. */
export async function readDance({ z, name, video }) {
  if (typeof z !== 'string' || !z || !/^[A-Za-z0-9+/]+={0,2}$/.test(z)) throw bad();
  if (z.length > Math.ceil(V5_DANCE_LIMITS.packed / 3) * 4) throw tooBig();
  if (typeof video !== 'string' || (video && !VIDEO.test(video))) throw bad();
  let raw;
  try { raw = await inflate(Buffer.from(z, 'base64'), { maxOutputLength: V5_DANCE_LIMITS.open }); }
  catch (error) { throw error?.code === 'ERR_BUFFER_TOO_LARGE' ? tooBig() : bad(); }
  const size = raw.length >= 4 ? raw.readUInt32BE(0) : 0;
  if (size < 2 || size > V5_DANCE_LIMITS.head || 4 + size > raw.length) throw bad();
  let head;
  try { head = JSON.parse(raw.toString('utf8', 4, 4 + size)); } catch { throw bad(); }
  if (!isPlainObject(head) || head.v !== 1 || !Array.isArray(head.all)) throw bad();
  whole(head.all.length, 1, V5_DANCE_LIMITS.people);
  const all = head.all.map(metaOf), numbers = raw.subarray(4 + size);
  if (numbers.length !== all.reduce((sum, m) => sum + m.T * (m.J.length * 6 + (m.h ? V5_DANCE_LIMITS.hand : 0)), 0)) throw bad();
  if (head.cast !== undefined && head.cast !== null && !isPlainObject(head.cast)) throw bad();
  if (head.looks !== undefined && (!Array.isArray(head.looks) || head.looks.length > V5_DANCE_LIMITS.people)) throw bad();
  // 꾸민 캐릭터는 번호와 고른 값만 둔다. 붙인 이름과 작은 그림은 버린다.
  const looks = (head.looks || []).map(look => { if (!isPlainObject(look) || !isPlainObject(look.look ?? {})) throw bad(); return { id: plain(look.id), look: plain(look.look ?? {}) }; });
  const body = { yt: video, cast: plain(head.cast), looks, all };
  const top = Buffer.from(JSON.stringify({ v: 1, name, ...body })), length = Buffer.alloc(4);
  length.writeUInt32BE(top.length);
  const packed = await deflate(Buffer.concat([length, top, numbers]));
  if (packed.length > V5_DANCE_LIMITS.packed) throw tooBig();
  return { packed, people: all.length, digest: createHash('sha256').update(JSON.stringify(body)).update(numbers).digest('base64url') };
}
