#!/usr/bin/env bash
# Vestment guided install: asks a few questions, writes .env, starts everything.
#   ./install.sh                 walk through the questions
#   ./install.sh --update        pull, rebuild and restart
#   ./install.sh --enable-updater   turn on one-click updates in Administration (a cron job runs deploy/updater.sh each minute)
#   ./install.sh --disable-updater  turn it off again
#   ./install.sh --channel weekly|source   which updates Administration -> Updates follows (weekly release, or the tip of main); default: weekly for a new install
#   ./install.sh --yes           no questions: answers come from GB_* environment variables (see docs/DEPLOY.md)
#   ./install.sh --dry-run       write the env file but do not start anything
#   ./install.sh --env-file F    use F instead of ./.env
#   (caddy + Cloudflare: the token is tested for Zone Read and DNS Edit; GB_VERIFY_TOKEN=no skips that, =strict makes a bad token stop the install)
#
# What it does: asks how people will reach the editor, writes a settings file (.env, readable by you only),
# builds the editor image and starts it with Docker Compose, then checks that it answers. It never touches your
# Ghost site. Re-run it any time to change an answer; your current answers are offered as the defaults.
# It needs Docker with the Compose plugin and curl. Full guide: docs/DEPLOY.md
if [ -z "${BASH_VERSINFO:-}" ] || [ "${BASH_VERSINFO[0]}" -lt 4 ]; then echo "ERROR: bash 4 or newer is required (on macOS: brew install bash)" >&2; exit 2; fi
set -uo pipefail
START_DIR="$PWD"; REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; cd "$REPO"

YES=0; DRY=0; UPDATE=0; UPDATER=""; ENV_FILE=""; CHANNEL=""
while [ $# -gt 0 ]; do
  case "$1" in
    --yes|-y) YES=1 ;;
    --dry-run) DRY=1 ;;
    --update) UPDATE=1 ;;
    --enable-updater) UPDATER=on ;;
    --disable-updater) UPDATER=off ;;
    --channel) shift; CHANNEL="${1:-}"; case "$CHANNEL" in weekly|source) ;; *) echo "--channel needs weekly or source" >&2; exit 2 ;; esac ;;
    --env-file) shift; ENV_FILE="${1:-}"; [ -n "$ENV_FILE" ] || { echo "--env-file needs a path" >&2; exit 2; } ;;
    -h|--help) sed -n '2,/^[^#]/{/^#/p}' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown option: $1 (try --help)" >&2; exit 2 ;;
  esac
  shift
done
# the default is the repo's own .env; a path you pass is relative to where you ran the script
case "$ENV_FILE" in "") ENV_FILE="$REPO/.env" ;; /*) ;; *) ENV_FILE="$START_DIR/$ENV_FILE" ;; esac
TMPENV=""; trap '[ -z "$TMPENV" ] || rm -f "$TMPENV"' EXIT

if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then B=$'\033[1m'; G=$'\033[32m'; Z=$'\033[0m'; else B=""; G=""; Z=""; fi
step() { printf '\n%s%s%s\n' "$B" "$*" "$Z"; }
okline() { printf '  %s[ok]%s %s\n' "$G" "$Z" "$*"; }
die() { echo "ERROR: $*" >&2; exit "${2:-2}"; }
warn() { echo "WARNING: $*" >&2; }

# ---- the env map: keys we write, in a fixed order ----
declare -A ENVV=()
EXTRA=()
KEYS=(GB_PORT COMPOSE_FILE COMPOSE_PROFILES VESTMENT_PUBLIC_URL VESTMENT_SECURE_COOKIES VESTMENT_TRUST_PROXY GB_BIND GB_DOMAIN GB_DNS_PLUGIN GB_ACME_EMAIL DNS_API_TOKEN NAMECHEAP_USER AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_REGION TUNNEL_TOKEN OLLAMA_URL OLLAMA_MODEL VESTMENT_PSI_KEY)
set_env() { ENVV["$1"]="$2"; }
unset_env() { unset "ENVV[$1]"; }

# A value goes inside single quotes in .env (Compose reads those literally, so $ and # are safe): no ', no newline.
check_value() { # <answer-name> <value>
  case "$2" in *"'"*|*$'\n'*|*$'\r'*) die "$1 must not contain a single quote or a line break" ;; esac
}

# editor.example.com  (https://Editor.Example.com/ is accepted and cleaned); anything with a path, port or odd characters is refused
norm_domain() {
  local d="${1,,}"; d="${d#http://}"; d="${d#https://}"; d="${d%/}"
  [[ "$d" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$ ]] || return 1
  printf '%s' "$d"
}

require_answer() { # <VAR> : the named variable must be set and non-empty
  [ -n "${!1:-}" ] || die "$1 is required"
}

write_env() { # <path>  — mode 600 from the start, replaced atomically
  local path="$1" tmp k; tmp="$(mktemp "${path}.XXXXXX")" || die "cannot write next to $path" 1
  TMPENV="$tmp"; chmod 600 "$tmp"
  {
    echo "# Written by install.sh. Re-run ./install.sh to change it."
    for k in "${KEYS[@]}"; do
      if [ "${ENVV[$k]+set}" = set ]; then printf "%s='%s'\n" "$k" "${ENVV[$k]}"; fi
    done
    for k in "${EXTRA[@]+"${EXTRA[@]}"}"; do printf '%s\n' "$k"; done
  } > "$tmp" && mv -f "$tmp" "$path" && chmod 600 "$path" && TMPENV=""
}

# ---- the editor's published port (none mode): 4747, or the next free one ----
port_busy() { command -v ss >/dev/null 2>&1 && ss -ltn 2>/dev/null | awk '{print $4}' | grep -Eq "[:.]$1\$"; }
own_port() { command -v docker >/dev/null 2>&1 && dc port ghost-editor 4747 2>/dev/null | head -1 | sed 's/.*://'; }   # the port this install's own editor already holds
port_free() { port_busy "$1" || return 0; [ "$(own_port)" = "$1" ]; }
choose_port() { # sets GB_PORT in the env map (only when it is not the default 4747)
  local want="${EXIST[GB_PORT]:-${GB_PORT:-4747}}" p n=0
  [[ "$want" =~ ^[0-9]{4,5}$ ]] && [ "$want" -ge 1024 ] && [ "$want" -le 65535 ] || want=4747
  p="$want"
  until port_free "$p"; do p=$((p + 1)); n=$((n + 1)); { [ "$p" -le 65535 ] && [ "$n" -le 200 ]; } || die "no free port found from $want upward: free one or set GB_PORT" 2; done
  if [ "$p" != "$want" ]; then echo "Port $want is in use on this machine, so the editor will be published on port $p."; fi
  if [ "$p" != 4747 ]; then
    set_env GB_PORT "$p"
    # an address that spelled out the default port follows the editor to its new one
    case "${ENVV[VESTMENT_PUBLIC_URL]:-}" in *:4747) set_env VESTMENT_PUBLIC_URL "${ENVV[VESTMENT_PUBLIC_URL]%:4747}:$p" ;; esac
  else unset_env GB_PORT; fi
}

# ---- turn the answers (GB_* variables) into the env map ----
build_env() {
  local mode="${GB_MODE:-}" dom
  case "$mode" in caddy|tunnel|none) ;; *) die "GB_MODE must be caddy, tunnel or none (got '${mode}')" ;; esac
  require_answer GB_DOMAIN; check_value GB_DOMAIN "$GB_DOMAIN"
  ENVV=()
  if [ "$mode" = none ]; then
    # your own proxy or a LAN address: [scheme://]host[:port], taken as given (http when no scheme)
    dom="${GB_DOMAIN%/}"; dom="${dom,,}"; [[ "$dom" =~ ^(https?://)?[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{1,5})?$ ]] || die "GB_DOMAIN must look like host, host:port or https://host (no path)"
    [[ "$dom" =~ ^https?:// ]] || dom="http://$dom"
    set_env COMPOSE_PROFILES ""; unset_env COMPOSE_FILE; set_env VESTMENT_PUBLIC_URL "$dom"
    [[ "$dom" =~ ^https:// ]] && set_env VESTMENT_SECURE_COOKIES 1 || set_env VESTMENT_SECURE_COOKIES 0
    [ "${GB_TRUST_PROXY:-0}" = 1 ] && set_env VESTMENT_TRUST_PROXY 1 || set_env VESTMENT_TRUST_PROXY 0
    # listen on every network interface (a LAN test with no proxy); otherwise this machine only
    case "${GB_LAN:-no}" in yes|1|true) set_env GB_BIND 0.0.0.0 ;; esac
    choose_port
  else
    dom="$(norm_domain "$GB_DOMAIN")" || die "GB_DOMAIN must be a plain host name such as editor.example.com (no path or port)"
    set_env COMPOSE_PROFILES "$mode"; set_env COMPOSE_FILE docker-compose.yml   # skips docker-compose.override.yml: the editor stays off every host port
    set_env VESTMENT_PUBLIC_URL "https://$dom"; set_env VESTMENT_SECURE_COOKIES 1
    # Caddy appends X-Forwarded-For; the Cloudflare tunnel sets CF-Connecting-IP, which the editor trusts only from a local or private peer
    [ "$mode" = tunnel ] && set_env VESTMENT_TRUST_PROXY cloudflare || set_env VESTMENT_TRUST_PROXY 1
    set_env GB_DOMAIN "$dom"
  fi
  if [ "$mode" = caddy ]; then
    local prov="${GB_DNS_PROVIDER:-}"
    case "$prov" in cloudflare|route53|digitalocean|namecheap) ;; *) die "GB_DNS_PROVIDER must be cloudflare, route53, digitalocean or namecheap (got '${prov}')" ;; esac
    require_answer GB_ACME_EMAIL; check_value GB_ACME_EMAIL "$GB_ACME_EMAIL"
    [[ "$GB_ACME_EMAIL" =~ ^[^@[:space:]{}]+@[^@[:space:]{}]+\.[^@[:space:]{}]+$ ]] || die "GB_ACME_EMAIL does not look like an email address"
    set_env GB_DNS_PLUGIN "$prov"; set_env GB_ACME_EMAIL "$GB_ACME_EMAIL"
    if [ "$prov" = route53 ]; then
      local v; for v in GB_AWS_ACCESS_KEY_ID GB_AWS_SECRET_ACCESS_KEY GB_AWS_REGION; do require_answer "$v"; check_value "$v" "${!v}"; done
      set_env AWS_ACCESS_KEY_ID "$GB_AWS_ACCESS_KEY_ID"; set_env AWS_SECRET_ACCESS_KEY "$GB_AWS_SECRET_ACCESS_KEY"; set_env AWS_REGION "$GB_AWS_REGION"
    else
      require_answer GB_DNS_TOKEN; tidy_dns_token; check_value GB_DNS_TOKEN "$GB_DNS_TOKEN"; set_env DNS_API_TOKEN "$GB_DNS_TOKEN"
      # non-interactive runs test the token here (interactive runs already did while asking); GB_VERIFY_TOKEN=no skips, =strict makes a bad token fatal
      if [ "$YES" = 1 ] && [ "$prov" = cloudflare ] && [ "${GB_VERIFY_TOKEN:-yes}" != no ]; then
        verify_cloudflare "$GB_DNS_TOKEN" "$dom"; case $? in 1) [ "${GB_VERIFY_TOKEN:-}" = strict ] && die "the Cloudflare token cannot do what Caddy needs (see above)" 1; warn "continuing, but Caddy will not get a certificate until the token is fixed" ;; esac
      fi
      if [ "$prov" = namecheap ]; then require_answer GB_NAMECHEAP_USER; check_value GB_NAMECHEAP_USER "$GB_NAMECHEAP_USER"; set_env NAMECHEAP_USER "$GB_NAMECHEAP_USER"; fi
    fi
  fi
  if [ "$mode" = tunnel ]; then require_answer GB_TUNNEL_TOKEN; GB_TUNNEL_TOKEN="$(clean_tunnel_token "$GB_TUNNEL_TOKEN")"
    if [ "${GB_VERIFY_TOKEN:-yes}" != no ]; then why="$(tunnel_token_problem "$GB_TUNNEL_TOKEN")" || die "GB_TUNNEL_TOKEN: $why" 1; fi
    check_value GB_TUNNEL_TOKEN "$GB_TUNNEL_TOKEN"; set_env TUNNEL_TOKEN "$GB_TUNNEL_TOKEN"; fi
  local pair
  for pair in OLLAMA_URL:GB_OLLAMA_URL OLLAMA_MODEL:GB_OLLAMA_MODEL VESTMENT_PSI_KEY:GB_PSI_KEY; do
    local key="${pair%%:*}" var="${pair##*:}"
    if [ -n "${!var:-}" ]; then check_value "$var" "${!var}"; set_env "$key" "${!var}"; fi
  done
  if [ "${GB_INTERNET:-yes}" = no ]; then
    warn "Forms, waitlists, RSVPs and 404 reports on your deployed Ghost themes post to ${ENVV[VESTMENT_PUBLIC_URL]} from visitors' browsers. If it is not reachable from the internet they will not work."
  fi
}

# ---- an existing .env: its values become the defaults, unrelated lines are kept ----
declare -A EXIST=()
is_known() { local k; for k in "${KEYS[@]}"; do [ "$k" = "$1" ] && return 0; done; return 1; }
load_env() {
  [ -f "$ENV_FILE" ] || return 0
  local line k v
  while IFS= read -r line || [ -n "$line" ]; do
    if [[ "$line" =~ ^([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]]; then
      k="${BASH_REMATCH[1]}"; v="${BASH_REMATCH[2]}"
      if [[ "$v" =~ ^\'(.*)\'$ ]] || [[ "$v" =~ ^\"(.*)\"$ ]]; then v="${BASH_REMATCH[1]}"; fi
      if is_known "$k"; then EXIST[$k]="$v"; else EXTRA+=("$line"); fi
    fi
  done < "$ENV_FILE"
}
seed_defaults() { # fill any GB_* answer that is not set from the existing file
  local pair var key
  [ "${#EXIST[@]}" -gt 0 ] || return 0
  if [ -z "${GB_MODE:-}" ] && [ "${EXIST[COMPOSE_PROFILES]+set}" = set ]; then GB_MODE="${EXIST[COMPOSE_PROFILES]:-none}"; fi
  if [ -z "${GB_DOMAIN:-}" ]; then
    if [ "${GB_MODE:-}" = none ]; then GB_DOMAIN="${EXIST[VESTMENT_PUBLIC_URL]:-}"; else GB_DOMAIN="${EXIST[GB_DOMAIN]:-}"; fi
  fi
  if [ -z "${EXIST[COMPOSE_PROFILES]:-}" ]; then # these two only carry over from an earlier "none" install
    [ -z "${GB_TRUST_PROXY:-}" ] && [ "${EXIST[VESTMENT_TRUST_PROXY]:-}" = 1 ] && GB_TRUST_PROXY=1
    [ -z "${GB_LAN:-}" ] && [ "${EXIST[GB_BIND]:-}" = 0.0.0.0 ] && GB_LAN=yes
  fi
  for pair in GB_DNS_PROVIDER:GB_DNS_PLUGIN GB_DNS_TOKEN:DNS_API_TOKEN GB_ACME_EMAIL:GB_ACME_EMAIL GB_NAMECHEAP_USER:NAMECHEAP_USER GB_AWS_ACCESS_KEY_ID:AWS_ACCESS_KEY_ID GB_AWS_SECRET_ACCESS_KEY:AWS_SECRET_ACCESS_KEY GB_AWS_REGION:AWS_REGION GB_TUNNEL_TOKEN:TUNNEL_TOKEN GB_OLLAMA_URL:OLLAMA_URL GB_OLLAMA_MODEL:OLLAMA_MODEL GB_PSI_KEY:VESTMENT_PSI_KEY; do
    var="${pair%%:*}"; key="${pair##*:}"
    if [ -z "${!var:-}" ] && [ -n "${EXIST[$key]:-}" ]; then printf -v "$var" '%s' "${EXIST[$key]}"; fi
  done
}

# ---- prompts (stderr, so stdout stays clean); a closed input aborts before anything is written ----
IS_TTY=0; [ -t 0 ] && IS_TTY=1
read_line() { # <varname> ; EOF aborts
  IFS= read -r "$1" || die "input ended before all questions were answered (nothing was written)" 1
}
ask() { # <VAR> <question> [default] : Enter keeps the current value of VAR (or takes the default)
  local var="$1" ans
  if [ -z "${!var:-}" ] && [ -n "${3:-}" ]; then printf -v "$var" '%s' "$3"; fi
  printf '%s%s: ' "$2" "${!var:+ [${!var}]}" >&2; read_line ans
  [ -n "$ans" ] && printf -v "$var" '%s' "$ans"
  return 0
}
ask_req() { # <VAR> <asker> <args...> : keep asking until VAR is not empty
  local var="$1"; shift
  while :; do "$@"; [ -n "${!var:-}" ] && return 0; echo "This answer is required." >&2; done
}
ask_secret() { # <VAR> <question> : like ask, but typing is hidden and the current value is never shown
  local var="$1" cur="${!1:-}" ans
  printf '%s%s: ' "$2" "${cur:+ [Enter keeps the saved value]}" >&2
  if [ "$IS_TTY" = 1 ]; then IFS= read -rs ans || die "input ended before all questions were answered (nothing was written)" 1; echo >&2; else read_line ans; fi
  [ -n "$ans" ] && printf -v "$var" '%s' "$ans"
  return 0
}
ask_yn() { # <VAR> <question> <default y|n> : sets VAR to yes or no
  local var="$1" ans def="$3"
  while :; do
    printf '%s [%s]: ' "$2" "$([ "$def" = y ] && echo Y/n || echo y/N)" >&2; read_line ans; ans="${ans:-$def}"
    case "${ans,,}" in y|yes) printf -v "$var" yes; return ;; n|no) printf -v "$var" no; return ;; esac
    echo "Please answer y or n." >&2
  done
}
ask_choice() { # <VAR> <question> <name1> <name2> ... : accepts the number or the name; Enter keeps the current value
  local var="$1" q="$2" cur="${!1:-}" ans i n; shift 2; local names=("$@")
  while :; do
    echo "$q" >&2; i=1; for n in "${names[@]}"; do echo "  $i) $n" >&2; i=$((i+1)); done
    printf 'Choose%s: ' "${cur:+ [$cur]}" >&2; read_line ans; ans="${ans:-$cur}"
    if [[ "$ans" =~ ^[0-9]+$ ]] && [ "$ans" -ge 1 ] && [ "$ans" -le "${#names[@]}" ]; then printf -v "$var" '%s' "${names[$((ans-1))]}"; return; fi
    for n in "${names[@]}"; do [ "${ans,,}" = "$n" ] && { printf -v "$var" '%s' "$n"; return; }; done
    echo "That is not one of the choices." >&2
  done
}
domain_ok() { # mode-aware check used while asking
  if [ "$GB_MODE" = none ]; then [[ "${1%/}" =~ ^(https?://)?[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{1,5})?$ ]]; else norm_domain "$1" >/dev/null; fi
}

interactive() {
  cat >&2 <<EOT
Vestment setup
  A few questions (about two minutes), then it writes a settings file only you can read, builds
  the editor and starts it with Docker. It does not touch your Ghost site. Press Enter to accept a
  value shown in [brackets]; nothing is written until you confirm at the end.

Step 1 of 3: how will people reach the editor?
  caddy   Caddy serves it over HTTPS with a free certificate, verified through your DNS provider
          (Cloudflare, Route 53, DigitalOcean or Namecheap). For a server or home machine with a domain.
  tunnel  A Cloudflare tunnel connects out to Cloudflare: no open ports, no certificate to manage.
  none    Only the editor starts. For an HTTPS proxy you already run here, or a LAN-only test over http.
  With caddy or tunnel the editor is never published on a port of this machine: they reach it over a
  private Docker network.
EOT
  ask_choice GB_MODE "How should the editor be reached over HTTPS?" caddy tunnel none
  # moving from caddy/tunnel to none: the editor is still served over https by your own proxy, so suggest that address
  if [ "$GB_MODE" = none ] && [ -n "${EXIST[COMPOSE_PROFILES]:-}" ] && [ "${GB_DOMAIN:-}" = "${EXIST[GB_DOMAIN]:-}" ]; then GB_DOMAIN="${EXIST[VESTMENT_PUBLIC_URL]:-$GB_DOMAIN}"; fi
  echo >&2; echo "Step 2 of 3: the address" >&2
  echo "  Browsers use this address to reach the editor. Forms, waitlists, RSVPs and 404 reports on your" >&2
  echo "  deployed Ghost themes post to it from visitors' browsers." >&2
  local hint="editor.example.com"; [ "$GB_MODE" = none ] && hint="host, host:port or https://host"
  while :; do ask GB_DOMAIN "Public address of this editor ($hint)"; domain_ok "${GB_DOMAIN:-}" && break; echo "That is not a valid address for this mode." >&2; GB_DOMAIN=""; done
  ask_yn GB_INTERNET "Will visitors' browsers reach this address from the internet? (needed for forms, waitlists and RSVPs on your sites)" y
  echo >&2; echo "Step 3 of 3: details for $GB_MODE" >&2
  case "$GB_MODE" in
    caddy)
      echo "  Caddy proves you own the domain with a temporary DNS record, so it needs an API token that can" >&2
      echo "  edit DNS records. The token is stored only in the settings file." >&2
      ask_choice GB_DNS_PROVIDER "DNS provider that hosts the domain:" cloudflare route53 digitalocean namecheap
      if [ "$GB_DNS_PROVIDER" = route53 ]; then
        ask_req GB_AWS_ACCESS_KEY_ID ask GB_AWS_ACCESS_KEY_ID "AWS access key id"; ask_req GB_AWS_SECRET_ACCESS_KEY ask_secret GB_AWS_SECRET_ACCESS_KEY "AWS secret access key"; ask GB_AWS_REGION "AWS region" us-east-1
      else
        ask_req GB_DNS_TOKEN ask_secret GB_DNS_TOKEN "API token ($GB_DNS_PROVIDER, DNS edit permission)"; tidy_dns_token
        if [ "$GB_DNS_PROVIDER" = cloudflare ] && [ "${GB_VERIFY_TOKEN:-yes}" != no ]; then
          local act rc
          while :; do
            verify_cloudflare "$GB_DNS_TOKEN" "$(norm_domain "$GB_DOMAIN")"; rc=$?
            [ "$rc" = 1 ] || break
            act=""; ask_choice act "This token is not enough for Caddy. retry = paste another token, continue = use it anyway, stop = quit without writing anything." retry continue stop
            case "$act" in
              retry) GB_DNS_TOKEN=""; ask_req GB_DNS_TOKEN ask_secret GB_DNS_TOKEN "API token (cloudflare, DNS edit permission)"; tidy_dns_token ;;
              continue) break ;;
              stop) die "stopped at your request; nothing was written" 1 ;;
            esac
          done
        fi
        [ "$GB_DNS_PROVIDER" = namecheap ] && { echo "Namecheap only accepts API calls from IP addresses you have allow-listed: add this server's address in its API settings." >&2; ask_req GB_NAMECHEAP_USER ask GB_NAMECHEAP_USER "Namecheap API user name"; }
      fi
      while :; do ask_req GB_ACME_EMAIL ask GB_ACME_EMAIL "Email for certificate notices"; [[ "$GB_ACME_EMAIL" =~ ^[^@[:space:]{}]+@[^@[:space:]{}]+\.[^@[:space:]{}]+$ ]] && break; echo "That does not look like an email address." >&2; GB_ACME_EMAIL=""; done ;;
    tunnel) echo "  In Cloudflare Zero Trust, create a tunnel (Networks -> Tunnels) and copy its token; the public hostname is added afterwards." >&2
      while :; do
        ask_req GB_TUNNEL_TOKEN ask_secret GB_TUNNEL_TOKEN "Cloudflare tunnel token"; GB_TUNNEL_TOKEN="$(clean_tunnel_token "$GB_TUNNEL_TOKEN")"
        [ "${GB_VERIFY_TOKEN:-yes}" = no ] && break
        why="$(tunnel_token_problem "$GB_TUNNEL_TOKEN")" && break
        echo "  [x] $why" >&2; GB_TUNNEL_TOKEN=""
      done ;;
    none)
      echo "  Choose whether other machines on your network may reach the editor, and whether a proxy you run sits in front of it." >&2
      local lan tp; [ "${GB_LAN:-}" = yes ] && lan=y || lan=n; [ "${GB_TRUST_PROXY:-}" = 1 ] && tp=y || tp=n
      ask_yn lan "Should the editor listen on every network interface, so other machines on your network can reach it? (no: this machine only, for a proxy running here)" "$lan"; [ "$lan" = yes ] && GB_LAN=yes || GB_LAN=no
      ask_yn tp "Is a reverse proxy that you control in front of the editor (sets X-Forwarded-For)?" "$tp"; [ "$tp" = yes ] && GB_TRUST_PROXY=1 || GB_TRUST_PROXY=0 ;;
  esac
  echo >&2; echo "Optional (Enter to skip; these can be set later in the editor or the settings file):" >&2
  ask GB_OLLAMA_URL "AI model endpoint (OpenAI-compatible, e.g. http://host.docker.internal:11434/v1)"; ask GB_OLLAMA_MODEL "AI model name"; ask_secret GB_PSI_KEY "Google PageSpeed API key"
  # Last, and only on a first run or when never chosen: re-runs keep the channel they have.
  if [ "$CHANNEL_EXPLICIT" != 1 ] && { [ "$FRESH" = 1 ] || [ ! -f "$REPO/update/channel.json" ]; }; then echo >&2; ask_choice CHANNEL "Which update channel should this install follow? weekly = the latest weekly release (more settled); source = the tip of main (newest, least settled)." weekly source; CHANNEL_EXPLICIT=1; fi
}

# ---- what is about to happen, shown before anything is written ----
summary() {
  local m="${ENVV[COMPOSE_PROFILES]:-none}" how reach port cookies proxy starts secrets=""
  case "$m" in
    caddy) how="Caddy with automatic HTTPS (DNS provider: ${ENVV[GB_DNS_PLUGIN]:-?})"; starts="editor, caddy" ;;
    tunnel) how="Cloudflare tunnel"; starts="editor, cloudflared" ;;
    *) how="the editor alone (your own proxy, or a plain LAN address)"; starts="editor" ;;
  esac
  if [ -n "${ENVV[COMPOSE_FILE]:-}" ]; then port="none published: $m reaches the editor over the private Docker network"
  else port="published on ${ENVV[GB_BIND]:-127.0.0.1}:${ENVV[GB_PORT]:-4747}$([ -z "${ENVV[GB_BIND]:-}" ] && echo " (this machine only)" || echo " (every network interface: anyone on your network can reach it)")"; fi
  [ "${ENVV[VESTMENT_SECURE_COOKIES]:-0}" = 1 ] && cookies="Secure (HTTPS only)" || cookies="not Secure (plain http: do not use this over the internet)"
  case "${ENVV[VESTMENT_TRUST_PROXY]:-0}" in 1) proxy="trusted (visitor addresses come from X-Forwarded-For)" ;; cloudflare) proxy="trusted (visitor addresses come from Cloudflare's CF-Connecting-IP header)" ;; *) proxy="not trusted" ;; esac
  [ -n "${ENVV[DNS_API_TOKEN]:-}${ENVV[AWS_SECRET_ACCESS_KEY]:-}" ] && secrets="DNS credentials"; [ -n "${ENVV[TUNNEL_TOKEN]:-}" ] && secrets="tunnel token"
  step "What will be set up"
  printf '  %-17s %s\n' "Reached through" "$how" "Public address" "${ENVV[VESTMENT_PUBLIC_URL]:-}" "Editor port" "$port" "Cookies" "$cookies" "Reverse proxy" "$proxy" "Starts" "$starts"
  [ -z "$secrets" ] || printf '  %-17s %s\n' "Secrets" "$secrets saved in the settings file only (not shown here)"
  printf '  %-17s %s\n' "Settings file" "$ENV_FILE (mode 600)"
}

# ---- Cloudflare DNS token: test what it can do before Caddy depends on it ----
# Caddy proves domain ownership by adding a temporary _acme-challenge TXT record, so the token needs Zone:Read on the
# domain's zone and DNS:Edit. We check exactly that: the token is active, the zone is visible, and a temporary TXT
# record can be created and removed. Returns 0 = enough, 1 = a definite problem, 2 = could not tell (offline, odd answer).
CF_API="${CF_API_BASE:-https://api.cloudflare.com/client/v4}"
# Pasted tokens often carry stray bytes: surrounding spaces, quotes, a "Bearer " or "CLOUDFLARE_API_TOKEN=" prefix, or
# terminal paste markers (ESC[200~ ... ESC[201~). Any of them makes Cloudflare see a different token than the one you made.
clean_token() {
  local t="$1" i
  t="${t//$'\e'\[200~/}"; t="${t//$'\e'\[201~/}"; t="${t//[$'\r\n\t']/}"
  for i in 1 2; do
    t="${t#"${t%%[![:space:]]*}"}"; t="${t%"${t##*[![:space:]]}"}"
    t="${t#[\"\']}"; t="${t%[\"\']}"
    t="${t#[Bb]earer }"; [[ "$t" =~ ^[A-Z][A-Z0-9_]*=(.+)$ ]] && t="${BASH_REMATCH[1]}"
  done
  printf '%s' "$t"
}
tidy_dns_token() { # Cloudflare only: tidy the pasted token in GB_DNS_TOKEN and say so when something was removed
  [ "${GB_DNS_PROVIDER:-}" = cloudflare ] || return 0
  local c; c="$(clean_token "$GB_DNS_TOKEN")"
  [ "$c" = "$GB_DNS_TOKEN" ] || { printf '%s\n' "  [-] removed stray characters from the pasted Cloudflare token (spaces, quotes or a prefix)" >&2; GB_DNS_TOKEN="$c"; }
}
# A tunnel token is base64 of {"a":<account id>,"t":<tunnel id>,"s":<secret>} and starts with eyJ. People often paste the whole
# "cloudflared service install <token>" line, or a Cloudflare API token (cfut_/cfat_...), which cloudflared rejects as "not valid".
clean_tunnel_token() { local t; t="$(clean_token "$1")"; [[ "$t" == *[[:space:]]* ]] && t="${t##*[[:space:]]}"; printf '%s' "$t"; }
tunnel_token_problem() { # <token> : prints why it is wrong and returns 1, or returns 0
  local t="$1" j
  case "$t" in cf[a-z][a-z]_*) echo "that is a Cloudflare API token (it starts with ${t:0:5}), not a tunnel token. A tunnel token is much longer and starts with eyJ: Cloudflare Zero Trust > Networks > Tunnels > your tunnel > Configure, then copy the token from the install command."; return 1 ;; esac
  command -v base64 >/dev/null 2>&1 || return 0
  j="$(printf '%s' "$t" | base64 -d 2>/dev/null | tr -d '\000')" || j=""
  if grep -q '"a"' <<<"$j" && grep -q '"t"' <<<"$j" && grep -q '"s"' <<<"$j"; then return 0; fi
  echo "that does not look like a tunnel token (${#t} characters). It should be one long string starting with eyJ: Cloudflare Zero Trust > Networks > Tunnels > your tunnel > Configure, then copy the token from the install command."; return 1
}
cfsay() { printf '%s\n' "$*" >&2; }
cf_call() { # <token> <METHOD> <path> [json body] : sets CF_BODY and CF_CODE; the token never appears in the process list
  local tok="${1//\\/\\\\}"; tok="${tok//\"/\\\"}"; local out
  out="$(printf 'header = "Authorization: Bearer %s"\nheader = "Content-Type: application/json"\n' "$tok" | curl -sS -m 15 --connect-timeout 8 -K - -X "$2" ${4:+--data "$4"} -w '\n%{http_code}' "$CF_API$3" 2>/dev/null)" || { CF_BODY=""; CF_CODE=000; return 0; }
  CF_CODE="${out##*$'\n'}"; CF_BODY="${out%$'\n'*}"
}
cf_ok() { grep -q '"success"[[:space:]]*:[[:space:]]*true' <<<"$CF_BODY"; }
cf_id() { sed -n 's/.*"result"[[:space:]]*:[[:space:]]*\[\{0,1\}{[[:space:]]*"id"[[:space:]]*:[[:space:]]*"\([0-9a-f]\{32\}\)".*/\1/p' <<<"$CF_BODY" | head -1; }
cf_msg() { sed -n 's/.*"message"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' <<<"$CF_BODY" | head -1; }
# Lists what the token was granted, when Cloudflare lets the token read its own definition (it needs "API Tokens: Read";
# otherwise we say so, and the tests below still prove the two permissions Caddy needs).
cf_list_permissions() { # <token> <verify response body>
  local tid names n
  tid="$(sed -n 's/.*"result"[[:space:]]*:[[:space:]]*{[[:space:]]*"id"[[:space:]]*:[[:space:]]*"\([0-9a-f]\{32\}\)".*/\1/p' <<<"$2" | head -1)"
  [ -n "$tid" ] || return 0
  cf_call "$1" GET "/user/tokens/$tid"
  if cf_ok; then
    names="$(grep -o '"permission_groups"[^]]*]' <<<"$CF_BODY" | grep -o '"name"[[:space:]]*:[[:space:]]*"[^"]*"' | sed 's/.*:[[:space:]]*"\(.*\)"/\1/' | sort -u)"
    if [ -n "$names" ]; then
      cfsay "  [i] permissions on this token:"; while IFS= read -r n; do cfsay "        - $n"; done <<<"$names"
      grep -qi 'DNS Write\|DNS Edit' <<<"$names" || cfsay "  [!] no DNS edit permission is listed: add Zone -> DNS -> Edit"
      grep -qi 'Zone Read\|Zone Write' <<<"$names" || cfsay "  [!] no Zone read permission is listed: add Zone -> Zone -> Read"
    fi
  else cfsay "  [i] the token cannot list its own permissions (that needs API Tokens: Read); testing what it can do instead"
  fi
}
verify_cloudflare() { # <token> <domain>
  local tok dom="$2" zid="" zone="" cand rest exp rid
  tok="$(clean_token "$1")"
  cfsay ""; cfsay "Testing the Cloudflare token (it must be able to read your zone and edit its DNS records)..."
  cf_call "$tok" GET /user/tokens/verify
  if [ "$CF_CODE" = 000 ]; then cfsay "  [?] could not reach Cloudflare to test the token (offline, or a firewall in the way). Skipping the test."; return 2; fi
  if cf_ok && grep -q '"status"[[:space:]]*:[[:space:]]*"active"' <<<"$CF_BODY"; then
    exp="$(sed -n 's/.*"expires_on"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' <<<"$CF_BODY" | head -1)"
    cfsay "  [ok] the token is active${exp:+ (expires ${exp%%T*})}"
    cf_list_permissions "$tok" "$CF_BODY"
  elif grep -qi 'expired\|disabled' <<<"$CF_BODY" && grep -q '"status"' <<<"$CF_BODY"; then cfsay "  [x] the token is not active: $(sed -n 's/.*"status"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' <<<"$CF_BODY" | head -1). Create a new one."; return 1
  else cfsay "  [-] Cloudflare would not verify it as a user token (normal for an account-owned token); testing what it can do instead"; fi
  # the zone is the domain or its closest parent that the token can see (editor.example.com -> example.com)
  rest="$dom"
  while [[ "$rest" == *.* ]]; do
    cf_call "$tok" GET "/zones?name=$rest&status=active"
    if [ "$CF_CODE" = 000 ]; then cfsay "  [?] lost the connection to Cloudflare. Skipping the rest of the test."; return 2; fi
    if cf_ok && [ -n "$(cf_id)" ]; then zid="$(cf_id)"; zone="$rest"; break; fi
    if [ "$CF_CODE" = 401 ] || [ "$CF_CODE" = 403 ]; then cfsay "  [x] Cloudflare refused the token ($(cf_msg)); it sent ${#tok} characters ending ...${tok: -4}. A Cloudflare API token is 40 characters; a Global API Key or a Tunnel token will not work. It needs Zone -> Zone -> Read; use the \"Edit zone DNS\" template."; return 1; fi
    rest="${rest#*.}"
  done
  if [ -z "$zid" ]; then cfsay "  [x] the token cannot see a Cloudflare zone for $dom. Either the domain is not on this Cloudflare account, or the token is limited to other zones: under Zone Resources include the zone for this domain."; return 1; fi
  cfsay "  [ok] it can read the zone $zone"
  cf_call "$tok" POST "/zones/$zid/dns_records" "{\"type\":\"TXT\",\"name\":\"_vestment-token-check.$dom\",\"content\":\"temporary check made by the Vestment installer; safe to delete\",\"ttl\":60}"
  if [ "$CF_CODE" = 000 ]; then cfsay "  [?] lost the connection to Cloudflare. Skipping the rest of the test."; return 2; fi
  if ! cf_ok || [ -z "$(cf_id)" ]; then cfsay "  [x] it cannot edit DNS records on $zone ($(cf_msg)). Add the permission Zone -> DNS -> Edit; without it Caddy cannot get a certificate."; return 1; fi
  rid="$(cf_id)"
  cf_call "$tok" DELETE "/zones/$zid/dns_records/$rid"
  if cf_ok; then cfsay "  [ok] it can edit DNS records (a temporary TXT record was created and removed again)"
  else cfsay "  [!] it created the test record but could not delete it: remove _vestment-token-check.$dom from the Cloudflare DNS page. (Caddy removes its own challenge records, so it also needs DNS -> Edit to clean up.)"; return 1; fi
  return 0
}

# ---- checks and start-up ----
have_docker() { command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; }
# Compose lets variables set in your shell beat the env file, so run it with every key we manage removed from its environment.
dc() {
  local unset_args=() k
  for k in "${KEYS[@]}"; do unset_args+=(-u "$k"); done
  env "${unset_args[@]}" docker compose --env-file "$ENV_FILE" "$@"
}
preflight() {
  have_docker || die "Docker with the Compose plugin is required (https://docs.docker.com/engine/install/)" 1
  command -v curl >/dev/null 2>&1 || die "curl is required (it checks your DNS token)" 1
  dc config -q >/dev/null 2>&1 || die "docker compose rejects the configuration: run 'docker compose --env-file $ENV_FILE config' to see why" 1
  step "Checking this machine"
  local dv cv; dv="$(docker version --format '{{.Server.Version}}' 2>/dev/null)"; cv="$(docker compose version --short 2>/dev/null)"
  okline "Docker ${dv:-found} with Compose ${cv:-found}"
  # up --wait --wait-timeout (v2.18) is how this script knows the editor is healthy; an unreadable version is let through
  if [[ "$cv" =~ ^v?([0-9]+)\.([0-9]+) ]] && { [ "${BASH_REMATCH[1]}" -lt 2 ] || { [ "${BASH_REMATCH[1]}" -eq 2 ] && [ "${BASH_REMATCH[2]}" -lt 18 ]; }; }; then die "Docker Compose $cv is too old: version 2.18 or newer is needed (https://docs.docker.com/compose/install/)" 1; fi
  okline "the configuration is valid"
  [ -n "${ENVV[COMPOSE_FILE]:-}" ] || okline "port ${ENVV[GB_PORT]:-4747} is available for the editor"
  if [ "${ENVV[COMPOSE_PROFILES]:-}" = caddy ] && [ -z "$(dc ps -q caddy 2>/dev/null)" ]; then
    local p busy=0; for p in 80 443; do if port_busy "$p"; then busy=1; warn "port $p is already in use on this machine; Caddy needs it"; fi; done
    [ "$busy" = 1 ] || okline "ports 80 and 443 are free for Caddy"
  fi
  local d="${ENVV[GB_DOMAIN]:-}"
  if [ -n "$d" ] && command -v getent >/dev/null 2>&1 && ! getent hosts "$d" >/dev/null 2>&1; then
    warn "$d does not resolve yet; point its DNS record at this server (or the tunnel) before you visit it"
  elif [ -n "$d" ] && command -v getent >/dev/null 2>&1; then okline "$d resolves"
  fi
}
start() {
  # A front end you switched away from keeps running (Compose ignores services outside the active profile): stop it first.
  local prof="${ENVV[COMPOSE_PROFILES]:-}" svc want
  for svc in caddy cloudflared; do
    case "$svc" in caddy) want=caddy ;; *) want=tunnel ;; esac
    [ "$prof" = "$want" ] || dc --profile caddy --profile tunnel rm -sf "$svc" >/dev/null 2>&1
  done
  mkdir -p "$REPO/update" 2>/dev/null && chmod 777 "$REPO/update" 2>/dev/null   # the editor writes update requests here; Docker would otherwise create it owned by root
  step "Building and starting"
  echo "  Building the editor image. The first build downloads Node and the dependencies and takes a few minutes; later ones are quicker."
  local t0=$SECONDS
  # --wait returns once the editor's own HEALTHCHECK (Dockerfile) passes, and fails if it does not within the timeout.
  GB_COMMIT="$(git -C "$REPO" rev-parse HEAD 2>/dev/null || echo unknown)" GB_BUILT="$(date -u +%Y-%m-%dT%H:%M:%SZ)" dc up -d --build --wait --wait-timeout "${GB_WAIT_TIMEOUT:-120}" || die "the editor did not become healthy within ${GB_WAIT_TIMEOUT:-120} seconds (or docker compose failed): docker compose logs ghost-editor" 1
  okline "the editor is up and answering /api/health ($((SECONDS - t0))s)"
}

next_steps() {
  local url="${ENVV[VESTMENT_PUBLIC_URL]:-}" m="${ENVV[COMPOSE_PROFILES]:-none}"
  step "Done. What to do next"
  echo "  1. Open $url and create the owner account (username and password; add an authenticator app or a passkey afterwards)."
  echo "     Save the recovery code it shows: it is the way back in if you lose your sign-in."
  case "$m" in
    caddy) echo "     The first visit can take a minute or two while Caddy gets its certificate. If the page does not load: docker compose logs caddy" ;;
    tunnel) echo "     First, in Cloudflare Zero Trust -> Networks -> Tunnels -> your tunnel -> Public hostnames, route ${ENVV[GB_DOMAIN]:-your hostname} to http://ghost-editor:4747." ;;
    *) [ "${ENVV[GB_BIND]:-}" = 0.0.0.0 ] && echo "     Anyone on your network can reach this address over plain http: use it for testing only." ;;
  esac
  echo "  2. Connect your Ghost site: in Ghost Admin go to Settings -> Integrations -> Add custom integration, and paste the Admin API key into the editor."
  echo "  3. Optional: run ./install.sh --enable-updater so Administration -> Updates can update this install in one click."
  echo
  echo "  Your data (database, pictures and the encryption key) lives in the Docker volume ending in ghost-editor-data. Back it up: without the key"
  echo "  the saved Ghost keys cannot be read. Moving to another server later: Administration -> Move install."
  echo "  Useful commands (run in the Vestment folder):"
  echo "    docker compose logs -f ghost-editor     watch the editor's log"
  echo "    ./install.sh --update                   pull the newest code and rebuild"
  echo "    ./install.sh                            change an answer (your current ones are the defaults)"
  echo "  Guides: docs/DEPLOY.md and docs/USER-GUIDE.md"
}

# ---- one-click updates: a per-user cron job runs deploy/updater.sh (see docs/DEPLOY.md) ----
UPDATER_TAG="# vestment-updater"
set_updater() {
  command -v crontab >/dev/null 2>&1 || die "crontab is not installed: run $REPO/deploy/updater.sh every minute from your own scheduler instead"
  local cur; cur="$(crontab -l 2>/dev/null | grep -vF "$UPDATER_TAG" || true)"
  if [ "$1" = on ]; then
    mkdir -p "$REPO/update" && chmod 777 "$REPO/update" || die "could not create $REPO/update"
    printf '%s\n* * * * * %s >/dev/null 2>&1 %s\n' "$cur" "'$REPO/deploy/updater.sh'" "$UPDATER_TAG" | sed '/^$/d' | crontab - || die "could not install the cron job"
    "$REPO/deploy/updater.sh" >/dev/null 2>&1
    echo "One-click updates are on: Administration -> Updates can now update this install. Settings such as GB_BIND for the rebuild go in $REPO/update/updater.env."
  else
    printf '%s\n' "$cur" | sed '/^$/d' | crontab - ; echo "One-click updates are off."
  fi
}
[ -z "$UPDATER" ] || { set_updater "$UPDATER"; exit 0; }

# ---- main ----
load_env
if [ "$UPDATE" = 1 ]; then
  [ -f "$ENV_FILE" ] || die "there is no $ENV_FILE: run ./install.sh first" 1
  for k in "${!EXIST[@]}"; do ENVV[$k]="${EXIST[$k]}"; done
  before="$(git rev-parse HEAD 2>/dev/null || true)"
  step "Updating"
  git pull --ff-only || die "git pull failed: resolve it, then run ./install.sh --update again. (Local changes or a diverged history stop a fast-forward; nothing was changed.)" 1
  after="$(git rev-parse HEAD 2>/dev/null || true)"
  if [ -n "$before" ] && [ "$before" = "$after" ]; then echo "  Already on the newest code (${after:0:7}); rebuilding anyway so the container matches it."
  elif [ -n "$before" ] && [ -n "$after" ]; then echo "  ${before:0:7} -> ${after:0:7}"; git log --oneline "$before..$after" 2>/dev/null | head -10 | sed 's/^/    /'; fi
  # Installs made before the editor stopped publishing a port behind caddy/tunnel: switch them over.
  case "${ENVV[COMPOSE_PROFILES]:-}" in caddy|tunnel) if [ -z "${ENVV[COMPOSE_FILE]:-}" ]; then set_env COMPOSE_FILE docker-compose.yml; write_env "$ENV_FILE" && echo "Updated $ENV_FILE: the editor is no longer published on a host port; ${ENVV[COMPOSE_PROFILES]} reaches it over the Docker network."; fi ;; esac
  preflight; start; exit 0
fi
seed_defaults
# Update channel (Administration -> Updates). Stored in update/channel.json, which the editor reads and can change. A new install defaults to weekly;
# an install that already has a settings file and never chose one keeps following source until its owner (or --channel) says otherwise.
FRESH=1; [ -f "$ENV_FILE" ] && FRESH=0
CHANNEL_EXPLICIT=0; [ -n "$CHANNEL" ] || CHANNEL="${GB_CHANNEL:-}"
case "$CHANNEL" in "") ;; weekly|source) CHANNEL_EXPLICIT=1 ;; *) echo "GB_CHANNEL must be weekly or source" >&2; exit 2 ;; esac
if [ "$CHANNEL_EXPLICIT" != 1 ]; then
  CHANNEL=$(sed -n 's/.*"channel"[[:space:]]*:[[:space:]]*"\(weekly\|source\)".*/\1/p' "$REPO/update/channel.json" 2>/dev/null | head -1)
  [ -n "$CHANNEL" ] || { [ "$FRESH" = 1 ] && CHANNEL=weekly || CHANNEL=source; }
fi
write_channel() {
  [ -f "$REPO/update/channel.json" ] && [ "$CHANNEL_EXPLICIT" != 1 ] && return 0
  [ "$FRESH" = 1 ] || [ "$CHANNEL_EXPLICIT" = 1 ] || return 0
  mkdir -p "$REPO/update" 2>/dev/null && chmod 777 "$REPO/update" 2>/dev/null
  printf '{"channel":"%s","at":"%s","by":"install.sh"}\n' "$CHANNEL" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$REPO/update/channel.json" && chmod 666 "$REPO/update/channel.json" && echo "Update channel: $CHANNEL (change it in Administration -> Updates)."
}
if [ "$YES" != 1 ]; then interactive; fi
build_env
summary
if [ "$YES" != 1 ] && [ -f "$ENV_FILE" ]; then
  ask_yn OK "Overwrite $ENV_FILE with these answers?" y
  [ "$OK" = yes ] || { echo "Left $ENV_FILE unchanged."; exit 0; }
fi
write_env "$ENV_FILE" || die "could not write $ENV_FILE" 1
echo
echo "Wrote $ENV_FILE (mode 600)."
write_channel
if [ "${ENVV[COMPOSE_PROFILES]}" = tunnel ] && [ "$DRY" = 1 ]; then
  echo "In Cloudflare Zero Trust -> Networks -> Tunnels -> your tunnel -> Public hostnames, route ${ENVV[GB_DOMAIN]} to http://ghost-editor:4747."
fi
if [ "$DRY" = 1 ]; then
  have_docker && { dc config -q >/dev/null 2>&1 || warn "docker compose rejects this configuration"; }
  echo "Dry run: would run: docker compose up -d --build"; exit 0
fi
preflight; start
next_steps
