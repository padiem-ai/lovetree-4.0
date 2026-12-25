(function () {
  const board = (window.LT58Board = window.LT58Board || {});
  const selection = (board.selection = board.selection || {});
  const emotionText = value => {
    const text = String(value ?? '').trim();
    return window.LT41_I18N?.t(text || 'emotion.unpicked') ?? text;
  };

  // #1865: a public board also shows the quiet count line in the card detail panel.
  function mountDetailAppeal(id) {
    void import('/v41/same-moment-appeal.mjs').then(({ mountSameMomentSlot }) => {
      const anchor = $('#dBasic')?.closest('.section');
      if (anchor && selected === id) mountSameMomentSlot({ anchor, momentId: id });
    }).catch(() => {});
    // #2347: 반응 줄은 단추 줄(#detailActions) 바로 아래 — 공용 한 벌(detail-reactions.mjs)을 쓴다.
    void import('/v41/detail-reactions.mjs').then(({ mountDetailReactions }) => {
      const anchor = $('#detailActions');
      if (anchor && selected === id) mountDetailReactions({ anchor, momentId: id });
    }).catch(() => {});
  }

  function selectInitial(id, open = true) {
    selected = id;
    mobilePicker?.select(id);
    document
      .querySelectorAll('.card')
      .forEach(c => c.classList.toggle('selected', c.dataset.id === id));
    // #1919 51번: 큰 판 전체 보기의 가벼운 판도 고른 순간을 표시한다.
    document
      .querySelectorAll('.boardDot')
      .forEach(c => c.classList.toggle('selected', c.dataset.id === id));
    if (open) {
      let m = moments.find(x => x.id === id);
      const _ti = titleInfo(m);
      $('#dTitle').textContent = _ti.main;
      const _ds = $('#detailSub');
      if (_ds) {
        _ds.textContent = _ti.sub ? '▶ ' + _ti.sub : '';
        _ds.hidden = !_ti.sub;
      }
      const _md = m.mediaMetadata || {},
        _src = [_md.title || _ti.sub, _md.channel].filter(x => typeof x === 'string' && x.trim()),
        _srcText = _src.length
          ? _src.length > 1
            ? _src[0] + ' (' + _src[1] + ')'
            : _src[0]
          : m.source;
      $('#dBasic').innerHTML =
        `${esc(dateText(m.date))}${m.first ? ' <span class="firstMark" title="' + (window.LT41_I18N?.t('board.firstMoment') ?? '첫 순간') + '">●</span>' : ''}<br><b>${esc(emotionText(m.emotion))}</b> · ${esc(_srcText)}${m.memo && !connections.some(c => c.a === id && c.why === m.memo) ? `<br><br>${esc(m.memo)}` : ''}`;
      let outs = connections.filter(c => c.kind === 'parent' && c.a === id),
        ins = connections.filter(c => c.kind === 'parent' && c.b === id);
      // #553 뒤: '다음 순간'·'이전 순간'을 목차 글씨가 아니라 누르는 단추로 내놓는다(키보드 Tab·Enter도).
      // 누르면 판이 그 카드로 부드럽게 이동하고 카드가 선택되며 상세가 그 순간으로 바뀐다(focusBoardMoment).
      // 이유(why) 글은 단추 아래 작은 글씨로 그대로. 3개 넘으면 '나머지 N개 보기'를 유지한다.
      const _row = (c, dir) =>
        `<button type="button" class="connCard" data-cid="${c.id}" data-dir="${dir}"><span class="connName">${esc(titleMain(moments.find(x => x.id === (dir === 'next' ? c.b : c.a))))}</span>${c.why && c.why !== '관련 순간' ? `<span class="connWhy">${esc(c.why)}</span>` : ''}</button>`;
      const _rows = outs.map(c => _row(c, 'next'));
      $('#dConn').innerHTML = _rows.length
        ? _rows.slice(0, 3).join('<br><br>') +
          (_rows.length > 3
            ? `<details><summary>${window.LT41_I18N?.t('board.moreCount', { count: _rows.length - 3 }) ?? ('나머지 ' + (_rows.length - 3) + '개 보기')}</summary>${_rows.slice(3).join('<br><br>')}</details>`
            : '')
        : ins.length
          ? ins.map(c => _row(c, 'prev')).join('<br><br>')
          : (window.LT41_I18N?.t('board.noNextYet') ?? '아직 다음 순간이 없어요');
      $('#detail').classList.add('open');
      mountDetailAppeal(id);
    }
  }

  function selectMoment(id, open = true, opener = null) {
    // 같은 순간의 내용을 새로 그릴 때는 처음 상세를 연 단추를 기억한다.
    if (open && (opener || selected !== id || !$('#detail').classList.contains('open'))) {
      boardDetailOpener = opener;
    }
    const previousState = { lt58View: { ...view }, lt58Scroll: { left: viewport.scrollLeft, top: viewport.scrollTop } };
    if (!restoringBoardPanel) rememberBoardState();
    if (open && !restoringBoardPanel) LTDEMO.select(id, previousState);
    selected = id;
    mobilePicker?.select(id);
    document
      .querySelectorAll('.card')
      .forEach(c => c.classList.toggle('selected', c.dataset.id === id));
    // #1919 51번: 큰 판 전체 보기의 가벼운 판도 고른 순간을 표시한다.
    document
      .querySelectorAll('.boardDot')
      .forEach(c => c.classList.toggle('selected', c.dataset.id === id));
    if (open) {
      let m = moments.find(x => x.id === id);
      if (!m) return;
      const _ti = titleInfo(m);
      $('#dTitle').textContent = _ti.main;
      const _ds = $('#detailSub');
      if (_ds) {
        _ds.textContent = _ti.sub ? '▶ ' + _ti.sub : '';
        _ds.hidden = !_ti.sub;
      }
      // #601: 플레이어가 맨 위, 내 마음은 크게(비어 있으면 입력칸), 감정·날짜·트리 한 줄.
      $('#detailPlayer').innerHTML = detailPlayerHTML(m);
      const _heart = $('#dHeart'),
        _input = $('#dHeartInput'),
        _save = $('#dHeartSave');
      // #1919 9번: 저장할 수 없는 보드(공유 주소로 연 방문자)에는 마음 적기 칸·'마음 저장'을 내지 않는다 — 적어도 저장되지 않는다.
      // 남긴 마음이 없으면 그 줄(이름표 포함)을 통째로 접는다.
      const _canWrite = canEditBoard;
      // #2165: 남의 트리(방문·공유·예시)에서는 마음 줄 이름표를 '내가 남긴 마음'이 아니라 '남긴 마음'으로 쓴다.
      const _heartLabel = $('#dHeartLabel');
      if (_heartLabel) {
        const _noteKey = _canWrite ? 'detail.momentNoteMine' : 'detail.momentNoteOther';
        const _noteText = window.LT41_I18N?.t?.(_noteKey);
        _heartLabel.textContent = _noteText && _noteText !== _noteKey ? _noteText : (_canWrite ? '내가 남긴 마음' : '남긴 마음');
      }
      if (_heart) {
        if (m.memo) {
          _heart.hidden = false;
          _heart.textContent = m.memo;
          if (_input) _input.hidden = true;
          if (_save) _save.hidden = true;
        } else {
          _heart.hidden = true;
          _heart.textContent = '';
          if (_input) {
            _input.hidden = !_canWrite;
            _input.value = '';
          }
          if (_save) _save.hidden = !_canWrite;
        }
        const _section = _heart.closest('.section');
        if (_section) _section.hidden = !m.memo && !_canWrite;
      }
      const _treeName = document.getElementById('treeTitleText')?.textContent || '';
      $('#dBasic').innerHTML =
        `<b>${esc(emotionText(m.emotion))}</b> · ${esc(dateText(m.date))}${m.first ? ' <span class="firstMark" title="' + (window.LT41_I18N?.t('board.firstMoment') ?? '첫 순간') + '">●</span>' : ''}${_treeName ? ` · ${esc(_treeName)}` : ''}`;
      let outs = connections.filter(c => c.kind === 'parent' && c.a === id),
        ins = connections.filter(c => c.kind === 'parent' && c.b === id);
      // #583 규칙 한 벌: 다음 3개 + '나머지 N개 보기', 다음이 없으면 이전. board.js open()과 같은 규칙이다.
      const _rowsHTML = rows =>
        rows.length > 3
          ? rows.slice(0, 3).join('') +
            `<details><summary>${window.LT41_I18N?.t('board.moreCount', { count: rows.length - 3 }) ?? ('나머지 ' + (rows.length - 3) + '개 보기')}</summary>${rows.slice(3).join('')}</details>`
          : rows.join('');
      $('#dConn').innerHTML = outs.length
        ? _rowsHTML(outs.map(c => connRow(c, 'next')))
        : ins.length
          ? _rowsHTML(ins.map(c => connRow(c, 'prev')))
          : (window.LT41_I18N?.t('board.noConnectedYet') ?? '아직 이어진 순간이 없어요');
      hideToast();
      $('#detail').classList.add('open');
      mountDetailAppeal(id);
      const _st = LT58Model.detailButtonState(ins, outs);
      const _cin = $('#cinemaFromMoment');
      if (_cin) {
        // #2165: 상세 재생 단추 이름은 사전 키(map.playFromHere)로 맞춘다 — 사전이 없으면 HTML의 같은 한국어 이름을 둔다.
        const _here = window.LT41_I18N?.t?.('map.playFromHere');
        if (_here && _here !== 'map.playFromHere') {
          _cin.textContent = _here;
          const _ariaBase = _here.replace(/^▶\s*/, '');
          const _aria = window.LT41_I18N?.t('board.playFromHereAria', { label: _ariaBase }) ?? (_ariaBase + ' — 이 순간부터 이어진 길을 재생합니다');
          _cin.setAttribute('aria-label', _aria);
          _cin.dataset.ltTip = _aria;
        }
        // 다음 연결이 없어도 선택한 순간 자체는 감상할 수 있다.
        _cin.disabled = !m;
        _cin.title = _st.nextDisabled ? (window.LT41_I18N?.t('board.watchThisMoment') ?? '이 순간을 감상합니다') : '';
      }
      // 'YouTube에서 열기' — 원본 주소가 있을 때만 보인다.
      // #891: 'YouTube ↗'는 단추가 아니라 영상 바로 아래 작은 링크(#836와 같은 모양) — 원본 주소가 있을 때만 보인다.
      const _ytLink = $('#detailYtLink'),
        _ytRow = $('#ytLinkRow');
      if (_ytLink && _ytRow) {
        const _u = window.__LT58YT?.originalUrl?.(m) || m.url || '';
        _ytRow.hidden = !_u;
        if (_u) {
          _ytLink.href = _u;
          // #791: 출처 이름은 주소 판정 한 벌(LTMedia.describe의 sourceLabel)에서 읽는다 — 틱톡은 'TikTok ↗', 그 밖은 기존 'YouTube ↗'.
          let _label = '';
          try { _label = window.LTMedia?.describe?.(_u)?.sourceLabel || ''; } catch {}
          _ytLink.textContent = _label || 'YouTube ↗';
        }
      }
      // 이슈 327 2부: 내 기록(서버)의 순간 상세에서 다른 트리로 옮기기. 공유·예시는 숨긴다.
      // #891: 단추는 이제 판 HTML의 '⋯ 더 보기' 메뉴 안에 있다 — 누름 길만 여기서 맞춘다.
      const mv = $('#detailMoveBtn');
      if (mv)
        mv.hidden = !(
          window.parent !== window &&
          window.parent.LT41 &&
          window.parent.LT41.source === 'server' &&
          !LTDEMO.readOnly
        );
    }
  }

  function openEdit() {
    const m = moments.find(x => x.id === selected);
    if (!m || LTDEMO.readOnly) return;
    parent.postMessage({ type: globalThis.LT41_MSG.write, mode: 'edit', treeId: LTDEMO.treeId, momentId: m.id }, location.origin);
  }

  const originalUrl = m => window.LT58Board.cards.media.originalUrl(m);
  function openViewer(id, order = null) {
    const m = moments.find(x => x.id === id);
    if (!m) return;
    // 보드의 현재 날짜순 또는 내 배치 순서를 그대로 사용한다.
    const ids = order || (boardMode === 'date' ? LT58Model.dateDescOrder(moments) : momentOrder).filter(id => moments.some(x => x.id === id));
    const index = ids.indexOf(id);
    const url = originalUrl(m) || m.url || '';
    const sequence = { items: ids.map(id => ({id})), index, open: next => openViewer(next, ids) };
    LTMedia.openLightbox(url, titleMain(m) || (window.LT41_I18N?.t('board.momentFallback') ?? '순간'), LTMedia.verticalVideo(url, m.mediaMetadata), {
      head: LTLabels.type(m.originalType || m.type), emotion: emotionText(m.emotion), date: m.date,
      source: m.source || '', url: originalUrl(m) || '', keywords: m.keywords || [], memo: m.memo || '', sequence, startSeconds: m.startSeconds, endSeconds: m.endSeconds,
      thumbnail: m.mediaMetadata?.thumbnail || m.mediaMetadata?.thumbnailUrl || ''
    });
    // 교체 직전에 잡은 설명 줄만 사용한다. 늦게 온 모듈이 다른 순간에 붙지 않는다.
    const anchor = document.querySelector('.lt-lightbox .lt-lightbox-meta');
    void import('/v41/same-moment-appeal.mjs').then(({mountSameMomentSlot})=>{
      if(anchor?.isConnected)mountSameMomentSlot({anchor,momentId:m.id});
    }).catch(()=>{});
  }

  function bindDetailActions() {
    const moveBtn = $('#detailMoveBtn');
    if (moveBtn)
      moveBtn.addEventListener('click', () => {
        if (selected)
          parent.postMessage(
            { type: globalThis.LT41_MSG.move, momentId: selected },
            location.origin
          );
      });
    const mapBtn = $('#detailMapBtn');
    if (mapBtn)
      mapBtn.addEventListener('click', () => {
        if (selected)
          globalThis.LT41_postViewMessage({
            type: globalThis.LT41_MSG.openNetwork,
            treeId: window.parent?.LT41?.tree?.id,
            momentId: selected
          });
      });
  }

  selection.selectInitial = selectInitial;
  selection.selectMoment = selectMoment;
  selection.openEdit = openEdit;
  selection.openViewer = openViewer;
  window.selectMoment = selectMoment;
  window.openEdit = openEdit;
  window.openViewer = openViewer;
  bindDetailActions();
})();
