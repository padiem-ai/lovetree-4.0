#!/bin/bash
# LoveTree DB daily dump. Reads the DB only (pg_dump). Writes one file per run:
#   lovetree-YYYYMMDDTHHMMSSZ.dump (UTC, pg_dump custom format -Fc)
# The offsite backup picks new files up from this folder. After a good dump, only the newest
# LOVETREE_BACKUP_KEEP exact-name files (default 30) are kept; see the cleanup block at the end.
set -euo pipefail
umask 077
cd /
DIR="${LOVETREE_BACKUP_DIR:-/opt/padiem/lovetree-api/backups/daily}"
mkdir -p "$DIR"
TS="$(date -u +%Y%m%dT%H%M%SZ)"
TMP="$DIR/.lovetree-$TS.dump.partial"
OUT="$DIR/lovetree-$TS.dump"
runuser -u postgres -- pg_dump -Fc lovetree > "$TMP"
[ -s "$TMP" ]
pg_restore --list "$TMP" > /dev/null
mv "$TMP" "$OUT"
chmod 600 "$OUT"
echo "LOVETREE_DB_BACKUP=OK file=$(basename "$OUT") bytes=$(stat -c %s "$OUT")"

# 오래된 덤프 정리(#2039): 위에서 새 덤프가 최종 이름으로 바뀐 뒤에만 온다. 덤프가 실패하면 여기까지 오지 않는다.
# 대상은 이름이 lovetree-YYYYMMDDTHHMMSSZ.dump 에 정확히 맞는 파일뿐이다. 이름순으로 가장 새 KEEP 개만 남긴다.
# 다른 이름, .partial 파일, 다른 폴더는 건드리지 않는다.
KEEP="${LOVETREE_BACKUP_KEEP:-30}"
case "$KEEP" in
  ''|*[!0-9]*) KEEP=30 ;;
  *) if [ "${#KEEP}" -gt 9 ]; then KEEP=999999999; else KEEP=$((10#$KEEP)); fi ;;
esac
if [ "$KEEP" -lt 7 ]; then KEEP=30; fi
if [ -z "$DIR" ]; then
  echo "LOVETREE_DB_BACKUP_PRUNE=SKIPPED reason=dir_empty" >&2
  exit 1
fi
names=()
shopt -s nullglob
for path in "$DIR"/lovetree-*.dump; do
  name="${path##*/}"
  if [[ "$name" =~ ^lovetree-[0-9]{8}T[0-9]{6}Z\.dump$ ]]; then
    names+=("$name")
  fi
done
shopt -u nullglob
if [ "${#names[@]}" -gt "$KEEP" ]; then
  drop=$(( ${#names[@]} - KEEP ))
  mapfile -t sorted < <(printf '%s\n' "${names[@]}" | LC_ALL=C sort)
  for ((i = 0; i < drop; i++)); do
    rm -f -- "$DIR/${sorted[i]}"
  done
  echo "LOVETREE_DB_BACKUP_PRUNED=$drop kept=$KEEP"
fi
