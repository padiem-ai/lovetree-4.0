// #3135: 공개 순위 · 순간 찾기 · 공개 순간이 함께 쓰는 공개 트리. 바뀐 사람의 기록만 다시 읽는다.
// 매 물음마다 사람별 표식(기록과 메모가 바뀌면 달라진다)을 새로 읽어 견주고, 표식이 같을 때만 전에 만든 것을 쓴다.
// 여기 두는 것은 누구에게나 같은 공개 투영뿐이다. 볼 수 있는 트리인지(나만 보기 · 거둔 공유 · 차단 · 운영 숨김)와
// 보는 사람의 가림 · 마음은 부르는 쪽이 매번 새로 고른 목록으로 가린다.
import { readStoredDocument } from './workspace-service.js';
import { readStoredTree } from './workspace-stored.js';
import { projectSharedTreeFromScan } from './share-service.js';
import { isVerticalMoment, youtubeIdFrom } from '../public/v41/youtube-id.mjs';
import { isChannelLikeArtist, parseTag, tagKey } from '../public/v41/tags.mjs';

const MAX_MOMENTS = 120_000;
const BATCH_MOMENTS = 5_000; // 한 질의로 읽는 양. 고른 트리의 순간 수로 어림한다.
const SLICE_MS = 40;
const clock = () => performance.now();
const breathe = () => new Promise(resolve => setImmediate(resolve));

// 순간의 가수 꼬리표를 [키, 이름]으로 돌려준다(순간마다 한 번, 채널 같은 이름은 뺀다).
export function artistTagsOf(keywords) {
  const found = new Map();
  for (const raw of Array.isArray(keywords) ? keywords : []) {
    const parsed = parseTag(raw);
    if (!parsed || parsed.kindId !== 'artist' || isChannelLikeArtist(parsed.value)) continue;
    const key = tagKey(parsed.value);
    if (!found.has(key)) found.set(key, parsed.value);
  }
  return [...found];
}

export const searchLow = value => String(value || '').normalize('NFKC').toLowerCase();
export const searchField = text => ({ text, flat: searchLow(text).replace(/\s+/g, '') });
// 찾기에 쓰는 글은 처음 찾을 때 한 번만 다듬어 둔다.
class PublicMoment {
  #find = null;
  constructor(moment) {
    this.moment = moment;
    this.videoId = youtubeIdFrom(moment.url || moment.externalUrl || '');
    this.vertical = isVerticalMoment(moment);
    this.artists = artistTagsOf(moment.keywords);
  }
  get find() {
    if (!this.#find) {
      const { note, title, keywords, mediaMetadata } = this.moment;
      this.#find = {
        note: searchField(String(note || '')),
        tags: searchField((Array.isArray(keywords) ? keywords : []).filter(value => typeof value === 'string').join(' ')),
        titles: searchField((String(title || '') + ' ' + String(mediaMetadata?.title || '')).trim())
      };
    }
    return this.#find;
  }
}

// 공개 트리 하나의 투영과 순간마다 되풀이해 쓰는 값. 여럿이 나눠 쓰므로 받은 쪽은 고치지 않는다.
export function publicEntry(scan, share, hidden) {
  const { tree, omittedPrivateMedia } = projectSharedTreeFromScan(scan, share.treeId, share.shareId, hidden?.size ? hidden : null, null, share.mode === 'video');
  const moments = tree.moments.map(moment => new PublicMoment(moment)), ids = new Set(tree.moments.map(moment => moment.id));
  return { tree, treeTitle: String(tree.title || ''), omittedPrivateMedia, moments, has: id => ids.has(id) };
}

// 볼 트리 하나만 검사한다. 바로 읽지 못하는 드문 트리는 같은 번호의 뒤쪽 사본까지 보는 전체 읽기로 넘긴다(공개 읽기와 같은 규칙).
function scanOfTree(doc, treeId) {
  const found = readStoredTree(doc, treeId);
  return found.status === 'ok' ? { state: { trees: [found.tree] } } : readStoredDocument(doc);
}

// 표식을 읽을 수 없는 저장소(시험용 메모리)에서는 null 이다. 부르는 쪽은 전처럼 문서를 읽는다.
export function createOpenTrees({ workspaceRepo, productId }) {
  if (typeof workspaceRepo?.publicMarks !== 'function' || typeof workspaceRepo?.loadMarked !== 'function') return null;
  return createPublicTrees({ workspaceRepo, productId, readTree: scanOfTree, project: publicEntry });
}

export const publicTreeKey = share => share.subjectId + '\0' + share.treeId;

export function createPublicTrees({ workspaceRepo, productId, readTree, project, maxMoments = MAX_MOMENTS, pause = breathe }) {
  const owners = new Map(); // subjectId -> { mark, weight, trees: Map(자리 -> { version, value, weight }) }. 앞쪽이 오래 쓰지 않은 것이다.
  const loading = new Map(); // 지금 읽고 있는 트리 -> 끝나는 때
  let total = 0;

  const placeOf = share => share.treeId + '\0' + share.shareId + '\0' + (share.mode === 'video' ? 'video' : 'memo');
  function forget(subjectId) {
    const owner = owners.get(subjectId);
    if (owner) { owners.delete(subjectId); total -= owner.weight; }
  }
  function keep(want, mark, value) {
    const { subjectId } = want.share;
    if (owners.get(subjectId)?.mark !== mark) { forget(subjectId); owners.set(subjectId, { mark, weight: 0, trees: new Map() }); }
    const owner = owners.get(subjectId), weight = 1 + (value?.moments.length || 0), change = weight - (owner.trees.get(want.place)?.weight || 0);
    owner.trees.set(want.place, { version: want.version, value, weight });
    owner.weight += change; total += change;
    for (const oldest of owners.keys()) {
      if (total <= maxMoments || oldest === subjectId) break;
      forget(oldest);
    }
  }
  function batchesOf(wants) {
    const jobs = new Map();
    for (const want of wants) {
      const { subjectId, momentCount } = want.share, job = jobs.get(subjectId) || { subjectId, moments: 0, wants: [] };
      job.wants.push(want); job.moments += Number(momentCount) || 1; jobs.set(subjectId, job);
    }
    const batches = [];
    let size = Infinity;
    for (const job of jobs.values()) {
      if (size + job.moments > BATCH_MOMENTS) { batches.push([]); size = 0; }
      batches.at(-1).push(job); size += job.moments;
    }
    return batches;
  }
  const fetchDocs = batch => workspaceRepo.loadMarked({ productId, subjectIds: batch.map(job => job.subjectId) });
  async function load(wants) {
    const batches = batchesOf(wants);
    let started = clock(), ahead = fetchDocs(batches[0]);
    for (let at = 0; at < batches.length; at += 1) {
      const docs = await ahead;
      // 이 묶음을 푸는 동안 다음 묶음을 읽어 둔다.
      if (batches[at + 1]) { ahead = fetchDocs(batches[at + 1]); ahead.catch(() => {}); }
      for (const job of batches[at]) {
        const stored = docs.get(job.subjectId);
        for (const want of job.wants) {
          want.value = null;
          if (!stored) continue;
          try { want.value = project(readTree(stored.doc, want.share.treeId), want.share, want.hidden); } catch { want.value = null; } // 문서에서 사라진 트리는 없는 것으로 본다.
          keep(want, stored.mark, want.value);
        }
        // 사람마다 비켜 주면 바쁠 때 돌아오는 데 더 걸린다. 일한 시간이 찼을 때만 다른 요청을 받는다.
        if (clock() - started > SLICE_MS) { await pause(); started = clock(); }
      }
    }
  }

  // shares 의 공개 투영을 publicTreeKey 로 찾는 Map 으로 돌려준다. 읽을 수 없는 트리는 null 이다.
  // 돌려주는 값은 늘 이 물음이 온 뒤에 읽은 기록이거나, 이 물음이 온 뒤에 표식이 그대로인 것을 확인한 기록이다.
  async function read(shares, hiddenByTree) {
    const out = new Map();
    let wants = shares.map(share => {
      const key = publicTreeKey(share), hidden = hiddenByTree?.get(key) || null, place = placeOf(share);
      const version = hidden?.size ? JSON.stringify([...hidden].map(String).sort()) : '';
      return { key, share, hidden, place, version, name: share.subjectId + '\0' + place + '\0' + version };
    });
    for (let turn = 0; wants.length; turn += 1) {
      const known = [...new Set(wants.map(want => want.share.subjectId).filter(id => owners.has(id)))];
      const marks = known.length ? await workspaceRepo.publicMarks({ productId, subjectIds: known }) : new Map();
      const asked = new Set(known), mine = [], others = [];
      for (const want of wants) {
        const { subjectId } = want.share, owner = owners.get(subjectId), slot = owner?.trees.get(want.place);
        if (asked.has(subjectId) && !marks.has(subjectId)) { forget(subjectId); out.set(want.key, null); continue; }
        if (asked.has(subjectId) && slot?.version === want.version && marks.get(subjectId) === owner.mark) {
          owners.delete(subjectId); owners.set(subjectId, owner); // 가장 최근에 쓴 것으로 옮긴다.
          out.set(want.key, slot.value);
        } else if (turn === 0 && loading.has(want.name)) others.push(want);
        else mine.push(want);
      }
      if (mine.length) {
        const work = load(mine);
        for (const want of mine) loading.set(want.name, work);
        try { await work; }
        finally { for (const want of mine) if (loading.get(want.name) === work) loading.delete(want.name); }
        for (const want of mine) out.set(want.key, want.value);
      }
      // 남이 먼저 읽기 시작한 것은 끝나기를 기다린 뒤, 그사이 바뀌지 않았는지 표식으로 확인하고 쓴다.
      await Promise.all([...new Set(others.map(want => loading.get(want.name)).filter(Boolean))].map(work => work.catch(() => {})));
      wants = others;
    }
    return out;
  }
  // 이미 볼 수 있다고 확인한 공유 하나.
  const one = async (share, hidden = null) => { const key = publicTreeKey(share); return (await read([share], new Map([[key, hidden]]))).get(key); };
  return { read, one, stats: () => ({ owners: owners.size, moments: total }) };
}
