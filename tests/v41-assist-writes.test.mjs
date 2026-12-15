import test from 'node:test';
import assert from 'node:assert/strict';
import { addMoment, createTree, createPath, linkMoments } from '../public/v41/domain.mjs';
import { MAX_TRASH_BYTES } from '../public/v41/trash-records.mjs';
import { getLang, setLang, t } from '../public/v41/i18n/index.mjs';
import { prepareWrite } from '../public/v41/assist/tool-writes.mjs';
import { createNotifier } from '../public/v41/shell/notice.mjs';
import '../public/v41/toast-timer.js';
import { fakeDocument, fakeFind, fakeText } from './helpers/fake-dom.mjs';
import { fields, fixture, point } from './helpers/v41-trash-client.mjs';

const ready = () => true;
const control = (card, name) => fakeFind(card.form, el => el.name === name)[0];
const example = () => {
  const tree = createTree(fields);
  return addMoment(tree, { ...fields, title: 'Encore', date: '2026-11-01', note: 'Old memo', relation: 'Same song',
    url: 'https://example.test/show', startSeconds: 10, endSeconds: 30 }, tree.moments[0].id);
};

async function setup(tr, trees = [example()], options) {
  const env = await fixture(tr, trees, options);
  const notices = [];
  const ctx = { source: 'server', member: env.session, document: fakeDocument(),
    get model() { return this.member.state(); },
    notify(message, options) { notices.push({ message, ...options }); } };
  const target = point(trees[0], trees[0].moments.at(-1));
  const prepare = (name, selection = target) => prepareWrite(ctx, name, selection, t);
  return { ...env, ctx, target, notices, prepare, saved: async () => (await env.read()).doc };
}

test('edit: only the reviewed title and memo change, then undo saves the original moment', async tr => {
  const { prepare, saved, writes, notices } = await setup(tr);
  const before = (await saved()).trees[0].moments;
  const card = prepare('edit_moment');
  assert.equal(card.form.tagName, 'DIV');
  assert.throws(card.preview);
  for (const name of ['title', 'note']) {
    const input = control(card, name);
    assert.equal(input.parentNode.tagName, 'LABEL');
    assert.ok(fakeText(input.parentNode));
    assert.equal(input.value, before[1][name]);
  }
  control(card, 'title').value = 'New title';
  control(card, 'note').value = 'New memo';
  const summary = card.preview();
  for (const text of ['Encore', 'New title', 'Old memo', 'New memo']) assert.ok(summary.includes(text));
  assert.equal(writes.length, 0);
  await card.commit(ready);
  assert.deepEqual((await saved()).trees[0].moments, [before[0], { ...before[1], title: 'New title', note: 'New memo' }]);
  assert.equal(notices[0].action.placement, 'strip');
  await notices[0].action.run();
  assert.deepEqual((await saved()).trees[0].moments, before);
  assert.deepEqual(writes.map(w => w.body.expectedRevision), [1, 2]);
});

test('link: require a distinct local choice, link both ways, undo only that connection', async tr => {
  const { prepare, target, saved, notices } = await setup(tr);
  const before = (await saved()).trees[0].moments;
  const card = prepare('link_moments');
  const other = control(card, 'targetId');
  assert.throws(card.preview);
  other.value = target.momentId;
  assert.throws(card.preview);
  other.value = 'missing';
  assert.throws(card.preview);
  other.value = before[0].id;
  assert.match(card.preview(), /Root/);
  await card.commit(ready);
  assert.deepEqual((await saved()).trees[0].moments.map(m => m.links), [[before[1].id], [before[0].id]]);
  assert.throws(() => prepare('link_moments').preview());
  await notices[0].action.run();
  assert.deepEqual((await saved()).trees[0].moments, before);
});

test('move: a single moment moves to the selected tree; undo restores links, children, cover and path', async tr => {
  const start = example();
  const [root, moved] = start.moments;
  const withChild = addMoment(start, { ...fields, title: 'Child' }, moved.id);
  const source = createPath(linkMoments(withChild, root.id, moved.id), { title: 'Tour', momentIds: [root.id, moved.id] });
  source.coverMomentId = moved.id;
  const dest = createTree({ ...fields, subject: 'Other tree' });
  const { prepare, saved, notices } = await setup(tr, [source, dest]);
  const before = (await saved()).trees;
  const card = prepare('move_moment', point(source, moved));
  const pick = control(card, 'toTreeId');
  assert.throws(card.preview);
  pick.value = source.id;
  assert.throws(card.preview);
  pick.value = dest.id;
  assert.match(card.preview(), /Other tree/);
  await card.commit(ready);
  const after = await saved();
  assert.equal(after.trees[1].moments.at(-1).id, moved.id);
  assert.equal(after.trees[0].moments.at(-1).parentId, root.id);
  assert.equal(after.trash?.length || 0, 0);
  await notices[0].action.run();
  assert.deepEqual((await saved()).trees, before);
  assert.throws(() => prepare('move_moment', point(dest)), 'moving the last moment would delete a tree');
});

test('add: validate the local URL, show its destination, undo deletes only the issued ID to trash', async tr => {
  const { prepare, target, saved, notices, writes } = await setup(tr);
  const before = (await saved()).trees[0].moments;
  const card = prepare('add_moment');
  const url = control(card, 'url');
  for (url.value of ['', 'file:///bad', 'javascript:alert(1)', 'https://name@example.test', 'https://example.test/' + 'a'.repeat(2048)]) {
    assert.throws(card.preview);
  }
  url.value = 'https://example.test/new?t=33';
  const summary = card.preview();
  assert.ok(summary.includes(url.value) && summary.includes('Encore'));
  assert.equal(writes.length, 0);
  await card.commit(ready);
  const added = (await saved()).trees[0].moments.at(-1);
  assert.equal(added.parentId, target.momentId);
  assert.equal(added.url, url.value);
  assert.equal(added.startSeconds, 33);
  await notices[0].action.run();
  const after = await saved();
  assert.deepEqual(after.trees[0].moments, before);
  assert.deepEqual(after.trash.map(e => e.momentId), [added.id]);
});

function nearlyFullTrash() {
  const tree = createTree(fields);
  const trash = [{ id: 'kept', kind: 'tree', deletedAt: '2026-12-11T00:00:00.000Z', title: tree.title, tree, index: 0, padding: '' }];
  const remaining = MAX_TRASH_BYTES - Buffer.byteLength(JSON.stringify(trash));
  trash[0].padding = '가'.repeat(Math.floor((remaining - 100) / 3));
  return trash;
}

test('화면에 휴지통이 없어도 회원 원본에 되돌릴 자리가 없으면 링크 추가를 미리 막는다', async tr => {
  const { ctx, prepare, session, writes, notices, target } = await setup(tr, [example()], { trash: nearlyFullTrash() });
  Object.defineProperty(ctx, 'model', { value: { trees: session.state().trees } });
  const card = prepare('add_moment', { treeId: target.treeId });
  control(card, 'url').value = 'https://example.test/new';
  assert.throws(card.preview);
  await assert.rejects(card.commit(ready));
  assert.equal(writes.length, 0);
  assert.equal(session.snapshot().dirty, false);
  assert.equal(notices.length, 0);
});

test('링크 추가 미리보기 뒤 휴지통 여유가 사라지면 저장 직전에 중단한다', async tr => {
  const { prepare, session, writes } = await setup(tr);
  const card = prepare('add_moment');
  control(card, 'url').value = 'https://example.test/new';
  card.preview();
  const current = session.state();
  current.trash = nearlyFullTrash();
  session.state = () => current;
  await assert.rejects(card.commit(ready));
  assert.equal(writes.length, 0);
  assert.equal(session.snapshot().dirty, false);
});

test('링크 추가 되돌리기 직전에 확인된 서버 보관분이 밀려나면 삭제를 보내지 않는다', async tr => {
  const { ctx, prepare, saved, session, notices, writes } = await setup(tr, [example()], { trash: nearlyFullTrash() });
  const state = session.state;
  // 화면에는 휴지통이 없고, 회원 원본의 보관량은 되돌리기를 누를 때 확인된다.
  Object.defineProperty(ctx, 'model', { get: () => ({ trees: state().trees }) });
  session.state = () => ctx.model;
  const card = prepare('add_moment');
  control(card, 'url').value = 'https://example.test/new';
  card.preview();
  await card.commit(ready);
  session.state = state;
  const before = await saved();
  const added = before.trees[0].moments.at(-1);
  assert.equal(added.url, control(card, 'url').value);
  assert.deepEqual(before.trash.map(item => item.id), ['kept']);
  await notices[0].action.run();
  const after = await saved();
  assert.ok(after.trash.some(item => item.id === 'kept'), '기존 보관분이 밀려났습니다');
  assert.deepEqual(after.trash, before.trash);
  assert.deepEqual(after.trees, before.trees);
  assert.equal(session.hasMoment(before.trees[0].id, added.id), true);
  assert.equal(session.snapshot().dirty, false);
  assert.equal(writes.length, 1);
});

test('링크 추가 결과가 새 ID 대신 기존 순간을 가리키면 되돌리기로 지우지 않는다', async tr => {
  const { prepare, saved, session, target, writes, notices } = await setup(tr);
  const apply = session.apply;
  session.apply = (action, ...args) => {
    const result = apply(action, ...args);
    return action === 'add' ? target : result;
  };
  const card = prepare('add_moment');
  control(card, 'url').value = 'https://example.test/new';
  card.preview();
  await card.commit(ready);
  const before = await saved();
  assert.notEqual(before.trees[0].moments.at(-1).id, target.momentId);
  await notices[0].action.run();
  assert.equal(writes.length, 1);
  assert.equal(session.snapshot().dirty, false);
  assert.deepEqual(await saved(), before);
});

test('tree-only add: use the chosen parent, never a missing target or the first tree', async tr => {
  const { prepare, target, saved } = await setup(tr, [example(), createTree(fields)]);
  const parent = (await saved()).trees[0].moments[0];
  const card = prepare('add_moment', { treeId: target.treeId });
  control(card, 'url').value = 'https://example.test/new';
  control(card, 'parentId').value = parent.id;
  assert.ok(card.preview().includes(parent.title));
  await card.commit(ready);
  assert.equal((await saved()).trees[0].moments.at(-1).parentId, parent.id);
  assert.throws(() => prepare('add_moment', { treeId: 'missing' }));
  assert.throws(() => prepare('add_moment', { ...target, momentId: 'missing' }));
});

test('path: preserve local choice order, require distinct moments, create privately and remove by path ID', async tr => {
  const start = example();
  const tree = addMoment(start, { ...fields, title: 'Third' }, start.moments[0].id);
  const [a, b, c] = tree.moments;
  const old = createPath(tree, { title: 'Trip', momentIds: [a.id, b.id] });
  const { prepare, saved, notices } = await setup(tr, [old]);
  const card = prepare('create_path', { treeId: old.id, momentId: '' });
  const pick = moment => {
    const el = control(card, 'momentIds');
    el.value = moment.id;
    el.dispatch('change', { target: el });
  };
  control(card, 'title').value = 'Trip';
  pick(b);
  pick(b);
  assert.throws(card.preview);
  pick(a);
  control(card, 'removeLast').click();
  assert.throws(card.preview);
  pick(c);
  pick(a);
  assert.match(card.preview(), /Encore.*Third.*Root/);
  await card.commit(ready);
  const path = (await saved()).trees[0].paths.at(-1);
  assert.deepEqual(path.momentIds, [b.id, c.id, a.id]);
  assert.equal(path.public, false);
  await notices[0].action.run();
  const after = (await saved()).trees[0];
  assert.deepEqual(after.paths, old.paths);
  assert.deepEqual((await saved()).trash.map(row => [row.kind, row.pathId]), [['path', path.id]]);
  assert.deepEqual(after.moments, old.moments);
});

function pathCard(prepare, tree) {
  const card = prepare('create_path', { treeId: tree.id });
  control(card, 'title').value = '산책';
  const picker = control(card, 'momentIds');
  for (const moment of tree.moments) {
    picker.value = moment.id;
    picker.dispatch('change', { target: picker });
  }
  return card;
}

test('길 생성: 기존 휴지통 보관분을 밀어내야 되돌릴 수 있으면 만들지 않는다', async tr => {
  const tree = example();
  const { prepare, writes, session } = await setup(tr, [tree], { trash: nearlyFullTrash() });
  const card = pathCard(prepare, tree);
  assert.throws(card.preview);
  await assert.rejects(card.commit(ready));
  assert.equal(writes.length, 0);
  assert.equal(session.snapshot().dirty, false);
});

test('길 되돌리기: 새로 받은 보관분으로 자리가 부족하면 만든 길과 원래 보관분을 유지한다', async tr => {
  const tree = example();
  const { prepare, writes, session, saved, notices } = await setup(tr, [tree], { trash: nearlyFullTrash() });
  const state = session.state;
  session.state = () => ({ trees: state().trees });
  const card = pathCard(prepare, tree);
  card.preview();
  await card.commit(ready);
  session.state = state;
  const before = await saved();
  assert.equal(before.trees[0].paths.at(-1).title, '산책');
  await notices[0].action.run();
  const after = await saved();
  assert.deepEqual(after.trash, before.trash);
  assert.deepEqual(after.trees, before.trees);
  assert.equal(writes.length, 1);
  assert.equal(session.snapshot().dirty, false);
});

test('길 되돌리기: 생성 결과가 기존 길을 가리키면 삭제하지 않는다', async tr => {
  const base = example();
  const tree = createPath(base, { title: '기존', momentIds: base.moments.map(m => m.id) });
  const { prepare, writes, session, saved, notices } = await setup(tr, [tree]);
  const apply = session.apply;
  session.apply = (action, ...args) => {
    const result = apply(action, ...args);
    return action === 'pathCreate' ? { ...result, pathId: tree.paths[0].id } : result;
  };
  const card = pathCard(prepare, tree);
  card.preview();
  await card.commit(ready);
  const before = await saved();
  await notices[0].action.run();
  assert.equal(writes.length, 1);
  assert.deepEqual(await saved(), before);
});

test('보관함 전체가 비어 있어도 한 건 상한을 초과하는 순간은 삭제 전에 중단한다', async tr => {
  const { prepare, session, writes } = await setup(tr);
  const source = session.state();
  source.trees[0].moments.at(-1).padding = '가'.repeat(1_400_000);
  session.state = () => source;
  assert.throws(() => prepare('trash_moment').preview());
  assert.equal(writes.length, 0);
  assert.equal(session.snapshot().dirty, false);
});

test('trash: wait for the server entry, then restore exactly that moment using the new revision', async tr => {
  const { prepare, saved, notices, target, hold, writes } = await setup(tr);
  const before = (await saved()).trees[0].moments;
  const card = prepare('trash_moment');
  assert.match(card.preview(), /30/);
  const gate = hold();
  tr.after(() => gate.release.finish());
  const saving = card.commit(ready);
  const { result } = await gate.arrived.promise;
  assert.equal(notices.length, 0);
  const entry = result.body.state.trash[0];
  assert.equal(entry.momentId, target.momentId);
  gate.release.finish();
  await saving;
  const { run } = notices[0].action;
  await Promise.all([run(), run()]);
  assert.equal(writes.length, 2);
  assert.equal(writes[1].body.expectedRevision, 2);
  assert.deepEqual(writes[1].body.trashAction, { kind: 'restore', id: entry.id });
  const after = await saved();
  assert.deepEqual(after.trees[0].moments, before);
  assert.equal(after.trash?.length || 0, 0);
});

test('large local picker: bound mobile options and reach a later moment by filtering its title', async tr => {
  let tree = createTree(fields);
  for (let i = 1; i <= 128; i++) tree = addMoment(tree, { ...fields, title: `Song ${i}` }, tree.moments[0].id);
  const { prepare, saved } = await setup(tr, [tree]);
  const card = prepare('link_moments');
  const select = control(card, 'targetId');
  assert.ok(select.children.length <= 101);
  const filter = control(card, 'filter');
  filter.value = 'song 127';
  filter.dispatch('input', { target: filter });
  const [item] = select.children.filter(option => option.value);
  assert.equal(item.value, tree.moments[127].id);
  select.value = item.value;
  assert.ok(card.preview().includes('Song 127'));
  await card.commit(ready);
  assert.deepEqual((await saved()).trees[0].moments.at(-1).links, [item.value]);
});

function reviewedEdit(prepare) {
  const card = prepare('edit_moment');
  control(card, 'title').value = 'Reviewed';
  card.preview();
  return card;
}

test('commit requires a preview, checks valid again after the flush and never applies a different draft', async tr => {
  const { prepare, saved, session, writes } = await setup(tr);
  const raw = prepare('edit_moment');
  control(raw, 'title').value = 'Unreviewed';
  await assert.rejects(raw.commit(ready));
  let allowed = true;
  const pending = reviewedEdit(prepare).commit(() => allowed);
  allowed = false;
  await assert.rejects(pending);
  const changed = reviewedEdit(prepare);
  const saving = changed.commit(ready);
  control(changed, 'note').value = 'Not approved';
  await assert.rejects(saving);
  assert.equal(writes.length, 0);
  assert.equal(session.snapshot().dirty, false);
  assert.equal((await saved()).trees[0].moments[1].title, 'Encore');
});

test('one card produces one save, even when clicked twice', async tr => {
  const { prepare, writes } = await setup(tr);
  const card = reviewedEdit(prepare);
  const first = card.commit(ready);
  await assert.rejects(card.commit(ready));
  await first;
  await assert.rejects(card.commit(ready));
  assert.equal(writes.length, 1);
});

test('session changes during confirmation or after the save cannot write to either account', async tr => {
  const { ctx, session, prepare, writes, notices } = await setup(tr);
  const other = await setup(tr);
  const pending = reviewedEdit(prepare).commit(ready);
  ctx.member = other.session;
  await assert.rejects(pending);
  assert.equal(writes.length, 0);
  ctx.member = session;
  await reviewedEdit(prepare).commit(ready);
  ctx.member = other.session;
  await notices[0].action.run();
  assert.equal(other.writes.length, 0);
  assert.equal(writes.length, 1);
  assert.equal(notices.length, 1);
});

test('a pending local edit or a later saved revision makes undo ineligible', async tr => {
  for (const flush of [false, true]) {
    const { prepare, session, target, writes, notices, saved } = await setup(tr);
    await reviewedEdit(prepare).commit(ready);
    session.apply('edit', { ...fields, title: 'Later' }, target);
    if (flush) assert.equal(await session.flushPending(), true);
    await notices[0].action.run();
    assert.equal(writes.length, flush ? 2 : 1);
    assert.equal(session.state().trees[0].moments[1].title, 'Later');
    assert.equal((await saved()).trees[0].moments[1].title, flush ? 'Later' : 'Reviewed');
  }
});

test('revision conflict: no success or retry, remote data survives commit and undo conflicts', async tr => {
  for (const undo of [false, true]) {
    const { prepare, session, target, writes, notices, saved, open } = await setup(tr);
    const card = reviewedEdit(prepare);
    if (undo) await card.commit(ready);
    const remote = await open();
    remote.apply('edit', { ...fields, title: 'Elsewhere' }, target);
    assert.equal(await remote.flushPending(), true);
    if (undo) await notices[0].action.run();
    else await assert.rejects(card.commit(ready));
    assert.equal(writes.at(-1).result.status, 409);
    assert.equal(writes.length, undo ? 3 : 2);
    assert.equal(session.snapshot().phase, 'conflict');
    assert.equal((await saved()).trees[0].moments[1].title, 'Elsewhere');
    assert.equal(notices.filter(n => n.action).length, undo ? 1 : 0);
  }
});

test('only owned server records with exact targets are eligible and the last moment is not deletable', async tr => {
  const { ctx, prepare, target, writes } = await setup(tr, [createTree(fields)]);
  assert.throws(() => prepare('trash_moment'));
  assert.throws(() => prepare('trashPurge'));
  assert.throws(() => prepare('edit_moment', { ...target, momentId: '' }));
  assert.throws(() => prepare('edit_moment', { ...target, treeId: 'missing' }));
  const card = reviewedEdit(prepare);
  ctx.source = 'share';
  await assert.rejects(card.commit(ready));
  assert.throws(() => prepare('edit_moment'));
  assert.equal(writes.length, 0);
});

test('the real undo strip lasts at least ten seconds and pauses until both pointer and focus leave', async tr => {
  const { ctx, prepare } = await setup(tr);
  const doc = ctx.document;
  const nodes = {};
  for (const id of ['undo-feedback', 'undo-message', 'undo-actions']) {
    nodes[id] = Object.assign(doc.createElement('div'), { ownerDocument: doc });
  }
  const strip = nodes['undo-feedback'];
  let clock = 0, job;
  ctx.notify = createNotifier({ $: id => nodes[id], now: () => clock,
    setTimer(fn, ms) { job = { fn, ms }; return job; },
    clearTimer(id) { if (id === job) job = null; }
  }).notify;
  await reviewedEdit(prepare).commit(ready);
  assert.equal(fakeText(nodes['undo-actions']), t('trash.undo'));
  const duration = job.ms;
  assert.ok(duration >= 10_000);
  clock = 4000;
  strip.dispatch('mouseenter');
  assert.equal(job, null);
  strip.dispatch('focusin');
  clock = 36_000;
  strip.dispatch('mouseleave');
  assert.equal(job, null);
  strip.dispatch('focusout', {});
  assert.equal(job.ms, duration - 4000);
  job.fn();
  assert.equal(strip.hidden, true);
});

test('English card and undo label use the app language, not user-supplied values', async tr => {
  const old = getLang();
  tr.after(() => setLang(old));
  setLang('en');
  const { prepare, notices, target } = await setup(tr);
  const card = prepare('edit_moment', { ...target, title: 'Injected', note: 'Injected' });
  assert.equal(control(card, 'title').value, 'Encore');
  assert.equal(control(card, 'note').value, 'Old memo');
  assert.match(fakeText(card.form), /Title/);
  control(card, 'note').value = '';
  assert.match(card.preview(), /Memo/);
  await card.commit(ready);
  assert.equal(notices[0].action.label, 'Undo');
});

test('trash undo conflict: never restore a local copy over a newer server revision', async tr => {
  const { prepare, open, saved, notices, writes } = await setup(tr);
  const card = prepare('trash_moment');
  card.preview();
  await card.commit(ready);
  const remote = await open();
  remote.apply('edit', { ...fields, title: 'Newer' }, point(remote.state().trees[0]));
  assert.equal(await remote.flushPending(), true);
  await notices[0].action.run();
  const state = await saved();
  assert.equal(writes.length, 3);
  assert.equal(writes[2].result.status, 409);
  assert.equal(state.trash.length, 1);
  assert.deepEqual(state.trees[0].moments.map(item => item.title), ['Newer']);
  assert.equal(notices.length, 2);
  assert.equal(notices[1].action, undefined);
});

test('preview distinguishes same-named destinations and cannot be swapped after review', async tr => {
  const first = createTree({ ...fields, subject: 'Other' });
  const second = createTree({ ...fields, subject: 'Other' });
  const { prepare, writes } = await setup(tr, [example(), first, second]);
  const card = prepare('move_moment');
  const pick = control(card, 'toTreeId');
  pick.value = first.id;
  const firstSummary = card.preview();
  pick.value = second.id;
  assert.notEqual(card.preview(), firstSummary);
  pick.value = first.id;
  await assert.rejects(card.commit(ready));
  assert.equal(writes.length, 0);
});

test('current_tree add: URL alone follows the latest moment in this exact tree, visible before saving', async tr => {
  const { prepare, target, saved } = await setup(tr);
  const card = prepare('add_moment', { treeId: target.treeId, title: 'Star' });
  control(card, 'url').value = 'https://example.test/spring';
  assert.ok(card.preview().includes('Encore'));
  await card.commit(ready);
  assert.equal((await saved()).trees[0].moments.at(-1).parentId, target.momentId);
});

test('a disposed session cannot post a late undo result, even if the old shell still points to it', async tr => {
  const { prepare, session, notices, writes } = await setup(tr);
  await reviewedEdit(prepare).commit(ready);
  session.dispose();
  await notices[0].action.run();
  assert.equal(writes.length, 1);
  assert.equal(notices.length, 1);
});

test('휴지통 자리가 부족하면 기존 항목을 밀어내지 않고 삭제 전에 멈춘다', async tr => {
  const { prepare, ctx, writes } = await setup(tr);
  const current = ctx.member.state();
  current.trash = [{ title: '가'.repeat(5_592_403) }];
  Object.defineProperty(ctx, 'model', { value: current });
  assert.throws(() => prepare('trash_moment').preview());
  assert.equal(writes.length, 0);
});

test('화면 투영본에 휴지통이 없어도 회원 원본의 남은 공간을 따진다', async tr => {
  const { ctx, session, prepare, writes } = await setup(tr);
  const current = session.state();
  Object.defineProperty(ctx, 'model', { value: { trees: current.trees } });
  session.state = () => ({ ...current, trash: [{ title: '가'.repeat(5_592_403) }] });
  assert.throws(() => prepare('trash_moment').preview());
  assert.equal(writes.length, 0);
});
