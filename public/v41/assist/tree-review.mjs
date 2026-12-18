// #2521 2단계 A: AI 분류 점검 — 트리 전체를 보고 짚은 곳(findings)과 고칠 안(proposals)을 카드로 낸다.
// AI는 제안만 한다. 반영은 사용자가 체크한 안만, 기존 저장 길(태그 saveMoments·가지 부모 바꾸기)로 한다.
import { A2UI_VERSION, BASIC_CATALOG_ID } from './a2ui-model.mjs';
import { postLane } from './assist-features.mjs';
import { normalizeTags } from '../tags.mjs';
import { eulReul } from '../state-notice.mjs';
import { josaRo } from '../inbox-model.mjs';
import { getLang } from '../i18n/index.mjs';

const KINDS = new Set(['mixed_branch', 'scattered_moments', 'tag_mismatch']);
const MAX_TAGS = 3;
const TAG_MAX_CHARS = 24;

const comp = (id, component, props = {}) => ({ id, component, ...props });
const create = (id, components, dataModel) => [{ version: A2UI_VERSION, createSurface: { surfaceId: id, catalogId: BASIC_CATALOG_ID, components, dataModel } }];
const orAll = (items) => (items.length === 1 ? items[0] : { '@call': 'or', args: { values: items } });

const validMoments = (tree) => (Array.isArray(tree?.moments) ? tree.moments : [])
  .filter((moment) => moment && typeof moment === 'object' && typeof moment.id === 'string' && moment.id);
const branchIndex = (tree) => {
  const moments = validMoments(tree);
  const byId = new Map(moments.map((moment) => [moment.id, moment]));
  const roots = new Set(moments.filter((m) => !m.parentId || !byId.has(m.parentId)).map((m) => m.id));
  const branchOf = (moment) => {
    let node = moment;
    const seen = new Set();
    while (node && !roots.has(node.id) && !seen.has(node.id)) {
      seen.add(node.id);
      const parent = byId.get(node.parentId);
      if (!parent || roots.has(parent.id)) return node.id;
      node = parent;
    }
    return node?.id || moment.id;
  };
  const branches = new Map(moments
    .filter((moment) => moment.parentId && roots.has(moment.parentId))
    .map((moment) => [moment.id, moment.title || '가지']));
  return { byId, roots, branchOf, branches };
};
const createsCycle = (byId, momentId, branchId) => {
  let node = branchId;
  const seen = new Set();
  while (node && !seen.has(node)) {
    if (node === momentId) return true;
    seen.add(node);
    node = byId.get(node)?.parentId || '';
  }
  return false;
};
const cleanTags = (value) => {
  const out = [];
  for (const raw of Array.isArray(value) ? value : []) {
    const tag = typeof raw === 'string' ? raw.trim() : '';
    if (!tag || Array.from(tag).length > TAG_MAX_CHARS || out.includes(tag)) continue;
    out.push(tag);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
};
const sameTags = (a, b) => a.length === b.length && a.every((tag, i) => tag === b[i]);

/** 서버 답을 지금 트리 기준으로 다시 거른다 — 없는 순간·가지, 지금과 같은 안, 순환이 되는 이동은 버린다. */
export function prepareReview(outcome, ctx) {
  const tree = ctx.treeOf?.(ctx.treeId);
  if (!tree) return null;
  const { byId, branchOf, branches } = branchIndex(tree);
  const findings = (Array.isArray(outcome?.data?.findings) ? outcome.data.findings : [])
    .filter((f) => KINDS.has(f?.kind) && (Array.isArray(f.moment_ids) ? f.moment_ids : []).some((id) => byId.has(id)))
    .map((f) => ({
      kind: f.kind,
      reason: typeof f.reason === 'string' ? f.reason.slice(0, 120) : '',
      titles: (Array.isArray(f.moment_ids) ? f.moment_ids : []).filter((id) => byId.has(id)).map((id) => byId.get(id).title || id)
    }));
  const proposals = [];
  const seen = new Set();
  for (const raw of Array.isArray(outcome?.data?.proposals) ? outcome.data.proposals : []) {
    const moment = typeof raw?.moment_id === 'string' ? byId.get(raw.moment_id) : null;
    if (!moment) continue;
    const key = String(raw.type) + ':' + moment.id;
    if (seen.has(key)) continue;
    if (raw.type === 'tag_change') {
      const tags = cleanTags(raw.tags);
      const current = Array.isArray(moment.keywords) ? moment.keywords : [];
      if (!tags.length || sameTags(tags, current)) continue;
      seen.add(key);
      proposals.push({ type: 'tag_change', momentId: moment.id, title: moment.title || moment.id, tags });
    } else if (raw.type === 'branch_move') {
      const branchId = typeof raw.branch_id === 'string' ? raw.branch_id : '';
      if (!branches.has(branchId) || branchId === branchOf(moment) || createsCycle(byId, moment.id, branchId)) continue;
      seen.add(key);
      proposals.push({ type: 'branch_move', momentId: moment.id, title: moment.title || moment.id, branchId, branchName: branches.get(branchId) });
    }
  }
  return { findings, proposals };
}

/** 도우미 기능: 이 트리 분류 점검해 줘. 스위치(LT_ASSIST_REVIEW_ENABLED)가 꺼져 있으면 숨긴다. */
export function createTreeReviewFeature({ t }) {
  return {
    id: 'tree_review',
    order: 18,
    label: () => t('assist.suggest.tree.review'),
    userText: () => t('assist.suggest.tree.review'),
    relevance: (screen) => (['tree', 'board', 'shelf', 'map'].includes(screen) ? 2 : screen === 'book' ? 1 : 0),
    available: (ctx) => (ctx.reviewEnabled !== true
      ? { ok: false, hidden: true }
      : !ctx.treeId ? { ok: false, reason: t('assist.reason.noTree') } : !ctx.owned || !ctx.writable ? { ok: false, reason: t('assist.reason.readonly') } : { ok: true }),
    request: (ctx, io) => postLane('/api/ai-assist/tree-review', ctx.treeId, { ...io, locale: getLang() }),
    card(outcome, ctx, serial) {
      const prepared = prepareReview(outcome, ctx);
      if (!prepared || (!prepared.findings.length && !prepared.proposals.length)) return null;
      const { findings, proposals } = prepared;
      const id = 'tree_review_' + serial;
      const text = (cid, value, variant) => comp(cid, 'Text', variant ? { text: value, variant } : { text: value });
      const findingRows = findings.flatMap((finding, i) => {
        const title = t('assist.review.kind.' + finding.kind) + (finding.reason ? ' — ' + finding.reason : '');
        return [
          text('rev_f_title_' + i, title),
          ...(finding.titles.length ? [text('rev_f_titles_' + i, finding.titles.join(' · '), 'caption')] : []),
          comp('rev_f_col_' + i, 'Column', { children: ['rev_f_title_' + i, ...(finding.titles.length ? ['rev_f_titles_' + i] : [])] }),
          comp('rev_f_card_' + i, 'Card', { child: 'rev_f_col_' + i })
        ];
      });
      const proposalRows = proposals.flatMap((proposal, i) => [
        comp('rev_use_' + i, 'CheckBox', {
          label: proposal.type === 'tag_change'
            ? t('assist.review.proposal.tag', {
              title: proposal.title, tags: proposal.tags.join(', '),
              directionParticle: /[가-힣]$/.test(proposal.tags.at(-1)) ? josaRo(proposal.tags.at(-1)) : '(으)로'
            })
            : t('assist.review.proposal.move', {
              title: proposal.title, branch: proposal.branchName,
              objectParticle: /[가-힣]$/.test(proposal.title.trim()) ? eulReul(proposal.title).slice(proposal.title.trim().length) : '을(를)'
            }),
          value: { '@path': '/use/' + i }
        }),
        comp('rev_p_card_' + i, 'Card', { child: 'rev_use_' + i })
      ]);
      const hasProposals = proposals.length > 0;
      const listChildren = [
        'rev_head',
        ...(findings.length ? ['rev_findings_label', ...findings.map((_, i) => 'rev_f_card_' + i)] : []),
        ...(hasProposals ? ['rev_proposals_label', ...proposals.map((_, i) => 'rev_p_card_' + i)] : []),
        'rev_actions'
      ];
      const components = [
        // #2920: 짚은 곳만 있고 고칠 안이 없으면 확인·체크 문구 대신 '지금 바꿀 것은 없어요'와 닫기 단추만 둔다.
        text('rev_head', t(hasProposals ? 'assist.review.head' : 'assist.review.headFindingsOnly')),
        ...(findings.length ? [text('rev_findings_label', t('assist.review.findings'))] : []),
        ...findingRows,
        ...(hasProposals ? [text('rev_proposals_label', t('assist.review.proposals'))] : []),
        ...proposalRows,
        ...(hasProposals ? [
          comp('rev_cancel_label', 'Text', { text: t('assist.card.cancel') }),
          comp('rev_cancel', 'Button', { child: 'rev_cancel_label', variant: 'borderless', action: { event: { name: 'cancel' } } }),
          comp('rev_apply_label', 'Text', { text: t('assist.review.apply') }),
          comp('rev_apply', 'Button', {
            child: 'rev_apply_label', variant: 'primary',
            action: { event: { name: 'save', context: { use: { '@path': '/use' } } } },
            '@checks': [{ condition: orAll(proposals.map((_, i) => ({ '@path': '/use/' + i }))), message: t('assist.card.nothingChecked') }]
          })
        ] : [
          comp('rev_close_label', 'Text', { text: t('assist.card.close') }),
          comp('rev_close', 'Button', { child: 'rev_close_label', variant: 'borderless', action: { event: { name: 'close' } } })
        ]),
        comp('rev_actions', 'Row', { children: hasProposals ? ['rev_cancel', 'rev_apply'] : ['rev_close'], justify: 'end', align: 'center' }),
        comp('rev_list', 'Column', { children: listChildren }),
        comp('root', 'Card', { child: 'rev_list' })
      ];
      return {
        surfaceId: id,
        messages: create(id, components, { use: proposals.map(() => true) }),
        payload: {
          treeId: ctx.treeId,
          proposals: proposals.map((p) => (p.type === 'tag_change'
            ? { type: p.type, momentId: p.momentId, tags: p.tags }
            : { type: p.type, momentId: p.momentId, branchId: p.branchId }))
        }
      };
    },
    /** 체크한 안만 반영한다. 가지 옮기기를 먼저 하고(실패하면 태그 저장을 하지 않는다), 태그 바꾸기는 기존 저장 길로 간다. */
    async apply(context, { payload, ctx }) {
      const use = Array.isArray(context?.use) ? context.use : [];
      const tree = ctx.treeOf?.(payload.treeId);
      const { byId, branchOf, branches } = branchIndex(tree || { moments: [] });
      const tagMoments = [];
      const branchMoments = [];
      payload.proposals.forEach((proposal, i) => {
        if (use[i] !== true) return;
        const current = byId.get(proposal.momentId);
        if (!current) return;
        if (proposal.type === 'tag_change') {
          const tags = normalizeTags(Array.isArray(proposal.tags) ? proposal.tags : []).tags;
          const existing = Array.isArray(current.keywords) ? current.keywords : [];
          if (tags.length && !sameTags(tags, existing)) tagMoments.push({ id: proposal.momentId, keywords: tags });
        } else if (proposal.type === 'branch_move' && branches.has(proposal.branchId)
          && proposal.branchId !== branchOf(current) && !createsCycle(byId, current.id, proposal.branchId)) {
          branchMoments.push({ id: proposal.momentId, parentId: proposal.branchId });
        }
      });
      const count = tagMoments.length + branchMoments.length;
      if (!count) return { ok: false, error: 'empty' };
      if (branchMoments.length) {
        const moved = ctx.moveMoments?.({ treeId: payload.treeId, moments: branchMoments });
        if (!moved?.ok) return { ok: false, error: moved?.error || 'failed' };
      }
      if (tagMoments.length) {
        const saved = ctx.saveTags({ treeId: payload.treeId, moments: tagMoments });
        if (!saved?.ok) return { ok: false, error: saved.error || 'failed' };
      }
      return { ok: true, count };
    },
    savedText: (result) => t('assist.review.saved', { count: result.count })
  };
}
