// #2501: A2UI(Google, https://github.com/google/A2UI) v1.0 규격의 데이터 쪽 — 화면을 모른다(DOM 없음).
// 메시지(createSurface·updateComponents·updateDataModel·deleteSurface)를 받아 표면(surface)별 컴포넌트 표와 데이터 모델을 들고,
// 데이터 연결(@path), 함수 호출(@call), 검사(@checks), 동작(action.event)을 계산한다. 그리는 일은 a2ui-render.mjs가 맡는다.
// 구현 범위: 기본 카탈로그(basic v1)의 Text·Row·Column·List·Card·Divider·Button·CheckBox·ChoicePicker·TextField·Icon과
// 함수 required·length·not·and·or·formatString. 나머지(Image·Video·AudioPlayer·Tabs·Modal·Slider·DateTimeInput, regex·numeric·email·format*·pluralize·openUrl)는
// 그리거나 계산하지 않고 문제(problem)로만 알린다 — PR 본문의 '표현하지 못한 부분'이 이 목록이다.
export const A2UI_VERSION = '1.0';
export const BASIC_CATALOG_ID = 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json';
export const SUPPORTED_COMPONENTS = Object.freeze(['Text', 'Row', 'Column', 'List', 'Card', 'Divider', 'Button', 'CheckBox', 'ChoicePicker', 'TextField', 'Icon']);
export const UNSUPPORTED_COMPONENTS = Object.freeze(['Image', 'Video', 'AudioPlayer', 'Tabs', 'Modal', 'Slider', 'DateTimeInput']);
export const SUPPORTED_FUNCTIONS = Object.freeze(['required', 'length', 'not', 'and', 'or', 'formatString']);
const ID_PATTERN = /^[\p{XID_Start}_][\p{XID_Continue}]*$/u;
const ENVELOPES = ['createSurface', 'updateComponents', 'updateDataModel', 'deleteSurface'];
const MAX_COMPONENTS = 400;
const MAX_DEPTH = 24;

/** 컴포넌트·표면 이름은 UAX #31 식별자다(user_card는 되고 user-card·1st_item은 안 된다). */
export const isComponentId = (id) => typeof id === 'string' && ID_PATTERN.test(id);

/** JSON Pointer(RFC 6901) → 토큰 목록. '/'·''는 뿌리. 상대 경로는 scope 토큰 뒤에 붙는다. */
export function pointerTokens(path, scope = []) {
  const text = String(path ?? '');
  const raw = text.startsWith('/') ? text.split('/').slice(1) : [...scope, ...text.split('/').filter((part) => part !== '')];
  const tokens = text.startsWith('/') ? raw : raw;
  return tokens.map((part) => String(part).replace(/~1/g, '/').replace(/~0/g, '~')).filter((part, index) => !(text === '/' && index === 0 && part === ''));
}
export const tokensToPointer = (tokens) => (tokens.length ? '/' + tokens.map((part) => String(part).replace(/~/g, '~0').replace(/\//g, '~1')).join('/') : '');

export function readTokens(root, tokens) {
  let node = root;
  for (const token of tokens) {
    if (node === null || typeof node !== 'object') return undefined;
    node = node[token];
  }
  return node;
}
// 없는 길은 만든다(입력 칸이 모델에 없는 경로에 묶여 있어도 써 넣을 수 있다). 다음 토큰이 숫자면 배열로 만든다.
export function writeTokens(root, tokens, value) {
  if (!tokens.length) return value;
  const next = Array.isArray(root) ? [...root] : { ...(root && typeof root === 'object' ? root : {}) };
  let node = next;
  tokens.forEach((token, index) => {
    if (index === tokens.length - 1) {
      if (value === null) { if (Array.isArray(node)) node.splice(Number(token), 1); else delete node[token]; } else node[token] = value;
      return;
    }
    const child = node[token];
    const copy = Array.isArray(child) ? [...child] : child && typeof child === 'object' ? { ...child } : (/^\d+$/.test(tokens[index + 1]) ? [] : {});
    node[token] = copy;
    node = copy;
  });
  return next;
}

const isBinding = (value) => value && typeof value === 'object' && !Array.isArray(value) && typeof value['@path'] === 'string';
const isCall = (value) => value && typeof value === 'object' && !Array.isArray(value) && typeof value['@call'] === 'string';
export const bindingPath = (value) => (isBinding(value) ? value['@path'] : null);

const codePoints = (text) => Array.from(String(text ?? '')).length;
const isEmptyValue = (value) => value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0) || (typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).length === 0);
const toText = (value) => (value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value));

/**
 * 값을 계산한다. ctx = { model, scope(토큰 목록), index?, report?(problem) }.
 * 글자·숫자·불리언·배열은 그대로, {"@path"}는 모델에서 읽고, {"@call"}은 함수를 부른다.
 */
export function evaluate(value, ctx) {
  if (isBinding(value)) return readTokens(ctx.model, pointerTokens(value['@path'], ctx.scope || []));
  if (isCall(value)) return callFunction(value, ctx);
  return value;
}

function callFunction(call, ctx) {
  const args = call.args && typeof call.args === 'object' ? call.args : {};
  const name = call['@call'];
  const arg = (key) => evaluate(args[key], ctx);
  switch (name) {
    case 'required': return !isEmptyValue(arg('value'));
    case 'length': {
      const size = codePoints(toText(arg('value')));
      const min = Number.isInteger(args.min) ? args.min : 0;
      const max = Number.isInteger(args.max) ? args.max : Infinity;
      return size >= min && size <= max;
    }
    case 'not': return !evaluate(args.value, ctx);
    case 'and': return (Array.isArray(args.values) ? args.values : []).every((item) => !!evaluate(item, ctx));
    case 'or': return (Array.isArray(args.values) ? args.values : []).some((item) => !!evaluate(item, ctx));
    case 'formatString': return formatString(toText(arg('value')), ctx);
    case '@index': return (ctx.index ?? 0) + (Number(evaluate(args.offset, ctx)) || 0);
    default:
      ctx.report?.({ code: 'FUNCTION_UNSUPPORTED', message: name + ' 함수는 지원하지 않아요.' });
      return undefined;
  }
}

/** 'Hello ${/user/name}' → 모델 값을 끼운다. ${} 안은 경로(절대·상대)와 @index만 지원한다. */
export function formatString(template, ctx) {
  return String(template).replace(/\$\{([^}]*)\}/g, (_, expression) => {
    const inner = expression.trim();
    if (inner === '@index') return String((ctx.index ?? 0));
    if (/^[/\w.-]+$/.test(inner) || inner.startsWith('/')) return toText(readTokens(ctx.model, pointerTokens(inner, ctx.scope || [])));
    ctx.report?.({ code: 'EXPRESSION_ERROR', message: '문자열 안의 식은 경로만 지원해요.' });
    return '';
  });
}

/** @checks 가운데 통과하지 못한 것의 메시지 목록(비면 모두 통과). */
export function failedChecks(component, ctx) {
  const out = [];
  for (const rule of Array.isArray(component?.['@checks']) ? component['@checks'] : []) {
    const result = evaluate(rule?.condition, ctx);
    const ok = result && typeof result === 'object' ? result.valid !== false : !!result;
    if (!ok) out.push(typeof rule.message === 'string' ? rule.message : '');
  }
  return out;
}

/** 자식 목록 → [{ id, scope }]. 정적 배열은 지금 범위 그대로, 템플릿({path, componentId})은 배열 항목마다 새 범위를 만든다. */
export function childEntries(children, ctx) {
  if (Array.isArray(children)) return children.filter((id) => typeof id === 'string').map((id) => ({ id, scope: ctx.scope || [] }));
  if (children && typeof children === 'object' && typeof children.componentId === 'string' && typeof children.path === 'string') {
    const base = pointerTokens(children.path, ctx.scope || []);
    const list = readTokens(ctx.model, base);
    const length = Array.isArray(list) ? list.length : list && typeof list === 'object' ? Object.keys(list).length : 0;
    const keys = Array.isArray(list) ? [...list.keys()] : list && typeof list === 'object' ? Object.keys(list) : [];
    return keys.slice(0, length).map((key, index) => ({ id: children.componentId, scope: [...base, String(key)], index }));
  }
  return [];
}

/** 버튼 동작 → 렌더러가 에이전트(여기서는 화면의 기능 처리부)로 보내는 action 메시지 본문. 컨텍스트는 지금 모델로 계산한다. */
export function resolveAction(action, ctx, { surfaceId, sourceComponentId, now = () => new Date().toISOString() } = {}) {
  const event = action && typeof action === 'object' ? action.event : null;
  if (!event || typeof event.name !== 'string' || !event.name) return null;
  const context = {};
  for (const [key, value] of Object.entries(event.context && typeof event.context === 'object' ? event.context : {})) context[key] = evaluate(value, ctx);
  const out = { name: event.name, surfaceId, sourceComponentId, timestamp: now(), context };
  if (event.userMessage !== undefined) out.userMessage = toText(evaluate(event.userMessage, ctx));
  return out;
}

/** 표면 저장소: 메시지를 받아 표면별 컴포넌트 표와 데이터 모델을 들고 있는다. */
export function createSurfaceStore({ onProblem = () => {} } = {}) {
  const surfaces = new Map();
  const problem = (code, message, surfaceId) => onProblem({ code, message, surfaceId });

  function addComponents(surface, list) {
    for (const item of Array.isArray(list) ? list : []) {
      if (!item || typeof item !== 'object' || typeof item.component !== 'string') { problem('INVALID_COMPONENT', '컴포넌트에는 component 이름이 있어야 해요.', surface.id); continue; }
      if (!isComponentId(item.id)) { problem('INVALID_COMPONENT_ID', '컴포넌트 id가 올바르지 않아요.', surface.id); continue; }
      if (item.component === 'Surface') { problem('INVALID_COMPONENT', 'Surface는 바꿀 수 없어요.', surface.id); continue; }
      if (!surface.components.has(item.id) && surface.components.size >= MAX_COMPONENTS) { problem('TOO_MANY_COMPONENTS', '컴포넌트가 너무 많아요.', surface.id); continue; }
      surface.components.set(item.id, item);
    }
  }
  function apply(message) {
    if (!message || typeof message !== 'object' || Array.isArray(message)) { problem('INVALID_MESSAGE', 'A2UI 메시지는 객체여야 해요.'); return null; }
    if (message.version !== A2UI_VERSION) { problem('UNSUPPORTED_VERSION', 'A2UI ' + A2UI_VERSION + ' 메시지만 받아요.'); return null; }
    const keys = ENVELOPES.filter((key) => message[key] !== undefined);
    if (keys.length !== 1) { problem('INVALID_MESSAGE', '메시지에는 봉투 하나만 있어야 해요.'); return null; }
    const type = keys[0];
    const body = message[type];
    const surfaceId = body?.surfaceId;
    if (!isComponentId(surfaceId)) { problem('INVALID_MESSAGE', 'surfaceId가 올바르지 않아요.'); return null; }
    if (type === 'createSurface') {
      if (surfaces.has(surfaceId)) { problem('INTEGRITY_ERROR', '이미 있는 표면이에요. 먼저 deleteSurface 하세요.', surfaceId); return null; }
      const surface = { id: surfaceId, catalogId: body.catalogId || '', components: new Map(), model: body.dataModel && typeof body.dataModel === 'object' ? structuredClone(body.dataModel) : {} };
      surfaces.set(surfaceId, surface);
      addComponents(surface, body.components);
      return { type, surfaceId };
    }
    const surface = surfaces.get(surfaceId);
    if (!surface) { problem('UNKNOWN_SURFACE', '만들지 않은 표면이에요.', surfaceId); return null; }
    if (type === 'updateComponents') addComponents(surface, body.components);
    else if (type === 'updateDataModel') {
      const tokens = pointerTokens(body.path === undefined ? '/' : body.path);
      surface.model = writeTokens(surface.model, tokens, body.value === undefined ? null : structuredClone(body.value));
      if (surface.model === null || typeof surface.model !== 'object') surface.model = {};
    } else surfaces.delete(surfaceId);
    return { type, surfaceId };
  }
  return {
    apply,
    has: (id) => surfaces.has(id),
    get: (id) => surfaces.get(id) || null,
    model: (id) => surfaces.get(id)?.model,
    setValue(id, tokens, value) {
      const surface = surfaces.get(id);
      if (!surface) return;
      surface.model = writeTokens(surface.model, tokens, value);
    },
    delete: (id) => surfaces.delete(id),
    ids: () => [...surfaces.keys()]
  };
}
export const MAX_RENDER_DEPTH = MAX_DEPTH;
