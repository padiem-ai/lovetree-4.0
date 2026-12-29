# 러브트리 안드로이드 앱 (Trusted Web Activity) — 싸기와 올리기

이 문서는 지금의 5.1 웹앱(`https://lovetree.padiem.net/v51/`)을 구글의 공식 방법인 **Trusted Web Activity(TWA)** 로 싸서 플레이스토어에 올릴 준비를 하는 방법을 적는다. 앱 번호는 `net.padiem.lovetree` 이고, 스토어에 올리기 전까지는 바꿀 수 있다.

- 앱 프로젝트 자리: `apps/android-web/`
- 설정 파일: `apps/android-web/twa-manifest.json`
- 여는 주소: `https://lovetree.padiem.net/v51/`
- 쓰는 도구: Bubblewrap CLI (`@bubblewrap/cli`, 구글 공식) [1]
- 웹앱 매니페스트: `public/v51/manifest.webmanifest`

## 1. 무엇으로 만드는가

- Bubblewrap 이 만든 평범한 안드로이드 프로젝트다(Android Gradle Plugin 8.9.1, compileSdk·targetSdk 36, minSdk 24).
- TWA 는 크롬으로 웹앱을 여는 껍데기 앱이다. 화면은 5.1 그대로이고, 앱 아이콘 이름표·첫 화면·상태 줄 색만 안드로이드 쪽에서 정한다.
- 웹 매니페스트에 `share_target`(`/v51/share/`)이 있으면 Bubblewrap 이 안드로이드 공유 받기(`android.intent.action.SEND`, `text/plain`)도 함께 넣는다. 그래서 휴대폰 유튜브 [공유] 목록에 러브트리가 뜬다(안드로이드 쪽 구현은 5.1 쪽 `/v51/share/` 착지 쪽이 받는다).
- `apps/android-web/` 안의 다음 파일은 **저장소에 넣지 않는다**(`.gitignore` 로 막음): `*.keystore`, `*.jks`, `*.apk`, `*.aab`, `build/`, `app/build/`, `local.properties`, 비밀번호 메모.

## 2. 만드는 법

### 준비물

- Node.js 18 이상 [1]
- JDK 17 (`java`, `keytool`, `jarsigner` 가 PATH 에 있어야 한다)
- Android SDK: `build-tools`, `platforms;android-36` [2]

주의(이 저장소를 만들며 확인한 것):

- Bubblewrap 은 JDK 경로에 공백이 있으면 `apksigner`·`jarsigner` 를 부를 때 경로를 따옴표로 감싸지 않아 실패한다. 공백 없는 JDK 경로(또는 그런 경로로 만든 링크)를 쓴다.
- Bubblewrap 의 Android SDK 경로 검사는 SDK 폴더 바로 아래 `bin` 또는 `tools` 폴더가 있는지 본다. 없으면 `The provided androidSdk isn't correct.` 로 멈춘다. SDK 에 그 폴더가 없으면 만들어 준다.
- Bubblewrap 은 `~/.bubblewrap/config.json` 에 `jdkPath`, `androidSdkPath` 를 적어 둔다.

### 시험용 서명 열쇠 만들기 (저장소에 넣지 않는다)

```sh
cd apps/android-web
keytool -genkeypair -keystore android-test.keystore -alias android \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -dname "CN=LoveTree Test, OU=Test, O=LoveTree, L=Seoul, C=KR"
```

- 이 열쇠는 **시험용**이다. 플레이스토어에 올릴 서명 열쇠가 아니다. 스토어용 열쇠는 만들지 않는다(스토어 등록 뒤 Play Console 쪽에서 만든다).
- 비밀번호는 저장소에 적지 않는다. 빌드할 때 환경 변수로 넘긴다:

```sh
export BUBBLEWRAP_KEYSTORE_PASSWORD='...'
export BUBBLEWRAP_KEY_PASSWORD='...'
```

### 빌드

```sh
cd apps/android-web
npx @bubblewrap/cli build
```

만들어지는 것:

- `app-release-signed.apk` — 휴대폰에 직접 설치해 보는 시험용 APK
- `app-release-bundle.aab` — 플레이스토어에 올리는 형식

### 프로젝트를 처음부터 다시 만들 때

```sh
npx @bubblewrap/cli init --manifest https://lovetree.padiem.net/v51/manifest.webmanifest
```

Bubblewrap 이 웹 매니페스트를 읽고 값을 물어보면 아래 값으로 맞춘다(지금 저장소의 `twa-manifest.json` 과 같다).

| 물음 | 값 |
|---|---|
| Host | `lovetree.padiem.net` |
| Start URL | `/v51/` |
| Application name | `LoveTree` |
| Launcher name | `러브트리` |
| Package ID | `net.padiem.lovetree` |
| Display mode | `standalone` |
| Theme color / Background color | `#0D0E10` (5.1 첫 화면의 어두운 배경) |
| Icon | `https://lovetree.padiem.net/v41/icons/icon-512.png` |
| Maskable icon | `https://lovetree.padiem.net/v51/icons/icon-512-maskable.png` |

## 3. 시험하는 법

1. `app-release-signed.apk` 를 안드로이드 휴대폰이나 에뮬레이터에 설치한다: `adb install app-release-signed.apk` (또는 `npx @bubblewrap/cli install`) [1]
2. 앱을 열면 `https://lovetree.padiem.net/v51/` 이 보여야 한다.
3. 확인할 것: 앱 이름(러브트리)·아이콘, 첫 화면 배경색, 밝게/어둡게 전환, 뒤로 가기, 바깥 링크(새 창), 로그인하고 돌아오기, 인터넷이 끊겼을 때.
4. **주소와 앱의 연결(확인 파일)이 아직 없으면** TWA 검증이 안 되어 상단에 주소 줄이 붙은 크롬 사용자 지정 탭으로 열린다. 아래 4번의 파일을 넣은 뒤 다시 확인한다. [1][3]

## 4. 주소와 앱을 잇는 확인 파일 (assetlinks.json)

**스토어용 서명이 생긴 뒤에** 넣는다. 시험 서명 지문으로 넣지 않는다.

- 넣을 자리: `https://lovetree.padiem.net/.well-known/assetlinks.json`
  - 이 저장소의 정적 파일 자리로 옮기면 `public/.well-known/assetlinks.json` 이다.
  - `Content-Type: application/json`, HTTP 200 으로 바로 답해야 한다. 리디렉트(301·302)는 따라가지 않는다. [3]
- 넣을 내용: 구글 문서의 형식 [3]

```json
[{
  "relation": ["delegate_permission/common.handle_all_urls"],
  "target": {
    "namespace": "android_app",
    "package_name": "net.padiem.lovetree",
    "sha256_cert_fingerprints": ["<스토어 서명 인증서의 SHA-256 지문>"]
  }
}]
```

- 지문은 Play Console > 테스트 및 출시 > 설정 > 앱 서명(App signing) 화면에서 확인한다. Play 앱 서명을 쓰면 기기에 설치된 앱의 인증서는 로컬에서 만든 열쇠가 아니라 Play 쪽 인증서이므로, 그 화면의 값을 쓴다. 같은 화면에서 Digital Asset Links JSON 조각을 보여 준다. [2]
- 확인: `https://lovetree.padiem.net/.well-known/assetlinks.json` 이 200 인지, 지문·패키지 이름이 맞는지 본다. `npx @bubblewrap/cli fingerprint` 로 APK 서명 지문을 볼 수 있다.

## 5. 플레이스토어에 올릴 때 필요한 것 (구글 문서로 확인한 것)

### 올리는 파일

- `app-release-bundle.aab` (App Bundle). 단, 지금 저장소에서 만든 것은 **시험 서명**이다. 실제 올릴 때는 스토어 서명(Play 앱 서명) 열쇠로 다시 서명하거나 Play Console 의 절차를 따른다. [4]

### 그래픽 자산 (Play Console > 사용자 늘리기 > 스토어 존재 여부 > 기본 스토어 등록정보 > 그래픽) [5]

| 자산 | 규격 | 필수 |
|---|---|---|
| 앱 아이콘 | 512×512, 32비트 PNG(알파 허용), 1,024KB 이하 | 필수 |
| 그래픽 이미지(피처 그래픽) | 1024×500, JPEG 또는 알파 없는 24비트 PNG | 필수 |
| 스마트폰 스크린샷 | 변마다 320~3,840px, 긴 변이 짧은 변의 2배 이하, JPEG/24비트 PNG, 최소 2장 | 필수(판정 기준) |
| 태블릿·크롬북 스크린샷 | 1,080~7,680px, 16:9 또는 9:16 | 선택 |

- 이 저장소의 512 아이콘(`public/v41/icons/icon-512.png`)을 스토어 아이콘으로 쓸 수 있다.
- 스크린샷·피처 그래픽은 아직 만들지 않았다(디자인 담당이 정한다).

### 앱 내용(App content)과 개인정보 표기

- **개인정보 처리방침**: 스토어 등록정보와 앱 안에 링크가 있어야 하고, 공개 인터넷 주소(https)에서 로그인 없이 보여야 한다. [6]
- **데이터 안전(Data safety)**: 수집·공유하는 사용자 데이터와 보안 처리(암호화 등)를 Play Console 양식에 선언해야 한다. 제3자 라이브러리·SDK 를 쓰면 그 데이터도 포함한다. [7]
- **앱 내용 선언**: 광고 여부, 타깃 연령·콘텐츠 등급, 민감 권한 사용 설명, 제한된 기능 접근 방법(심사용 계정이 필요하면 그 방법)을 App content 화면에서 제출한다. [6]
- 이 앱은 계정 로그인(러브트리 공통 로그인)을 쓰고, 회원이 남긴 글·댓글·공감 등을 저장한다. 데이터 안전 양식에 적을 내용은 실제 운영 저장 항목을 기준으로 대표·운영이 정한다.

### 대상 API 수준 (2026-08-31 부터) [8]

- 새 앱과 업데이트는 Android 16(API 수준 36) 이상을 대상으로 해야 한다. 이 프로젝트의 `targetSdkVersion` 은 36 이다.

### 심사에 낼 설명 (스토어 등록정보 문구)

- 짧은 설명은 80자 이내, 전체 설명은 4,000자 이내로 적는다. [9]
- 적을 내용(예시, 실제 문구는 대표가 정한다):
  - 짧은 설명: `좋아하는 순간을 모아 나무로 남기는 러브트리`
  - 전체 설명: 러브트리가 무엇인지, 이 앱이 `lovetree.padiem.net/v51/` 의 러브트리 화면을 여는 앱이라는 사실, 구글 로그인으로 들어온다는 사실, 앱 안에 개인정보 처리방침 주소가 있다는 사실을 적는다.
  - 심사자가 로그인 없이 볼 수 있는 범위(대문, 예시 트리 등)와, 로그인이 필요한 기능을 확인하려면 쓸 시험 계정이 있으면 그 계정을 적는다. (시험 계정은 저장소에 적지 않는다.)

## 6. 참고한 구글 문서

1. Trusted Web Activities 빠른 시작 (Bubblewrap 설치·init·build·install·Digital Asset Links): https://developer.chrome.com/docs/android/trusted-web-activity/quick-start
2. Bubblewrap CLI README (bubblewrap init/build/install, 웹 매니페스트에서 값 가져오기, 요구사항 Node 18+): https://github.com/GoogleChromeLabs/bubblewrap/blob/main/packages/cli/README.md
3. Digital Asset Links — 스테이트먼트 목록 만들기(`.well-known/assetlinks.json`, HTTP 200, `Content-Type: application/json`, 리디렉트 불가): https://developers.google.com/digital-asset-links/v1/create-statement
4. 사이트 연결 설정(assetlinks.json 의 `package_name`, `sha256_cert_fingerprints`, Play 앱 서명이면 Play Console 에서 지문 확인): https://developer.android.com/training/app-links/configure-assetlinks
5. Play Console 도움말 — 미리보기 자산 추가(그래픽 규격): https://support.google.com/googleplay/android-developer/answer/9866151
6. Play Console 도움말 — 심사 준비(App content: 개인정보 처리방침, 광고, 타깃 연령 등): https://support.google.com/googleplay/android-developer/answer/9859455
7. Play Console 도움말 — 데이터 안전 섹션 정보 제공: https://support.google.com/googleplay/android-developer/answer/10787469
8. Play Console 도움말 — 대상 API 수준 요구사항: https://support.google.com/googleplay/android-developer/answer/11926878
9. Play Console 도움말 — 스토어 등록정보 모범 사례(짧은 설명 80자, 전체 설명 4,000자): https://support.google.com/googleplay/android-developer/answer/13393723
