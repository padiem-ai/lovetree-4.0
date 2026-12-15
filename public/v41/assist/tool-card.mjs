import { approval } from './tool-approval.mjs';
import { prepareWrite } from './tool-writes.mjs';
import { runFrame, frameTools } from './tool-frames.mjs';
import { navigationTools, runNavigation } from './tool-navigation.mjs';
import { entryTools, runEntry } from './tool-entry.mjs';
import { runOpen } from './tool-open.mjs';

// 응답에서 HTML·레이블·함수명을 받지 않는다. 도구 입력 폼은 대화 기록 밖에 둔다.
export function toolCard(offer, { h, t, close, finish }) {
  const { tool, grade, target, call, host } = offer;
  const label = key => t('assist.tool.' + key);
  const box = h('section', { class: 'lt-assist-tool', 'data-tool': tool.name });
  if (grade === 4) {
    box.append(h('p', { text: label(call.arguments.topic) }));
    return box;
  }
  const title = h('strong', { text: tool.description });
  const subject = h('p', { text: target.title || '' });
  const note = h('p', { class: 'lt-assist-tool-note', role: 'status' });
  const actions = h('div', { class: 'lt-assist-tool-actions' });
  const contents = h('div', { class: 'lt-assist-tool-contents' });
  const warning = grade === 3 ? h('p', { text: label('visible') }) : null;
  box.append(title);
  if (target.title && !tool.write) box.append(subject);
  box.append(contents, note, actions);
  let draft, summary;
  try {
    if (!offer.valid()) throw Error();
    if (tool.write) {
      draft = prepareWrite(host, tool.name, target, t);
      contents.append(draft.form);
      note.textContent = label('local');
    }
  } catch {
    box.replaceChildren(h('p', { text: label('stale') }));
    return box;
  }
  const flow = approval(grade, offer.check, async () => {
    if (!offer.valid()) return false;
    if (draft) {
      if (draft.preview() !== summary) return false;
      return draft.commit(offer.valid);
    }
    const run = frameTools.includes(tool) ? runFrame : navigationTools.includes(tool) ? runNavigation
      : entryTools.includes(tool) ? runEntry : runOpen;
    const ok = await run(host, tool.name, call.arguments, target);
    if (ok === false) return false;
    const stay = tool.name === 'open_panel_entry' && ['find', 'resize', 'suggestions', 'fold'].includes(call.arguments.action);
    if (tool.name !== 'open_assist' && !stay) close();
    return true;
  });

  function button(key, text, onClick) {
    const node = h('button', { type: 'button', class: 'lt-a2ui-button', 'data-step': key, text });
    if (key !== 'cancel') node.setAttribute('data-variant', 'primary');
    node.addEventListener('click', onClick);
    return node;
  }
  function cancel() {
    flow.cancel();
    if (flow.stage() === 'cancelled') finish(t('assist.card.cancelled'));
  }
  function draw() {
    const step = flow.stage();
    if (['stale', 'failed', 'done'].includes(step)) {
      finish(step === 'done' && !draft ? '' : label(step));
      return;
    }
    if (step === 'cancelled') return;
    let text = label(step);
    if (step === 'confirm' && grade === 3) text = label('review');
    else if (step === 'confirm' && tool.name === 'trash_moment') text = label('confirmTrash');
    const next = button(step, text, async () => {
      if (!offer.current() || !next.isConnected || next.disabled) return;
      if (step === 'preview') {
        try {
          summary = draft.preview();
        } catch {
          note.textContent = label('invalid');
          return;
        }
        contents.replaceChildren(h('p', { text: summary }));
        if (warning) contents.append(warning);
        note.textContent = '';
      }
      next.disabled = true;
      await flow.accept(step);
      if (offer.current()) draw();
    });
    actions.replaceChildren(button('cancel', label('cancel'), cancel), next);
    if (step === 'confirm' || step === 'publish') next.focus();
  }
  draw();
  return box;
}
