import { execFileSync } from 'node:child_process';

const FULL_SHA = /^[a-f0-9]{40}$/i;

export function resolveBuildRevision(env = process.env, git = () => execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' })) {
  for (const value of [env.CF_PAGES_COMMIT_SHA, env.GITHUB_SHA]) {
    if (typeof value === 'string' && FULL_SHA.test(value.trim())) return value.trim().toLowerCase();
  }
  try {
    const value = git();
    if (typeof value === 'string' && FULL_SHA.test(value.trim())) return value.trim().toLowerCase();
  } catch {
    // A missing Git executable or repository must not block deploying the site.
  }
  return 'unknown';
}
