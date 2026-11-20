#!/usr/bin/env bash
# GhostBuilder guided install: asks a few questions, writes .env, starts everything.
#   ./install.sh                 walk through the questions
#   ./install.sh --update        pull, rebuild and restart
#   ./install.sh --yes           no questions: answers come from GB_* environment variables (see docs/DEPLOY.md)
#   ./install.sh --dry-run       write the env file but do not start anything
#   ./install.sh --env-file F    use F instead of ./.env
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

YES=0; DRY=0; UPDATE=0; ENV_FILE=".env"
while [ $# -gt 0 ]; do
  case "$1" in
    --yes|-y) YES=1 ;;
    --dry-run) DRY=1 ;;
    --update) UPDATE=1 ;;
    --env-file) shift; ENV_FILE="${1:-}"; [ -n "$ENV_FILE" ] || { echo "--env-file needs a path" >&2; exit 2; } ;;
    -h|--help) sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown option: $1 (try --help)" >&2; exit 2 ;;
  esac
  shift
done

die() { echo "ERROR: $*" >&2; exit "${2:-2}"; }
warn() { echo "WARNING: $*" >&2; }

# ---- the env map: keys we write, in a fixed order ----
declare -A ENVV=()
KEYS=(COMPOSE_PROFILES GHOSTBUILDER_PUBLIC_URL GHOSTBUILDER_SECURE_COOKIES GHOSTBUILDER_TRUST_PROXY GB_DOMAIN GB_DNS_PLUGIN GB_ACME_EMAIL DNS_API_TOKEN NAMECHEAP_USER AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_REGION TUNNEL_TOKEN OLLAMA_URL OLLAMA_MODEL GHOSTBUILDER_PSI_KEY)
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
  chmod 600 "$tmp"
  {
    echo "# Written by install.sh. Re-run ./install.sh to change it."
    for k in "${KEYS[@]}"; do
      if [ "${ENVV[$k]+set}" = set ]; then printf "%s='%s'\n" "$k" "${ENVV[$k]}"; fi
    done
  } > "$tmp" && mv -f "$tmp" "$path" && chmod 600 "$path"
}

# ---- turn the answers (GB_* variables) into the env map ----
build_env() {
  local mode="${GB_MODE:-}" dom
  case "$mode" in caddy|tunnel|none) ;; *) die "GB_MODE must be caddy, tunnel or none (got '${mode}')" ;; esac
  require_answer GB_DOMAIN; check_value GB_DOMAIN "$GB_DOMAIN"
  ENVV=()
  if [ "$mode" = none ]; then
    # your own proxy or a LAN address: [scheme://]host[:port], taken as given (http when no scheme)
    dom="${GB_DOMAIN%/}"; [[ "$dom" =~ ^(https?://)?[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{1,5})?$ ]] || die "GB_DOMAIN must look like host, host:port or https://host (no path)"
    [[ "$dom" =~ ^https?:// ]] || dom="http://$dom"
    set_env COMPOSE_PROFILES ""; set_env GHOSTBUILDER_PUBLIC_URL "$dom"
    [[ "$dom" =~ ^https:// ]] && set_env GHOSTBUILDER_SECURE_COOKIES 1 || set_env GHOSTBUILDER_SECURE_COOKIES 0
    [ "${GB_TRUST_PROXY:-0}" = 1 ] && set_env GHOSTBUILDER_TRUST_PROXY 1 || set_env GHOSTBUILDER_TRUST_PROXY 0
  else
    dom="$(norm_domain "$GB_DOMAIN")" || die "GB_DOMAIN must be a plain host name such as editor.example.com (no path or port)"
    set_env COMPOSE_PROFILES "$mode"; set_env GHOSTBUILDER_PUBLIC_URL "https://$dom"; set_env GHOSTBUILDER_SECURE_COOKIES 1; set_env GHOSTBUILDER_TRUST_PROXY 1
    set_env GB_DOMAIN "$dom"
  fi
  if [ "$mode" = caddy ]; then
    local prov="${GB_DNS_PROVIDER:-}"
    case "$prov" in cloudflare|route53|digitalocean|namecheap) ;; *) die "GB_DNS_PROVIDER must be cloudflare, route53, digitalocean or namecheap (got '${prov}')" ;; esac
    require_answer GB_ACME_EMAIL; check_value GB_ACME_EMAIL "$GB_ACME_EMAIL"
    [[ "$GB_ACME_EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || die "GB_ACME_EMAIL does not look like an email address"
    set_env GB_DNS_PLUGIN "$prov"; set_env GB_ACME_EMAIL "$GB_ACME_EMAIL"
    if [ "$prov" = route53 ]; then
      local v; for v in GB_AWS_ACCESS_KEY_ID GB_AWS_SECRET_ACCESS_KEY GB_AWS_REGION; do require_answer "$v"; check_value "$v" "${!v}"; done
      set_env AWS_ACCESS_KEY_ID "$GB_AWS_ACCESS_KEY_ID"; set_env AWS_SECRET_ACCESS_KEY "$GB_AWS_SECRET_ACCESS_KEY"; set_env AWS_REGION "$GB_AWS_REGION"
    else
      require_answer GB_DNS_TOKEN; check_value GB_DNS_TOKEN "$GB_DNS_TOKEN"; set_env DNS_API_TOKEN "$GB_DNS_TOKEN"
      if [ "$prov" = namecheap ]; then require_answer GB_NAMECHEAP_USER; check_value GB_NAMECHEAP_USER "$GB_NAMECHEAP_USER"; set_env NAMECHEAP_USER "$GB_NAMECHEAP_USER"; fi
    fi
  fi
  if [ "$mode" = tunnel ]; then require_answer GB_TUNNEL_TOKEN; check_value GB_TUNNEL_TOKEN "$GB_TUNNEL_TOKEN"; set_env TUNNEL_TOKEN "$GB_TUNNEL_TOKEN"; fi
  local pair
  for pair in OLLAMA_URL:GB_OLLAMA_URL OLLAMA_MODEL:GB_OLLAMA_MODEL GHOSTBUILDER_PSI_KEY:GB_PSI_KEY; do
    local key="${pair%%:*}" var="${pair##*:}"
    if [ -n "${!var:-}" ]; then check_value "$var" "${!var}"; set_env "$key" "${!var}"; fi
  done
  if [ "${GB_INTERNET:-yes}" = no ]; then
    warn "Forms, waitlists, RSVPs and 404 reports on your deployed Ghost themes post to ${ENVV[GHOSTBUILDER_PUBLIC_URL]} from visitors' browsers. If it is not reachable from the internet they will not work."
  fi
}

[ "$UPDATE" = 1 ] && die "--update is not available yet" 1
[ "$YES" = 1 ] || die "interactive mode is not available yet: use --yes with GB_* variables" 1
build_env
write_env "$ENV_FILE"
echo "Wrote $ENV_FILE (mode 600)."
if [ "${ENVV[COMPOSE_PROFILES]}" = tunnel ]; then
  echo "In Cloudflare Zero Trust -> Networks -> Tunnels -> your tunnel -> Public hostnames, route ${GB_DOMAIN} to http://ghost-editor:4747."
fi
if [ "$DRY" = 1 ]; then echo "Dry run: would run: docker compose up -d --build"; exit 0; fi
