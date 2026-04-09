#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
LABEL="com.xiaoyang.im-agent-bridge"
LAUNCH_AGENTS_DIR="${HOME}/Library/LaunchAgents"
PLIST_PATH="${LAUNCH_AGENTS_DIR}/${LABEL}.plist"
STATE_DIR="${PROJECT_ROOT}/.im-agent-bridge"
LOG_DIR="${STATE_DIR}/logs"
STDOUT_LOG="${LOG_DIR}/daemon.out.log"
STDERR_LOG="${LOG_DIR}/daemon.err.log"
NODE_BIN="$(command -v node)"
USER_DOMAIN="gui/$(id -u)"

mkdir -p "${LAUNCH_AGENTS_DIR}" "${LOG_DIR}"

write_plist() {
  cat > "${PLIST_PATH}" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>

  <key>ProgramArguments</key>
  <array>
    <string>${NODE_BIN}</string>
    <string>${PROJECT_ROOT}/dist/main.js</string>
  </array>

  <key>WorkingDirectory</key>
  <string>${PROJECT_ROOT}</string>

  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
  </dict>

  <key>RunAtLoad</key>
  <true/>

  <key>KeepAlive</key>
  <true/>

  <key>StandardOutPath</key>
  <string>${STDOUT_LOG}</string>

  <key>StandardErrorPath</key>
  <string>${STDERR_LOG}</string>
 </dict>
</plist>
EOF
}

is_loaded() {
  launchctl print "${USER_DOMAIN}/${LABEL}" >/dev/null 2>&1
}

start_service() {
  write_plist

  if is_loaded; then
    echo "Service already loaded: ${LABEL}"
    return 0
  fi

  launchctl bootstrap "${USER_DOMAIN}" "${PLIST_PATH}"
  launchctl kickstart -k "${USER_DOMAIN}/${LABEL}"
  echo "Started ${LABEL}"
}

stop_service() {
  if is_loaded; then
    launchctl bootout "${USER_DOMAIN}" "${PLIST_PATH}" || launchctl bootout "${USER_DOMAIN}/${LABEL}" || true
    echo "Stopped ${LABEL}"
  else
    echo "Service not loaded: ${LABEL}"
  fi
}

status_service() {
  if is_loaded; then
    echo "Status: running"
    launchctl print "${USER_DOMAIN}/${LABEL}" | sed -n '1,40p'
  else
    echo "Status: not running"
  fi
}

logs_service() {
  touch "${STDOUT_LOG}" "${STDERR_LOG}"
  echo "==> ${STDOUT_LOG}"
  tail -n 50 "${STDOUT_LOG}"
  echo
  echo "==> ${STDERR_LOG}"
  tail -n 50 "${STDERR_LOG}"
}

restart_service() {
  stop_service
  start_service
}

command="${1:-status}"

case "${command}" in
  start)
    start_service
    ;;
  stop)
    stop_service
    ;;
  restart)
    restart_service
    ;;
  status)
    status_service
    ;;
  logs)
    logs_service
    ;;
  *)
    echo "Usage: npm run daemon -- {start|stop|restart|status|logs}" >&2
    exit 1
    ;;
esac
