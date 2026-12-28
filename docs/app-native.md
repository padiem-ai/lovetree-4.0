# 러브트리 시험 · 휴대폰에서 공개 순간 재생하기

**러브트리 시험**(`net.padiem.lovetree.lab`)은 웹앱(`net.padiem.lovetree`)과 별도로 설치합니다. 앱에서 트리의 순간을 고른 다음 유튜브 재생 단추를 누릅니다. 목록과 재생 화면만 있으며 영상이나 소리를 파일로 받지 않습니다.

## APK 받기와 설치

1. GitHub에서 **Actions → 러브트리 시험 APK**를 열고 대상 브랜치와 커밋이 맞는 성공한 실행을 고릅니다. `apps/mobile` 안의 파일이 바뀐 브랜치 푸시에만 자동 실행합니다. 기본 브랜치에 작업 흐름이 들어간 뒤에는 **Run workflow**로도 만들 수 있습니다.[9]
2. **Artifacts**에서 `lovetree-lab-<커밋 SHA>`를 받아 압축을 풉니다. 보관 기간은 7일입니다. 이 저장소의 검토한 커밋에서 나온 파일만 설치합니다.
3. 안드로이드 휴대폰에서 `lovetree-lab.apk`를 엽니다. 설치 출처 허용이 필요하면 이 파일을 연 앱에만 잠시 허용하고 설치 후 되돌립니다. 기존 웹앱을 삭제하지 않습니다. 개발 서버 없이 실행하지만 공개 목록과 재생에는 인터넷이 필요합니다.

## 만드는 법

저장소 루트의 패키지를 설치하거나 고치지 않습니다. Node.js 24 최신 패치와 앱 폴더의 잠금 파일을 씁니다. Expo SDK 58 기반이며 Expo 계정이나 원격 빌드 서비스를 쓰지 않습니다.[6]

```sh
cd apps/mobile
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
node --test tests/mobile.test.mjs
npx expo export --platform all --max-workers 2
```

위 명령은 두 운영체제의 코드 묶음까지 만듭니다. 설치 파일은 [시험 빌드 설정](../.github/workflows/mobile-apk.yml)에서 만듭니다. 일회용 빌드 환경의 JDK 21과 Android SDK로 `npm run prebuild:android`를 실행한 뒤 생성된 안드로이드 프로젝트에서 `./gradlew --no-daemon :app:assembleRelease`를 실행합니다. 네이티브 프로젝트를 만들어 직접 빌드하는 방식입니다.[5]

`Release`는 앱에 코드를 넣기 위한 빌드 종류입니다. 배포용 서명을 뜻하지 않습니다. 빌드가 만든 시험 인증서와 완성된 APK의 서명이 일치하고 코드 묶음이 들어 있을 때만 APK를 올립니다. 서명 파일과 생성한 네이티브 프로젝트는 저장소에 넣지 않습니다. 스토어 제출용이 아닙니다.

## 공개 트리와 재생 규칙

- `GET /api/community/shares?sort=latest&limit=24`에서 유튜브 표지와 유효한 공유 번호가 있는 첫 트리 하나를 정합니다. `GET /api/public/shares/{shareId}`의 `tree.moments` 중 유튜브 순간만 순서대로 보여 줍니다. 두 요청 모두 인증 정보 없이 보냅니다. 목록이 바뀌면 다음 실행에서 다른 트리가 열릴 수 있습니다.
- 주소에서 검증한 영상 번호로 공식 `/embed/` 주소를 새로 만듭니다. `startSeconds`가 양의 정수면 `start`로 보내고 그 외에는 처음부터 재생합니다. 유튜브는 가까운 키 프레임을 찾아서 지정한 초보다 조금 먼저 시작할 수 있습니다.[3]
- **오류 153**은 요청에 `Referer` 등 앱 식별 정보가 없다는 뜻입니다. 영상 소유자가 외부 재생을 허용하지 않은 101·150과 구분합니다.[2]
- 별도 HTML로 감싸지 않습니다. WebView의 첫 요청에 `source.headers`로 `Referer: https://net.padiem.lovetree.lab`을 넣습니다. 유튜브의 직접 삽입 지침에 따라 `https://` 뒤에는 설치된 앱의 실제 식별자를 소문자로 붙입니다. 웹사이트 주소나 `origin`으로 대신하지 않습니다.[1][7][8]
- 재생 영역의 너비와 높이가 각각 200 이상일 때만 재생기를 만듭니다. 제목과 뒤로 가기는 재생 영역 밖에 둡니다. 영상 위에 앱 요소를 덮지 않습니다.[1]
- 앱 상태가 `active`가 아니면 WebView를 화면에서 제거합니다. 목록으로 돌아갈 때도 제거합니다. 다시 열어도 자동 재생하지 않습니다.[4]

## 실제 휴대폰에서 확인할 것

- 웹앱과 시험 앱이 나란히 설치되는지, 앱 이름과 공개 순간 목록이 맞는지 확인합니다.
- 시작 초가 0보다 큰 순간과 처음부터인 순간을 각각 골라 재생합니다. 153이 없는지, 시작 지점과 소리가 맞는지 봅니다. 공개 목록에 해당 사례가 없으면 그 항목은 미확인으로 둡니다.
- 가로·세로 전환과 분할 화면에서 조작부가 가려지지 않는지 확인합니다. 홈 이동, 화면 잠금, 다른 앱으로 전환, 뒤로 가기에서 소리가 멈추고 복귀 후 저절로 재생되지 않아야 합니다.
- **아이폰**도 같은 목록과 재생 코드를 씁니다. 설치 파일은 별도로 macOS에서 Xcode와 기기용 서명으로 만듭니다. 패키지 이름 대신 번들 식별자를 사용합니다. Android WebView의 `loadUrl`과 달리 `WKWebView`의 `loadRequest:`에 헤더가 전달되는지, `playsinline=1`과 인라인 재생 허용이 함께 적용되는지, `inactive` 전환 때 멈추는지를 따로 확인합니다.[1][3][4]

- **아이폰 공유 수신**은 별도 작업입니다. 유튜브 공유 시트에서 앱을 대상으로 고르려면 iOS 공유 확장(Share Extension)과 앱 본체가 데이터를 주고받는 설계가 필요합니다. 웹 주소를 열어 앱으로 돌아오는 기능과는 다릅니다. 여기서는 확장을 추가하지 않습니다.[16]

## 로그인 설계 · 아직 구현하지 않았습니다

**제안은 기본 브라우저에서 공용 로그인 후, 앱으로 일회용 코드만 돌려받는 방식입니다.** 웹의 로그인 쿠키를 앱에 옮기지 않습니다. 먼저 공용 로그인이 비밀키를 보관할 수 없는 모바일 클라이언트와 PKCE를 지원하는지 확인합니다. 이 기능과 기기별 세션 관리가 있다면 러브트리에 새 로그인 표를 만들 필요가 없습니다.[10][11]

### 지금 웹에서 일어나는 일

`bda0726b56b4d0764a96a29a2290e6800915f322`의 코드 기준입니다. 공용 로그인 서비스의 내부 구현이나 운영 설정은 이 저장소에서 확인할 수 없습니다.

| 단계 | 확인한 동작 | 근거 |
| --- | --- | --- |
| 시작 | 5.1에서 `/auth/login`으로 이동합니다. 서버가 `next`를 같은 사이트의 허용 경로로 제한하고 상태값과 PKCE 검증값을 만듭니다. 확인용 쿠키는 10분 동안 유효합니다. | `public/v51/app.js:388`, `functions/_lib/shared-auth.mjs:99-115`, `functions/_lib/shared-auth.mjs:188-199` |
| 복귀 | 같은 출처의 `/auth/callback`에서 쿠키, 만료, 상태값, 복귀 주소를 확인합니다. 서버가 자체 인증을 붙여 코드를 교환하고 접근 자격을 검증한 뒤 쿠키를 발급합니다. 실패하면 웹 안내로 돌아갑니다. | `functions/auth/[[path]].js:14-21`, `functions/_lib/shared-auth.mjs:123-127`, `functions/_lib/shared-auth.mjs:155-165`, `functions/_lib/shared-auth.mjs:201-208` |
| 유지 | 접근 쿠키는 15분, 갱신 쿠키는 `/auth`에만 30일입니다. 두 쿠키는 `Secure`, `HttpOnly`, `SameSite=Lax`입니다. 갱신과 로그아웃은 같은 출처의 POST와 갱신 쿠키가 필요합니다. | `functions/_lib/shared-auth.mjs:12`, `functions/_lib/shared-auth.mjs:175-181`, `functions/_lib/shared-auth.mjs:210-225` |
| 계정 확인 | 프록시가 `Authorization`을 전달하는 것과 서버가 앱 로그인을 인정하는 것은 별개입니다. 현재 일반 회원 인증은 접근 쿠키를 검증해 계정을 정합니다. `GET /api/subject`는 별도 기록을 내려주지 않고 로그인한 계정 식별자만 답합니다. | `functions/_lib/proxy.js:143`, `functions/_lib/proxy.js:320`, `functions/_lib/proxy.js:494-498`, `server/padiem-access-auth.mjs:10-25`, `server/http.js:135-147` |

따라서 웹 로그인 성공을 앱 로그인 성공으로 표시할 수 없습니다. `next`에 임의의 앱 주소를 허용하거나 웹 쿠키를 읽어 오는 방식은 쓰지 않습니다.

### 앱에서 제안하는 순서

1. 앱이 로그인 시도마다 무작위 `state`와 PKCE `code_verifier`를 새로 만듭니다. 검증값은 진행 중인 시도에만 보관하고 `S256`으로 만든 `code_challenge`를 보냅니다. 앱에는 서버용 비밀키를 넣지 않습니다.[10][11]
2. 앱이 **기본 브라우저**로 공용 로그인 시작 주소를 엽니다. 구글 로그인도 그 브라우저에서 끝냅니다. 유튜브용 WebView를 공유하지 않습니다. 아이폰의 시스템 인증 세션은 일반 브라우저 전환과 동작이 다르므로 이번 기본 경로와 구분합니다.[10][12][13]
3. 공용 로그인이 사전 등록된 HTTPS 복귀 주소로 `code`와 `state`만 보냅니다. 안드로이드는 App Links에 패키지와 서명 인증서를 연결하고, 아이폰은 Universal Links에 앱 식별자와 연결 도메인을 등록합니다. 호스트의 `assetlinks.json`과 `apple-app-site-association`에 시험용과 정식용 연결을 분리합니다. 공개된 시험 서명을 운영 도메인에서 신뢰하지 않습니다.[14][15]
4. 앱이 새로 뜰 때와 이미 떠 있을 때 모두 같은 처리기를 거칩니다. 정해진 주소와 진행 중인 `state`가 맞을 때만 코드, 원래 복귀 주소, 검증값으로 공용 로그인에 교환을 요청합니다. 공용 로그인은 코드의 사용 여부, 만료, 클라이언트, 복귀 주소와 PKCE를 함께 확인하고 한 번만 처리합니다.[10][11]
5. 앱은 공용 로그인이 러브트리용으로 발급한 접근 자격을 `Authorization: Bearer`로 보내 `GET /api/subject`가 성공한 뒤에만 로그인으로 표시합니다. 구글 토큰이나 앱이 입력한 회원 번호를 러브트리 인증으로 쓰지 않습니다. 첫 시험은 메모리에만 두고 앱 종료나 만료 시 다시 로그인합니다.

### 어디를 바꿔야 하나요?

| 담당 | 필요한 변경과 결정 |
| --- | --- |
| 공용 로그인 | 운영체제별 공개 클라이언트와 복귀 주소를 등록하고, 서버용 서명 없이 PKCE로 교환하는 계약을 합의합니다. 같은 회원은 웹과 같은 계정 번호로 이어져야 합니다. 접근 자격의 대상과 앱 구분값, 기기별 갱신 및 철회 지원 여부는 미확인입니다. |
| 러브트리 API | 우선 계정 확인 요청 하나에만 앱 인증을 연결합니다. `server/padiem-access-auth.mjs:10-25`에서 웹 쿠키와 앱 자격을 구분하고 섞인 요청은 거부합니다. `server/padiem-access-verify.mjs:30-37`의 서명·발급자·대상·용도·만료 검증과 `server/index.js:420`, `server/index.js:456-460`, `server/index.js:483-485`의 계정 보호 절차를 유지합니다. 앱 발급 대상을 따로 쓴다면 웹 허용 범위를 늘리지 말고 앱 전용 검증기를 둡니다. |
| 웹과 프록시 | 기존 로그인·갱신·로그아웃은 그대로 둡니다. 본인 확인 읽기는 기존 경로로 한정합니다. 앱이 웹 콜백을 거치지 않을 때의 첫 회원 등록 연동도 확인합니다(`functions/_lib/shared-auth.mjs:204-208`). 쓰기는 별도 검토 전 열지 않습니다. 웹 출처 검사를 풀거나 앱이 출처를 흉내 내게 하지 않습니다(`server/agreement-service.js:97-108`). |
| 저장소 | 공용 로그인이 코드와 갱신·철회를 관리하면 러브트리에는 **새 표 없음**입니다. 공용 로그인에서 지원하지 않으면 먼저 그쪽 확장을 협의합니다. 러브트리가 별도 인계 코드를 중개해야 한다면 코드 지문, 계정, 대상 앱, 복귀 주소, PKCE 확인값, 만료·사용 시각을 묶어 한 번만 소비할 저장소가 필요합니다. 원자적 소비가 되는 임시 저장소가 없을 때만 전용 표를 제안합니다. 기기별 장기 세션까지 직접 맡는다면 갱신 이력과 철회 상태는 별도 설계합니다. |

### 출시 전에 확인할 위험과 시험

- 취소, 잘못된 복귀 주소, 만료, 중복 복귀, 앱 종료로 시도 정보가 사라진 경우에는 로그인하지 않습니다. 브라우저에 그대로 남으면 자동으로 반복하지 않고 앱에서 다시 시작합니다. 복귀 주소 전체와 자격 정보는 로그·분석·오류 화면에 남기지 않습니다.
- 장기 로그인을 추가할 때만 갱신 자격을 운영체제 보호 저장소에 둡니다. 교체 발급과 재사용 거부를 적용하고 동시 갱신은 하나로 합칩니다. 앱 로그아웃은 기기 세션을 철회하고 로컬 상태를 삭제합니다. 브라우저 로그인과 다른 기기 세션은 구분합니다. 서버 철회 실패를 완료로 표시하지 않습니다.[17]
- 같은 계정으로 돌아오는지, 계정 변경 때 이전 자료가 섞이지 않는지, 탈퇴·정지 상태가 유지되는지 시험합니다. 앱 로그인 성공이 기본 브라우저의 담기 창 로그인까지 보장하지는 않습니다. 안드로이드와 아이폰 모두 실제 복귀와 계정 확인을 거친 뒤에만 성공으로 판정합니다.

## Sources

[1] https://developers.google.com/youtube/terms/required-minimum-functionality
[2] https://developers.google.com/youtube/iframe_api_reference
[3] https://developers.google.com/youtube/player_parameters
[4] https://reactnative.dev/docs/appstate
[5] https://docs.expo.dev/guides/local-app-production
[6] https://docs.expo.dev/versions/v58.0.0
[7] https://github.com/react-native-webview/react-native-webview/blob/master/docs/Reference.md
[8] https://docs.expo.dev/versions/latest/sdk/application
[9] https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax
[10] https://www.rfc-editor.org/rfc/rfc8252
[11] https://www.rfc-editor.org/rfc/rfc7636
[12] https://developers.google.com/identity/protocols/oauth2/policies
[13] https://developer.apple.com/documentation/authenticationservices/aswebauthenticationsession
[14] https://developer.android.com/training/app-links/about
[15] https://developer.apple.com/documentation/xcode/supporting-associated-domains
[16] https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/Share.html
[17] https://www.rfc-editor.org/rfc/rfc9700
