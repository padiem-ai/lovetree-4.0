#!/usr/bin/env bash
# Installs only the LoveTree storage API unit. Never starts/enables any service.
# Dry-run은 기본값이고, 실제 적용은 --apply로만 열린다. 터널 설정에는 손대지 않는다.
set -euo pipefail
umask 077
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
source_root=$(cd -- "$here/../../.." && pwd)
apply=0
while (($#)); do
  case "$1" in
    --apply) apply=1; shift ;;
    --dry-run) apply=0; shift ;;
    --source-root) source_root=${2:?source root required}; shift 2 ;;
    *) echo 'LOVETREE_INSTALL=INVALID_ARGUMENT' >&2; exit 2 ;;
  esac
done
app=/opt/padiem/lovetree-api
unit=lovetree-api.service
retention_unit=lovetree-log-retention.service
retention_timer=lovetree-log-retention.timer
auto_tags_unit=lovetree-video-auto-tags.service
auto_tags_timer=lovetree-video-auto-tags.timer
channel_unit=lovetree-channel-daily.service
channel_timer=lovetree-channel-daily.timer
# 유닛이 호출하는 노드 경로와 같은 자리를 확인한다(PATH의 node가 아니라).
node_bin=/usr/local/bin/node
if (( ! apply )); then
  printf '%s\n' 'LOVETREE_INSTALL=DRY_RUN' "APP_ROOT=$app" "UNIT=$unit" "RETENTION_UNIT=$retention_unit" "RETENTION_TIMER=$retention_timer" "NODE_BIN=$node_bin" 'START_SERVICE=NO' 'ENABLE_SERVICE=NO' 'TUNNEL_CHANGE=NO' 'DB_CONTAINER_CREATED=NO'
  exit 0
fi
fail() { echo "LOVETREE_INSTALL=$1" >&2; exit 1; }
# 자동 배포(autodeploy.sh)와 같은 잠금 파일을 쓴다 — 수동 설치와 타이머가 겹치지 않게 한다.
# autodeploy가 잠금을 쥔 채 이 스크립트를 부를 때는 LOVETREE_DEPLOY_LOCK_HELD=1로 넘어온다.
lock_file=${LOVETREE_DEPLOY_LOCK:-/run/lock/padiem-com2-deploy.lock}
if [[ ${LOVETREE_DEPLOY_LOCK_HELD:-0} != 1 ]]; then
  [[ ${EUID} -eq 0 ]] || fail ROOT_REQUIRED
  exec 9>"$lock_file" || fail DEPLOY_LOCK_UNAVAILABLE
  flock -w 300 9 || fail DEPLOY_LOCKED
fi
[[ ${EUID} -eq 0 ]] || fail ROOT_REQUIRED
[[ -f "$source_root/server/index.js" && -f "$source_root/public/v41/domain.mjs" && -f "$source_root/src/domain.js" && -f "$source_root/public/v41/tags.mjs" && -f "$source_root/public/v41/youtube-id.mjs" && -f "$source_root/package-lock.json" ]] || fail SOURCE_MISSING
[[ -x "$node_bin" ]] || fail NODE_MISSING
"$node_bin" -e 'const[m,i]=process.versions.node.split(".").map(Number);process.exit(m>22||(m===22&&i>=13)?0:1)' || fail NODE_TOO_OLD
command -v npm >/dev/null || fail NPM_MISSING
if systemctl is-active --quiet "$unit"; then fail STOP_LOVETREE_API_BEFORE_UPDATE; fi
install -d -m 0755 "$app"
if ! getent passwd lovetree-api >/dev/null; then
  useradd --system --user-group --home-dir "$app" --shell /usr/sbin/nologin lovetree-api
fi
rm -rf "$app/server"
cp -a "$source_root/server" "$app/server"
# 서버가 검증 규칙을 프런트와 한 곳에서 쓴다(#1924 2번: server/*.js → ../public/v41/domain.mjs).
# 이 정본이 없으면 서비스는 시작한 직후 ERR_MODULE_NOT_FOUND로 죽는다(아래 public/v41 묶음에서 복사한다).
# 옛 이름(src/domain.js)은 정본을 그대로 이어 주는 다리다 — 4.0 화면 보관 원칙(#1676)과 옛 시험을 위해 함께 둔다.
install -d -m 0755 "$app/src"
install -m 0644 "$source_root/src/domain.js" "$app/src/domain.js"
# #792: 옛 src/domain.js가 src/moment-range.js를 import했다 — 되돌림 설치에 함께 넣는다.
# 되돌리기(이전 소스)에 없는 새 파일은 있을 때만 복사 (새 소스에서 빠지면 preflight_imports가 ERR_MODULE_NOT_FOUND로 잡는다).
if [[ -f "$source_root/src/moment-range.js" ]]; then
  install -m 0644 "$source_root/src/moment-range.js" "$app/src/moment-range.js"
fi
if [[ -f "$source_root/src/stage-key.js" ]]; then
  install -m 0644 "$source_root/src/stage-key.js" "$app/src/stage-key.js"
fi
# 서버가 공개 꼬리표 규칙과 YouTube ID/썸네일 안전 판정을 화면과 공유한다.
# youtube-id.mjs는 일반 스크립트용 정본인 youtube-id.js를 import하므로 둘 다 복사한다.
# 옛 소스(되돌림 설치)에는 .js가 없고 그 mjs는 .js를 import하지 않으므로 있을 때만 넣는다.
# 새 소스에서 .js가 빠지면 install-preflight의 import 그래프 시험이 잡는다.
install -d -m 0755 "$app/public/v41"
# #1924(2): 검증 규칙 정본과 그 의존(local-date·auto-title)을 서버도 화면과 같은 파일로 쓴다.
# domain.mjs는 local-date.mjs·auto-title.mjs·tree-open-view.mjs·theme-registry.js를 import한다.
install -m 0644 "$source_root/public/v41/domain.mjs" "$app/public/v41/domain.mjs"
if [[ -f "$source_root/public/v41/local-date.mjs" ]]; then
  install -m 0644 "$source_root/public/v41/local-date.mjs" "$app/public/v41/local-date.mjs"
fi
if [[ -f "$source_root/public/v41/local-date.js" ]]; then
  install -m 0644 "$source_root/public/v41/local-date.js" "$app/public/v41/local-date.js"
fi
if [[ -f "$source_root/public/v41/auto-title.mjs" ]]; then
  install -m 0644 "$source_root/public/v41/auto-title.mjs" "$app/public/v41/auto-title.mjs"
fi
# 계정 목록과 서버가 함께 쓰는 메일 표시 규칙을 설치본에 포함한다.
if [[ -f "$source_root/public/v41/account-email-format.mjs" ]]; then
  install -m 0644 "$source_root/public/v41/account-email-format.mjs" "$app/public/v41/account-email-format.mjs"
fi
# 메일 표시 규칙이 읽는 사전 묶음(#790)을 함께 설치한다(없으면 서버 import가 깨진다).
install -d -m 0755 "$app/public/v41/i18n"
install -m 0644 "$source_root/public/v41/i18n/index.mjs" "$app/public/v41/i18n/index.mjs"
install -m 0644 "$source_root/public/v41/i18n/core.js" "$app/public/v41/i18n/core.js"
install -m 0644 "$source_root/public/v41/i18n/ko.mjs" "$app/public/v41/i18n/ko.mjs"
install -m 0644 "$source_root/public/v41/i18n/en.mjs" "$app/public/v41/i18n/en.mjs"
# #790: 일본어 사전은 뒤에 더한 파일이다 — 이전 릴리스로 되돌릴 때는 없을 수 있으므로 있을 때만 넣는다.
if [[ -f "$source_root/public/v41/i18n/ja.mjs" ]]; then
  install -m 0644 "$source_root/public/v41/i18n/ja.mjs" "$app/public/v41/i18n/ja.mjs"
fi
# #790: 스페인어·포르투갈어·태국어 사전도 뒤에 더한 파일이다 — 있을 때만 넣는다.
if [[ -f "$source_root/public/v41/i18n/es.mjs" ]]; then
  install -m 0644 "$source_root/public/v41/i18n/es.mjs" "$app/public/v41/i18n/es.mjs"
fi
if [[ -f "$source_root/public/v41/i18n/pt.mjs" ]]; then
  install -m 0644 "$source_root/public/v41/i18n/pt.mjs" "$app/public/v41/i18n/pt.mjs"
fi
if [[ -f "$source_root/public/v41/i18n/th.mjs" ]]; then
  install -m 0644 "$source_root/public/v41/i18n/th.mjs" "$app/public/v41/i18n/th.mjs"
fi
install -m 0644 "$source_root/public/v41/tags.mjs" "$app/public/v41/tags.mjs"
# 서버 SQL이 최소 순간 수 한 벌(public/v41/first-tree-guide.mjs)을 읽으므로 함께 복사한다.
install -m 0644 "$source_root/public/v41/first-tree-guide.mjs" "$app/public/v41/first-tree-guide.mjs"
# 서버 공개 읽기가 같은 노래 묶음 자격 판정에 쓰는 모듈(video-auto-tags.mjs, tags.mjs를 읽는다). 이전 소스로 되돌릴 때는 없다.
if [[ -f "$source_root/public/v41/video-auto-tags.mjs" ]]; then
  install -m 0644 "$source_root/public/v41/video-auto-tags.mjs" "$app/public/v41/video-auto-tags.mjs"
fi
install -m 0644 "$source_root/public/v41/theme-registry.js" "$app/public/v41/theme-registry.js"
if [[ -f "$source_root/public/v41/public-thumbnail.mjs" ]]; then
  install -m 0644 "$source_root/public/v41/public-thumbnail.mjs" "$app/public/v41/public-thumbnail.mjs"
fi
# 트리별 열 화면을 읽는 src/domain.js와 함께 설치한다. 이전 소스로 되돌릴 때는 이 모듈이 없다.
if [[ -f "$source_root/public/v41/tree-open-view.mjs" ]]; then
  install -m 0644 "$source_root/public/v41/tree-open-view.mjs" "$app/public/v41/tree-open-view.mjs"
fi
# '이 트리 순간만 보기'의 순서를 화면과 같은 트리 길 순서로 준다(#1918). 이전 소스로 되돌릴 때는 이 모듈이 없다.
if [[ -f "$source_root/public/v41/community-moments-order.mjs" ]]; then
  install -m 0644 "$source_root/public/v41/community-moments-order.mjs" "$app/public/v41/community-moments-order.mjs"
fi
# 도우미 화면 자료 검증(server/assist-screen-context.js)이 화면과 같은 규칙 모듈(screen-context.mjs·tree-name)을 읽는다. 이전 소스로 되돌릴 때는 없다.
install -d -m 0755 "$app/public/v41/assist"
if [[ -f "$source_root/public/v41/assist/screen-context.mjs" ]]; then
  install -m 0644 "$source_root/public/v41/assist/screen-context.mjs" "$app/public/v41/assist/screen-context.mjs"
fi
# 메모에서 옮겨 간 한마디를 알아보는 규칙을 서버와 화면이 함께 읽는다(#3192). 이전 소스로 되돌릴 때는 없다.
if [[ -f "$source_root/public/v41/memo-heads.mjs" ]]; then
  install -m 0644 "$source_root/public/v41/memo-heads.mjs" "$app/public/v41/memo-heads.mjs"
fi
# 휴지통 기록과 도우미 선언은 서버에서도 읽는다. 도입 전 소스로 되돌릴 때는 각 묶음이 없다.
if [[ -f "$source_root/public/v41/trash-records.mjs" ]]; then
  install -m 0644 "$source_root/public/v41/trash-records.mjs" "$app/public/v41/trash-records.mjs"
fi
if [[ -f "$source_root/public/v41/assist/tool-catalog.mjs" ]]; then
  install -d -m 0755 "$app/public/v41/shell" "$app/public/v41/views" "$app/public/v41/views/shelf"
  install -m 0644 "$source_root/public/v41/assist/tool-catalog.mjs" "$app/public/v41/assist/tool-catalog.mjs"
  install -m 0644 "$source_root/public/v41/assist/tool-entry.mjs" "$app/public/v41/assist/tool-entry.mjs"
  install -m 0644 "$source_root/public/v41/assist/tool-frames.mjs" "$app/public/v41/assist/tool-frames.mjs"
  install -m 0644 "$source_root/public/v41/assist/tool-navigation.mjs" "$app/public/v41/assist/tool-navigation.mjs"
  install -m 0644 "$source_root/public/v41/assist/tool-open-explore.mjs" "$app/public/v41/assist/tool-open-explore.mjs"
  install -m 0644 "$source_root/public/v41/assist/tool-open-read.mjs" "$app/public/v41/assist/tool-open-read.mjs"
  install -m 0644 "$source_root/public/v41/assist/tool-open.mjs" "$app/public/v41/assist/tool-open.mjs"
  install -m 0644 "$source_root/public/v41/assist/tool-policy.mjs" "$app/public/v41/assist/tool-policy.mjs"
  # 도구별 선언이 참조하는 화면 모듈만 원래 상대 경로에 둔다.
  install -m 0644 "$source_root/public/v41/book-usability.mjs" "$app/public/v41/book-usability.mjs"
  install -m 0644 "$source_root/public/v41/dialog-host.mjs" "$app/public/v41/dialog-host.mjs"
  install -m 0644 "$source_root/public/v41/frame-messages.js" "$app/public/v41/frame-messages.js"
  install -m 0644 "$source_root/public/v41/frame-messages.mjs" "$app/public/v41/frame-messages.mjs"
  install -m 0644 "$source_root/public/v41/header-state.mjs" "$app/public/v41/header-state.mjs"
  install -m 0644 "$source_root/public/v41/html-escape.mjs" "$app/public/v41/html-escape.mjs"
  install -m 0644 "$source_root/public/v41/shell/cover-picker.mjs" "$app/public/v41/shell/cover-picker.mjs"
  install -m 0644 "$source_root/public/v41/shell/navigation.mjs" "$app/public/v41/shell/navigation.mjs"
  install -m 0644 "$source_root/public/v41/shell/write-panel.mjs" "$app/public/v41/shell/write-panel.mjs"
  install -m 0644 "$source_root/public/v41/thumb-fallback.mjs" "$app/public/v41/thumb-fallback.mjs"
  install -m 0644 "$source_root/public/v41/views/shelf/shelf-model.mjs" "$app/public/v41/views/shelf/shelf-model.mjs"
  install -m 0644 "$source_root/public/v41/visit-mode.mjs" "$app/public/v41/visit-mode.mjs"
fi
if [[ -f "$source_root/public/v41/views/network/network-model.js" ]]; then
  install -d -m 0755 "$app/public/v41/views/network"
  install -m 0644 "$source_root/public/v41/views/network/network-model.js" "$app/public/v41/views/network/network-model.js"
fi
if [[ -f "$source_root/public/v41/tree-name.mjs" ]]; then
  install -m 0644 "$source_root/public/v41/tree-name.mjs" "$app/public/v41/tree-name.mjs"
fi
if [[ -f "$source_root/public/v41/tree-name.js" ]]; then
  install -m 0644 "$source_root/public/v41/tree-name.js" "$app/public/v41/tree-name.js"
fi
install -m 0644 "$source_root/public/v41/youtube-id.mjs" "$app/public/v41/youtube-id.mjs"
# 말로 찾기·낱말 검색의 결과 종류 판정 한 벌(#2985) — server/ai-assist-json.js가 읽는다.
if [[ -f "$source_root/public/v41/find-kind.mjs" ]]; then
  install -m 0644 "$source_root/public/v41/find-kind.mjs" "$app/public/v41/find-kind.mjs"
fi
# 제목 표시 한 벌(#2995)이 읽는 기본 제목 문구 — book-usability.mjs가 정적 import 한다.
if [[ -f "$source_root/public/v41/i18n/generated-moment-title.mjs" ]]; then
  install -m 0644 "$source_root/public/v41/i18n/generated-moment-title.mjs" "$app/public/v41/i18n/generated-moment-title.mjs"
fi
if [[ -f "$source_root/public/v41/youtube-id.js" ]]; then
  install -m 0644 "$source_root/public/v41/youtube-id.js" "$app/public/v41/youtube-id.js"
fi
# 남는 운영 도구(admin-role·ops-reply·relink-opinion-author)가 함께 쓰는 .env 읽기 도구(tools/env-file.mjs).
# 접속 값은 실행 시점에 읽는다 — 설치 트리에는 비밀 값이 없다.
if [[ -f "$source_root/tools/env-file.mjs" ]]; then
  install -d -m 0755 "$app/tools"
  install -m 0644 "$source_root/tools/env-file.mjs" "$app/tools/env-file.mjs"
fi
if [[ -f "$source_root/tools/admin-role.mjs" ]]; then
  install -d -m 0755 "$app/tools"
  install -m 0644 "$source_root/tools/admin-role.mjs" "$app/tools/admin-role.mjs"
fi
if [[ -f "$source_root/tools/ops-reply.mjs" ]]; then
  install -d -m 0755 "$app/tools"
  install -m 0644 "$source_root/tools/ops-reply.mjs" "$app/tools/ops-reply.mjs"
fi
if [[ -f "$source_root/tools/relink-opinion-author.mjs" ]]; then
  install -d -m 0755 "$app/tools"
  install -m 0644 "$source_root/tools/relink-opinion-author.mjs" "$app/tools/relink-opinion-author.mjs"
fi
# #2010: AI 고객 페르소나 키 발급·끊기 운영 도구(키 원문은 화면에 찍지 않고 지정한 파일에만 쓴다).
if [[ -f "$source_root/tools/persona-key.mjs" ]]; then
  install -d -m 0755 "$app/tools"
  install -m 0644 "$source_root/tools/persona-key.mjs" "$app/tools/persona-key.mjs"
fi
# 계정 첫 방문 목록을 읽는 운영 도구도 같은 설치본에서 실행할 수 있게 한다.
if [[ -f "$source_root/tools/accounts-recent.mjs" ]]; then
  install -d -m 0755 "$app/tools"
  install -m 0644 "$source_root/tools/accounts-recent.mjs" "$app/tools/accounts-recent.mjs"
fi
# #2845: 셸 백업 스크립트가 쓰는 운영 알림 도구(.env 의 LOVETREE_OPS_NOTIFY_URL·KEY 를 그대로 쓴다).
if [[ -f "$source_root/tools/ops-notify.mjs" ]]; then
  install -d -m 0755 "$app/tools"
  install -m 0644 "$source_root/tools/ops-notify.mjs" "$app/tools/ops-notify.mjs"
fi
# #2880: AI 일반 창구 점검 스크립트 — 설치본에서 그대로 돌 수 있게 server/·public/v41/ 과 같은 자리(scripts/)에 둔다.
# 이전 소스로 되돌릴 때는 없을 수 있으므로 있을 때만 넣는다.
if [[ -f "$source_root/scripts/generic-smoke.mjs" ]]; then
  install -d -m 0755 "$app/scripts"
  install -m 0644 "$source_root/scripts/generic-smoke.mjs" "$app/scripts/generic-smoke.mjs"
fi
install -m 0644 "$source_root/package.json" "$app/package.json"
install -m 0644 "$source_root/package-lock.json" "$app/package-lock.json"
install -m 0644 "$here/check_config.mjs" "$app/check_config.mjs"
install -m 0644 "$here/preflight_imports.mjs" "$app/preflight_imports.mjs"
(umask 022; cd "$app" && npm ci --omit=dev --no-audit --no-fund)
# 소스 트리가 제한된 umask로 체크아웃됐을 수 있다(cp -a는 원본 모드를 그대로 옮긴다).
# 서비스 사용자(lovetree-api)가 읽고 디렉터리를 통과할 수 있게 설치 트리를 정규화한다.
# .env·backups는 건드리지 않는다(.env는 아래에서 0600으로 닫힌다).
chmod 0755 "$app"
chmod -R a+rX "$app/server" "$app/src" "$app/public" "$app/node_modules"
chmod a+r "$app/check_config.mjs" "$app/preflight_imports.mjs" "$app/package.json" "$app/package-lock.json"
if [[ -f "$app/tools/env-file.mjs" ]]; then chmod a+r "$app/tools/env-file.mjs"; fi
if [[ -f "$app/tools/ops-reply.mjs" ]]; then chmod a+r "$app/tools/ops-reply.mjs"; fi
if [[ -f "$app/tools/relink-opinion-author.mjs" ]]; then chmod a+r "$app/tools/relink-opinion-author.mjs"; fi
if [[ -f "$app/tools/persona-key.mjs" ]]; then chmod a+r "$app/tools/persona-key.mjs"; fi
if [[ -f "$app/tools/accounts-recent.mjs" ]]; then chmod a+r "$app/tools/accounts-recent.mjs"; fi
if [[ -f "$app/tools/ops-notify.mjs" ]]; then chmod a+r "$app/tools/ops-notify.mjs"; fi
if [[ -f "$app/scripts/generic-smoke.mjs" ]]; then chmod a+r "$app/scripts/generic-smoke.mjs"; fi
# 사전점검: server/index.js의 import 그래프가 실제 파일로 해석되는지 확인한다.
# 누락된 파일(src/domain.js 등)이 있으면 ESM 로더가 ERR_MODULE_NOT_FOUND를 낸다.
# 이 시점에 설치를 중단해야 systemd가 재시작 루프에 빠지지 않는다(2026-10-28 재발 방지).
# env를 비워 실행하므로 index.js 본문 부작용(포트 점유) 없이 그래프만 검사된다.
if ! (cd "$app" && env -i "$node_bin" preflight_imports.mjs ./server/index.js); then fail IMPORT_PREFLIGHT_FAILED; fi
if [[ ! -e "$app/.env" ]]; then install -m 0600 "$here/.env.example" "$app/.env"; fi
chown root:root "$app/.env"
chmod 0600 "$app/.env"
# cp -a는 원본 소유권을 그대로 옮긴다. 운영 자리에 개발자 uid가 남지 않게 한 번 닫는다.
chown -R root:root "$app"
install -m 0644 "$here/$unit" "/etc/systemd/system/$unit"
install -m 0644 "$here/$retention_unit" "/etc/systemd/system/$retention_unit"
install -m 0644 "$here/$retention_timer" "/etc/systemd/system/$retention_timer"
install -m 0644 "$here/$auto_tags_unit" "/etc/systemd/system/$auto_tags_unit"
install -m 0644 "$here/$auto_tags_timer" "/etc/systemd/system/$auto_tags_timer"
install -m 0644 "$here/$channel_unit" "/etc/systemd/system/$channel_unit"
install -m 0644 "$here/$channel_timer" "/etc/systemd/system/$channel_timer"
systemctl daemon-reload
printf '%s\n' 'LOVETREE_INSTALL=PASS' "NODE_BIN=$node_bin" 'START_SERVICE=NO' 'ENABLE_SERVICE=NO' 'TUNNEL_CHANGE=NO' 'DB_CONTAINER_CREATED=NO'
