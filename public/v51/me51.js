// 러브트리 5.1 — 내 메뉴에 운영 공지(#17)·내 의견과 운영 답변(#18)·공개 아이디(#9)·한마디와 대표 트리(#10)를 붙인다.
// 화면은 새 파일에만 두고, mymenu.js 는 menu()·pages·names·go() 훅만 부른다.
// 서버 길은 4.1 과 같다: /api/notices*, /api/board/mine*, /api/account/handle, /api/community/me/profile.
// 기기 저장 열쇠도 4.1 과 같이 쓴다: lt41.notices.seen · lt41.notices.dismissed · lt41.replySeen.
import {
  NOTICE_SEEN_KEY, NOTICE_DISMISSED_KEY,
  readIds, writeIds, readSeenReplies, writeSeenReplies,
  unreadReplyCount, chooseBanner, bioLength, handleErrorKey, profileErrorKey
} from './me51-core.mjs';

const Me51 = (() => {
  const { el, button } = LT;
  const storage = () => { try { return globalThis.localStorage; } catch { return null; } };
  const owned = () => typeof Store === 'object' && !!Store.nick;
  const langTag = () => { try { return typeof Lang === 'object' && Lang.now ? (Lang.now === 'pt' ? 'pt-BR' : Lang.now) : 'ko'; } catch { return 'ko'; } };
  function fmtDate(iso) {
    const at = Date.parse(String(iso || ''));
    if (!Number.isFinite(at)) return '';
    try { return new Intl.DateTimeFormat(langTag(), { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(at)); }
    catch { return new Date(at).toISOString().slice(0, 16).replace('T', ' '); }
  }
  function fmtWhen(iso) {
    const at = Date.parse(String(iso || ''));
    if (!Number.isFinite(at)) return '';
    try { return new Intl.DateTimeFormat(langTag(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(at)); }
    catch { return new Date(at).toISOString().slice(0, 16).replace('T', ' '); }
  }

  async function raw(path, { method = 'GET', body } = {}, retry = true) {
    const init = { method, credentials: 'same-origin', headers: { accept: 'application/json' } };
    if (body !== undefined) { init.headers['content-type'] = 'application/json'; init.body = JSON.stringify(body); }
    let res;
    try { res = await fetch(path, init); }
    catch (error) { return { ok: false, status: 0, code: error?.name === 'AbortError' ? 'timeout' : 'offline', message: '', data: null }; }
    if (res.status === 401 && retry && path.startsWith('/api/')) {
      try { const refreshed = await fetch('/auth/refresh', { method: 'POST', credentials: 'same-origin' }); if (refreshed.ok) return raw(path, { method, body }, false); } catch {}
    }
    const data = await res.json().catch(() => null);
    const error = data?.error && typeof data.error === 'object' ? data.error : null;
    const out = { ok: res.ok, status: res.status, code: String(error?.code || data?.code || ''), message: String(error?.message || data?.message || ''), data };
    if (error?.suggestions !== undefined) out.suggestions = error.suggestions;
    else if (data?.suggestions !== undefined) out.suggestions = data.suggestions;
    if (error?.nextChangeAt !== undefined) out.nextChangeAt = error.nextChangeAt;
    else if (data?.nextChangeAt !== undefined) out.nextChangeAt = data.nextChangeAt;
    if (!res.ok && ['member_write_restricted', 'account_suspended'].includes(out.code)
      && typeof ServerApi === 'object' && ServerApi && typeof ServerApi.notifySanction === 'function') {
      try { ServerApi.notifySanction(out.code, res.status); } catch {}
    }
    return out;
  }
  function errorText(res, fallback) {
    if (res?.status === 401) return T('md_fb_auth');
    if (res?.status === 0) return T('md_fb_offline');
    if (['member_write_restricted', 'account_suspended'].includes(String(res?.code || ''))) return T('sanctionBlocked');
    return fallback;
  }
  function retryRow(text, again) {
    const box = el('div', 'opFail');
    box.setAttribute('role', 'status');
    const retry = button('line small', T('loadFailedRetry'), again);
    retry.type = 'button';
    box.append(el('span', '', text), retry);
    return box;
  }

  // ---------- #17 운영 공지: 띠와 목록 ----------
  const NOTICE_KINDS = { service: 'me51_nk_service', maintenance: 'me51_nk_maintenance', terms: 'me51_nk_terms', account: 'me51_nk_account', feature: 'me51_nk_feature', guide: 'me51_nk_guide' };
  let noticeItems = [], noticeState = 'idle', noticeJob = null, noticeHost = null, currentBannerId = null, noticeUnread = 0, replyUnread = 0;
  const banner = el('div', 'opBanner'); banner.id = 'opNoticeBanner'; banner.hidden = true;
  const bannerText = el('span', 'opBannerText'); bannerText.id = 'opNoticeBannerText';
  const bannerLink = button('opBannerLink', '', () => {
    const item = noticeItems.find((row) => row.id === currentBannerId) || null;
    if (!item?.link?.path) return;
    void recordNotice('click', item.id);
    location.assign(item.link.path);
  }); bannerLink.id = 'opNoticeBannerLink'; bannerLink.hidden = true;
  const bannerClose = button('opBannerClose', '×', () => {
    if (!currentBannerId) return;
    const id = currentBannerId;
    void recordNotice('dismiss', id);
    showBanner(null);
    paintNoticeList();
  }, T('me51_notice_close')); bannerClose.id = 'opNoticeBannerClose';
  banner.append(bannerText, bannerLink, bannerClose);
  document.body.append(banner);

  const noticeSeen = () => readIds(storage(), NOTICE_SEEN_KEY);
  const noticeDismissed = () => readIds(storage(), NOTICE_DISMISSED_KEY);
  const isNoticeSeen = (item) => owned() ? item.seen === true : noticeSeen().includes(String(item.id));
  async function recordNotice(kind, id) {
    const key = String(id);
    if (!owned()) {
      if (kind === 'seen') writeIds(storage(), NOTICE_SEEN_KEY, [...noticeSeen(), key]);
      if (kind === 'dismiss') writeIds(storage(), NOTICE_DISMISSED_KEY, [...noticeDismissed(), key]);
      return;
    }
    try { await raw('/api/notices/' + encodeURIComponent(key) + '/' + kind, { method: 'POST' }); } catch {}
  }
  function showBanner(item) {
    currentBannerId = item?.id || null;
    document.documentElement.classList.toggle('op-banner-on', !!item);
    if (!item) { banner.hidden = true; return; }
    banner.hidden = false;
    banner.setAttribute('role', item.priority === 'critical' ? 'alert' : 'status');
    bannerText.textContent = String(item.title || '');
    bannerLink.hidden = !item.link?.path;
    bannerLink.textContent = item.link?.label || '';
    bannerClose.hidden = item.dismissible === false;
  }
  function paintNoticeList() {
    const box = noticeHost;
    if (!box) return;
    box.setAttribute('aria-busy', noticeState === 'loading' || noticeState === 'idle' ? 'true' : 'false');
    const retry = () => { noticeState = 'loading'; paintNoticeList(); void loadNotices(); };
    if (!noticeItems.length) {
      if (noticeState === 'loading' || noticeState === 'idle') { box.replaceChildren(el('p', 'mnNone', T('loadingDots'))); return; }
      if (noticeState === 'fail') { box.replaceChildren(retryRow(T('me51_notice_load_fail'), retry)); return; }
      box.replaceChildren(el('p', 'mnNone', T('me51_notice_empty')));
      return;
    }
    const rows = [];
    if (noticeState === 'fail') rows.push(retryRow(T('me51_notice_load_fail'), retry));
    for (const item of noticeItems) {
      const article = el('article', 'opNoticeItem'); article.dataset.noticeId = String(item.id);
      const head = el('button', 'opNoticeHead'); head.type = 'button'; head.setAttribute('aria-expanded', 'false');
      const tag = el('span', 'opNoticeTag', T(NOTICE_KINDS[item.kind] || 'me51_nk_guide'));
      const title = el('span', 'opNoticeTitle', String(item.title || ''));
      const date = el('span', 'opNoticeDate', String(item.publishedAt || '').slice(0, 10));
      head.append(tag, title, date);
      let dot = null;
      if (!isNoticeSeen(item)) { dot = el('i', 'mnDot opNoticeDot'); dot.ariaLabel = T('me51_notice_unread'); head.append(dot); }
      const body = el('div', 'opNoticeBody'); body.hidden = true;
      const text = el('p', 'opNoticeText', String(item.body || ''));
      body.append(text);
      if (item.link?.path) {
        const link = button('opNoticeLink', item.link.label || T('me51_notice_see'), () => { void recordNotice('click', item.id); location.assign(item.link.path); });
        link.type = 'button'; body.append(link);
      }
      head.onclick = () => {
        const opening = body.hidden;
        body.hidden = !opening;
        head.setAttribute('aria-expanded', String(opening));
        if (opening && !isNoticeSeen(item)) {
          item.seen = true;
          void recordNotice('seen', item.id);
          dot?.remove();
          paintDots();
        }
      };
      article.append(head, body);
      rows.push(article);
    }
    box.replaceChildren(...rows);
  }
  function loadNotices() {
    if (noticeJob) return noticeJob;
    noticeJob = (async () => {
      try {
        const list = await raw('/api/notices');
        if (list.ok && list.data && typeof list.data === 'object') {
          noticeItems = Array.isArray(list.data.items) ? list.data.items : [];
          if (!owned()) {
            const seen = noticeSeen();
            for (const item of noticeItems) item.seen = seen.includes(String(item.id));
          }
          noticeState = 'ok';
        } else noticeState = 'fail';
        paintNoticeList(); paintDots();
        const active = await raw('/api/notices/active?channel=banner');
        if (active.ok && active.data && typeof active.data === 'object') {
          const list = Array.isArray(active.data.items) ? active.data.items : [];
          showBanner(chooseBanner(list, noticeDismissed()));
        }
      } catch {
        noticeState = 'fail'; paintNoticeList(); paintDots();
      }
    })().finally(() => { noticeJob = null; });
    return noticeJob;
  }
  function pageNotice() {
    const card = el('div', 'opCard');
    noticeHost = card;
    if (noticeState === 'idle') noticeState = 'loading';
    paintNoticeList();
    void loadNotices();
    return [card];
  }

  // ---------- #18 내 의견과 운영 답변 ----------
  const POST_STATUS = { received: 'me51_posts_status_received', reviewing: 'me51_posts_status_reviewing', fixed: 'me51_posts_status_fixed', later: 'me51_posts_status_later', closed: 'me51_posts_status_closed' };
  let posts = [], postsState = 'idle', postsJob = 0, postsHost = null;
  function paintPosts() {
    const box = postsHost;
    if (!box) return;
    box.setAttribute('aria-busy', postsState === 'loading' ? 'true' : 'false');
    const reload = () => void loadPosts({ markSeen: true });
    if (postsState === 'loading' && !posts.length) { box.replaceChildren(el('p', 'mnNone', T('loadingDots'))); return; }
    if (!posts.length) {
      if (postsState === 'login') { box.replaceChildren(el('p', 'mnNone', T('me51_posts_login'))); return; }
      if (postsState === 'fail') { box.replaceChildren(retryRow(T('me51_posts_load_fail'), reload)); return; }
      box.replaceChildren(el('p', 'mnNone', T('me51_posts_empty')));
      return;
    }
    const rows = [];
    if (postsState === 'fail') rows.push(retryRow(T('me51_posts_load_fail'), reload));
    for (const post of posts) rows.push(postNode(post));
    box.replaceChildren(...rows);
  }
  function followForm(post) {
    const form = el('form', 'opFollow');
    const input = el('input'); input.type = 'text'; input.name = 'followup'; input.maxLength = 2000; input.autocomplete = 'off';
    input.placeholder = T('me51_posts_follow_placeholder'); input.ariaLabel = T('me51_posts_follow_label');
    const submit = el('button', 'opBtn primary', T('me51_posts_follow_submit')); submit.type = 'submit';
    const err = el('p', 'opErr'); err.setAttribute('role', 'alert');
    form.append(input, submit, err);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.isComposing || e.keyCode === 229)) e.preventDefault(); });
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (submit.disabled) return;
      const text = input.value.trim();
      if (!text) { err.textContent = T('me51_posts_follow_needed'); input.focus(); return; }
      submit.disabled = true; err.textContent = '';
      const res = await raw('/api/board/mine/' + encodeURIComponent(post.id) + '/followup', { method: 'POST', body: { body: text } });
      submit.disabled = false;
      if (!res.ok) { err.textContent = errorText(res, T('me51_posts_follow_fail')); input.focus(); return; }
      LT.toast(T(res.data?.followup?.status === 'reviewing' ? 'me51_posts_follow_reviewing' : 'me51_posts_follow_done'));
      void loadPosts({ markSeen: true });
    };
    return form;
  }
  function replyNode(post, reply) {
    const box = el('div', 'opReply'); box.dataset.replyId = String(reply.id);
    const head = el('div', 'opReplyHead');
    const who = el('span', 'opReplyWho', reply.mine ? T('me51_posts_mine') : (reply.authorName ? T('me51_posts_ops') : T('me51_posts_reply')));
    if (reply.edited === true) who.append(el('small', 'opEdited', T('me51_posts_edited')));
    head.append(who);
    const body = el('p', 'opReplyBody', String(reply.body || ''));
    box.append(head, body);
    if (reply.canDelete === true) {
      const tools = el('span', 'opReplyTools');
      const edit = button('opLinkBtn', T('me51_posts_edit'), () => openEdit());
      const del = button('opLinkBtn', T('me51_posts_delete'), () => removeReply());
      edit.type = 'button'; del.type = 'button';
      const sep = el('span', 'opSep', '·'); sep.setAttribute('aria-hidden', 'true');
      tools.append(edit, sep, del);
      head.append(tools);
      function openEdit() {
        if (!box.isConnected || box.hidden) return;
        const form = el('form', 'opEditForm');
        const label = el('label', 'opField');
        const input = el('input'); input.type = 'text'; input.maxLength = 2000; input.autocomplete = 'off'; input.value = String(reply.body || ''); input.ariaLabel = T('me51_posts_edit_title');
        label.append(el('span', '', T('me51_posts_edit_title')), input);
        const acts = el('div', 'opFormActs');
        const save = el('button', 'opBtn primary', T('me51_posts_save')); save.type = 'submit';
        const cancel = el('button', 'opBtn', T('cancel')); cancel.type = 'button';
        acts.append(save, cancel);
        const err = el('p', 'opErr'); err.setAttribute('role', 'alert');
        form.append(label, acts, err);
        box.hidden = true; box.after(form); input.focus();
        cancel.onclick = () => { form.remove(); box.hidden = false; edit.focus(); };
        form.onsubmit = async (e) => {
          e.preventDefault();
          if (save.disabled) return;
          const text = input.value.trim();
          if (!text) { err.textContent = T('me51_posts_follow_needed'); input.focus(); return; }
          save.disabled = true; err.textContent = '';
          const res = await raw('/api/board/mine/' + encodeURIComponent(post.id) + '/followup/' + encodeURIComponent(reply.id), { method: 'PATCH', body: { body: text } });
          save.disabled = false;
          if (!res.ok) { err.textContent = errorText(res, T('me51_posts_edit_fail')); input.focus(); return; }
          LT.toast(T(res.data?.followup?.status === 'reviewing' ? 'me51_posts_edit_reviewing' : 'me51_posts_edit_done'));
          form.remove(); box.hidden = false;
          void loadPosts({ markSeen: true });
        };
      }
      async function removeReply() {
        if (del.disabled) return;
        del.disabled = true;
        try {
          const ok = await LT.ask(T('me51_posts_delete_confirm'), { okLabel: T('me51_delete'), cancelLabel: T('cancel') });
          if (!ok) return;
          const res = await raw('/api/board/mine/' + encodeURIComponent(post.id) + '/followup/' + encodeURIComponent(reply.id), { method: 'DELETE' });
          if (!res.ok) { LT.toast(errorText(res, T('me51_posts_delete_fail'))); return; }
          LT.toast(T('me51_posts_deleted'));
          void loadPosts({ markSeen: true });
        } finally { del.disabled = false; }
      }
    }
    return box;
  }
  function postNode(post) {
    const item = el('article', 'opPost'); item.dataset.postId = String(post.id);
    const head = el('div', 'opPostHead');
    const kind = el('span', 'opTag', T(post.kind === 'journal' ? 'me51_posts_kind_journal' : 'me51_posts_kind_opinion'));
    const no = el('span', 'opNo', '#' + String(post.id));
    const status = el('span', 'opState', T(POST_STATUS[post.status] || 'me51_posts_status_received')); status.dataset.status = String(post.status || '');
    const date = el('span', 'opDate', fmtDate(post.createdAt));
    head.append(kind, no, status, date);
    item.append(head);
    const ownTitle = String(post.title || '').trim(), bodyText = String(post.body || '').trim();
    if (ownTitle && !bodyText.startsWith(ownTitle)) item.append(el('h3', 'opPostTitle', ownTitle));
    item.append(el('p', 'opPostBody', String(post.body || '')));
    if ((post.status === 'fixed' || post.status === 'closed') && post.issueNumber) item.append(el('p', 'opIssue', T('me51_posts_issue', { number: post.issueNumber })));
    const replies = Array.isArray(post.replies) ? post.replies : [];
    if (replies.length) {
      const wrap = el('div', 'opReplies');
      for (const reply of replies) wrap.append(replyNode(post, reply));
      item.append(wrap);
    }
    if (post.kind === 'opinion') item.append(followForm(post));
    return item;
  }
  async function loadPosts({ markSeen = false } = {}) {
    const seq = ++postsJob;
    if (!posts.length) { postsState = 'loading'; paintPosts(); }
    const res = await raw('/api/board/mine');
    if (seq !== postsJob) return;
    if (res.ok && res.data && Array.isArray(res.data.posts)) {
      posts = res.data.posts;
      const seen = readSeenReplies(storage());
      if (markSeen) {
        for (const post of posts) for (const reply of Array.isArray(post.replies) ? post.replies : []) if (reply && Number.isInteger(reply.id)) seen.add(reply.id);
        writeSeenReplies(storage(), seen);
      }
      replyUnread = unreadReplyCount(posts, seen);
      postsState = 'ready';
    } else {
      postsState = res.status === 401 ? 'login' : 'fail';
    }
    paintDots(); paintPosts();
  }
  function pagePosts() {
    const card = el('div', 'opCard');
    postsHost = card;
    paintPosts();
    if (!owned()) { postsState = 'login'; paintPosts(); return [card]; }
    void loadPosts({ markSeen: true });
    return [card];
  }

  // ---------- #9 공개 아이디 ----------
  function pageHandle() {
    const card = el('div', 'opCard');
    const box = el('div', 'opBox');
    const currentRow = el('p', 'opCurrent');
    const currentValue = el('strong', 'opCurrentValue', T('loadingDots')); currentValue.id = 'opHandleCurrent';
    currentRow.append(el('span', 'opCurrentLabel', T('me51_handle_current')), currentValue);
    const note = el('p', 'opNote', T('me51_handle_note')); note.id = 'opHandleNote';
    const form = el('form', 'opForm'); form.id = 'opHandleForm'; form.noValidate = true;
    const label = el('label', 'opField');
    const input = el('input'); input.id = 'opHandleInput'; input.type = 'text'; input.maxLength = 20; input.autocomplete = 'off'; input.autocapitalize = 'off'; input.spellcheck = false;
    input.placeholder = T('me51_handle_placeholder'); input.setAttribute('aria-describedby', 'opHandleRule');
    label.append(el('span', '', T('me51_handle_input')), input);
    const rule = el('p', 'opNote'); rule.id = 'opHandleRule'; rule.textContent = T('me51_handle_rule');
    const suggestions = el('div', 'opSuggestions'); suggestions.id = 'opHandleSuggestions'; suggestions.setAttribute('role', 'group'); suggestions.ariaLabel = T('me51_handle_suggestions'); suggestions.hidden = true;
    const next = el('p', 'opNote opNext'); next.id = 'opHandleNext'; next.hidden = true;
    const err = el('p', 'opErr'); err.id = 'opHandleError'; err.setAttribute('role', 'alert');
    const acts = el('div', 'opFormActs');
    const save = button('opBtn primary', T('me51_handle_save'), null); save.id = 'opHandleSave'; save.type = 'submit';
    acts.append(save);
    const status = el('p', 'opStatus'); status.id = 'opHandleStatus'; status.setAttribute('role', 'status');
    form.append(label, rule, suggestions, next, err, acts, status);
    box.append(currentRow, note, form);
    card.append(box);
    let busy = false, seq = 0;
    function clearHints() { suggestions.replaceChildren(); suggestions.hidden = true; next.hidden = true; err.textContent = ''; status.textContent = ''; }
    function paintSuggestions(values) {
      suggestions.replaceChildren();
      const list = Array.isArray(values) ? values.filter((value) => typeof value === 'string' && value) : [];
      if (!list.length) { suggestions.hidden = true; return; }
      for (const value of list) {
        const pick = button('opChip', '@' + value, () => { input.value = value; input.focus(); });
        pick.type = 'button'; pick.dataset.handleSuggestion = value;
        suggestions.append(pick);
      }
      suggestions.hidden = false;
    }
    async function load() {
      const n = ++seq;
      currentValue.textContent = T('loadingDots');
      const res = await raw('/api/account/handle');
      if (n !== seq || !card.isConnected) return;
      if (!res.ok) {
        currentValue.textContent = res.status === 401 ? T('me51_handle_login_view') : T('me51_handle_load_fail');
        return;
      }
      const handle = typeof res.data?.handle === 'string' ? res.data.handle : '';
      currentValue.textContent = handle ? '@' + handle : T('me51_handle_none');
      input.value = handle;
      clearHints();
    }
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      if (!owned()) { err.textContent = T('me51_handle_login'); return; }
      if (!await Agree.ask() || busy) return;   // #3182
      busy = true;
      const n = ++seq;
      clearHints();
      save.disabled = true; save.textContent = T('me51_handle_saving');
      const res = await raw('/api/account/handle', { method: 'PUT', body: { handle: input.value } });
      if (n !== seq) return;
      busy = false; save.disabled = false; save.textContent = T('me51_handle_save');
      if (res.ok) {
        const handle = typeof res.data?.handle === 'string' && res.data.handle ? res.data.handle : input.value.trim().toLowerCase();
        currentValue.textContent = handle ? '@' + handle : T('me51_handle_none');
        input.value = handle;
        status.textContent = T('me51_handle_saved');
        if (typeof LT.toast === 'function') LT.toast(T('me51_handle_saved'));
        return;
      }
      err.textContent = T(handleErrorKey(res));
      if (res.status === 409) paintSuggestions(res.suggestions);
      if (res.status === 429 && res.nextChangeAt) {
        const when = fmtWhen(res.nextChangeAt);
        if (when) { next.textContent = T('me51_handle_next', { when }); next.hidden = false; }
      }
      input.focus();
    });
    void load();
    return [card];
  }

  // ---------- #10 한마디와 대표 트리 ----------
  function pageProfile() {
    const card = el('div', 'opCard');
    const note = el('p', 'opNote opPad', T('me51_prof_note')); note.id = 'opProfNote';
    const loading = el('p', 'mnNone', T('loadingDots')); loading.id = 'opProfLoading';
    const form = el('form', 'opForm opPad'); form.id = 'opProfForm'; form.noValidate = true; form.hidden = true;
    const bioLabel = el('label', 'opField');
    const bio = el('input'); bio.id = 'opProfBio'; bio.type = 'text'; bio.maxLength = 60; bio.autocomplete = 'off'; bio.spellcheck = false;
    bio.placeholder = T('me51_prof_bio_placeholder'); bio.setAttribute('aria-describedby', 'opProfBioRule opProfCount');
    bioLabel.append(el('span', '', T('me51_prof_bio')), bio);
    const count = el('p', 'opCount'); count.id = 'opProfCount'; count.setAttribute('aria-live', 'polite');
    const rule = el('p', 'opNote'); rule.id = 'opProfBioRule'; rule.textContent = T('me51_prof_bio_rule', { max: 60 });
    const hiddenWarn = el('p', 'opWarn'); hiddenWarn.id = 'opProfBioHidden'; hiddenWarn.hidden = true; hiddenWarn.textContent = T('me51_prof_bio_hidden');
    const treeLabel = el('label', 'opField'); treeLabel.htmlFor = 'opProfTree';
    const tree = el('select'); tree.id = 'opProfTree'; tree.setAttribute('aria-describedby', 'opProfTreeNote');
    treeLabel.append(el('span', '', T('me51_prof_tree')), tree);
    const treeNote = el('p', 'opNote'); treeNote.id = 'opProfTreeNote';
    const err = el('p', 'opErr'); err.id = 'opProfError'; err.setAttribute('role', 'alert');
    const acts = el('div', 'opFormActs');
    const save = button('opBtn primary', T('me51_prof_save'), null); save.id = 'opProfSave'; save.type = 'submit';
    acts.append(save);
    const status = el('p', 'opStatus'); status.id = 'opProfStatus'; status.setAttribute('role', 'status');
    form.append(bioLabel, count, rule, hiddenWarn, treeLabel, treeNote, err, acts, status);
    card.append(note, loading, form);
    let profile = null, state = 'loading', busy = false, seq = 0, pendingTree = null;
    const choices = () => Array.isArray(profile?.choices) ? profile.choices.filter((row) => row && typeof row.treeId === 'string') : [];
    function paintCount() { count.textContent = T('me51_prof_count', { count: bioLength(bio.value), max: 60 }); }
    function paintTreeNote() {
      const list = choices(), picked = tree.value;
      let key = 'me51_prof_tree_note';
      if (!list.length) key = 'me51_prof_tree_none';
      else if (!picked && profile?.representativeTreeId && !profile.representativeActive) key = 'me51_prof_tree_inactive';
      treeNote.textContent = T(key);
    }
    function paintTrees() {
      const list = choices();
      const keep = pendingTree !== null ? pendingTree : (profile?.representativeActive ? profile.representativeTreeId : '');
      const auto = el('option', '', T('me51_prof_tree_auto')); auto.value = '';
      const options = list.map((row) => { const option = el('option', '', String(row.title || '').trim() || T('me51_prof_untitled')); option.value = row.treeId; return option; });
      tree.replaceChildren(auto, ...options);
      tree.value = list.some((row) => row.treeId === keep) ? keep : '';
      tree.disabled = busy || !list.length;
      paintTreeNote();
    }
    function paint() {
      loading.hidden = state === 'ready';
      form.hidden = state !== 'ready';
      loading.textContent = state === 'fail' ? T('me51_prof_load_fail') : T('loadingDots');
      if (state !== 'ready') return;
      hiddenWarn.hidden = !profile?.bioHidden;
      bio.disabled = busy; save.disabled = busy;
      if (busy) save.setAttribute('aria-busy', 'true'); else save.removeAttribute('aria-busy');
      paintCount(); paintTrees();
    }
    function fill(next) {
      profile = next && typeof next === 'object' ? next : {};
      bio.value = typeof profile.bio === 'string' ? profile.bio : '';
    }
    bio.addEventListener('input', () => { paintCount(); err.textContent = ''; status.textContent = ''; });
    tree.addEventListener('change', () => { err.textContent = ''; status.textContent = ''; paintTreeNote(); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy || state !== 'ready') return;
      err.textContent = ''; status.textContent = '';
      if (bioLength(bio.value) > 60) { err.textContent = T('me51_prof_bio_too_long'); bio.focus(); return; }
      if (!await Agree.ask() || busy) return;   // #3182
      pendingTree = tree.value;
      busy = true; save.textContent = T('me51_prof_saving'); paint();
      const n = ++seq;
      const res = await raw('/api/community/me/profile', { method: 'PUT', body: { bio: bio.value.trim() || null, representativeTreeId: tree.value || null } });
      if (n !== seq) return;
      busy = false; save.textContent = T('me51_prof_save');
      if (!res.ok) {
        paint();
        const key = profileErrorKey(res);
        err.textContent = T(key);
        if (key.startsWith('me51_prof_bio')) bio.focus();
        return;
      }
      pendingTree = null;
      fill(res.data?.profile);
      state = 'ready';
      paint();
      status.textContent = T('me51_prof_saved');
      if (typeof LT.toast === 'function') LT.toast(T('me51_prof_saved'));
    });
    async function load() {
      const n = ++seq;
      const res = await raw('/api/community/me/profile');
      if (n !== seq || !card.isConnected) return;
      if (!res.ok) { state = 'fail'; paint(); return; }
      fill(res.data?.profile);
      state = 'ready';
      paint();
    }
    paint();
    void load();
    return [card];
  }

  // ---------- 메뉴와 표시 점 ----------
  function paintDots() {
    noticeUnread = noticeItems.filter((item) => !isNoticeSeen(item)).length;
    for (const i of document.querySelectorAll('[data-me51-any]')) i.hidden = noticeUnread + replyUnread <= 0;
    for (const dot of document.querySelectorAll('[data-me51-dot="notices"]')) {
      dot.hidden = noticeUnread <= 0;
      const btn = dot.closest('button');
      if (btn) btn.ariaLabel = T('me51_op_notice') + (noticeUnread > 0 ? ' · ' + T('me51_unread_notices', { n: noticeUnread }) : '');
    }
    for (const dot of document.querySelectorAll('[data-me51-dot="posts"]')) {
      dot.hidden = replyUnread <= 0;
      const btn = dot.closest('button');
      if (btn) btn.ariaLabel = T('me51_op_posts') + (replyUnread > 0 ? ' · ' + T('me51_unread_replies', { n: replyUnread }) : '');
    }
  }
  // 내 메뉴 첫 화면의 [설정] 줄에 서는 점: 안 읽은 운영 공지나 답변이 설정 안에 있을 때만 보인다.
  function dot() { const i = el('i', 'mnDot'); i.dataset.me51Any = ''; i.hidden = noticeUnread + replyUnread <= 0; void loadNotices(); if (owned()) void loadPosts({ markSeen: false }); return i; }
  function menuItem(id, labelKey, page, dotKey) {
    const b = button('mnLi', '', () => { if (typeof Mine === 'object' && typeof Mine.go === 'function') Mine.go(page); });
    b.id = id; b.dataset.to = page; b.dataset.me51 = page;
    b.append(el('span', '', T(labelKey)));
    if (dotKey) { const dot = el('i', 'mnDot'); dot.dataset.me51Dot = dotKey; dot.hidden = true; b.append(dot); }
    b.append(el('em'));
    return b;
  }
  function menu() {
    const card = el('div', 'mnCard');
    card.append(
      menuItem('opNoticeBtn', 'me51_op_notice', 'opNotice', 'notices'),
      menuItem('opMyPostsBtn', 'me51_op_posts', 'opMyPosts', 'posts'),
      menuItem('opHandleBtn', 'me51_op_handle', 'opHandle'),
      menuItem('opProfileBtn', 'me51_op_profile', 'opProfile')
    );
    paintDots();
    void loadNotices();
    if (owned()) void loadPosts({ markSeen: false });
    return [el('h3', 'mnG', T('me51_group')), card];
  }
  const names = { opNotice: 'me51_op_notice', opMyPosts: 'me51_op_posts', opHandle: 'me51_op_handle', opProfile: 'me51_op_profile' };
  const pages = { opNotice: pageNotice, opMyPosts: pagePosts, opHandle: pageHandle, opProfile: pageProfile };

  // ---------- 처음 열 때: 띠·안 읽은 수, 다시 돌아올 때 새로 읽기 ----------
  function refreshAll() {
    void loadNotices();
    if (owned()) void loadPosts({ markSeen: false });
  }
  addEventListener('focus', () => { if (document.visibilityState !== 'hidden') refreshAll(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshAll(); });
  Promise.resolve(typeof Store === 'object' && Store && typeof Store.ready === 'function' ? Store.ready() : null)
    .catch(() => {}).then(() => refreshAll());

  return { menu, dot, names, pages, refreshDots: paintDots, refreshAll };
})();
globalThis.Me51 = Me51;
