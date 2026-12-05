import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chooseTestAccount, defaultProfileFor } from './accounts.mjs';
export { TOOL_VERSION, USAGE, parseArgs };

const HERE = path.dirname(fileURLToPath(import.meta.url));

const TOOL_VERSION = '0.1.2';

const USAGE = `lovetree-postdeploy ${TOOL_VERSION}

4.1 배포 직후 확인용 읽기 위주 검사기. 기본은 읽기 전용이며 아무것도 저장하지 않는다.

사용법:
  node postdeploy.mjs <대상주소> [옵션]

예:
  node postdeploy.mjs https://lovetree.padiem.net/v41/
  node postdeploy.mjs https://<preview>.lovetree-4-0.pages.dev/v41/
  node postdeploy.mjs https://lovetree.padiem.net/v41/ --write --share <shareId>

주요 옵션:
  --login             처음 한 번, 열린 브라우저에서 직접 로그인(비밀번호는 저장하지 않음)
  --headed            화면을 보이게 실행(기본은 헤드리스)
  --write             쓰기 검사 실행(반응/댓글). --share 와 함께 써야 함. 기본 꺼짐
  --share <id>        쓰기 검사 대상 공유 id
  --youtube <id>      oEmbed 검사에 쓸 공개 YouTube 영상 id(기본 dQw4w9WgXcQ)
  --secrets <path>    자동 로그인 비밀 파일(기본 %USERPROFILE%\\.secrets\\.env)
  --profile <dir>     로그인 세션 프로필 폴더(기본 tools/postdeploy/.profile, --account 02·04 이면 .profile-02·.profile-04)
  --out <dir>         결과 JSON·스크린샷 폴더(기본 tools/postdeploy/out)
  --timeout <ms>      대기 시간(기본 60000)
  --strict            경고(겹침 등)도 실패로 간주
  --cdp <endpoint>    기존 크롬의 CDP 주소에 붙기(http://127.0.0.1:9222)
  --auto-login        --account 의 시험 계정으로 env 에서 비밀번호를 읽어 PADIEM 비밀번호 폼 자동 로그인. Google 화면이면 중단. --login 과 함께 쓸 수 없음. 계정 미지정(--account·LT_ACCOUNT 둘 다 없음)이면 시작하지 않는다
  --frame-reload      #477 프레임 다시 뜨기 검사만 한다(로그아웃, 계정 불필요). 화면마다 5초 동안 안쪽 프레임이 다시 뜬 횟수와 첫 화면 카드 배치를 본다
  -h, --help          이 도움말

로그인 세션:
  수동: node postdeploy.mjs <주소> --login --headed   (열린 창에서 로그인 후 터미널에서 Enter)
  자동: node postdeploy.mjs <주소> --auto-login --account 02 (--secrets 기본 %USERPROFILE%\\.secrets\\.env 의 PADIEM_TUTORIAL02_EMAIL/_PASSWORD 로 로그인)
  계정 선택: --account 인자 > LT_ACCOUNT 환경변수 > 둘 다 없으면 계정을 쓰는 실행(--auto-login·--auth-flows)은 시작 전에 멈춘다(#344, 레인별 전용 계정 #300).
  이후 실행은 같은 프로필을 재사용하므로 비밀번호 없이 읽기 검사를 돌린다.

종료 코드: 실패 있으면 2, 경고만 있으면 0(--strict 시 2), 전부 통과면 0.`;

function parseArgs(argv) {
  const opts = {
    target: null,
    secrets: process.env.LOVETREE_SECRETS || path.join(process.env.USERPROFILE || process.env.HOME || '', '.secrets', '.env'),
    profile: process.env.LOVETREE_POSTDEPLOY_PROFILE || '',
    profileGiven: false,
    out: process.env.LOVETREE_POSTDEPLOY_OUT || path.join(HERE, 'out'),
    headless: true,
    login: false,
    autoLogin: false,
    authFlows: false,
    frameReload: false,
    write: false,
    share: null,
    youtube: 'dQw4w9WgXcQ',
    timeout: 60000,
    strict: false,
    cdp: null,
    account: '',
    help: false
  };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case '-h':
      case '--help': opts.help = true; break;
      case '--login': opts.login = true; break;
      case '--headed': opts.headless = false; break;
      case '--write': opts.write = true; break;
      case '--strict': opts.strict = true; break;
      case '--secrets': opts.secrets = argv[++i]; break;
      case '--profile': opts.profile = argv[++i]; opts.profileGiven = true; break;
      case '--out': opts.out = argv[++i]; break;
      case '--share': opts.share = argv[++i]; break;
      case '--youtube': opts.youtube = argv[++i]; break;
      case '--timeout': opts.timeout = Number(argv[++i]); break;
      case '--cdp': opts.cdp = argv[++i]; break;
      case '--auto-login': opts.autoLogin = true; break;
      case '--auth-flows': opts.authFlows = true; break;
      case '--frame-reload': opts.frameReload = true; break;
      case '--account': opts.account = argv[++i]; break;
      default:
        if (a.startsWith('--')) throw new Error(`알 수 없는 옵션: ${a}`);
        rest.push(a);
    }
  }
  if (rest.length) opts.target = rest[0];
  // #344(2026-11-10) 계정 선택 한 벌(tools/account-choice.mjs): --account 인자 > LT_ACCOUNT 환경변수 >
  // 둘 다 없으면 계정을 쓰는 실행(--auto-login·--auth-flows)은 시작 전에 멈춘다. 기본 계정으로 조용히 넘어가지 않는다.
  // 로그인 없는 읽기·수동 로그인 검사는 계정을 쓰지 않는다(account '') — 프로필 기본값은 지금까지와 같다.
  const chosen = chooseTestAccount({ arg: opts.account, env: process.env.LT_ACCOUNT });
  if (chosen) opts.account = chosen;
  else if (opts.autoLogin || opts.authFlows) throw new Error('--auto-login·--auth-flows는 시험 계정이 필요합니다: --account 01·02·04(자기 레인 계정) 또는 LT_ACCOUNT 환경변수로 지정하세요. 기본 계정으로 조용히 진행하지 않습니다.');
  else opts.account = '';
  if (!opts.profile) opts.profile = opts.account ? defaultProfileFor(opts.account, HERE) : `${HERE}/.profile`;
  return opts;
}
