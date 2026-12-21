#!/usr/bin/env bash
# TikKlok server management. Installed as /usr/local/bin/tikklok by install.sh.
#
#   sudo tikklok update [--force]      Back up, fetch the newest release, build, migrate, restart
#   sudo tikklok status                Service state, version and health
#   sudo tikklok logs                  Follow the application log
#   sudo tikklok backup                Database backup to /var/backups/tikklok
#   sudo tikklok restore <file> --yes  Restore a database backup (overwrites current data)
#   sudo tikklok setup-token           Show the token for the first-run setup page
#   sudo tikklok enable-local-login    Turn password sign-in back on (locked out of Entra ID)
#   sudo tikklok reset-password <email> New random password for a local account
#   sudo tikklok ip-unblock <ip>       Remove the block of one IP (locked out by IP blocking)
#   sudo tikklok ip-unblock-all        Remove every IP block
#   sudo tikklok version               Installed version
#
# Internal: `install` (first run, called by install.sh) and `apply` (build + restart,
# called by `update` after checking out the new version, so the new version's steps run).
set -euo pipefail

APP_DIR=/opt/tikklok
ETC_DIR=/etc/tikklok
ENV_FILE=$ETC_DIR/tikklok.env
BACKUP_DIR=/var/backups/tikklok
APP_USER=tikklok
APP_HOME=/var/lib/tikklok
DB_NAME=tikklok
DB_USER=tikklok
KEEP_BACKUPS=14
CHANNEL="${TIKKLOK_CHANNEL:-release}"

say()  { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m!! \033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31mxx \033[0m %s\n' "$*" >&2; exit 1; }

need_root() { [[ $EUID -eq 0 ]] || die "Run with sudo: sudo tikklok $*"; }

cd /

# Run a command as the app user inside the repository.
as_app() {
  runuser -u "$APP_USER" -- env HOME="$APP_HOME" npm_config_cache="$APP_HOME/.npm" \
    npm_config_update_notifier=false bash -c "cd '$APP_DIR' && $*"
}

# Run the server CLI (server/src/cli.ts) with the production environment.
run_cli() {
  runuser -u "$APP_USER" -- bash -c "set -a; . '$ENV_FILE'; set +a; cd '$APP_DIR' && exec node server/dist/cli.js \"\$@\"" _ "$@"
}

env_value() { grep -E "^$1=" "$ENV_FILE" | head -1 | cut -d= -f2-; }

port() { env_value PORT || echo 8080; }

current_ref() { as_app "git rev-parse HEAD"; }

describe() { as_app "git describe --tags --always 2>/dev/null || git rev-parse --short HEAD"; }

# The ref to install: newest vX.Y.Z tag (release channel) or origin/main.
target_ref() {
  as_app "git fetch --quiet --tags --prune --force origin"
  if [[ "$CHANNEL" == "main" ]]; then
    echo "origin/main"
    return
  fi
  local tag
  tag=$(as_app "git tag -l 'v*' --sort=-v:refname | head -1")
  if [[ -z "$tag" ]]; then
    warn "No release tag yet; using origin/main."
    echo "origin/main"
  else
    echo "$tag"
  fi
}

ask() {
  # Reads from the terminal even when this script was piped into bash.
  local prompt=$1 default=${2:-} answer=""
  if [[ -r /dev/tty ]] && { : < /dev/tty; } 2>/dev/null; then
    read -r -p "$prompt" answer < /dev/tty || true
  fi
  echo "${answer:-$default}"
}

healthcheck() {
  local url="http://127.0.0.1:$(port)/api/health"
  for _ in $(seq 1 30); do
    if curl -fsS --max-time 3 "$url" >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  return 1
}

# ---------------------------------------------------------------------------

cmd_backup() {
  need_root backup
  mkdir -p "$BACKUP_DIR"
  chmod 700 "$BACKUP_DIR"
  local file
  file="$BACKUP_DIR/tikklok-$(date +%Y%m%d-%H%M%S)-$(describe | tr '/' '_').dump"
  runuser -u postgres -- pg_dump -Fc "$DB_NAME" > "$file"
  chmod 600 "$file"
  # Keep the newest $KEEP_BACKUPS.
  ls -1t "$BACKUP_DIR"/tikklok-*.dump 2>/dev/null | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm --
  say "Backup written: $file"
  echo "$file"
}

cmd_restore() {
  need_root restore
  local file=${1:-}
  [[ -f "$file" ]] || die "Usage: sudo tikklok restore <file> --yes   (backups are in $BACKUP_DIR)"
  [[ "${2:-}" == "--yes" ]] || die "This overwrites all current data. Add --yes to confirm."
  say "Stopping TikKlok"
  systemctl stop tikklok
  say "Restoring $file"
  runuser -u postgres -- pg_restore --clean --if-exists --no-owner --role="$DB_USER" -d "$DB_NAME" < "$file"
  systemctl start tikklok
  healthcheck && say "Restored and running." || die "Restored, but the app does not answer. Check: sudo tikklok logs"
}

install_units() {
  install -m 644 "$APP_DIR/deploy/tikklok.service" /etc/systemd/system/tikklok.service
  install -m 644 "$APP_DIR/deploy/tikklok-backup.service" /etc/systemd/system/tikklok-backup.service
  install -m 644 "$APP_DIR/deploy/tikklok-backup.timer" /etc/systemd/system/tikklok-backup.timer
  systemctl daemon-reload
  systemctl enable --quiet tikklok.service tikklok-backup.timer
  systemctl start tikklok-backup.timer
}

build() {
  say "Installing dependencies"
  as_app "npm ci --no-audit --no-fund --loglevel=error"
  say "Building"
  as_app "npm run build --silent"
}

# Build and (re)start the checked-out version. On failure, return to --from <ref>.
cmd_apply() {
  need_root apply
  local from=""
  [[ "${1:-}" == "--from" ]] && from=${2:-}

  if build && install_units && systemctl restart tikklok && healthcheck; then
    say "TikKlok $(describe) is running."
    return 0
  fi

  if [[ -n "$from" ]]; then
    warn "The new version did not start. Rolling back to ${from:0:12}."
    as_app "git checkout --quiet --force '$from'"
    build && install_units && systemctl restart tikklok && healthcheck || true
    die "Update failed and the code was rolled back. If the database was migrated, restore the backup made before the update (sudo tikklok restore <file> --yes). Logs: sudo tikklok logs"
  fi
  die "TikKlok did not start. Check: sudo tikklok logs"
}

cmd_update() {
  need_root update
  [[ -f "$ENV_FILE" ]] || die "TikKlok is not installed. Run install.sh first."
  local force="${1:-}" from target
  from=$(current_ref)
  target=$(target_ref)
  local target_sha
  target_sha=$(as_app "git rev-parse '$target^{commit}'")
  if [[ "$from" == "$target_sha" && "$force" != "--force" ]]; then
    say "Already on the newest version ($(describe)). Use --force to rebuild."
    return 0
  fi
  say "Updating $(describe) -> $target"
  cmd_backup >/dev/null
  as_app "git checkout --quiet --force '$target'"
  # Run the apply step of the NEW version.
  exec bash "$APP_DIR/deploy/tikklok.sh" apply --from "$from"
}

cmd_install() {
  need_root install
  [[ -f "$ENV_FILE" ]] && die "Already installed. Use: sudo tikklok update"

  local target
  target=$(target_ref)
  as_app "git checkout --quiet --force '$target'"
  mkdir -p "$APP_HOME" && chown "$APP_USER:$APP_USER" "$APP_HOME"

  local port_value=${TIKKLOK_PORT:-8080}
  local proxy_ip=${TIKKLOK_PROXY_IP:-}
  if [[ -z "$proxy_ip" ]]; then
    proxy_ip=$(ask "IP address of the Sophos XGS that forwards to this server (empty to set later): " "")
  fi

  say "Creating database"
  local db_pass
  db_pass=$(openssl rand -hex 24)
  if runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='$DB_USER'" | grep -q 1; then
    runuser -u postgres -- psql -q -c "ALTER ROLE $DB_USER WITH LOGIN PASSWORD '$db_pass'"
  else
    runuser -u postgres -- psql -q -c "CREATE ROLE $DB_USER WITH LOGIN PASSWORD '$db_pass'"
  fi
  if ! runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_database WHERE datname='$DB_NAME'" | grep -q 1; then
    runuser -u postgres -- createdb -O "$DB_USER" -E UTF8 -T template0 "$DB_NAME"
  fi

  say "Writing $ENV_FILE (host secrets; never commit this file)"
  mkdir -p "$ETC_DIR"
  umask 027
  cat > "$ENV_FILE" <<EOF
# TikKlok host configuration. Generated by the installer on $(date -u +%Y-%m-%d).
# Only bootstrap values live here; all other settings are managed in the app.
# Keep a copy of APP_ENCRYPTION_KEY in your password manager: without it,
# stored secrets (such as the Entra client secret) cannot be read after a restore.
NODE_ENV=production
HOST=0.0.0.0
PORT=$port_value
DATABASE_URL=postgres://$DB_USER:$db_pass@127.0.0.1:5432/$DB_NAME
APP_ENCRYPTION_KEY=$(openssl rand -base64 32)
SETUP_TOKEN=$(openssl rand -hex 16)
# Sophos XGS address(es), comma-separated. Only these may set X-Forwarded-* headers.
TRUST_PROXY=$proxy_ip
EOF
  umask 022
  chown root:"$APP_USER" "$ETC_DIR" "$ENV_FILE"
  chmod 750 "$ETC_DIR"
  chmod 640 "$ENV_FILE"

  if [[ -n "$proxy_ip" ]] && ufw status 2>/dev/null | grep -q "Status: active"; then
    say "Firewall: allowing port $port_value from $proxy_ip only"
    ufw allow from "$proxy_ip" to any port "$port_value" proto tcp comment "TikKlok via Sophos XGS" >/dev/null
  fi

  cmd_apply

  local ip
  ip=$(hostname -I 2>/dev/null | awk '{print $1}')
  cat <<EOF

  TikKlok is installed and listens on http://${ip:-<server-ip>}:$port_value

  Next steps
  1. Sophos XGS: publish this server through the web server (WAF) with your
     certificate, forwarding to http://${ip:-<server-ip>}:$port_value. See docs/DEPLOYMENT.md.
  2. Open the public URL and create the first administrator with this setup token:

        $(env_value SETUP_TOKEN)

     (show it again with: sudo tikklok setup-token)
  3. In the app, go to Settings and connect Microsoft Entra ID.
EOF
  if ! ufw status 2>/dev/null | grep -q "Status: active"; then
    warn "ufw is not active. Allow only the Sophos XGS to reach port $port_value, for example:"
    warn "  sudo ufw allow OpenSSH && sudo ufw allow from <sophos-ip> to any port $port_value proto tcp && sudo ufw enable"
  elif [[ -z "$proxy_ip" ]]; then
    warn "No Sophos IP given. Add a firewall rule: sudo ufw allow from <sophos-ip> to any port $port_value proto tcp"
    warn "and set TRUST_PROXY=<sophos-ip> in $ENV_FILE, then: sudo systemctl restart tikklok"
  fi
}

cmd_status() {
  systemctl --no-pager --lines=0 status tikklok || true
  echo
  echo "Version: $(cmd_version)"
  if curl -fsS --max-time 3 "http://127.0.0.1:$(port)/api/health"; then echo; else warn "Health check failed."; fi
}

cmd_version() {
  local v
  v=$(node -p "require('$APP_DIR/package.json').version")
  echo "$v ($(describe))"
}

cmd_setup_token() {
  need_root setup-token
  local status
  status=$(curl -fsS --max-time 3 "http://127.0.0.1:$(port)/api/setup/status" || echo "")
  if [[ "$status" == *'"needsSetup":false'* ]]; then
    say "Setup is already done; the token is no longer used."
  else
    echo "$(env_value SETUP_TOKEN)"
  fi
}

case "${1:-}" in
  install)            shift; cmd_install "$@" ;;
  update)             shift; cmd_update "$@" ;;
  apply)              shift; cmd_apply "$@" ;;
  backup)             cmd_backup ;;
  restore)            shift; cmd_restore "$@" ;;
  status)             cmd_status ;;
  logs)               exec journalctl -u tikklok -f -n 200 ;;
  version)            cmd_version ;;
  setup-token)        cmd_setup_token ;;
  enable-local-login) need_root "$1"; run_cli enable-local-login ;;
  reset-password)     need_root "$1"; shift; run_cli reset-password "$@" ;;
  ip-unblock)         need_root "$1"; shift; run_cli ip-unblock "$@" ;;
  ip-unblock-all)     need_root "$1"; run_cli ip-unblock-all ;;
  *)
    sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//'
    [[ -n "${1:-}" ]] && exit 1 || exit 0
    ;;
esac
