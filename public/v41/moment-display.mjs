// #1693: All moment surfaces share the same display-only text rules.
// Do not change persisted titles, dates, keywords, or the chronological ordering model.
import { formatDisplayDate, titleView } from './book-usability.mjs';
import { localDateOnly } from './local-date.mjs';
import { cardTags, chipText } from './tag-model.mjs';

// Live iframe settings are mirrored on its document element by the shell.
// Reading that attribute keeps details rendered after a setting change current.
export function dateStyleFromFrame(host, fallback = 'dot') {
  const value = host?.ownerDocument?.documentElement?.getAttribute?.('data-lt-date-style');
  return value === 'dot' || value === 'dash' || value === 'long' ? value : fallback;
}

export function displayMoment(moment = {}, { dateStyle = 'dot', titleDisplay = 'both', tagsMax = 3 } = {}) {
  const raw = moment || {};
  const rawDate = String(raw.rawDate || raw.date || (raw.createdAt ? localDateOnly(raw.createdAt) : ''));
  const title = titleView(raw, titleDisplay);
  const tags = cardTags(raw.keywords, tagsMax);
  return {
    title: title.main,
    sub: title.sub,
    date: formatDisplayDate(rawDate, dateStyle),
    rawDate,
    tags,
    tagTexts: tags.map(chipText)
  };
}
