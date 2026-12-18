import {t} from './index.mjs';

// Called only for a fresh generated title, not for a user note or fetched media title.
export function displayGeneratedMomentTitle(title, kind, host) {
  if (kind === 'photo') return t('quickAdd.previewPhoto');
  if (kind === 'video') return t('quickAdd.previewVideo');
  if (title === '유튜브 영상') return t('quickAdd.previewYouTube');
  if (title === '비메오 영상') return t('quickAdd.previewVimeo');
  if (title === '틱톡 영상') return t('quickAdd.previewTikTok');
  return t('quickAdd.previewLink', {host});
}
