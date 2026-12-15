import { parseMomentLink, MAX_URL_LENGTH } from '../media-rules.mjs';
import { MAX_TRASH_BYTES, MAX_TRASH_ITEM_BYTES, momentRecords, pathRecord } from '../trash-records.mjs';
import { addMoment, createPath, removeMoment, latestMomentId, linksOf, MAX_LINKS, MAX_MOMENTS, relatedMoments, startFromUrl, validateMomentInput } from '../domain.mjs';
import { findSameVideoInTree, isSameMoment } from '../quick-intake.mjs';
import { isVisitMode } from '../visit-mode.mjs';
import { displayTreeTitle } from '../tree-name.mjs';
import { writeCopy } from './tool-write-copy.mjs';

function requireThat(condition, message) {
  if (!condition) throw new Error(message);
}

// Keep the picker ordinal in the preview; different records can have identical visible titles.
const numbered = (index, text) => `${index + 1}. ${text}`;

function fields(doc, form, copy) {
  function field(tag, name, caption, options) {
    const label = doc.createElement('label');
    label.className = 'lt-a2ui-textfield';
    label.textContent = caption;
    const input = doc.createElement(tag);
    Object.assign(input, { name, autocomplete: 'off' }, options);
    label.append(input);
    form.append(label);
    return input;
  }
  function choose(name, caption, items, { label = item => item.title, initial = '' } = {}) {
    const filter = items.length > 100 ? field('input', 'filter', copy.filter, { type: 'search' }) : null;
    const control = field('select', name, caption, { required: true });
    const option = (value, textContent) => {
      const el = doc.createElement('option');
      el.value = value;
      el.textContent = textContent;
      control.append(el);
    };
    function populate() {
      const query = filter?.value.trim().toLowerCase() || '';
      control.replaceChildren();
      option('', copy.choose);
      let count = 0;
      const selected = initial && !query ? items.findIndex(item => item.id === initial) : -1;
      if (selected >= 0) {
        option(initial, numbered(selected, label(items[selected])));
        count++;
      }
      for (const [index, item] of items.entries()) {
        if (index === selected) continue;
        const text = numbered(index, label(item));
        if (query && !text.toLowerCase().includes(query)) continue;
        option(item.id, text);
        if (++count === 100) break;
      }
      if (!count) control.children[0].textContent = copy.noMatches;
      control.value = selected >= 0 ? initial : '';
    }
    filter?.addEventListener('input', populate);
    populate();
    return control;
  }
  return { field, choose, form, doc };
}

function edit({ field, moment, selection, copy }) {
  const title = field('input', 'title', copy.title, { required: true, value: moment.title, maxLength: 80 });
  const note = field('textarea', 'note', copy.note, { value: moment.note, rows: 3, maxLength: 500 });
  // editMoment validates a whole input. Preserve the URL, range, emotion, date and parent relation;
  // leave cached media and board-only fields alone.
  const { url, date, emotion, relation, startSeconds, endSeconds } = moment;
  const original = { url, date, emotion, relation, title: moment.title, note: moment.note };
  if (startSeconds != null) original.startSeconds = startSeconds;
  if (endSeconds != null) original.endSeconds = endSeconds;
  return () => {
    const input = { ...original, title: title.value.trim(), note: note.value.trim() };
    requireThat(input.title && input.title.length <= 80 && input.note.length <= 500, copy.invalidText);
    const changes = ['title', 'note'].filter(key => input[key] !== original[key]);
    requireThat(changes.length, copy.unchanged);
    const summary = changes.map(key => `${copy[key]}: ${original[key] || copy.empty} → ${input[key] || copy.empty}`).join('\n');
    return { summary, action: 'edit', input, reverse: () => ['edit', original, selection] };
  };
}

function link({ choose, tree, moment, selection, copy }) {
  const linked = new Set(relatedMoments(tree, moment.id).map(item => item.id));
  const candidates = tree.moments.filter(item => item.id !== moment.id && !linked.has(item.id));
  requireThat(candidates.length, copy.needLink);
  const other = choose('targetId', copy.link, candidates);
  return () => {
    const target = candidates.find(item => item.id === other.value);
    requireThat(target, copy.needLink);
    requireThat(linksOf(moment).length < MAX_LINKS && linksOf(target).length < MAX_LINKS, copy.linkLimit);
    const input = { targetId: target.id };
    return { summary: `${copy.link}: ${moment.title} ↔ ${numbered(candidates.indexOf(target), target.title)}`, action: 'link', input,
      reverse: () => ['unlink', input, selection] };
  };
}

function move({ choose, trees, tree, moment, selection, copy }) {
  // organizeMoments also removes a tree if its last moment moves. A card never authorizes that.
  requireThat(tree.moments.length > 1, copy.last);
  const candidates = trees.filter(item => item.id !== tree.id && item.moments.length < MAX_MOMENTS);
  requireThat(candidates.length, copy.needTree);
  const destination = choose('toTreeId', copy.destination, candidates, { label: item => displayTreeTitle(item.title) });
  return () => {
    const target = candidates.find(item => item.id === destination.value);
    requireThat(target && !target.moments.some(item => item.id === moment.id), copy.needTree);
    const duplicate = target.moments.some(item => isSameMoment(item, moment));
    const summary = `${copy.destination}: ${numbered(candidates.indexOf(target), displayTreeTitle(target.title))}\n${copy.detach}${duplicate ? `\n${copy.duplicate}` : ''}`;
    const input = { mode: 'move', momentIds: [moment.id], toTreeIds: [target.id] };
    return { summary, action: 'organizeMoments', input,
      reverse: ({ record }) => ['undoOrganize', { record }, selection] };
  };
}

function add({ field, choose, tree, moment, member, model, copy }) {
  requireThat(tree.moments.length && tree.moments.length < MAX_MOMENTS, copy.noRoom);
  const parent = moment ? null : choose('parentId', copy.after, tree.moments, { initial: latestMomentId(tree) });
  const url = field('input', 'url', copy.url, { type: 'url', inputMode: 'url', required: true, maxLength: MAX_URL_LENGTH });
  return () => {
    const after = moment || tree.moments.find(item => item.id === parent.value);
    requireThat(after, copy.choose);
    const info = parseMomentLink(url.value);
    requireThat(info.openUrl, copy.badUrl);
    let input;
    try {
      const startSeconds = startFromUrl(info.original);
      input = validateMomentInput({ url: info.original, platform: info.kind, videoId: info.videoId,
        ...(startSeconds === null ? {} : { startSeconds }) });
    } catch { throw new Error(copy.badUrl); }
    const selection = { treeId: tree.id, momentId: after.id };
    checkTrash(member, selection, copy, model, { newMoment: input });
    const duplicate = findSameVideoInTree(tree, input.url);
    const summary = `${copy.after}: ${numbered(tree.moments.indexOf(after), after.title)} → ${input.title}\n${input.url}${duplicate ? `\n${copy.duplicate}` : ''}`;
    return { summary, action: 'add', selection, input, reverse: added => ['delete', {}, added] };
  };
}

function path({ doc, form, field, choose, tree, moment, selection, member, model, copy }) {
  requireThat(tree.moments.length >= 2, copy.needPath);
  const title = field('input', 'title', copy.pathTitle, { required: true, maxLength: 100 });
  const picker = choose('momentIds', copy.order, tree.moments);
  picker.required = false;
  const order = new Map();
  function append(item) {
    order.set(item.id, numbered(tree.moments.indexOf(item), item.title));
  }
  if (moment) append(moment);
  const list = doc.createElement('div');
  list.setAttribute('aria-live', 'polite');
  const remove = doc.createElement('button');
  Object.assign(remove, { type: 'button', name: 'removeLast', textContent: copy.removeLast, className: 'lt-a2ui-button' });
  form.append(list, remove);
  const sequence = () => [...order.values()].join(' → ');
  function paint() {
    list.textContent = sequence();
    remove.disabled = order.size <= (moment ? 1 : 0);
    picker.value = '';
  }
  picker.addEventListener('change', () => {
    const next = tree.moments.find(item => item.id === picker.value);
    if (next) append(next);
    paint();
  });
  remove.addEventListener('click', () => {
    if (!remove.disabled) order.delete([...order.keys()].at(-1));
    paint();
  });
  paint();
  return () => {
    const text = title.value.trim();
    requireThat(text && text.length <= 100 && !/^(undefined|null)$/i.test(text), copy.needTitle);
    requireThat(order.size >= 2, copy.needPath);
    const input = { title: text, public: false, momentIds: [...order.keys()] };
    checkTrash(member, selection, copy, model, { newPath: input });
    return { summary: `${copy.privatePath}: ${text}\n${sequence()}`, action: 'pathCreate', input,
      reverse: added => ['pathRemove', { pathId: added.pathId }, added] };
  };
}

function fitsTrash(model, record) {
  // 서버가 붙이는 UUID와 ISO 시각까지 포함한다. 기존 보관분에는 한 건 상한을 다시 적용하지 않는다.
  const entry = { id: '0'.repeat(36), deletedAt: new Date().toISOString(), ...record };
  const size = value => new TextEncoder().encode(JSON.stringify(value)).byteLength;
  return size(entry) <= MAX_TRASH_ITEM_BYTES && size([...(model.trash ?? []), entry]) <= MAX_TRASH_BYTES;
}

function canRetain(model, { treeId, momentId, pathId }, { newPath, newMoment } = {}) {
  const treeIndex = model.trees.findIndex(item => item.id === treeId);
  let tree = model.trees[treeIndex];
  if (!tree) return false;
  if (newPath || pathId) {
    if (newPath) tree = createPath(tree, newPath);
    const index = newPath ? tree.paths.length - 1 : (tree.paths ?? []).findIndex(p => p.id === pathId);
    return index >= 0 && fitsTrash(model, pathRecord(tree, treeIndex, index));
  }
  if (!tree.moments.some(item => item.id === momentId)) return false;
  // 추가 전에는 크기만 예측한다. 되돌릴 때는 저장을 확인한 실제 ID로 다시 잰다.
  if (newMoment) {
    tree = addMoment(tree, newMoment, momentId);
    momentId = tree.moments.at(-1).id;
  }
  if (tree.moments.length <= 1) return false;
  // Restore rejects an ID still active elsewhere, even though IDs need only be unique per tree.
  if (model.trees.some(item => item.id !== treeId && item.moments.some(m => m.id === momentId))) return false;
  const next = removeMoment(tree, momentId);
  const [record] = momentRecords(tree, next, treeIndex, new Set([momentId]));
  return fitsTrash(model, record);
}

function checkTrash(member, selection, copy, model, input) {
  const source = member.state();
  // 셸의 화면용 모델은 휴지통을 빼고 간선을 더한다. 보관량은 회원 원본을 기준으로 잰다.
  requireThat(canRetain(source, selection, input), copy.cannotRestore);
  if (model?.trash && model.trash !== source.trash) requireThat(canRetain(model, selection, input), copy.cannotRestore);
}

function trash({ model, trees, tree, moment, selection, member, copy, t }) {
  requireThat(tree.moments.length > 1, copy.last);
  requireThat(!trees.some(item => item.id !== tree.id && item.moments.some(m => m.id === moment.id)), copy.cannotRestore);
  checkTrash(member, selection, copy, model);
  return () => ({
    summary: `${copy.trash}\n${copy.detach}`, action: 'delete', input: {}, saved: t('trash.deleted'),
    reverse() {
      // Only the acknowledged server document can supply an undo; never reconstruct the item locally.
      requireThat(member.hasTrashDeletion(selection), t('trash.notRetained'));
      return ['trashRestore', { deleted: selection }];
    }
  });
}

const builders = new Map([
  ['trash_moment', trash],
  ['create_path', path],
  ['add_moment', add],
  ['move_moment', move],
  ['edit_moment', edit],
  ['link_moments', link]
]);

export function prepareWrite(ctx, name, target, t) {
  const copy = writeCopy();
  const member = ctx.member;
  const { subject, revision } = member?.snapshot?.() || {};
  function activeSession() {
    if (ctx.member !== member || !subject || ctx.source !== 'server' || isVisitMode()) return null;
    const now = member.snapshot();
    return now.owned && now.writable && now.subject === subject && !now.preview ? now : null;
  }
  function matches(expected) {
    const now = activeSession();
    return now && now.revision === expected && !now.dirty && now.phase === 'synced';
  }
  requireThat(Number.isSafeInteger(revision) && matches(revision), copy.changed);
  const { treeId, momentId } = target || {};
  const selection = { treeId, momentId };
  const model = ctx.model;
  const trees = model.trees;
  const tree = trees.find(item => item.id === treeId);
  const moment = tree?.moments.find(item => item.id === momentId);
  requireThat(tree && (moment || (['add_moment', 'create_path'].includes(name) && !momentId)), copy.changed);
  const doc = ctx.document || document;
  const form = doc.createElement('div');
  form.className = 'lt-assist-write lt-a2ui-column';
  const caption = moment ? `${displayTreeTitle(tree.title)} · ${moment.title}` : displayTreeTitle(tree.title);
  const header = doc.createElement('strong');
  header.textContent = caption;
  form.append(header);
  const build = builders.get(name);
  requireThat(build, copy.changed);
  const describe = build({ ...fields(doc, form, copy), model, trees, tree, moment, selection, member, copy, t });
  let reviewed, used = false;
  function preview() {
    reviewed = null;
    requireThat(!used && matches(revision), copy.changed);
    const plan = describe();
    reviewed = JSON.stringify([plan.selection, plan.input]);
    return `${caption}\n${plan.summary}`;
  }
  async function commit(valid) {
    requireThat(!used && reviewed && matches(revision) && valid() === true, copy.changed);
    used = true;
    requireThat(await member.flushPending(), copy.failed);
    const plan = describe();
    requireThat(reviewed === JSON.stringify([plan.selection, plan.input]) && matches(revision) && valid() === true, copy.changed);
    const result = member.apply(plan.action, plan.input, plan.selection || selection);
    requireThat(await member.flushPending() && matches(revision + 1), copy.failed);
    const reverse = plan.reverse(result);
    let consumed = false;
    async function run() {
      if (consumed) return;
      consumed = true;
      try {
        requireThat(matches(revision + 1), copy.changed);
        if (reverse[0] === 'delete') {
          const added = reverse[2];
          requireThat(added.treeId === treeId && !tree.moments.some(item => item.id === added.momentId), copy.changed);
          checkTrash(member, added, copy);
        } else if (reverse[0] === 'pathRemove') {
          const added = reverse[2];
          requireThat(added.treeId === treeId && added.pathId && !tree.paths?.some(p => p.id === added.pathId), copy.changed);
          checkTrash(member, { treeId, pathId: added.pathId }, copy);
        }
        const result = member.apply(...reverse);
        if (reverse[0] === 'trashRestore') requireThat((await result).ok, copy.undoFailed);
        requireThat(await member.flushPending() && matches(revision + 2), copy.failed);
        ctx.notify(copy.undone, { hold: true });
      } catch {
        // Shell actions are fire-and-forget. Never post a late result to a new account.
        if (activeSession()) ctx.notify(copy.undoFailed, { hold: true });
      }
    }
    // The shared strip owns its 10s timer and mouse/focus pause behavior.
    ctx.notify(plan.saved || copy.saved, { hold: true, action: { placement: 'strip', label: t('trash.undo'), run } });
  }
  return { form, preview, commit };
}
