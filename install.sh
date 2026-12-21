#!/usr/bin/env bash
# TikKlok one-line installer and updater for Ubuntu (22.04 / 24.04 LTS).
#
#   curl -fsSL https://raw.githubusercontent.com/404-developer-AI/TikKlok/main/install.sh | sudo bash
#
# Run it again on an installed server and it updates instead (same as `sudo tikklok update`).
#
# Options (environment variables, e.g. `... | sudo TIKKLOK_PORT=8080 bash`):
#   TIKKLOK_REPO         Git URL to install from     (default: this repository)
#   TIKKLOK_CHANNEL      release | main              (default: release = newest vX.Y.Z tag)
#   TIKKLOK_PORT         Port the app listens on     (default: 8080)
#   TIKKLOK_PROXY_IP     IP of the Sophos XGS; only this address may reach the port and set
#                        X-Forwarded-* headers. Asked interactively when not given.
#
# This bootstrap only prepares the system and fetches the code. The real install and
# update steps live in deploy/tikklok.sh of the fetched version, so each release brings
# its own correct steps.
set -euo pipefail

REPO_URL="${TIKKLOK_REPO:-https://github.com/404-developer-AI/TikKlok.git}"
CHANNEL="${TIKKLOK_CHANNEL:-release}"
APP_DIR=/opt/tikklok
ENV_FILE=/etc/tikklok/tikklok.env
APP_USER=tikklok
NODE_MAJOR=24

say()  { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m!! \033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31mxx \033[0m %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "Run as root: curl -fsSL <url> | sudo bash"
[[ -r /etc/os-release ]] && . /etc/os-release
[[ "${ID:-}" == "ubuntu" ]] || warn "This installer is tested on Ubuntu; found ${PRETTY_NAME:-unknown}. Continuing."

export DEBIAN_FRONTEND=noninteractive
cd /  # the app user cannot read root's working directory

say "Installing system packages"
apt-get update -qq
apt-get install -y -qq ca-certificates curl git gnupg openssl postgresql postgresql-contrib ufw >/dev/null

node_major() { command -v node >/dev/null && node -p 'process.versions.node.split(".")[0]' || echo 0; }
if (( $(node_major) < NODE_MAJOR )); then
  say "Installing Node.js ${NODE_MAJOR} LTS (NodeSource)"
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
say "Node.js $(node -v), $(psql --version)"

if ! id "$APP_USER" &>/dev/null; then
  say "Creating system user $APP_USER"
  useradd --system --home-dir /var/lib/tikklok --create-home --shell /usr/sbin/nologin "$APP_USER"
fi

if [[ ! -d "$APP_DIR/.git" ]]; then
  say "Fetching TikKlok from $REPO_URL"
  mkdir -p "$APP_DIR"
  chown "$APP_USER:$APP_USER" "$APP_DIR"
  runuser -u "$APP_USER" -- git clone --quiet "$REPO_URL" "$APP_DIR"
fi

# The `tikklok` command. A wrapper rather than a symlink, so it works without the exec bit.
cat > /usr/local/bin/tikklok <<EOF
#!/bin/sh
exec bash $APP_DIR/deploy/tikklok.sh "\$@"
EOF
chmod 755 /usr/local/bin/tikklok

export TIKKLOK_CHANNEL="$CHANNEL"
if [[ -f "$ENV_FILE" ]]; then
  say "Existing installation found: updating"
  exec bash "$APP_DIR/deploy/tikklok.sh" update
else
  exec bash "$APP_DIR/deploy/tikklok.sh" install
fi
