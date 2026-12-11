(function () {
  const board = (window.LT58Board = window.LT58Board || {});
  const filters = (board.filters = board.filters || {});
  const pickerState = filters.pickerState || (filters.pickerState = {
    refreshes: new WeakMap(), bound: new WeakSet()
  });
  const keywordRefreshes = pickerState.refreshes;
  const keywordBound = pickerState.bound;
  let chooserOrigin = null;
  const collectPathFrom = start => LT58Model.collectPath(start, moments.length, connections);

  function pulseConnection(c, after) {
    let g = threadLayer.querySelector(`[data-cid="${c.id}"]`);
    if (!g) {
      after?.();
      return;
    }
    g.classList.add('selectedPath');
    let p = g.querySelector('.threadColor');
    animateHotTip(p, 760).then(() => {
      setTimeout(() => g.classList.remove('selectedPath'), 600);
      after?.();
    });
  }
  function moveViaConnection(c) {
    $('#nextChooser').classList.remove('open');
    pulseConnection(c, () => focusBoardMoment(c.b));
  }
  function chooseNext(dir = 'next') {
    chooserOrigin = dir === 'next' ? $('#nextMoment') : $('#prevMoment');
    $('#nextChooserTitle').textContent = dir === 'next' ? (window.LT41_I18N?.t('board.nextPathPick') ?? '다음 경로 선택') : (window.LT41_I18N?.t('board.prevPathPick') ?? '이전 경로 선택');
    let list = LT58Model.nextConnections(dir, selected, connections);
    if (!list.length)
      return toast(
        dir === 'next' ? (window.LT41_I18N?.t('board.noNextToast') ?? '다음으로 연결된 순간이 없어요.') : (window.LT41_I18N?.t('board.noPrevToast') ?? '이전으로 연결된 순간이 없어요.')
      );
    if (list.length === 1) {
      let c = list[0];
      if (dir === 'next') moveViaConnection(c);
      else {
        pulseConnection(c, () => focusBoardMoment(c.a));
      }
      return;
    }
    let box = $('#nextChoices');
    box.innerHTML = list
      .map(c => {
        let target =
          dir === 'next' ? moments.find(m => m.id === c.b) : moments.find(m => m.id === c.a);
        return `<button class="routeChoice" data-cid="${c.id}" data-dir="${dir}">${esc(titleMain(target))}<small>${esc(c.why)}</small></button>`;
      })
      .join('');
    pushBoardPanel('chooser');
    $('#nextChooser').classList.add('open');
  }
  function closeChooser() {
    $('#nextChooser').classList.remove('open');
    chooserOrigin?.focus();
  }
  function highlightPath(start = selected) {
    let p = collectPathFrom(start);
    activePathIds = new Set(p.ids);
    activePathConns = new Set(p.cons);
    applyPathHighlight();
    return p;
  }
  function applyPathHighlight() {
    document
      .querySelectorAll('.card')
      .forEach(el => el.classList.toggle('pathMember', activePathIds.has(el.dataset.id)));
    // #1919 51번: 큰 판 전체 보기의 가벼운 판도 고른 길을 표시한다.
    document
      .querySelectorAll('.boardDot')
      .forEach(el => el.classList.toggle('pathMember', activePathIds.has(el.dataset.id)));
  }

  function updateKeywordFilter() {
    let vals = [...new Set(moments.flatMap(m => m.keywords || []))].sort();
    $('#keywordFilter').innerHTML =
      '<option value="all">' + (window.LT41_I18N?.t('board.allKeywords') ?? '모든 키워드') + '</option>' +
      vals.map(v => `<option value="${esc(v)}">#${esc(v)}</option>`).join('');
  }
  function applyFilters() {
    scheduleBoardMoreHint();
    const state = currentFilterState();
    const byId = new Map(moments.map(m => [m.id, m]));
    document.querySelectorAll('.card').forEach(el => {
      const m = byId.get(el.dataset.id);
      const ok = LT58Model.filterVisible(m, state, connections);
      el.classList.toggle('filteredOut', !ok);
    });
    // #1919 51번: 큰 판 전체 보기의 가벼운 판도 같은 필터를 받는다.
    document.querySelectorAll('.boardDot').forEach(el => {
      el.classList.toggle('filteredOut', !LT58Model.filterVisible(byId.get(el.dataset.id), state, connections));
    });
  }
  function tagChipText(raw) {
    try {
      const tl = window.LTTagLine;
      if (tl && tl.parseTag && tl.chipText) {
        const p = tl.parseTag(raw);
        if (p) return tl.chipText(p);
      }
    } catch (e) {}
    return '#' + raw;
  }
  function keywordPickerHTML(prefix, selected = []) {
    const sel = selected || [];
    const offFixed = LT_KEYWORDS.filter(k => !sel.includes(k));
    const btn = (k, on, custom) =>
      `<button type="button" class="keywordBtn ${on ? 'on' : ''}${custom ? ' is-custom-tag' : ''}" data-key="${custom ? esc(k) : k}"${custom ? ` aria-label="${esc(window.LT41_I18N?.t('board.tagRemoveAria', { tag: tagChipText(k) }) ?? (tagChipText(k) + ' · 누르면 태그를 뗀다'))}"` : ''}>${custom ? esc(tagChipText(k)) : k}</button>`;
    return `<div class="label keywordPickerLead">${window.LT41_I18N?.t('board.keywordsMulti') ?? 'KEYWORDS · 다중선택'}</div><div class="keywordPicker" id="${prefix}KeywordPicker">${sel.map(k => btn(k, true, !LT_KEYWORDS.includes(k))).join('')}${offFixed.map(k => btn(k, false, false)).join('')}</div><div class="keywordAddRow"><input class="field" id="${prefix}CustomKeyword" placeholder="${window.LT41_I18N?.t('board.customKeywordPlaceholder') ?? '커스텀 키워드 추가'}" aria-label="${window.LT41_I18N?.t('board.newTagAria') ?? '새 태그 추가'}"><button type="button" class="miniBtn keywordAddBtn" id="${prefix}AddKeyword">${window.LT41_I18N?.t('board.addKeywordBtn') ?? '추가'}</button></div>`;
  }
  function bindKeywordPicker(prefix, refresh) {
    let box = $(`#${prefix}KeywordPicker`);
    keywordRefreshes.set(box, refresh);
    if (!keywordBound.has(box)) {
      keywordBound.add(box);
      box.addEventListener('click', e => {
        let b = e.target.closest('.keywordBtn');
        if (!b) return;
        b.classList.toggle('on');
        keywordRefreshes.get(box)?.();
      });
    }
    const add = $(`#${prefix}AddKeyword`);
    keywordRefreshes.set(add, refresh);
    if (!keywordBound.has(add)) {
      keywordBound.add(add);
      add.addEventListener('click', () => {
        let v = $(`#${prefix}CustomKeyword`).value.trim();
        if (!v) return;
        let existing = [...box.querySelectorAll('.keywordBtn')].find(b => b.dataset.key === v);
        if (existing) {
          existing.classList.add('on');
        } else {
          let b = document.createElement('button');
          b.type = 'button';
          b.className = 'keywordBtn on is-custom-tag';
          b.dataset.key = v;
          b.textContent = tagChipText(v);
          box.appendChild(b);
        }
        $(`#${prefix}CustomKeyword`).value = '';
        keywordRefreshes.get(add)?.();
      });
    }
  }

  Object.assign(filters, {
    collectPathFrom,
    updateKeywordFilter,
    applyFilters,
    chooseNext,
    closeChooser,
    applyPathHighlight
  });
  Object.assign(window, {
    updateKeywordFilter,
    applyFilters,
    tagChipText,
    keywordPickerHTML,
    bindKeywordPicker,
    chooseNext,
    closeChooser,
    highlightPath,
    applyPathHighlight,
    moveViaConnection,
    pulseConnection
  });
})();
