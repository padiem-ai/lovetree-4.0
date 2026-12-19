export const cleanupBody = `
<div class="cleanup-scroll">
<p id="cleanup-desc" class="panel-note"></p>
<fieldset id="cleanup-pick"><legend>옮길 순간 고르기</legend><div id="cleanup-moments" class="cleanup-moments"></div><p id="cleanup-count" class="panel-note" role="status"></p></fieldset>
<fieldset id="cleanup-create-box"><legend>새 트리로 만들기</legend><label>새 트리 이름<input id="cleanup-new-name" maxlength="60" autocomplete="off" placeholder="예: 산책에서 본 것들"></label></fieldset>
<fieldset id="cleanup-move-box"><legend>다른 트리로 옮기기·복사하기</legend><p id="cleanup-target-hint" class="panel-note">옮기기는 트리 하나, 복사하기는 여러 트리를 고를 수 있어요.</p><div id="cleanup-targets" class="cleanup-moments cleanup-targets" role="group" aria-labelledby="cleanup-target-hint"></div><p id="cleanup-target-empty" class="panel-note cleanup-target-empty" role="status" hidden>옮길 다른 트리가 없어요.</p></fieldset>
<p id="cleanup-error" role="alert"></p>
</div>
<div class="panel-foot"><button type="button" id="cleanup-create" class="primary">새 트리 만들기</button><button type="button" id="cleanup-move">옮기기</button><button type="button" id="cleanup-copy">복사하기</button></div>
`;

export const movePickerBody = `
<p class="panel-note" data-i18n="movePicker.note">고르면 바로 그 트리로 옮겨요. 옮긴 뒤에는 되돌릴 수 있어요.</p>
<div id="move-picker-list" class="move-picker-list"></div>
<p id="move-picker-error" role="alert"></p>
`;
