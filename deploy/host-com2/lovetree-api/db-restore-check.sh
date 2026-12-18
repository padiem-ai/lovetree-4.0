#!/bin/bash
# #2845: DB 되살리기 정기 시험(월 1회). 가장 새 일일 덤프 하나를 임시 DB(lovetree_restore_check)에
# pg_restore 로 풀어 주요 표가 있고 행 수가 0이 아닌지 확인한 뒤 임시 DB를 지운다.
# 운영 DB(lovetree)는 읽지도 쓰지도 않는다 — 여기 나오는 모든 명령의 대상 DB 는 lovetree_restore_check 하나뿐이다.
# 결과는 한 줄로 남긴다(파일 이름·시각·크기·표 수만, 덤프 내용은 찍지 않는다):
#   LOVETREE_DB_RESTORE_CHECK=OK file=<이름> bytes=<크기> tables=<확인한 표 수>
# 실패하면 기존 운영 알림 문(server/ops-notify.js 와 같은 .env 이름·같은 길)으로 한 줄 알린다.
set -euo pipefail
umask 077
cd /
DIR="${LOVETREE_BACKUP_DIR:-/opt/padiem/lovetree-api/backups/daily}"
# 운영 DB 이름은 절대 쓰지 않는다. 아래 가드가 이 이름이 바뀌는 것을 막는다.
RESTORE_DB=lovetree_restore_check
TABLES=(lovetree_workspaces lovetree_shares lovetree_product_roles)
NOTIFY_TOOL="${LOVETREE_OPS_NOTIFY_TOOL:-/opt/padiem/lovetree-api/tools/ops-notify.mjs}"
ENV_FILE="${LOVETREE_ENV_FILE:-/opt/padiem/lovetree-api/.env}"
NODE_BIN="${LOVETREE_NODE_BIN:-/usr/local/bin/node}"
TS="$(date -u +%Y%m%dT%H%M%SZ)"
CREATED=0

# 키·주소 값은 여기서 읽지도 찍지도 않는다 — tools/ops-notify.mjs 가 .env 에서만 읽는다.
alert() {
  local kind="$1" source="$2"
  if command -v "$NODE_BIN" >/dev/null 2>&1 && [ -f "$NOTIFY_TOOL" ]; then
    "$NODE_BIN" "$NOTIFY_TOOL" --kind "$kind" --source-id "$source" --env "$ENV_FILE" >/dev/null 2>&1 \
      || echo "LOVETREE_DB_RESTORE_ALERT=FAILED kind=$kind" >&2
  else
    echo "LOVETREE_DB_RESTORE_ALERT=SKIPPED kind=$kind reason=notify_tool_missing" >&2
  fi
}

cleanup_db() {
  if [ "$CREATED" = 1 ]; then
    runuser -u postgres -- dropdb --if-exists "$RESTORE_DB" >/dev/null 2>&1 || true
    CREATED=0
  fi
}

fail() {
  local reason="$1"
  trap - ERR
  echo "LOVETREE_DB_RESTORE_CHECK=FAIL reason=$reason" >&2
  cleanup_db
  alert restore_check_failed "restore-check-$TS" || true
  exit 1
}

on_error() {
  local code=$?
  trap - ERR
  echo "LOVETREE_DB_RESTORE_CHECK=FAIL reason=command_failed" >&2
  cleanup_db
  alert restore_check_failed "restore-check-$TS" || true
  exit "$code"
}
trap on_error ERR

if [ -z "$RESTORE_DB" ] || [ "$RESTORE_DB" = "lovetree" ]; then
  echo "LOVETREE_DB_RESTORE_CHECK=FAIL reason=restore_db_guard" >&2
  exit 1
fi

# 가장 새 일일 덤프(이름이 lovetree-YYYYMMDDTHHMMSSZ.dump 에 정확히 맞는 파일만).
newest=""
shopt -s nullglob
for path in "$DIR"/lovetree-*.dump; do
  name="${path##*/}"
  if [[ "$name" =~ ^lovetree-[0-9]{8}T[0-9]{6}Z\.dump$ ]]; then
    if [ -z "$newest" ] || [[ "$name" > "$newest" ]]; then newest="$name"; fi
  fi
done
shopt -u nullglob
if [ -z "$newest" ]; then
  fail no_dump
fi
F="$DIR/$newest"
if [ ! -s "$F" ]; then
  fail dump_empty
fi
# --list 도 root(이 스크립트)가 파일을 직접 연다 — 덤프는 root 600 이라 postgres 사용자는 열 수 없다.
pg_restore --list "$F" < /dev/null > /dev/null

# 앞선 실행이 남긴 임시 DB 가 있으면 지우고 새로 만든다. 대상은 lovetree_restore_check 하나뿐이다.
runuser -u postgres -- dropdb --if-exists "$RESTORE_DB"
runuser -u postgres -- createdb "$RESTORE_DB"
CREATED=1
# #2859 후속: 덤프 파일은 root 600 이라 postgres 사용자가 열 수 없다. 파일 열기는 root(이 스크립트)의
# 표준입력 리디렉션이 맡고, pg_restore 에는 파일 경로를 넘기지 않는다(경로를 넘기면 Permission denied).
runuser -u postgres -- pg_restore --no-owner -d "$RESTORE_DB" < "$F" > /dev/null

checked=0
for table in "${TABLES[@]}"; do
  count="$(runuser -u postgres -- psql -d "$RESTORE_DB" -tAc "select count(*) from public.$table")"
  count="$(printf '%s' "$count" | tr -d '[:space:]')"
  if ! [[ "$count" =~ ^[0-9]+$ ]] || [ "$count" -le 0 ]; then
    echo "LOVETREE_DB_RESTORE_CHECK=FAIL table=$table count=${count:-none}" >&2
    fail table_empty
  fi
  checked=$((checked + 1))
done

runuser -u postgres -- dropdb "$RESTORE_DB"
CREATED=0
bytes="$(stat -c %s "$F")"
echo "LOVETREE_DB_RESTORE_CHECK=OK file=$newest bytes=$bytes tables=$checked"
