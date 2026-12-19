#!/usr/bin/env bash
# Tự cập nhật bot: có commit mới trên origin/main thì pull, kiểm tra code, cài thư viện (nếu package đổi) và restart các service systemd.
# An toàn hơn bản cũ: kiểm tra cú pháp TRƯỚC khi restart, sau restart kiểm tra service còn chạy, nếu hỏng thì tự quay về bản cũ.
# Chạy định kỳ bằng cron (xem README, mục "Tự cập nhật"). Chỉ restart khi thật sự có code mới.
#   BRANCH        nhánh theo dõi (mặc định main)
#   SERVICES      tên các service systemd, cách nhau bằng khoảng trắng (mặc định: bot-sleep-cartone.service)
#   HEALTH_WAIT   số giây chờ rồi kiểm tra service còn chạy (mặc định 15)
set -u
cd "$(dirname "$0")/.." || exit 1

BRANCH="${BRANCH:-main}"
SERVICES="${SERVICES:-bot-sleep-cartone.service}"
HEALTH_WAIT="${HEALTH_WAIT:-15}"
LOCK=/tmp/bot-sleep-autoupdate.lock
log() { echo "$(date '+%F %T') [auto-update] $*"; }

# Không chạy chồng 2 lần cùng lúc
exec 9>"$LOCK"
flock -n 9 || exit 0

# Cài thư viện đúng theo package-lock.json
install_deps() { npm ci --omit=dev --no-audit --no-fund; }

# Kiểm tra cú pháp mọi file .js của bot (không đụng node_modules)
syntax_ok() {
  local f bad=0
  while IFS= read -r f; do
    node --check "$f" >/dev/null 2>&1 || { log "LỖI cú pháp: $f"; bad=1; }
  done < <(git ls-files '*.js')
  return $bad
}

restart_all() {
  local ok=0 svc
  for svc in $SERVICES; do
    if systemctl restart "$svc"; then log "đã restart $svc"; else log "restart $svc LỖI (xem: systemctl status $svc)"; ok=1; fi
  done
  return $ok
}

healthy() {
  local svc
  sleep "$HEALTH_WAIT"
  for svc in $SERVICES; do
    systemctl is-active --quiet "$svc" || { log "$svc KHÔNG chạy sau khi restart"; return 1; }
  done
  return 0
}

git fetch -q origin "$BRANCH" || { log "git fetch lỗi (mạng?)"; exit 1; }
LOCAL=$(git rev-parse HEAD)
REMOTE=$(git rev-parse "origin/$BRANCH")
[ "$LOCAL" = "$REMOTE" ] && exit 0

log "Có code mới: ${LOCAL:0:7} -> ${REMOTE:0:7}"
CHANGED=$(git diff --name-only "$LOCAL" "$REMOTE")
PKG_CHANGED=0
echo "$CHANGED" | grep -qE '^package(-lock)?\.json$' && PKG_CHANGED=1

# Quay về bản cũ (code + thư viện) rồi restart
rollback() {
  log "ĐANG QUAY VỀ bản cũ ${LOCAL:0:7}"
  git reset --hard "$LOCAL" -q || { log "rollback: git reset lỗi"; return 1; }
  [ "$PKG_CHANGED" = 1 ] && { install_deps || log "rollback: npm ci lỗi"; }
  restart_all
  log "Đã quay về ${LOCAL:0:7}. Bản ${REMOTE:0:7} bị lỗi, sửa rồi push lại; script sẽ thử lại khi có commit mới hơn."
  # Nhớ commit hỏng để không lặp lại mỗi phút
  echo "$REMOTE" > /tmp/bot-sleep-autoupdate.bad
}

# Commit này đã hỏng trước đó thì bỏ qua, chờ commit mới
[ -f /tmp/bot-sleep-autoupdate.bad ] && [ "$(cat /tmp/bot-sleep-autoupdate.bad)" = "$REMOTE" ] && exit 0

# Chỉ lấy đúng code trên GitHub; file .env của VPS không bị đụng (đã nằm trong .gitignore)
git reset --hard "origin/$BRANCH" -q || { log "git reset lỗi"; exit 1; }

if [ "$PKG_CHANGED" = 1 ]; then
  log "package đổi -> npm ci"
  install_deps || { log "npm ci lỗi, KHÔNG restart"; rollback; exit 1; }
fi

syntax_ok || { log "Code mới có lỗi cú pháp, KHÔNG restart"; rollback; exit 1; }

restart_all || { rollback; exit 1; }
healthy || { rollback; exit 1; }

rm -f /tmp/bot-sleep-autoupdate.bad
log "Xong, đang chạy ${REMOTE:0:7}"
