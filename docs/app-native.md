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
