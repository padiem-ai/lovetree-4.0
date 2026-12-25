(function () {
  const board = (window.LT58Board = window.LT58Board || {});
  const composer = (board.composer = board.composer || {});
  const emotionText = value => {
    const text = String(value ?? '').trim();
    return window.LT41_I18N?.t(text || 'emotion.unpicked') ?? text;
  };

  // #2022: 파일 올리기를 막는 동안에는 로컬 파일을 고르는 유형(사진·영상) 자리에 링크 칸을 둔다.
  const uploadsOn = () => window.LT41_UPLOADS_ENABLED === true;
  function formInitial(type) {
    if (!uploadsOn() && (type === 'photo' || type === 'video')) type = 'link';
    let a = $('#formArea');
    if (type === 'photo')
      a.innerHTML =
        '<input class="field" id="mediaFile" type="file" accept="image/*" aria-label="' + (window.LT41_I18N?.t('board.pickImageAria') ?? '그림 파일 고르기') + '"><div class="mediaFieldNote">' + (window.LT41_I18N?.t('board.photoNoteLocal') ?? '로컬 이미지는 브라우저 안에서만 미리 봅니다.') + '</div>';
    else if (type === 'video')
      a.innerHTML =
        '<input class="field" id="mediaFile" type="file" accept="video/*" aria-label="' + (window.LT41_I18N?.t('board.pickVideoAria') ?? '영상 파일 고르기') + '"><div class="mediaFieldNote">' + (window.LT41_I18N?.t('board.mutedPreviewNote') ?? '선택/hover 시 muted preview.') + '</div>';
    else if (type === 'link' || type === 'youtube')
      a.innerHTML =
        '<input class="field" id="urlField" placeholder="https://..."  aria-label="' + (window.LT41_I18N?.t('board.linkUrlAria') ?? '링크 주소') + '"><div class="mediaFieldNote">' + (window.LT41_I18N?.t('board.protoParserNote') ?? 'Prototype metadata parser · 실제 crawler 아님.') + '</div>';
    else
      a.innerHTML =
        '<textarea class="field" id="noteField" rows="3" placeholder="' + (window.LT41_I18N?.t('board.notePlaceholder') ?? '남기고 싶은 문장') + '" aria-label="' + (window.LT41_I18N?.t('board.noteLabel') ?? '마음 한마디') + '">' + (window.LT41_I18N?.t('board.noteDefaultText') ?? '좋아하게 된 이유를 잊고 싶지 않았어요.') + '</textarea>';
  }

  function styleFieldsHTML(prefix, m = {}) {
    return `<div class="extraFields"><select class="field selectField" id="${prefix}Emotion" aria-label="${window.LT41_I18N?.t('board.emotionPickAria') ?? '감정 고르기'}">${LT_EMOTIONS.map(x => `<option value="${esc(x)}" ${x === (m.emotion || '설렘') ? 'selected' : ''}>${esc(emotionText(x))}</option>`).join('')}</select><input class="field" id="${prefix}Source" placeholder="source label" value="${esc(m.source || '내 보관함')}" aria-label="${window.LT41_I18N?.t('board.sourceAria') ?? '출처'}"><select class="field selectField" id="${prefix}PinStyle" aria-label="${window.LT41_I18N?.t('board.pinStyleAria') ?? '핀 모양 고르기'}">${LT_PIN_STYLES.map(x => `<option ${x === (m.pinStyle || defaultPinStyle) ? 'selected' : ''}>${x}</option>`).join('')}</select><select class="field selectField" id="${prefix}CardStyle" aria-label="${window.LT41_I18N?.t('board.cardStyleAria') ?? '카드 모양 고르기'}">${LT_CARD_STYLES.map(x => `<option ${x === (m.cardStyle || defaultCardStyle) ? 'selected' : ''}>${x}</option>`).join('')}</select></div>${keywordPickerHTML(prefix, m.keywords || [])}`;
  }

  function selectedKeywords(prefix) {
    return [...$(`#${prefix}KeywordPicker`).querySelectorAll('.keywordBtn.on')].map(
      b => b.dataset.key
    );
  }

  function currentAddPreviewAsset(type) {
    let file = $('#mediaFile')?.files?.[0];
    if (file) return URL.createObjectURL(file);
    if (type === 'youtube') return youtubeThumb($('#urlField')?.value || '');
    if (type === 'link') return ASSET.link;
    if (type === 'video') return ASSET.first;
    if (type === 'photo') return ASSET.glance;
    return ASSET.note;
  }

  function updateComposerPreviewExtended() {
    let type = addType,
      title = $('#momentTitle').value || (window.LT41_I18N?.t('board.newMomentDefault') ?? '새로운 순간'),
      memo = $('#momentMemo').value || '',
      emotion = $('#addEmotion')?.value || '설렘',
      asset = currentAddPreviewAsset(type);
    let media =
      type === 'note'
        ? `<div class="previewMedia previewNote">“${esc($('#noteField')?.value || memo)}”</div>`
        : type === 'video' && $('#mediaFile')?.files?.[0]
          ? `<div class="previewMedia"><video src="${asset}" muted playsinline controls></video></div>`
          : `<div class="previewMedia"><img src="${asset}" alt="${window.LT41_I18N?.t('board.newMomentPreviewAlt') ?? '새 순간 그림 미리보기'}" data-fallback="${ASSET.link}" ${thumbRetryAttrs({ url: $('#urlField')?.value || '', type })}></div>`;
    $('#composerPreview').innerHTML =
      `<div class="previewCard"><span class="previewPin"></span>${media}<div class="previewTypeRow">${esc(type.toUpperCase())} · ${esc(emotionText(emotion))}</div><h3 class="previewTitle">${esc(title)}</h3><div class="previewMemo">${esc(memo)}</div></div>`;
  }

  function formExtended(type) {
    formInitial(type);
    let area = $('#formArea');
    area.insertAdjacentHTML(
      'beforeend',
      styleFieldsHTML('add', {
        emotion: $('#momentEmotion').value || '설렘',
        source:
          type === 'photo'
            ? 'Local image'
            : type === 'video'
              ? 'Local video'
              : type === 'note'
                ? '마음 한마디'
                : 'Prototype link metadata',
        pinStyle: defaultPinStyle,
        cardStyle: defaultCardStyle,
        keywords: []
      })
    );
    bindKeywordPicker('add', updateComposerPreviewExtended);
    area
      .querySelectorAll('input,select,textarea')
      .forEach(x => x.addEventListener('input', updateComposerPreviewExtended));
    let mf = $('#mediaFile');
    if (mf) mf.addEventListener('change', updateComposerPreviewExtended);
    let uf = $('#urlField');
    if (uf) {
      uf.value = '';
      uf.addEventListener('input', updateComposerPreviewExtended);
    }
    setTimeout(updateComposerPreviewExtended, 0);
  }

  const ytId = url => composer.media.ytId(url);
  const ytMax = url => composer.media.ytMax(url);
  const isYtMoment = m => composer.media.isYtMoment(m);
  const fallback = url => composer.media.fallback(url);
  const addVideoSource = () => composer.media.addVideoSource();
  const ytMediaHTML = url => composer.media.mediaHTML(url);

  function updateComposerPreview() {
    let type = addType, title = $('#momentTitle').value || (window.LT41_I18N?.t('board.newMomentDefault') ?? '새로운 순간'), memo = $('#momentMemo').value || '', emotion = $('#addEmotion')?.value || '설렘', media = '';
    if (type === 'note') media = `<div class="previewMedia previewNote">“${esc($('#noteField')?.value || memo)}”</div>`;
    else if (type === 'youtube') media = `<div class="previewMedia">${ytMediaHTML($('#urlField')?.value || '')}</div>`;
    else if (type === 'video' && addVideoSource() === 'youtube') media = `<div class="previewMedia">${ytMediaHTML($('#videoUrlField')?.value || '')}</div>`;
    else if (type === 'video' && $('#mediaFile')?.files?.[0]) { let u = URL.createObjectURL($('#mediaFile').files[0]); media = `<div class="previewMedia"><video src="${u}" muted playsinline controls></video></div>`; }
    else { let file = $('#mediaFile')?.files?.[0], asset = file ? URL.createObjectURL(file) : (type === 'link' ? ASSET.link : type === 'video' ? ASSET.first : ASSET.glance); media = `<div class="previewMedia"><img src="${asset}" alt="${window.LT41_I18N?.t('board.newMomentPreviewAlt') ?? '새 순간 그림 미리보기'}" data-fallback="${ASSET.link}" onerror="this.onerror=null;this.src=this.dataset.fallback"></div>`; }
    $('#composerPreview').innerHTML = `<div class="previewCard"><span class="previewPin"></span>${media}<div class="previewTypeRow">${esc(type.toUpperCase())} · ${esc(emotionText(emotion))}${type === 'video' ? ' · ' + (addVideoSource() === 'youtube' ? 'YOUTUBE' : 'LOCAL') : ''}</div><h3 class="previewTitle">${esc(title)}</h3><div class="previewMemo">${esc(memo)}</div></div>`;
  }

  function formFor(type) {
    let area = $('#formArea');
    if (!uploadsOn() && (type === 'photo' || type === 'video')) type = 'link';
    if (type === 'photo') area.innerHTML = '<input class="field" id="mediaFile" type="file" accept="image/*" aria-label="' + (window.LT41_I18N?.t('board.pickImageAria') ?? '그림 파일 고르기') + '"><div class="netNote">' + (window.LT41_I18N?.t('board.photoNotePin') ?? '로컬 이미지는 브라우저 안에서 미리 보고 카드에 꽂습니다.') + '</div>';
    else if (type === 'video') area.innerHTML = `<div class="label">${window.LT41_I18N?.t('board.videoSourceLabel') ?? '영상 소스'}</div><div class="videoSourceChoice"><label><input type="radio" name="addVideoSource" value="local" checked> ${window.LT41_I18N?.t('board.localVideoLabel') ?? '로컬 영상'}</label><label><input type="radio" name="addVideoSource" value="youtube"> ${window.LT41_I18N?.t('board.youtubeLinkLabel') ?? 'YouTube 링크'}</label></div><div class="videoSourcePanel" id="addVideoLocal"><input class="field" id="mediaFile" type="file" accept="video/*" aria-label="${window.LT41_I18N?.t('board.pickVideoAria') ?? '영상 파일 고르기'}"><div class="netNote">${window.LT41_I18N?.t('board.mutedPreviewNote') ?? '선택/hover 시 muted preview.'}</div></div><div class="videoSourcePanel" id="addVideoYoutube" hidden><input class="field" id="videoUrlField" placeholder="https://youtube.com/watch?v=..." value="${composer.realYtTest}" aria-label="${window.LT41_I18N?.t('board.youtubeUrlAria') ?? 'YouTube 링크 주소'}"><div class="netNote">${window.LT41_I18N?.t('board.ytThumbNote') ?? '실제 YouTube 썸네일을 먼저 불러오고 실패할 때만 오프라인 미리보기로 전환합니다.'}</div></div>`;
    else if (type === 'link') area.innerHTML = '<input class="field" id="urlField" placeholder="https://..."  aria-label="' + (window.LT41_I18N?.t('board.linkUrlAria') ?? '링크 주소') + '"><div class="netNote">' + (window.LT41_I18N?.t('board.protoParserNote') ?? 'Prototype metadata parser · 실제 crawler 아님.') + '</div>';
    else if (type === 'youtube') area.innerHTML = `<input class="field" id="urlField" placeholder="https://youtube.com/watch?v=..." value="${composer.realYtTest}" aria-label="${window.LT41_I18N?.t('board.youtubeUrlAria') ?? 'YouTube 링크 주소'}"><div class="netNote">${window.LT41_I18N?.t('board.ytUrlFormatsNote') ?? 'watch?v= / youtu.be / shorts URL을 지원합니다. 실제 thumbnail → HQ → offline fallback 순서입니다.'}</div>`;
    else area.innerHTML = '<textarea class="field" id="noteField" rows="3" placeholder="' + (window.LT41_I18N?.t('board.notePlaceholder') ?? '남기고 싶은 문장') + '" aria-label="' + (window.LT41_I18N?.t('board.noteLabel') ?? '마음 한마디') + '">' + (window.LT41_I18N?.t('board.noteDefaultText') ?? '좋아하게 된 이유를 잊고 싶지 않았어요.') + '</textarea>';
    area.insertAdjacentHTML('beforeend', styleFieldsHTML('add', { emotion: $('#momentEmotion').value || '설렘', source: type === 'photo' ? 'Local image' : type === 'video' ? 'Video source' : type === 'note' ? '마음 한마디' : type === 'youtube' ? 'YouTube' : 'Prototype link metadata', pinStyle: defaultPinStyle, cardStyle: defaultCardStyle, keywords: [] }));
    bindKeywordPicker('add', updateComposerPreview);
    area.querySelectorAll('input,select,textarea').forEach(x => x.addEventListener('input', updateComposerPreview));
    $('#mediaFile')?.addEventListener('change', updateComposerPreview); $('#urlField')?.addEventListener('input', updateComposerPreview); $('#videoUrlField')?.addEventListener('input', updateComposerPreview);
    area.querySelectorAll('input[name="addVideoSource"]').forEach(r => r.addEventListener('change', () => { let yt = r.value === 'youtube' && r.checked; $('#addVideoLocal').hidden = yt; $('#addVideoYoutube').hidden = !yt; updateComposerPreview(); }));
    setTimeout(updateComposerPreview, 0);
  }

  function openAdd() {
    lastParentId = selected;
    formFor(addType);
    // 모달 미리 채운 제목·메모가 손대지 않은 기본값이면 지금 언어로 갈아끼운다(고친 글은 그대로 둔다).
    const _mt = $('#momentTitle');
    if (_mt && _mt.value === '새로 추가한 순간') _mt.value = window.LT41_I18N?.t('board.defaultMomentTitle') || _mt.value;
    const _mm = $('#momentMemo');
    if (_mm && _mm.value === '이 순간을 잊고 싶지 않았어요.') _mm.value = window.LT41_I18N?.t('board.defaultMemoText') || _mm.value;
    const _lp = document.querySelector('#composerPreviewWrap .label');
    if (_lp) _lp.textContent = window.LT41_I18N?.t('board.livePreview') || _lp.textContent;
    pushBoardPanel('add');
    $('#addModal').classList.add('open');
    setTimeout(updateComposerPreview, 40);
  }

  function confirmAdd() {
    let id = newBoardId(), type = addType, title = $('#momentTitle').value || (window.LT41_I18N?.t('board.newMomentDefault') ?? '새로운 순간'), emotion = $('#addEmotion')?.value || '설렘', memo = $('#momentMemo').value || '', source = $('#addSource')?.value || '내 보관함', asset = ASSET.note, video = null, url = null, sourceUrl = null, videoSource = null, videoId = ''; let file = $('#mediaFile')?.files?.[0];
    const needLink = (type === 'link' || type === 'youtube' || (type === 'video' && addVideoSource() === 'youtube'));
    const linkValue = type === 'video' ? ($('#videoUrlField')?.value || '') : ($('#urlField')?.value || '');
    if (needLink) {
      const bad = !linkValue.trim() || (type === 'youtube' || (type === 'video' && addVideoSource() === 'youtube')) && !ytId(linkValue);
      if (bad) {
        let note = document.getElementById('addLinkNote');
        if (!note) {
          note = document.createElement('div');
          note.id = 'addLinkNote';
          note.className = 'mediaFieldNote';
          note.setAttribute('role', 'status');
          const host = type === 'video' ? $('#addVideoYoutube') : $('#formArea');
          if (host) host.appendChild(note);
        }
        note.textContent = window.LT41_I18N?.t('board.linkNeeded') ?? '링크를 넣어 주세요.';
        const field = type === 'video' ? $('#videoUrlField') : $('#urlField');
        field?.focus();
        return;
      }
      const existing = document.getElementById('addLinkNote');
      if (existing) existing.remove();
    }
    if (type === 'photo' && file) asset = URL.createObjectURL(file); else if (type === 'photo') asset = ASSET.glance;
    if (type === 'video') {
      videoSource = addVideoSource();
      if (videoSource === 'youtube') { url = $('#videoUrlField')?.value || ''; sourceUrl = url; videoId = ytId(url); asset = ytMax(url) || fallback(url); video = null; source = source || 'YouTube'; }
      else { if (file) { video = URL.createObjectURL(file); asset = ASSET.first; } else { video = ASSET.video; asset = ASSET.first; } sourceUrl = ''; }
    }
    if (type === 'link') { url = $('#urlField')?.value || ''; asset = ASSET.link; }
    if (type === 'youtube') { url = $('#urlField')?.value || ''; sourceUrl = url; videoId = ytId(url); asset = ytMax(url) || fallback(url); source = source || 'YouTube'; }
    if (type === 'note') memo = $('#noteField')?.value || memo;
    let n = { id, type, title, emotion, date: LTLocalDate.localDateOnly(), source, memo, x: 620 + (moments.length % 3) * 120, y: 360 + (moments.length % 2) * 100, rot: [-4, 3, -2, 4, 2][moments.length % 5], color: ['rose', 'violet', 'cyan', 'amber'][moments.length % 4], asset, video, url, sourceUrl, videoId, videoSource, duration: '00:03', keywords: selectedKeywords('add'), pinStyle: $('#addPinStyle')?.value || defaultPinStyle, cardStyle: $('#addCardStyle')?.value || defaultCardStyle, privacy: 'PRIVATE', thumbnailUrl: isYtMoment({ type, videoSource }) ? ytMax(url || sourceUrl || '') : '', createdOrder: Math.max(...moments.map(m => m.createdOrder || 0)) + 1 };
    $('#addModal').classList.remove('open'); addMomentV11(n, lastParentId);
  }

  function setupPreview() {
    let addPreview = document.createElement('div');
    addPreview.id = 'composerPreviewWrap';
    addPreview.innerHTML =
      '<div class="label">' + (window.LT41_I18N?.t('board.livePreview') ?? 'LIVE PREVIEW · 저장 전 모습') + '</div><div id="composerPreview"></div>';
    $('#addModal .modal').appendChild(addPreview);
    $('#momentTitle').addEventListener('input', () => updateComposerPreview());
    $('#momentMemo').addEventListener('input', () => updateComposerPreview());
  }

  function bindComposerActions() {
    const addBtn = $('#addBtn');
    if (addBtn)
      addBtn.addEventListener('click', () => {
        if (LTDEMO.readOnly) return;
        openAdd();
      });
    $('#confirmAdd')?.addEventListener('click', () => confirmAdd());
    $('#editMomentBtn')?.addEventListener('click', () => openEdit());
  }

  composer.formInitial = formInitial;
  composer.formExtended = formExtended;
  composer.formFor = formFor;
  composer.updateComposerPreviewExtended = updateComposerPreviewExtended;
  composer.updateComposerPreview = updateComposerPreview;
  composer.openAdd = openAdd;
  composer.confirmAdd = confirmAdd;
  window.formFor = formFor;
  window.openAdd = openAdd;
  window.confirmAdd = confirmAdd;
  window.updateComposerPreview = updateComposerPreview;
  setupPreview();
  bindComposerActions();
})();
